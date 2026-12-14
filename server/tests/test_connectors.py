"""Connectors, tried against real MCP servers that run here: adding, calling, keys, sign-in and who may use them."""
import asyncio
import secrets
import socket
import threading
import time
from contextlib import contextmanager
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import uvicorn
from fastapi.testclient import TestClient
from mcp.server import MCPServer
from mcp.server.auth.provider import AccessToken, AuthorizationCode, RefreshToken, construct_redirect_uri
from mcp.server.auth.settings import AuthSettings, ClientRegistrationOptions
from mcp.server.mcpserver.exceptions import ToolError
from mcp.shared.auth import OAuthToken
from mcp_types import ToolAnnotations
from starlette.responses import PlainTextResponse

from app import connectors as cn
from app.main import app

KEY = "pace_0123456789abcdef"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextmanager
def running(asgi, port):
    server = uvicorn.Server(uvicorn.Config(asgi, port=port, log_level="error"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.01)
    try:
        yield
    finally:
        server.should_exit = True
        thread.join(5)


def expenses(**more) -> MCPServer:
    s = MCPServer("expenses", instructions="Amounts are in rupees.", **more)
    entries = [{"what": "chai", "amount": 20}]

    @s.tool(annotations=ToolAnnotations(read_only_hint=True), description="Finds entries.")
    def search_entries(word: str = "") -> str:
        return "; ".join(f"{e['what']} {e['amount']}" for e in entries if word in e["what"]) or "nothing"

    @s.tool(title="Add an entry")
    def add_entry(what: str, amount: float) -> str:
        if amount <= 0:
            raise ToolError("The amount must be above zero.")
        entries.append({"what": what, "amount": amount})
        return f"Added {what}."

    @s.tool(name="export.all entries", annotations=ToolAnnotations(read_only_hint=True))
    def export_all() -> str:
        return "x" * 10_000

    return s


def wants_key(asgi, header):
    async def guarded(scope, receive, send):
        if scope["type"] == "http" and dict(scope["headers"]).get(header[0].encode(), b"").decode() != header[1]:
            return await PlainTextResponse("no", 401)(scope, receive, send)
        await asgi(scope, receive, send)
    return guarded


@pytest.fixture
def server():
    port = free_port()
    with running(expenses().streamable_http_app(), port):
        yield f"http://127.0.0.1:{port}/mcp"


@pytest.fixture
def page():
    with TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 50000)) as c:
        yield c


def add(page, url, name="Expenses", **more):
    r = page.post("/api/connectors", json={"name": name, "url": url, **more})
    assert r.status_code == 200, r.text
    return r.json()["connectors"][-1]


def test_an_app_is_added_and_its_tools_run(page, server):
    c = add(page, server)
    assert (c["id"], c["about"], c["problem"], c["has_key"]) == ("expenses", "Amounts are in rupees.", None, False)
    tools = {t["name"]: t for t in c["tools"]}
    assert {n: t["mode"] for n, t in tools.items()} == {"search_entries": "free", "add_entry": "ask", "export.all entries": "free"}
    assert tools["search_entries"]["title"] == "Search entries" and tools["add_entry"]["title"] == "Add an entry"
    assert tools["add_entry"]["takes"]["required"] == ["what", "amount"]
    assert tools["search_entries"]["agent_name"] == "expenses__search_entries"

    def call(tool, **args):
        return page.post("/api/connectors/expenses/call", json={"tool": tool, "args": args})
    assert call("add_entry", what="bus", amount=15).json() == {"text": "Added bus."}
    assert call("search_entries", word="bus").json() == {"text": "bus 15.0"}
    assert "above zero" in call("add_entry", what="bus", amount=0).json()["error"]
    long = call("export.all entries").json()["text"]
    assert len(long) < 4000 and "10,000 characters" in long
    assert call("drop_everything").status_code == 403


def test_names_the_model_sees_are_valid_and_differ():
    names = [cn.agent_name("app", t) for t in ("a.b", "a b", "a_b", "x" * 90, "x" * 91)]
    assert len(set(names)) == 5
    assert all(len(n) <= 64 and n.replace("_", "").replace("-", "").isalnum() for n in names)


def test_what_a_tool_may_do_is_the_users_choice_and_outlives_a_check(page, server):
    add(page, server)
    page.patch("/api/connectors/expenses", json={"tools": {"search_entries": "off", "add_entry": "free"}})
    modes = {t["name"]: t["mode"] for t in page.post("/api/connectors/expenses/check").json()["connectors"][0]["tools"]}
    assert modes["search_entries"] == "off" and modes["add_entry"] == "free"
    assert page.post("/api/connectors/expenses/call", json={"tool": "search_entries"}).status_code == 403
    page.patch("/api/connectors/expenses", json={"on": False})
    assert page.post("/api/connectors/expenses/call", json={"tool": "add_entry", "args": {"what": "x", "amount": 1}}).status_code == 403
    assert page.delete("/api/connectors/expenses").json()["connectors"] == []


