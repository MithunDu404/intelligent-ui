"""Voice bot: Pipecat pipeline with the show_visual tool.

    python bot.py          # starts Pipecat's dev runner on http://localhost:7860 (WebRTC)

Needs OPENROUTER_API_KEY and DEEPGRAM_API_KEY in server/.env, plus the keys for the
text-to-speech provider chosen by TTS_PROVIDER: CARTESIA_API_KEY and CARTESIA_VOICE_ID
for cartesia (the default), or SARVAM_API_KEY for sarvam. The web app's "Start voice" button connects to it.
"""
import os
import sys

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
from pipecat.services.openrouter.llm import OpenRouterLLMService
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.services.deepgram.stt import DeepgramSTTService
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import TransportParams

from app.router import route
from app import model_settings
from app.spec_writer import WIDGET, DocStore, make_writer
from app.ui_bridge import SHOW_VISUAL_SCHEMA, VisualStreamProcessor, make_show_visual

load_dotenv()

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


TTS_PROVIDERS = ("cartesia", "sarvam")
SARVAM_DEFAULTS = {"model": "bulbul:v3", "voice": "shubh", "language": "en-IN"}


def make_tts():
    """The text-to-speech service named by TTS_PROVIDER (cartesia or sarvam)."""
    provider = os.getenv("TTS_PROVIDER", "cartesia").strip().lower() or "cartesia"
    if provider == "cartesia":
        return CartesiaTTSService(api_key=os.environ["CARTESIA_API_KEY"],
                                  settings=CartesiaTTSService.Settings(voice=os.environ["CARTESIA_VOICE_ID"]))
    if provider == "sarvam":
        # Sarvam AI's Bulbul voices, for Indian English and Indian languages (bn-IN, hi-IN, ta-IN, ...).
        return SarvamTTSService(api_key=os.environ["SARVAM_API_KEY"], settings=SarvamTTSService.Settings(
            model=os.getenv("SARVAM_TTS_MODEL") or SARVAM_DEFAULTS["model"],
            voice=os.getenv("SARVAM_VOICE") or SARVAM_DEFAULTS["voice"],
            language=Language(os.getenv("SARVAM_LANGUAGE") or SARVAM_DEFAULTS["language"])))
    raise ValueError(f"TTS_PROVIDER must be one of {', '.join(TTS_PROVIDERS)}, not {provider!r}")


def make_llm() -> OpenRouterLLMService:
    """The model you talk to, as chosen for "voice" on the settings page (read at each call's start)."""
    chosen = model_settings.resolve("voice")
    extra = model_settings.extra_body("voice")
    logger.info(f"voice model: {chosen['model']} (thinking {chosen['thinking']}, from {chosen['source']})")
    return OpenRouterLLMService(
        api_key=os.environ.get("OPENROUTER_API_KEY", ""),
        settings=OpenRouterLLMService.Settings(model=chosen["model"],
                                               extra={"extra_body": extra} if extra else {}))


def build_pipeline(transport_input, transport_output, *, write_spec=None, classify=None):
    """Everything between the transport's input and output. Split out so it can be tested."""
    stt = DeepgramSTTService(api_key=os.environ["DEEPGRAM_API_KEY"])
    tts = make_tts()
    llm = make_llm()
    if write_spec is None:
        write_spec, classify, mode = make_writer(DocStore())
        logger.info(f"visual spec writer: {mode}")
    llm.register_function("show_visual", make_show_visual(route_for_voice, write_spec, classify))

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


def missing() -> list[str]:
    """What a call can't start without, and isn't set."""
    speech = {"cartesia": ["CARTESIA_API_KEY", "CARTESIA_VOICE_ID"], "sarvam": ["SARVAM_API_KEY"]}
    provider = os.getenv("TTS_PROVIDER", "").strip().lower() or "cartesia"
    return [n for n in ["OPENROUTER_API_KEY", "DEEPGRAM_API_KEY", *speech.get(provider, [])] if not os.getenv(n)]


if __name__ == "__main__":
    from pipecat.runner.run import main

    if names := missing():
        sys.exit(f"The voice bot can't start. Set {', '.join(names)} in server/.env.")
    main()
