"""Voice bot: Pipecat pipeline with the show_visual tool.

    python bot.py          # starts Pipecat's dev runner on http://localhost:7860 (WebRTC)

Needs ANTHROPIC_API_KEY (or `ant auth login`), DEEPGRAM_API_KEY, CARTESIA_API_KEY and
CARTESIA_VOICE_ID in server/.env. The web app's "Start voice" button connects to it.
"""
import os

from dotenv import load_dotenv
from loguru import logger

from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair, LLMUserAggregatorParams)
from pipecat.runner.types import RunnerArguments
from pipecat.runner.utils import create_transport
from pipecat.services.anthropic.llm import AnthropicLLMService
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.deepgram.stt import DeepgramSTTService
from pipecat.transports.base_transport import TransportParams

from app.router import route
from app.spec_writer import DEFAULT_MODEL, WIDGET, DocStore, make_writer
from app.ui_bridge import SHOW_VISUAL_SCHEMA, VisualStreamProcessor, make_show_visual

load_dotenv(override=True)

SYSTEM_PROMPT = (
    "You are a friendly voice assistant. Your words are spoken aloud, so keep answers short and plain, "
    "with no markdown. When a chart, table, diagram, map, formula or small interactive tool would help, "
    "call show_visual while you talk. Put every fact the visual needs into intent (or data_refs), "
    "because the visual writer cannot hear the conversation. Do not read the visual out; refer to it."
)


def route_for_voice(intent: str, kind_hint: str) -> str | None:
    """The rules router, with the sandboxed widget tier for code/widget hints."""
    if kind_hint in ("code", "widget"):
        return WIDGET
    return route(intent, kind_hint)


def show_visual_function() -> FunctionSchema:
    params = SHOW_VISUAL_SCHEMA["parameters"]
    return FunctionSchema(name=SHOW_VISUAL_SCHEMA["name"], description=SHOW_VISUAL_SCHEMA["description"],
                          properties=params["properties"], required=params["required"])


def build_pipeline(transport_input, transport_output, *, write_spec=None):
    """Everything between the transport's input and output. Split out so it can be tested."""
    stt = DeepgramSTTService(api_key=os.environ["DEEPGRAM_API_KEY"])
    tts = CartesiaTTSService(api_key=os.environ["CARTESIA_API_KEY"],
                             settings=CartesiaTTSService.Settings(voice=os.environ["CARTESIA_VOICE_ID"]))
    llm = AnthropicLLMService(api_key=os.environ.get("ANTHROPIC_API_KEY", ""),
                              settings=AnthropicLLMService.Settings(model=os.getenv("CLAUDE_MODEL", DEFAULT_MODEL)))
    if write_spec is None:
        write_spec, _classify, mode = make_writer(DocStore())
        logger.info(f"visual spec writer: {mode}")
    llm.register_function("show_visual", make_show_visual(route_for_voice, write_spec))

    context = LLMContext(messages=[{"role": "system", "content": SYSTEM_PROMPT}],
                         tools=ToolsSchema(standard_tools=[show_visual_function()]))
    aggregators = LLMContextAggregatorPair(
        context, user_params=LLMUserAggregatorParams(vad_analyzer=SileroVADAnalyzer()))
    return Pipeline([
        transport_input,
        stt,
        aggregators.user(),
        llm,
        VisualStreamProcessor(),     # VisualDeltaFrames -> ui.render / ui.patch server messages
        tts,
        transport_output,
        aggregators.assistant(),
    ])


async def bot(runner_args: RunnerArguments):
    transport = await create_transport(runner_args, {
        "webrtc": lambda: TransportParams(audio_in_enabled=True, audio_out_enabled=True),
    })
    pipeline = build_pipeline(transport.input(), transport.output())
    task = PipelineTask(pipeline, params=PipelineParams(enable_metrics=True))  # RTVI is added automatically

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport, client):
        await task.cancel()

    await PipelineRunner(handle_sigint=runner_args.handle_sigint).run(task)


if __name__ == "__main__":
    from pipecat.runner.run import main

    main()
