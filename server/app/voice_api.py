"""Server side of the voice-agent kit (the `voice-agent` package in web/): the four routes its
browser code calls, so the keys never reach the page.

GET  /api/voice-agent/status     which services have a key, and the model that answers
POST /api/voice-agent/chat       OpenRouter chat, streamed through
POST /api/voice-agent/stt-token  a 60-second Deepgram token; the page streams the microphone to Deepgram itself.
                                 When Settings picks Gemini to hear, a one-use Gemini token with its address and setup
POST /api/voice-agent/live-token the same for Gemini Live, which hears, answers and speaks, when Settings picks it to talk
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
import time
from collections.abc import Coroutine
from ipaddress import ip_address
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from loguru import logger

from app import gemini, keys, model_settings
from app.keys import DEEPGRAM_GRANT_URL, OPENROUTER_BASE_URL, SARVAM_URL
from app.spec_writer import KEEP_OPEN, llm_available, warm_writer
from app.spending import limit, not_too_often, over_budget, spent

MAX_BODY = 96 * 1024
MAX_CHAT_BODY = 1024 * 1024   # the tools of every connector go along with each question
MAX_ANSWER_TOKENS = 4000
TTS_MAX_CHARS = 600
TTS_VOICES = {"bulbul:v4-flash": "ishita_enhi_companion", "bulbul:v3": "ishita"}   # model -> default voice
VOICE_ID = re.compile(r"^[a-z0-9_]{2,60}$")

_client: httpx.AsyncClient | None = None
_warming: set[asyncio.Task] = set()
_warmed = -math.inf


def client() -> httpx.AsyncClient:
    """One shared client, so each sentence reuses an open connection instead of a new TLS handshake."""
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(60, connect=10), limits=httpx.Limits(keepalive_expiry=KEEP_OPEN))
    return _client


async def close() -> None:
    global _client
    tasks = list(_warming)
    for task in tasks:
        task.cancel()
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
    _warming.clear()
    if _client is not None:
        c, _client = _client, None
        await c.aclose()


LOCAL = {"127.0.0.1", "::1", "localhost"}


def host_of(request: Request) -> str:
    try:
        return urlsplit(f"//{request.headers.get('host', '')}").hostname or ""
    except ValueError:
        return ""


def known_host(host: str) -> bool:
    """A website can point its own name at this computer and so look like this app. It can't do that with a number."""
    if host in LOCAL or host in (os.getenv("INTELLIGENT_UI_HOSTS") or "").replace(",", " ").split():
        return True
    try:
        ip_address(host)
    except ValueError:
        return False
    return True


def same_site(request: Request) -> None:
    """Refuse requests from other websites: they could spend the keys through the user's browser."""
    if request.client and request.client.host in LOCAL and not known_host(host_of(request)):
        raise HTTPException(403, "Open the app at localhost, or add this address to INTELLIGENT_UI_HOSTS.")
    site = request.headers.get("sec-fetch-site")
    if site is not None:
        allowed = site in ("same-origin", "none")
    else:
        origin = request.headers.get("origin")
        if origin is None:
            allowed = request.method not in ("POST", "PATCH", "PUT", "DELETE")
        else:
            try:
                parts = urlsplit(origin)
            except ValueError:
                allowed = False
            else:
                host = (request.headers.get("host") or request.url.netloc).lower()
                allowed = (
                    bool(parts.scheme and parts.netloc)
                    and not parts.path and not parts.query and not parts.fragment
                    and parts.scheme.lower() == request.url.scheme.lower()
                    and parts.netloc.lower() == host
                )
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


async def read_body(request: Request, most: int = MAX_BODY) -> dict | None:
    raw = await request.body()
    if len(raw) > most:
        return None
    try:
        body = json.loads(raw)
    except ValueError:
        return None
    return body if isinstance(body, dict) else None


def later(job: Coroutine) -> None:
    task = asyncio.create_task(job)
    _warming.add(task)
    task.add_done_callback(_warming.discard)


def warm_up() -> None:
    """Opens the model's connections now, so the next answer doesn't wait for them."""
    global _warmed
    if not llm_available() or time.monotonic() - _warmed < KEEP_OPEN / 2:
        return
    _warmed = time.monotonic()
    url = f"{os.getenv('OPENROUTER_BASE_URL', OPENROUTER_BASE_URL)}/models"
    later(warm(url))
    later(warm_writer(url))


