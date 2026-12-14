import json

import httpx2 as httpx
import pytest
from openai import AsyncOpenAI

from app.spec_writer import (CHOICES, CLASSIFY_SYSTEM, DEMO_SPECS, WIDGET, OpenRouterSpecWriter, DocStore,
                             component_schema, demo_write_spec)
from schemas.components import COMPONENTS, Widget, visual_adapter
from schemas.streamer import PatchStreamer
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


def sse_body(text_chunks, finish_reason="stop"):
    def chunk(delta, finish=None):
        return "data: " + json.dumps({"id": "gen-1", "object": "chat.completion.chunk", "created": 1,
                                       "model": "openai/gpt-4.1",
                                       "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}) + "\n\n"
    out = chunk({"role": "assistant", "content": ""})
    out += "".join(chunk({"content": t}) for t in text_chunks)
    out += chunk({}, finish_reason)
    return out + "data: [DONE]\n\n"


def fake_client(replies, seen, why="no provider supports json_schema"):
    """replies: list of (status, chunks, finish_reason) served in order."""
    queue = list(replies)

    def handler(request: httpx.Request):
        seen.append(json.loads(request.content))
        status, chunks, finish = queue.pop(0)
        if status != 200:
            return httpx.Response(status, json={"error": {"message": why}})
        return httpx.Response(200, text=sse_body(chunks, finish), headers={"content-type": "text/event-stream"})
    return AsyncOpenAI(api_key="test-key", base_url="https://openrouter.ai/api/v1", max_retries=0,
                       http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def split(text, n=30):
    return [text[i:i + n] for i in range(0, len(text), n)]


@pytest.mark.asyncio
async def test_openrouter_writer_streams_structured_output():
    spec = json.dumps(DEMO_SPECS["table"])
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(200, split(spec), "stop")], seen), model="openai/gpt-4.1")
    ref = w.docs.put("input", "Basic 299, Plus 449, Max 699")
    out = "".join([c async for c in w("table", "compare the plans", [ref])])
    assert json.loads(out) == DEMO_SPECS["table"]
    body = seen[0]
    assert body["model"] == "openai/gpt-4.1" and body["stream"] is True
    assert body["response_format"] == {"type": "json_schema", "json_schema": {
        "name": "table", "strict": True, "schema": component_schema("table")}}
    assert body["provider"] == {"require_parameters": True}
    assert "Basic 299" in body["messages"][1]["content"]


@pytest.mark.asyncio
async def test_model_comes_from_env(monkeypatch):
    monkeypatch.setenv("OPENROUTER_MODEL", "google/gemini-2.5-flash")
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(200, ['{"visual":"none"}'], "stop")], seen))
    await w.classify("hello")
    assert seen[0]["model"] == "google/gemini-2.5-flash"


@pytest.mark.asyncio
async def test_writer_uses_the_saved_visuals_model_and_thinking(monkeypatch):
    from app import model_settings as ms
    ms.save(ms.SavedSettings(visuals=ms.RoleChoice(model="anthropic/claude-sonnet-5.5", thinking="off")))
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(200, ['{"visual":"none"}'], "stop")], seen))
    await w.classify("hello")
    assert seen[0]["model"] == "anthropic/claude-sonnet-5.5"
    assert seen[0]["reasoning"] == {"effort": "low"}, "it can't stop thinking"
    assert seen[0]["provider"] == {"require_parameters": True}


@pytest.mark.asyncio
@pytest.mark.parametrize("component,simple,want", [
    ("photos", False, "visuals"), ("bar_chart", False, "visuals"), ("map", False, "exact"), ("diagram", False, "exact"), ("score", False, "exact"),
    ("widget", False, "interactive"), ("scene3d", True, "interactive"), ("drawing", True, "drawing"), ("animation", True, "complex"), ("scene3d", False, "complex"),
])
async def test_each_kind_goes_to_the_model_chosen_for_it(component, simple, want):
    from app import model_settings as ms
    assert set(ms.ROLE_OF) <= {*COMPONENTS, WIDGET}
    ms.save(ms.SavedSettings(**{role: ms.RoleChoice(model=f"a/{role}", thinking="high" if role == "complex" else "off") for role in ms.ROLES}))
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(200, ["{}"], "stop")], seen), simple=simple)
    assert [c async for c in w(component, "x", [])] == ["{}"]
    assert seen[0]["model"] == f"a/{want}"
    assert seen[0]["reasoning"] == ({"effort": "high"} if want == "complex" else {"enabled": False})


