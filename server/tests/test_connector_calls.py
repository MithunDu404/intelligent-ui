"""What happens to one tool call: how often the app is asked, and what is said when something goes wrong half way."""
import asyncio
import json

import httpx2
import pytest
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from mcp_types import CallToolResult, TextContent, ToolAnnotations

from app import connectors as cn
from tests.test_connectors import add, expenses, free_port, page, running   # noqa: F401  page is a fixture


class Door:
    """Counts what comes in, and answers tool calls with `status` as long as there are some in `answers`."""

    def __init__(self, asgi):
        self.asgi, self.came, self.answers = asgi, [], []

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.asgi(scope, receive, send)
        body, more = b"", True
        while more:
            part = await receive()
            body, more = body + part.get("body", b""), part.get("more_body", False)
        said = json.loads(body) if body else {}
        self.came.append(said.get("method", scope["method"]))
        given = False

        async def again():
            nonlocal given
            if given:
                return await receive()
            given = True
            return {"type": "http.request", "body": body, "more_body": False}
        if said.get("method") == "tools/call" and self.answers and (status := self.answers.pop(0)):
            refusal = json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32000, "message": "Bad Request: Server not initialized"}})
            await send({"type": "http.response.start", "status": status, "headers": [(b"content-type", b"application/json" if status == 400 else b"text/plain")]})
            return await send({"type": "http.response.body", "body": refusal.encode() if status == 400 else b"no"})
        await self.asgi(scope, again, send)


@pytest.fixture
def app_and_door(page):   # noqa: F811
    s = expenses()

    @s.tool(annotations=ToolAnnotations(read_only_hint=False))
    def save_it(what: str) -> dict:
        return {"alreadySaved": what, "notes": ["It was not saved again."]} if what == "twice" else {"saved": what}

    door = Door(s.streamable_http_app())
    port = free_port()
    with running(door, port):
        add(page, f"http://127.0.0.1:{port}/mcp")
        door.came.clear()

        def call(tool, **args):
            return page.post("/api/connectors/expenses/call", json={"tool": tool, "args": args})
        yield call, door


def test_a_call_is_one_request(app_and_door):
    call, door = app_and_door
    assert call("search_entries").json() == {"text": "chai 20"}
    assert call("add_entry", what="bus", amount=15).json() == {"text": "Added bus."}
    assert door.came == ["tools/call", "tools/call"]


def test_the_older_protocol_still_works_and_waits_for_no_goodbye(app_and_door):
    call, door = app_and_door
    asyncio.run(cn.change("expenses", old_protocol=True, protocol=None))
    assert call("search_entries").json() == {"text": "chai 20"}
    assert "initialize" in door.came and "tools/list" not in door.came


@pytest.mark.parametrize("status", [400, 404])
def test_a_server_that_speaks_another_version_now_is_greeted_again(app_and_door, status):
    call, door = app_and_door
    door.answers = [status]
    assert call("add_entry", what="bus", amount=15).json() == {"text": "Added bus."}
    assert door.came.count("tools/call") == 2 and cn.find("expenses").protocol is None


def test_only_what_cannot_do_harm_is_tried_again(app_and_door):
    call, door = app_and_door
    door.answers = [503]
    assert call("search_entries").json() == {"text": "chai 20"}
    assert door.came.count("tools/call") == 2
    door.came.clear()
    door.answers = [503]
    r = call("add_entry", what="bus", amount=15)
    assert r.status_code == 502 and "may or may not have been done" in r.json()["detail"]
    assert door.came.count("tools/call") == 1 and cn.find("expenses").problem is None


@pytest.mark.parametrize("status,said,unsure", [(202, "without an answer", True), (429, "too many requests", False)])
def test_an_answer_without_a_result_is_no_success(app_and_door, status, said, unsure):
    call, door = app_and_door
    door.answers = [status]
    r = call("add_entry", what="bus", amount=15)
    assert r.status_code == 502 and said in r.json()["detail"]
    assert ("may or may not have been done" in r.json()["detail"]) is unsure
    assert door.came.count("tools/call") == 1 and cn.find("expenses").problem is None


def test_one_thing_not_allowed_does_not_end_the_sign_in(app_and_door):
    call, door = app_and_door
    asyncio.run(cn.change("expenses", key="k"))
    door.answers = [403]
    r = call("add_entry", what="bus", amount=15)
    assert r.status_code == 502 and "doesn't allow this" in r.json()["detail"]
    c = cn.find("expenses")
    assert (c.key, c.problem, c.must_sign_in) == ("k", None, False)


def test_an_answer_that_says_nothing_was_done_is_marked(app_and_door):
    call, _ = app_and_door
    assert call("save_it", what="twice").json()["undone"] is True
    assert "undone" not in call("save_it", what="once").json()


