"""Gemini Decision API integration: request shape, visual choice, memory filter, photo ranking and drawing check."""
import base64
import json

import httpx
import httpx2
import pytest
from fastapi.testclient import TestClient
from openai import AsyncOpenAI

from app import decide, media, memory, model_settings as ms
from app.main import app
from app.spec_writer import CHOICES, CHOICE_CRITERIA, OpenRouterSpecWriter
from app.text_api import VisualizeRequest, visualize_events


def page(host="localhost", client="127.0.0.1"):
    return TestClient(app, base_url=f"http://{host}:8000", client=(client, 50000), headers={"origin": f"http://{host}:8000"})


def mock_http(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def fake_openrouter(reply_visual: str, seen: list):
    def handler(req: httpx.Request):
        seen.append(json.loads(req.content))
        body = (
            'data: {"id":"g","object":"chat.completion.chunk","created":1,"model":"a/b","choices":[{"index":0,"delta":{"role":"assistant","content":""},"finish_reason":null}]}\n\n'
            f'data: {{"id":"g","object":"chat.completion.chunk","created":1,"model":"a/b","choices":[{{"index":0,"delta":{{"content":{json.dumps(json.dumps({"visual": reply_visual}))}}},"finish_reason":null}}]}}\n\n'
            'data: {"id":"g","object":"chat.completion.chunk","created":1,"model":"a/b","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n'
            "data: [DONE]\n\n"
        )
        return httpx2.Response(200, text=body, headers={"content-type": "text/event-stream"})

    return AsyncOpenAI(
        api_key="or-key",
        base_url="https://openrouter.ai/api/v1",
        max_retries=0,
        http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handler)),
    )


@pytest.fixture
def gemini_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key-1234")
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)


def test_available_checks_key_and_demo_mode(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)
    assert decide.available() is False
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key-1234")
    assert decide.available() is True
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "1")
    assert decide.available() is False


@pytest.mark.asyncio
async def test_request_shape_and_429_and_error_handling(gemini_key, monkeypatch):
    monkeypatch.setenv("GEMINI_BASE_URL", "https://gemini.example/v1beta/")
    seen = []

    def ok(req: httpx.Request):
        seen.append(req)
        return httpx.Response(200, json={"answers": {"q": {"type": "noul", "noul": 0.9, "confidence": 0.9}}})

    ans = await decide.ask("hello", {"q": {"type": "noul", "instructions": "Greeting?"}}, http=mock_http(ok))
    assert ans["q"]["noul"] == 0.9
    req = seen[0]
    assert req.method == "POST" and str(req.url) == "https://gemini.example/v1beta/decisions"
    assert req.headers["x-goog-api-key"] == "test-gemini-key-1234"
    assert json.loads(req.content) == {
        "model": "gemini-decision-2",
        "input": "hello",
        "questions": {"q": {"type": "noul", "instructions": "Greeting?"}},
    }

    with pytest.raises(decide.DecisionFailed, match="free limit for Gemini Decision is used up"):
        await decide.ask("x", {"q": {"type": "noul", "instructions": "?"}}, http=mock_http(lambda _: httpx.Response(429)))

    with pytest.raises(decide.DecisionFailed, match="500"):
        await decide.ask("x", {"q": {"type": "noul", "instructions": "?"}}, http=mock_http(lambda _: httpx.Response(500)))

    with pytest.raises(decide.DecisionFailed, match="can't be read"):
        await decide.ask("x", {"q": {"type": "noul", "instructions": "?"}}, http=mock_http(lambda _: httpx.Response(200, text="<html>")))

    with pytest.raises(decide.DecisionFailed, match="left out"):
        await decide.ask("x", {"q": {"type": "noul", "instructions": "?"}}, http=mock_http(lambda _: httpx.Response(200, json={"answers": {}})))


@pytest.mark.asyncio
async def test_classify_choice_high_and_low_confidence_and_error_propagation(gemini_key, monkeypatch):
    assert set(CHOICE_CRITERIA) == set(CHOICES)
    ms.save(ms.SavedSettings(decide=ms.Decide(visuals=True)))
    seen_or: list = []
    seen_dec: list = []

    def answer_with(choice: str, confidence: float):
        def handler(req: httpx.Request):
            seen_dec.append(json.loads(req.content))
            return httpx.Response(200, json={"answers": {"visual": {"type": "choice", "choice": choice, "confidence": confidence}}})
        return mock_http(handler)

    monkeypatch.setattr(decide, "_client", lambda: answer_with("sankey", 0.85))
    w = OpenRouterSpecWriter(client=fake_openrouter("table", seen_or), model="a/b")
    assert await w.classify("budget flow") == "sankey"
    assert not seen_or
    assert seen_dec[0]["questions"]["visual"]["criteria"] == CHOICE_CRITERIA

    monkeypatch.setattr(decide, "_client", lambda: answer_with("none", 0.9))
    assert await w.classify("hi") is None
    assert not seen_or

    monkeypatch.setattr(decide, "_client", lambda: answer_with("sankey", 0.49))
    assert await w.classify("ambiguous request") == "table"
    assert len(seen_or) == 1

    monkeypatch.setattr(decide, "_client", lambda: mock_http(lambda _: httpx.Response(429)))
    evs = [json.loads(e.split("data: ", 1)[1]) async for e in visualize_events(VisualizeRequest(text="something ambiguous"), w, w.classify, "openrouter")]
    assert evs[-1]["type"] == "error" and "free limit for Gemini Decision" in evs[-1]["message"]


