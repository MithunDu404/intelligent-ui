"""HTTP side: big envelopes are fetched by reference; the voice session's id is the key."""
from fastapi import Depends, FastAPI, Header, HTTPException, Response

app = FastAPI()
_store: dict[tuple[str, str, int], bytes] = {}   # use Redis with a TTL in production


def store_envelope(session_id: str, visual_id: str, seq: int, raw: bytes) -> str:
    _store[(session_id, visual_id, seq)] = raw
    return f"/api/visuals/{visual_id}/{seq}"


def session_id(authorization: str = Header(...)) -> str:
    # Replace with real token checks: the same short-lived token the client used to join the call.
    if not authorization.startswith("Bearer "):
        raise HTTPException(401)
    return authorization.removeprefix("Bearer ")


@app.get("/api/visuals/{visual_id}/{seq}")
def get_envelope(visual_id: str, seq: int, sid: str = Depends(session_id)):
    raw = _store.get((sid, visual_id, seq))
    if raw is None:
        raise HTTPException(404)               # also what another session's token gets
    return Response(raw, media_type="application/json",
                    headers={"Cache-Control": "private, max-age=300"})
