"""The connectors' API. Like keys, they are for this computer only: they reach your own apps with your own sign-ins.

GET    /api/connectors               every connector with its tools; none for a visitor from elsewhere
POST   /api/connectors               connect to an MCP server and keep it
PATCH  /api/connectors/{id}          switch it on or off, change its name, its key or what its tools may do
DELETE /api/connectors/{id}          forget it, with its key and sign-in
POST   /api/connectors/{id}/check    ask it again what it can do
POST   /api/connectors/{id}/call     run one of its tools
POST   /api/connectors/{id}/sign-in  the page to open to sign in; it comes back to /api/connectors/callback
"""
from __future__ import annotations

from html import escape

import re
from typing import Any

import jsonschema
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from app import connectors as cn
from app import hosted
from app.settings_api import can_edit, own_page
from app.voice_api import same_site

router = APIRouter(prefix="/api/connectors")
HEADER = re.compile(r"^[A-Za-z][A-Za-z0-9-]{0,60}$")


class New(BaseModel):
    name: str = Field(max_length=40)
    url: str = Field(max_length=2000)
    key: str = Field("", max_length=4000)
    header: str = Field("", max_length=64)


class Changes(BaseModel):
    on: bool | None = None
    name: str | None = Field(None, max_length=40)
    key: str | None = Field(None, max_length=4000)
    sign_out: bool | None = None
    tools: dict[str, cn.Mode] | None = None


class Call(BaseModel):
    tool: str
    args: dict[str, Any] = {}


def one(id: str) -> cn.Connector:
    c = cn.find(id)
    if c is None:
        raise HTTPException(404, "There is no such connector. It may have been removed.")
    return c


def clean_key(key: str) -> str | None:
    key = key.strip()
    if not all(0x20 <= ord(c) <= 0x7e for c in key):
        raise HTTPException(400, "That key has characters a key can't have. Copy it again, with nothing around it.")
    return key or None


def clean_name(name: str, but: str = "") -> str:
    name = " ".join(name.split())
    if not name:
        raise HTTPException(400, "Give it a name, such as Expenses.")
    if any(c.name.lower() == name.lower() for c in cn.load() if c.id != but):
        raise HTTPException(400, f"There is already a connector called {name}. Give this one another name.")
    return name


def everything(request: Request) -> dict:
    allowed = can_edit(request)
    return {"allowed": allowed, "connectors": [cn.public(c) for c in cn.load()] if allowed else []}


@router.get("", dependencies=[Depends(same_site)])
async def every(request: Request):
    return everything(request)


@router.post("", dependencies=[Depends(own_page)])
async def add(body: New, request: Request):
    name, url, key, header = clean_name(body.name), body.url.strip(), clean_key(body.key), body.header.strip() or "Authorization"
    if wrong := cn.address_problem(url, key):
        raise HTTPException(400, wrong)
    if not HEADER.match(header):
        raise HTTPException(400, "A header name has only letters, digits and hyphens, such as X-API-Key.")
    c = cn.Connector(id="", name=name, url=url, key=key, header=header)
    try:
        c = c.model_copy(update=await cn.look(c))
    except cn.CannotConnect as e:
        if not e.must_sign_in:
            raise HTTPException(400, f"{e} It wasn't added.") from e
        c = c.model_copy(update={"must_sign_in": True, "problem": str(e)})
    async with cn.saving:
        clean_name(name)
        c = c.model_copy(update={"id": cn.new_id(name)})
        cn.save([*cn.load(), c])
    return {**everything(request), "id": c.id}


@router.patch("/{id}", dependencies=[Depends(own_page)])
async def edit(id: str, body: Changes, request: Request):
    c = one(id)
    to: dict[str, Any] = {}
    if body.key is not None:
        key = clean_key(body.key)
        if wrong := cn.address_problem(c.url, key):
            raise HTTPException(400, wrong)
        try:
            to = {**await cn.look(c.model_copy(update={"key": key, "sign_in": None})), "key": key, "sign_in": None}
        except cn.CannotConnect as e:
            raise HTTPException(400, f"{e} The key wasn't changed.") from e
    async with cn.saving:
        cur = one(id)
        if "key" in to:
            cn.cancel_sign_in(id)
            to["pending"] = None
        if body.sign_out:
            cn.cancel_sign_in(id)
            to.update({"sign_in": None, "pending": None, "must_sign_in": True})
        if body.name is not None:
            to["name"] = clean_name(body.name, but=id)
        if body.on is not None:
            to["on"] = body.on
        if body.tools:
            to["tools"] = [t.model_copy(update={"mode": body.tools.get(t.name, t.mode)}) for t in to.get("tools", cur.tools)]
        cn.change(id, **to)
    return everything(request)


@router.delete("/{id}", dependencies=[Depends(own_page)])
async def remove(id: str, request: Request):
    one(id)
    await cn.aforget(id)
    return everything(request)


@router.post("/{id}/check", dependencies=[Depends(own_page)])
async def check(id: str, request: Request):
    await cn.check(one(id))
    return everything(request)


@router.post("/{id}/call", dependencies=[Depends(own_page)])
async def call(id: str, body: Call):
    c = one(id)
    tool = next((t for t in c.tools if t.name == body.tool), None)
    if tool is None or tool.mode == "off" or not c.on:
        raise HTTPException(403, "This tool is switched off in Settings.")
    if tool.takes:
        try:
            jsonschema.validate(body.args, tool.takes)
        except jsonschema.ValidationError as e:
            raise HTTPException(400, f"Invalid arguments for {tool.name}: {e.message}") from e
        except jsonschema.SchemaError as e:
            raise HTTPException(400, f"Tool {tool.name} has an invalid input schema.") from e
    try:
        result = await cn.call(c, tool.name, body.args)
    except cn.CannotConnect as e:
        fix: dict[str, Any] = {"problem": str(e), "must_sign_in": e.must_sign_in}
        if e.must_sign_in and not c.key:
            fix["sign_in"] = None
        await cn.achange(id, **fix)
        raise HTTPException(502, str(e)) from e
    async with cn.saving:
        if (fresh := cn.find(id)) and (fresh.problem or fresh.must_sign_in):
            cn.change(id, problem=None, must_sign_in=False)
    return result


@router.post("/{id}/sign-in", dependencies=[Depends(own_page)])
async def sign_in(id: str, request: Request):
    try:
        back = f"https://{request.headers['host']}/api/connectors/callback" if hosted.hosted() else f"{request.base_url}api/connectors/callback"
        return {"page": await cn.start_sign_in(one(id), back)}
    except cn.CannotConnect as e:
        raise HTTPException(400, str(e)) from e


@router.get("/callback", response_class=HTMLResponse)
async def callback(state: str = "", code: str | None = None, iss: str | None = None, error: str | None = None, error_description: str | None = None):
    """Opened by the other site, so only the state it was given shows that this is the sign-in we started."""
    if hosted.hosted():
        said = await cn.finish_online(state, code, iss, error_description or error)
    elif not cn.finish_sign_in(state, code, iss, error_description or error):
        said = "This sign-in has ended. Start it again in Settings."
    else:
        said = "Done. You can close this tab." if code else "The sign-in was not finished. You can close this tab."
    return HTMLResponse(f'<!doctype html><meta charset="utf-8"><title>Intelligent UI</title><body style="font: 16px system-ui; margin: 20vh auto; max-width: 30em; text-align: center">{escape(said)}',
                        headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "Referrer-Policy": "no-referrer"})
