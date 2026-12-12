import json
from fastapi.testclient import TestClient
from app.api import app, store_envelope

def test_ref_fetch_is_scoped_to_the_session():
    raw = json.dumps({"type": "ui.render", "visual_id": "v9", "seq": 1, "spec": {"x": 1}}).encode()
    url = store_envelope("sessA", "v9", 1, raw)
    c = TestClient(app)
    assert c.get(url, headers={"Authorization": "Bearer sessA"}).json()["spec"] == {"x": 1}
    assert c.get(url, headers={"Authorization": "Bearer sessB"}).status_code == 404
    assert c.get(url).status_code == 422          # no header at all
