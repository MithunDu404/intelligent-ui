"""Quick choices and checks through Google's Gemini Decision API (`gemini-decision-1`)."""
from __future__ import annotations

import base64
import binascii
import json
import os
import time

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from loguru import logger

from app import keys, model_settings
from app.spending import not_too_often, over_budget

MODEL = "gemini-decision-1"
MAX_INTENT = 1200
MAX_PNG_BYTES = 2 * 1024 * 1024
DRAWING_CRITERIA = [
    "1 - Not at all: parts are missing, unrecognizable, or in the wrong places.",
    "2 - Poorly: hard to tell what it shows, with shapes or places mostly wrong.",
    "3 - Mostly: recognizable overall, though some parts look off or misplaced.",
    "4 - Good: clear picture with believable shapes in the right places, minor flaws.",
    "5 - Well: every part has a believable shape in a believable place.",
]

_shared: httpx.AsyncClient | None = None


class DecisionFailed(Exception):
    """Said to the user as it is."""


def available() -> bool:
    """True when a Gemini key is set and demo mode isn't forced."""
    return bool(keys.get("gemini")) and os.getenv("INTELLIGENT_UI_DEMO") != "1"


def _client() -> httpx.AsyncClient:
    global _shared
    if _shared is None:
        _shared = httpx.AsyncClient(timeout=httpx.Timeout(15, connect=5))
    return _shared


async def close() -> None:
    global _shared
    if _shared is not None:
        c, _shared = _shared, None
        await c.aclose()


def build_body(input, questions: dict) -> dict:
    """Request JSON for POST /v1beta/decisions."""
    return {"model": MODEL, "input": input, "questions": questions}


def _valid_answer(question: dict, answer: dict) -> bool:
    qtype = question.get("type")
    if qtype == "noul":
        v = answer.get("noul")
        return not isinstance(v, bool) and isinstance(v, (int, float))
    if qtype == "choice":
        c = answer.get("confidence")
        return isinstance(answer.get("choice"), str) and not isinstance(c, bool) and isinstance(c, (int, float))
    if qtype == "score":
        s = answer.get("score")
        return not isinstance(s, bool) and isinstance(s, (int, float))
    return True


async def ask(input, questions: dict, http: httpx.AsyncClient | None = None) -> dict:
    """Ask Gemini Decision `questions` about `input` and return its `answers` map."""
    if over_budget():
        raise DecisionFailed("This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")
    key = keys.get("gemini")
    if not key:
        raise DecisionFailed("Gemini Decision needs a Google AI Studio key in Settings.")
    url = f"{keys.gemini_url().rstrip('/')}/decisions"
    began = time.monotonic()
    try:
        res = await (http or _client()).post(url, headers={"x-goog-api-key": key}, json=build_body(input, questions))
    except httpx.HTTPError as e:
        raise DecisionFailed("Gemini Decision didn't answer.") from e
    finally:
        logger.debug("Gemini Decision ({} questions) took {:.3f} s", len(questions), time.monotonic() - began)
    if res.status_code == 429:
        raise DecisionFailed("Google's free limit for Gemini Decision is used up for now.")
    if res.status_code >= 400:
        try:
            said = res.json()["error"]["message"]
        except (ValueError, KeyError, TypeError):
            said = ""
        raise DecisionFailed(f"Gemini Decision answered {res.status_code}{f': {said}' if said else ''}.")
    try:
        answers = res.json()["answers"]
    except (ValueError, KeyError, TypeError) as e:
        raise DecisionFailed("Gemini Decision gave an answer that can't be read.") from e
    if not isinstance(answers, dict):
        raise DecisionFailed("Gemini Decision gave an answer that can't be read.")
    for qid, q in questions.items():
        ans = answers.get(qid)
        if not isinstance(ans, dict):
            raise DecisionFailed("Gemini Decision left out an answer.")
        if not _valid_answer(q, ans):
            raise DecisionFailed("Gemini Decision gave an answer that can't be read.")
    return answers


def _same_site(request: Request) -> None:
    from app.voice_api import same_site
    same_site(request)


router = APIRouter()


@router.get("/api/decide", dependencies=[Depends(_same_site)])
async def choices():
    return {"drawings": model_settings.decide().drawings and available()}


@router.post("/api/decide/drawing", dependencies=[Depends(_same_site), Depends(not_too_often)])
async def check_drawing(request: Request):
    """Score a rendered drawing PNG against the user's intent on a 1-5 scale."""
    raw_body = await request.body()
    if len(raw_body) > 4 * 1024 * 1024:
        raise HTTPException(400, "The request is too large.")
    try:
        body = json.loads(raw_body)
    except ValueError:
        raise HTTPException(400, "Send JSON with intent and png.")
    if not isinstance(body, dict):
        raise HTTPException(400, "Send JSON with intent and png.")
    intent = body.get("intent")
    png = body.get("png")
    if not isinstance(intent, str) or not intent.strip() or len(intent) > MAX_INTENT:
        raise HTTPException(400, f"intent must be text of at most {MAX_INTENT} characters.")
    if not isinstance(png, str) or not png.strip():
        raise HTTPException(400, "png must be a non-empty base64 string.")
    try:
        decoded = base64.b64decode(png.strip(), validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "png must be valid base64.")
    if not decoded:
        raise HTTPException(400, "png must not be empty.")
    if len(decoded) > MAX_PNG_BYTES:
        raise HTTPException(400, "The PNG is larger than 2 MB.")
    if not available():
        raise HTTPException(503, "Gemini Decision is not available.")
    if over_budget():
        raise HTTPException(402, "This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")

    parts = [{"type": "image", "mime_type": "image/png", "data": base64.b64encode(decoded).decode("ascii")}]
    questions = {
        "drawing": {
            "type": "score",
            "instructions": f"How well does this picture show {intent.strip()}, with each part a believable shape in a believable place?",
            "criteria": DRAWING_CRITERIA,
        }
    }
    try:
        ans = (await ask(parts, questions))["drawing"]
    except DecisionFailed as e:
        raise HTTPException(502, str(e))
    raw_score = ans["score"]
    if not 0 <= raw_score <= len(DRAWING_CRITERIA) - 1:
        raise HTTPException(502, "Gemini Decision gave an out-of-range score.")
    score = round(raw_score + 1, 2)
    idx = min(len(DRAWING_CRITERIA) - 1, max(0, round(raw_score)))
    legend = ans.get("legend") if isinstance(ans.get("legend"), dict) else {}
    reason = str(legend.get(str(idx)) or DRAWING_CRITERIA[idx])
    logger.info("Gemini Decision scored a drawing of {!r} {:.1f} of 5: {}", intent.strip()[:80], score, reason)
    return {"score": score, "looks_right": score >= 3, "reason": reason}
