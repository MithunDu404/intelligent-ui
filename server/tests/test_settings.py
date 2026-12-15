"""Choosing models: where each role's model comes from, the settings API, and the model list."""
import json

import pytest
from fastapi.testclient import TestClient

from app import model_settings as ms
from app import settings_api
from app.main import app


def local():
    return TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 50000), headers={"origin": "http://localhost:8000"})


def test_recommended_default_with_thinking_off(monkeypatch):
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    for role in ("visuals", "voice"):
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
    assert [m["badge"] for m in got["recommended"]][0] == "Best value"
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


def test_the_harder_visuals_follow_another_role_until_chosen(monkeypatch):
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    c = local()
    c.put("/api/settings", json={"visuals": {"model": "a/b", "thinking": "low"}})
    assert ms.resolve("complex") == {"model": "a/b", "thinking": "low", "source": "visuals"}
    got = c.put("/api/settings", json={"complex": {"model": "c/d", "thinking": "high"}}).json()["roles"]
    assert got["complex"] == {"model": "c/d", "thinking": "high", "source": "settings"} and got["visuals"]["model"] == "a/b"
    assert got["drawing"] == got["interactive"] | {"source": "complex"} == {"model": "c/d", "thinking": "high", "source": "complex"}
    got = c.put("/api/settings", json={"drawing": {"model": "e/f"}}).json()["roles"]
    assert got["drawing"]["model"] == got["interactive"]["model"] == "e/f" and got["exact"]["model"] == "a/b" and got["complex"]["model"] == "c/d"
    assert c.put("/api/settings", json={"complex": None}).json()["roles"]["complex"]["source"] == "visuals"


def test_the_model_saved_for_medium_visuals_is_now_for_drawings():
    ms.settings_path().write_text('{"medium": {"model": "a/b"}}')
    assert ms.resolve("drawing")["model"] == ms.resolve("interactive")["model"] == "a/b"
    ms.save(ms.load_saved())
    assert json.loads(ms.settings_path().read_text()) == {"drawing": {"model": "a/b", "thinking": "auto"}}


