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
    return TestClient(app, headers={"origin": "http://testserver"})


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
    assert api.get(f"{BASE}/status").json() == {"chat": True, "stt": True, "live": False, "tts": True, "models": ["openai/gpt-6-luna"]}
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "1")
    monkeypatch.delenv("SARVAM_API_KEY")
    assert api.get(f"{BASE}/status").json() == {"chat": False, "stt": True, "live": False, "tts": False, "models": []}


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


def test_gemini_hears_with_a_one_use_token_locked_to_its_setup(api, upstream, monkeypatch):
    from app import model_settings as ms
    sent, replies = upstream
    replies["generativelanguage.googleapis.com"] = lambda: httpx.Response(200, json={"name": "auth_tokens/one-use"})
    monkeypatch.setenv("GEMINI_API_KEY", "secret-gemini")
    ms.save(ms.SavedSettings(hearing="gemini"))
    monkeypatch.delenv("DEEPGRAM_API_KEY")
    assert api.get(f"{BASE}/status").json()["stt"] is True
    got = api.post(f"{BASE}/stt-token", json={"keyterms": ["Kanban", 3]}).json()
    assert got["provider"] == "gemini" and got["token"] == "auth_tokens/one-use" and got["url"].endswith("BidiGenerateContentConstrained")
    assert got["setup"]["inputAudioTranscription"]["customVocabulary"] == ["Kanban"] and "secret" not in json.dumps(got)
    asked = sent[-1]
    assert str(asked.url).endswith("/v1beta/auth_tokens") and asked.headers["x-goog-api-key"] == "secret-gemini"
    body = json.loads(asked.content)
    assert body["uses"] == 1 and body["bidiGenerateContentSetup"] == got["setup"] and body["expireTime"].endswith("Z")
    replies["generativelanguage.googleapis.com"] = lambda: httpx.Response(400, json={"error": {"message": "API key not valid."}})
    r = api.post(f"{BASE}/stt-token")
    assert r.status_code == 502 and "API key not valid" in r.json()["error"]["message"]
    monkeypatch.delenv("GEMINI_API_KEY")
    r = api.post(f"{BASE}/stt-token")
    assert r.status_code == 503 and "Google AI Studio" in r.json()["error"]["message"]
    assert api.get(f"{BASE}/status").json()["stt"] is False


def test_gemini_live_gets_a_token_locked_to_the_page_tools_and_the_chosen_voice(api, upstream, monkeypatch):
    from app import model_settings as ms
    sent, replies = upstream
    replies["generativelanguage.googleapis.com"] = lambda: httpx.Response(200, json={"name": "auth_tokens/live"})
    monkeypatch.setenv("GEMINI_API_KEY", "secret-gemini")
    page = {"system": "Be brief.", "handle": "resume-me",
            "tools": [{"name": "show_visual", "description": "Shows a visual.", "parameters": {"type": "object", "properties": {"kind": {"type": "string"}}}},
                      {"name": "bad name!", "description": "dropped"}]}
    assert api.post(f"{BASE}/live-token", json=page).status_code == 409
    assert api.get(f"{BASE}/status").json()["live"] is False
    ms.save(ms.SavedSettings(talking="live", live=ms.LiveChoice(voice="Kore", language="hi-IN", thinking="low")))
    assert api.get(f"{BASE}/status").json()["live"] is True
    got = api.post(f"{BASE}/live-token", json=page).json()
    setup = got["setup"]
    assert got["provider"] == "gemini-live" and got["token"] == "auth_tokens/live"
    assert setup["model"] == "models/gemini-4-live" and setup["systemInstruction"]["parts"][0]["text"] == "Be brief."
    assert [d["name"] for d in setup["tools"][0]["functionDeclarations"]] == ["show_visual"]
    assert setup["generationConfig"]["speechConfig"] == {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Kore"}}, "languageCode": "hi-IN"}
    assert setup["generationConfig"]["thinkingConfig"] == {"thinkingLevel": "LOW"} and setup["sessionResumption"] == {"handle": "resume-me"}
    assert json.loads(sent[-1].content)["bidiGenerateContentSetup"] == setup
    assert api.post(f"{BASE}/live-token", json={"system": 3}).status_code == 400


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
        return TestClient(app, base_url=f"http://{host}", client=("127.0.0.1", 50000), headers={"origin": f"http://{host}"}).post(f"{BASE}/chat", json=ask).status_code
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


def test_cost_ignores_reply_text_and_counts_only_usage(api, upstream, monkeypatch):
    _, replies = upstream
    bad_sse = (
        b'data: {"choices":[{"delta":{"content":"{\\"cost\\": 500}"}}]}\n\n'
        b'data: {"choices":[{"delta":{"content":""},"cost":500}]}\n\n'
        b'data: {"choices":[],"usage":{"cost":0.05}}\n\n'
        b'data: [DONE]\n\n'
    )
    replies["openrouter.ai"] = lambda: httpx.Response(200, content=bad_sse, headers={"content-type": "text/event-stream"})
    assert api.post(f"{BASE}/chat", json={"messages": [{"role": "user", "content": "hi"}]}).status_code == 200
    assert spending.spent["usd"] == pytest.approx(0.05)


def test_same_site_requires_header_on_mutations_and_checks_scheme_and_case(upstream, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "secret-OPENROUTER_API_KEY")
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)
    bare = TestClient(app)
    assert bare.get("/api/connectors").status_code == 200
    assert bare.post(f"{BASE}/chat", json={"messages": []}).status_code == 403
    assert bare.post(f"{BASE}/chat", json={"messages": []}, headers={"origin": "HTTP://TestServer"}).status_code == 200
    assert bare.post(f"{BASE}/chat", json={"messages": []}, headers={"origin": "https://testserver"}).status_code == 403


