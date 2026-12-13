"""What a visual needs from the outside world. The model writes names; the server finds the real thing and adds it."""
from app import geo


async def look_up(component: str, spec: dict | None) -> dict | None:
    """The fields to add to a finished spec, or None when it needs nothing."""
    if component == "map" and spec and spec.get("route"):
        return {"found": await geo.find_route(spec["route"])}
    return None