def test_memory_relevant_filters_above_eight_and_skips_at_or_below_eight(gemini_key, monkeypatch):
    ms.save(ms.SavedSettings(decide=ms.Decide(memory=True)))
    c = page()
    for i in range(1, 9):
        ch = "work" if i <= 5 else "" if i <= 8 else "other"
        c.post("/api/memory", json={"text": f"note {i}", "channel": ch})
    c.post("/api/memory", json={"text": "other channel note", "channel": "other"})

    called = []
    monkeypatch.setattr(decide, "_client", lambda: mock_http(lambda r: (called.append(r), httpx.Response(500))[1]))
    res = c.get("/api/memory/relevant", params={"q": "salary?", "channel": "work"})
    assert res.status_code == 200
    assert [n["text"] for n in res.json()["notes"]] == [f"note {i}" for i in range(1, 9)]
    assert not called

    c.post("/api/memory", json={"text": "note 9", "channel": "work"})
    kept_ids = {"2", "5", "10"}
    seen = []

    def handler(req: httpx.Request):
        body = json.loads(req.content)
        seen.append(body)
        return httpx.Response(200, json={
            "answers": {
                qid: {"type": "noul", "noul": 0.8 if qid in kept_ids else 0.1, "confidence": 0.9}
                for qid in body["questions"]
            }
        })

    monkeypatch.setattr(decide, "_client", lambda: mock_http(handler))
    res = c.get("/api/memory/relevant", params={"q": "salary?", "channel": "work"})
    assert res.status_code == 200
    assert [n["text"] for n in res.json()["notes"]] == ["note 2", "note 5", "note 9"]
    assert seen[0]["input"] == "salary?"
    assert len(seen[0]["questions"]) == 9

    assert page("192.168.1.5", "192.168.1.9").get("/api/memory/relevant", params={"q": "x", "channel": "work"}).json() == {"notes": []}
    assert c.get("/api/memory/relevant", params={"q": "x"}, headers={"sec-fetch-site": "cross-site"}).status_code == 403

    monkeypatch.setattr(decide, "_client", lambda: mock_http(lambda _: httpx.Response(429)))
    err = c.get("/api/memory/relevant", params={"q": "salary?", "channel": "work"})
    assert err.status_code == 502 and "free limit for Gemini Decision" in err.json()["detail"]


@pytest.mark.asyncio
async def test_photos_are_ordered_by_decision_and_fallback_keeps_text_order(gemini_key, monkeypatch):
    monkeypatch.setattr(media, "_found", {})
    ms.save(ms.SavedSettings(decide=ms.Decide(photos=True)))

    def ov_hit(n, title="Cloud"):
        return {
            "title": title,
            "creator": f"P{n}",
            "license": "by",
            "license_version": "4.0",
            "foreign_landing_url": f"https://example.org/{n}",
            "thumbnail": f"https://api.openverse.org/v1/images/{n:08}-0000-0000-0000-000000000000/thumb/",
            "width": 1000,
            "height": 800,
            "tags": [],
        }

    results = [ov_hit(1), ov_hit(2), ov_hit(3), ov_hit(4)]
    seen_dec = []

    def handler(req: httpx.Request):
        if req.url.host == "api.openverse.org" and req.url.path == "/v1/images/":
            return httpx.Response(200, json={"results": results})
        if req.url.host == "api.openverse.org":
            if "00000002" in req.url.path:
                return httpx.Response(404)
            if "00000004" in req.url.path:
                return httpx.Response(200, content=b"x" * (media.THUMB_MAX + 1), headers={"content-type": "image/jpeg"})
            return httpx.Response(200, content=b"img-" + req.url.path.encode(), headers={"content-type": "image/jpeg"})
        if req.url.host == "generativelanguage.googleapis.com":
            body = json.loads(req.content)
            seen_dec.append(body)
            first = b"00000001" in base64.b64decode(body["input"][0]["data"])
            return httpx.Response(200, json={"answers": {"p": {"type": "noul", "noul": 0.15 if first else 0.92, "confidence": 0.9}}})
        return httpx.Response(404)

    found = await media.find("image", ["cumulus cloud"], mock_http(handler))
    assert found["problem"] is None
    assert found["files"][0]["author"] == "P3"
    assert "_thumb" not in found["files"][0]
    assert len(seen_dec) == 2
    assert all(d["input"][0]["type"] == "image" and d["input"][0]["mime_type"] == "image/jpeg" for d in seen_dec)
    assert seen_dec[0]["questions"] == {"p": {"type": "noul", "instructions": "Is this a clear photo of cumulus cloud?"}}

    media._found.clear()

    def failing_dec(req: httpx.Request):
        if req.url.host == "generativelanguage.googleapis.com":
            return httpx.Response(429)
        return handler(req)

    fallback = await media.find("image", ["cumulus cloud"], mock_http(failing_dec))
    assert fallback["files"][0]["author"] == "P1"
    assert "free limit for Gemini Decision" in fallback["problem"]


