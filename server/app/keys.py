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

from app import hosted
from app import model_settings as ms

ENV = {"openrouter": "OPENROUTER_API_KEY", "deepgram": "DEEPGRAM_API_KEY", "sarvam": "SARVAM_API_KEY", "youtube": "YOUTUBE_API_KEY",
       "gemini": "GEMINI_API_KEY", "wikimedia": "WIKIMEDIA_CONTACT"}   # not a key but an email address, website or user name: Wikimedia turns programs without one away
TITLE = {"openrouter": "OpenRouter", "deepgram": "Deepgram", "sarvam": "Sarvam", "youtube": "YouTube", "gemini": "Google AI Studio",
         "wikimedia": "Wikimedia"}
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEEPGRAM_GRANT_URL = "https://api.deepgram.com/v1/auth/grant"
YOUTUBE_URL = "https://www.googleapis.com/youtube/v3/videos"
WIKIMEDIA_URL = "https://commons.wikimedia.org/w/api.php?action=query&format=json&meta=siteinfo"
SARVAM_URL = "https://api.sarvam.ai"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta"
SHAPE = re.compile(r"^[\x21-\x7e]{12,400}$")
CONTACT = re.compile(r"^([^\s@()]+@[^\s@()]+\.\w{2,}|https?://[^\s()]{4,}|User:[^\s()]+)$")

_cache: tuple[tuple[str, int, int], dict[str, str]] | None = None


def looks_right(name: str, key: str) -> bool:
    if not all(0x21 <= ord(c) <= 0x7e for c in key):
        return False
    return bool((CONTACT if name == "wikimedia" else SHAPE).match(key))


def keys_path() -> pathlib.Path:
    return ms.settings_path().with_name("keys.json")


def load() -> dict[str, str]:
    global _cache
    path = keys_path()
    try:
        st = path.stat()
        sig = (str(path), st.st_mtime_ns, st.st_size)
        if _cache is not None and _cache[0] == sig:
            return _cache[1]
        saved = json.loads(path.read_text(encoding="utf-8"))
        out = {n: k for n, k in saved.items() if n in ENV and isinstance(k, str) and k}
        _cache = (sig, out)
        return out
    except FileNotFoundError:
        _cache = None
        return {}
    except (OSError, ValueError, AttributeError) as e:
        _cache = None
        logger.error(f"keys.json can't be read, so the keys in it are not used: {type(e).__name__}")
        return {}


def gemini_url() -> str:
    """Another address that speaks the Gemini API, such as a local stand-in, from GEMINI_BASE_URL."""
    return os.getenv("GEMINI_BASE_URL", GEMINI_URL)


def get(name: str) -> str | None:
    if hosted.hosted():   # never the server's own keys: anyone could spend them
        v = hosted.current()
        return (v.keys.get(name) if v else None) or None
    return load().get(name) or os.getenv(ENV[name]) or None


def save(name: str, key: str | None) -> None:
    """Keeps a key, or forgets it when there is none."""
    global _cache
    _cache = None
    kept = {n: k for n, k in load().items() if n != name} | ({name: key} if key else {})
    if kept:
        ms.write_file(keys_path(), json.dumps(kept, indent=2))
    else:
        keys_path().unlink(missing_ok=True)


def state(show_ends: bool) -> dict[str, dict]:
    if hosted.hosted():
        return {name: {"source": "browser" if (key := get(name)) else None, "ends": key[-4:] if key and show_ends else None} for name in ENV}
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
    elif name == "youtube":   # Google answers 400 to a wrong key, and 403 when YouTube is not switched on for it
        r = await http.get(YOUTUBE_URL, params={"part": "id", "id": "jNQXAC9IVRw"}, headers={"X-Goog-Api-Key": key})
    elif name == "gemini":   # Google answers 400 to a wrong key
        r = await http.get(f"{gemini_url()}/models", params={"pageSize": 1}, headers={"x-goog-api-key": key})
    elif name == "wikimedia":
        from app.media import agent
        r = await http.get(WIKIMEDIA_URL, headers={"User-Agent": agent(key)})
    else:   # a request with no text: turned down for that, but only after the key was accepted
        r = await http.post(f"{SARVAM_URL}/text-to-speech", json={}, headers={"api-subscription-key": key})
    if r.status_code >= 500:
        r.raise_for_status()
    return r.status_code in {"wikimedia": (400, 401, 403, 429), "youtube": (400, 401, 403), "gemini": (400, 401, 403)}.get(name, (401, 403))
