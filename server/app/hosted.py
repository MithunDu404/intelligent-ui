"""Online mode, on when NEON_DATA_URL is set. Everyone signs in with Neon Auth and brings their own keys, which come
with each request from their browser and are never kept here. Their settings, connected apps and memory notes are
rows of their own in Neon, read through Neon's Data API with their sign-in, so Neon's row rules keep people apart.

Without NEON_DATA_URL the server belongs to one person on this computer, as before.
"""
from __future__ import annotations

import base64
import binascii
import contextvars
import hashlib
import json
import os
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

import httpx
from loguru import logger
from starlette.datastructures import Headers

NAMES = ("settings", "connectors", "memory")
OPEN = ("/api/health",)
SESSION_SECONDS = 300
MOST_KEYS_BYTES = 8 * 1024


def data_url() -> str:
    return (os.getenv("NEON_DATA_URL") or "").strip().rstrip("/")


def hosted() -> bool:
    return bool(data_url())


def auth_url() -> str:
    """Neon Auth's address, which Neon derives from the Data API's."""
    data = data_url()
    return data.replace(".apirest.", ".neonauth.").removesuffix("/rest/v1") + "/auth"


@dataclass
class Visit:
    user: str | None = None
    token: str | None = None
    keys: dict[str, str] = field(default_factory=dict)
    rows: dict[str, bytes] = field(default_factory=dict)
    changed: dict[str, bytes | None] = field(default_factory=dict)


_visit: contextvars.ContextVar[Visit | None] = contextvars.ContextVar("visit", default=None)


def visit() -> Visit:
    v = _visit.get()
    if v is None:
        raise RuntimeError("Online, who is asking is only known inside one of their requests.")
    return v


def current() -> Visit | None:
    return _visit.get()


class Refused(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


_client: httpx.AsyncClient | None = None


def http() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(15, connect=5))
    return _client


async def close() -> None:
    global _client
    if _client is not None:
        c, _client = _client, None
        await c.aclose()


def _subject(token: str) -> str:
    """Who the token is for. Read only after Neon accepted the token, which is what checks it."""
    try:
        part = token.split(".")[1]
        sub = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))["sub"]
    except (IndexError, KeyError, TypeError, ValueError, binascii.Error) as e:
        raise Refused(401, "Your sign-in can't be read. Sign in again.") from e
    if not isinstance(sub, str) or not sub:
        raise Refused(401, "Your sign-in names nobody. Sign in again.")
    return sub


def _browser_keys(raw: str | None) -> dict[str, str]:
    """The keys this browser sent, as base64 of a JSON object. keys.get takes only the names it knows."""
    if not raw:
        return {}
    if len(raw) > MOST_KEYS_BYTES:
        raise Refused(400, "Too many keys came with this request.")
    try:
        sent = json.loads(base64.b64decode(raw, validate=True))
    except (ValueError, binascii.Error) as e:
        raise Refused(400, "The keys sent with this request can't be read.") from e
    if not isinstance(sent, dict):
        raise Refused(400, "The keys sent with this request can't be read.")
    return {n: k for n, k in sent.items() if isinstance(n, str) and isinstance(k, str) and k}


async def _load(token: str) -> dict[str, bytes]:
    try:
        r = await http().get(f"{data_url()}/user_state", params={"select": "name,body"}, headers={"Authorization": f"Bearer {token}"})
    except httpx.HTTPError as e:
        raise Refused(502, "The database can't be reached, so your settings can't be read.") from e
    if r.status_code == 401:
        raise Refused(401, "You are signed out. Sign in again.")
    if r.status_code != 200:
        logger.error(f"Neon's Data API answered {r.status_code}: {r.text[:300]}")
        raise Refused(502, f"The database answered {r.status_code}, so your settings can't be read.")
    return {row["name"]: json.dumps(row["body"]).encode() for row in r.json() if row.get("name") in NAMES}


