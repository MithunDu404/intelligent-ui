"""Where settings, connected apps and memory notes are kept: files on this computer, or online the signed-in person's
own rows (app.hosted), read when their request comes in and saved before the answer goes out."""
from __future__ import annotations

import pathlib

from app import hosted


def _name(path: pathlib.Path) -> str:
    if path.stem not in hosted.NAMES:
        raise RuntimeError(f"{path.name} is not kept online.")
    return path.stem


def online() -> bool:
    return hosted.hosted()


def read(path: pathlib.Path) -> bytes:
    """Raises FileNotFoundError when there is nothing yet."""
    if not online():
        return path.read_bytes()
    body = hosted.visit().rows.get(_name(path))
    if body is None:
        raise FileNotFoundError(path.name)
    return body


def write(path: pathlib.Path, text: str) -> None:
    v = hosted.visit()
    name = _name(path)
    v.rows[name] = v.changed[name] = text.encode()


def remove(path: pathlib.Path) -> None:
    if not online():
        path.unlink(missing_ok=True)
        return
    v = hosted.visit()
    name = _name(path)
    v.rows.pop(name, None)
    v.changed[name] = None


async def fresh(path: pathlib.Path) -> None:
    """Online, reads it again before a change. A file is always read as it is now."""
    if online():
        await hosted.fresh(_name(path))


async def keep(path: pathlib.Path) -> bool:
    """Online, saves what was just written. False when someone else was faster, and the change has to be made again."""
    return await hosted.keep(_name(path)) if online() else True
