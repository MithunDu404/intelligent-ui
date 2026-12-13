"""Finding photos, videos and sounds, and handing on the files. Nothing here goes online."""
from urllib.parse import quote

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import keys, media
from app.lookups import look_up
from app.spec_writer import DEMO_SPECS
from schemas.components import visual_adapter

SAME = {"sec-fetch-site": "same-origin"}


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(media, "_found", {})
    for name in ("YOUTUBE_API_KEY", "WIKIMEDIA_CONTACT"):
        monkeypatch.delenv(name, raising=False)


def photo(title, n=1, **more):
    return {"title": title, "creator": f"Photographer {n}", "license": "by-sa", "license_version": "4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/", "foreign_landing_url": f"https://example.org/{n}",
            "thumbnail": f"https://api.openverse.org/v1/images/{n:08}-0000-0000-0000-000000000000/thumb/", "width": 1024, "height": 768, "tags": [], **more}


def commons(name, licence="CC BY-SA 4.0", mime="video/webm", **more):
    return {"title": f"File:{name}.webm", "index": more.pop("index", 1), "videoinfo": [{
        "url": f"https://upload.wikimedia.org/{quote(name)}.webm?utm_source=x", "thumburl": "https://thumb.wikimedia.org/t.jpg?utm_source=x", "descriptionurl": f"https://commons.wikimedia.org/wiki/File:{quote(name)}.webm",
        "mime": mime, "width": 1920, "height": 1080, "duration": 60.0, "extmetadata": {"LicenseShortName": {"value": licence}, "Artist": {"value": "<a href='//x'>Asha &amp; co</a>"}, "Categories": {"value": more.pop("categories", "Birds")}},
        "derivatives": [{"src": f"https://upload.wikimedia.org/t/{h}.webm", "type": 'video/webm; codecs="vp9, opus"', "height": h} for h in (240, 480, 1080)], **more}]}


def online(answers, seen=None):
    def answer(req: httpx.Request):
        if seen is not None:
            seen.append(req)
        body = answers.get(req.url.host)
        return body if isinstance(body, httpx.Response) else httpx.Response(200, json=body) if body is not None else httpx.Response(404)
    return httpx.AsyncClient(transport=httpx.MockTransport(answer), headers={"User-Agent": media.agent()})


@pytest.mark.asyncio
async def test_photos_are_found_with_who_took_them():
    seen = []
    http = online({"api.openverse.org": {"results": [photo("A street"), photo("Taj Mahal", 2), photo("Taj Mahal at dawn", 3), photo("Huge Taj Mahal", 4, width=6000, height=4000)]}}, seen)
    found = await media.find("image", ["Taj Mahal", "taj mahal"], http)
    first, second = found["files"]
    assert (first["title"], first["author"], first["licence"]) == ("Taj Mahal", "Photographer 2", "CC BY-SA 4.0")
    assert second["page"] != first["page"]             # never the same one twice
    assert first["src"].startswith("/api/media?u=https%3A%2F%2Fapi.openverse.org")
    assert len(seen) == 1                               # the same words are looked up once
    spec = {**DEMO_SPECS["photos"], "found": found}
    visual_adapter.validate_python(spec)


@pytest.mark.asyncio
async def test_a_namesake_is_not_taken_for_the_thing():
    tags = lambda *t: [{"name": x} for x in t]   # noqa: E731
    results = [photo("Cumulonimbus", 1, tags=tags("music", "guitar", "cumulonimbus"))] + [photo(f"Cumulonimbus over town {n}", n, tags=tags("sky", "storm", "cumulonimbus")) for n in range(2, 6)]
    found = await media.find("image", ["cumulonimbus"], online({"api.openverse.org": {"results": results}}))
    assert found["files"][0]["author"] == "Photographer 2"


@pytest.mark.asyncio
async def test_what_may_not_be_shown_is_left_out():
    http = online({"api.openverse.org": {"results": [photo("Nude study"), photo("Tiny", 2, width=100, height=90), photo("No size", 3, width=None)]}})
    assert (await media.find("image", ["study", "naked people", " "], http))["files"] == [None, None, None]
    sounds = [{**photo("Sitar", 5), "url": "https://cdn.freesound.org/previews/1.mp3", "duration": 9000}, {**photo("sitar", 6), "url": "https://evil.example/x.mp3", "duration": 9000},
              {**photo("sitar", 7), "url": "https://cdn.freesound.org/previews/2.mp3", "duration": 900, "category": "pronunciation"}]
    http = online({"api.openverse.org": {"results": sounds[1:] + sounds[:1]}})
    found = (await media.find("audio", ["sitar"], http))["files"][0]
    assert found["title"] == "Sitar" and found["seconds"] == 9


