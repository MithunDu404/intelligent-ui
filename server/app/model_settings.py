"""Which OpenRouter model each part of the app uses, chosen by you on the settings page.

Two roles, each with its own model:
- "visuals": writes the chart, table, diagram, map, math or widget spec, and picks the visual
  when the rules router can't.
- "voice": the model you talk to on a voice call. It decides when to call `show_visual`.

Where a choice comes from, first match wins:
1. the settings page, saved to `server/settings.json` (git-ignored; set
   INTELLIGENT_UI_SETTINGS to keep it elsewhere),
2. `.env`: OPENROUTER_MODEL for visuals, OPENROUTER_VOICE_MODEL for voice (falls back to
   OPENROUTER_MODEL),
3. the recommended default below.

The API keys are in app/keys.py.
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import tempfile
from typing import Literal

from pydantic import BaseModel, Field, field_validator

ROLES = ("visuals", "voice")
Role = Literal["visuals", "voice"]
Thinking = Literal["auto", "off", "low", "medium", "high"]

# Our picks, read from OpenRouter's model pages on 12 Dec 2026. Prices are USD per million
# tokens. They are suggestions shown with a badge on the settings page, never forced.
RECOMMENDED: list[dict] = [
    {"id": "anthropic/claude-haiku-5.5", "name": "Claude Haiku 5.5", "badge": "Recommended",
     "roles": ["visuals", "voice"], "price_in": 0.10, "price_out": 0.50,
     "why": "Best balance: reliable tool calls and valid specs at a low price. Use with thinking off."},
    {"id": "z-ai/glm-5.3-flash", "name": "GLM 5.3 Flash", "badge": "Cheapest",
     "roles": ["visuals", "voice"], "price_in": 0.036, "price_out": 0.082,
     "why": "Low price; results depend on which provider serves it."},
    {"id": "openai/gpt-6-luna", "name": "GPT-6 Luna", "badge": "Fastest for voice",
     "roles": ["voice"], "price_in": 0.10, "price_out": 0.50,
     "why": "Quickest first word on a call, but weaker at deciding when to show a visual."},
    {"id": "anthropic/claude-sonnet-5.5", "name": "Claude Sonnet 5.5", "badge": "Best quality",
     "roles": ["visuals"], "price_in": 2.00, "price_out": 10.00,
     "why": "The richest visuals and widgets, at the highest price here."},
]
RECOMMENDED_IDS = {m["id"] for m in RECOMMENDED}
DEFAULT_MODEL = RECOMMENDED[0]["id"]

# provider/model, optionally :variant (":free", ":nitro", ":batch" ...)
MODEL_ID = re.compile(r"^[a-z0-9][a-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*(:[a-z0-9-]+)?$")


class RoleChoice(BaseModel):
    model: str = Field(min_length=3, max_length=120)
    thinking: Thinking = "auto"

    @field_validator("model")
    @classmethod
    def _model_id(cls, v: str) -> str:
        v = v.strip()
        if not MODEL_ID.match(v):
            raise ValueError("not an OpenRouter model id, which looks like provider/model")
        return v


class SavedSettings(BaseModel):
    visuals: RoleChoice | None = None
    voice: RoleChoice | None = None


def settings_path() -> pathlib.Path:
    custom = os.getenv("INTELLIGENT_UI_SETTINGS")
    if custom:
        return pathlib.Path(custom)
    return pathlib.Path(__file__).resolve().parents[1] / "settings.json"


def load_saved() -> SavedSettings:
    path = settings_path()
    try:
        return SavedSettings.model_validate(json.loads(path.read_text()))
    except (OSError, ValueError):
        return SavedSettings()


def write_file(path: pathlib.Path, text: str) -> None:
    """Write atomically, so a crash never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".settings-", suffix=".json")
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.replace(tmp, path)


def save(new: SavedSettings) -> None:
    write_file(settings_path(), new.model_dump_json(indent=2, exclude_none=True))


def default_thinking(model: str) -> Thinking:
    """Thinking off for our picks (they answer faster and cheaper without it); the model's own
    default for anything else."""
    return "off" if model in RECOMMENDED_IDS else "auto"


def resolve(role: Role) -> dict:
    """{"model", "thinking", "source"} for one role. source is "settings", "env" or "default"."""
    saved = getattr(load_saved(), role)
    if saved is not None:
        return {"model": saved.model, "thinking": saved.thinking, "source": "settings"}
    env = os.getenv("OPENROUTER_VOICE_MODEL") if role == "voice" else None
    env = env or os.getenv("OPENROUTER_MODEL")
    if env:
        return {"model": env.strip(), "thinking": default_thinking(env.strip()), "source": "env"}
    return {"model": DEFAULT_MODEL, "thinking": "off", "source": "default"}


def reasoning_param(model: str, thinking: str) -> dict | None:
    """OpenRouter's unified `reasoning` field for a thinking level, or None to send nothing."""
    if thinking == "auto":
        return None
    if thinking == "off":
        # OpenAI's reasoning models switch off with effort "none"; others take enabled: false.
        return {"effort": "none"} if model.startswith("openai/") else {"enabled": False}
    return {"effort": thinking}


def extra_body(role: Role) -> dict:
    r = resolve(role)
    reasoning = reasoning_param(r["model"], r["thinking"])
    return {"reasoning": reasoning} if reasoning else {}
