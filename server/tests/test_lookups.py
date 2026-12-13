import json

import httpx
import pytest

from app import geo
from app.guides import DIAGRAMS, GUIDES, guide_for
from app.lookups import look_up
from app.spec_writer import DEMO_SPECS
from schemas.components import COMPONENTS, visual_adapter
from schemas.streamer import PatchStreamer

PLACES = {"Howrah Station": (22.58, 88.34), "Victoria Memorial": (22.54, 88.34), "Port Blair": (11.6, 92.7)}


@pytest.fixture(autouse=True)
def quick(monkeypatch):
    monkeypatch.setattr(geo, "GAP", 0)
    monkeypatch.setattr(geo, "_places", {})


def service(seen=None, route=None):
    """Stands in for the two map services."""
    def answer(req: httpx.Request):
        if seen is not None:
            seen.append(req)
        if "search" in req.url.path:
            hit = PLACES.get(req.url.params["q"])
            return httpx.Response(200, json=[{"lat": str(hit[0]), "lon": str(hit[1])}] if hit else [])
        return route or httpx.Response(200, json={"code": "Ok", "routes": [{"distance": 6800, "duration": 720, "geometry": {
            "coordinates": [[88.34, 22.58], [88.35, 22.56], [88.34, 22.54]]}}]})
    return httpx.AsyncClient(transport=httpx.MockTransport(answer), headers={"User-Agent": geo.AGENT})


def ask(*stops, mode="driving"):
    return {"stops": list(stops), "mode": mode}


@pytest.mark.asyncio
async def test_a_route_is_found_and_fits_the_schema():
    seen = []
    found = await geo.find_route(ask("Howrah Station", "Victoria Memorial", mode="walking"), service(seen))
    assert (found["km"], found["minutes"], found["problem"]) == (6.8, 12, None)
    assert found["line"][0] == [22.58, 88.34]          # latitude first, the other way round from the service
    assert "/routed-foot/" in str(seen[-1].url)
    assert all("intelligentui" in r.headers["user-agent"].lower() for r in seen)
    visual_adapter.validate_python({"component": "map", "title": "T", "markers": [], "lines": None, "areas": None,
                                    "route": ask("Howrah Station", "Victoria Memorial"), "found": found})


@pytest.mark.asyncio
async def test_the_same_place_is_asked_for_once():
    seen = []
    client = service(seen)
    for _ in range(2):
        await geo.find_route(ask("Howrah Station", "Victoria Memorial"), client)
    assert len([r for r in seen if "search" in r.url.path]) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("stops,route,problem", [
    (("Howrah Station", "Atlantis"), None, '"Atlantis" was not found on the map'),
    (("Howrah Station",), None, "a route needs a start and an end"),
    (("Howrah Station", "Port Blair"), httpx.Response(400, json={"code": "NoRoute"}), "there is no road between these places"),
    (("Howrah Station", "Port Blair"), httpx.Response(503), "the route service answered 503"),
])
async def test_what_goes_wrong_is_said(stops, route, problem):
    found = await geo.find_route(ask(*stops), service(route=route))
    assert found["problem"] == problem and found["km"] is None and found["line"] == []
    assert found["stops"][0]["name"] == "Howrah Station"     # what was found is still shown


def test_a_long_road_keeps_its_ends_and_its_bends():
    line = [[0.0, i / 1000] for i in range(1000)] + [[i / 1000, 1.0] for i in range(1000)]
    out = geo.thin(line, most=20)
    assert len(out) <= 20 and out[0] == [0.0, 0.0] and out[-1] == [0.999, 1.0] and [0.0, 1.0] in out


@pytest.mark.asyncio
async def test_only_a_route_is_looked_up(monkeypatch):
    async def fake(route):
        return {"km": 1}
    monkeypatch.setattr(geo, "find_route", fake)
    assert await look_up("map", {"route": ask("A", "B")}) == {"found": {"km": 1}}
    assert await look_up("map", {"route": None}) is None
    assert await look_up("bar_chart", {"title": "T"}) is None


def test_what_was_found_is_one_more_patch():
    s = PatchStreamer("v")
    s.feed('{"title": "T"}')
    env = s.add({"found": {"km": 1}})
    assert env["seq"] == 2 and env["ops"] == [{"op": "add", "path": "/found", "value": {"km": 1}}]
    assert s.snapshot()["spec"] == {"title": "T", "found": {"km": 1}}


def test_each_kind_has_a_valid_sample():
    for name in COMPONENTS:
        visual_adapter.validate_json(json.dumps(DEMO_SPECS[name]))
    assert set(GUIDES) <= set(COMPONENTS)


@pytest.mark.parametrize("intent,kind", [
    ("the states of an order", "state"), ("database schema for a blog", "er"), ("a class diagram of animals", "class"),
    ("gantt chart for the launch", "gantt"), ("effort vs impact of our ideas", "quadrant"), ("how a login works", "flowchart"),
    ("git branching for a team", "git"), ("the TCP handshake", "sequence"),
])
def test_the_diagram_example_fits_the_request(intent, kind):
    example = next(text for name, _, text in DIAGRAMS if name == kind)
    assert example in guide_for("diagram", intent)
