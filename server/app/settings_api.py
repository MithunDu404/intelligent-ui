"""The settings page's API.

GET  /api/settings   which model each role uses, where that choice came from, and our picks
PUT  /api/settings   save your choice for any of the roles and/or who makes charts (only from this computer)
PUT  /api/keys/{name}     keep an API key, after asking its service whether it is good (only from this computer)
DELETE /api/keys/{name}  forget it, so .env applies again
GET  /api/models     every model OpenRouter lists, trimmed and marked, for the model picker

Keys are never sent to the browser: the page learns where each one came from and its last four characters.
"""
from __future__ import annotations

import os
import threading
import time
from collections.abc import Awaitable, Callable

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request

from app import hosted, keys, store
from app import model_settings as ms
from app.spec_writer import llm_available
from app.voice_api import LOCAL, client, host_of, read_body, same_site

router = APIRouter()
MODELS_URL = "https://openrouter.ai/api/v1/models"
CACHE_SECONDS = 600
RETRY_SECONDS = 10    # how soon OpenRouter is asked again, even when Refresh is pressed

_cache: dict = {"at": 0.0, "models": None, "tried": float("-inf"), "error": None}
_saving = threading.Lock()


async def fetch_openrouter_models() -> list[dict]:
    """OpenRouter's public model list. It needs no key."""
    import httpx

    async with httpx.AsyncClient(timeout=10, headers={"X-Title": "Intelligent UI"}) as client:
        r = await client.get(MODELS_URL)
        r.raise_for_status()
        return r.json()["data"]


Fetcher = Callable[[], Awaitable[list[dict]]]
fetcher: Fetcher = fetch_openrouter_models   # swapped out in tests


def per_million(price) -> float | None:
    try:
        return round(float(price) * 1_000_000, 4)
    except (TypeError, ValueError):
        return None


def levels(raw: dict) -> list[str]:
    """The thinking levels of ours that this model takes, besides its own default."""
    if "reasoning" not in (raw.get("supported_parameters") or []):
        return []
    about = raw.get("reasoning") or {}
    efforts = about.get("supported_efforts")
    off = not about.get("mandatory") and (efforts is None or "none" in efforts)
    return [*(["off"] if off else []), *(t for t in ("low", "medium", "high") if efforts is None or t in efforts)]


def trim(raw: dict) -> dict:
    params = set(raw.get("supported_parameters") or [])
    pricing = raw.get("pricing") or {}
    rec = next((m for m in ms.RECOMMENDED if m["id"] == raw.get("id")), None)
    return {
        "id": raw.get("id"),
        "name": raw.get("name") or raw.get("id"),
        "context": raw.get("context_length"),
        "price_in": per_million(pricing.get("prompt")),
        "price_out": per_million(pricing.get("completion")),
        "tools": "tools" in params,
        "structured": "structured_outputs" in params,
        "levels": levels(raw),
        "default_level": (raw.get("reasoning") or {}).get("default_effort"),
        "badge": rec["badge"] if rec else None,
    }


def offline_list() -> list[dict]:
    """Our picks alone, when OpenRouter's list can't be fetched."""
    return [{"id": m["id"], "name": m["name"], "context": None, "price_in": m["price_in"],
             "price_out": m["price_out"], "tools": True, "structured": True, "levels": m["levels"], "default_level": None,
             "badge": m["badge"]} for m in ms.RECOMMENDED]


def kept() -> dict:
    """The last list, without asking OpenRouter again."""
    why = f"Couldn't reach OpenRouter's model list ({_cache['error']}). " if _cache["error"] else ""
    if _cache["models"] is None:
        return {"models": offline_list(), "source": "offline", "error": f"{why}Showing our picks only; you can still type any model id."}
    return {"models": _cache["models"], "source": "openrouter", "cached": True, **({"error": f"{why}Showing the list from before."} if why else {})}


@router.get("/api/models")
async def models(refresh: bool = False):
    now = time.monotonic()
    fresh = _cache["models"] is not None and now - _cache["at"] < CACHE_SECONDS
    if (fresh and not refresh) or now - _cache["tried"] < RETRY_SECONDS:
        return kept()
    _cache["tried"] = now
    try:
        raw = await fetcher()
        listed = [trim(m) for m in raw if isinstance(m, dict) and m.get("id")]
    except Exception as e:  # network down, blocked, bad JSON
        _cache["error"] = type(e).__name__
        return kept()
    # Recommended first, in our order; then the rest by name.
    order = {m["id"]: i for i, m in enumerate(ms.RECOMMENDED)}
    listed.sort(key=lambda m: (order.get(m["id"], len(order)), (m["name"] or "").lower()))
    ms.LEVELS.update({m["id"]: m["levels"] for m in listed})
    _cache.update(at=now, models=listed, error=None)
    return {"models": listed, "source": "openrouter", "cached": False}