@pytest.mark.asyncio
async def test_videos_need_a_key_or_a_contact():
    seen = []
    assert (await media.find("video", ["hummingbird"], online({}, seen))) == {"files": [None], "problem": media.NO_VIDEOS}
    assert not seen


@pytest.mark.asyncio
async def test_a_video_from_wikimedia(monkeypatch):
    monkeypatch.setenv("WIKIMEDIA_CONTACT", "User:Example")
    seen = []
    pages = [commons("Hummingbird not free", "CC BY-NC 2.0"), commons("Hummingbird long", duration=9000.0, index=2), commons("Hummingbird feeding", index=3), commons("Hummingbird odd", categories="Nudity", index=4)]
    http = online({"commons.wikimedia.org": {"query": {"pages": pages}}}, seen)
    found = (await media.find("video", ["hummingbird feeding"], http))["files"][0]
    assert found["title"] == "Hummingbird feeding" and found["author"] == "Asha & co"
    assert found["src"].endswith("480.webm") and "utm_" not in found["poster"]
    assert "(User:Example)" in seen[0].headers["user-agent"]


@pytest.mark.asyncio
async def test_youtube_is_asked_first_and_its_failure_is_said(monkeypatch):
    monkeypatch.setenv("YOUTUBE_API_KEY", "a-test-key-for-youtube")
    seen = []
    items = [{"id": {"videoId": "bad id"}, "snippet": {"title": "x", "channelTitle": "y"}}, {"id": {"videoId": "jNQXAC9IVRw"}, "snippet": {"title": "Me &amp; the zoo", "channelTitle": "jawed"}}]
    found = await media.find("video", ["zoo"], online({"www.googleapis.com": {"items": items}}, seen))
    assert found["files"][0]["youtube"] == "jNQXAC9IVRw" and found["files"][0]["title"] == "Me & the zoo"
    assert seen[0].url.params["safeSearch"] == "strict" and "a-test-key" not in str(seen[0].url)
    monkeypatch.setenv("WIKIMEDIA_CONTACT", "User:Example")
    media._found.clear()
    found = await media.find("video", ["zoo"], online({"www.googleapis.com": httpx.Response(403), "commons.wikimedia.org": {"query": {"pages": [commons("Zoo")]}}}))
    assert found["files"][0]["title"] == "Zoo" and "YouTube couldn't be searched" in found["problem"] and "Wikimedia Commons" in found["problem"]
    monkeypatch.delenv("WIKIMEDIA_CONTACT")
    media._found.clear()
    no_commons = await media.find("video", ["zoo"], online({"www.googleapis.com": httpx.Response(403)}))
    assert no_commons["files"] == [None] and "isn't set up" in no_commons["problem"]


@pytest.mark.asyncio
async def test_a_search_that_fails_says_so():
    for res, why in ((httpx.Response(500), "500"), (httpx.Response(429), "too much")):
        found = await media.find("image", ["a", "b"], online({"api.openverse.org": res}))
        assert found["files"] == [None, None] and why in found["problem"]


@pytest.mark.asyncio
async def test_sounds_the_page_makes_need_no_search():
    assert await look_up("sound", DEMO_SPECS["sound"]) is None
    assert await look_up("network", DEMO_SPECS["network"]) is None


OK = "https://upload.wikimedia.org/a.jpg"


def page(monkeypatch, answers, seen=None):
    async def fetcher():
        return online(answers, seen)
    monkeypatch.setattr(media, "fetcher", fetcher)
    app = FastAPI()
    app.include_router(media.router)
    return TestClient(app)


@pytest.mark.parametrize("url", ["http://upload.wikimedia.org/a.jpg", "https://evil.example/a.jpg", "https://upload.wikimedia.org@evil.example/a.jpg", "https://upload.wikimedia.org:8443/a.jpg", "https://upload.wikimedia.org.evil.example/a",
                                 "file:///etc/passwd", "http://127.0.0.1:8000/api/settings", "https://api.openverse.org/v1/images/?q=x", "https://api.openverse.org/v1/images/../../admin", "", "https://[::1", "https://upload.wikimedia.org/a\n", "https://upload.wikimedia.org\\@evil.example/a", "https://user:pw@upload.wikimedia.org/a.jpg"])
