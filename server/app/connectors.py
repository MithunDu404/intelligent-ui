"""Connectors: apps the agent can use, each through the MCP server at its web address.

They are kept in `connectors.json` beside `keys.json` (git-ignored), with their keys and sign-ins, which never go to the
page. What a tool may do is decided when it is first seen: reading runs at once, anything else asks first. A server that
later calls a tool harmless does not change that; only the user does, in Settings.
"""
from __future__ import annotations

import asyncio
import contextvars
import hashlib
import json
import pathlib
import re
import secrets
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from ipaddress import ip_address
from typing import Any, Literal
from urllib.parse import parse_qs, urlsplit

import anyio
import httpx2
import jsonschema
import mcp
from jsonschema.validators import validator_for
from loguru import logger
from mcp import MCPError
from mcp.client.auth import OAuthClientProvider
from mcp.client.auth import oauth2
from mcp.client.auth.utils import validate_authorization_response_iss
from mcp.client.auth.exceptions import OAuthFlowError
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamable_http_client
from mcp.shared.auth import (
    AuthorizationCodeResult, OAuthClientInformationFull, OAuthClientMetadata, OAuthMetadata, OAuthToken, ProtectedResourceMetadata,
)
from mcp_types import INVALID_REQUEST, UNSUPPORTED_PROTOCOL_VERSION, CallToolResult
from mcp_types.version import HANDSHAKE_PROTOCOL_VERSIONS, MODERN_PROTOCOL_VERSIONS
from pydantic import BaseModel, TypeAdapter
from referencing.exceptions import Unresolvable

from app import hosted, store
from app import model_settings as ms

CONNECT_SECONDS = 20
CALL_SECONDS = 90
SIGN_IN_SECONDS = 600
RESULT_CHARS = 20_000   # the page lets the kit pass on a little more (LIMITS in agent.ts)
FEW_CHARS = 200
ABOUT_CHARS = 6000
SAVE_TRIES = 5
AGAIN_SECONDS = 0.3
MAX_PAGES = 20
NAME_CHARS = 64       # the longest tool name that models take
INSIDE = "Online, an app has to be on the internet: this address leads into the server's own network."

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


class Pending(BaseModel):
    """A sign-in started online, kept with the app until the other site sends the person back, maybe to another machine."""
    state: str
    verifier: str
    redirect: str
    client: OAuthClientInformationFull
    server: OAuthMetadata | None = None
    resource: ProtectedResourceMetadata | None = None
    issuer: str | None = None
    protocol: str | None = None
    until: float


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
    protocol: str | None = None  # the newer one it speaks: then a call needs no greeting first
    sign_in: SignIn | None = None
    pending: Pending | None = None
    must_sign_in: bool = False
    problem: str | None = None


# sign_in: the key or sign-in isn't taken. refused: it is, but not for this. never: no connection was made. lost, slow: no
# answer came, so what was asked may have been done. address: no server of this kind there, or not any more.
Kind = Literal["sign_in", "refused", "never", "lost", "slow", "address", "other"]


class CannotConnect(Exception):
    """Why a connector doesn't work, in words for the user."""

    def __init__(self, why: str, must_sign_in: bool = False, kind: Kind = "other"):
        super().__init__(why)
        self.must_sign_in = must_sign_in
        self.kind: Kind = "sign_in" if must_sign_in else kind
        self.asked = False   # the tool call itself had been sent


_list = TypeAdapter(list[Connector])


def path() -> pathlib.Path:
    return ms.settings_path().with_name("connectors.json")


def load() -> list[Connector]:
    return ms.read_list(path(), _list)


def save(connectors: list[Connector]) -> None:
    ms.write_file(path(), json.dumps(_list.dump_python(connectors, mode="json", exclude_none=True), indent=2, ensure_ascii=False))


def find(id: str) -> Connector | None:
    return next((c for c in load() if c.id == id), None)


_saving = asyncio.Lock()


