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
GAP = 1.0           # seconds between two requests to the same service
MAX_WAIT = 10.0     # seconds: asked to wait longer, it gives up
CACHE_MAX = 200
CACHE_TTL = 3600
MAX_STOPS = 8
MAX_POINTS = 300


class _Limiter:
    def __init__(self) -> None:
        self.lock = asyncio.Lock()
        self.next_at = 0.0


_places: dict[str, tuple[float, dict]] = {}
_routes: dict[tuple, tuple[float, dict]] = {}
_limiters = {"nominatim": _Limiter(), "osrm": _Limiter()}


class NotFound(Exception):
    """Said to the user as it is."""


def _cache_get(cache: dict, key):
    entry = cache.get(key)
    if entry is None:
        return None
    expires, value = entry
    if time.monotonic() > expires:
        cache.pop(key, None)
        return None
    cache[key] = cache.pop(key)
    return value


def _cache_put(cache: dict, key, value) -> None:
    if key in cache:
        cache.pop(key)
    elif len(cache) >= CACHE_MAX:
        cache.pop(next(iter(cache)))
    cache[key] = (time.monotonic() + CACHE_TTL, value)


async def ask(client: httpx.AsyncClient, turn: _Limiter, gap: float, method: str, url: str, **kw) -> httpx.Response:
    """One question at a time with a pause between, as these free services ask. A busy one gets a second try."""
    async with turn.lock:
        for again in (True, False):
            await asyncio.sleep(max(0.0, turn.next_at - time.monotonic()))
            try:
                res = await client.request(method, url, **kw)
            finally:
                turn.next_at = time.monotonic() + gap
            if res.status_code not in (429, 503) or not again:
                break
            wait = res.headers.get("retry-after", "")
            wait = float(wait) if wait.isdigit() else 2 * gap
            if wait > MAX_WAIT:
                break
            turn.next_at = time.monotonic() + max(gap, wait)
    return res


async def _get(client: httpx.AsyncClient, url: str, params: dict, service: str) -> object:
    res = await ask(client, _limiters[service], GAP, "GET", url, params=params)
    res.raise_for_status()
    return res.json()


async def _place(client: httpx.AsyncClient, name: str) -> dict:
    key = name.strip().lower()
    found = _cache_get(_places, key)
    if found is None:
        hits = await _get(client, GEOCODER, {"q": name, "format": "jsonv2", "limit": 1}, "nominatim")
        if not isinstance(hits, list):
            raise NotFound("the place search returned an unexpected answer")
        if not hits:
            raise NotFound(f'"{name}" was not found on the map')
        try:
            found = {"name": name, "lat": float(hits[0]["lat"]), "lon": float(hits[0]["lon"]), "note": None}
        except (KeyError, TypeError, ValueError) as e:
            raise NotFound("the place search returned an unexpected answer") from e
        _cache_put(_places, key, found)
        return found
    return {**found, "name": name}


def thin(line: list[list[float]], most: int = MAX_POINTS) -> list[list[float]]:
    """The same line with fewer points: those that bend it the most stay (Douglas-Peucker, loosened until it fits)."""
    if len(line) <= 2 or most < 2:
        return [[round(y, 5), round(x, 5)] for y, x in line]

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
    where = "the place search"
    try:
        mode = route.get("mode") if isinstance(route, dict) else None
        if mode not in PROFILES:
            raise NotFound(f'unknown travel mode "{mode}"')
        raw_stops = route.get("stops") if isinstance(route, dict) else None
        names = [s for s in (raw_stops if isinstance(raw_stops, list) else []) if isinstance(s, str) and s.strip()]
        if len(names) > MAX_STOPS:
            raise NotFound(f"a route can have {MAX_STOPS} stops at most, and this one has {len(names)}")
        for name in names:
            stops.append(await _place(own, name))
        if len(stops) < 2:
            raise NotFound("a route needs a start and an end")
        rkey = (mode, tuple((s["lat"], s["lon"]) for s in stops))
        if cached := _cache_get(_routes, rkey):
            return {**cached, "stops": stops}
        where = "the route service"
        path = ";".join(f"{s['lon']},{s['lat']}" for s in stops)
        data = await _get(own, f"{ROUTER}/{PROFILES[mode]}/route/v1/driving/{path}",
                          {"overview": "full", "geometries": "geojson"}, "osrm")
        if not isinstance(data, dict) or data.get("code") != "Ok" or not isinstance(data.get("routes"), list) or not data["routes"]:
            raise NotFound("there is no road between these places")
        best = data["routes"][0]
        try:
            coords = best["geometry"]["coordinates"]
            if not isinstance(coords, list) or len(coords) < 2:
                raise NotFound("there is no road between these places")
            line = thin([[float(lat), float(lon)] for lon, lat in coords])
            km = round(float(best["distance"]) / 1000, 1)
            minutes = round(float(best["duration"]) / 60)
        except (KeyError, TypeError, ValueError) as e:
            raise NotFound("the route service returned an unexpected answer") from e
        result = {"km": km, "minutes": minutes, "stops": stops, "line": line, "problem": None}
        _cache_put(_routes, rkey, result)
        return result
    except NotFound as e:
        return {**nothing, "stops": stops, "problem": str(e)}
    except httpx.HTTPStatusError as e:
        none = where == "the route service" and e.response.status_code == 400   # OSRM's answer when no road joins them
        return {**nothing, "stops": stops, "problem": "there is no road between these places" if none
                else f"{where} answered {e.response.status_code}"}
    except httpx.HTTPError:
        return {**nothing, "stops": stops, "problem": f"{where} didn't answer"}
    finally:
        if client is None:
            await own.aclose()
