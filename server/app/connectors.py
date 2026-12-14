"""Connectors: apps the agent can use, each through the MCP server at its web address.

They are kept in `connectors.json` beside `keys.json` (git-ignored), with their keys and sign-ins, which never go to the
page. What a tool may do is decided when it is first seen: reading runs at once, anything else asks first. A server that
later calls a tool harmless does not change that; only the user does, in Settings.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import pathlib
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from ipaddress import ip_address
from typing import Any, Literal
from urllib.parse import parse_qs, urlsplit

import httpx2
from mcp import Client, MCPError
from mcp.client.auth import OAuthClientProvider
from mcp.client.auth.exceptions import OAuthFlowError
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamable_http_client
from mcp.shared.auth import (
    AuthorizationCodeResult, OAuthClientInformationFull, OAuthClientMetadata, OAuthMetadata, OAuthToken, ProtectedResourceMetadata,
)
from mcp_types import CallToolResult
from mcp_types.version import HANDSHAKE_PROTOCOL_VERSIONS
from pydantic import BaseModel, TypeAdapter

from app import model_settings as ms

CONNECT_SECONDS = 20
CALL_SECONDS = 90
SIGN_IN_SECONDS = 600
RESULT_CHARS = 3800   # the kit cuts a result at 4,000 without telling the model how to get the rest
ABOUT_CHARS = 2000
MAX_PAGES = 20
NAME_CHARS = 64       # the longest tool name that models take

Mode = Literal["free", "ask", "off"]


class Tool(BaseModel):
    name: str
    title: str
    about: str = ""
    takes: dict[str, Any] = {}
    reads: bool = False
    mode: Mode = "ask"


class SignIn(BaseModel):
    tokens: OAuthToken
    until: float | None = None
    client: OAuthClientInformationFull
    server: OAuthMetadata | None = None
    resource: ProtectedResourceMetadata | None = None
    issuer: str | None = None


class Connector(BaseModel):
    id: str
    name: str
    url: str
    header: str = "Authorization"
    key: str | None = None
    on: bool = True
    about: str = ""
    tools: list[Tool] = []
    old_protocol: bool = False   # then the newer one need not be tried first
    sign_in: SignIn | None = None
    must_sign_in: bool = False
    problem: str | None = None


class CannotConnect(Exception):
    """Why a connector doesn't work, in words for the user."""

    def __init__(self, why: str, must_sign_in: bool = False):
        super().__init__(why)
        self.must_sign_in = must_sign_in


_list = TypeAdapter(list[Connector])


def path() -> pathlib.Path:
    return ms.settings_path().with_name("connectors.json")


def load() -> list[Connector]:
    return ms.read_list(path(), _list)


def save(connectors: list[Connector]) -> None:
    ms.write_file(path(), json.dumps(_list.dump_python(connectors, mode="json", exclude_none=True), indent=2, ensure_ascii=False))


def find(id: str) -> Connector | None:
    return next((c for c in load() if c.id == id), None)


def change(id: str, **to: Any) -> Connector | None:
    """Changes what is in the file now. None when it was removed meanwhile."""
    now = load()
    at = next((i for i, c in enumerate(now) if c.id == id), None)
    if at is None:
        return None
    now[at] = now[at].model_copy(update=to)
    save(now)
    return now[at]


def new_id(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:20].strip("_") or "app"
    if slug[0].isdigit():
        slug = f"app_{slug}"
    taken = {c.id for c in load()}
    return next(s for s in (slug, *(f"{slug}_{n}" for n in range(2, len(taken) + 3))) if s not in taken)


def nearby(host: str) -> bool:
    try:
        return ip_address(host).is_private
    except ValueError:
        return host == "localhost" or host.endswith((".localhost", ".local"))