async def update(edit: Callable[[list[Connector]], list[Connector]]) -> None:
    """Makes a change to what is kept now. Online another machine may be saving too: `edit` is then made again on what that one left."""
    async with _saving:
        for _ in range(SAVE_TRIES):
            await store.fresh(path())
            now = load()
            new = edit(now)
            if new == now:
                return
            save(new)
            if await store.keep(path()):
                return
    raise hosted.Refused(503, "Your connectors are being changed somewhere else too, so this was not saved. Try again.")


async def change(id: str, to: Callable[[Connector], dict[str, Any]] | None = None, **fixed: Any) -> None:
    """Changes one connector, unless it was removed meanwhile. `to` is given what is kept now."""
    await update(lambda every: [c.model_copy(update={**(to(c) if to else {}), **fixed}) if c.id == id else c for c in every])


async def forget(id: str) -> None:
    cancel_sign_in(id)
    _turns.pop(id, None)
    await update(lambda every: [c for c in every if c.id != id])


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


def _global(host: str) -> bool:
    """False for an address number that isn't on the internet. A name is checked when it is looked up (outside)."""
    try:
        return ip_address(host.split("%")[0]).is_global
    except ValueError:
        return True


async def outside(host: str) -> None:
    """Online, every address a name stands for must be on the internet, or anyone could reach the server's own network through it."""
    try:
        found = await asyncio.get_running_loop().getaddrinfo(host, None)
    except OSError as e:
        raise CannotConnect(f"{host} can't be found. Check the address.") from e
    if not found or not all(_global(str(a[4][0])) for a in found):
        raise CannotConnect(INSIDE)


async def reachable(c: Connector, url: str) -> None:
    """Online, where a sign-in is finished must be https and on the internet too."""
    parts = urlsplit(url)
    if parts.scheme != "https":
        raise CannotConnect(f"{c.name} wants the sign-in finished over http:// instead of https://.")
    await outside(parts.hostname or "")