def test_only_known_places_are_opened(monkeypatch, url):
    seen = []
    assert page(monkeypatch, {}, seen).get("/api/media", params={"u": url}, headers=SAME).status_code == 400
    assert not seen


def test_a_file_is_handed_on_safely(monkeypatch):
    async def body():
        yield b"abc"
    seen = []
    c = page(monkeypatch, {"upload.wikimedia.org": httpx.Response(206, content=body(), headers={"content-type": "video/webm", "content-range": "bytes 0-2/9", "set-cookie": "a=b"})}, seen)
    r = c.get("/api/media", params={"u": OK}, headers={**SAME, "Range": "bytes=0-2", "Cookie": "secret=1"})
    assert (r.status_code, r.content, r.headers["content-range"]) == (206, b"abc", "bytes 0-2/9")
    assert "set-cookie" not in r.headers and r.headers["x-content-type-options"] == "nosniff" and "sandbox" in r.headers["content-security-policy"]
    assert seen[0].headers["range"] == "bytes=0-2" and "cookie" not in seen[0].headers
    assert c.get("/api/media", params={"u": OK}, headers={"sec-fetch-site": "cross-site"}).status_code == 403


@pytest.mark.parametrize("res,status", [
    (httpx.Response(200, content=b"<svg/>", headers={"content-type": "image/svg+xml"}), 415), (httpx.Response(200, content=b"<html>", headers={"content-type": "text/html"}), 415), (httpx.Response(404), 404), (httpx.Response(500), 502),
    (httpx.Response(200, content=b"x", headers={"content-type": "image/png", "content-length": "99000000"}), 415),
    (httpx.Response(302, headers={"location": "http://127.0.0.1:8000/api/settings"}), 400), (httpx.Response(302, headers={"location": OK}), 502)])
def test_anything_else_is_refused(monkeypatch, res, status):
    assert page(monkeypatch, {"upload.wikimedia.org": res}).get("/api/media", params={"u": OK}, headers=SAME).status_code == status


def test_the_contact_goes_to_wikimedia_only(monkeypatch):
    monkeypatch.setenv("WIKIMEDIA_CONTACT", "User:Example")
    seen = []
    c = page(monkeypatch, {"cdn.freesound.org": httpx.Response(404), "upload.wikimedia.org": httpx.Response(302, headers={"location": "https://cdn.freesound.org/x.mp3"})}, seen)
    c.get("/api/media", params={"u": "https://cdn.freesound.org/upload.wikimedia.org/a.mp3"}, headers=SAME)
    c.get("/api/media", params={"u": OK}, headers=SAME)
    assert [(r.url.host, "User:Example" in r.headers["user-agent"]) for r in seen] == [("cdn.freesound.org", False), ("upload.wikimedia.org", True), ("cdn.freesound.org", False)]


@pytest.mark.asyncio
async def test_a_page_that_goes_away_leaves_nothing_open():
    async def body():
        for _ in range(1000):
            yield b"x" * 1000
    http = online({"upload.wikimedia.org": httpx.Response(200, content=body())})
    res = await http.send(http.build_request("GET", OK), stream=True)
    pieces = media._passed_on(res, http, 10**9)
    await anext(pieces)
    await pieces.aclose()
    assert res.is_closed and http.is_closed


def test_a_contact_is_told_from_a_key():
    assert all(keys.looks_right("wikimedia", c) for c in ("a@b.co", "https://me.example", "User:Asha"))
    assert not any(keys.looks_right("wikimedia", c) for c in ("asha", "a b@c.de", "x@y.zz) Mozilla/5.0 (", "User:", "a@b.co\nX-Evil: 1"))


@pytest.mark.asyncio
async def test_a_file_that_turns_out_too_large_is_cut_off():
    async def body():
        yield b"x" * 10
        yield b"y" * 10
    http = online({"upload.wikimedia.org": httpx.Response(200, content=body())})
    res = await http.send(http.build_request("GET", OK), stream=True)
    got = []
    with pytest.raises(RuntimeError):
        async for chunk in media._passed_on(res, http, 12):
            got.append(chunk)
    assert got == [b"x" * 10] and res.is_closed and http.is_closed