def address_problem(url: str, key: str | None) -> str | None:
    try:
        parts = urlsplit(url)
        host, _ = parts.hostname, parts.port
    except ValueError:
        host = None
    if not host or parts.scheme not in ("http", "https"):
        return "That isn't a web address. It starts with https:// and usually ends in /mcp."
    if parts.scheme == "http" and key and not nearby(host):
        return "This address starts with http://, so anyone on the way could read your key. Use https://."
    return None


def agent_name(id: str, tool: str) -> str:
    """The tool's name as the model sees it: which app, two underscores, which tool."""
    clean = f"{id}__{re.sub(r'[^A-Za-z0-9_-]', '_', tool)}"
    if clean == f"{id}__{tool}" and len(clean) <= NAME_CHARS:
        return clean
    return f"{clean[:NAME_CHARS - 7]}_{hashlib.sha256(tool.encode()).hexdigest()[:6]}"


def public(c: Connector) -> dict:
    """What the page may know: everything but the key and the sign-in."""
    return {
        "id": c.id, "name": c.name, "url": c.url, "has_key": bool(c.key), "on": c.on, "about": c.about, "problem": c.problem,
        "signed_in": c.sign_in is not None, "must_sign_in": c.must_sign_in, "signing_in": c.id in _signing,
        "tools": [{**t.model_dump(), "agent_name": agent_name(c.id, t.name)} for t in c.tools],
    }


class _Keeper:
    """Keeps a sign-in as the library gets or renews it."""

    def __init__(self, id: str):
        self.id = id
        self.provider: OAuthClientProvider | None = None

    async def get_tokens(self) -> None:
        return None

    async def get_client_info(self) -> None:
        return None

    async def set_client_info(self, client_info: OAuthClientInformationFull) -> None:
        pass   # kept with the tokens

    async def set_tokens(self, tokens: OAuthToken) -> None:
        now = self.provider.context
        change(self.id, sign_in=SignIn(tokens=tokens, until=now.token_expiry_time, client=now.client_info, server=now.oauth_metadata,
                                       resource=now.protected_resource_metadata, issuer=now.auth_server_url))


def _provider(c: Connector, redirect: str, show=None, wait=None) -> OAuthClientProvider:
    async def ended(*_):
        raise OAuthFlowError("the sign-in has ended")

    keeper = _Keeper(c.id)
    provider = OAuthClientProvider(c.url, OAuthClientMetadata(client_name="Intelligent UI", redirect_uris=[redirect]), keeper,
                                   redirect_handler=show or ended, callback_handler=wait or ended)
    keeper.provider = provider
    if c.sign_in:
        # The library would load only the tokens, not when they end or where to renew them.
        now = provider.context
        now.current_tokens, now.client_info, now.token_expiry_time = c.sign_in.tokens, c.sign_in.client, c.sign_in.until
        now.oauth_metadata, now.protected_resource_metadata, now.auth_server_url = c.sign_in.server, c.sign_in.resource, c.sign_in.issuer
        provider._initialized = True
    return provider


def _headers(c: Connector) -> dict[str, str]:
    if not c.key:
        return {}
    return {c.header: f"Bearer {c.key}" if c.header.lower() == "authorization" and " " not in c.key else c.key}


def _leaves(e: BaseException) -> list[BaseException]:
    return [leaf for x in e.exceptions for leaf in _leaves(x)] if isinstance(e, BaseExceptionGroup) else [e]


