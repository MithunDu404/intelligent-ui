"""Spec writers: turn (component, intent, data) into a stream of JSON text.

Two implementations share one signature, so the voice bot and the text API never care which runs:

- `demo_write_spec` needs no keys. It streams a canned spec per component, chunk by chunk,
  so the whole pipeline (patches, store, registry, sandbox) can be seen working offline.
- `ClaudeSpecWriter` asks Claude for the spec with structured outputs (`output_config.format`),
  so every chunk is a prefix of JSON that validates against that component's schema.
"""
from __future__ import annotations

import asyncio
import json
import os
from collections.abc import AsyncIterator, Callable

from schemas.components import COMPONENTS, Widget
from schemas.strict_check import to_strict

DEFAULT_MODEL = "claude-opus-5-5"
WIDGET = "widget"

# --------------------------------------------------------------------------- data refs


class DocStore:
    """Text the spec writer may draw on, keyed by id (tool results, pasted text, documents).
    Unknown ids are passed through as literal text, so a voice model can put facts in a ref."""

    def __init__(self) -> None:
        self._docs: dict[str, str] = {}

    def put(self, ref: str, text: str) -> str:
        self._docs[ref] = text
        return ref

    def resolve(self, refs: list[str]) -> str:
        parts = [f"[{r}]\n{self._docs[r]}" if r in self._docs else r for r in refs]
        return "\n\n".join(parts)


# --------------------------------------------------------------------------- schemas


def component_schema(component: str) -> dict:
    """The strict JSON Schema for one component (Tier 1) or the widget (Tier 2)."""
    model = Widget if component == WIDGET else COMPONENTS[component]
    return to_strict(model.model_json_schema())


# --------------------------------------------------------------------------- demo writer

