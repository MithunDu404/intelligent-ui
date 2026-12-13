"""Spec writers: turn (component, intent, data) into a stream of JSON text.

Two implementations share one signature, so the voice bot and the text API never care which runs:

- `demo_write_spec` needs no keys. It streams a canned spec per component, chunk by chunk,
  so the whole pipeline (patches, store, registry, sandbox) can be seen working offline.
- `OpenRouterSpecWriter` asks any model on OpenRouter for the spec with structured outputs,
  so every chunk is a prefix of JSON that validates against that component's schema.
"""
from __future__ import annotations

import asyncio
import json
import os
from collections.abc import AsyncIterator, Callable

from schemas.components import COMPONENTS, Widget
from schemas.strict_check import to_strict

from app import model_settings
from app.model_settings import DEFAULT_MODEL  # noqa: F401  (re-exported)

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
        "<style>.in{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px}"
        ".in label{display:grid;gap:4px}.in input{width:100%;box-sizing:border-box}"
        "#out{font-size:32px;line-height:1.3}.pay{margin:20px 0 0}</style>"
        "<div class=in><label>Loan amount, ₹<input id=p type=number value=500000></label>"
        "<label>Interest, % a year<input id=r type=number value=9></label>"
        "<label>Months<input id=n type=number value=60></label></div>"
        "<p class=pay>Monthly payment<br><b id=out></b></p>"
        "<script>function calc(){var p=+document.getElementById('p').value,"
        "r=+document.getElementById('r').value/1200,n=+document.getElementById('n').value;"
        "var e=r?p*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1):p/n;"
        "document.getElementById('out').textContent='₹'+Math.round(e).toLocaleString('en-IN');host.emit('emi',{emi:e});}"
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


# --------------------------------------------------------------------------- OpenRouter writer

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
SPEC_SYSTEM = (
    "You write the data for one visual that appears next to an assistant's answer. "
    "Fill the JSON schema you are given with real content drawn from the request and the data. "
    "Keep labels short. Use only facts present in the request or data; if a number is not given, "
    "do not invent it, and prefer a table or diagram that needs no numbers. "
    "When the data holds a current version, keep its labels, numbers and order except where a change was asked for. "
    "For a diagram, write valid Mermaid source. For math, write LaTeX without $ delimiters."
)
WIDGET_SYSTEM = (
    "You write a small self-contained interactive HTML widget (inline <style> and <script>, no external "
    "requests, no forms that submit). It runs in a sandboxed iframe with no network. To report what the "
    "user did, call host.emit(name, payload). Keep it under 150 lines. "
    "The page already styles text, headings, labels, inputs, sliders, buttons and tables, in light and dark, so "
    "write plain elements and only the layout CSS you need. Do not set fonts, a page background, shadows or "
    "gradients, and do not add a title. For any colour use only these CSS variables: --ink, --muted, --rule, "
    "--border, --surface, --mark (the one highlight) and --soft (its quiet version)."
)
CLASSIFY_SYSTEM = (
    "Pick the single best visual for the request, or none if a visual would not help. "
    "bar_chart: values by category. line_chart: values over time. table: comparisons or lists. "
    "diagram: steps, flows, structures. map: places. math: formulas. "
    "widget: something the user should interact with, such as a calculator or simulator."
)
CHOICES = [*COMPONENTS, WIDGET, "none"]


