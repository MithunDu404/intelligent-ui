"""Online mode against a stand-in for Neon's Data API and Neon Auth."""
import asyncio
import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import connectors as cn
from app import hosted

DATA = "https://ep-test.apirest.c-5.ap-southeast-1.aws.neon.tech/neondb/rest/v1"
AUTH = "https://ep-test.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth"


def token(user: str) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"sub": user}).encode()).decode().rstrip("=")
    return f"head.{payload}.sig"


class Neon:
    def __init__(self):
        self.rows: dict[tuple[str, str], object] = {}
        self.valid = {token("ann"): "ann", token("bob"): "bob"}
        self.fail_writes = False
        self.auth_asked: list[httpx.Request] = []
        self.times: dict[tuple[str, str], str] = {}
        self.meanwhile: list = []   # what another machine does just before the next write

    def put(self, who: str, name: str, body: object) -> None:
        self.rows[(who, name)] = body
        self.times[(who, name)] = f"2026-12-18T10:00:00.{len(self.times):03}{sum(map(ord, self.times.get((who, name), ''))):06}+00:00"

    def __call__(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.startswith(AUTH):
            self.auth_asked.append(request)
            if url.startswith(f"{AUTH}/get-session"):
                live = "session=good" in request.headers.get("cookie", "")
                if live:
                    return httpx.Response(200, content=b'{"user": {"id": "ann"}}', headers={"set-auth-jwt": token("ann")})
                return httpx.Response(200, content=b"null")
            return httpx.Response(200, json={"ok": True}, headers=[("set-auth-jwt", "jwt"), ("set-cookie", "a=1; Path=/"),
                                                                   ("set-cookie", "b=2; Path=/"), ("x-other", "no")])
        assert url.startswith(f"{DATA}/user_state")
        who = self.valid.get(request.headers.get("authorization", "").removeprefix("Bearer "))
        if who is None:
            return httpx.Response(401, json={"message": "JWT invalid"})
        asked = request.url.params.get("name", "").removeprefix("eq.")
        if request.method == "GET":
            return httpx.Response(200, json=[{"name": n, "body": b, "updated_at": self.times[(u, n)]} for (u, n), b in self.rows.items() if u == who and asked in ("", n)])
        if self.fail_writes:
            return httpx.Response(500, json={"message": "down"})
        if self.meanwhile:
            self.meanwhile.pop()()
        if request.method == "POST":
            for row in json.loads(request.content):
                assert row["user_id"] == who   # the row rule's check
                if "on_conflict" not in request.url.params and (who, row["name"]) in self.rows:
                    return httpx.Response(409, json={"message": "duplicate key"})
                self.put(who, row["name"], row["body"])
            return httpx.Response(201, json=[{"updated_at": self.times[(who, row["name"])]}])
        if request.method == "PATCH":
            if request.url.params["updated_at"] != f"eq.{self.times.get((who, asked))}":
                return httpx.Response(200, json=[])
            self.put(who, asked, json.loads(request.content)["body"])
            return httpx.Response(200, json=[{"updated_at": self.times[(who, asked)]}])
        name = request.url.params["name"].removeprefix("eq.")
        self.rows.pop((who, name), None)
        return httpx.Response(204)


@pytest.fixture
def neon(monkeypatch):
    fake = Neon()
    monkeypatch.setenv("NEON_DATA_URL", DATA)
    monkeypatch.setattr(hosted, "_client", httpx.AsyncClient(transport=httpx.MockTransport(fake)))
    hosted._sessions.clear()
    return fake


@pytest.fixture
def web():
    from app.main import app
    return TestClient(app, headers={"origin": "http://testserver"})


def signed(user: str, keys: dict | None = None) -> dict:
    out = {"authorization": f"Bearer {token(user)}"}
    if keys:
        out["x-iui-keys"] = base64.b64encode(json.dumps(keys).encode()).decode()
    return out


def test_auth_url_is_derived_from_the_data_url(neon):
    assert hosted.auth_url() == AUTH


def test_nothing_without_a_sign_in(neon, web):
    assert web.get("/api/settings").status_code == 401
    assert web.get("/api/settings", headers={"authorization": "Bearer head.e30.sig"}).status_code == 401
    health = web.get("/api/health")
    assert health.status_code == 200 and health.json()["hosted"] is True


def test_each_person_has_their_own_settings_and_notes(neon, web):
    mine = {"model": "openai/gpt-5-mini", "thinking": "low"}
    r = web.put("/api/settings", json={"voice": mine}, headers=signed("ann"))
    assert r.status_code == 200 and r.json()["roles"]["voice"]["model"] == mine["model"] and r.json()["editable"] is True
    assert web.post("/api/memory", json={"text": "I live in Pune"}, headers=signed("ann")).status_code == 200
    assert neon.rows[("ann", "settings")] == {"voice": mine}
    assert web.get("/api/settings", headers=signed("bob")).json()["roles"]["voice"]["model"] != mine["model"]
    assert web.get("/api/memory", headers=signed("bob")).json()["notes"] == []
    assert [n["text"] for n in web.get("/api/memory", headers=signed("ann")).json()["notes"]] == ["I live in Pune"]
    assert web.delete("/api/settings", headers=signed("ann")).status_code == 200
    assert ("ann", "settings") not in neon.rows and ("ann", "memory") in neon.rows


def test_a_save_the_database_refused_is_the_answer(neon, web):
    neon.fail_writes = True
    r = web.put("/api/settings", json={"charts": "voice"}, headers=signed("ann"))
    assert r.status_code == 502 and "not saved" in r.json()["detail"]
    assert ("ann", "settings") not in neon.rows


def test_two_machines_changing_the_apps_at_once_lose_nothing(neon, web):
    def app(id: str, **more):
        return {"id": id, "name": id, "url": f"https://{id}.example/mcp", **more}
    neon.put("ann", "connectors", [app("one"), app("two")])
    neon.meanwhile = [lambda: neon.put("ann", "connectors", [app("one", problem="new here"), app("two")])]
    r = web.patch("/api/connectors/two", json={"on": False}, headers=signed("ann"))
    assert r.status_code == 200 and [(c["problem"], c["on"]) for c in r.json()["connectors"]] == [("new here", True), (None, False)]
    assert [(c["id"], c.get("problem"), c["on"]) for c in neon.rows[("ann", "connectors")]] == [("one", "new here", True), ("two", None, False)]
    before = dict(neon.times)
    web.patch("/api/connectors/two", json={"on": False}, headers=signed("ann"))
    assert neon.times == before   # nothing changed, so nothing is written
    neon.fail_writes = True
    r = web.patch("/api/connectors/two", json={"on": True}, headers=signed("ann"))
    assert r.status_code == 502 and "not saved" in r.json()["detail"]


def test_only_the_browsers_keys_are_used(neon, web, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-server-own-key-123456")
    plain = web.get("/api/settings", headers=signed("ann")).json()
    assert plain["keys"]["openrouter"]["source"] is None and plain["mode"] == "demo"
    sent = web.get("/api/settings", headers=signed("ann", {"openrouter": "sk-or-anns-own-key-987654"})).json()
    assert sent["keys"]["openrouter"] == {"source": "browser", "ends": "7654"}
    assert web.get("/api/voice-agent/status", headers=signed("ann")).json()["chat"] is False
    assert web.get("/api/voice-agent/status", headers=signed("ann", {"openrouter": "sk-or-anns-own-key-987654"})).json()["chat"] is True
    assert web.get("/api/settings", headers={**signed("ann"), "x-iui-keys": "%%%"}).status_code == 400


def test_a_key_is_checked_but_not_kept(neon, web, monkeypatch):
    async def takes(name, key, http):
        return False
    monkeypatch.setattr("app.keys.refused", takes)
    r = web.put("/api/keys/openrouter", json={"key": "sk-or-anns-own-key-987654"}, headers=signed("ann"))
    assert r.status_code == 200 and r.json()["keys"]["openrouter"] == {"source": "browser", "ends": "7654"}
    assert not any(n == "keys" for _, n in neon.rows)


def test_sign_in_passes_only_its_own_headers(neon, web):
    r = web.post("/api/auth/sign-in/email", json={"email": "a@b.co", "password": "pw"},
                 headers={"x-forwarded-host": "evil.example", "authorization": "Bearer x", "cookie": "c=1"})
    sent = neon.auth_asked[-1]
    assert str(sent.url) == f"{AUTH}/sign-in/email"
    assert "x-forwarded-host" not in sent.headers and "authorization" not in sent.headers and sent.headers["cookie"] == "c=1"
    assert r.headers["set-auth-jwt"] == "jwt" and "x-other" not in r.headers and r.headers["cache-control"] == "no-store"
    assert r.headers.get_list("set-cookie") == ["a=1; Path=/", "b=2; Path=/"]
    assert web.get("/api/auth/sign.in").status_code == 404


def test_files_need_the_sign_in_cookie(neon, web):
    url = "/api/media?u=https://upload.wikimedia.org/x.jpg"
    assert web.get(url).status_code == 401
    web.cookies.set("session", "bad")
    assert web.get(url).status_code == 401


def test_apps_online_must_be_on_the_internet():
    assert cn.address_problem("https://10.0.0.5/mcp", None) is None   # at home it may be


def test_apps_online_must_be_on_the_internet_when_hosted(neon):
    assert cn.address_problem("http://example.com/mcp", None) == "Online, an app's address has to start with https://."
    for url in ("https://10.0.0.5/mcp", "https://localhost/mcp", "https://169.254.169.254/mcp", "https://printer.local/mcp"):
        assert cn.address_problem(url, None) == cn.INSIDE
    assert cn.address_problem("https://example.com/mcp", None) is None
    with pytest.raises(cn.CannotConnect, match="server's own network"):
        asyncio.run(cn.outside("localhost"))


def test_an_app_signs_in_online_and_finishes_on_any_machine(neon, web, monkeypatch):
    from tests.test_connectors import SignInServer, expenses, free_port, running
    from mcp.server.auth.settings import AuthSettings, ClientRegistrationOptions
    from urllib.parse import parse_qs, urlsplit

    async def anywhere(*_):
        return None
    monkeypatch.setattr(cn, "address_problem", lambda url, key: None)   # the test's app is on this computer, over http
    monkeypatch.setattr(cn, "outside", anywhere)
    monkeypatch.setattr(cn, "reachable", anywhere)
    port = free_port()
    home = f"http://127.0.0.1:{port}"
    guarded = expenses(auth_server_provider=SignInServer(), auth=AuthSettings(
        issuer_url=home, resource_server_url=f"{home}/mcp", validate_token_resource=False,
        client_registration_options=ClientRegistrationOptions(enabled=True)))
    ann = signed("ann")

    def now(who="ann"):
        return web.get("/api/connectors", headers=signed(who)).json()["connectors"]
    with running(guarded.streamable_http_app(), port):
        r = web.post("/api/connectors", json={"name": "Expenses", "url": f"{home}/mcp"}, headers=ann)
        assert r.status_code == 200 and r.json()["connectors"][0]["must_sign_in"]
        where = web.post("/api/connectors/expenses/sign-in", headers=ann).json()["page"]
        assert parse_qs(urlsplit(where).query)["redirect_uri"] == ["https://testserver/api/connectors/callback"]
        kept = neon.rows[("ann", "connectors")][0]["pending"]
        assert kept["verifier"] and kept["state"] == parse_qs(urlsplit(where).query)["state"][0] and now()[0]["signing_in"]

        back = urlsplit(httpx.get(where).headers["location"])
        callback = f"/api/connectors/callback?{back.query}"
        assert web.get(callback).status_code == 401   # no sign-in of ours in this browser
        web.cookies.set("session", "good")
        said = web.get(callback, headers={"sec-fetch-site": "cross-site"})
        web.cookies.clear()
        assert "You can close this tab" in said.text, said.text
        c = now()[0]
        assert c["signed_in"] and not c["must_sign_in"] and not c["signing_in"] and len(c["tools"]) == 3
        row = neon.rows[("ann", "connectors")][0]
        assert row["sign_in"]["tokens"]["access_token"] and "pending" not in row
        assert web.post("/api/connectors/expenses/call", json={"tool": "search_entries"}, headers=ann).json() == {"text": "chai 20"}
        assert now("bob") == []
