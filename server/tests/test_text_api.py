import json

import jsonpatch
import pytest
from fastapi.testclient import TestClient

from app.spec_writer import DocStore, demo_classify, demo_write_spec
from app.text_api import VisualizeRequest, visualize_events
from schemas.components import visual_adapter


def parse(events: list[str]):
    out = []
    for e in events:
        lines = dict(line.split(": ", 1) for line in e.strip().split("\n"))
        out.append((lines.get("event", "message"), json.loads(lines["data"])))
    return out


async def run(text, kind="auto"):
    writer = lambda c, i, r: demo_write_spec(c, i, r, delay=0)  # noqa: E731
    return parse([e async for e in visualize_events(VisualizeRequest(text=text, kind_hint=kind),
                                                    writer, demo_classify, "demo")])


@pytest.mark.asyncio
async def test_text_task_streams_patches_that_rebuild_a_valid_spec(monkeypatch):
    monkeypatch.setattr("app.text_api.BEAT", 0)
    evs = await run("compare the three phone plans")
    assert evs[0][1]["type"] == "session" and evs[0][1]["mode"] == "demo"
    assert evs[1][1] == {"type": "picked", "visual_id": evs[1][1]["visual_id"], "component": "table"}
    envs = [d for kind, d in evs if kind == "message"]
    assert envs[0]["type"] == "ui.render" and len(envs) > 2
    doc = envs[0]["spec"]
    for e in envs[1:]:
        doc = jsonpatch.apply_patch(doc, e["ops"])
    assert visual_adapter.validate_python(doc).component == "table"
    assert evs[-1][1]["type"] == "done"


@pytest.mark.asyncio
async def test_widget_hint_goes_to_the_sandbox_tier():
    evs = await run("a calculator for loan EMIs", "widget")
    assert evs[1][1]["component"] == "widget"


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["line_chart", "bar_chart", "table", "diagram", "map", "math"])
async def test_a_named_visual_is_used_whatever_the_words_suggest(kind):
    evs = await run("compare sales by region on a map", kind)
    assert evs[1][1]["component"] == kind


@pytest.mark.asyncio
async def test_data_reaches_the_writer_but_does_not_pick_the_visual():
    seen = []

    async def writer(component, intent, refs):
        seen.append((component, intent, writer.docs.resolve(refs)))
        yield json.dumps({"component": component})

    writer.docs = DocStore()
    req = VisualizeRequest(text="the plans side by side, as a table", data="trend over time: Jan 1, Feb 2")
    parse([e async for e in visualize_events(req, writer, demo_classify, "demo")])
    component, intent, data = seen[0]
    assert component == "table" and "trend" not in intent and "Jan 1, Feb 2" in data


@pytest.mark.asyncio
async def test_no_rule_and_no_classifier_means_no_visual():
    evs = await run("hello there")
    assert evs[-1][1]["type"] == "none"


def test_http_endpoint_in_demo_mode(monkeypatch):
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "1")
    from app.main import app
    c = TestClient(app, headers={"origin": "http://testserver"})
    assert c.get("/api/health").json() == {"ok": True, "mode": "demo", "model": None, "charts": "visuals", "hosted": False}
    r = c.post("/api/visualize", json={"text": "how the login flow works", "kind_hint": "auto"})
    assert r.headers["content-type"].startswith("text/event-stream")
    assert '"component":"diagram"' in r.text and '"type":"done"' in r.text
    assert c.post("/api/visualize", json={"text": ""}).status_code == 422


def test_health_names_the_openrouter_model(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test")
    monkeypatch.setenv("OPENROUTER_MODEL", "google/gemini-2.5-flash")
    body = TestClient(app).get("/api/health").json()
    assert body == {"ok": True, "mode": "openrouter", "model": "google/gemini-2.5-flash", "charts": "voice", "hosted": False}


@pytest.mark.asyncio
async def test_an_answer_with_no_visual_in_it_is_an_error():
    async def bad_writer(c, i, r):
        yield "sorry, no json here"

    bad = parse([e async for e in visualize_events(VisualizeRequest(text="compare a", kind_hint="table"),
                                                    bad_writer, demo_classify, "demo")])
    assert bad[-1][1]["type"] == "error"


@pytest.mark.asyncio
async def test_lookup_failure_keeps_written_visual_with_problem(monkeypatch):
    from app import geo

    async def map_writer(c, i, r):
        yield json.dumps({"component": "map", "title": "Trip", "markers": [], "lines": None, "areas": None,
                          "route": {"stops": ["A", "B"], "mode": "driving"}})

    async def boom(route):
        raise RuntimeError("boom")

    monkeypatch.setattr(geo, "find_route", boom)
    evs = parse([e async for e in visualize_events(VisualizeRequest(text="route from A to B", kind_hint="map"),
                                                    map_writer, demo_classify, "demo")])
    envs = [d for k, d in evs if k == "message"]
    doc = envs[0]["spec"]
    for e in envs[1:]:
        doc = jsonpatch.apply_patch(doc, e["ops"])
    assert doc["title"] == "Trip" and doc["found"]["problem"]
    assert evs[-1][1]["type"] == "done"


def test_visualize_demo_skips_lookups_and_enforces_same_site_and_budget(monkeypatch):
    from app import text_api, voice_api
    from app.main import app

    called = []
    async def spy_lookup(*a):
        called.append(a)
        return None
    monkeypatch.setattr(text_api, "look_up", spy_lookup)
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "1")
    c = TestClient(app, headers={"origin": "http://testserver"})
    assert c.post("/api/visualize", json={"text": "route from A to B", "kind_hint": "map"}).status_code == 200
    assert not called
    assert c.post("/api/visualize", json={"text": "hi"}, headers={"sec-fetch-site": "cross-site"}).status_code == 403

    monkeypatch.delenv("INTELLIGENT_UI_DEMO")
    monkeypatch.setenv("VOICE_AGENT_BUDGET_USD", "1.0")
    monkeypatch.setitem(voice_api.spent, "usd", 1.5)
    assert c.post("/api/visualize", json={"text": "hi"}).status_code == 402