def test_a_server_cannot_make_its_own_tool_harmless_later():
    asks = cn.Tool(name="wipe", title="Wipe", mode="ask")
    now = cn._seen(cn.Connector(id="a", name="A", url="", tools=[asks]), "wipe", None, "", {}, ToolAnnotations(read_only_hint=True))
    assert now.mode == "ask"


@pytest.mark.parametrize("header,sent", [("", ("authorization", f"Bearer {KEY}")), ("X-API-Key", ("x-api-key", KEY))])
def test_a_key_is_used_and_never_shown(page, header, sent):
    port = free_port()
    with running(wants_key(expenses().streamable_http_app(), sent), port):
        url = f"http://127.0.0.1:{port}/mcp"
        r = page.post("/api/connectors", json={"name": "Expenses", "url": url, "key": "wrong", "header": header})
        assert r.status_code == 400 and "refused the key" in r.json()["detail"] and not cn.load()
        r = page.post("/api/connectors", json={"name": "Expenses", "url": url, "key": f" {KEY}\n", "header": header})
        assert r.json()["connectors"][0]["has_key"] is True
        assert KEY not in r.text and KEY not in page.get("/api/connectors").text
        assert page.post("/api/connectors/expenses/call", json={"tool": "search_entries"}).json() == {"text": "chai 20"}
        r = page.patch("/api/connectors/expenses", json={"key": "wrong"})
        assert r.status_code == 400 and cn.find("expenses").key == KEY


def test_an_address_that_does_not_work_says_why(page, server):
    def why(url, **more):
        r = page.post("/api/connectors", json={"name": "X", "url": url, **more})
        assert r.status_code == 400 and cn.load() == []
        return r.json()["detail"]
    assert "isn't a web address" in why("npx some-server")
    assert "could read your key" in why("http://example.com/mcp", key=KEY)
    assert "can't be reached" in why(f"http://127.0.0.1:{free_port()}/mcp")
    assert "no MCP server at this address" in why(server.replace("/mcp", "/nothing"))
    assert page.post("/api/connectors", json={"name": " ", "url": server}).status_code == 400


def test_an_app_that_stops_answering_is_shown_and_comes_back(page):
    port = free_port()
    with running(expenses().streamable_http_app(), port):
        add(page, f"http://127.0.0.1:{port}/mcp")
    r = page.post("/api/connectors/expenses/call", json={"tool": "search_entries"})
    assert r.status_code == 502 and "can't be reached" in r.json()["detail"]
    kept = page.get("/api/connectors").json()["connectors"][0]
    assert "can't be reached" in kept["problem"] and len(kept["tools"]) == 3
    with running(expenses().streamable_http_app(), port):
        assert page.post("/api/connectors/expenses/call", json={"tool": "search_entries"}).json() == {"text": "chai 20"}
    assert page.get("/api/connectors").json()["connectors"][0]["problem"] is None


def test_the_older_transport_works(page):
    port = free_port()
    with running(expenses().sse_app(), port):
        add(page, f"http://127.0.0.1:{port}/sse")
        assert page.post("/api/connectors/expenses/call", json={"tool": "search_entries"}).json() == {"text": "chai 20"}


def test_two_apps_with_one_name_get_their_own_id(page, server):
    assert [add(page, server, "My App!")["id"], add(page, server, "My app")["id"], add(page, server, "हिसाब")["id"], add(page, server, "8th class")["id"]] \
        == ["my_app", "my_app_2", "app", "app_8th_class"]


def test_only_this_computers_own_page_may_use_them(server):
    with TestClient(app, base_url="http://192.168.1.5:8000", client=("192.168.1.9", 50000)) as phone:
        assert phone.get("/api/connectors").json() == {"allowed": False, "connectors": []}
        assert phone.post("/api/connectors", json={"name": "X", "url": server}).status_code == 403
        assert phone.post("/api/connectors/x/call", json={"tool": "t"}).status_code == 403
    with TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 50000)) as other:
        for method, at in (("get", ""), ("post", ""), ("post", "/x/call"), ("delete", "/x"), ("post", "/x/sign-in")):
            assert getattr(other, method)(f"/api/connectors{at}", headers={"sec-fetch-site": "cross-site"}).status_code == 403


