import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import spending, voice_api
from app.main import app

BASE = "/api/voice-agent"
SSE = b'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: {"choices":[],"usage":{"cost":0.25}}\n\ndata: [DONE]\n\n'


@pytest.fixture
def api(monkeypatch):
    for name in ("INTELLIGENT_UI_DEMO", "OPENROUTER_MODEL", "OPENROUTER_BASE_URL", "VOICE_AGENT_BUDGET_USD",
                 "VOICE_AGENT_TTS_CHAR_LIMIT"):
        monkeypatch.delenv(name, raising=False)
    for name in ("OPENROUTER_API_KEY", "DEEPGRAM_API_KEY", "SARVAM_API_KEY"):
        monkeypatch.setenv(name, f"secret-{name}")
    return TestClient(app)


@pytest.fixture
def upstream(monkeypatch):
    """Stands in for OpenRouter, Deepgram and Sarvam; records what they were sent."""
    sent: list[httpx.Request] = []
    replies = {
        "openrouter.ai": lambda: httpx.Response(200, content=SSE, headers={"content-type": "text/event-stream"}),
        "api.deepgram.com": lambda: httpx.Response(200, json={"access_token": "short-lived", "expires_in": 60}),
        "api.sarvam.ai": lambda: httpx.Response(200, content=b"\x01\x02"),
    }

    def handle(request: httpx.Request) -> httpx.Response:
        if request.method != "HEAD":
            sent.append(request)
        return replies[request.url.host]()

    http = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(voice_api, "client", lambda: http)
    return sent, replies


def test_status_says_what_works_and_names_the_model(api, monkeypatch):
    monkeypatch.setenv("OPENROUTER_VOICE_MODEL", "openai/gpt-6-luna")
    assert api.get(f"{BASE}/status").json() == {"chat": True, "stt": True, "tts": True, "models": ["openai/gpt-6-luna"]}
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "1")
    monkeypatch.delenv("SARVAM_API_KEY")
    assert api.get(f"{BASE}/status").json() == {"chat": False, "stt": True, "tts": False, "models": []}


def test_chat_uses_our_model_and_limits_whatever_the_page_asks(api, upstream):
    sent, _ = upstream
    r = api.post(f"{BASE}/chat", json={"model": "someone/expensive", "messages": [{"role": "user", "content": "hi"}],
                                       "max_tokens": 99_999, "reasoning": {"effort": "high"}, "models": ["x/y"]})
    assert r.status_code == 200 and r.content == SSE
    assert r.headers["content-type"].startswith("text/event-stream")
    body = json.loads(sent[0].content)
    assert body["model"] == "anthropic/claude-haiku-5.5" and body["max_tokens"] == 4000
    assert body["reasoning"] == {"enabled": False} and body["stream"] is True and "models" not in body
    assert sent[0].headers["authorization"] == "Bearer secret-OPENROUTER_API_KEY"


def test_claude_keeps_the_instructions_between_questions(api, upstream, monkeypatch):
    sent, _ = upstream
    ask = {"messages": [{"role": "system", "content": "You are it."}, {"role": "system", "content": "now"}, {"role": "user", "content": "hi"}]}
    api.post(f"{BASE}/chat", json=ask)
    first, *rest = json.loads(sent[0].content)["messages"]
    assert first["content"] == [{"type": "text", "text": "You are it.", "cache_control": {"type": "ephemeral"}}] and rest == ask["messages"][1:]
    monkeypatch.setenv("OPENROUTER_VOICE_MODEL", "openai/gpt-6-luna")
    api.post(f"{BASE}/chat", json=ask)
    assert json.loads(sent[1].content)["messages"] == ask["messages"]


def test_chat_stops_at_the_budget(api, upstream, monkeypatch):
    monkeypatch.setenv("VOICE_AGENT_BUDGET_USD", "0.2")
    ask = {"messages": [{"role": "user", "content": "hi"}]}
    assert api.post(f"{BASE}/chat", json=ask).status_code == 200      # costs 0.25
    r = api.post(f"{BASE}/chat", json=ask)
    assert r.status_code == 402 and "budget" in r.json()["error"]["message"]


