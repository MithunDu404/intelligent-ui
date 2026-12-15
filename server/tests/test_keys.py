"""API keys added on the settings page: who may change them, what is kept, and what the page is told."""
import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app import keys, settings_api
from app.main import app

GOOD = "test-key-0123456789-abcd"


@pytest.fixture(autouse=True)
def no_env(monkeypatch):
    for name in (*keys.ENV.values(), "OPENROUTER_BASE_URL", "INTELLIGENT_UI_DEMO"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def service(monkeypatch):
    """Stands in for the three services. `answer` is the status they give, or an error to raise."""
    it = SimpleNamespace(answer=200, asked=[])

    def handle(request):
        it.asked.append(request)
        if isinstance(it.answer, Exception):
            raise it.answer
        return httpx.Response(it.answer, json={})

    http = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(settings_api, "client", lambda: http)
    return it


def page(client="127.0.0.1", base="http://localhost:8000"):
    return TestClient(app, base_url=base, client=(client, 50000), headers={"origin": base})


@pytest.mark.parametrize("name,host,header", [
    ("openrouter", "openrouter.ai", "authorization"), ("deepgram", "api.deepgram.com", "authorization"),
    ("sarvam", "api.sarvam.ai", "api-subscription-key")])
def test_a_key_is_checked_kept_used_and_never_shown(service, name, host, header):
    c = page()
    r = c.put(f"/api/keys/{name}", json={"key": f"  {GOOD}\n"})
    assert r.status_code == 200 and r.json()["checked"] is True
    assert service.asked[0].url.host == host and GOOD in service.asked[0].headers[header]
    assert r.json()["keys"][name] == {"source": "settings", "ends": "abcd"}
    assert GOOD not in r.text and GOOD not in c.get("/api/settings").text
    assert keys.get(name) == GOOD
    assert c.delete(f"/api/keys/{name}").json()["keys"][name] == {"source": None, "ends": None}
    assert keys.get(name) is None and not keys.keys_path().exists()


def test_a_new_key_ends_demo_mode_at_once(service):
    c = page()
    assert c.get("/api/health").json()["mode"] == "demo"
    assert c.put("/api/keys/openrouter", json={"key": GOOD}).json()["mode"] == "openrouter"
    assert c.get("/api/health").json()["mode"] == "openrouter"
    assert c.get("/api/voice-agent/status").json()["chat"] is True


def test_the_page_wins_over_env_and_removing_goes_back(service, monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "from-the-env-file-9999")
    c = page()
    assert c.get("/api/settings").json()["keys"]["sarvam"] == {"source": "env", "ends": "9999"}
    c.put("/api/keys/sarvam", json={"key": GOOD})
    c.put("/api/keys/deepgram", json={"key": GOOD})
    assert keys.get("sarvam") == GOOD
    assert c.delete("/api/settings").status_code == 200
    assert keys.get("sarvam") == GOOD                                 # resetting models leaves the keys alone
    c.delete("/api/keys/sarvam")
    assert keys.get("sarvam") == "from-the-env-file-9999" and keys.get("deepgram") == GOOD


@pytest.mark.parametrize("status", [401, 403])
def test_a_refused_key_is_not_kept(service, status):
    service.answer = status
    r = page().put("/api/keys/deepgram", json={"key": GOOD})
    assert r.status_code == 400 and "Deepgram refused this key" in r.json()["detail"] and GOOD not in r.text
    assert keys.get("deepgram") is None


@pytest.mark.parametrize("status", [400, 403])
def test_google_turning_a_key_down_is_said(service, status):
    service.answer = status
    r = page().put("/api/keys/gemini", json={"key": GOOD})
    assert r.status_code == 400 and "Google AI Studio refused this key" in r.json()["detail"]
    assert keys.get("gemini") is None


@pytest.mark.parametrize("answer,checked", [(httpx.ConnectError("offline"), False), (500, False), (422, True)])
def test_the_page_is_told_when_a_key_could_not_be_checked(service, answer, checked):
    service.answer = answer
    assert page().put("/api/keys/sarvam", json={"key": GOOD}).json()["checked"] is checked
    assert keys.get("sarvam") == GOOD


@pytest.mark.parametrize("bad", ["", "short", "two words in a key", "line\nbreak-in-the-key", "कुंजीकुंजीकुंजी", "x" * 401, 12, None])
def test_things_that_are_not_keys_are_turned_down_unsent(service, bad):
    assert page().put("/api/keys/openrouter", json={"key": bad}).status_code == 400
    assert page().put("/api/keys/other", json={"key": GOOD}).status_code == 404
    assert not service.asked and not keys.keys_path().exists()


def test_only_this_computer_and_this_page_can_change_keys(service, monkeypatch):
    away, posing = page(client="203.0.113.9"), page(base="http://evil.example:8000")
    for c, headers in ((away, {}), (posing, {}), (page(), {"sec-fetch-site": "cross-site"}), (page(), {"origin": "https://evil.example"})):
        assert c.put("/api/keys/openrouter", json={"key": GOOD}, headers=headers).status_code == 403
        assert c.delete("/api/keys/openrouter", headers=headers).status_code == 403
    keys.save("openrouter", GOOD)
    assert away.get("/api/settings").json()["keys"]["openrouter"] == {"source": "settings", "ends": None}
    monkeypatch.setenv("INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS", "1")
    assert away.put("/api/keys/openrouter", json={"key": GOOD}).status_code == 200


def test_a_broken_key_file_falls_back_to_env(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "from-the-env-file-9999")
    keys.keys_path().write_text("{not json")
    assert keys.get("openrouter") == "from-the-env-file-9999"
    keys.keys_path().write_text(json.dumps({"openrouter": 5, "other": "x"}))
    assert keys.load() == {}


def test_wikimedia_contact_rejects_non_ascii_and_400_429(service):
    assert not keys.looks_right("wikimedia", "User:Müller")
    assert not keys.looks_right("wikimedia", "User:Asha\x00")
    keys.save("wikimedia", "User:Asha")
    assert keys.get("wikimedia") == "User:Asha"
    for status in (400, 429):
        service.answer = status
        assert page().put("/api/keys/wikimedia", json={"key": "User:Asha"}).status_code == 400