def test_budget_blocks_tokens_and_live_setup_cleans_and_caps(api, upstream, monkeypatch):
    from app import gemini, model_settings as ms

    monkeypatch.setenv("GEMINI_API_KEY", "secret-gemini")
    ms.save(ms.SavedSettings(talking="live"))

    setup = gemini.live_setup({
        "system": "hi",
        "tools": [{
            "name": "do_it",
            "parameters": {
                "$schema": "https://json-schema.org/draft/2020-12/schema",
                "$defs": {"Item": {"type": "object", "properties": {"x": {"type": "string"}}, "additionalProperties": False}},
                "type": "object",
                "properties": {"item": {"$ref": "#/$defs/Item"}, "nested": {"$schema": "x", "type": "string"}},
                "additionalProperties": False,
            },
        }],
    }, ms.live())
    decl = setup["tools"][0]["functionDeclarations"][0]
    assert decl["description"] == "do_it"
    assert "$schema" not in json.dumps(decl["parametersJsonSchema"])
    assert "$defs" not in json.dumps(decl["parametersJsonSchema"])
    assert "$ref" not in json.dumps(decl["parametersJsonSchema"])
    assert "additionalProperties" not in json.dumps(decl["parametersJsonSchema"])
    assert decl["parametersJsonSchema"]["properties"]["item"]["properties"]["x"] == {"type": "string"}

    too_many = {"system": "hi", "tools": [{"name": f"t{i}"} for i in range(129)]}
    with pytest.raises(ValueError, match="128"):
        gemini.live_setup(too_many, ms.live())
    assert api.post(f"{BASE}/live-token", json=too_many).status_code == 400

    monkeypatch.setenv("VOICE_AGENT_BUDGET_USD", "0.1")
    spending.spent["usd"] = 0.2
    assert api.post(f"{BASE}/stt-token").status_code == 402
    assert api.post(f"{BASE}/live-token", json={"system": "hi", "tools": []}).status_code == 402


def test_stream_errors_and_stt_openrouter_base_url(api, upstream, monkeypatch):
    sent, _ = upstream

    class BrokenChatStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n'
            raise httpx.ReadError("drop")

    class BrokenAudioStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"\x01\x02"
            raise httpx.ReadError("drop")

    def handle(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        if request.url.path.endswith("/chat/completions"):
            return httpx.Response(200, stream=BrokenChatStream(), headers={"content-type": "text/event-stream"})
        if request.url.path.endswith("/text-to-speech/stream"):
            return httpx.Response(200, stream=BrokenAudioStream())
        if request.url.host == "api.deepgram.com":
            return httpx.Response(200, json={"access_token": "t", "expires_in": 60})
        return httpx.Response(200)

    http = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(voice_api, "client", lambda: http)

    r = api.post(f"{BASE}/chat", json={"messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 200 and b'"error"' in r.content and b'"message"' in r.content
    t = api.post(f"{BASE}/tts", json={"text": "hi"})
    assert t.status_code == 200 and t.content == b"\x01\x02"

    monkeypatch.setenv("OPENROUTER_BASE_URL", "http://127.0.0.1:9999/v1")
    with TestClient(app, headers={"origin": "http://testserver"}) as c:
        assert c.post(f"{BASE}/stt-token").status_code == 200
    assert any(str(req.url) == "http://127.0.0.1:9999/v1/models" for req in sent)
    assert voice_api._warming == set()


def test_live_without_a_google_key_says_so_instead_of_falling_back(api, monkeypatch):
    from app import model_settings as ms

    ms.save(ms.SavedSettings(talking="live"))
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert api.get(f"{BASE}/status").json()["live"] is True
    r = api.post(f"{BASE}/live-token", json={"system": "hi", "tools": []})
    assert r.status_code == 503 and "Google" in r.text
