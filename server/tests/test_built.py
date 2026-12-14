import asyncio

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import voice_api
from app.main import Built


def test_packed_files_are_sent_to_who_takes_them_and_kept(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<p>page</p>")
    for end, body in {"": b"let a", ".br": b"br", ".gz": b"gz"}.items():
        (tmp_path / "assets" / f"a-1.js{end}").write_bytes(body)
    (tmp_path / "assets" / "f.woff2").write_bytes(b"font")
    app = FastAPI()
    app.mount("/", Built(directory=tmp_path, html=True))
    page = TestClient(app)

    def get(path, takes):
        with page.stream("GET", path, headers={"accept-encoding": takes}) as r:
            return r.status_code, b"".join(r.iter_raw()), r.headers

    status, body, head = get("/assets/a-1.js", "gzip, deflate, br")
    assert (status, body, head["content-encoding"]) == (200, b"br", "br") and "javascript" in head["content-type"] and "immutable" in head["cache-control"]
    assert get("/assets/a-1.js", "gzip")[1] == b"gz"
    status, body, head = get("/assets/a-1.js", "identity")
    assert body == b"let a" and "content-encoding" not in head and head["vary"] == "Accept-Encoding"
    assert get("/assets/f.woff2", "br")[1] == b"font"
    status, body, head = get("/", "br")
    assert body == b"<p>page</p>" and head["cache-control"] == "no-cache"
    assert get("/assets/gone.js", "br")[0] == 404


def test_connections_open_before_the_first_question(monkeypatch):
    opened = []

    async def note(url):
        opened.append(url)

    async def run():
        voice_api.warm_up()
        voice_api.warm_up()
        await asyncio.sleep(0.01)

    monkeypatch.setenv("OPENROUTER_API_KEY", "x" * 20)
    monkeypatch.setenv("INTELLIGENT_UI_DEMO", "")
    for name in ("warm", "warm_writer"):
        monkeypatch.setattr(voice_api, name, note)
    monkeypatch.setattr(voice_api, "_warmed", float("-inf"))
    asyncio.run(run())
    assert len(opened) == 2, "once for each, however often the page asks"
