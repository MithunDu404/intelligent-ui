"""What is wrong with a finished visual, in words the model can act on."""
from collections.abc import Iterator

from pydantic import ValidationError

from schemas.components import COMPONENTS, Widget

# The list each visual can't do without. The schema can't say so: strict mode has no minimum lengths.
NEEDS = {
    "bar_chart": "bars", "line_chart": "series", "pie_chart": "slices", "funnel": "stages", "scatter_chart": "points",
    "heatmap": "rows", "radar_chart": "axes", "sankey": "flows", "treemap": "items", "box_plot": "groups",
    "candlestick": "candles", "table": "columns", "code": "lines", "timeline": "events", "plot": "curves",
    "geometry": "points", "network": "nodes", "drawing": "parts", "animation": "parts", "photos": "photos", "scene3d": "solids",
}


def _off_the_map(value) -> Iterator[str]:
    if isinstance(value, dict):
        lat, lon = value.get("lat"), value.get("lon")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and not (-90 <= lat <= 90 and -180 <= lon <= 180):
            yield f"{value.get('name') or 'a place'} is at lat {lat}, lon {lon}, which is not on the earth"
        value = value.values()
    elif not isinstance(value, list):
        return
    for inner in value:
        yield from _off_the_map(inner)


def _goes_round(links: list[tuple[str, str]]) -> bool:
    to: dict[str, list[str]] = {}
    for a, b in links:
        to.setdefault(a, []).append(b)
    left = {b: sum(x == b for _, x in links) for pair in links for b in pair}
    free = [p for p, n in left.items() if not n]
    while free:
        for b in to.get(free.pop(), ()):
            left[b] -= 1
            if not left[b]:
                free.append(b)
    return any(left.values())


def _wrong_numbers(component: str, spec: dict) -> Iterator[str]:
    """What the page can't draw (`problemOf` in web/src/kinds.ts). Keep the two in step."""
    if component in ("pie_chart", "funnel", "sankey", "treemap"):
        values = [x["value"] or 0 for x in spec[NEEDS[component]]]
        if any(v < 0 for v in values):
            yield "a value is below zero"
        elif component != "funnel" and values and not any(values):
            yield "every value is zero"
    if component == "sankey" and _goes_round([(f["source"], f["target"]) for f in spec["flows"]]):
        yield "the flows go round in a circle"
    if component == "treemap" and _goes_round([(i["parent"], i["label"]) for i in spec["items"] if i["parent"] and i["parent"] != i["label"]]):
        yield "the items go round in a circle: one is inside itself"
    if component == "gauge" and spec["max"] <= spec["min"]:
        yield "max must be above min"
    if component == "radar_chart":
        if 0 < len(spec["axes"]) < 3:
            yield "a radar chart needs three or more axes"
        if any(a["max"] <= 0 for a in spec["axes"]):
            yield "the max of an axis must be above zero"
        if not spec["rows"]:
            yield "rows is empty"
        if any(v is not None and v < 0 for r in spec["rows"] for v in r["values"]):
            yield "a value is below zero"
    if component == "box_plot":
        for g in spec["groups"]:
            if not g["min"] <= g["q1"] <= g["median"] <= g["q3"] <= g["max"]:
                yield f"the numbers of {g['label']} must go up from min to max"
    if component == "candlestick":
        for c in spec["candles"]:
            if c["low"] > min(c["open"], c["close"]) or c["high"] < max(c["open"], c["close"]):
                yield f"on {c['date']} open or close is outside low and high"
    if component == "heatmap" and not spec["columns"]:
        yield "columns is empty"
    if component == "table" and not spec["rows"]:
        yield "rows is empty"
    if component == "globe" and not spec["places"] and not spec["countries"]:
        yield "places and countries are both empty"
    if component == "sound" and not (spec["query"] or "").strip() and not spec["tones"]:
        yield "it needs a query or tones"
    if component == "score" and not any(line.strip().startswith("K:") for line in spec["abc"].splitlines()):
        yield "abc has no key line (K:)"


def faults(component: str, text: str) -> list[str]:
    try:
        spec = COMPONENTS.get(component, Widget).model_validate_json(text, strict=True).model_dump()
    except ValidationError as e:
        return [f"{'.'.join(map(str, p['loc'])) or 'the JSON'}: {p['msg']}" for p in e.errors()[:5]]
    out = [*_off_the_map(spec), *_wrong_numbers(component, spec)][:5]
    needed = NEEDS.get(component)
    if needed and not spec[needed]:
        out.append(f"{needed} is empty")
    if component == "line_chart" and any(not s["points"] for s in spec["series"]):
        out.append("a series has no points")
    if component == "widget" and not spec["html"].strip():
        out.append("html is empty")
    return out
