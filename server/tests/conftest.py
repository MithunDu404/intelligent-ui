import pytest

from app import settings_api, spending, voice_api


@pytest.fixture(autouse=True)
def _isolated_settings(tmp_path, monkeypatch):
    """Each test gets its own settings file, so a developer's saved model choice never leaks in."""
    monkeypatch.setenv("INTELLIGENT_UI_SETTINGS", str(tmp_path / "settings.json"))
    monkeypatch.delenv("OPENROUTER_VOICE_MODEL", raising=False)
    for name in ("INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS", "INTELLIGENT_UI_HOSTS", "INTELLIGENT_UI_PER_MINUTE", "NEON_DATA_URL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(voice_api, "_warmed", float("inf"))   # no connections from tests
    spending._asked.clear()
    spending.spent.update(usd=0.0, chars=0)
    settings_api._cache.update(at=0.0, models=None, tried=float("-inf"), error=None)
