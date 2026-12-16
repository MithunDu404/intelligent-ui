"""Text path: any text task gets a visual, without voice.

POST /api/visualize {"text": "...", "kind_hint": "auto"} answers with Server-Sent Events.
Each event's data is one envelope, the same ui.render / ui.patch / ui.ref shapes the voice
bot sends over RTVI, so the browser uses one VisualStore for both paths.
"""
from __future__ import annotations

import json
import os
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import aclosing

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from loguru import logger
from pydantic import BaseModel, Field, field_validator

from app import hosted, model_settings
from app.api import store_envelope
from app.lookups import fallback_found, look_up
from app.router import route
from app.spec_writer import WIDGET, DocStore, llm_available, make_writer
from app.spending import not_too_often, over_budget
from app.voice_api import same_site, warm_up
from schemas.check import faults
from schemas.components import COMPONENTS
from schemas.streamer import PatchStreamer, envelope_or_ref

router = APIRouter()
BEAT = 0.06   # seconds between two patches: a chart takes longer than this to move to its next form
MAX_SPEC = 100_000   # characters; a model that goes on past this is repeating itself
KINDS = {"auto", "chart", WIDGET, *COMPONENTS}


class VisualizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20_000)
    kind_hint: str = "auto"
    data: str = Field(default="", max_length=20_000)   # facts for the writer; never used to pick the visual
    simple: bool = False   # a 3D scene of a few separate solids

    @field_validator("kind_hint")
    @classmethod
    def known(cls, kind: str) -> str:
        if kind not in KINDS:
            raise ValueError(f"kind_hint must be one of {', '.join(sorted(KINDS))}")
        return kind


async def pick_component(text: str, kind_hint: str, classify: Callable) -> str | None:
    """A named visual is used as it is. Otherwise rules first (fast, free, predictable); the LLM
    classifier only when no rule fits."""
    if kind_hint == WIDGET:
        return WIDGET
    if kind_hint in COMPONENTS:
        return kind_hint
    component = route(text, kind_hint)
    if component is None and kind_hint == "auto":
        component = await classify(text)
    return component


def sse(data: dict, event: str | None = None) -> str:
    head = f"event: {event}\n" if event else ""
    return f"{head}data: {json.dumps(data, separators=(',', ':'))}\n\n"


async def visualize_events(req: VisualizeRequest, writer=None, classify=None, mode: str | None = None
                           ) -> AsyncIterator[str]:
    docs = DocStore()
    began = time.monotonic()
    component = None
    if writer is None:
        writer, classify, mode = make_writer(docs, req.simple)
    else:
        docs = getattr(writer, "docs", docs)
    session = uuid.uuid4().hex                       # the token for any by-reference envelopes
    yield sse({"type": "session", "token": session, "mode": mode}, "meta")
    try:
        component = await pick_component(req.text, req.kind_hint, classify)
        if component is None:
            yield sse({"type": "none", "reason": "no visual fits this text"}, "meta")
            return
        vid = uuid.uuid4().hex[:12]
        yield sse({"type": "picked", "visual_id": vid, "component": component}, "meta")
        refs = [docs.put("data", req.data)] if req.data else []
        streamer, buf, fed = PatchStreamer(vid), "", 0.0
        store = lambda v, seq, raw: store_envelope(session, v, seq, raw)  # noqa: E731
        async with aclosing(writer(component, req.text, refs)) as chunks:
            async for chunk in chunks:
                buf += chunk
                if len(buf) > MAX_SPEC:
                    raise RuntimeError("it grew far too long")
                if (now := time.monotonic()) - fed < BEAT:
                    continue
                fed = now
                for env in streamer.feed(buf):
                    yield sse(envelope_or_ref(env, store))
        for env in streamer.feed(buf):
            yield sse(envelope_or_ref(env, store))
        if wrong := faults(component, buf):
            logger.warning("{} came out wrong, asking once more: {}", component, "; ".join(wrong))
            again = docs.put("your last answer", f"{buf}\n\nIt can't be used: {'; '.join(wrong)}. Write the whole visual again, with that put right.")
            async with aclosing(writer(component, req.text, [*refs, again])) as chunks:
                buf = ""
                async for chunk in chunks:
                    buf += chunk
                    if len(buf) > MAX_SPEC:
                        raise RuntimeError("it grew far too long")
            if wrong := faults(component, buf):
                raise RuntimeError(f"the AI model wrote it wrongly twice ({wrong[0]})")
            for env in streamer.feed(buf):
                yield sse(envelope_or_ref(env, store))
        demo = os.getenv("INTELLIGENT_UI_DEMO") == "1"
        if found := fallback_found(component, streamer.last, "demo mode looks nothing up") if demo else await look_up(component, streamer.last):
            yield sse(envelope_or_ref(streamer.add(found), store))
        logger.info("{} written in {:.1f} s", component, time.monotonic() - began)
        yield sse({"type": "done", "visual_id": vid, "seq": streamer.seq}, "meta")
    except Exception as e:  # report, don't hang the stream
        logger.warning("{} failed after {:.1f} s: {!r}", component or "choosing a visual", time.monotonic() - began, e)
        yield sse({"type": "error", "message": said(e)}, "meta")


def said(e: Exception) -> str:
    """Why a visual failed, in words for the user: never the raw body of a provider's error."""
    import openai
    if isinstance(e, openai.APIStatusError):
        body = e.body if isinstance(e.body, dict) else {}
        inner = body.get("error") if isinstance(body.get("error"), dict) else body
        detail = str(inner.get("message") or "").strip().rstrip(".")[:200]
        if e.status_code in (401, 403):
            return "OpenRouter didn't accept the key"
        if e.status_code == 402:
            return "the key has used up its credit or its spending limit"
        if e.status_code == 429:
            return "the AI model has been asked too much just now. Wait a few seconds"
        if e.status_code == 404 and "endpoint" in detail.lower():
            return f"no company runs this model the way Settings ask ({detail}). Pick another model"
        return f"the AI model's service said: {detail}" if detail else f"the AI model's service failed ({e.status_code})"
    if isinstance(e, openai.APITimeoutError):
        return "the AI model took too long to answer"
    if isinstance(e, openai.APIConnectionError):
        return "OpenRouter couldn't be reached"
    if isinstance(e, json.JSONDecodeError):
        return "the AI model wrote something that can't be read"
    if (isinstance(e, (RuntimeError, ValueError)) or type(e).__module__.startswith("app.")) and str(e):   # ours, already in words
        return str(e)[:300]
    return f"something went wrong on the server ({type(e).__name__})"


@router.post("/api/visualize", dependencies=[Depends(same_site), Depends(not_too_often)])
async def visualize(req: VisualizeRequest):
    if os.getenv("INTELLIGENT_UI_DEMO") != "1" and over_budget():
        raise HTTPException(402, "This server reached its AI budget (VOICE_AGENT_BUDGET_USD).")
    return StreamingResponse(visualize_events(req), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/api/health")
async def health():
    warm_up()
    online = hosted.hosted()
    if not llm_available():
        return {"ok": True, "mode": "demo", "model": None, "charts": "visuals", "hosted": online}
    return {"ok": True, "mode": "openrouter", "model": model_settings.resolve("visuals")["model"], "charts": model_settings.charts_by(), "hosted": online}
