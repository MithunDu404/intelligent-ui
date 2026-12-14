"""What the agent remembers between chats: short notes, each for one channel or for all of them.

They are kept in `memory.json` beside `keys.json` (git-ignored) and, like connectors, are for this computer only.

GET    /api/memory        every note; none for a visitor from elsewhere
POST   /api/memory        keep one, in place of another when `replaces` names it
DELETE /api/memory/{id}   forget one
"""
from __future__ import annotations

import json
import pathlib
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, TypeAdapter

from app import model_settings as ms
from app.settings_api import can_edit, own_page
from app.voice_api import same_site

router = APIRouter(prefix="/api/memory")
MOST = 60   # in one place, since every note goes along with every question there


class Note(BaseModel):
    id: int
    channel: str = ""   # a connector's id, or nothing for every channel
    text: str
    at: int


class New(BaseModel):
    text: str = Field(max_length=300)
    channel: str = Field("", max_length=64)
    replaces: int | None = None


_list = TypeAdapter(list[Note])


def path() -> pathlib.Path:
    return ms.settings_path().with_name("memory.json")


def load() -> list[Note]:
    try:
        return _list.validate_json(path().read_bytes())
    except FileNotFoundError:
        return []


def save(notes: list[Note]) -> None:
    ms.write_file(path(), json.dumps(_list.dump_python(notes), indent=2, ensure_ascii=False))


def everything(request: Request) -> dict:
    allowed = can_edit(request)
    return {"allowed": allowed, "notes": [n.model_dump() for n in load()] if allowed else []}


@router.get("", dependencies=[Depends(same_site)])
async def every(request: Request):
    return everything(request)


@router.post("", dependencies=[Depends(own_page)])
async def keep(body: New, request: Request):
    text = " ".join(body.text.split())
    if not text:
        raise HTTPException(400, "There is nothing to remember.")
    notes = load()
    if body.replaces is not None and all(n.id != body.replaces for n in notes):
        raise HTTPException(404, "There is no such note to replace.")
    left = [n for n in notes if n.id != body.replaces and (n.channel, n.text.lower()) != (body.channel, text.lower())]
    if sum(n.channel == body.channel for n in left) >= MOST:
        raise HTTPException(400, f"Memory is full ({MOST} notes). Forget some first.")
    save([*left, Note(id=max([0, *(n.id for n in notes)]) + 1, channel=body.channel, text=text, at=int(time.time() * 1000))])
    return everything(request)


@router.delete("/{id}", dependencies=[Depends(own_page)])
async def forget(id: int, request: Request):
    notes = load()
    if all(n.id != id for n in notes):
        raise HTTPException(404, "There is no such note.")
    save([n for n in notes if n.id != id])
    return everything(request)
