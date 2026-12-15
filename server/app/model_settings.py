"""Which OpenRouter model each part of the app uses, chosen by you on the settings page.

Six roles, each with its own model. Five make visuals, by what a model finds hard, easiest first:
- "visuals": names, numbers and search words; the app does the rest. Also picks the visual when the rules router can't.
- "exact": facts and logic that must be right, laid out by the app (maps, flowcharts, geometry, music, ...).
- "interactive": code, and 3D made of a few separate solids.
- "drawing": a believable shape for every part, without seeing it.
- "complex": the same, with parts that move together or join in 3D.
ROLE_OF says which kind is whose. Until a model is chosen, a role uses that of another (FOLLOWS).
- "voice": the model you type and talk to. It decides when to call `show_visual`.

`charts` says whether "voice" or "visuals" makes charts, tables and timelines. The conversation model does it along
with its answer, which is fastest.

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
import time
from typing import Literal

from pydantic import BaseModel, Field, TypeAdapter, field_validator

from app import store

ROLES = ("visuals", "exact", "interactive", "drawing", "complex", "voice")
Role = Literal["visuals", "exact", "interactive", "drawing", "complex", "voice"]
ROLE_OF: dict[str, Role] = {   # the rest: "visuals"
    **dict.fromkeys(("map", "globe", "diagram", "network", "plot", "geometry", "score"), "exact"),
    "widget": "interactive", "drawing": "drawing", "animation": "complex", "scene3d": "complex",
}
FOLLOWS: dict[Role, Role] = {"exact": "visuals", "interactive": "drawing", "drawing": "complex", "complex": "visuals"}
Thinking = Literal["auto", "off", "low", "medium", "high"]
Charts = Literal["voice", "visuals"]
Hearing = Literal["deepgram", "gemini"]   # who writes down what you say
Talking = Literal["separate", "live"]     # hear, answer and speak in three steps, or Gemini Live does all three

# Our picks, read from OpenRouter's model pages on 12 Dec 2026. Prices are USD per million
# tokens. They are suggestions shown with a badge on the settings page, never forced.
# `best_for` is where one is what we recommend, `thinking` the level we recommend and `levels` the ones it takes.
RECOMMENDED: list[dict] = [
    {"id": "anthropic/claude-haiku-5.5", "name": "Claude Haiku 5.5", "badge": "Best value",
     "roles": [*ROLES], "best_for": ["visuals", "exact", "interactive", "voice"], "price_in": 0.10, "price_out": 0.50,
     "thinking": "off", "levels": ["off", "low", "medium", "high"],
     "why": "Best balance: reliable tool calls and valid specs at a low price. Use with thinking off."},
    {"id": "z-ai/glm-5.3-flash", "name": "GLM 5.3 Flash", "badge": "Cheapest",
     "roles": ["visuals", "exact", "interactive", "voice"], "best_for": [], "price_in": 0.036, "price_out": 0.082,
     "thinking": "low", "levels": ["low", "high"],
     "why": "Low price; results depend on which provider serves it."},
    {"id": "openai/gpt-6-luna", "name": "GPT-6 Luna", "badge": "Fastest for voice",
     "roles": ["voice"], "best_for": [], "price_in": 0.10, "price_out": 0.50,
     "thinking": "off", "levels": ["off", "low", "medium", "high"],
     "why": "Quickest first word on a call, but weaker at deciding when to show a visual."},
    {"id": "anthropic/claude-sonnet-5.5", "name": "Claude Sonnet 5.5", "badge": "Best quality",
     "roles": ["visuals", "exact", "interactive", "drawing", "complex"], "best_for": ["drawing"], "price_in": 2.00, "price_out": 10.00,
     "thinking": "low", "levels": ["low", "medium", "high"],
     "why": "Accurate, believable drawings. Good at everything else too."},
    {"id": "google/gemini-4-neon", "name": "Gemini 4 Neon", "badge": "Best for 3D",
     "roles": ["drawing", "complex"], "best_for": ["complex"], "price_in": 3.00, "price_out": 15.00,
     "thinking": "low", "levels": ["low", "medium", "high"],
     "why": "Parts stay joined when they move. Slow: up to a minute for one visual."},
]
# The thinking levels a model takes besides "auto": ours above, and the rest once OpenRouter's list has been read.
LEVELS: dict[str, list[str]] = {m["id"]: m["levels"] for m in RECOMMENDED}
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


class LiveChoice(BaseModel):
    voice: str = Field("Zephyr", pattern=r"^[A-Za-z][A-Za-z0-9_-]{1,39}$")
    language: Literal["auto", "en-IN", "hi-IN"] = "auto"
    thinking: Literal["minimal", "low"] = "minimal"


class Decide(BaseModel):
    """What Gemini Decision chooses instead of a model call, or where nothing chose before."""
    visuals: bool = False    # which kind of visual, when the rules router can't tell
    memory: bool = False     # which notes go with a question
    photos: bool = False     # which found photos show what was asked for
    drawings: bool = False   # whether a finished drawing looks right, else it is drawn once more


class SavedSettings(BaseModel):
    visuals: RoleChoice | None = None
    exact: RoleChoice | None = None
    interactive: RoleChoice | None = None
    drawing: RoleChoice | None = None
    complex: RoleChoice | None = None
    voice: RoleChoice | None = None
    charts: Charts | None = None
    hearing: Hearing | None = None
    talking: Talking | None = None
    live: LiveChoice | None = None
    decide: Decide | None = None


def settings_path() -> pathlib.Path:
    custom = os.getenv("INTELLIGENT_UI_SETTINGS")
    if custom:
        return pathlib.Path(custom)
    return pathlib.Path(__file__).resolve().parents[1] / "settings.json"


def _read() -> tuple[SavedSettings, list[str]]:
    """The saved choices that can be used, and what is wrong with the rest. One bad role doesn't cost you the other."""
    path = settings_path()
    try:
        raw = json.loads(store.read(path))
    except FileNotFoundError:
        return SavedSettings(), []
    except (OSError, ValueError) as e:
        return SavedSettings(), [f"{path.name} can't be read ({type(e).__name__}), so the models saved in it are not used."]
    if not isinstance(raw, dict):
        return SavedSettings(), [f"{path.name} doesn't hold settings, so it is not used."]
    raw.setdefault("drawing", raw.get("medium"))   # what it was called at first
    good, bad = {}, []
    for role in ROLES:
        try:
            good[role] = RoleChoice.model_validate(raw[role]) if raw.get(role) is not None else None
        except ValueError:
            bad.append(f"The model saved for {role} in {path.name} is not valid, so it is not used.")
    try:
        good["charts"] = TypeAdapter(Charts | None).validate_python(raw.get("charts"))
    except ValueError:
        bad.append(f"Who makes charts in {path.name} is neither voice nor visuals, so it is not used.")
    for name, of, what in (("hearing", Hearing, "Who hears you"), ("talking", Talking, "How you talk"),
                           ("live", LiveChoice, "The Gemini Live voice"), ("decide", Decide, "What Gemini Decision chooses")):
        try:
            good[name] = TypeAdapter(of | None).validate_python(raw.get(name))
        except ValueError:
            bad.append(f"{what} in {path.name} is not valid, so it is not used.")
    return SavedSettings(**good), bad


