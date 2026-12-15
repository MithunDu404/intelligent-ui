"""Real photos, videos and sounds. The model writes what to look for; this finds a file that may be shown freely.

Photos and sounds come from Openverse. Videos come from YouTube, with a key, or from Wikimedia Commons, which asks every
program for a way to reach whoever runs it; both are added on the Settings page. Commons also helps out where Openverse has nothing.
Nothing but the search words leaves this server (and that contact, to Wikimedia). The page gets every file through `/api/media`."""
from __future__ import annotations

import asyncio
import base64
import html
import os
import re
from collections.abc import Awaitable, Callable
from urllib.parse import quote, urljoin, urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from loguru import logger

from app import decide, keys
from app import model_settings as ms
from app.geo import _cache_get, _cache_put
from app.voice_api import same_site

COMMONS = os.getenv("COMMONS_URL", "https://commons.wikimedia.org/w/api.php")
OPENVERSE = os.getenv("OPENVERSE_URL", "https://api.openverse.org/v1")
YOUTUBE = os.getenv("YOUTUBE_SEARCH_URL", "https://www.googleapis.com/youtube/v3/search")
HOSTS = {"upload.wikimedia.org", "thumb.wikimedia.org", "api.openverse.org", "cdn.freesound.org", "i.ytimg.com"}
FREE = re.compile(r"^(cc0|public domain|pd\b|no restrictions|cc[ -]by(-sa)?\b(?!-))", re.I)
NOT_HERE = re.compile(r"\b(nud(e|es|ity|ism)|naked|erotic\w*|porn\w*|genital\w*|penis\w*|vulva\w*|sexual\w*|masturbat\w*|gore|corpses?|beheading)\b", re.I)
TYPES = re.compile(r"^(image/(jpeg|png|webp|gif)|video/(webm|mp4|ogg)|audio/[\w.+-]+|application/ogg)$")
YOUTUBE_ID = re.compile(r"^[\w-]{11}$")
MOST_PHOTOS = 6
THUMB_MAX = 1024 * 1024
BIGGEST_IMAGE = 12_000_000
BIGGEST = 400_000_000
LONGEST = {"video": 20 * 60, "audio": 4 * 60}     # seconds: a longer one is taken only when there is nothing shorter
SHARP = 2600            # px: a wider original is too much to send, so its small copy is used
NO_VIDEOS = "videos need a YouTube key, or a contact for Wikimedia, on the Settings page"

UNREADABLE = (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError)

_found: dict[tuple[str, str], tuple[float, list[dict]]] = {}
_shared: httpx.AsyncClient | None = None


def agent(contact: str | None = None) -> str:
    """The name these services know the app by, in the form Wikimedia's user-agent policy asks for."""
    return f"IntelligentUI-bot/0.1 {f'({contact}) ' if contact else ''}python-httpx/{httpx.__version__}"


def _client() -> httpx.AsyncClient:
    global _shared
    if _shared is None:
        _shared = httpx.AsyncClient(timeout=12, headers={"User-Agent": agent()})
    return _shared


def _here(url: str | None) -> str | None:
    return f"/api/media?u={quote(url.split('?utm_')[0], safe='')}" if url else None


def _plain(text: str | None, most: int = 90) -> str | None:
    words = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text or "")).split())
    return (words if len(words) <= most else words[:most - 1].rstrip() + "…") or None


def _words(text: str) -> list[str]:
    return [w.rstrip("s") for w in re.findall(r"[\w\u0900-\u0963\u0981-\u0dff]+", text.lower()) if len(w) > 2]


async def _json(http: httpx.AsyncClient, url: str, **kw) -> dict:
    res = await http.get(url, **kw)
    res.raise_for_status()
    return res.json()


