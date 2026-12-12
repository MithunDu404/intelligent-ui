import pytest


@pytest.fixture(autouse=True)
def _isolated_settings(tmp_path, monkeypatch):
    """Each test gets its own settings file, so a developer's saved model choice never leaks in."""
    monkeypatch.setenv("INTELLIGENT_UI_SETTINGS", str(tmp_path / "settings.json"))
    monkeypatch.delenv("OPENROUTER_VOICE_MODEL", raising=False)
    monkeypatch.delenv("INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS", raising=False)