def writes(*answers):
    """A writer that gives these answers in turn, and keeps what it was asked."""
    left, seen = list(answers), []

    async def writer(component, intent, refs):
        seen.append((intent, writer.docs.resolve(refs)))
        text = left.pop(0)
        for i in range(0, len(text), 20):
            yield text[i:i + 20]
    writer.docs = DocStore()
    return writer, seen


GOOD = json.dumps({"component": "map", "title": "Delhi", "markers": [{"name": "Delhi", "lat": 28.6, "lon": 77.2, "note": None}],
                   "lines": None, "areas": None, "route": None})


@pytest.mark.asyncio
@pytest.mark.parametrize("bad,why", [(GOOD.replace("28.6", "286"), "not on the earth"), (GOOD[:-30], "the JSON"),
                                     (GOOD.replace("77.2", '"77.2"'), "valid number")])
async def test_a_wrong_visual_is_asked_for_once_more_with_the_reason(bad, why):
    writer, seen = writes(bad, GOOD)
    evs = parse([e async for e in visualize_events(VisualizeRequest(text="Delhi on a map", kind_hint="map"), writer, demo_classify, "x")])
    envs = [d for k, d in evs if k == "message"]
    doc = envs[0]["spec"]
    for e in envs[1:]:
        doc = jsonpatch.apply_patch(doc, e["ops"])
    assert doc == json.loads(GOOD) and evs[-1][1]["type"] == "done"
    assert why in seen[1][1] and seen[0] == ("Delhi on a map", "")       # the question is sent once, not again as data


@pytest.mark.asyncio
async def test_a_visual_that_is_wrong_twice_is_an_error_not_done():
    empty = json.dumps({"component": "bar_chart", "title": "Sales", "unit": None, "bars": []})
    writer, seen = writes(empty, empty)
    evs = parse([e async for e in visualize_events(VisualizeRequest(text="sales", kind_hint="bar_chart"), writer, demo_classify, "x")])
    assert len(seen) == 2 and evs[-1][1]["type"] == "error" and "bars is empty" in evs[-1][1]["message"]


@pytest.mark.asyncio
async def test_a_visual_that_never_ends_is_stopped():
    async def endless(c, i, r):
        yield '{"component":"table","title":"'
        while True:
            yield "x" * 1000
    evs = parse([e async for e in visualize_events(VisualizeRequest(text="x", kind_hint="table"), endless, demo_classify, "x")])
    assert evs[-1][1]["type"] == "error" and "too long" in evs[-1][1]["message"]


def test_a_failure_is_told_in_words_not_as_the_providers_raw_body():
    import httpx
    import openai
    from app.text_api import said

    def status(code, body):
        return openai.APIStatusError(f"Error code: {code} - {body}", response=httpx.Response(code, request=httpx.Request("POST", "https://x")), body=body)
    assert said(status(402, {"error": {"message": "Insufficient credits", "code": 402}})) == "the key has used up its credit or its spending limit"
    assert said(status(401, {"error": {"message": "No auth"}})) == "OpenRouter didn't accept the key"
    assert said(status(500, {"error": {"message": "Upstream broke."}})) == "the AI model's service said: Upstream broke"
    assert said(status(503, None)) == "the AI model's service failed (503)"
    assert said(json.JSONDecodeError("Expecting value", "x", 0)) == "the AI model wrote something that can't be read"
    assert said(RuntimeError("it grew far too long")) == "it grew far too long"
    assert said(KeyError("spec")) == "something went wrong on the server (KeyError)"
    from app.decide import DecisionFailed
    assert said(DecisionFailed("Gemini Decision didn't answer.")) == "Gemini Decision didn't answer."