async def _commons(http: httpx.AsyncClient, kind: str, query: str) -> list[dict]:
    """Files on Commons that are free to show, in the order they suit the question."""
    data = await _json(http, COMMONS, headers={"User-Agent": agent(keys.get("wikimedia"))}, params={
        "action": "query", "format": "json", "formatversion": 2, "prop": "videoinfo", "viprop": "url|size|mime|extmetadata|derivatives",
        "viurlwidth": 1280 if kind == "image" else 960, "generator": "search", "gsrnamespace": 6, "gsrlimit": 12, "gsrsearch": f"{query} filetype:{'bitmap' if kind == 'image' else kind}"})
    out = []
    for page in sorted(data.get("query", {}).get("pages", []), key=lambda p: p.get("index", 0)):
        info = (page.get("videoinfo") or [{}])[0]
        meta = {k: v.get("value") for k, v in info.get("extmetadata", {}).items() if isinstance(v, dict)}
        about = f"{page.get('title')} {meta.get('Categories')} {_plain(str(meta.get('ImageDescription') or ''), 600)}"
        if page.get("missing") or not FREE.match(meta.get("LicenseShortName") or "") or NOT_HERE.search(about):
            continue
        src, poster = info.get("url"), None
        ready = [d for d in info.get("derivatives") or [] if TYPES.match(d.get("type", "").split(";")[0])]
        if kind == "image":
            if info.get("mime") not in ("image/jpeg", "image/png", "image/webp") or min(info.get("width") or 0, info.get("height") or 0) < 300:
                continue
            src = info.get("thumburl") or src
        elif kind == "video":
            fits = sorted((d for d in ready if d["type"].startswith("video/webm") and 240 <= (d.get("height") or 0) <= 480), key=lambda d: d["height"])
            hi = sorted((d for d in ready if d["type"].startswith("video/webm") and 480 < (d.get("height") or 0) <= 1080), key=lambda d: d["height"])
            picked = fits[-1]["src"] if fits else hi[0]["src"] if hi else None
            if not picked and not TYPES.match((info.get("mime") or "").split(";")[0].strip().lower()):
                continue
            src, poster = picked or src, info.get("thumburl")
        else:
            picked = next((d["src"] for d in ready if d["type"].startswith("audio/mpeg")), None)
            if not picked and not TYPES.match((info.get("mime") or "").split(";")[0].strip().lower()):
                continue
            src = picked or src
        title = re.sub(r"^File:|\.\w{2,5}$", "", page["title"]).replace("_", " ")
        out.append({"src": _here(src), "poster": _here(poster), "youtube": None, "title": _plain(title), "author": _plain(meta.get("Artist")),
                    "licence": meta["LicenseShortName"], "licence_url": meta.get("LicenseUrl"), "page": info["descriptionurl"],
                    "width": info.get("width") or None, "height": info.get("height") or None, "seconds": info.get("duration"), "_about": about,
                    "_thumb": src if kind == "image" else None})
    return out


def _best(found: list[dict], query: str, kind: str) -> list[dict]:
    """Those that name everything asked for come first, then those described like the others: a band called Cumulonimbus
    has none of the sky, storm and weather that the photos of the cloud share."""
    wanted = _words(query)
    by: dict[str, set] = {}
    for f in found:
        for tag in f.get("_tags", ()):
            by.setdefault(tag, set()).add(f["author"] or f["page"])
    common = {tag for tag, people in by.items() if len(people) >= 3 and tag not in wanted}

    def worth(item: tuple[int, dict]) -> tuple:
        place, f = item
        title, about = _words(f["title"] or ""), _words(f["_about"])
        missing = sum(w not in about for w in wanted)
        long = kind in LONGEST and (f["seconds"] or 0) > LONGEST[kind]
        odd = kind == "image" and not 0.4 < f["width"] / f["height"] < 2.6
        small = kind == "image" and f["width"] < 800
        alike = min(3, len(common & f["_tags"])) if f.get("_tags") else 1
        return (long, missing, odd, -alike, small, sum(w not in title for w in wanted), min(6, len(title)), place)
    return [f for _, f in sorted(enumerate(found), key=worth)]


