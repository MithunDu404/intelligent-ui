"""Faults found by going through the whole app, kept from coming back."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import connectors as cn
from app import memory, media, router, spec_writer, voice_api
from app.main import app
from schemas.check import faults


def page():
    return TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 50000), headers={"origin": "http://localhost:8000"})


@pytest.mark.parametrize("url, path", [("/api/memory", memory.path), ("/api/connectors", cn.path)])
def test_a_damaged_file_is_said_and_never_written_over(url, path):
    path().write_text("[{", encoding="utf-8")
    r = page().get(url)
    assert r.status_code == 500 and "can't be read" in r.json()["detail"]
    if url == "/api/memory":
        assert page().post(url, json={"text": "new"}).status_code == 500
    assert path().read_text(encoding="utf-8") == "[{"


def test_a_connector_is_renamed_but_two_never_share_a_name():
    cn.save([cn.Connector(id="a", name="Shop", url="https://a.example/mcp"), cn.Connector(id="b", name="Bank", url="https://b.example/mcp")])
    assert page().patch("/api/connectors/a", json={"name": "  My   shop "}).json()["connectors"][0]["name"] == "My shop"
    for name in ("bank", " "):
        assert page().patch("/api/connectors/a", json={"name": name}).status_code == 400
    assert page().patch("/api/connectors/b", json={"name": "BANK"}).status_code == 200
    assert page().post("/api/connectors", json={"name": "bank", "url": "https://c.example/mcp"}).status_code == 400
    assert [c.name for c in cn.load()] == ["My shop", "BANK"]


@pytest.mark.parametrize("intent, plotted", [("graph of costs per month", False), ("plot of logistics spending", False), ("graph of sin x", True), ("curve of log(x)", True)])
def test_words_that_only_begin_like_a_function_are_not_plotted(intent, plotted):
    assert (router.route(intent, "none") == "plot") is plotted


@pytest.mark.anyio
async def test_braces_in_the_words_before_the_answer_are_skipped():
    async def chunks():
        for part in ("Using {curly} form: ", '{"a": ', '"}"}', " done"):
            yield part
    assert json.loads("".join([c async for c in spec_writer._unwrap_json(chunks())])) == {"a": "}"}


def test_hindi_and_bengali_words_are_found_whole():
    assert media._words("ताजमहल की तस्वीर") == ["ताजमहल", "तस्वीर"]
    assert "হাওড়া" in media._words("হাওড়া ব্রিজ")


@pytest.mark.parametrize("component, spec, why", [
    ("sankey", {"title": "t", "unit": None, "flows": [{"source": "a", "target": "b", "value": 1}, {"source": "b", "target": "a", "value": 1}]}, "circle"),
    ("pie_chart", {"title": "t", "unit": None, "slices": [{"label": "a", "value": 0}, {"label": "b", "value": 0}]}, "every value is zero"),
    ("gauge", {"title": "t", "unit": None, "value": 1, "min": 5, "max": 5}, "max must be above min"),
])
def test_the_model_is_told_when_its_numbers_cannot_be_drawn(component, spec, why):
    assert any(why in f for f in faults(component, json.dumps({"component": component, **spec})))


def test_a_strange_host_or_deepgram_answer_is_not_a_crash(monkeypatch):
    monkeypatch.setenv("DEEPGRAM_API_KEY", "x")
    real = httpx.AsyncClient
    monkeypatch.setattr(voice_api.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(lambda r: httpx.Response(200, text="<html>"))))
    assert page().post("/api/voice-agent/stt-token").status_code == 502
    assert page().get("/api/memory", headers={"host": "[bad"}).status_code < 500
