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

from app import keys, model_settings
from app.guides import guide_for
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
    return to_strict(model.model_json_schema(), for_model=True)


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
    "pie_chart": {"component": "pie_chart", "title": "Where a month's salary goes", "unit": "₹",
                  "slices": [{"label": "Rent", "value": 18000}, {"label": "Food", "value": 11000}, {"label": "Savings", "value": 9000},
                             {"label": "Travel", "value": 4500}, {"label": "Fun", "value": 3500}]},
    "scatter_chart": {"component": "scatter_chart", "title": "Study time and marks", "x_label": "Hours a week", "y_label": "Marks",
                      "size_label": None, "points": [{"label": n, "group": None, "x": x, "y": y, "size": None} for n, x, y in
                                                     [("Asha", 4, 52), ("Ravi", 7, 61), ("Meera", 10, 74), ("Kabir", 12, 71), ("Tara", 15, 88)]]},
    "heatmap": {"component": "heatmap", "title": "Visits by day and time", "unit": "visits", "columns": ["Morning", "Noon", "Evening", "Night"],
                "rows": [{"label": d, "values": v} for d, v in
                         [("Mon", [12, 30, 44, 18]), ("Wed", [15, 28, 51, 20]), ("Fri", [10, 35, 72, 41]), ("Sun", [34, 60, 58, 22])]]},
    "radar_chart": {"component": "radar_chart", "title": "Two phones compared", "unit": None,
                    "axes": [{"label": a, "max": 10} for a in ("Camera", "Battery", "Speed", "Screen", "Price")],
                    "rows": [{"label": "Phone A", "values": [9, 6, 8, 9, 5]}, {"label": "Phone B", "values": [6, 9, 7, 7, 9]}]},
    "gauge": {"component": "gauge", "title": "Savings goal", "unit": "%", "value": 62, "min": 0, "max": 100},
    "funnel": {"component": "funnel", "title": "From visit to order", "unit": None,
               "stages": [{"label": "Visited", "value": 8200}, {"label": "Added to cart", "value": 2400}, {"label": "Started checkout", "value": 1300},
                          {"label": "Paid", "value": 940}]},
    "sankey": {"component": "sankey", "title": "Where the electricity goes", "unit": "units",
               "flows": [{"source": "Solar", "target": "Home", "value": 120}, {"source": "Grid", "target": "Home", "value": 210},
                         {"source": "Home", "target": "Cooling", "value": 160}, {"source": "Home", "target": "Kitchen", "value": 110},
                         {"source": "Home", "target": "Lights", "value": 60}]},
    "treemap": {"component": "treemap", "title": "What fills the disk", "unit": "GB",
                "items": [{"label": "Media", "parent": None, "value": None}, {"label": "Videos", "parent": "Media", "value": 180},
                          {"label": "Photos", "parent": "Media", "value": 95}, {"label": "Work", "parent": None, "value": None},
                          {"label": "Projects", "parent": "Work", "value": 70}, {"label": "Documents", "parent": "Work", "value": 22},
                          {"label": "System", "parent": None, "value": 60}]},
    "box_plot": {"component": "box_plot", "title": "Delivery time by city", "unit": "minutes",
                 "groups": [{"label": "Delhi", "min": 18, "q1": 27, "median": 34, "q3": 43, "max": 62},
                            {"label": "Mumbai", "min": 22, "q1": 33, "median": 41, "q3": 52, "max": 75},
                            {"label": "Kolkata", "min": 15, "q1": 24, "median": 29, "q3": 37, "max": 51}]},
    "candlestick": {"component": "candlestick", "title": "A share's week", "unit": "₹",
                    "candles": [{"date": f"2026-11-{d:02}", "open": o, "high": h, "low": lo, "close": c} for d, o, h, lo, c in
                                [(2, 410, 422, 405, 418), (3, 418, 431, 415, 428), (4, 428, 430, 411, 414), (5, 414, 420, 402, 406), (6, 406, 425, 404, 423)]]},
    "code": {"component": "code", "title": "Binary search", "language": "python",
             "lines": ["def binary_search(items, wanted):", "    low, high = 0, len(items) - 1", "    while low <= high:",
                       "        middle = (low + high) // 2", "        if items[middle] == wanted:", "            return middle",
                       "        if items[middle] < wanted:", "            low = middle + 1", "        else:", "            high = middle - 1", "    return None"],
             "notes": [{"line": 4, "text": "Looks at the middle of what is left, so each step halves the work."}]},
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

SPEC_SYSTEM = (
    "You write the data for one visual that appears next to an assistant's answer. "
    "Fill the JSON schema you are given with real content drawn from the request and the data. "
    "Keep labels short. Use only facts present in the request or data; if a number is not given, "
    "do not invent it, and prefer a table or diagram that needs no numbers. "
    "When the data holds a current version, keep its labels, numbers and order except where a change was asked for. "
    "For a diagram, write valid Mermaid source. For math, write LaTeX without $ delimiters. "
    "unit is what the numbers count, such as %, ₹ or km, and never part of a label or a value."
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
    "bar_chart: one value per category. line_chart: values over time, or several series side by side or stacked. "
    "pie_chart: parts of one whole. scatter_chart: how two measures of the same things go together. heatmap: a value for each pair, "
    "such as day and hour. radar_chart: things scored on several qualities. gauge: one value against a limit or goal. "
    "funnel: how many are left after each step. sankey: amounts flowing from some places to others. treemap: parts within parts. "
    "box_plot: how values are spread in each group. candlestick: open, high, low and close prices. table: comparisons or lists. "
    "diagram: steps, flows, structures, states, schedules, mind maps. map: places, routes, areas. math: formulas. code: code to read. "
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
            client = AsyncOpenAI(base_url=os.getenv("OPENROUTER_BASE_URL", keys.OPENROUTER_BASE_URL),
                                 api_key=keys.get("openrouter"),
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
        if guide := guide_for(component, intent):
            user += f"\n\nHow to write it: {guide}"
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
    return bool(keys.get("openrouter")) and os.getenv("INTELLIGENT_UI_DEMO") != "1"


def make_writer(docs: DocStore | None = None) -> tuple[Callable, Callable, str]:
    """Return (write_spec, classify, mode). mode is "openrouter" or "demo"."""
    if llm_available():
        w = OpenRouterSpecWriter(docs=docs)
        return w, w.classify, "openrouter"
    return demo_write_spec, demo_classify, "demo"