async def _openverse(http: httpx.AsyncClient, kind: str, query: str) -> list[dict]:
    data = await _json(http, f"{OPENVERSE}/{'images' if kind == 'image' else 'audio'}/", params={"q": query, "page_size": 20, "license": "by,by-sa,cc0,pdm", "mature": "false"})
    out = []
    for r in data.get("results", []):
        about = f"{r.get('title')} {' '.join(t['name'] for t in r.get('tags') or [])}"
        if NOT_HERE.search(about) or r.get("category") == "pronunciation":
            continue
        thumb = None
        if kind == "image":
            if not (r.get("width") and r.get("height") and r.get("thumbnail")) or min(r["width"], r["height"]) < 300:
                continue
            thumb = r["thumbnail"]
            src = thumb + ("?full_size=true" if r["width"] <= SHARP else "")
        elif urlsplit(r.get("url") or "").netloc not in ("cdn.freesound.org", "upload.wikimedia.org"):
            continue
        else:
            src = r["url"]
        out.append({"src": _here(src), "poster": None, "youtube": None, "title": _plain(r.get("title")), "author": _plain(r.get("creator")),
                    "licence": {"cc0": "CC0", "pdm": "Public domain"}.get(r["license"], f"CC {r['license'].upper()} {r.get('license_version') or ''}".strip()),
                    "licence_url": r.get("license_url"), "page": r["foreign_landing_url"], "width": r.get("width"), "height": r.get("height"),
                    "seconds": r["duration"] / 1000 if r.get("duration") else None, "_about": about,
                    "_tags": {w for t in r.get("tags") or [] for w in _words(t["name"])}, "_thumb": thumb})
    return out


