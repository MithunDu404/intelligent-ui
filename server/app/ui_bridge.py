"""Pipecat side of the visual channel: the show_visual tool and a frame processor
that streams spec deltas to the browser as RTVI server messages."""
import uuid
from dataclasses import dataclass, field

from loguru import logger
from pipecat.frames.frames import DataFrame, Frame
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.processors.frameworks.rtvi.frames import RTVIClientMessageFrame, RTVIServerMessageFrame
from pipecat.services.llm_service import FunctionCallParams

from schemas.streamer import PatchStreamer

SHOW_VISUAL_SCHEMA = {
    "name": "show_visual",
    "description": "Show a visual on the user's screen next to your spoken answer.",
    "parameters": {
        "type": "object",
        "properties": {
            "intent": {"type": "string", "description": "What the visual should show, in one sentence."},
            "kind_hint": {"type": "string",
                          "enum": ["chart", "table", "diagram", "map", "math", "code", "widget", "auto"]},
            "data_refs": {"type": "array", "items": {"type": "string"},
                          "description": "Ids of tool results or documents that hold the data."},
        },
        "required": ["intent", "kind_hint", "data_refs"],
        "additionalProperties": False,
    },
}


@dataclass
class VisualDeltaFrame(DataFrame):
    """The spec-writer's JSON text so far, for one visual.
    Not interruptible: if the user barges in, speech stops but a half-sent visual
    is not dropped from the queue (cancel it on purpose with ui.remove instead)."""
    visual_id: str = ""
    buffer: str = ""
    interruptible: bool = field(default=False, init=False)


class VisualStreamProcessor(FrameProcessor):
    """Turns VisualDeltaFrames into ui.render / ui.patch envelopes for the client."""

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self._streams: dict[str, PatchStreamer] = {}

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, VisualDeltaFrame):
            s = self._streams.setdefault(frame.visual_id, PatchStreamer(frame.visual_id))
            for env in s.feed(frame.buffer):
                await self.push_frame(RTVIServerMessageFrame(data=env))
        elif isinstance(frame, RTVIClientMessageFrame) and frame.type == "ui.snapshot_request":
            vid = (frame.data or {}).get("visual_id")
            snap = self._streams[vid].snapshot() if vid in self._streams else None
            if snap:
                await self.push_frame(RTVIServerMessageFrame(data=snap))
        else:
            await self.push_frame(frame, direction)


def make_show_visual(route, write_spec, classify=None):
    """route(intent, kind_hint) -> component name or None;
    write_spec(component, intent, data_refs) -> async iterator of JSON text chunks;
    classify(intent) -> the same as route, asked when the model left the choice open and no rule fits."""

    async def show_visual(params: FunctionCallParams):
        args = params.arguments
        intent, hint = args.get("intent"), args.get("kind_hint") or "auto"
        if not intent:
            await params.result_callback({"shown": False, "reason": "intent is missing"})
            return
        component = route(intent, hint)
        if component is None and hint == "auto" and classify:
            component = await classify(intent)
        if component is None:
            await params.result_callback({"shown": False, "reason": "no visual fits"})
            return
        vid = uuid.uuid4().hex[:12]
        # Answer the voice model at once so speech is not held up by the visual.
        await params.result_callback({"shown": True, "visual_id": vid, "component": component})

        async def stream():
            buf = ""
            try:
                async for chunk in write_spec(component, intent, args.get("data_refs") or []):
                    buf += chunk
                    await params.llm.push_frame(VisualDeltaFrame(visual_id=vid, buffer=buf))
            except Exception:
                logger.exception("the {} {} could not be written", component, vid)
                await params.llm.push_frame(RTVIServerMessageFrame(data={"type": "ui.remove", "visual_id": vid, "seq": 0}))

        # Run the spec writer as its own task, so a barge-in (which cancels running
        # tool handlers by default) or the tool timeout cannot cut a visual in half.
        params.llm.create_task(stream(), name=f"visual-{vid}")

    return show_visual