class OpenRouterSpecWriter:
    """Writes specs with any OpenRouter model through its OpenAI-compatible API.

    It asks for structured output (`response_format` json_schema, strict) and tells OpenRouter to route
    only to providers that support it, so the streamed text is a prefix of JSON that fits the schema.
    If the chosen model has no structured-output support at all, it retries once in plain JSON mode
    with the schema in the prompt; the browser validates the result either way."""

    def __init__(self, client=None, model: str | None = None, docs: DocStore | None = None,
                 extra: dict | None = None):
        if client is None:
            from openai import AsyncOpenAI
            client = AsyncOpenAI(base_url=os.getenv("OPENROUTER_BASE_URL", OPENROUTER_BASE_URL),
                                 api_key=os.environ["OPENROUTER_API_KEY"],
                                 default_headers={"X-Title": "Intelligent UI"})
        self.client = client
        if model is None:   # the model chosen on the settings page, in .env, or our default
            chosen = model_settings.resolve("visuals")
            model = chosen["model"]
            if extra is None:
                extra = model_settings.extra_body("visuals")
        self.model = model
        self.extra = dict(extra or {})   # e.g. {"reasoning": {"enabled": False}}
        self.docs = docs or DocStore()

    def _request(self, system: str, user: str, schema: dict, name: str, strict: bool = True) -> dict:
        if strict:
            response_format = {"type": "json_schema",
                               "json_schema": {"name": name, "strict": True, "schema": schema}}
            extra_body = {**self.extra, "provider": {"require_parameters": True}}
        else:   # fallback for models without json_schema support
            system += "\n\nReply with only a JSON object that matches this JSON Schema:\n" + json.dumps(schema)
            response_format, extra_body = {"type": "json_object"}, dict(self.extra)
        return dict(model=self.model, response_format=response_format, extra_body=extra_body,
                    messages=[{"role": "system", "content": system}, {"role": "user", "content": user}])

    async def _stream(self, req: dict) -> AsyncIterator[str]:
        stream = await self.client.chat.completions.create(stream=True, **req)
        async for chunk in stream:
            if not chunk.choices:
                continue
            choice = chunk.choices[0]
            if choice.delta and choice.delta.content:
                yield choice.delta.content
            if choice.finish_reason == "length":
                raise RuntimeError("the visual was cut off at the model's length limit")
            if choice.finish_reason == "content_filter":
                raise RuntimeError("the model declined to write this visual")

    async def __call__(self, component: str, intent: str, data_refs: list[str]) -> AsyncIterator[str]:
        from openai import BadRequestError, NotFoundError

        data = self.docs.resolve(data_refs)
        user = f"Visual type: {component}\nWhat it should show: {intent}"
        if data:
            user += f"\n\nData:\n{data}"
        system = WIDGET_SYSTEM if component == WIDGET else SPEC_SYSTEM
        schema = component_schema(component)
        sent = False
        try:
            async for text in self._stream(self._request(system, user, schema, component)):
                sent = True
                yield text
        except (BadRequestError, NotFoundError):
            if sent:
                raise
            # No provider for this model supports json_schema: plain JSON mode instead.
            async for text in self._stream(self._request(system, user, schema, component, strict=False)):
                yield text

    async def classify(self, intent: str) -> str | None:
        """LLM fallback for the rules router: pick a component, the widget, or none."""
        schema = {"type": "object", "properties": {"visual": {"type": "string", "enum": CHOICES}},
                  "required": ["visual"], "additionalProperties": False}
        try:
            text = "".join([t async for t in self._stream(
                self._request(CLASSIFY_SYSTEM, intent, schema, "pick_visual"))])
            choice = json.loads(text)["visual"]
        except (ValueError, KeyError, TypeError, RuntimeError):
            return None
        return choice if choice in COMPONENTS or choice == WIDGET else None


# --------------------------------------------------------------------------- selection


def llm_available() -> bool:
    """True when an OpenRouter key is set and demo mode isn't forced."""
    return bool(os.getenv("OPENROUTER_API_KEY")) and os.getenv("INTELLIGENT_UI_DEMO") != "1"


def make_writer(docs: DocStore | None = None) -> tuple[Callable, Callable, str]:
    """Return (write_spec, classify, mode). mode is "openrouter" or "demo"."""
    if llm_available():
        w = OpenRouterSpecWriter(docs=docs)
        return w, w.classify, "openrouter"
    return demo_write_spec, demo_classify, "demo"