async def _youtube(http: httpx.AsyncClient, query: str, key: str) -> list[dict]:
    cache_key = ("youtube", query.strip().lower())
    if (cached := _cache_get(_found, cache_key)) is not None:
        return cached
    data = await _json(http, YOUTUBE, headers={"X-Goog-Api-Key": key}, params={
        "part": "snippet", "type": "video", "videoEmbeddable": "true", "safeSearch": "strict", "maxResults": 3, "q": query})
    out = []
    for item in data.get("items", []):
        vid, about = item["id"].get("videoId", ""), item["snippet"]
        if YOUTUBE_ID.match(vid) and not NOT_HERE.search(f"{about.get('title', '')} {about.get('channelTitle', '')}"):
            out.append({"src": None, "poster": _here(f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"), "youtube": vid, "title": _plain(about["title"]), "author": _plain(about["channelTitle"]),
                        "licence": None, "licence_url": None, "page": f"https://www.youtube.com/watch?v={vid}", "width": None, "height": None, "seconds": None, "_about": ""})
    if out:
        _cache_put(_found, cache_key, out)
    return out


async def _search(http: httpx.AsyncClient, kind: str, query: str) -> list[dict]:
    key = (kind, query.strip().lower())
    if (hits := _cache_get(_found, key)) is None:
        hits = _best(await _openverse(http, kind, query), query, kind) if kind != "video" else []
        if not hits and keys.get("wikimedia"):
            hits = _best(await _commons(http, kind, query), query, kind)
        if hits:
            _cache_put(_found, key, hits)
    return hits


def _why(e: Exception) -> str:
    if isinstance(e, httpx.HTTPStatusError):
        return "it has been asked too much for now" if e.response.status_code == 429 else f"the search answered {e.response.status_code}"
    if isinstance(e, httpx.HTTPError):
        return "the search didn't answer"
    logger.warning(f"a search gave an answer that can't be read: {e!r}")
    return "the search gave an answer that can't be read"


async def _thumb(http: httpx.AsyncClient, url_str: str | None) -> tuple[str, str] | None:
    if not url_str:
        return None
    u = url_str
    try:
        for _ in range(4):
            if not (url := allowed(u)):
                return None
            headers = {"User-Agent": agent(keys.get("wikimedia"))} if url.host.endswith(".wikimedia.org") else {}
            async with http.stream("GET", url, headers=headers) as res:
                if res.is_redirect:
                    loc = res.headers.get("location")
                    if not loc:
                        return None
                    u = urljoin(u, loc)
                    continue
                if res.status_code != 200:
                    return None
                mime = res.headers.get("content-type", "").split(";")[0].strip().lower()
                if not mime.startswith("image/") or not TYPES.match(mime):
                    return None
                size = res.headers.get("content-length", "")
                if size.isdigit() and int(size) > THUMB_MAX:
                    return None
                chunks, total = [], 0
                async for chunk in res.aiter_bytes():
                    total += len(chunk)
                    if total > THUMB_MAX:
                        return None
                    chunks.append(chunk)
                return mime, base64.b64encode(b"".join(chunks)).decode("ascii")
    except httpx.HTTPError:
        return None
    return None


async def _pick_photos(http: httpx.AsyncClient, query: str, hits: list[dict]) -> list[dict]:
    candidates = hits[:MOST_PHOTOS]
    thumbs = await asyncio.gather(*(_thumb(http, h.get("_thumb")) for h in candidates))
    downloaded = [(i, h, t) for i, (h, t) in enumerate(zip(candidates, thumbs)) if t is not None]
    if not downloaded:
        return hits
    question = {"p": {"type": "noul", "instructions": f"Is this a clear photo of {query}?"}}
    # One photo a request, all at once: six in one request took Google about 8 s, one each about 2.
    answers = await asyncio.gather(*(decide.ask([{"type": "image", "mime_type": mime, "data": data}], question, http=http)
                                     for _, _, (mime, data) in downloaded))
    scored = [(a["p"]["noul"], idx, h) for (idx, h, _), a in zip(downloaded, answers) if a["p"]["noul"] >= 0.2]
    scored.sort(key=lambda item: (-item[0], item[1]))
    return [h for _, _, h in scored]


async def find(kind: str, queries: list[str], http: httpx.AsyncClient | None = None) -> dict:
    """One file for each thing asked for, None where there is no free one. `problem` says what went wrong."""
    own = http or _client()
    files: list[dict | None] = []
    problem = None
    if kind == "video" and not keys.get("youtube") and not keys.get("wikimedia"):
        return {"files": [None], "problem": NO_VIDEOS}
    early: dict[str, list[dict] | BaseException] = {}
    ranked: dict[str, list[dict]] = {}
    down = False   # these services are asked one at a time, so the rest would fail too
    if kind == "image" and not keys.get("wikimedia"):   # Wikimedia wants one question at a time
        qs = [q for q in dict.fromkeys(queries[:MOST_PHOTOS]) if q.strip() and not NOT_HERE.search(q)]
        if qs:
            early = dict(zip(qs, await asyncio.gather(*(_search(own, kind, q) for q in qs), return_exceptions=True)))
    for query in queries[:MOST_PHOTOS]:
        hits: list[dict] = []
        youtube = ""
        if not query.strip() or NOT_HERE.search(query):
            files.append(None)
            continue
        if kind == "video" and (key := keys.get("youtube")):
            try:
                hits = await _youtube(own, query, key)
            except UNREADABLE as e:
                youtube = f"YouTube couldn't be searched ({_why(e)}), "
                problem = youtube + ("and Wikimedia Commons has none" if keys.get("wikimedia") else "and Wikimedia Commons isn't set up")
        if not hits:
            try:
                got = early[query] if query in early else (_cache_get(_found, (kind, query.strip().lower())) or []) if down else await _search(own, kind, query)
                if isinstance(got, BaseException):
                    raise got
                hits = got
                if youtube and hits:
                    problem = f"{youtube}so this is from Wikimedia Commons"
            except UNREADABLE as e:
                problem, down = _why(e), True
        if kind == "image" and hits and ms.decide().photos and decide.available():
            q_key = query.strip().lower()
            if q_key not in ranked:
                try:
                    ranked[q_key] = await _pick_photos(own, query, hits)
                except decide.DecisionFailed as e:
                    problem = str(e)
                    ranked[q_key] = hits
            hits = ranked[q_key]
        used = {f["page"] for f in files if f}
        best = next((h for h in hits if h["page"] not in used), None)
        files.append({k: v for k, v in best.items() if not k.startswith("_")} if best else None)
    return {"files": files + [None] * (min(len(queries), MOST_PHOTOS) - len(files)), "problem": problem}


router = APIRouter()
fetcher: Callable[[], Awaitable[httpx.AsyncClient]] | None = None   # swapped out in tests
PASSED = ("content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified")


def allowed(url: str) -> httpx.URL | None:
    """The address as it will be asked for, when it is one of ours. Read by the client itself, so nothing can read it another way."""
    try:
        read = httpx.URL(url)
    except (httpx.InvalidURL, ValueError):
        return None
    ours = read.scheme == "https" and read.netloc.decode() in HOSTS and not read.userinfo
    return read if ours and (read.host != "api.openverse.org" or re.fullmatch(r"/v1/images/[0-9a-f-]{36}/thumb/", read.path)) else None


async def _passed_on(res: httpx.Response, http: httpx.AsyncClient, most: int, close_http: bool = True):
    """The file, piece by piece. Everything is closed at the end, also when the page went away in the middle."""
    sent = 0
    try:
        async for piece in res.aiter_raw():
            sent += len(piece)
            if sent > most:
                raise RuntimeError("the file is larger than it should be")   # too late for an answer: the connection is cut
            yield piece
    finally:
        await res.aclose()
        if close_http:
            await http.aclose()


@router.get("/api/media", dependencies=[Depends(same_site)])
async def media(u: str, request: Request):
    """Hands on a photo, video or sound from one of the hosts above, so their servers never hear from the page."""
    close_http = fetcher is not None
    http = await fetcher() if fetcher else _client()
    wanted = {"Range": r} if (r := request.headers.get("range")) else {}
    res = None
    ready = False
    try:
        for _ in range(4):
            if not (url := allowed(u)):
                raise HTTPException(400, "Only files found by this app can be opened here.")
            contact = keys.get("wikimedia") if url.host.endswith(".wikimedia.org") else None
            res = await http.send(http.build_request("GET", url, headers={**wanted, "User-Agent": agent(contact)}), stream=True)
            if not res.is_redirect:
                break
            loc = res.headers.get("location")
            await res.aclose()
            if not loc:
                raise HTTPException(502, "The file could not be fetched.")
            u = urljoin(u, loc)
        if res is None or res.is_redirect:
            raise HTTPException(502, "The file could not be fetched.")
        kind = res.headers.get("content-type", "").split(";")[0].strip().lower()
        size = res.headers.get("content-length", "")
        total = res.headers.get("content-range", "").partition("/")[2].strip() if res.status_code == 206 else ""
        most = BIGGEST_IMAGE if kind.startswith("image/") else BIGGEST
        if res.status_code not in (200, 206):
            raise HTTPException(404 if res.status_code == 404 else 502, "The file could not be fetched.")
        if not TYPES.match(kind) or (size.isdigit() and int(size) > most) or (total.isdigit() and int(total) > most):
            raise HTTPException(415, "This is not a file that can be shown.")
        ready = True
    except httpx.HTTPError as e:
        raise HTTPException(502, "The file could not be fetched.") from e
    finally:
        if not ready:
            if res:
                await res.aclose()
            if close_http:
                await http.aclose()
    return StreamingResponse(_passed_on(res, http, most, close_http), res.status_code, headers={
        **{h: res.headers[h] for h in PASSED if h in res.headers}, "Cache-Control": "private, max-age=604800",
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox"})
