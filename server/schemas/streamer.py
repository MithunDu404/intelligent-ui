"""Turn a streaming tool-call JSON string into seq-numbered RFC 6902 patches."""
import json
import re
from dataclasses import dataclass, field
import jiter

LAST_NUMBER = re.compile(r"(?<=[\[:,\s])-?\d[\d.eE+-]*$")
LONGEST_NUMBER = 400
INLINE_LIMIT = 12 * 1024  # bytes; larger specs go by reference over HTTPS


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


@dataclass
class PatchStreamer:
    visual_id: str
    seq: int = 0
    last: dict | None = None
    out: list = field(default_factory=list)

    def feed(self, buf: str) -> list[dict]:
        """Call with the whole buffer so far; returns envelopes to send."""
        cur = parse_partial(buf)
        if not isinstance(cur, dict):
            return []
        envs = []
        if self.last is None:
            if not cur:
                return []
            envs.append(self._env("ui.render", {"spec": cur}))
        else:
            ops = changes(self.last, cur)
            if ops:
                envs.append(self._env("ui.patch", {"ops": ops}))
        self.last = cur
        return envs

    def add(self, fields: dict) -> dict:
        """Puts in what the server found itself, once the model is done."""
        self.last = {**(self.last or {}), **fields}
        return self._env("ui.patch", {"ops": [{"op": "add", "path": f"/{k}", "value": v} for k, v in fields.items()]})

    def snapshot(self) -> dict | None:
        """A full ui.render of the current spec, for a client that lost a patch."""
        if self.last is None:
            return None
        return self._env("ui.render", {"spec": self.last})

    def _env(self, type_: str, body: dict) -> dict:
        self.seq += 1
        return {"type": type_, "visual_id": self.visual_id, "seq": self.seq, **body}


def envelope_or_ref(env: dict, store) -> dict:
    """Send small envelopes inline; park big ones and send a reference."""
    raw = json.dumps(env, separators=(",", ":")).encode()
    if len(raw) <= INLINE_LIMIT:
        return env
    url = store(env["visual_id"], env["seq"], raw)  # e.g. upload to /api/visuals/{id}/{seq}
    return {"type": "ui.ref", "visual_id": env["visual_id"], "seq": env["seq"],
            "url": url, "bytes": len(raw)}