async def save(v: Visit) -> None:
    """Sends what this request changed. Raises Refused when the database didn't take it."""
    if not v.changed:
        return
    changed, v.changed = v.changed, {}
    head = {"Authorization": f"Bearer {v.token}"}
    now = datetime.now(UTC).isoformat()
    kept = [{"user_id": v.user, "name": n, "body": json.loads(body), "updated_at": now} for n, body in changed.items() if body is not None]
    try:
        answers = []
        if kept:
            answers.append(await http().post(f"{data_url()}/user_state", params={"on_conflict": "user_id,name"}, json=kept,
                                             headers={**head, "Prefer": "resolution=merge-duplicates,return=minimal"}))
        for n in (n for n, body in changed.items() if body is None):
            answers.append(await http().delete(f"{data_url()}/user_state", params={"name": f"eq.{n}"}, headers=head))
    except httpx.HTTPError as e:
        raise Refused(502, "The database can't be reached, so your change was not saved.") from e
    for r in answers:
        if r.status_code >= 300:
            logger.error(f"Neon's Data API answered {r.status_code}: {r.text[:300]}")
            raise Refused(401 if r.status_code == 401 else 502, f"The database answered {r.status_code}, so your change was not saved.")


_sessions: dict[str, float] = {}


async def has_session(cookie: str | None) -> bool:
    """Whether the browser's Neon Auth cookie is a live sign-in. For files opened by <img> and <video>, which send no token."""
    if not cookie:
        return False
    now = time.monotonic()
    for k in [k for k, until in _sessions.items() if until < now]:
        del _sessions[k]
    seen = hashlib.sha256(cookie.encode()).hexdigest()
    if seen in _sessions:
        return True
    try:
        r = await http().get(f"{auth_url()}/get-session", headers={"cookie": cookie})
    except httpx.HTTPError as e:
        raise Refused(502, "The sign-in service can't be reached.") from e
    if r.status_code != 200:
        return False
    if r.json() is None:
        return False
    _sessions[seen] = now + SESSION_SECONDS
    return True


async def cookie_token(cookie: str | None) -> str:
    """A token from the browser's Neon Auth cookie, for the page another site sends the person back to, which carries no token."""
    if cookie:
        try:
            r = await http().get(f"{auth_url()}/get-session", headers={"cookie": cookie})
        except httpx.HTTPError as e:
            raise Refused(502, "The sign-in service can't be reached.") from e
        if r.status_code == 200 and (jwt := r.headers.get("set-auth-jwt")):
            return jwt
    raise Refused(401, "Sign in to Intelligent UI in this browser first, then start the app's sign-in again.")


def _bearer(headers: Headers) -> str | None:
    said = headers.get("authorization") or ""
    if not said.startswith("Bearer "):
        return None
    return said.removeprefix("Bearer ").strip() or None


async def _refuse(send, status: int, message: str) -> None:
    body = json.dumps({"detail": message}).encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json"), (b"cache-control", b"no-store")]})
    await send({"type": "http.response.body", "body": body})


class SignedIn:
    """Online, every /api request but sign-in itself comes from someone signed in. Their rows are read before the route
    runs, and what it changed is saved before the answer starts, so a failed save is the answer."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if scope["type"] != "http" or not hosted() or not path.startswith("/api/") or path.startswith("/api/auth/"):
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        try:
            v = Visit(keys=_browser_keys(headers.get("x-iui-keys")))
            token = _bearer(headers)
            if path == "/api/connectors/callback" and not token:
                token = await cookie_token(headers.get("cookie"))
            if path == "/api/media" and not token:
                if not await has_session(headers.get("cookie")):
                    raise Refused(401, "You are signed out. Sign in again.")
            elif token:
                v.rows = await _load(token)
                v.token, v.user = token, _subject(token)
            elif path not in OPEN:
                raise Refused(401, "Sign in first.")
        except Refused as e:
            return await _refuse(send, e.status, str(e))

        replaced = False

        async def sending(message):
            nonlocal replaced
            if replaced:
                return
            if message["type"] == "http.response.start":
                try:
                    await save(v)
                except Refused as e:
                    replaced = True
                    return await _refuse(send, e.status, str(e))
            await send(message)

        mark = _visit.set(v)
        try:
            await self.app(scope, receive, sending)
            if v.changed:
                await save(v)   # changed after the answer began: the log is the only place left to say so
        finally:
            _visit.reset(mark)
