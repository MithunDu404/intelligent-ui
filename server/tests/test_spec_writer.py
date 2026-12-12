import json

import httpx2 as httpx
import pytest
from anthropic import AsyncAnthropic

from app.spec_writer import (CHOICES, DEMO_SPECS, WIDGET, ClaudeSpecWriter, DocStore, component_schema,
                             demo_write_spec)
from schemas.components import COMPONENTS, Widget, visual_adapter
from schemas.strict_check import problems


@pytest.mark.parametrize("component", [*COMPONENTS, WIDGET])
def test_every_schema_is_strict_safe(component):
    assert problems(component_schema(component)) == []


@pytest.mark.parametrize("component", list(DEMO_SPECS))
@pytest.mark.asyncio
async def test_demo_specs_stream_to_valid_specs(component):
    text = "".join([c async for c in demo_write_spec(component, "x", [], delay=0)])
    spec = json.loads(text)
    if component == WIDGET:
        Widget.model_validate(spec)
    else:
        assert visual_adapter.validate_python(spec).component == component


def test_doc_store_resolves_known_refs_and_passes_text_through():
    d = DocStore()
    d.put("q3", "Q1 3, Q2 5")
    assert d.resolve(["q3", "sales are flat"]) == "[q3]\nQ1 3, Q2 5\n\nsales are flat"


def sse_body(text_chunks, stop_reason="end_turn"):
    def ev(name, data):
        return f"event: {name}\ndata: {json.dumps(data)}\n\n"
    msg = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-5", "content": [],
           "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 10, "output_tokens": 0}}
    out = ev("message_start", {"type": "message_start", "message": msg})
    out += ev("content_block_start", {"type": "content_block_start", "index": 0,
                                      "content_block": {"type": "text", "text": ""}})
    for t in text_chunks:
        out += ev("content_block_delta", {"type": "content_block_delta", "index": 0,
                                          "delta": {"type": "text_delta", "text": t}})
    out += ev("content_block_stop", {"type": "content_block_stop", "index": 0})
    out += ev("message_delta", {"type": "message_delta", "delta": {"stop_reason": stop_reason, "stop_sequence": None},
                                "usage": {"output_tokens": 5}})
    out += ev("message_stop", {"type": "message_stop"})
    return out


def fake_client(chunks, seen, stop_reason="end_turn"):
    def handler(request: httpx.Request):
        seen.append(json.loads(request.content))
        seen_headers.append(request.headers)
        return httpx.Response(200, text=sse_body(chunks, stop_reason),
                              headers={"content-type": "text/event-stream"})
    seen_headers: list = []
    return AsyncAnthropic(api_key="test-key", http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler))), seen_headers


@pytest.mark.asyncio
async def test_claude_writer_streams_structured_output():
    spec = json.dumps(DEMO_SPECS["table"])
    seen: list = []
    client, headers = fake_client([spec[i:i + 30] for i in range(0, len(spec), 30)], seen)
    w = ClaudeSpecWriter(client=client, model="claude-opus-5-5")
    ref = w.docs.put("input", "Basic 299, Plus 449, Max 699")
    out = "".join([c async for c in w("table", "compare the plans", [ref])])
    assert json.loads(out) == DEMO_SPECS["table"]
    body = seen[0]
    assert body["model"] == "claude-opus-5-5"
    assert body["output_config"]["format"] == {"type": "json_schema", "schema": component_schema("table")}
    assert body["output_config"]["effort"] == "low"
    assert body["fallbacks"] == "default" and "server-side-fallback-2026-07-01" in headers[0]["anthropic-beta"]
    assert "Basic 299" in body["messages"][0]["content"]
    assert "temperature" not in body and "tool_choice" not in body


@pytest.mark.asyncio
async def test_claude_writer_raises_on_refusal():
    seen: list = []
    client, _ = fake_client(['{"component":"table"'], seen, stop_reason="refusal")
    w = ClaudeSpecWriter(client=client)
    with pytest.raises(RuntimeError, match="declined"):
        async for _ in w("table", "x", []):
            pass


@pytest.mark.asyncio
async def test_claude_classifier():
    seen: list = []
    client, _ = fake_client(['{"visual":"diagram"}'], seen)
    assert await ClaudeSpecWriter(client=client).classify("how does login work") == "diagram"
    assert seen[0]["output_config"]["format"]["schema"]["properties"]["visual"]["enum"] == CHOICES
    seen.clear()
    client, _ = fake_client(['{"visual":"none"}'], seen)
    assert await ClaudeSpecWriter(client=client).classify("hi") is None
