"""Server side of the voice-agent kit (the `voice-agent` package in web/): the four routes its
browser code calls, so the keys never reach the page.

GET  /api/voice-agent/status     which services have a key, and the model that answers
POST /api/voice-agent/chat       OpenRouter chat, streamed through
POST /api/voice-agent/stt-token  a 60-second Deepgram token; the page streams the microphone to Deepgram itself
POST /api/voice-agent/tts        one piece of text in, raw 24 kHz PCM from Sarvam out

The kit ships the same routes for Node (its src/server/handler.ts). The difference here is that the model
always comes from our own settings page, whatever the page asks for.
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import re
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from loguru import logger

from app import model_settings
from app.spec_writer import OPENROUTER_BASE_URL, llm_available

MAX_BODY = 96 * 1024
MAX_ANSWER_TOKENS = 2400
TTS_MAX_CHARS = 600
TTS_VOICES = {"bulbul:v4-flash": "ishita_enhi_companion", "bulbul:v3": "ishita"}   # model -> default voice
VOICE_ID = re.compile(r"^[a-z0-9_]{2,60}$")
COST = re.compile(r'"cost":\s*([0-9.eE+-]+)')

DEEPGRAM_GRANT_URL = "https://api.deepgram.com/v1/auth/grant"
SARVAM_URL = "https://api.sarvam.ai"

spent = {"usd": 0.0, "chars": 0}   # since the server started
_client: httpx.AsyncClient | None = None
_warming: set[asyncio.Task] = set()


def client() -> httpx.AsyncClient:
    """One shared client, so each sentence reuses an open connection instead of a new TLS handshake."""
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(60, connect=10))
    return _client


def same_site(request: Request) -> None:
    """Refuse requests from other websites: they could spend the keys through the user's browser."""
    site = request.headers.get("sec-fetch-site")
    if site is not None:
        allowed = site in ("same-origin", "none")
    else:
        origin = request.headers.get("origin")
        allowed = origin is None or urlsplit(origin).netloc == request.headers.get("host")
    if not allowed:
        raise HTTPException(403, "Requests from other sites are not allowed.")


router = APIRouter(prefix="/api/voice-agent")


def fail(status: int, message: str) -> JSONResponse:
    return JSONResponse({"error": {"message": message}}, status)


def reason(detail: str) -> str:
    """The sentence inside a provider's JSON error, or its text as it is."""
    try:
        detail = json.loads(detail)["error"]["message"]
    except (ValueError, KeyError, TypeError):
        pass
    return str(detail)[:200]


def limit(name: str) -> float:
    return float(os.getenv(name) or 0)


async def read_body(request: Request) -> dict | None:
    raw = await request.body()
    if len(raw) > MAX_BODY:
        return None
    try:
        body = json.loads(raw)
    except ValueError:
        return None
    return body if isinstance(body, dict) else None


@router.get("/status")
def status():
    chat = llm_available()
    return {"chat": chat, "stt": bool(os.getenv("DEEPGRAM_API_KEY")), "tts": bool(os.getenv("SARVAM_API_KEY")),
            "models": [model_settings.resolve("voice")["model"]] if chat else []}


