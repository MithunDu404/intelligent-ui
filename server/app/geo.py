"""Real roads for a map: place names to coordinates (Nominatim), then the way between them (OSRM).

Both are free services run for OpenStreetMap. They ask for at most one request a second and a User-Agent that
names the app. Only the place names leave this server, never anything about the user."""
from __future__ import annotations

import asyncio
import os
import time

import httpx

GEOCODER = os.getenv("GEOCODER_URL", "https://nominatim.openstreetmap.org/search")
ROUTER = os.getenv("ROUTING_URL", "https://routing.openstreetmap.de")
PROFILES = {"driving": "routed-car", "walking": "routed-foot", "cycling": "routed-bike"}
AGENT = os.getenv("LOOKUP_USER_AGENT", "IntelligentUI/0.1")
GAP = 1.0           # seconds between two requests
MAX_STOPS = 8
MAX_POINTS = 300

_places: dict[str, dict | None] = {}
_turn = asyncio.Lock()
_last = 0.0


class NotFound(Exception):
    """Said to the user as it is."""


async def _get(client: httpx.AsyncClient, url: str, params: dict) -> object:
    global _last
    async with _turn:
        await asyncio.sleep(max(0.0, _last + GAP - time.monotonic()))
        try:
            res = await client.get(url, params=params)
        finally:
            _last = time.monotonic()
    res.raise_for_status()
    return res.json()


async def _place(client: httpx.AsyncClient, name: str) -> dict:
    key = name.strip().lower()
    if key not in _places:
        hits = await _get(client, GEOCODER, {"q": name, "format": "jsonv2", "limit": 1})
        _places[key] = {"name": name, "lat": float(hits[0]["lat"]), "lon": float(hits[0]["lon"]), "note": None} if hits else None
    found = _places[key]
    if not found:
        raise NotFound(f'"{name}" was not found on the map')
    return found


def thin(line: list[list[float]], most: int = MAX_POINTS) -> list[list[float]]:
    """The same line with fewer points: those that bend it the most stay (Douglas-Peucker, loosened until it fits)."""
    def pick(slack: float) -> list[list[float]]:
        keep, todo = {0, len(line) - 1}, [(0, len(line) - 1)]
        while todo:
            a, b = todo.pop()
            (y1, x1), (y2, x2) = line[a], line[b]
            dx, dy = x2 - x1, y2 - y1
            size = (dx * dx + dy * dy) ** 0.5
            far, at = 0.0, 0
            for i in range(a + 1, b):
                y, x = line[i]
                d = abs(dy * (x - x1) - dx * (y - y1)) / size if size else ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
                if d > far:
                    far, at = d, i
            if far > slack:
                keep.add(at)
                todo += [(a, at), (at, b)]
        return [line[i] for i in sorted(keep)]

    slack, out = 0.00002, line
    while len(out) > most:
        out, slack = pick(slack), slack * 2
    return [[round(y, 5), round(x, 5)] for y, x in out]


async def find_route(route: dict, client: httpx.AsyncClient | None = None) -> dict:
    """The road between the stops. When it can't be found, `problem` says why and `stops` holds those that were."""
    stops: list[dict] = []
    nothing = {"km": None, "minutes": None, "line": []}
    own = client or httpx.AsyncClient(timeout=10, headers={"User-Agent": AGENT})
    try:
        names = [s for s in route["stops"] if s.strip()][:MAX_STOPS]
        for name in names:
            stops.append(await _place(own, name))
        if len(stops) < 2:
            raise NotFound("a route needs a start and an end")
        path = ";".join(f"{s['lon']},{s['lat']}" for s in stops)
        data = await _get(own, f"{ROUTER}/{PROFILES[route['mode']]}/route/v1/driving/{path}",
                          {"overview": "full", "geometries": "geojson"})
        if data.get("code") != "Ok" or not data.get("routes"):
            raise NotFound("there is no road between these places")
        best = data["routes"][0]
        line = thin([[lat, lon] for lon, lat in best["geometry"]["coordinates"]])
        return {"km": round(best["distance"] / 1000, 1), "minutes": round(best["duration"] / 60), "stops": stops,
                "line": line, "problem": None}
    except NotFound as e:
        return {**nothing, "stops": stops, "problem": str(e)}
    except httpx.HTTPStatusError as e:
        none = e.response.status_code == 400   # OSRM's answer when no road joins them
        return {**nothing, "stops": stops, "problem": "there is no road between these places" if none
                else f"the route service answered {e.response.status_code}"}
    except httpx.HTTPError:
        return {**nothing, "stops": stops, "problem": "the route service didn't answer"}
    finally:
        if client is None:
            await own.aclose()