def test_drawing_endpoint_scores_and_errors(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)
    c = page()
    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()

    assert c.post("/api/decide/drawing", json={"intent": "a plant cell", "png": png_b64}).status_code == 503

    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key-1234")
    assert c.post("/api/decide/drawing", json={"intent": "   ", "png": png_b64}).status_code == 400
    assert c.post("/api/decide/drawing", json={"intent": "x" * 1201, "png": png_b64}).status_code == 400
    assert c.post("/api/decide/drawing", json={"intent": "cell", "png": "not!base64"}).status_code == 400
    too_big = base64.b64encode(b"a" * (2 * 1024 * 1024 + 1)).decode()
    assert c.post("/api/decide/drawing", json={"intent": "cell", "png": too_big}).status_code == 400
    assert c.post("/api/decide/drawing", json={"intent": "cell", "png": png_b64}, headers={"sec-fetch-site": "cross-site"}).status_code == 403

    seen = []

    def score_as(raw_score: float):
        def handler(req: httpx.Request):
            seen.append(json.loads(req.content))
            return httpx.Response(200, json={
                "answers": {
                    "drawing": {
                        "type": "score",
                        "score": raw_score,
                        "confidence": 0.85,
                        "legend": {"0": "1 - Not at all", "3": "4 - Good"},
                    }
                }
            })
        return mock_http(handler)

    monkeypatch.setattr(decide, "_client", lambda: score_as(3.0))
    ok = c.post("/api/decide/drawing", json={"intent": "a plant cell", "png": png_b64})
    assert ok.status_code == 200
    assert ok.json() == {"score": 4.0, "looks_right": True, "reason": "4 - Good"}
    assert seen[0]["input"] == [{"type": "image", "mime_type": "image/png", "data": png_b64}]
    assert seen[0]["questions"]["drawing"]["type"] == "score"
    assert len(seen[0]["questions"]["drawing"]["criteria"]) == 5

    monkeypatch.setattr(decide, "_client", lambda: score_as(0.5))
    low = c.post("/api/decide/drawing", json={"intent": "a plant cell", "png": png_b64})
    assert low.status_code == 200 and low.json()["score"] == 1.5 and low.json()["looks_right"] is False

    monkeypatch.setattr(decide, "_client", lambda: mock_http(lambda _: httpx.Response(429)))
    err = c.post("/api/decide/drawing", json={"intent": "a plant cell", "png": png_b64})
    assert err.status_code == 502 and "free limit for Gemini Decision" in err.json()["detail"]


def test_the_page_is_told_which_checks_are_on(gemini_key, monkeypatch):
    client = page()
    assert client.get("/api/decide").json() == {"drawings": False}
    assert client.get("/api/memory").json()["chosen"] is False
    monkeypatch.setattr(ms, "decide", lambda: ms.Decide(drawings=True, memory=True))
    assert client.get("/api/decide").json() == {"drawings": True}
    assert client.get("/api/memory").json()["chosen"] is True
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "1")
    assert client.get("/api/decide").json() == {"drawings": False}


@pytest.mark.asyncio
async def test_decide_respects_budget(gemini_key, monkeypatch):
    from app import spending
    monkeypatch.setenv("VOICE_AGENT_BUDGET_USD", "0.5")
    spending.spent["usd"] = 0.6
    with pytest.raises(decide.DecisionFailed, match="budget"):
        await decide.ask("hi", {"q": {"type": "noul", "instructions": "?"}})
    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()
    assert page().post("/api/decide/drawing", json={"intent": "a cat", "png": png_b64}).status_code == 402
