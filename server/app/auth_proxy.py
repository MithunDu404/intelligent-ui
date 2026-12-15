"""/api/auth/...: sign-in requests passed on to Neon Auth. A plain proxy can't: Vercel names this site in
x-forwarded-host, and Neon then answers INVALID_HOSTNAME. So only these headers go, as in PaceExpense's server/auth.ts."""
from __future__ import annotations

import re

import httpx
from fastapi import APIRouter, HTTPException, Request, Response

from app import hosted

SENT = ("content-type", "cookie", "origin", "user-agent")
RETURNED = ("content-type", "set-auth-jwt")
PATH = re.compile(r"^[\w-]+(/[\w-]+)*$")
MOST_BODY = 64 * 1024

router = APIRouter()


@router.api_route("/api/auth/{path:path}", methods=["GET", "POST"])
async def auth(path: str, request: Request) -> Response:
    if not hosted.hosted() or not PATH.match(path):
        raise HTTPException(404)
    body = await request.body()
    if len(body) > MOST_BODY:
        raise HTTPException(413, "That is too long.")
    try:
        answer = await hosted.http().request(
            request.method, f"{hosted.auth_url()}/{path}", params=request.url.query or None, content=body or None,
            headers={h: request.headers[h] for h in SENT if h in request.headers})
    except httpx.HTTPError as e:
        raise HTTPException(502, "The sign-in service can't be reached.") from e
    out = Response(answer.content, answer.status_code, headers={h: answer.headers[h] for h in RETURNED if h in answer.headers})
    for cookie in answer.headers.get_list("set-cookie"):
        out.raw_headers.append((b"set-cookie", cookie.encode("latin-1")))
    out.headers["cache-control"] = "no-store"
    return out