@router.get("/status")
async def status():
    warm_up()
    chat = llm_available()
    return {"chat": chat, "stt": bool(keys.get("gemini" if model_settings.hearing() == "gemini" else "deepgram")),
            "live": model_settings.talking() == "live", "tts": bool(keys.get("sarvam")),
            "models": [model_settings.resolve("voice")["model"]] if chat else []}


def remembered(messages: list, model: str) -> list:
    """Has Claude keep the tools and the instructions for five minutes: they are most of every question, and cost a tenth from then on.
    Other models do so unasked, or not at all."""
    first = messages[0] if messages else None
    if not model.startswith("anthropic/") or not isinstance(first, dict) or first.get("role") != "system" or not isinstance(first.get("content"), str):
        return messages
    return [{**first, "content": [{"type": "text", "text": first["content"], "cache_control": {"type": "ephemeral"}}]}, *messages[1:]]


@router.post("/chat", dependencies=[Depends(same_site), Depends(not_too_often)])
async def chat(request: Request):
    if not llm_available():
        return fail(503, "There is no OpenRouter key, or demo mode is on. Add the key in Settings.")
    if over_budget():
        return fail(402, "This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")
    body = await read_body(request, MAX_CHAT_BODY)
    if body is None or not isinstance(body.get("messages"), list):
        return fail(400, "Bad request body.")
    model = model_settings.resolve("voice")["model"]
    asked = body.get("max_tokens")
    tokens = asked if isinstance(asked, int) and asked > 0 else 700
    payload = {
        **{k: body[k] for k in ("tools", "tool_choice", "temperature", "provider") if k in body},
        "messages": remembered(body["messages"], model),
        "model": model,
        "max_tokens": min(tokens, MAX_ANSWER_TOKENS),
        "stream": True,
        "usage": {"include": True},
        **model_settings.extra_body("voice"),
    }
    http = client()
    try:
        upstream = await http.send(http.build_request(
            "POST", f"{os.getenv('OPENROUTER_BASE_URL', OPENROUTER_BASE_URL)}/chat/completions", json=payload,
            headers={"Authorization": f"Bearer {keys.get('openrouter')}", "X-Title": "Intelligent UI"},
        ), stream=True)
    except httpx.HTTPError as e:
        logger.warning(f"OpenRouter unreachable: {e!r}")
        return fail(502, "Could not reach OpenRouter.")

    async def through():
        buf = b""
        cost: float | None = None

        def scan(line: bytes) -> None:
            nonlocal cost
            s = line.decode("utf-8", errors="ignore").strip()
            if not s.startswith("data:"):
                return
            raw = s[5:].strip()
            if not raw or raw == "[DONE]":
                return
            try:
                obj = json.loads(raw)
            except ValueError:
                return
            usage = obj.get("usage") if isinstance(obj, dict) else None
            c = usage.get("cost") if isinstance(usage, dict) else None
            if isinstance(c, (int, float)) and not isinstance(c, bool) and math.isfinite(c) and c >= 0:
                cost = float(c)

        try:
            async for chunk in upstream.aiter_bytes():
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    scan(line)
                yield chunk
        except httpx.HTTPError as e:
            logger.warning(f"OpenRouter stream interrupted: {e!r}")
            yield f"data: {json.dumps({'error': {'message': 'The reply was cut off before it finished.'}})}\n\n".encode()
        finally:
            await upstream.aclose()
            if buf:
                scan(buf)
            if cost is not None:
                spent["usd"] += cost

    return StreamingResponse(through(), upstream.status_code,
                             media_type=upstream.headers.get("content-type", "application/json"),
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


async def warm(url: str) -> None:
    try:
        await client().head(url)
    except httpx.HTTPError as e:
        logger.debug(f"could not open a connection to {url} early: {e!r}")


@router.post("/stt-token", dependencies=[Depends(same_site)])
async def stt_token(request: Request):
    if over_budget():
        return fail(402, "This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")
    if model_settings.hearing() == "gemini":
        body = await read_body(request) or {}
        words = body.get("keyterms")
        setup = gemini.transcribe_setup([w for w in words if isinstance(w, str)][:100] if isinstance(words, list) else [])
        try:
            token = await gemini.mint(setup, client())
        except gemini.Refused as e:
            return fail(502 if keys.get("gemini") else 503, str(e))
        return JSONResponse({"provider": "gemini", "token": token, "url": gemini.LIVE_WS, "setup": setup}, headers={"Cache-Control": "no-store"})
    key = keys.get("deepgram")
    if not key:
        return fail(503, "There is no Deepgram key. Add it in Settings.")
    # A conversation is starting: connect to the other services now, so the first reply doesn't wait for it.
    for url in (SARVAM_URL, f"{os.getenv('OPENROUTER_BASE_URL', OPENROUTER_BASE_URL)}/models"):
        later(warm(url))
    try:
        r = await client().post(DEEPGRAM_GRANT_URL, json={"ttl_seconds": 60}, headers={"Authorization": f"Token {key}"})
    except httpx.HTTPError as e:
        logger.warning(f"Deepgram unreachable: {e!r}")
        return fail(502, "Could not reach Deepgram.")
    if not r.is_success:
        return fail(502, f"Deepgram refused a token ({r.status_code}).")
    try:
        grant = r.json()
        answer = {"token": grant["access_token"], "expiresIn": grant["expires_in"]}
    except (ValueError, KeyError, TypeError) as e:
        logger.warning(f"Deepgram's token can't be read: {e!r}")
        return fail(502, "Deepgram gave an answer that can't be read.")
    return JSONResponse(answer, headers={"Cache-Control": "no-store"})


@router.post("/live-token", dependencies=[Depends(same_site), Depends(not_too_often)])
async def live_token(request: Request):
    if model_settings.talking() != "live":
        return fail(409, "Talking isn't set to Gemini Live. Choose it under Settings, Voice.")
    if over_budget():
        return fail(402, "This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")
    body = await read_body(request, MAX_CHAT_BODY)
    try:
        setup = gemini.live_setup(body, model_settings.live()) if body is not None else None
    except ValueError as e:
        return fail(400, str(e))
    if setup is None:
        return fail(400, "Bad request body.")
    try:
        token = await gemini.mint(setup, client())
    except gemini.Refused as e:
        return fail(502 if keys.get("gemini") else 503, str(e))
    return JSONResponse({"provider": "gemini-live", "token": token, "url": gemini.LIVE_WS, "setup": setup}, headers={"Cache-Control": "no-store"})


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
    key = keys.get("sarvam")
    if not key:
        return fail(503, "There is no Sarvam key. Add it in Settings.")
    body = await read_body(request)
    text = body.get("text") if body else None
    text = text.strip()[:TTS_MAX_CHARS] if isinstance(text, str) else ""
    if not text:
        return fail(400, "No text.")
    cap = limit("VOICE_AGENT_TTS_CHAR_LIMIT")
    if cap and spent["chars"] + len(text) > cap:
        return fail(402, "This server reached its speech limit (VOICE_AGENT_TTS_CHAR_LIMIT).")
    spent["chars"] += len(text)   # counted before the wait, so requests side by side can't all pass the limit
    http = client()
    try:
        upstream = await http.send(http.build_request(
            "POST", f"{SARVAM_URL}/text-to-speech/stream", json=sarvam_body(body, text),
            headers={"api-subscription-key": key}), stream=True)
    except httpx.HTTPError as e:
        spent["chars"] -= len(text)
        logger.warning(f"Sarvam unreachable: {e!r}")
        return fail(502, "Could not reach Sarvam.")
    if not upstream.is_success:
        spent["chars"] -= len(text)
        try:
            detail = (await upstream.aread()).decode(errors="replace")[:2000]
        except httpx.HTTPError as e:
            detail = f"nothing more ({type(e).__name__})"
        finally:
            await upstream.aclose()
        logger.warning(f"Sarvam said {upstream.status_code}: {detail}")
        if upstream.status_code in (401, 403):
            return fail(upstream.status_code, "Answers can't be spoken: Sarvam refused the key. Change it in Settings.")
        return fail(upstream.status_code, f"Answers can't be spoken. Sarvam said {upstream.status_code}: {reason(detail)}")

    async def through():
        try:
            async for chunk in upstream.aiter_bytes():
                yield chunk
        except httpx.HTTPError as e:
            logger.warning(f"Sarvam stream interrupted: {e!r}")
        finally:
            await upstream.aclose()

    return StreamingResponse(through(), media_type="application/octet-stream", headers={"Cache-Control": "no-store"})