def _why(c: Connector, e: Exception, answers: list[int]) -> CannotConnect:
    causes = _leaves(e)
    ours = next((x for x in causes if isinstance(x, CannotConnect)), None)
    if ours:
        return ours
    if any(isinstance(x, OAuthFlowError) for x in causes) or answers[-1:] in ([401], [403]):
        if c.key:
            return CannotConnect(f"{c.name} refused the key. Check it, and that it hasn't been taken back.")
        return CannotConnect(f"{c.name} wants you to sign in{' again' if c.sign_in else ', or it needs a key'}.", must_sign_in=True)
    if any(isinstance(x, (TimeoutError, httpx2.TimeoutException)) for x in causes):
        return CannotConnect(f"{c.name} took too long to answer.")
    if any(isinstance(x, httpx2.TransportError) for x in causes):
        return CannotConnect(f"{c.name} can't be reached. Check the address, and that it is running.")
    if 404 in answers or 405 in answers:
        return CannotConnect("There is no MCP server at this address. Most end in /mcp.")
    if answers and answers[-1] >= 500:
        return CannotConnect(f"{c.name} has a problem of its own (it answered {answers[-1]}).")
    said = next((str(x) for x in causes if isinstance(x, MCPError)), "")
    return CannotConnect(f"{c.name} didn't answer as an MCP server{f': {said[:200]}' if said else ''}.")


_turns: dict[str, asyncio.Lock] = {}


@asynccontextmanager
async def connected(c: Connector, seconds: float, auth: httpx2.Auth | None = None) -> AsyncIterator[Client]:
    """An open connection to a connector. Everything that goes wrong inside comes out as CannotConnect."""
    answers: list[int] = []

    async def note(response: httpx2.Response) -> None:
        if str(response.url).partition("?")[0] == c.url.partition("?")[0] or not auth:   # not the sign-in's own questions
            answers.append(response.status_code)

    # A sign-in is renewed by whoever finds it has run out. Two at once would each spend the same renewal.
    turn = _turns.setdefault(c.id, asyncio.Lock()) if c.sign_in and auth is None else None
    if turn:
        await turn.acquire()
    try:
        if turn:
            if fresh := find(c.id):
                c = c.model_copy(update={"sign_in": fresh.sign_in})
            auth = _provider(c, str(c.sign_in.client.redirect_uris[0])) if c.sign_in else None

        def http(headers=None, timeout=None, auth=auth) -> httpx2.AsyncClient:
            return httpx2.AsyncClient(headers={**_headers(c), **(headers or {})}, timeout=timeout or httpx2.Timeout(30, read=seconds), auth=auth,
                                      event_hooks={"response": [note]})

        async with asyncio.timeout(seconds):
            if urlsplit(c.url).path.rstrip("/").endswith("/sse"):
                async with Client(sse_client(c.url, httpx_client_factory=http, auth=auth), mode="legacy") as client:
                    yield client
            else:
                async with http() as web, Client(streamable_http_client(c.url, http_client=web), mode="legacy" if c.old_protocol else "auto") as client:
                    yield client
    except Exception as e:
        raise _why(c, e, answers) from e
    finally:
        if turn:
            turn.release()


def _seen(old: Connector, name: str, title: str | None, about: str | None, takes: dict, hints) -> Tool:
    reads = bool(hints and hints.read_only_hint)
    before = next((t for t in old.tools if t.name == name), None)
    words = re.sub(r"[_\-.]+", " ", name).strip() or name
    return Tool(name=name, title=(title or (hints and hints.title) or words[0].upper() + words[1:])[:80], about=(about or "").strip(),
                takes={k: v for k, v in takes.items() if k != "$schema"}, reads=reads, mode=before.mode if before else "free" if reads else "ask")


async def look(c: Connector, auth: httpx2.Auth | None = None, seconds: float = CONNECT_SECONDS) -> dict:
    """Asks a connector what it can do. Returns what to keep."""
    tools, cursor = [], None
    async with connected(c.model_copy(update={"old_protocol": False}), seconds, auth) as client:
        for _ in range(MAX_PAGES):
            page = await client.list_tools(cursor=cursor)
            tools += page.tools
            cursor = page.next_cursor
            if not cursor:
                break
        about, old = (client.instructions or "").strip()[:ABOUT_CHARS], client.protocol_version in HANDSHAKE_PROTOCOL_VERSIONS
    now = find(c.id) or c   # the user may have changed a tool meanwhile
    return {"about": about, "old_protocol": old, "must_sign_in": False, "problem": None,
            "tools": [_seen(now, t.name, t.title, t.description, t.input_schema, t.annotations) for t in tools]}


