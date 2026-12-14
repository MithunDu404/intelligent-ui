"""HTTP side: big envelopes are fetched by reference; the voice session's id is the key."""
import time
from collections import OrderedDict
from fastapi import Depends, FastAPI, Header, HTTPException, Response

TTL_SECONDS = 3600
MAX_ITEMS = 500
MAX_BYTES = 32 * 1024 * 1024

app = FastAPI()
_store: OrderedDict[tuple[str, str, int], tuple[float, bytes]] = OrderedDict()   # use Redis with a TTL in production
_total_bytes = 0


def _drop(key: tuple[str, str, int]) -> None:
    global _total_bytes
    removed = _store.pop(key, None)
    if removed is not None:
        _total_bytes -= len(removed[1])


def _prune(now: float) -> None:
    expired = [k for k, (created, _) in _store.items() if now - created > TTL_SECONDS]
    for k in expired:
        _drop(k)


def store_envelope(session_id: str, visual_id: str, seq: int, raw: bytes) -> str:
    global _total_bytes
    now = time.monotonic()
    _prune(now)
    key = (session_id, visual_id, seq)
    _drop(key)
    while _store and (len(_store) >= MAX_ITEMS or _total_bytes + len(raw) > MAX_BYTES):
        _drop(next(iter(_store)))
    _store[key] = (now, raw)
    _total_bytes += len(raw)
    return f"/api/visuals/{visual_id}/{seq}"


def session_id(authorization: str = Header("")) -> str:
    # Replace with real token checks: the same short-lived token the client used to join the call.
    if not authorization.startswith("Bearer "):
        raise HTTPException(401)
    return authorization.removeprefix("Bearer ")


@app.get("/api/visuals/{visual_id}/{seq}")
async def get_envelope(visual_id: str, seq: int, sid: str = Depends(session_id)):
    key = (sid, visual_id, seq)
    entry = _store.get(key)
    if entry is None:
        raise HTTPException(404)               # also what another session's token gets
    created, raw = entry
    if time.monotonic() - created > TTL_SECONDS:
        _drop(key)
        raise HTTPException(404)
    _store.move_to_end(key)
    return Response(raw, media_type="application/json",
                    headers={"Cache-Control": "private, max-age=300"})