DEMO_SPECS: dict[str, dict] = {
    "bar_chart": {"component": "bar_chart", "title": "Monthly active users by region", "unit": "thousand",
                  "bars": [{"label": "India", "value": 412}, {"label": "US", "value": 288},
                           {"label": "Brazil", "value": 131}, {"label": "Germany", "value": 97},
                           {"label": "Japan", "value": 76}]},
    "line_chart": {"component": "line_chart", "title": "Signups over time", "unit": "signups",
                   "series": [{"name": "Web", "points": [{"x": "2026-07", "y": 120}, {"x": "2026-08", "y": 180},
                                                         {"x": "2026-09", "y": 240}, {"x": "2026-10", "y": 310},
                                                         {"x": "2026-11", "y": 390}]},
                              {"name": "Mobile", "points": [{"x": "2026-07", "y": 80}, {"x": "2026-08", "y": 150},
                                                            {"x": "2026-09", "y": 260}, {"x": "2026-10", "y": 340},
                                                            {"x": "2026-11", "y": 470}]}]},
    "table": {"component": "table", "title": "Phone plans compared",
              "columns": [{"key": "plan", "label": "Plan"}, {"key": "data", "label": "Data"},
                          {"key": "price", "label": "Price"}],
              "rows": [["Basic", "2 GB/day", "Rs 299"], ["Plus", "3 GB/day", "Rs 449"],
                       ["Max", "Unlimited", "Rs 699"]]},
    "diagram": {"component": "diagram", "title": "How a voice turn flows",
                "mermaid": "flowchart LR\n  Mic --> STT --> LLM --> TTS --> Speaker\n  LLM -- show_visual --> UI[Visual on screen]"},
    "map": {"component": "map", "title": "Places in Kolkata",
            "markers": [{"name": "Victoria Memorial", "lat": 22.5448, "lon": 88.3426},
                        {"name": "Howrah Bridge", "lat": 22.5851, "lon": 88.3468},
                        {"name": "IIEST Shibpur", "lat": 22.5550, "lon": 88.3070}]},
    "math": {"component": "math", "latex": r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"},
    WIDGET: {"component": WIDGET, "title": "Loan EMI calculator", "html": (
        "<style>body{font:14px system-ui;margin:12px}label{display:block;margin:6px 0}"
        "input{width:120px}</style>"
        "<label>Principal <input id=p type=number value=500000></label>"
        "<label>Rate % per year <input id=r type=number value=9></label>"
        "<label>Months <input id=n type=number value=60></label>"
        "<p>EMI: <b id=out></b></p>"
        "<script>function calc(){var p=+document.getElementById('p').value,"
        "r=+document.getElementById('r').value/1200,n=+document.getElementById('n').value;"
        "var e=r?p*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1):p/n;"
        "document.getElementById('out').textContent=e.toFixed(2);host.emit('emi',{emi:e});}"
        "document.querySelectorAll('input').forEach(function(i){i.oninput=calc});calc();</script>")},
}


async def demo_write_spec(component: str, intent: str, data_refs: list[str],
                          *, chunk: int = 24, delay: float = 0.02) -> AsyncIterator[str]:
    """Stream a canned spec for `component` in small chunks, like LLM deltas."""
    text = json.dumps(DEMO_SPECS[component])
    for i in range(0, len(text), chunk):
        if delay:
            await asyncio.sleep(delay)
        yield text[i:i + chunk]


async def demo_classify(intent: str) -> str | None:
    return None


# --------------------------------------------------------------------------- Claude writer

SPEC_SYSTEM = (
    "You write the data for one visual that appears next to an assistant's answer. "
    "Fill the JSON schema you are given with real content drawn from the request and the data. "
    "Keep labels short. Use only facts present in the request or data; if a number is not given, "
    "do not invent it, and prefer a table or diagram that needs no numbers. "
    "For a diagram, write valid Mermaid source. For math, write LaTeX without $ delimiters."
)
WIDGET_SYSTEM = (
    "You write a small self-contained interactive HTML widget (inline <style> and <script>, no external "
    "requests, no forms that submit). It runs in a sandboxed iframe with no network. To report what the "
    "user did, call host.emit(name, payload). Keep it under 150 lines."
)
CLASSIFY_SYSTEM = (
    "Pick the single best visual for the request, or none if a visual would not help. "
    "bar_chart: values by category. line_chart: values over time. table: comparisons or lists. "
    "diagram: steps, flows, structures. map: places. math: formulas. "
    "widget: something the user should interact with, such as a calculator or simulator."
)
CHOICES = [*COMPONENTS, WIDGET, "none"]


class ClaudeSpecWriter:
    """Writes specs with Claude. Structured outputs guarantee the final text validates against the
    component's schema; the text streams as it is generated, so the visual grows on screen."""

    def __init__(self, client=None, model: str | None = None, effort: str | None = None,
                 docs: DocStore | None = None, fallbacks: bool = True):
        if client is None:
            from anthropic import AsyncAnthropic
            client = AsyncAnthropic()
        self.client = client
        self.model = model or os.getenv("CLAUDE_MODEL", DEFAULT_MODEL)
        self.effort = effort or os.getenv("CLAUDE_SPEC_EFFORT", "low")   # specs are short: favour speed
        self.docs = docs or DocStore()
        self.fallbacks = fallbacks

    def _request(self, system: str, user: str, schema: dict, max_tokens: int = 16000) -> dict:
        req = dict(model=self.model, max_tokens=max_tokens, system=system,
                   messages=[{"role": "user", "content": user}],
                   output_config={"effort": self.effort,
                                  "format": {"type": "json_schema", "schema": schema}})
        if self.fallbacks:
            # If a safety classifier declines, the API reruns the request on a fallback model.
            req.update(betas=["server-side-fallback-2026-07-01"], fallbacks="default")
        return req

    async def __call__(self, component: str, intent: str, data_refs: list[str]) -> AsyncIterator[str]:
        data = self.docs.resolve(data_refs)
        user = f"Visual type: {component}\nWhat it should show: {intent}"
        if data:
            user += f"\n\nData:\n{data}"
        system = WIDGET_SYSTEM if component == WIDGET else SPEC_SYSTEM
        async with self.client.beta.messages.stream(
                **self._request(system, user, component_schema(component))) as stream:
            async for text in stream.text_stream:
                yield text
            final = await stream.get_final_message()
            if final.stop_reason == "refusal":
                raise RuntimeError("the model declined to write this visual")
            if final.stop_reason == "max_tokens":
                raise RuntimeError("the visual was cut off at max_tokens")

    async def classify(self, intent: str) -> str | None:
        """LLM fallback for the rules router: pick a component, the widget, or none."""
        schema = {"type": "object", "properties": {"visual": {"type": "string", "enum": CHOICES}},
                  "required": ["visual"], "additionalProperties": False}
        async with self.client.beta.messages.stream(
                **self._request(CLASSIFY_SYSTEM, intent, schema, max_tokens=2000)) as stream:
            final = await stream.get_final_message()
        if final.stop_reason == "refusal":
            return None
        text = next((b.text for b in final.content if b.type == "text"), "")
        try:
            choice = json.loads(text)["visual"]
        except (ValueError, KeyError, TypeError):
            return None
        return None if choice == "none" else choice


# --------------------------------------------------------------------------- selection


def claude_available() -> bool:
    """True when the Anthropic SDK can find credentials (an API key or `ant auth login`)."""
    if os.getenv("INTELLIGENT_UI_DEMO") == "1":
        return False
    if os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"):
        return True
    return os.path.isdir(os.path.expanduser("~/.config/anthropic"))


def make_writer(docs: DocStore | None = None) -> tuple[Callable, Callable, str]:
    """Return (write_spec, classify, mode). mode is "claude" or "demo"."""
    if claude_available():
        w = ClaudeSpecWriter(docs=docs)
        return w, w.classify, "claude"
    return demo_write_spec, demo_classify, "demo"
