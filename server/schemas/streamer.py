"""Turn a growing JSON string into RFC 6902 patches."""
import re

import jiter

LAST_NUMBER = re.compile(r"(?<=[\[:,\s])-?\d[\d.eE+-]*$")
LONGEST_NUMBER = 400


def parse_partial(buf: str):
    """Parse an incomplete JSON prefix. 'trailing-strings' keeps a half-written
    final string; we use 'on' so a string only appears once its closing quote arrives.
    A number at the very end waits too: 4123 arrives as 4, 41, 412."""
    try:
        half = LAST_NUMBER.search(buf, max(0, len(buf) - LONGEST_NUMBER))
        return jiter.from_json((buf[:half.start()] if half else buf).encode(), partial_mode="on")
    except ValueError:
        return None  # not even a prefix of a value yet (e.g. empty buffer)


def changes(old, new, path: str = "") -> list[dict]:
    """The patch from one to the other. Text only grows at its end, so all but the last item of a list stays as it was."""
    if type(old) is type(new) is dict and old.keys() <= new.keys():
        ops = []
        for key, value in new.items():
            at = f"{path}/{key.replace('~', '~0').replace('/', '~1')}"
            if key not in old:
                ops.append({"op": "add", "path": at, "value": value})
            elif old[key] != value:
                ops += changes(old[key], value, at)
        return ops
    if type(old) is type(new) is list and len(new) >= len(old) and new[:len(old) - 1] == old[:-1]:
        ops = changes(old[-1], new[len(old) - 1], f"{path}/{len(old) - 1}") if old and old[-1] != new[len(old) - 1] else []
        return ops + [{"op": "add", "path": f"{path}/{i}", "value": new[i]} for i in range(len(old), len(new))]
    return [{"op": "replace", "path": path, "value": new}] if old != new or type(old) is not type(new) else []


class PatchStreamer:
    """What the page is sent as a visual is written: its start, then only what changes."""

    def __init__(self) -> None:
        self.last: dict | None = None

    def feed(self, buf: str) -> list[dict]:
        """Call with the whole buffer so far; returns envelopes to send."""
        cur = parse_partial(buf)
        if not isinstance(cur, dict) or (self.last is None and not cur):
            return []
        if self.last is None:
            envs = [{"type": "ui.render", "spec": cur}]
        else:
            ops = changes(self.last, cur)
            envs = [{"type": "ui.patch", "ops": ops}] if ops else []
        self.last = cur
        return envs

    def add(self, fields: dict) -> dict:
        """Puts in what the server found itself, once the model is done."""
        self.last = {**(self.last or {}), **fields}
        return {"type": "ui.patch", "ops": [{"op": "add", "path": f"/{k}", "value": v} for k, v in fields.items()]}