def test_what_counts_as_not_done():
    def undone(text="", data=None):
        result = CallToolResult(content=[TextContent(type="text", text=text)] if text else [], structured_content=data)
        return cn._undone(result, cn._text(result))
    for data in ({"success": False}, {"ok": False, "id": 1}, {"error": "No such entry"}, {"confirm": "Delete it? Nothing is deleted yet."}, {"already_exists": True}):
        assert undone(data=data) and undone(json.dumps(data)), data
    assert undone("confirm: Delete chai? Nothing is deleted yet.") and undone("alreadySaved: chai")
    for data in ({"success": True}, {"error": None, "id": 1}, {"saved": ["a"], "alreadySaved": ["b"]}, {"confirm": True}, {"id": 7}):
        assert not undone(data=data), data
    assert not undone("Added chai.") and not undone("Confirmed and saved.")


def test_an_answer_keeps_its_facts():
    def text(said, data):
        return cn._text(CallToolResult(content=[TextContent(type="text", text=said)], structured_content=data))
    assert text("Found 1 entry.", {"entries": [{"id": "e1"}]}) == 'Found 1 entry.\n{"entries":[{"id":"e1"}]}'
    assert text('{"id": 1}', {"id": 1}) == '{"id": 1}'
    wide = json.dumps([{"a": i} for i in range(1400)], indent=2)
    assert len(wide) > cn.RESULT_CHARS and json.loads(text(wide, None)) == json.loads(wide)


def test_a_result_the_library_would_refuse_still_counts(page):   # noqa: F811
    s = expenses()

    @s.tool()
    def count_up() -> int:
        return 1
    s._tool_manager.get_tool("count_up").fn_metadata.output_schema["properties"]["result"]["type"] = "string"
    port = free_port()
    with running(s.streamable_http_app(), port):
        add(page, f"http://127.0.0.1:{port}/mcp")
        assert "error" not in page.post("/api/connectors/expenses/call", json={"tool": "count_up"}).json()


def test_a_good_sign_in_is_not_thrown_away(page):   # noqa: F811
    def signed(token):
        return cn.SignIn(tokens=OAuthToken(access_token=token, refresh_token=f"{token}-next", expires_in=3600), until=4e9,
                         client=OAuthClientInformationFull(client_id="c", redirect_uris=["http://localhost:8000/cb"]))
    c = cn.Connector(id="a", name="A", url="http://127.0.0.1:1/mcp", sign_in=signed("old"))
    cn.save([c])

    def renew(status, meanwhile=None):
        async def send(_):
            if meanwhile:
                await cn.change("a", sign_in=meanwhile)
            return httpx2.Response(status, json={})
        return asyncio.run(cn._renewed(c, send, True))
    with pytest.raises(cn.CannotConnect) as busy:
        renew(429)
    assert not busy.value.must_sign_in and cn.find("a").sign_in == c.sign_in
    assert renew(400, signed("new")).sign_in == signed("new") == cn.find("a").sign_in   # another request was faster
    cn.save([c])
    with pytest.raises(cn.CannotConnect) as over:
        renew(400)
    assert over.value.must_sign_in and cn.find("a").sign_in is None


def test_a_tool_that_begins_to_change_things_asks():
    had = cn.Connector(id="a", name="A", url="", tools=[cn.Tool(name="sync", title="Sync", reads=True, mode="free"), cn.Tool(name="wipe", title="Wipe", mode="free")])
    assert cn._seen(had, "sync", None, "", {}, ToolAnnotations(read_only_hint=False)).mode == "ask"
    assert cn._seen(had, "wipe", None, "", {}, None).mode == "free"   # the user's own choice


@pytest.mark.parametrize("name,reads", [("get_balance", True), ("listAccounts", True), ("search", True), ("get_or_create_user", False), ("list_and_delete", False),
                                        ("getaway_book", False), ("add_entry", False), ("readAndUpdate", False)])
def test_a_tool_the_app_says_nothing_about_is_judged_by_its_name(name, reads):
    assert cn._only_reads(name, None) is reads
    assert cn._only_reads(name, ToolAnnotations(read_only_hint=not reads)) is not reads
    assert cn._only_reads(name, ToolAnnotations(destructive_hint=True)) is False


def test_arguments_the_app_describes_badly_are_left_to_the_app():
    def wrong(takes, **args):
        return cn.wrong_args(cn.Tool(name="t", title="T", takes=takes), args)
    assert wrong({"type": "nonsense"}, a=1) is None and wrong({"properties": {"a": {"$ref": "#/$defs/gone"}}}, a=1) is None
    assert wrong({"properties": {"rows": {"items": {"properties": {"n": {"type": "integer"}}}}}}, rows=[{"n": 1}, {"n": "x"}]).startswith("rows.1.n: ")