def state(request: Request) -> dict:
    editable = can_edit(request)
    return {
        "mode": "openrouter" if llm_available() else "demo",
        "keys": keys.state(show_ends=editable),
        "roles": {role: ms.resolve(role) for role in ms.ROLES},
        "charts": ms.charts_by(),
        "hearing": ms.hearing(),
        "talking": ms.talking(),
        "live": ms.live().model_dump(),
        "decide": ms.decide().model_dump(),
        "recommended": ms.RECOMMENDED,
        "default_model": ms.DEFAULT_MODEL,
        "editable": editable,
        "hosted": hosted.hosted(),
        "problems": ms.problems(),
    }


@router.get("/api/settings")
async def get_settings(request: Request):
    return state(request)


def can_edit(request: Request) -> bool:
    """Changing models spends your OpenRouter credit, so only this computer may do it, at localhost,
    unless INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS=1. A proxy on this computer makes everyone look local, so what it
    says about the visitor counts too."""
    if hosted.hosted():   # online, everyone changes only their own
        return bool((v := hosted.current()) and v.user)
    if os.getenv("INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS") == "1":
        return True
    came_from = [a.strip() for a in request.headers.get("x-forwarded-for", "").split(",") if a.strip()]
    return bool(request.client) and {request.client.host, host_of(request), *came_from} <= LOCAL and "forwarded" not in request.headers


@router.put("/api/settings", dependencies=[Depends(same_site)])
async def put_settings(body: ms.SavedSettings, request: Request):
    if not can_edit(request):
        raise HTTPException(403, "Settings can only be changed from the computer running the server.")
    with _saving:   # what is left out stays as it is; null forgets it
        ms.save(ms.load_saved().model_copy(update={name: getattr(body, name) for name in body.model_fields_set}))
    return state(request)


@router.delete("/api/settings", dependencies=[Depends(same_site)])
async def reset_settings(request: Request):
    """Forget the page's choices, so .env or our defaults apply again."""
    if not can_edit(request):
        raise HTTPException(403, "Settings can only be changed from the computer running the server.")
    with _saving:
        store.remove(ms.settings_path())
    return state(request)


def own_page(request: Request) -> None:
    """Keys change only from this computer and from this app's own page."""
    same_site(request)
    if not can_edit(request):
        raise HTTPException(403, "Keys can only be changed from the computer running the server, at localhost.")


@router.put("/api/keys/{name}", dependencies=[Depends(own_page)])
async def put_key(name: str, request: Request):
    if name not in keys.ENV:
        raise HTTPException(404, "There is no such key.")
    title = keys.TITLE[name]
    key = (await read_body(request) or {}).get("key")
    key = key.strip() if isinstance(key, str) else ""
    if name == "wikimedia" and not keys.looks_right(name, key):
        raise HTTPException(400, "Wikimedia needs an email address, a website that starts with https://, or User:YourName.")
    if not keys.looks_right(name, key):
        raise HTTPException(400, f"That doesn't look like a {title} key. Copy the whole key, with nothing around it.")
    checked = True
    try:
        if await keys.refused(name, key, client()):
            raise HTTPException(400, f"{title} refused this {'contact' if name == 'wikimedia' else 'key'}, so it wasn't saved."
                                + ({"deepgram": " It needs the Member role or higher.", "youtube": " The YouTube Data API v3 has to be switched on for it."}.get(name, "")))
    except httpx.HTTPError:
        checked = False
    if hosted.hosted():   # the page keeps it, and sends it with each request
        out = state(request)
        out["keys"][name] = {"source": "browser", "ends": key[-4:]}
        return {**out, "checked": checked}
    keys.save(name, key)
    return {**state(request), "checked": checked}


@router.delete("/api/keys/{name}", dependencies=[Depends(own_page)])
async def delete_key(name: str, request: Request):
    if name not in keys.ENV:
        raise HTTPException(404, "There is no such key.")
    if hosted.hosted():
        out = state(request)
        out["keys"][name] = {"source": None, "ends": None}
        return out
    keys.save(name, None)
    return state(request)