async def check(c: Connector) -> None:
    """Looks again and keeps the result, or what is wrong."""
    try:
        found = await look(c)
    except CannotConnect as e:
        found = {"problem": str(e), "must_sign_in": e.must_sign_in}
    change(c.id, **found)


def _text(result: CallToolResult) -> str:
    parts = []
    for block in result.content:
        if block.type == "text":
            parts.append(block.text)
        elif block.type == "resource" and hasattr(block.resource, "text"):
            parts.append(block.resource.text)
        elif block.type == "resource_link":
            parts.append(f"{block.name}: {block.uri}")
        else:
            parts.append(f"({block.type}: this app can't show it yet)")
    text = "\n".join(p for p in parts if p)
    if not text:
        text = "Done." if result.structured_content is None else json.dumps(result.structured_content, ensure_ascii=False)
    if len(text) > RESULT_CHARS:
        text = f"{text[:RESULT_CHARS]}\n(Cut here. The whole answer has {len(text):,} characters: ask for less at a time.)"
    return text


async def call(c: Connector, tool: str, args: dict) -> dict:
    """Runs one tool. `error` is the app saying no; CannotConnect is the app not answering."""
    async with connected(c, CALL_SECONDS) as client:
        try:
            result = await client.call_tool(tool, args)
        except MCPError as e:
            return {"error": str(e)[:500]}
        return {"error" if result.is_error else "text": _text(result)}


_signing: dict[str, asyncio.Task] = {}
_waiting: dict[str, asyncio.Future] = {}   # by the state the sign-in page sends back


async def start_sign_in(c: Connector, redirect: str) -> str | None:
    """Starts a sign-in and gives the page to open for it. None when none was needed after all."""
    if c.id in _signing:
        _signing.pop(c.id).cancel()
    loop = asyncio.get_running_loop()
    page: asyncio.Future[str] = loop.create_future()
    back: asyncio.Future[AuthorizationCodeResult] = loop.create_future()
    state = ""

    async def show(url: str) -> None:
        nonlocal state
        if urlsplit(url).scheme not in ("http", "https"):
            raise CannotConnect(f"{c.name} gave a sign-in page that isn't a web address.")
        state = parse_qs(urlsplit(url).query)["state"][0]
        _waiting[state] = back
        page.set_result(url)

    async def wait() -> AuthorizationCodeResult:
        return await back

    async def run() -> None:
        try:
            plain = c.model_copy(update={"sign_in": None, "key": None})
            change(c.id, key=None, **await look(plain, _provider(plain, redirect, show, wait), SIGN_IN_SECONDS))
        except CannotConnect as e:
            why = f"The sign-in didn't work. {e}" if page.done() or not e.must_sign_in else f"{c.name} doesn't offer a sign-in this app can use. Give it a key instead."
            change(c.id, problem=why, must_sign_in=True)
            if not page.done():
                page.set_exception(CannotConnect(why))
        finally:
            _waiting.pop(state, None)
            if _signing.get(c.id) is task:
                del _signing[c.id]

    task = _signing[c.id] = asyncio.create_task(run())
    await asyncio.wait({task, page}, return_when=asyncio.FIRST_COMPLETED)
    return page.result() if page.done() else None


def finish_sign_in(state: str, code: str | None, issuer: str | None, error: str | None) -> bool:
    """The sign-in page sent the user back. False when nobody is waiting for it."""
    back = _waiting.pop(state, None)
    if back is None or back.done():
        return False
    if code:
        back.set_result(AuthorizationCodeResult(code=code, state=state, iss=issuer))
    else:
        back.set_exception(CannotConnect(f"It said: {(error or 'no code')[:200]}."))
    return True


def forget(id: str) -> None:
    if id in _signing:
        _signing.pop(id).cancel()
    save([c for c in load() if c.id != id])