@pytest.mark.asyncio
async def test_a_model_that_refuses_to_stop_thinking_is_asked_to_think_little():
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(400, [], None), (200, ['{"visual":"table"}'], "stop")], seen), model="a/b", extra={"reasoning": {"enabled": False}})
    assert await w.classify("hello") == "table"
    assert [r["reasoning"] for r in seen] == [{"enabled": False}, {"effort": "low"}]


@pytest.mark.asyncio
async def test_falls_back_to_json_mode_when_model_lacks_json_schema():
    spec = json.dumps(DEMO_SPECS["diagram"])
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(400, [], None), (200, split(spec), "stop")], seen), extra={})
    out = "".join([c async for c in w("diagram", "how login works", [])])
    assert json.loads(out) == DEMO_SPECS["diagram"]
    assert seen[1]["response_format"] == {"type": "json_object"}
    assert "JSON Schema" in seen[1]["messages"][0]["content"]


@pytest.mark.asyncio
async def test_writer_raises_when_cut_off():
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(200, ['{"component":'], "length")], seen))
    with pytest.raises(RuntimeError, match="stopped before the end"):
        _ = [c async for c in w("table", "x", [])]


@pytest.mark.asyncio
async def test_openrouter_classifier():
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(200, ['{"visual":', '"widget"}'], "stop"),
                                                 (200, ['{"visual":"none"}'], "stop")], seen))
    assert await w.classify("let me try a loan calculator") == WIDGET
    assert await w.classify("hi there") is None
    assert seen[0]["response_format"]["json_schema"]["schema"]["properties"]["visual"]["enum"] == CHOICES


@pytest.mark.asyncio
async def test_json_mode_fallback_strips_fences_and_prose_while_streaming():
    spec = json.dumps(DEMO_SPECS["diagram"])
    fenced = f"Sure, here is the diagram:\n```json\n{spec}\n```\nHope that helps!"
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(400, [], None), (200, split(fenced, 5), "stop")], seen), extra={})
    streamer = PatchStreamer("v1")
    buf, envs = "", []
    async for chunk in w("diagram", "how login works", []):
        buf += chunk
        envs += streamer.feed(buf)
    assert json.loads(buf) == DEMO_SPECS["diagram"]
    assert envs[0]["type"] == "ui.render" and len(envs) > 2


def test_classify_system_names_every_visual_kind():
    for kind in (*COMPONENTS, WIDGET):
        assert kind in CLASSIFY_SYSTEM


@pytest.mark.asyncio
async def test_thinking_is_dropped_before_the_schema_is():
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(404, [], None), (200, ['{"visual":"table"}'], "stop")], seen),
                             model="a/b", extra={"reasoning": {"effort": "low"}})
    assert await w.classify("hello") == "table"
    assert "reasoning" in seen[0] and "reasoning" not in seen[1]
    assert seen[1]["response_format"]["type"] == "json_schema"


@pytest.mark.asyncio
async def test_the_classifier_falls_back_to_json_mode_too():
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(400, [], None), (200, ['```json\n{"visual":"map"}\n```'], "stop")], seen), extra={})
    assert await w.classify("hello") == "map"
    assert seen[1]["response_format"] == {"type": "json_object"}


@pytest.mark.asyncio
@pytest.mark.parametrize("why", ["a/b is not a valid model ID", "This endpoint's maximum context length is 8192 tokens"])
async def test_an_error_that_will_not_change_is_not_asked_about_again(why):
    from openai import BadRequestError
    seen: list = []
    w = OpenRouterSpecWriter(client=fake_client([(400, [], None)], seen, why), model="a/b")
    with pytest.raises(BadRequestError):
        _ = [c async for c in w("table", "x", [])]
    assert len(seen) == 1


@pytest.mark.asyncio
async def test_what_a_visual_costs_counts_towards_the_budget():
    from app.spending import spent

    def handler(request):
        end = {"id": "g", "object": "chat.completion.chunk", "created": 1, "model": "a/b", "choices": [],
               "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2, "cost": 0.02}}
        assert json.loads(request.content)["usage"] == {"include": True}
        body = sse_body(['{"visual":"map"}']).replace("data: [DONE]", f"data: {json.dumps(end)}\n\ndata: [DONE]")
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})
    client = AsyncOpenAI(api_key="test", base_url="https://openrouter.ai/api/v1", http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    await OpenRouterSpecWriter(client=client).classify("hello")
    assert spent["usd"] == 0.02


def test_one_client_is_shared_until_the_key_changes(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "one")
    first = OpenRouterSpecWriter().client
    assert OpenRouterSpecWriter().client is first
    monkeypatch.setenv("OPENROUTER_API_KEY", "two")
    assert OpenRouterSpecWriter().client is not first
