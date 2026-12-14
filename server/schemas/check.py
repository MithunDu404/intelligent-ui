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


def faults(component: str, text: str) -> list[str]:
    try:
        spec = COMPONENTS.get(component, Widget).model_validate_json(text, strict=True).model_dump()
    except ValidationError as e:
        return [f"{'.'.join(map(str, p['loc'])) or 'the JSON'}: {p['msg']}" for p in e.errors()[:5]]
    out = list(_off_the_map(spec))[:5]
    needed = NEEDS.get(component)
    if needed and not spec[needed]:
        out.append(f"{needed} is empty")
    if component == "line_chart" and any(not s["points"] for s in spec["series"]):
        out.append("a series has no points")
    if component == "widget" and not spec["html"].strip():
        out.append("html is empty")
    return out
