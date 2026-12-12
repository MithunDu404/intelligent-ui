"""The settings page's API.

GET  /api/settings   which model each role uses, where that choice came from, and our picks
PUT  /api/settings   save your choice for visuals and/or voice (only from this computer)
GET  /api/models     every model OpenRouter lists, trimmed and marked, for the model picker

Keys are never sent to the browser: the page only learns whether each key is set.
"""
from __future__ import annotations

import os
import time
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, HTTPException, Request

from app import model_settings as ms
from app.spec_writer import llm_available

router = APIRouter()
MODELS_URL = "https://openrouter.ai/api/v1/models"
CACHE_SECONDS = 600
LOCAL = {"127.0.0.1", "::1", "localhost"}

_cache: dict = {"at": 0.0, "models": None}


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
        "structured": "structured_outputs" in params or "response_format" in params,
        "reasoning": "reasoning" in params,
        "badge": rec["badge"] if rec else None,
    }


def offline_list() -> list[dict]:
    """Our picks alone, when OpenRouter's list can't be fetched."""
    return [{"id": m["id"], "name": m["name"], "context": None, "price_in": m["price_in"],
             "price_out": m["price_out"], "tools": True, "structured": True, "reasoning": True,
             "badge": m["badge"]} for m in ms.RECOMMENDED]


@router.get("/api/models")
async def models(refresh: bool = False):
    now = time.monotonic()
    if not refresh and _cache["models"] is not None and now - _cache["at"] < CACHE_SECONDS:
        return {"models": _cache["models"], "source": "openrouter", "cached": True}
    try:
        raw = await fetcher()
        listed = [trim(m) for m in raw if isinstance(m, dict) and m.get("id")]
    except Exception as e:  # network down, blocked, bad JSON
        return {"models": offline_list(), "source": "offline",
                "error": f"Couldn't reach OpenRouter's model list ({type(e).__name__}). "
                         "Showing our picks only; you can still type any model id."}
    # Recommended first, in our order; then the rest by name.
    order = {m["id"]: i for i, m in enumerate(ms.RECOMMENDED)}
    listed.sort(key=lambda m: (order.get(m["id"], len(order)), (m["name"] or "").lower()))
    _cache.update(at=now, models=listed)
    return {"models": listed, "source": "openrouter", "cached": False}


def state() -> dict:
    tts = (os.getenv("TTS_PROVIDER") or "cartesia").strip().lower()
    tts_key = "SARVAM_API_KEY" if tts == "sarvam" else "CARTESIA_API_KEY"
    return {
        "mode": "openrouter" if llm_available() else "demo",
        "openrouter_key": bool(os.getenv("OPENROUTER_API_KEY")),
        "roles": {role: ms.resolve(role) for role in ms.ROLES},
        "recommended": ms.RECOMMENDED,
        "default_model": ms.DEFAULT_MODEL,
        "speech": {"stt": "deepgram", "stt_key": bool(os.getenv("DEEPGRAM_API_KEY")),
                   "tts": tts, "tts_key": bool(os.getenv(tts_key))},
        "editable": True,
    }


@router.get("/api/settings")
def get_settings(request: Request):
    return {**state(), "editable": can_edit(request)}


def can_edit(request: Request) -> bool:
    """Changing models spends your OpenRouter credit, so only this computer may do it,
    unless INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS=1."""
    if os.getenv("INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS") == "1":
        return True
    return bool(request.client) and request.client.host in LOCAL


@router.put("/api/settings")
def put_settings(body: ms.SavedSettings, request: Request):
    if not can_edit(request):
        raise HTTPException(403, "Settings can only be changed from the computer running the server.")
    current = ms.load_saved()
    merged = ms.SavedSettings(visuals=body.visuals or current.visuals, voice=body.voice or current.voice)
    ms.save(merged)
    return {**state(), "editable": True}


@router.delete("/api/settings")
def reset_settings(request: Request):
    """Forget the page's choices, so .env or our defaults apply again."""
    if not can_edit(request):
        raise HTTPException(403, "Settings can only be changed from the computer running the server.")
    ms.settings_path().unlink(missing_ok=True)
    return {**state(), "editable": True}
