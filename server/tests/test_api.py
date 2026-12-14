import json
from fastapi.testclient import TestClient
from app import api
from app.api import app, store_envelope


def test_ref_fetch_is_scoped_to_the_session():
    raw = json.dumps({"type": "ui.render", "visual_id": "v9", "seq": 1, "spec": {"x": 1}}).encode()
    url = store_envelope("sessA", "v9", 1, raw)
    c = TestClient(app)
    assert c.get(url, headers={"Authorization": "Bearer sessA"}).json()["spec"] == {"x": 1}
    assert c.get(url, headers={"Authorization": "Bearer sessB"}).status_code == 404
    assert c.get(url).status_code == 401          # no header at all


def test_store_evicts_by_ttl_and_lru(monkeypatch):
    monkeypatch.setattr(api, "_store", api.OrderedDict())
    monkeypatch.setattr(api, "_total_bytes", 0)
    monkeypatch.setattr(api, "TTL_SECONDS", 10)
    monkeypatch.setattr(api, "MAX_ITEMS", 2)
    monkeypatch.setattr(api, "MAX_BYTES", 100)
    now = [100.0]
    monkeypatch.setattr(api.time, "monotonic", lambda: now[0])

    c = TestClient(app)
    h = {"Authorization": "Bearer s"}
    u1 = store_envelope("s", "v1", 1, b'{"a":1}')
    u2 = store_envelope("s", "v2", 1, b'{"a":2}')
    assert c.get(u1, headers=h).status_code == 200   # refreshes v1 as most-recently-used
    u3 = store_envelope("s", "v3", 1, b'{"a":3}')    # evicts LRU v2, keeps v1
    assert c.get(u1, headers=h).status_code == 200
    assert c.get(u2, headers=h).status_code == 404
    assert c.get(u3, headers=h).status_code == 200

    now[0] = 115.0                                   # past TTL
    assert c.get(u1, headers=h).status_code == 404
    assert c.get(u3, headers=h).status_code == 404
