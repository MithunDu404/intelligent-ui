"""Your API keys. A key added on the settings page wins over the one in .env, and works at once.

They are kept in `keys.json` next to the model choices (`server/`, or where INTELLIGENT_UI_SETTINGS points). The file is
git-ignored, and on Mac and Linux only your user account can read it; on Windows it follows the folder's permissions. A key is never sent back to the page, which learns where it came
from and its last four characters.
"""
from __future__ import annotations

import json
import os
import pathlib
import re

import httpx
from loguru import logger

from app import model_settings as ms

ENV = {"openrouter": "OPENROUTER_API_KEY", "deepgram": "DEEPGRAM_API_KEY", "sarvam": "SARVAM_API_KEY"}
TITLE = {"openrouter": "OpenRouter", "deepgram": "Deepgram", "sarvam": "Sarvam"}
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEEPGRAM_GRANT_URL = "https://api.deepgram.com/v1/auth/grant"
SARVAM_URL = "https://api.sarvam.ai"
SHAPE = re.compile(r"^[\x21-\x7e]{12,400}$")


def keys_path() -> pathlib.Path:
    return ms.settings_path().with_name("keys.json")


def load() -> dict[str, str]:
    try:
        saved = json.loads(keys_path().read_text())
        return {n: k for n, k in saved.items() if n in ENV and isinstance(k, str) and k}
    except FileNotFoundError:
        return {}
    except (OSError, ValueError, AttributeError) as e:
        logger.error(f"keys.json can't be read, so the keys in it are not used: {type(e).__name__}")
        return {}


def get(name: str) -> str | None:
    return load().get(name) or os.getenv(ENV[name]) or None


def save(name: str, key: str | None) -> None:
    """Keeps a key, or forgets it when there is none."""
    kept = {n: k for n, k in load().items() if n != name} | ({name: key} if key else {})
    if kept:
        ms.write_file(keys_path(), json.dumps(kept, indent=2))
    else:
        keys_path().unlink(missing_ok=True)


def state(show_ends: bool) -> dict[str, dict]:
    saved = load()
    out = {}
    for name in ENV:
        key = get(name)
        out[name] = {"source": "settings" if name in saved else "env" if key else None,
                     "ends": key[-4:] if key and show_ends else None}
    return out


async def refused(name: str, key: str, http: httpx.AsyncClient) -> bool:
    """Asks the key's own service whether it takes it, without spending anything. Raises httpx.HTTPError when it can't say."""
    if name == "openrouter":
        r = await http.get(f"{os.getenv('OPENROUTER_BASE_URL', OPENROUTER_BASE_URL)}/key", headers={"Authorization": f"Bearer {key}"})
    elif name == "deepgram":
        r = await http.post(DEEPGRAM_GRANT_URL, json={"ttl_seconds": 30}, headers={"Authorization": f"Token {key}"})
    else:   # a request with no text: turned down for that, but only after the key was accepted
        r = await http.post(f"{SARVAM_URL}/text-to-speech", json={}, headers={"api-subscription-key": key})
    if r.status_code >= 500:
        r.raise_for_status()
    return r.status_code in (401, 403)
