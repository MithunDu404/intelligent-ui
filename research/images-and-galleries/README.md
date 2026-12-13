# Images and galleries

**Priority: 7. Effort: M. Libraries: none on the client (plain `<img>` and CSS grid). Server: `httpx` (already a Pipecat dependency) to call the Wikimedia Commons API and the Openverse API.**

## Summary

Real photos help with "what does a pangolin look like", "show me the Hagia Sophia", "what is a cumulonimbus cloud". Today the app can only draw; it has no way to show a real picture, and the main page has no image component.

The model must never write an image URL. It will invent addresses that 404 or, worse, point at an untrusted host that sees every user's IP address and can serve anything. Instead:

1. The model writes **search queries** and a caption.
2. The server searches openly licensed image sources, picks results, and records the licence and author.
3. The browser shows the images from the app's own origin (through a server proxy), with attribution under each.

## Sources

| Source | What it is | Licence data | Notes |
| --- | --- | --- | --- |
| **Wikimedia Commons** (`https://commons.wikimedia.org/w/api.php`) | 100M+ freely licensed media files | per file in `extmetadata` (`LicenseShortName`, `LicenseUrl`, `Artist`, `Credit`) | No key. Wikimedia's API etiquette asks for a descriptive `User-Agent` with contact details and serial (not parallel) requests. |
| **Openverse** (`https://api.openverse.org/v1/images/`) | WordPress-run search over ~800M openly licensed images, Commons and Flickr among them | `license`, `license_version`, `license_url`, `creator`, `attribution` fields | Anonymous use allowed with lower rate limits; register an app for a token for higher limits. |
| Wikipedia page image (`prop=pageimages`) | the lead image of a Wikipedia article | through Commons | Good for named things ("the Eiffel Tower"): search the article, take its lead image. |

Start with Commons plus the Wikipedia lead image; add Openverse when Commons results are thin. Both are free, need no contract, and return licence data with each file.

Commons query used by the server (one call returns titles, thumbnail URLs and licence metadata):

```
GET https://commons.wikimedia.org/w/api.php
  ?action=query&format=json&formatversion=2
  &generator=search&gsrnamespace=6&gsrsearch=<query> filetype:bitmap&gsrlimit=8
  &prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=800
```

`gsrnamespace=6` limits to the File namespace; `iiurlwidth=800` makes Commons return a pre-scaled `thumburl`. Use `thumburl`, never the full original (which can be 50 MB). Read `extmetadata.LicenseShortName.value`, `LicenseUrl.value` and `Artist.value`. `Artist` is HTML: strip tags server-side and keep plain text.

## Schema

```python
class ImageQuery(Strict):
    query: str          # what to search for, in English, 2 to 6 words
    caption: str        # what the user should notice in this image

class ImageGallery(Strict):
    component: Literal["image_gallery"]
    title: str
    images: list[ImageQuery]          # 1 to 6
    layout: Literal["single", "row", "grid"]
```

The server adds the resolved images in a patch after it searches (same pattern as the routes in `research/map-routes-areas/`):

```python
class ResolvedImage(Strict):
    query: str
    src: str | None             # "/api/img/<id>", app-origin proxy URL; null = nothing found
    width: int | None
    height: int | None
    alt: str
    caption: str
    author: str | None
    licence: str | None         # e.g. "CC BY-SA 4.0"
    licence_url: str | None
    source_page: str | None     # the file's Commons page, for the "source" link
```

`resolved: list[ResolvedImage] | null` lives on the spec but is not part of the model's JSON schema; mark it server-only (exclude it from the schema the writer sees, include it in the one the browser validates).

## Server (`server/app/images.py`)

- `async def resolve_images(spec) -> list[ResolvedImage]`: for each query, search Commons (then Openverse if empty), take the first result whose MIME type is `image/jpeg`, `image/png` or `image/webp`, whose licence is one of an allowlist (`CC0`, `Public domain`, `CC BY`, `CC BY-SA`, all versions), and whose width is at least 400 px. Drop non-commercial and no-derivatives licences unless you decide otherwise; they are fine to display but complicate reuse.
- Run queries serially per Wikimedia's etiquette; cache results by query for 7 days in a small SQLite or on-disk JSON cache.
- Proxy: `GET /api/img/{id}` streams the cached `thumburl` with `Cache-Control: public, max-age=604800`, after checking the upstream host is `upload.wikimedia.org` or an Openverse-listed host. The browser never contacts the image host, so users' IP addresses stay private and the page CSP needs only `img-src 'self'`.
- Size cap: refuse upstream responses over 5 MB; check `Content-Type` starts with `image/`.
- Send the patch `{"op": "add", "path": "/resolved", "value": [...]}` once all queries resolve; if a query finds nothing, that slot gets `src: null` and the card shows "No free image found for '…'".

On the voice path the server already holds the spec when streaming finishes, so the resolve step runs in `VisualStreamProcessor` after the final patch, like the route lookup.

## Rendering (`web/src/components/ImageGalleryView.tsx`)

- While `resolved` is null: grey placeholders with the caption, in the chosen layout.
- `single`: one image, max height 420 px, `object-fit: contain`. `row`: horizontal scroll-snap strip. `grid`: CSS grid, `repeat(auto-fill, minmax(180px, 1fr))`.
- Each image: `<img loading="lazy" decoding="async" alt=... width=... height=...>` (width and height avoid layout jumps), caption, and a small line "Photo: {author}, {licence}" with the licence linked to `licence_url` and "source" linked to `source_page`, both `rel="noopener noreferrer" target="_blank"`. CC BY and CC BY-SA require this attribution; showing it on every image is the simplest way to comply.
- Click to open a lightbox (a `<dialog>` element, Escape to close).

## Writer guidance

```
For image_gallery, write search queries, never URLs. Queries are short and concrete,
like "pangolin", "Hagia Sophia interior", "cumulonimbus cloud". Use one image for a single
named thing, up to 6 for comparisons. Never ask for images of private people.
```

## Router

```python
("image", re.compile(r"\b(what does .+ look like|show me (a |an |the )?(picture|photo|image)s?|pictures? of|photos? of|images? of)\b", re.I), "image_gallery"),
```

Kind hint `image` maps to `image_gallery` (see `research/voice-routing/`).

## Security and policy

- The model never controls a URL; the server only fetches from two known APIs and their media hosts.
- Licences: keep the allowlist, always show attribution, and store the licence alongside the cached file.
- Content: Commons and Openverse include some explicit or disturbing images. Set Openverse's `mature=false` (the default excludes mature content) and drop Commons files in categories that the server flags; keep a short blocklist of terms in queries. Accept that a determined user can still find something unpleasant on Commons and add a "report image" link if this goes to the public.
- No people searches: reject queries that look like a private person's name (two capitalised words, not in Wikipedia). Public figures are fine through the Wikipedia lead image.

## Effort

| Step | Effort |
| --- | --- |
| Schema with server-only `resolved` field and export changes | S |
| `images.py` search, licence filter, cache, proxy route | M |
| Gallery view, lightbox, attribution | S |
| Voice path hook and tests with recorded API responses (no live calls in CI) | S |

## Acceptance criteria

- "What does a pangolin look like" shows at least one photo with author and licence under it.
- The browser's network tab shows image requests only to the app's own origin.
- A query with no results shows the "No free image found" placeholder, not a broken image.
- CI tests use recorded JSON fixtures and pass offline.
- A spec with a hand-written `resolved` array from the model is rejected (the writer's schema does not contain the field).