def test_upstream_errors_reach_the_page(api, upstream):
    _, replies = upstream
    replies["openrouter.ai"] = lambda: httpx.Response(429, json={"error": {"message": "slow down"}})
    r = api.post(f"{BASE}/chat", json={"messages": []})
    assert r.status_code == 429 and r.json()["error"]["message"] == "slow down"
    replies["api.sarvam.ai"] = lambda: httpx.Response(400, text="bad speaker")
    r = api.post(f"{BASE}/tts", json={"text": "hi"})
    assert r.status_code == 400 and "bad speaker" in r.json()["error"]["message"]
    assert voice_api.spent["chars"] == 0                              # a refused request isn't billed
    replies["api.sarvam.ai"] = lambda: httpx.Response(403, text='{"error":{"code":"invalid_api_key_error"}}')
    refused = api.post(f"{BASE}/tts", json={"text": "hi"}).text
    assert "Settings" in refused and "invalid_api_key_error" not in refused
    replies["api.sarvam.ai"] = lambda: httpx.Response(422, json={"error": {"message": "text too long"}})
    assert api.post(f"{BASE}/tts", json={"text": "hi"}).json()["error"]["message"].endswith("422: text too long")


def test_listening_gets_a_short_lived_token_not_the_key(api, upstream):
    r = api.post(f"{BASE}/stt-token")
    assert r.json() == {"token": "short-lived", "expiresIn": 60}
    assert "secret" not in r.text


def test_speech_is_clamped_and_capped(api, upstream, monkeypatch):
    sent, _ = upstream
    r = api.post(f"{BASE}/tts", json={"text": "x" * 5000, "voice": "../nope", "speed": 9, "pitch": True, "lang": "hi"})
    assert r.content == b"\x01\x02"
    body = json.loads(sent[0].content)
    assert len(body["text"]) == 600 and body["speaker"] == "ishita_enhi_companion"
    assert body["pace"] == 2 and body["pitch"] == 0 and body["language_code"] == "hi-IN"
    monkeypatch.setenv("VOICE_AGENT_TTS_CHAR_LIMIT", "601")
    assert api.post(f"{BASE}/tts", json={"text": "hello"}).status_code == 402


@pytest.mark.parametrize("headers,ok", [
    ({"sec-fetch-site": "same-origin", "origin": "http://localhost:5173"}, True),   # through Vite's proxy
    ({"sec-fetch-site": "cross-site"}, False),
    ({"sec-fetch-site": "same-site"}, False),
    ({"origin": "https://evil.example"}, False),
    ({"origin": "http://testserver"}, True),
])
def test_other_websites_cannot_spend_the_keys(api, upstream, headers, ok):
    for path, body in (("chat", {"messages": []}), ("tts", {"text": "hi"}), ("stt-token", None)):
        assert (api.post(f"{BASE}/{path}", json=body, headers=headers).status_code == 200) is ok


def test_missing_keys_are_named(api, monkeypatch):
    for name, path in (("OpenRouter", "chat"), ("Deepgram", "stt-token"), ("Sarvam", "tts")):
        monkeypatch.delenv(f"{name.upper()}_API_KEY")
        r = api.post(f"{BASE}/{path}", json={})
        assert r.status_code == 503 and name in r.json()["error"]["message"]


def test_a_website_that_points_its_name_at_this_computer_is_refused(upstream, monkeypatch):
    ask = {"messages": [{"role": "user", "content": "hi"}]}
    monkeypatch.setenv("OPENROUTER_API_KEY", "secret")
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)

    def status(host):
        return TestClient(app, base_url=f"http://{host}", client=("127.0.0.1", 50000)).post(f"{BASE}/chat", json=ask).status_code
    assert status("rebound.example") == 403
    assert status("localhost:8000") == status("127.0.0.1:8000") == status("192.168.1.4:5173") == 200
    monkeypatch.setenv("INTELLIGENT_UI_HOSTS", "other.example, rebound.example")
    assert status("rebound.example") == 200


def test_too_many_requests_in_a_minute(api, upstream, monkeypatch):
    monkeypatch.setenv("INTELLIGENT_UI_PER_MINUTE", "2")
    ask = {"messages": [{"role": "user", "content": "hi"}]}
    assert [api.post(f"{BASE}/chat", json=ask).status_code for _ in range(3)] == [200, 200, 429]
    now = spending.time.monotonic()
    monkeypatch.setattr(spending.time, "monotonic", lambda: now + 61)
    assert api.post(f"{BASE}/chat", json=ask).status_code == 200
