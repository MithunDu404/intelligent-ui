"""Vercel's Python function: the FastAPI app in server/, for every /api request (see vercel.json)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "server"))

from app.main import app  # noqa: E402,F401
