"""Text path: any text task gets a visual, without voice.

POST /api/visualize {"text": "...", "kind_hint": "auto"} answers with Server-Sent Events.
Each event's data is one envelope, the same ui.render / ui.patch / ui.ref shapes the voice
bot sends over RTVI, so the browser uses one VisualStore for both paths.
"""
from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator, Callable
from typing import Literal

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.api import store_envelope
from app.router import route
from app.spec_writer import WIDGET, DocStore, make_writer
from schemas.streamer import PatchStreamer, envelope_or_ref

router = APIRouter()
Kind = Literal["auto", "chart", "table", "diagram", "map", "math", "code", "widget"]


class VisualizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20_000)
    kind_hint: Kind = "auto"


async def pick_component(text: str, kind_hint: str, classify: Callable) -> str | None:
    """Rules first (fast, free, predictable); the LLM classifier only when no rule fits."""
    if kind_hint in ("code", "widget"):
        return WIDGET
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
    if writer is None:
        writer, classify, mode = make_writer(docs)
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
        ref = docs.put("input", req.text)
        streamer, buf = PatchStreamer(vid), ""
        store = lambda v, seq, raw: store_envelope(session, v, seq, raw)  # noqa: E731
        async for chunk in writer(component, req.text, [ref]):
            buf += chunk
            for env in streamer.feed(buf):
                yield sse(envelope_or_ref(env, store))
        yield sse({"type": "done", "visual_id": vid, "seq": streamer.seq}, "meta")
    except Exception as e:  # report, don't hang the stream
        yield sse({"type": "error", "message": str(e)[:300]}, "meta")


@router.post("/api/visualize")
async def visualize(req: VisualizeRequest):
    return StreamingResponse(visualize_events(req), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/api/health")
def health():
    writer, _, mode = make_writer()
    return {"ok": True, "mode": mode, "model": getattr(writer, "model", None)}
