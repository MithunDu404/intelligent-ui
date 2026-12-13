"""Choosing models: where each role's model comes from, the settings API, and the model list."""
import json

import pytest
from fastapi.testclient import TestClient

from app import model_settings as ms
from app import settings_api
from app.main import app


def local():
    return TestClient(app, client=("127.0.0.1", 50000))


def test_recommended_default_with_thinking_off(monkeypatch):
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    for role in ms.ROLES:
        assert ms.resolve(role) == {"model": "anthropic/claude-haiku-5.5", "thinking": "off",
                                    "source": "default"}
    assert ms.extra_body("visuals") == {"reasoning": {"enabled": False}}


def test_env_then_saved_choice_wins(monkeypatch):
    monkeypatch.setenv("OPENROUTER_MODEL", "google/gemini-3.5-flash-lite")
    monkeypatch.setenv("OPENROUTER_VOICE_MODEL", "openai/gpt-6-luna")
    assert ms.resolve("visuals") == {"model": "google/gemini-3.5-flash-lite", "thinking": "auto",
                                     "source": "env"}
    assert ms.resolve("voice")["model"] == "openai/gpt-6-luna"
    assert ms.resolve("voice")["thinking"] == "off"            # one of our picks
    ms.save(ms.SavedSettings(visuals=ms.RoleChoice(model="anthropic/claude-sonnet-5.5", thinking="low")))
    assert ms.resolve("visuals") == {"model": "anthropic/claude-sonnet-5.5", "thinking": "low",
                                     "source": "settings"}
    assert ms.resolve("voice")["source"] == "env"               # untouched role keeps .env


@pytest.mark.parametrize("model,thinking,want", [
    ("anthropic/claude-haiku-5.5", "off", {"enabled": False}),
    ("openai/gpt-6-luna", "off", {"effort": "none"}),
    ("z-ai/glm-5.3-flash", "high", {"effort": "high"}),
    ("z-ai/glm-5.3-flash", "auto", None),
])
def test_reasoning_param(model, thinking, want):
    assert ms.reasoning_param(model, thinking) == want


@pytest.mark.parametrize("bad", ["gpt-4", "openai/", "../etc/passwd", "a/b c", "openai/gpt 6", "x" * 200])
def test_rejects_things_that_are_not_model_ids(bad):
    with pytest.raises(ValueError):
        ms.RoleChoice(model=bad)


def test_accepts_variants():
    assert ms.RoleChoice(model="meta-llama/llama-4-scout:free").model == "meta-llama/llama-4-scout:free"


def test_settings_api_round_trip(monkeypatch):
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-secret-value")
    c = local()
    got = c.get("/api/settings").json()
    assert got["roles"]["voice"]["source"] == "default" and got["editable"] is True
    assert [m["badge"] for m in got["recommended"]][0] == "Recommended"
    assert "sk-secret-value" not in json.dumps(got) and got["keys"]["openrouter"] == {"source": "env", "ends": "alue"}

    r = c.put("/api/settings", json={"voice": {"model": "openai/gpt-6-luna", "thinking": "off"}})
    assert r.status_code == 200
    assert r.json()["roles"]["voice"] == {"model": "openai/gpt-6-luna", "thinking": "off", "source": "settings"}
    assert r.json()["roles"]["visuals"]["source"] == "default"
    c.put("/api/settings", json={"visuals": {"model": "anthropic/claude-sonnet-5.5"}})
    roles = c.get("/api/settings").json()["roles"]
    assert roles["voice"]["model"] == "openai/gpt-6-luna"           # earlier choice kept
    assert roles["visuals"]["model"] == "anthropic/claude-sonnet-5.5"
    assert c.get("/api/health").json()["model"] == "anthropic/claude-sonnet-5.5"

    assert c.put("/api/settings", json={"voice": {"model": "not a model"}}).status_code == 422
    assert c.delete("/api/settings").json()["roles"]["voice"]["source"] == "default"


def test_only_this_computer_can_change_settings(monkeypatch):
    remote = TestClient(app, client=("203.0.113.9", 50000))
    assert remote.get("/api/settings").json()["editable"] is False
    assert remote.put("/api/settings", json={"voice": {"model": "openai/gpt-6-luna"}}).status_code == 403
    assert remote.delete("/api/settings").status_code == 403
    monkeypatch.setenv("INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS", "1")
    assert remote.put("/api/settings", json={"voice": {"model": "openai/gpt-6-luna"}}).status_code == 200


def test_models_list_is_trimmed_and_marked(monkeypatch):
    raw = [
        {"id": "zeta/some-model", "name": "Zeta", "context_length": 32000,
         "pricing": {"prompt": "0.000001", "completion": "0.000002"}, "supported_parameters": ["tools"]},
        {"id": "anthropic/claude-haiku-5.5", "name": "Anthropic: Claude Haiku 5.5", "context_length": 200000,
         "pricing": {"prompt": "0.0000001", "completion": "0.0000005"},
         "supported_parameters": ["tools", "structured_outputs", "reasoning"]},
        {"name": "no id, skipped"},
    ]

    async def fake():
        return raw
    monkeypatch.setattr(settings_api, "fetcher", fake)
    body = local().get("/api/models?refresh=1").json()
    assert body["source"] == "openrouter"
    first, second = body["models"]
    assert first["id"] == "anthropic/claude-haiku-5.5" and first["badge"] == "Recommended"
    assert first["price_in"] == 0.1 and first["price_out"] == 0.5
    assert first["tools"] and first["structured"] and first["reasoning"]
    assert second == {"id": "zeta/some-model", "name": "Zeta", "context": 32000, "price_in": 1.0,
                      "price_out": 2.0, "tools": True, "structured": False, "reasoning": False, "badge": None}


def test_models_list_offline_falls_back_to_our_picks(monkeypatch):
    async def down():
        raise ConnectionError("blocked")
    monkeypatch.setattr(settings_api, "fetcher", down)
    body = local().get("/api/models?refresh=1").json()
    assert body["source"] == "offline" and "ConnectionError" in body["error"]
    assert [m["id"] for m in body["models"]] == [m["id"] for m in ms.RECOMMENDED]
