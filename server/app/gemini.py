"""Google's Live API, for hearing (Gemini Transcribe Live) and talking (Gemini Live). The page opens the WebSocket itself
with a one-use token minted here and locked to the setup written here, so the key never reaches it.

The voice-agent kit does the same in Node (its src/core/providers/gemini-transcribe.ts): keep them in step.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import httpx
from loguru import logger

from app import keys

LIVE_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"
TRANSCRIBE_MODEL = "gemini-transcribe-live-1"
LIVE_MODEL = "gemini-4-live"
TOOL_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_.-]{0,63}$")


class Refused(Exception):
    """Words for the user about why there is no token."""


def transcribe_setup(keyterms: list[str]) -> dict:
    """No language: Google tells them apart itself, Hindi and English mixed too."""
    return {"model": f"models/{TRANSCRIBE_MODEL}", "generationConfig": {"responseModalities": ["TEXT"]},
            "inputAudioTranscription": {"mode": "VERBATIM", "languageCodes": [], "customVocabulary": keyterms[:1000]}}


def _clean_schema(node, defs: dict, seen: frozenset[str] = frozenset()):
    if isinstance(node, list):
        return [_clean_schema(item, defs, seen) for item in node]
    if not isinstance(node, dict):
        return node
    ref = node.get("$ref")
    if isinstance(ref, str):
        for prefix in ("#/$defs/", "#/definitions/"):
            if ref.startswith(prefix):
                name = ref.removeprefix(prefix)
                if name in defs and name not in seen:
                    merged = {**defs[name], **{k: v for k, v in node.items() if k != "$ref"}}
                    return _clean_schema(merged, defs, seen | {name})
    return {
        k: _clean_schema(v, defs, seen)
        for k, v in node.items()
        if k not in ("$schema", "$defs", "definitions", "$ref", "additionalProperties")
    }


def live_setup(body: dict, choice) -> dict | None:
    """The Gemini Live setup for what the page sent (instructions, tools, a handle to carry on) and the choices in
    Settings (`model_settings.LiveChoice`). None when the page sent no such thing."""
    system, tools, handle = body.get("system"), body.get("tools"), body.get("handle")
    if not isinstance(system, str) or not isinstance(tools, list):
        return None
    declared = []
    for t in tools:
        if not isinstance(t, dict) or not isinstance(t.get("name"), str) or not TOOL_NAME.match(t["name"]):
            continue
        desc = t.get("description")
        text = desc if isinstance(desc, str) and desc.strip() else t["name"]
        params = t.get("parameters")
        if isinstance(params, dict):
            defs = {**(params.get("definitions") if isinstance(params.get("definitions"), dict) else {}),
                    **(params.get("$defs") if isinstance(params.get("$defs"), dict) else {})}
            schema = _clean_schema(params, defs)
        else:
            schema = {"type": "object", "properties": {}}
        declared.append({"name": t["name"], "description": text[:4000], "parametersJsonSchema": schema})
    if len(declared) > 128:
        raise ValueError(f"Gemini Live takes at most 128 tools (got {len(declared)}).")
    speech = {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": choice.voice}}}
    if choice.language != "auto":
        speech["languageCode"] = choice.language
    return {
        "model": f"models/{LIVE_MODEL}",
        "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": speech,
                             "thinkingConfig": {"thinkingLevel": choice.thinking.upper()}},
        "systemInstruction": {"parts": [{"text": system[:200_000]}]},
        **({"tools": [{"functionDeclarations": declared}]} if declared else {}),
        "inputAudioTranscription": {},
        "outputAudioTranscription": {},
        "realtimeInputConfig": {"automaticActivityDetection": {"disabled": False}, "activityHandling": "START_OF_ACTIVITY_INTERRUPTS"},
        "contextWindowCompression": {"slidingWindow": {}},
        "sessionResumption": {"handle": handle} if isinstance(handle, str) and 0 < len(handle) < 4000 else {},
    }


async def mint(setup: dict, http: httpx.AsyncClient) -> str:
    """A token for one session with this setup. It must be used within a minute and lives half an hour."""
    key = keys.get("gemini")
    if not key:
        raise Refused("There is no Google AI Studio key. Add it in Settings.")
    now = datetime.now(timezone.utc)
    stamp = lambda t: t.isoformat(timespec="seconds").replace("+00:00", "Z")   # noqa: E731
    try:
        r = await http.post(f"{keys.gemini_url()}/auth_tokens", headers={"x-goog-api-key": key},
                            json={"uses": 1, "expireTime": stamp(now + timedelta(minutes=30)),
                                  "newSessionExpireTime": stamp(now + timedelta(minutes=1)), "bidiGenerateContentSetup": setup})
    except httpx.HTTPError as e:
        logger.warning(f"Google unreachable: {e!r}")
        raise Refused("Could not reach Google.") from e
    try:
        got = r.json()
    except ValueError:
        got = {}
    if not r.is_success or not isinstance(got, dict) or not isinstance(got.get("name"), str):
        said = got.get("error", {}).get("message") if isinstance(got, dict) and isinstance(got.get("error"), dict) else None
        raise Refused(f"Google refused a token ({r.status_code}{f': {said}' if said else ''}).")
    return got["name"]