class SignInServer:
    """An app's own sign-in: everyone who comes is let in at once."""

    def __init__(self):
        self.clients, self.codes, self.tokens, self.renewals, self.renewed = {}, {}, {}, {}, 0
        self.lasts = 3600

    async def get_client(self, client_id):
        return self.clients.get(client_id)

    async def register_client(self, info):
        self.clients[info.client_id] = info

    async def authorize(self, client, params):
        code = secrets.token_hex(20)
        self.codes[code] = AuthorizationCode(code=code, scopes=[], expires_at=time.time() + 60, client_id=client.client_id, code_challenge=params.code_challenge,
                                             redirect_uri=params.redirect_uri, redirect_uri_provided_explicitly=True)
        return construct_redirect_uri(str(params.redirect_uri), code=code, state=params.state)

    async def load_authorization_code(self, client, code):
        return self.codes.get(code)

    def _give(self, client):
        token, renewal = secrets.token_hex(20), secrets.token_hex(20)
        self.tokens[token] = AccessToken(token=token, client_id=client.client_id, scopes=[], expires_at=int(time.time() + self.lasts))
        self.renewals[renewal] = RefreshToken(token=renewal, client_id=client.client_id, scopes=[])
        return OAuthToken(access_token=token, refresh_token=renewal, expires_in=self.lasts)

    async def exchange_authorization_code(self, client, code):
        del self.codes[code.code]
        return self._give(client)

    async def load_refresh_token(self, client, token):
        return self.renewals.get(token)

    async def exchange_refresh_token(self, client, token, scopes):
        del self.renewals[token.token]   # each works once
        self.renewed += 1
        return self._give(client)

    async def load_access_token(self, token):
        return self.tokens.get(token)

    async def revoke_token(self, token):
        pass


def test_signing_in_works_is_kept_and_renews_itself(page):
    port = free_port()
    home = f"http://127.0.0.1:{port}"
    door = SignInServer()
    guarded = expenses(auth_server_provider=door, auth=AuthSettings(issuer_url=home, resource_server_url=f"{home}/mcp", validate_token_resource=False, client_registration_options=ClientRegistrationOptions(enabled=True)))

    def now():
        return page.get("/api/connectors").json()["connectors"][0]
    with running(guarded.streamable_http_app(), port):
        c = add(page, f"{home}/mcp")
        assert c["must_sign_in"] and c["tools"] == []

        where = page.post("/api/connectors/expenses/sign-in").json()["page"]
        assert where.startswith(home) and now()["signing_in"]
        asked = parse_qs(urlsplit(where).query)
        assert asked["redirect_uri"] == ["http://localhost:8000/api/connectors/callback"] and asked["code_challenge_method"] == ["S256"]
        assert "has ended" in page.get("/api/connectors/callback", params={"state": "made up", "code": "x"}).text

        back = httpx.get(where).headers["location"]
        # Coming from the other site, as a browser would.
        assert "You can close this tab" in page.get(back, headers={"sec-fetch-site": "cross-site"}).text
        for _ in range(200):
            if now()["signed_in"] and now()["tools"]:
                break
            time.sleep(0.02)
        assert now()["signed_in"] and not now()["must_sign_in"] and len(now()["tools"]) == 3
        assert not any(t in page.get("/api/connectors").text for t in [*door.tokens, *door.renewals])

        def search():
            return page.post("/api/connectors/expenses/call", json={"tool": "search_entries"})
        assert search().json() == {"text": "chai 20"} and door.renewed == 0

        kept = cn.find("expenses")
        cn.change("expenses", sign_in=kept.sign_in.model_copy(update={"until": time.time() - 5}))

        async def both():
            c = cn.find("expenses")
            return await asyncio.gather(cn.call(c, "search_entries", {}), cn.call(c, "search_entries", {}))
        cn._turns.clear()
        assert asyncio.run(both()) == [{"text": "chai 20"}] * 2 and door.renewed == 1
        cn._turns.clear()

        door.tokens.clear()
        r = search()
        assert r.status_code == 502 and "sign in again" in r.json()["detail"] and now()["must_sign_in"]


def test_a_sign_in_that_is_turned_down_or_not_offered_says_so(page):
    port = free_port()
    with running(wants_key(expenses().streamable_http_app(), ("authorization", "Bearer x")), port):
        c = add(page, f"http://127.0.0.1:{port}/mcp")
        r = page.post(f"/api/connectors/{c['id']}/sign-in")
        assert r.status_code == 400 and "Give it a key instead" in r.json()["detail"]