@router.post("/chat", dependencies=[Depends(same_site)])
async def chat(request: Request):
    if not llm_available():
        return fail(503, "No OPENROUTER_API_KEY on the server, or demo mode is on.")
    budget = limit("VOICE_AGENT_BUDGET_USD")
    if budget and spent["usd"] >= budget:
        return fail(402, "This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")
    body = await read_body(request)
    if body is None or not isinstance(body.get("messages"), list):
        return fail(400, "Bad request body.")
    asked = body.get("max_tokens")
    tokens = asked if isinstance(asked, int) and asked > 0 else 700
    payload = {
        **{k: body[k] for k in ("messages", "tools", "tool_choice", "temperature", "provider") if k in body},
        "model": model_settings.resolve("voice")["model"],
        "max_tokens": min(tokens, MAX_ANSWER_TOKENS),
        "stream": True,
        "usage": {"include": True},
        **model_settings.extra_body("voice"),
    }
    http = client()
    try:
        upstream = await http.send(http.build_request(
            "POST", f"{os.getenv('OPENROUTER_BASE_URL', OPENROUTER_BASE_URL)}/chat/completions", json=payload,
            headers={"Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY']}", "X-Title": "Intelligent UI"},
        ), stream=True)
    except httpx.HTTPError as e:
        logger.warning(f"OpenRouter unreachable: {e!r}")
        return fail(502, "Could not reach OpenRouter.")

    async def through():
        tail = ""
        try:
            async for chunk in upstream.aiter_bytes():
                tail = (tail + chunk.decode(errors="ignore"))[-4000:]
                yield chunk
        finally:
            await upstream.aclose()
            costs = COST.findall(tail)
            if costs:
                spent["usd"] += float(costs[-1])

    return StreamingResponse(through(), upstream.status_code,
                             media_type=upstream.headers.get("content-type", "application/json"),
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


async def warm(url: str) -> None:
    try:
        await client().head(url)
    except httpx.HTTPError as e:
        logger.debug(f"could not open a connection to {url} early: {e!r}")


@router.post("/stt-token", dependencies=[Depends(same_site)])
async def stt_token():
    key = os.getenv("DEEPGRAM_API_KEY")
    if not key:
        return fail(503, "No DEEPGRAM_API_KEY on the server.")
    # A conversation is starting: connect to the other services now, so the first reply doesn't wait for it.
    for url in (SARVAM_URL, f"{OPENROUTER_BASE_URL}/models"):
        task = asyncio.create_task(warm(url))
        _warming.add(task)
        task.add_done_callback(_warming.discard)
    try:
        r = await client().post(DEEPGRAM_GRANT_URL, json={"ttl_seconds": 60}, headers={"Authorization": f"Token {key}"})
    except httpx.HTTPError as e:
        logger.warning(f"Deepgram unreachable: {e!r}")
        return fail(502, "Could not reach Deepgram.")
    if not r.is_success:
        return fail(502, f"Deepgram refused a token ({r.status_code}).")
    grant = r.json()
    return JSONResponse({"token": grant["access_token"], "expiresIn": grant["expires_in"]},
                        headers={"Cache-Control": "no-store"})


def number(value, low: float, high: float, normal: float) -> float:
    ok = isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    return min(high, max(low, value)) if ok else normal


def sarvam_body(body: dict, text: str) -> dict:
    """Sarvam's streaming request, within the ranges the kit uses (its src/core/speech/voices.ts)."""
    model = body.get("model") if body.get("model") in TTS_VOICES else "bulbul:v4-flash"
    voice = body.get("voice")
    return {
        "text": text,
        "language_code": "hi-IN" if body.get("lang") == "hi" else "en-IN",
        "model": model,
        "speaker": voice if isinstance(voice, str) and VOICE_ID.match(voice) else TTS_VOICES[model],
        "pace": number(body.get("speed"), 0.5, 2, 1),
        "pitch": number(body.get("pitch"), -0.5, 0.5, 0),
        "loudness": number(body.get("loudness"), 0.5, 2, 1),
        "temperature": number(body.get("expressive"), 0.01, 1, 0.6),
        "enable_preprocessing": body.get("preprocess") is True,
        "speech_sample_rate": 24000,
        "output_audio_codec": "linear16",
    }


@router.post("/tts", dependencies=[Depends(same_site)])
async def tts(request: Request) -> Response:
    key = os.getenv("SARVAM_API_KEY")
    if not key:
        return fail(503, "No SARVAM_API_KEY on the server.")
    body = await read_body(request)
    text = body.get("text") if body else None
    text = text.strip()[:TTS_MAX_CHARS] if isinstance(text, str) else ""
    if not text:
        return fail(400, "No text.")
    cap = limit("VOICE_AGENT_TTS_CHAR_LIMIT")
    if cap and spent["chars"] + len(text) > cap:
        return fail(402, "This server reached its speech limit (VOICE_AGENT_TTS_CHAR_LIMIT).")
    http = client()
    try:
        upstream = await http.send(http.build_request(
            "POST", f"{SARVAM_URL}/text-to-speech/stream", json=sarvam_body(body, text),
            headers={"api-subscription-key": key}), stream=True)
    except httpx.HTTPError as e:
        logger.warning(f"Sarvam unreachable: {e!r}")
        return fail(502, "Could not reach Sarvam.")
    if not upstream.is_success:
        detail = (await upstream.aread()).decode(errors="replace")[:2000]
        await upstream.aclose()
        logger.warning(f"Sarvam said {upstream.status_code}: {detail}")
        if upstream.status_code in (401, 403):
            return fail(upstream.status_code, "Answers can't be spoken: Sarvam refused the key. Check SARVAM_API_KEY in server/.env, then restart the server.")
        return fail(upstream.status_code, f"Answers can't be spoken. Sarvam said {upstream.status_code}: {reason(detail)}")
    spent["chars"] += len(text)

    async def through():
        try:
            async for chunk in upstream.aiter_bytes():
                yield chunk
        finally:
            await upstream.aclose()

    return StreamingResponse(through(), media_type="application/octet-stream", headers={"Cache-Control": "no-store"})
