"""The voice bot can't run here (no microphone, no keys), but its pipeline must build."""
import pytest
from pipecat.processors.frame_processor import FrameProcessor


def test_pipeline_builds_with_show_visual(monkeypatch):
    for k in ("DEEPGRAM_API_KEY", "CARTESIA_API_KEY", "CARTESIA_VOICE_ID", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(k, "test")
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
