"""The HTTP app: the text path (app.text_api), the agent's routes (app.voice_api), settings, lookups and connectors,
and, after `npm run build` in web/, the built browser app itself."""
import mimetypes
import pathlib
from contextlib import asynccontextmanager

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from loguru import logger  # noqa: E402

from app import connectors, decide, hosted, media, model_settings, spec_writer, voice_api  # noqa: E402
from app.auth_proxy import router as auth_router  # noqa: E402
from app.chem import router as chem_router  # noqa: E402
from app.connectors_api import router as connectors_router  # noqa: E402
from app.decide import router as decide_router  # noqa: E402
from app.media import router as media_router  # noqa: E402
from app.memory import router as memory_router  # noqa: E402
from app.settings_api import router as settings_router  # noqa: E402
from app.text_api import router  # noqa: E402
from app.voice_api import router as voice_router, warm_up  # noqa: E402

for problem in [] if hosted.hosted() else model_settings.problems():   # online, settings are each person's own
    logger.warning(problem)


@asynccontextmanager
async def lifespan(_app):
    warm_up()
    try:
        yield
    finally:
        await connectors.close()
        await voice_api.close()
        await decide.close()
        await hosted.close()
        if media._shared is not None:
            c, media._shared = media._shared, None
            await c.aclose()
        if spec_writer._shared is not None:
            _, oa, _ = spec_writer._shared
            spec_writer._shared = None
            await oa.close()


app = FastAPI(lifespan=lifespan)


@app.exception_handler(model_settings.Unreadable)
async def unreadable(request: Request, e: model_settings.Unreadable) -> JSONResponse:
    logger.error(f"{e} ({e.__cause__!r})"[:500])
    return JSONResponse({"detail": str(e)}, 500)


@app.exception_handler(hosted.Refused)
async def refused(request: Request, e: hosted.Refused) -> JSONResponse:
    return JSONResponse({"detail": str(e)}, e.status)


app.add_middleware(hosted.SignedIn)
app.include_router(auth_router)
app.include_router(router)
app.include_router(media_router)
app.include_router(chem_router)
app.include_router(settings_router)
app.include_router(voice_router)
app.include_router(connectors_router)
app.include_router(memory_router)
app.include_router(decide_router)

DIST = pathlib.Path(__file__).resolve().parents[2] / "web" / "dist"


class Built(StaticFiles):
    """The built page. `npm run build` leaves a packed copy next to each file, and puts a hash of the content in the names under assets/."""

    async def get_response(self, path, scope):
        takes = next((v.decode() for k, v in scope["headers"] if k == b"accept-encoding"), "")
        encoding = next((e for e, end in PACKED.items() if e in takes and self.lookup_path(path + end)[1]), None)
        res = await super().get_response(path + PACKED.get(encoding, ""), scope)
        if encoding and res.status_code == 200:
            res.headers["Content-Encoding"] = encoding
            res.headers["Content-Type"] = mimetypes.guess_type(path)[0] or "application/octet-stream"
        res.headers["Vary"] = "Accept-Encoding"
        res.headers["Cache-Control"] = "public, max-age=31536000, immutable" if path.replace("\\", "/").startswith("assets/") and res.status_code < 400 else "no-cache"
        return res


PACKED = {"br": ".br", "gzip": ".gz"}
if DIST.is_dir():
    app.mount("/", Built(directory=DIST, html=True), name="web")