def load_saved() -> SavedSettings:
    return _read()[0]


def _from_env(name: str) -> str | None:
    model = (os.getenv(name) or "").strip()
    return model if len(model) <= 120 and MODEL_ID.match(model) else None


def problems() -> list[str]:
    """Choices that were made but can't be used, for the settings page and the log."""
    return _read()[1] + [f"{name} in .env is not a model id like provider/model, so it is not used."
                         for name in ("OPENROUTER_MODEL", "OPENROUTER_VOICE_MODEL") if (os.getenv(name) or "").strip() and not _from_env(name)]


class Unreadable(Exception):
    """A file of the user's that is damaged. Reading it as empty would lose what is in it at the next save."""


def read_list(path: pathlib.Path, of: TypeAdapter) -> list:
    try:
        return of.validate_json(store.read(path))
    except FileNotFoundError:
        return []
    except (OSError, ValueError) as e:
        raise Unreadable(f"{path.name} in the server's folder can't be read. Put it right, or move it away to start afresh.") from e


def write_file(path: pathlib.Path, text: str) -> None:
    """Write atomically, so a crash never leaves half a file."""
    if store.online():
        store.write(path, text)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".settings-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        for attempt in range(5):
            try:
                os.replace(tmp, path)
                break
            except PermissionError:
                if attempt == 4:
                    raise
                time.sleep(0.02 * (attempt + 1))
    finally:
        pathlib.Path(tmp).unlink(missing_ok=True)


def save(new: SavedSettings) -> None:
    write_file(settings_path(), new.model_dump_json(indent=2, exclude_none=True))


def default_thinking(model: str) -> Thinking:
    """As little as our picks allow, which is faster and cheaper; the model's own default for anything else."""
    return next((m["thinking"] for m in RECOMMENDED if m["id"] == model), "auto")


def fit(model: str, thinking: Thinking) -> Thinking:
    """The nearest level the model takes, rather less than more. One it refuses would leave it at its own default, often high."""
    takes = LEVELS.get(model)
    if thinking == "auto" or takes is None or thinking in takes:
        return thinking
    order = ["off", "low", "medium", "high"]
    at = order.index(thinking)
    return next((t for t in [*reversed(order[:at]), *order[at + 1:]] if t in takes), "auto")


def resolve(role: Role) -> dict:
    """{"model", "thinking", "source"} for one role. source is "settings", "env", "default",
    or the role it follows."""
    saved = getattr(load_saved(), role)
    if saved is not None:
        return {"model": saved.model, "thinking": fit(saved.model, saved.thinking), "source": "settings"}
    if role in FOLLOWS:
        return {**resolve(FOLLOWS[role]), "source": FOLLOWS[role]}
    env = (_from_env("OPENROUTER_VOICE_MODEL") if role == "voice" else None) or _from_env("OPENROUTER_MODEL")
    if env:
        return {"model": env, "thinking": default_thinking(env), "source": "env"}
    return {"model": DEFAULT_MODEL, "thinking": "off", "source": "default"}


def role_of(component: str, simple: bool = False) -> Role:
    """`simple`: a 3D scene of separate solids, which needs no strong model."""
    return "interactive" if simple and component == "scene3d" else ROLE_OF.get(component, "visuals")


def charts_by() -> Charts:
    return load_saved().charts or "voice"


def hearing() -> Hearing:
    return load_saved().hearing or "deepgram"


def talking() -> Talking:
    return load_saved().talking or "separate"


def live() -> LiveChoice:
    return load_saved().live or LiveChoice()


def decide() -> Decide:
    return load_saved().decide or Decide()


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