@pytest.mark.asyncio
async def test_empty_results_not_cached_and_gather_partial_failure(monkeypatch):
    pages = [commons("Sunset", mime="image/jpeg")]
    http = online({"api.openverse.org": {"results": []}, "commons.wikimedia.org": {"query": {"pages": pages}}})
    assert (await media.find("image", ["sunset"], http))["files"] == [None]
    monkeypatch.setenv("WIKIMEDIA_CONTACT", "User:Example")
    assert (await media.find("image", ["sunset"], http))["files"][0]["title"] == "Sunset"

    media._found.clear()
    monkeypatch.delenv("WIKIMEDIA_CONTACT", raising=False)
    def mixed(req: httpx.Request):
        if req.url.params.get("q") == "bad":
            return httpx.Response(429)
        return httpx.Response(200, json={"results": [photo("Good", 1)]})
    client = httpx.AsyncClient(transport=httpx.MockTransport(mixed), headers={"User-Agent": media.agent()})
    out = await media.find("image", ["good", "bad"], client)
    assert out["files"][0]["title"] == "Good" and out["files"][1] is None and "too much" in out["problem"]


def test_redirect_and_range_edge_cases(monkeypatch):
    no_loc = page(monkeypatch, {"upload.wikimedia.org": httpx.Response(302)})
    assert no_loc.get("/api/media", params={"u": OK}, headers=SAME).status_code == 502
    loop = page(monkeypatch, {"upload.wikimedia.org": httpx.Response(302, headers={"location": OK})})
    assert loop.get("/api/media", params={"u": OK}, headers=SAME).status_code == 502
    huge_range = page(monkeypatch, {"upload.wikimedia.org": httpx.Response(206, content=b"x", headers={"content-type": " image/png", "content-range": "bytes 0-0/99000000"})})
    assert huge_range.get("/api/media", params={"u": OK}, headers=SAME).status_code == 415
    async def one():
        yield b"x"
    spaced = page(monkeypatch, {"upload.wikimedia.org": httpx.Response(200, content=one(), headers={"content-type": " image/png"})})
    assert spaced.get("/api/media", params={"u": OK}, headers=SAME).status_code == 200


@pytest.mark.asyncio
async def test_commons_mime_and_720p_and_openverse_wikimedia_audio(monkeypatch):
    monkeypatch.setenv("WIKIMEDIA_CONTACT", "User:Example")
    bad_vid = commons("Broken", mime="application/octet-stream", derivatives=[])
    vid_720 = commons("Clip", derivatives=[{"src": "https://upload.wikimedia.org/t/720.webm", "type": "video/webm", "height": 720}, {"src": "https://upload.wikimedia.org/t/1080.webm", "type": "video/webm", "height": 1080}])
    http = online({"commons.wikimedia.org": {"query": {"pages": [bad_vid, vid_720]}}})
    found = await media.find("video", ["clip"], http)
    assert len(found["files"]) == 1 and found["files"][0]["src"].endswith("720.webm")

    wiki_audio = {**photo("Birdsong", 8), "url": "https://upload.wikimedia.org/bird.ogg", "duration": 4000}
    got = await media.find("audio", ["bird"], online({"api.openverse.org": {"results": [wiki_audio]}}))
    assert got["files"][0]["title"] == "Birdsong"


@pytest.mark.asyncio
async def test_youtube_cached_filtered_and_bad_json_handled(monkeypatch):
    monkeypatch.setenv("YOUTUBE_API_KEY", "a-test-key-for-youtube")
    seen = []
    items = [{"id": {"videoId": "dQw4w9WgXcQ"}, "snippet": {"title": "Nude art", "channelTitle": "x"}},
             {"id": {"videoId": "jNQXAC9IVRw"}, "snippet": {"title": "Zoo", "channelTitle": "jawed"}}]
    http = online({"www.googleapis.com": {"items": items}}, seen)
    first = await media.find("video", ["zoo"], http)
    second = await media.find("video", ["zoo"], http)
    assert first["files"][0]["youtube"] == "jNQXAC9IVRw" and second["files"][0]["youtube"] == "jNQXAC9IVRw"
    assert len(seen) == 1

    bad_json = await media.find("image", ["cats"], online({"api.openverse.org": httpx.Response(200, text="<html>oops</html>")}))
    assert bad_json["files"] == [None] and bad_json["problem"]