def test_who_makes_charts_is_saved_beside_the_models(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-secret-value")
    monkeypatch.delenv("INTELLIGENT_UI_DEMO", raising=False)
    c = local()
    assert c.get("/api/settings").json()["charts"] == "voice"
    c.put("/api/settings", json={"voice": {"model": "a/b"}})
    got = c.put("/api/settings", json={"charts": "visuals"}).json()
    assert got["charts"] == "visuals" and got["roles"]["voice"]["model"] == "a/b"
    assert c.get("/api/health").json()["charts"] == "visuals"
    assert c.put("/api/settings", json={"charts": "nobody"}).status_code == 422
    ms.settings_path().write_text('{"charts": "nobody", "voice": {"model": "a/b"}}')
    got = c.get("/api/settings").json()
    assert got["charts"] == "voice" and got["roles"]["voice"]["model"] == "a/b" and "charts" in got["problems"][0]


def test_voice_and_quick_choices_are_kept_and_a_bad_one_costs_nothing_else():
    c = local()
    got = c.get("/api/settings").json()
    assert (got["hearing"], got["talking"], got["live"]["voice"], got["decide"]["visuals"]) == ("deepgram", "separate", "Zephyr", False)
    got = c.put("/api/settings", json={"hearing": "gemini", "talking": "live", "live": {"voice": "Kore", "language": "hi-IN"},
                                       "decide": {"visuals": True, "photos": True}}).json()
    assert (got["hearing"], got["talking"], got["live"], got["decide"]) == (
        "gemini", "live", {"voice": "Kore", "language": "hi-IN", "thinking": "minimal"},
        {"visuals": True, "memory": False, "photos": True, "drawings": False})
    assert c.put("/api/settings", json={"hearing": "someone"}).status_code == 422
    assert c.put("/api/settings", json={"live": {"voice": "a voice; with spaces"}}).status_code == 422
    ms.settings_path().write_text('{"hearing": "someone", "talking": "live"}')
    got = c.get("/api/settings").json()
    assert got["hearing"] == "deepgram" and got["talking"] == "live" and "Who hears you" in got["problems"][0]


def test_only_this_computer_can_change_settings(monkeypatch):
    remote = TestClient(app, client=("203.0.113.9", 50000), headers={"origin": "http://testserver"})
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
    assert first["id"] == "anthropic/claude-haiku-5.5" and first["badge"] == "Best value"
    assert first["price_in"] == 0.1 and first["price_out"] == 0.5
    assert first["tools"] and first["structured"] and first["levels"] == ["off", "low", "medium", "high"]
    assert second == {"id": "zeta/some-model", "name": "Zeta", "context": 32000, "price_in": 1.0,
                      "price_out": 2.0, "tools": True, "structured": False, "levels": [], "default_level": None, "badge": None}


@pytest.mark.parametrize("about,want", [
    ({"mandatory": True, "supported_efforts": ["max", "high", "low"]}, ["low", "high"]),
    ({"mandatory": False, "supported_efforts": ["high", "none"]}, ["off", "high"]),
    ({"mandatory": False}, ["off", "low", "medium", "high"]),
    ({"mandatory": True}, ["low", "medium", "high"]),
])
def test_thinking_levels_a_model_takes(about, want):
    assert settings_api.levels({"supported_parameters": ["reasoning"], "reasoning": about}) == want


def test_thinking_is_fitted_to_the_model(monkeypatch):
    monkeypatch.setitem(ms.LEVELS, "a/always", ["low", "high"])
    monkeypatch.setitem(ms.LEVELS, "a/never", [])
    assert [ms.fit("a/always", t) for t in ("auto", "off", "low", "medium", "high")] == ["auto", "low", "low", "low", "high"]
    assert ms.fit("a/never", "off") == "auto" and ms.fit("a/unknown", "off") == "off"
    ms.save(ms.SavedSettings(complex=ms.RoleChoice(model="anthropic/claude-sonnet-5.5", thinking="off")))
    assert ms.resolve("complex")["thinking"] == "low" and ms.extra_body("complex") == {"reasoning": {"effort": "low"}}
    assert all(m["thinking"] in m["levels"] for m in ms.RECOMMENDED)


def test_models_list_offline_falls_back_to_our_picks(monkeypatch):
    async def down():
        raise ConnectionError("blocked")
    monkeypatch.setattr(settings_api, "fetcher", down)
    body = local().get("/api/models?refresh=1").json()
    assert body["source"] == "offline" and "ConnectionError" in body["error"]
    assert [m["id"] for m in body["models"]] == [m["id"] for m in ms.RECOMMENDED]


def test_a_proxy_on_this_computer_does_not_make_visitors_local():
    for headers in ({"x-forwarded-for": "203.0.113.9"}, {"forwarded": "for=203.0.113.9"}, {"host": "app.example"}):
        c = local()
        assert c.get("/api/settings", headers=headers).json()["editable"] is False
        assert c.put("/api/settings", json={"voice": {"model": "openai/gpt-6-luna"}}, headers=headers).status_code == 403
    assert local().get("/api/settings", headers={"x-forwarded-for": "127.0.0.1"}).json()["editable"] is True


def test_null_forgets_one_role_and_leaves_the_other():
    c = local()
    c.put("/api/settings", json={"voice": {"model": "openai/gpt-6-luna"}, "visuals": {"model": "a/b"}})
    roles = c.put("/api/settings", json={"voice": None}).json()["roles"]
    assert roles["voice"]["source"] != "settings" and roles["visuals"]["model"] == "a/b"


def test_one_bad_saved_role_keeps_the_other_and_is_reported():
    ms.settings_path().write_text('{"visuals": {"model": "a/b"}, "voice": {"model": "nonsense"}}')
    got = local().get("/api/settings").json()
    assert got["roles"]["visuals"] == {"model": "a/b", "thinking": "auto", "source": "settings"}
    assert got["roles"]["voice"]["source"] != "settings"
    assert len(got["problems"]) == 1 and "voice" in got["problems"][0]
    ms.settings_path().write_text("{half")
    assert "can't be read" in ms.problems()[0]


def test_a_model_from_the_environment_is_checked_too(monkeypatch):
    monkeypatch.setenv("OPENROUTER_MODEL", "gpt 4")
    assert ms.resolve("visuals")["source"] == "default"
    assert "OPENROUTER_MODEL" in ms.problems()[0]


def test_a_failed_save_leaves_no_file_behind(monkeypatch):
    def full(*_):
        raise OSError("no room")
    monkeypatch.setattr(ms.os, "replace", full)
    with pytest.raises(OSError):
        ms.save(ms.SavedSettings(voice=ms.RoleChoice(model="a/b")))
    assert list(ms.settings_path().parent.iterdir()) == []


def test_the_model_list_is_not_asked_for_again_at_once(monkeypatch):
    asked = []

    async def down():
        asked.append(1)
        raise ConnectionError("blocked")
    monkeypatch.setattr(settings_api, "fetcher", down)
    first, again = (local().get("/api/models?refresh=1").json() for _ in range(2))
    assert first == again and first["source"] == "offline" and len(asked) == 1

    async def up():
        return [{"id": "a/b", "supported_parameters": ["response_format"]}]
    monkeypatch.setattr(settings_api, "fetcher", up)
    settings_api._cache["tried"] = float("-inf")
    listed = local().get("/api/models").json()
    assert listed["models"][0]["structured"] is False          # response_format alone doesn't promise the schema
    settings_api._cache["tried"] = float("-inf")
    monkeypatch.setattr(settings_api, "fetcher", down)
    stale = local().get("/api/models?refresh=1").json()
    assert stale["models"] == listed["models"] and "from before" in stale["error"]


def test_write_file_retries_permission_error(monkeypatch):
    calls = []
    real = ms.os.replace

    def flaky(src, dst):
        calls.append(1)
        if len(calls) < 3:
            raise PermissionError("locked")
        return real(src, dst)

    monkeypatch.setattr(ms.os, "replace", flaky)
    ms.save(ms.SavedSettings(voice=ms.RoleChoice(model="a/b")))
    assert len(calls) == 3 and ms.load_saved().voice.model == "a/b"
