"""What a visual needs from the outside world. The model writes names; the server finds the real thing and adds it."""
from loguru import logger

from app import chem, geo, media


def fallback_found(component: str, spec: dict | None, reason: str = "the service that looks it up had a problem") -> dict | None:
    """A schema-valid `found` with a short error reason, so a failed lookup never drops a written visual."""
    if component == "map" and spec and spec.get("route"):
        return {"found": {"km": None, "minutes": None, "stops": [], "line": [], "problem": reason}}
    if component == "photos" and spec:
        photos = spec.get("photos")
        n = min(len(photos), 6) if isinstance(photos, list) else 0
        return {"found": {"files": [None] * n, "problem": reason}}
    if component == "video" and spec:
        return {"found": {"files": [None], "problem": reason}}
    if component == "sound" and spec and spec.get("query") and not spec.get("tones"):
        return {"found": {"files": [None], "problem": reason}}
    if component == "molecule" and spec:
        return {"found": {"name": None, "formula": None, "weight": None, "systematic": None, "page": None,
                          "flat": None, "solid": None, "structure": None, "parts": [], "problem": reason}}
    return None


async def look_up(component: str, spec: dict | None) -> dict | None:
    """The fields to add to a finished spec, or None when it needs nothing."""
    try:
        if component == "map" and spec and spec.get("route"):
            return {"found": await geo.find_route(spec["route"])}
        if component == "photos" and spec:
            return {"found": await media.find("image", [p["query"] for p in spec.get("photos") or []])}
        if component == "video" and spec:
            return {"found": await media.find("video", [spec.get("query") or ""])}
        if component == "sound" and spec and spec.get("query") and not spec.get("tones"):
            return {"found": await media.find("audio", [spec["query"]])}
        if component == "molecule" and spec:
            return {"found": await chem.find(spec.get("name") or "", bool(spec.get("large")), spec.get("pdb_id"))}
        return None
    except Exception:
        logger.exception("lookup failed for {}", component)
        return fallback_found(component, spec)
