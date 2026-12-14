"""Turn a streaming tool-call JSON string into seq-numbered RFC 6902 patches."""
import json
import re
from dataclasses import dataclass, field
import jiter
import jsonpatch

LAST_NUMBER = re.compile(r"(?<=[\[:,\s])-?\d[\d.eE+-]*$")
INLINE_LIMIT = 12 * 1024  # bytes; larger specs go by reference over HTTPS


def parse_partial(buf: str):
    """Parse an incomplete JSON prefix. 'trailing-strings' keeps a half-written
    final string; we use 'on' so a string only appears once its closing quote arrives.
    A number at the very end waits too: 4123 arrives as 4, 41, 412."""
    try:
        return jiter.from_json(LAST_NUMBER.sub("", buf).encode(), partial_mode="on")
    except ValueError:
        return None  # not even a prefix of a value yet (e.g. empty buffer)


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
            ops = jsonpatch.make_patch(self.last, cur).patch
            if ops:
                envs.append(self._env("ui.patch", {"ops": ops}))
        self.last = json.loads(json.dumps(cur))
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
