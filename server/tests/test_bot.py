"""The voice bot can't run here (no microphone, no keys), but its pipeline must build."""
import pytest
from pipecat.processors.frame_processor import FrameProcessor


@pytest.fixture(autouse=True)
def _no_dotenv(monkeypatch):
    # bot.py loads server/.env on import; tests must not depend on a developer's real keys.
    monkeypatch.setattr("dotenv.load_dotenv", lambda *a, **k: False)


def test_pipeline_builds_with_show_visual(monkeypatch):
    for k in ("DEEPGRAM_API_KEY", "CARTESIA_API_KEY", "CARTESIA_VOICE_ID", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(k, "test")
    monkeypatch.delenv("TTS_PROVIDER", raising=False)
    import bot
    from app.ui_bridge import VisualStreamProcessor

    async def write_spec(c, i, r):
        yield "{}"
    pipeline = bot.build_pipeline(FrameProcessor(), FrameProcessor(), write_spec=write_spec)
    names = [type(p).__name__ for p in pipeline._processors] if hasattr(pipeline, "_processors") else []
    assert "VisualStreamProcessor" in names, names
    fs = bot.show_visual_function()
    assert fs.name == "show_visual" and fs.required == ["intent", "kind_hint", "data_refs"]


@pytest.mark.parametrize("intent,hint,want", [
    ("a loan calculator", "widget", "widget"),
    ("sales by region", "chart", "bar_chart"),
])
def test_voice_routing(intent, hint, want):
    import bot
    assert bot.route_for_voice(intent, hint) == want


def test_tts_defaults_to_cartesia(monkeypatch):
    monkeypatch.delenv("TTS_PROVIDER", raising=False)
    monkeypatch.setenv("CARTESIA_API_KEY", "test")
    monkeypatch.setenv("CARTESIA_VOICE_ID", "voice-1")
    import bot
    assert type(bot.make_tts()).__name__ == "CartesiaTTSService"


def test_tts_sarvam_with_defaults(monkeypatch):
    monkeypatch.setenv("TTS_PROVIDER", "Sarvam")
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    for k in ("SARVAM_TTS_MODEL", "SARVAM_VOICE", "SARVAM_LANGUAGE"):
        monkeypatch.delenv(k, raising=False)
    import bot
    tts = bot.make_tts()
    assert type(tts).__name__ == "SarvamTTSService"
    assert tts._settings.model == "bulbul:v3" and tts._settings.voice == "shubh"
    assert str(tts._settings.language) in ("en-IN", "Language.EN_IN")


def test_tts_sarvam_settings_from_env(monkeypatch):
    monkeypatch.setenv("TTS_PROVIDER", "sarvam")
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    monkeypatch.setenv("SARVAM_VOICE", "ritu")
    monkeypatch.setenv("SARVAM_LANGUAGE", "bn-IN")
    import bot
    tts = bot.make_tts()
    assert tts._settings.voice == "ritu" and "bn" in str(tts._settings.language).lower()


def test_unknown_tts_provider_fails_clearly(monkeypatch):
    monkeypatch.setenv("TTS_PROVIDER", "elevenlabs")
    import bot
    with pytest.raises(ValueError, match="cartesia, sarvam"):
        bot.make_tts()


def test_voice_model_comes_from_settings(monkeypatch):
    import bot
    from app import model_settings as ms
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test")
    llm = bot.make_llm()
    assert llm._settings.model == "anthropic/claude-haiku-5.5"
    assert llm._settings.extra == {"extra_body": {"reasoning": {"enabled": False}}}
    ms.save(ms.SavedSettings(voice=ms.RoleChoice(model="openai/gpt-6-luna", thinking="off")))
    llm = bot.make_llm()
    assert llm._settings.model == "openai/gpt-6-luna"
    assert llm._settings.extra == {"extra_body": {"reasoning": {"effort": "none"}}}
