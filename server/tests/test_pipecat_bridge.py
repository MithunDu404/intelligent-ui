import json, asyncio
import pytest
from pipecat.frames.frames import TextFrame
from pipecat.processors.frameworks.rtvi.frames import RTVIClientMessageFrame, RTVIServerMessageFrame
from pipecat.processors.frameworks.rtvi.models import ServerMessage, UICommandMessage
from pipecat.tests.utils import SleepFrame, run_test
import jsonpatch

from app.ui_bridge import VisualDeltaFrame, VisualStreamProcessor, make_show_visual

SPEC = json.dumps({"component": "bar_chart", "title": "Sales", "unit": None,
                   "bars": [{"label": "Q1", "value": 3}, {"label": "Q2", "value": 5}]})


@pytest.mark.asyncio
async def test_processor_turns_deltas_into_server_messages():
    frames = [VisualDeltaFrame(visual_id="v1", buffer=SPEC[:n]) for n in (20, 60, 90, len(SPEC))]
    frames.insert(1, TextFrame("spoken text passes through"))
    down, _ = await run_test(VisualStreamProcessor(), frames_to_send=frames)
    msgs = [f for f in down if isinstance(f, RTVIServerMessageFrame)]
    assert any(isinstance(f, TextFrame) for f in down)
    assert msgs[0].data["type"] == "ui.render"
    doc = msgs[0].data["spec"]
    for m in msgs[1:]:
        doc = jsonpatch.apply_patch(doc, m.data["ops"])
    assert doc == json.loads(SPEC)


def test_wire_shape_of_server_message():
    # What the RTVI observer sends for RTVIServerMessageFrame(data=...)
    wire = ServerMessage(data={"type": "ui.render", "seq": 1}).model_dump()
    assert wire == {"label": "rtvi-ai", "type": "server-message",
                    "data": {"type": "ui.render", "seq": 1}}
    print(json.dumps(wire))


class FakeLLM:
    def __init__(self): self.frames, self.tasks = [], []
    async def push_frame(self, frame, direction=None): self.frames.append(frame)
    def create_task(self, coro, name=None):
        t = asyncio.create_task(coro, name=name); self.tasks.append(t); return t


class FakeParams:
    def __init__(self, args):
        self.arguments, self.llm, self.results = args, FakeLLM(), []
    async def result_callback(self, result, properties=None): self.results.append(result)


@pytest.mark.asyncio
async def test_show_visual_answers_first_then_streams():
    async def write_spec(component, intent, refs):
        for i in range(0, len(SPEC), 25):
            yield SPEC[i:i + 25]
    handler = make_show_visual(lambda intent, kind: "bar_chart" if kind == "chart" else None, write_spec)
    p = FakeParams({"intent": "sales by quarter", "kind_hint": "chart", "data_refs": ["q"]})
    await handler(p)
    assert p.results[0]["shown"] is True        # answered before any spec text was written
    assert p.llm.frames == []
    await asyncio.gather(*p.llm.tasks)
    assert p.llm.frames[-1].buffer == SPEC
    p2 = FakeParams({"intent": "x", "kind_hint": "code", "data_refs": []})
    await handler(p2)
    assert p2.results == [{"shown": False, "reason": "no visual fits"}] and not p2.llm.frames


@pytest.mark.asyncio
async def test_snapshot_request_gets_a_full_render():
    frames = [VisualDeltaFrame(visual_id="v1", buffer=SPEC[:60]),
              VisualDeltaFrame(visual_id="v1", buffer=SPEC),
              # RTVIClientMessageFrame is a SystemFrame: it jumps ahead of queued data frames,
              # so in this test we wait for the deltas to be processed first.
              SleepFrame(sleep=0.1),
              RTVIClientMessageFrame(msg_id="m1", type="ui.snapshot_request", data={"visual_id": "v1"})]
    down, _ = await run_test(VisualStreamProcessor(), frames_to_send=frames)
    msgs = [f.data for f in down if isinstance(f, RTVIServerMessageFrame)]
    assert msgs[-1]["type"] == "ui.render" and msgs[-1]["spec"] == json.loads(SPEC)
    assert msgs[-1]["seq"] == msgs[-2]["seq"] + 1


@pytest.mark.asyncio
async def test_a_call_without_its_optional_parts_still_shows_something_or_says_it_does_not():
    async def write_spec(component, intent, refs):
        assert refs == []
        yield SPEC

    async def classify(intent):
        return "bar_chart"
    handler = make_show_visual(lambda intent, kind: None, write_spec, classify)
    p = FakeParams({"intent": "sales by quarter"})
    await handler(p)
    await asyncio.gather(*p.llm.tasks)
    assert p.results[0]["component"] == "bar_chart" and p.llm.frames[-1].buffer == SPEC
    p = FakeParams({})
    await handler(p)
    assert p.results[0]["shown"] is False


@pytest.mark.asyncio
async def test_a_visual_that_fails_halfway_is_taken_off_the_page():
    async def write_spec(component, intent, refs):
        yield SPEC[:40]
        raise RuntimeError("cut off")
    p = FakeParams({"intent": "x", "kind_hint": "chart", "data_refs": []})
    await make_show_visual(lambda intent, kind: "bar_chart", write_spec)(p)
    await asyncio.gather(*p.llm.tasks)
    assert p.llm.frames[-1].data["type"] == "ui.remove" and p.llm.frames[-1].data["visual_id"] == p.results[0]["visual_id"]


def test_visual_deltas_survive_interruptions():
    assert VisualDeltaFrame(visual_id="v", buffer="{}").interruptible is False
