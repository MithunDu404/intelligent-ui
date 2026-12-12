"""Rules router: picks a component for show_visual before any model writes a spec.
Cheap, fast and predictable; an LLM classifier is only the fallback."""
import re

RULES: list[tuple[str, re.Pattern, str]] = [
    ("map",   re.compile(r"\b(map|where is|route|directions|near(by)?|location)\b", re.I), "map"),
    ("math",  re.compile(r"\b(equation|formula|integral|derivative|prove|latex)\b", re.I), "math"),
    ("diagram", re.compile(r"\b(flow|steps|process|architecture|diagram|sequence|pipeline)\b", re.I), "diagram"),
    ("table", re.compile(r"\b(compare|comparison|table|list of|vs\.?|versus)\b", re.I), "table"),
    ("line",  re.compile(r"\b(trend|over time|per (day|week|month|year)|growth|history)\b", re.I), "line_chart"),
    ("bar",   re.compile(r"\b(by|per|breakdown|top \d+|ranking|share)\b", re.I), "bar_chart"),
]
HINTS = {"chart": "bar_chart", "table": "table", "diagram": "diagram", "map": "map", "math": "math"}


def route(intent: str, kind_hint: str) -> str | None:
    if kind_hint in ("code", "widget"):
        return None                      # Tier 2: handled by the sandboxed widget writer, not the registry
    for _name, pattern, component in RULES:
        if pattern.search(intent):
            if kind_hint == "chart" and component not in ("bar_chart", "line_chart"):
                continue                 # the model said chart: only accept chart rules
            return component
    return HINTS.get(kind_hint)          # fall back to the model's hint; "auto" with no rule -> None