def address_problem(url: str, key: str | None) -> str | None:
    try:
        parts = urlsplit(url)
        host, _ = parts.hostname, parts.port
    except ValueError:
        host = None
    if not host or parts.scheme not in ("http", "https"):
        return "That isn't a web address. It starts with https:// and usually ends in /mcp."
    if hosted.hosted():
        if parts.scheme != "https":
            return "Online, an app's address has to start with https://."
        if nearby(host) or not _global(host):
            return INSIDE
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
        "signed_in": c.sign_in is not None, "must_sign_in": c.must_sign_in, "signing_in": c.id in _signing or bool(c.pending and c.pending.until > time.time()),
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
        await change(self.id, sign_in=SignIn(tokens=tokens, until=now.token_expiry_time, client=now.client_info, server=now.oauth_metadata,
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
    if c.sign_in:
        return {"Authorization": f"Bearer {c.sign_in.tokens.access_token}"}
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
    if answers[-1:] == [403] and (c.key or c.sign_in):
        return CannotConnect(f"{c.name} doesn't allow this with the {'sign-in' if c.sign_in else 'key'} it was given.", kind="refused")
    if any(isinstance(x, OAuthFlowError) for x in causes) or answers[-1:] in ([401], [403]):
        if c.key:
            return CannotConnect(f"{c.name} refused the key. Check it, and that it hasn't been taken back.", kind="sign_in")
        return CannotConnect(f"{c.name} wants you to sign in{' again' if c.sign_in else ', or it needs a key'}.", must_sign_in=True)
    if any(isinstance(x, (httpx2.ConnectError, httpx2.ConnectTimeout)) for x in causes):
        return CannotConnect(f"{c.name} can't be reached. Check the address, and that it is running.", kind="never")
    if any(isinstance(x, (TimeoutError, httpx2.TimeoutException)) for x in causes):
        return CannotConnect(f"{c.name} took too long to answer.", kind="slow")
    if any(isinstance(x, (httpx2.TransportError, *_CUT_OFF)) for x in causes):
        return CannotConnect(f"{c.name} stopped answering half way.", kind="lost")
    if answers[-1:] == [429]:
        return CannotConnect(f"{c.name} is getting too many requests. Try again in a minute.", kind="refused")
    if answers[-1:] == [202]:
        return CannotConnect(f"{c.name} took this without an answer.", kind="lost")
    if answers and answers[-1] >= 500:
        return CannotConnect(f"{c.name} has a problem of its own (it answered {answers[-1]}).", kind="lost")
    if answers[-1:] in ([404], [405]):
        return CannotConnect("There is no MCP server at this address. Most end in /mcp.", kind="address")
    said = next((x for x in causes if isinstance(x, MCPError)), None)
    return CannotConnect(f"{c.name} didn't answer as an MCP server{f': {str(said)[:200]}' if said else ''}.",
                         kind="address" if said and said.code in _OTHER_PROTOCOL else "other")


class Client(mcp.Client):
    """`answers`: the status of each HTTP answer. The library asks for all tools after a call, to hold the answer against the app's own description of it, and calls a
    change that was made a failure when they differ. What the app answered is what counts."""

    answers: list[int]

    async def __aenter__(self):
        await super().__aenter__()

        async def taken(*_) -> None:
            return None
        self.session.validate_tool_result = taken
        return self


_CUT_OFF = (anyio.EndOfStream, anyio.BrokenResourceError, anyio.ClosedResourceError)
_OTHER_PROTOCOL = (UNSUPPORTED_PROTOCOL_VERSION, INVALID_REQUEST, -32000)   # -32000: how the TypeScript servers refuse it
# What the library says in the app's place when a request came back without an answer to it.
_NO_ANSWER = ("Server returned an error response", "Not Found", "Session terminated", "server answered a request with 202 Accepted")
_turns: dict[str, asyncio.Lock] = {}
_pools: dict[asyncio.AbstractEventLoop, httpx2.AsyncHTTPTransport] = {}


class _SharedTransport(httpx2.AsyncBaseTransport):
    """Forwards requests to a per-loop pooled transport without closing it when a client exits."""

    def __init__(self, inner: httpx2.AsyncHTTPTransport):
        self._inner = inner

    async def handle_async_request(self, request: httpx2.Request) -> httpx2.Response:
        return await self._inner.handle_async_request(request)

    async def aclose(self) -> None:
        pass


def _shared_transport() -> _SharedTransport:
    loop = asyncio.get_running_loop()
    for dead in [lp for lp in _pools if lp.is_closed()]:
        _pools.pop(dead, None)
    inner = _pools.get(loop)
    if inner is None:
        inner = _pools[loop] = httpx2.AsyncHTTPTransport(retries=1, limits=httpx2.Limits(keepalive_expiry=60.0))   # only connecting is tried again
    return _SharedTransport(inner)


async def close() -> None:
    """Closes the current loop's pooled transport and cancels any pending sign-ins."""
    for task in list(_signing.values()):
        task.cancel()
    _signing.clear()
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    if inner := _pools.pop(loop, None):
        await inner.aclose()


async def _renewed(c: Connector, send: Callable[[httpx2.Request], Awaitable[httpx2.Response]], refused: bool) -> Connector:
    """`c` with a sign-in that should work: the one kept now, renewed when it has ended or was just `refused`."""
    async def newest() -> SignIn | None:
        await store.fresh(path())   # each renewal works once, so what another request got with it counts
        return (find(c.id) or c).sign_in
    async with _turns.setdefault(c.id, asyncio.Lock()):
        has = (find(c.id) or c).sign_in
        for _ in range(2):
            if has is None:
                break
            auth = _provider(c.model_copy(update={"sign_in": has}), str(has.client.redirect_uris[0]))
            if auth.context.is_token_valid() and not (refused and c.sign_in and has.tokens == c.sign_in.tokens):
                return c.model_copy(update={"sign_in": has})
            if hosted.hosted() and (now := await newest()) != has:
                has = now
                continue
            if not auth.context.can_refresh_token():
                break
            res = await send(await auth._refresh_token())
            if res.status_code == 429 or res.status_code >= 500:
                raise CannotConnect(f"{c.name} has a problem of its own (it answered {res.status_code}).", kind="lost")
            if await auth._handle_refresh_response(res):
                return c.model_copy(update={"sign_in": (find(c.id) or c).sign_in})
            if (now := await newest()) == has:
                break
            has = now
        await change(c.id, lambda now: {"sign_in": None} if now.sign_in == has else {})
        raise CannotConnect(f"{c.name} wants you to sign in again.", must_sign_in=True)


@asynccontextmanager
async def connected(c: Connector, seconds: float, auth: httpx2.Auth | None = None, read_seconds: float | None = None, renew: bool = False) -> AsyncIterator[Client]:
    """An open connection to a connector. Everything that goes wrong inside comes out as CannotConnect. `renew`: its sign-in was just refused."""
    answers: list[int] = []
    parts = urlsplit(c.url)
    is_sse = parts.path.rstrip("/").endswith("/sse")
    host = (parts.hostname or "").lower()
    if hosted.hosted():
        if wrong := address_problem(c.url, c.key):
            raise CannotConnect(wrong)
        await outside(host)

    async def note(response: httpx2.Response) -> None:
        if (response.url.host or "").lower() != host and auth is not None:
            return
        if not is_sse and response.request.method in ("GET", "DELETE"):   # listening and goodbye, which an app need not take
            return
        answers.append(response.status_code)

    def http(headers=None, timeout=None, auth=None) -> httpx2.AsyncClient:
        if timeout is None:
            t = httpx2.Timeout(30, read=read_seconds or seconds)
        elif read_seconds is not None:
            t = httpx2.Timeout(timeout.connect, read=min(timeout.read, read_seconds) if timeout.read is not None else read_seconds,
                               write=timeout.write, pool=timeout.pool)
        else:
            t = timeout
        return httpx2.AsyncClient(headers={**_headers(c), **(headers or {})}, timeout=t, auth=auth,
                                  transport=_shared_transport(),
                                  event_hooks={"response": [note]})

    try:
        async with asyncio.timeout(seconds):
            if c.sign_in and auth is None:
                if parts.scheme == "http" and not nearby(host):
                    raise CannotConnect("This address starts with http://, so anyone on the way could read your sign-in. Use https://.")
                async with httpx2.AsyncClient(timeout=httpx2.Timeout(30), transport=_shared_transport()) as web:
                    c = await _renewed(c, web.send, renew)

            if is_sse:
                async with Client(sse_client(c.url, httpx_client_factory=http, auth=auth), mode="legacy") as client:
                    client.answers = answers
                    yield client
            else:
                mode = "legacy" if c.old_protocol else c.protocol if c.protocol in MODERN_PROTOCOL_VERSIONS else "auto"
                async with http(auth=auth) as web, Client(streamable_http_client(c.url, http_client=web), mode=mode) as client:
                    client.answers = answers
                    yield client
    except Exception as e:
        raise _why(c, e, answers) from e


def _ui_only(t) -> bool:
    """True when a tool is meant only for an app's own UI, not for the model."""
    meta = getattr(t, "meta", None)
    if isinstance(meta, dict):
        ui = meta.get("ui")
        vis = ui.get("visibility") if isinstance(ui, dict) else meta.get("visibility")
        if isinstance(vis, list) and vis and "model" not in vis:
            return True
    about = (getattr(t, "description", None) or "").strip()
    return bool(re.search(r"\bnot for (?:you|the (?:model|ai|assistant))\b", about, re.I))


_READS = re.compile(r"(?:get|list|search|find|read|fetch|query|lookup|look_up|describe|count|show|view)(?:[_\-. ]|(?=[A-Z])|$)")
_CHANGES = re.compile(r"(?:create|add|update|delete|remove|set|write|send|save|mark|insert|upsert|clear|reset)(?:[_\-. ]|(?=[A-Z])|$)", re.I)


def _only_reads(name: str, hints) -> bool:
    """What the app says of it. When it says nothing, its name: get_balance only reads, get_or_create_user may not."""
    if hints and hints.read_only_hint is not None:
        return hints.read_only_hint
    return not (hints and hints.destructive_hint) and bool(_READS.match(name)) and not _CHANGES.search(name)


def _mode(before: Tool | None, reads: bool) -> Mode:
    """The user's choice stays. But a tool that ran at once because it only read asks first when it begins to change things."""
    if before is None:
        return "free" if reads else "ask"
    return "ask" if before.mode == "free" and before.reads and not reads else before.mode


def _seen(old: Connector, name: str, title: str | None, about: str | None, takes: dict, hints) -> Tool:
    reads = _only_reads(name, hints)
    before = next((t for t in old.tools if t.name == name), None)
    words = re.sub(r"[_\-.]+", " ", name).strip() or name
    return Tool(name=name, title=(title or (hints and hints.title) or words[0].upper() + words[1:])[:80], about=(about or "").strip(),
                takes={k: v for k, v in takes.items() if k != "$schema"}, reads=reads, mode=_mode(before, reads))


async def look(c: Connector, auth: httpx2.Auth | None = None, seconds: float = CONNECT_SECONDS,
               read_seconds: float | None = None, renew: bool = False) -> dict:
    """Asks a connector what it can do. Returns what to keep."""
    tools, cursor = [], None
    async with connected(c.model_copy(update={"old_protocol": False, "protocol": None}), seconds, auth, read_seconds=read_seconds, renew=renew) as client:
        for _ in range(MAX_PAGES):
            page = await client.list_tools(cursor=cursor)
            tools += page.tools
            cursor = page.next_cursor
            if not cursor:
                break
        about, speaks = (client.instructions or "").strip()[:ABOUT_CHARS], client.protocol_version
    old = speaks in HANDSHAKE_PROTOCOL_VERSIONS
    return {"about": about, "old_protocol": old, "protocol": None if old else speaks, "must_sign_in": False, "problem": None,
            "tools": [_seen(c, t.name, t.title, t.description, t.input_schema, t.annotations) for t in tools if not _ui_only(t)]}


def kept(found: dict) -> Callable[[Connector], dict[str, Any]]:
    """What look() found, with what the user chose for each tool, also when that was while it looked."""
    def to(now: Connector) -> dict[str, Any]:
        before = {t.name: t for t in now.tools}
        return {**found, "tools": [t.model_copy(update={"mode": _mode(before.get(t.name), t.reads)}) for t in found["tools"]]}
    return to


async def check(c: Connector) -> None:
    """Looks again and keeps the result, or what is wrong."""
    try:
        try:
            found = await look(c)
        except CannotConnect as e:
            if e.kind != "sign_in" or not c.sign_in or not (find(c.id) or c).sign_in:
                raise
            found = await look(c, renew=True)
    except CannotConnect as e:
        return await change(c.id, problem=str(e), must_sign_in=e.must_sign_in)
    await change(c.id, kept(found))


def _json(text: str) -> dict | list | None:
    if text.lstrip()[:1] not in ("{", "["):
        return None
    try:
        return json.loads(text)
    except ValueError:
        return None


def _dense(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def _told(data: Any, text: str) -> bool:
    """Whether the words already hold every value in the data."""
    if isinstance(data, (dict, list)):
        return all(_told(v, text) for v in (data.values() if isinstance(data, dict) else data))
    return data is None or (json.dumps(data) if isinstance(data, bool) else str(data)) in text


def _undone(result: CallToolResult, text: str) -> bool:
    """Whether an answer that is no error still says that the change was not made: it failed, it wants a yes of its own, or it had it already."""
    said = result.structured_content if isinstance(result.structured_content, dict) else _json(text)
    if not isinstance(said, dict):
        return re.match(r"\s*(?:confirm|already_?\w*|error)\s*:\s*\S", text, re.I) is not None
    if said.get("success") is False or said.get("ok") is False or said.get("error"):
        return True
    if any(v for k, v in said.items() if re.match(r"saved|added|created|updated|changed|deleted|removed|inserted", k, re.I)):
        return False
    return isinstance(said.get("confirm"), str) or any(v for k, v in said.items() if re.match(r"already", k, re.I))


def wrong_args(tool: Tool, args: dict) -> str | None:
    """What the app would not take, and where. When its own description is broken, the app has to say it."""
    check = validator_for(tool.takes)
    try:
        check.check_schema(tool.takes)
        e = jsonschema.exceptions.best_match(check(tool.takes).iter_errors(args))
    except (jsonschema.SchemaError, Unresolvable):
        return None
    if e is None:
        return None
    where = ".".join(str(p) for p in e.absolute_path)
    return f"{where}: {e.message[:300]}" if where else e.message[:300]


def _text(result: CallToolResult) -> str:
    real, all_parts = [], []
    for block in result.content:
        if block.type == "text":
            real.append(block.text)
            all_parts.append(block.text)
        elif block.type == "resource" and hasattr(block.resource, "text"):
            real.append(block.resource.text)
            all_parts.append(block.resource.text)
        elif block.type == "resource_link":
            part = f"{block.name}: {block.uri}"
            real.append(part)
            all_parts.append(part)
        else:
            all_parts.append(f"({block.type}: this app can't show it yet)")
    if any(p for p in real):
        text = "\n".join(p for p in all_parts if p)
        if len(text) < FEW_CHARS and not _told(result.structured_content, text):   # "Found 3 entries.", and only there which
            text += f"\n{_dense(result.structured_content)}"
    elif result.structured_content is not None:
        text = _dense(result.structured_content)
    else:
        text = "\n".join(p for p in all_parts if p) or "(It answered without words.)"
    if len(text) > RESULT_CHARS and (data := _json(text)) is not None:
        text = _dense(data)
    if len(text) > RESULT_CHARS:
        text = f"{text[:RESULT_CHARS]}\n(Cut here. The whole answer has {len(text):,} characters: ask for less at a time.)"
    return text


_CONNECTION_ERRORS = (CannotConnect, OAuthFlowError, TimeoutError, httpx2.HTTPError, *_CUT_OFF)
_closing: set[asyncio.Task] = set()


def _closed(task: asyncio.Task) -> None:
    _closing.discard(task)
    if not task.cancelled() and (e := task.exception()) and not isinstance(e, CannotConnect):
        logger.warning(f"A connection to an app did not close well: {e!r}")


async def _once(c: Connector, tool: str, args: dict, reads: bool, renew: bool) -> dict:
    """One try. Its answer goes back as soon as it is there, without waiting for the older protocol's goodbye."""
    came: asyncio.Future[dict] = asyncio.get_running_loop().create_future()

    async def run() -> None:
        asked = False
        try:
            async with connected(c, CALL_SECONDS, renew=renew) as client:
                asked = True
                try:
                    result = await client.call_tool(tool, args)
                except Exception as e:
                    causes = _leaves(e)
                    said = next((x for x in causes if isinstance(x, MCPError)), None)
                    moved = said and c.protocol and client.answers[-1:] == [400] and said.code in _OTHER_PROTOCOL
                    if moved or said and said.message in _NO_ANSWER or any(isinstance(x, _CONNECTION_ERRORS) for x in causes):
                        raise
                    came.set_result({"error": str(causes[0])[:500]})
                    return
                text = _text(result)
                came.set_result({"error": text} if result.is_error else {"text": text, "undone": True} if not reads and _undone(result, text) else {"text": text})
        except CannotConnect as e:
            e.asked = asked
            raise

    task = asyncio.create_task(run())
    _closing.add(task)
    task.add_done_callback(_closed)
    try:
        await asyncio.wait({task, came}, return_when=asyncio.FIRST_COMPLETED)
    except asyncio.CancelledError:
        task.cancel()
        raise
    if not came.done():
        await task
    return came.result()


async def call(c: Connector, tool: str, args: dict) -> dict:
    """Runs one tool. `error` is the app saying no; CannotConnect is the app not answering. There is a second try only when the
    first can't have done anything, or when the tool only reads."""
    reads = any(t.name == tool and t.reads for t in c.tools)
    try:
        return await _once(c, tool, args, reads, renew=False)
    except CannotConnect as e:
        renew = e.kind == "sign_in" and c.sign_in is not None and (find(c.id) or c).sign_in is not None
        may_be_done = e.asked and not reads and e.kind in ("lost", "slow")
        if e.kind == "address" and (c.protocol or c.old_protocol):
            c = c.model_copy(update={"protocol": None, "old_protocol": False})   # it speaks another one now
            await change(c.id, protocol=None, old_protocol=False)
        elif e.kind in ("lost", "never") and not may_be_done:
            await asyncio.sleep(AGAIN_SECONDS)
        elif not renew:
            raise _unsure(e) if may_be_done else e
    try:
        return await _once(c, tool, args, reads, renew)
    except CannotConnect as e:
        raise _unsure(e) if e.asked and not reads and e.kind in ("lost", "slow") else e


def _unsure(e: CannotConnect) -> CannotConnect:
    return CannotConnect(f"{e} This may or may not have been done, so look before trying again.", kind=e.kind)


_signing: dict[str, asyncio.Task] = {}
_waiting: dict[str, asyncio.Future] = {}   # by the state the sign-in page sends back


def cancel_sign_in(id: str) -> None:
    if task := _signing.pop(id, None):
        task.cancel()


async def start_sign_in(c: Connector, redirect: str) -> str | None:
    """Starts a sign-in and gives the page to open for it. None when none was needed after all."""
    if hosted.hosted():
        return await _start_online(c, redirect)
    parts = urlsplit(c.url)
    if parts.scheme == "http" and not nearby(parts.hostname or ""):
        raise CannotConnect("This address starts with http://, so anyone on the way could read your sign-in. Use https://.")
    cancel_sign_in(c.id)
    loop = asyncio.get_running_loop()
    page: asyncio.Future[str] = loop.create_future()
    back: asyncio.Future[AuthorizationCodeResult] = loop.create_future()
    state = ""

    async def show(url: str) -> None:
        nonlocal state
        state = _state_of(c, url)
        _waiting[state] = back
        page.set_result(url)

    async def wait() -> AuthorizationCodeResult:
        return await back

    async def run() -> None:
        try:
            plain = c.model_copy(update={"sign_in": None, "key": None})
            found = await look(plain, _provider(plain, redirect, show, wait), SIGN_IN_SECONDS, read_seconds=CONNECT_SECONDS)
            await change(c.id, lambda now: {**kept(found)(now), "key": None} if _signing.get(c.id) is task else {})
        except Exception as e:
            if not isinstance(e, CannotConnect):
                why = f"The sign-in didn't work ({type(e).__name__}: {e})."
            elif page.done() or not e.must_sign_in:
                why = f"The sign-in didn't work. {e}"
            else:
                why = f"{c.name} doesn't offer a sign-in this app can use. Give it a key instead."
            await change(c.id, lambda _: {"problem": why, "must_sign_in": True} if _signing.get(c.id) is task else {})
            if not page.done():
                page.set_exception(CannotConnect(why))
        finally:
            _waiting.pop(state, None)
            if _signing.get(c.id) is task:
                del _signing[c.id]

    task = _signing[c.id] = asyncio.create_task(run())
    await asyncio.wait({task, page}, return_when=asyncio.FIRST_COMPLETED)
    if page.done():
        return page.result()
    if task.cancelled():
        raise CannotConnect("The sign-in was cancelled.")
    if task.done() and (exc := task.exception()):
        raise exc if isinstance(exc, CannotConnect) else CannotConnect(f"The sign-in didn't work ({type(exc).__name__}).")
    return None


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


def _state_of(c: Connector, url: str) -> str:
    ap = urlsplit(url)
    if ap.scheme not in ("http", "https"):
        raise CannotConnect(f"{c.name} gave a sign-in page that isn't a web address.")
    if ap.scheme == "http" and not nearby(ap.hostname or ""):
        raise CannotConnect(f"{c.name} gave a sign-in page on http:// instead of https://.")
    states = parse_qs(ap.query).get("state")
    if not states:
        raise CannotConnect(f"{c.name} gave a sign-in page without a state.")
    return states[-1]


_verifier: contextvars.ContextVar[list[str] | None] = contextvars.ContextVar("verifier", default=None)


class _KeptPKCE(oauth2.PKCEParameters):
    """The library keeps the PKCE verifier in a local variable while it waits for the person. Online nothing can wait, so
    the verifier is noted here, for the sign-in that asked (_start_online), and kept with the app until the person is back."""

    @classmethod
    def generate(cls) -> oauth2.PKCEParameters:
        made = super().generate()
        if (kept := _verifier.get()) is not None:
            kept.append(made.code_verifier)
        return made


oauth2.PKCEParameters = _KeptPKCE


async def _start_online(c: Connector, redirect: str) -> str | None:
    """Finds the sign-in page and keeps what finishing needs with the app, in the person's own row."""
    page: asyncio.Future[str] = asyncio.get_running_loop().create_future()
    verifiers: list[str] = []

    async def show(url: str) -> None:
        page.set_result(url)

    async def never() -> AuthorizationCodeResult:
        await asyncio.Event().wait()
        raise AssertionError

    plain = c.model_copy(update={"sign_in": None, "key": None, "pending": None})
    provider = OAuthClientProvider(c.url, OAuthClientMetadata(client_name="Intelligent UI", redirect_uris=[redirect]), _Keeper(c.id),
                                   redirect_handler=show, callback_handler=never)
    mark = _verifier.set(verifiers)
    try:
        task = asyncio.create_task(look(plain, provider, CONNECT_SECONDS))
    finally:
        _verifier.reset(mark)
    await asyncio.wait({task, page}, return_when=asyncio.FIRST_COMPLETED)
    if not page.done():
        try:
            found = task.result()
        except CannotConnect as e:
            raise CannotConnect(f"The sign-in didn't work. {e}" if not e.must_sign_in else f"{c.name} doesn't offer a sign-in this app can use. Give it a key instead.") from e
        await change(c.id, kept(found), key=None)
        return None
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)
    url = page.result()
    now = provider.context
    if len(verifiers) != 1 or now.client_info is None:
        raise CannotConnect(f"The sign-in with {c.name} could not be started.")
    pending = Pending(state=_state_of(c, url), verifier=verifiers[0], redirect=redirect, client=now.client_info, server=now.oauth_metadata,
                      resource=now.protected_resource_metadata, issuer=now.auth_server_url, protocol=now.protocol_version,
                      until=time.time() + SIGN_IN_SECONDS)
    await change(c.id, pending=pending, problem=None)
    return url


async def finish_online(state: str, code: str | None, issuer: str | None, error: str | None) -> str:
    """The other site sent the person back, maybe to another machine. Words for the page they land on."""
    c = next((c for c in load() if c.pending and secrets.compare_digest(c.pending.state, state)), None)
    if c is None or c.pending is None or c.pending.until < time.time():
        return "This sign-in has ended. Start it again in Settings."
    p = c.pending
    if not code:
        await change(c.id, pending=None, must_sign_in=True, problem=f"The sign-in was not finished. It said: {(error or 'no code')[:200]}.")
        return "The sign-in was not finished. You can close this tab."
    try:
        validate_authorization_response_iss(issuer, p.server)
        keeper = _Keeper(c.id)
        provider = keeper.provider = OAuthClientProvider(c.url, OAuthClientMetadata(client_name="Intelligent UI", redirect_uris=[p.redirect]), keeper)
        now = provider.context
        now.client_info, now.oauth_metadata, now.protected_resource_metadata = p.client, p.server, p.resource
        now.auth_server_url, now.protocol_version = p.issuer, p.protocol
        asked = await provider._exchange_token_authorization_code(code, p.verifier)
        await reachable(c, str(asked.url))
        async with httpx2.AsyncClient(timeout=httpx2.Timeout(CONNECT_SECONDS), transport=_shared_transport()) as web:
            await provider._handle_token_response(await web.send(asked))
        signed = SignIn(tokens=now.current_tokens, until=now.token_expiry_time, client=p.client, server=p.server, resource=p.resource, issuer=p.issuer)
        await change(c.id, pending=None, sign_in=signed, key=None)
        found = await look(c.model_copy(update={"sign_in": signed, "key": None, "pending": None}))
    except Exception as e:
        why = f"The sign-in didn't work. {e}" if isinstance(e, CannotConnect) else f"The sign-in didn't work ({type(e).__name__}: {str(e)[:300]})."
        await change(c.id, pending=None, must_sign_in=True, problem=why)
        return why
    await change(c.id, kept(found))
    return "Done. You can close this tab."
