"""What a visual needs from the outside world. The model writes names; the server finds the real thing and adds it."""
from app import chem, geo, media


async def look_up(component: str, spec: dict | None) -> dict | None:
    """The fields to add to a finished spec, or None when it needs nothing."""
    if component == "map" and spec and spec.get("route"):
        return {"found": await geo.find_route(spec["route"])}
    if component == "photos" and spec:
        return {"found": await media.find("image", [p["query"] for p in spec.get("photos") or []])}
    if component == "video" and spec:
        return {"found": await media.find("video", [spec.get("query") or ""])}
    if component == "sound" and spec and spec.get("query"):
        return {"found": await media.find("audio", [spec["query"]])}
    if component == "molecule" and spec:
        return {"found": await chem.find(spec.get("name") or "", bool(spec.get("large")), spec.get("pdb_id"))}
    return None
