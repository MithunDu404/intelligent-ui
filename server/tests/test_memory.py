"""What the agent remembers between chats."""
from fastapi.testclient import TestClient

from app import memory
from app.main import app


def page(host="localhost", client="127.0.0.1"):
    return TestClient(app, base_url=f"http://{host}:8000", client=(client, 50000), headers={"origin": f"http://{host}:8000"})


def test_notes_are_kept_replaced_and_forgotten():
    c = page()
    assert c.get("/api/memory").json() == {"allowed": True, "notes": [], "chosen": False}
    c.post("/api/memory", json={"text": " Answer in   short points "})
    c.post("/api/memory", json={"text": "Salary comes on the 1st", "channel": "expenses"})
    notes = c.post("/api/memory", json={"text": "answer in short points"}).json()["notes"]   # the same one again
    assert [(n["id"], n["channel"], n["text"]) for n in notes] == [(2, "expenses", "Salary comes on the 1st"), (3, "", "answer in short points")]
    notes = c.post("/api/memory", json={"text": "Salary comes on the 5th", "channel": "expenses", "replaces": 2}).json()["notes"]
    assert [n["text"] for n in notes] == ["answer in short points", "Salary comes on the 5th"]
    assert [n["id"] for n in c.delete("/api/memory/3").json()["notes"]] == [4]
    assert c.delete("/api/memory/3").status_code == 404
    assert c.post("/api/memory", json={"text": "x", "replaces": 99}).status_code == 404


def test_what_is_empty_too_long_or_too_much_is_refused(monkeypatch):
    monkeypatch.setattr(memory, "MOST", 1)
    c = page()
    assert c.post("/api/memory", json={"text": "  "}).status_code == 400
    assert c.post("/api/memory", json={"text": "x" * 301}).status_code == 422
    c.post("/api/memory", json={"text": "one"})
    assert "full" in c.post("/api/memory", json={"text": "two"}).json()["detail"]
    assert c.post("/api/memory", json={"text": "two", "replaces": 1}).status_code == 200
    assert c.post("/api/memory", json={"text": "two", "channel": "a"}).status_code == 200


def test_only_this_computers_own_page_sees_them():
    page().post("/api/memory", json={"text": "private"})
    phone = page("192.168.1.5", "192.168.1.9")
    assert phone.get("/api/memory").json() == {"allowed": False, "notes": [], "chosen": False}
    assert phone.post("/api/memory", json={"text": "x"}).status_code == 403
    for method, at in (("get", ""), ("post", ""), ("delete", "/1")):
        assert getattr(page(), method)(f"/api/memory{at}", headers={"sec-fetch-site": "cross-site"}).status_code == 403
