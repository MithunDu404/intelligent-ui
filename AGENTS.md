# AGENTS.md

Text or speech in, an answer with a streamed visual out. FastAPI in `server/`, React in `web/`. See README.md.

## Commands

- Server (from `server/`, Python 3.12 or newer, venv in `.venv`): `python -m pytest -q`, `uvicorn app.main:app --reload --port 8000`
- Web (from `web/`): `npm run dev`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:sandbox` (needs Playwright's Chromium)
- Speed (from `web/`, after `npm run build`, with the server on the build in demo mode: launch config `perf`, port 8020): `node scripts/perf.mjs http://localhost:8020/ <label>`. `DIST=<folder>` serves another build through the same server, to compare two. Uses the computer's Chrome.
- After changing `server/schemas/components.py`: `python -m schemas.export` (from `server/`, writes `web/src/visual_spec.schema.json`), then `npm run gen-types` (from `web/`). `npm run build` rewrites `visual-spec.gen.ts` with LF endings: with no schema change, `git checkout` it

## Gotchas

- Server packages are listed once, in the root `requirements.txt` (Vercel installs it); `server/requirements.txt` adds uvicorn.
- A field added to an existing component needs a Pydantic default, or chats saved before it won't open. The model must still fill every field (`to_strict(..., for_model=True)`); one marked `SERVER` is left out for the model and filled by `server/app/lookups.py`.
- A new chart is described once in `web/src/kinds.ts`. Picking, editing, copying, comparing and the table all work from that. Why its numbers can't be drawn is said in `problemOf` there, for the chart and the editor alike.
- What the schema can't say about a finished visual (a list that must not be empty, a place on the earth, numbers that can't be drawn) goes in `server/schemas/check.py`, in step with `problemOf`; the model is asked once more with that reason.
- Throw `CannotDraw` (with words for the user) when numbers can't be drawn that way. Never draw something wrong.
- A visual the app lays out itself draws into an `<svg className="picture">`; saving as an image looks for that class. A colour key beside it is found by its class in `keyOf` (`save-image.ts`).
- A kind made of rows is drawn from what the agent writes in `show_visual` (`web/src/rows.ts`), without the visual writer, unless `charts` in Settings is `visuals`. A new one needs its columns in `COLUMNS` and words for the model in `ROW_GUIDE`.
- The page checks visuals with `web/src/fits.ts`, our own small reading of the schema; `test/fits.test.ts` holds it against Ajv. It and `patches.ts` rely on specs never being changed in place.
- Every word of an answer renders `App`. What the sidebar and earlier replies get must stay the same object when nothing in it changed (`useSame`, `useSettled`, `merged`). The typed text is in `Draft`, not in state.
- The model never writes the address of a file. It writes search words; `server/app/media.py` finds the file and the page opens it through `/api/media` (`ours()` in `Credit.tsx`).
- Anything that plays calls `startsPlaying`/`stopsPlaying` (`web/src/playing.ts`), so the microphone is off meanwhile.
- Atoms and proteins come from `server/app/chem.py`, never from the model. Country shapes are in `web/src/world.json`, made by `web/scripts/make-world.mjs`.
- Opening a chat must not draw all of it at once: charts, and the kinds in `SLOW` (`registry.tsx`), wait until they are near the window or the page is idle (`useNear`, `web/src/near.ts`). A new kind that takes over ~10 ms to draw belongs in `SLOW`.
- A change in Settings goes through `keep(job, guess)` (`SettingsDialog.tsx`): it shows at once, is saved in turn, and goes back with the reason if it can't be saved.
- 3D goes through the one `WebGLRenderer` in `components/engine.ts`. A browser allows only about 16.
- SVG from the model goes through `cleanPart` and into an `<image>`, never into the page. Formulas go through `readFormula`.
- A kind that takes long to write belongs in `GROWS` (`web/src/validate.ts`), so its finished pieces show at once.
- Which model writes a kind is said in `ROLE_OF` (`server/app/model_settings.py`), by what a model finds hard in it. `simple` in `show_visual` sends a 3D scene of separate solids to a cheaper one.
- Some models can't stop thinking, and fall back to their own (often high) default when asked to. `fit` in `model_settings.py` keeps a choice to the levels a model takes.
- What the model is told about one kind goes in `server/app/guides.py`, not in the shared prompt.
- Google's Live API (Gemini Transcribe Live for hearing, Gemini Live for talking) is opened by the page with a one-use token minted in `server/app/gemini.py`, locked to the setup written there. Keep it in step with the kit's `gemini-transcribe.ts` and `gemini-live.ts`. A Live call runs the same tools; a yes still needs a button or the next turn.
- Gemini Decision (`server/app/decide.py`) only answers yes/no, a choice or a score. Each use is a switch under Settings, Quick choices, off by default; when one fails, say so, never fall back quietly.
- `voice-agent` is a packed copy in `web/vendor/`. Fix the kit in its own project, then repack (README, "Updating the voice agent"). `server/app/voice_api.py` mirrors its Node routes (`src/server/handler.ts`): keep them in step.
- Connected apps (MCP): `server/app/connectors.py` keeps and calls them, `web/src/connectors.ts` makes their tools, named `<app>__<tool>`. A tool's mode is set when it is first seen; never let a server loosen it. Its tests run real MCP servers.
- A tool call is one request: `look` keeps the protocol the app speaks and `Client` skips the library's own check of the answer. Only a read, or a call that can't have reached the app, is tried twice (`call`); a change whose answer was lost says that it may have been done. An answer that says it did nothing comes back `undone` (`_undone`) and counts as failed on the page.
- Change what is kept of connectors only through `cn.update`/`cn.change`: online they read the row again and redo the change when another request was faster (`hosted.keep`).
- "Added it" without a tool: `web/src/claims.ts` finds such words, the model is asked once more (the kit's `check`), and a reply that still changed nothing says so. New words for it go there, with a test for what must not match.
- Main never gets an app's tools: `Desk` (`web/src/channels.ts`) runs one agent per channel for it. A yes must come from a button or the user's next message, never from the model in the same reply (`answer`, `hand`). A message that is only a yes or no is acted on by `hear`, without the model.
- `talkIn` in `App.tsx` is the channel of the chat the agent is in; `channel` is the one on the page. Chats of a removed app show in Main.
- The server picks the conversation's model from the Settings page, whatever the page sends.
- Online mode is on when `NEON_DATA_URL` is set (`server/app/hosted.py`). Every `/api` request but `/api/auth/*` (Neon Auth, passed on by `auth_proxy.py`) and `/api/health` needs the page's Neon token; `/api/media` takes the sign-in cookie, since `<img>` sends no token. Keys come only from the page's `X-IUI-Keys` header, never `keys.json` or `.env`. Settings, connectors and memory go through `store.py`: files at home, the person's rows in Neon online, saved before the answer starts. The page is built online with `VITE_ONLINE=1` (`session.ts`, `SignIn.tsx`, `api-fetch.ts`); what it keeps in `localStorage` is named per account with `mine()` (`space.ts`). Online, an OAuth sign-in can't wait in memory: `_start_online` keeps its PKCE verifier and state in the connector (`pending`), and `finish_online` ends it on the callback, which `hosted.py` ties to the person through their Neon cookie.
- To test without keys or cost, point `OPENROUTER_BASE_URL` at a local stand-in, or set `INTELLIGENT_UI_DEMO=1`.
- A visual (`Item`) holds versions. It stands in the reply to the last question in `touched`, so changing one moves it down the chat (`placesOf` in `web/src/entries.ts`). `after` is how much of its reply was written before it.
- `TurnView` is memoized, so pass it nothing made afresh on each render: handlers go through `useSettled`.
- The kit forgets a chat that is reopened or edited. `systemFor` tells the model what was said before.
- Agent tools run between React renders, so read and change visuals through `itemsNow`/`setItems` in `App.tsx`, never the `items` state.
- History lives in the browser: one `localStorage` key per conversation (`iui-talk-<time>`). Saved answers get orders below zero, new ones start at 1 (`web/src/saved.ts`). Anything on an entry or visual that points at a question's order must be shifted in `renumber`.
- Colours and type: `docs/look.md`. Inside a visual `--page` is its sheet; `theme.ts` repeats the colours for the drawing libraries, so change both. The landing page (`web/public/welcome/`, plain files, at `/welcome/`) has its own look: four inks and two tints (`INK`, `shapes.js`; the same in `style.css`) and nothing else, no glow. Words are always page text above the canvases, never drawn in them, and no texture lies over them. In a chart `palette[0]` is the sun's orange and `soft` the dust (look.md, "Visuals: lit and dust"); a drawing's highlight is `accent`. The Stardust sky is `Sky.tsx`, behind `.app`: anything that paints `var(--page)` over the whole width hides it, so use glass (`color-mix` with `transparent` and a `backdrop-filter`). The logo is the Spark: `Wordmark` in `Logo.tsx`, and the icons in `web/public`, drawn by `node scripts/make-icons.mjs` (from `web/`, with the computer's Chrome).
- Landing page speed: shapes are made in `maker.js` (a worker, a new one goes in its `MAKES` or `LOOKS`), never on the page. `rehearse()` in `main.js` draws each scene once, unseen, at the start, so the graphics chip does not stop to prepare it in mid-scroll: a scene with a new kind of fill or glow belongs there. Inside a frame use `y`/`wasAt`, not `scrollY`. The wall paints its oldest pictures first, about 3 ms a frame (`makeWall`). Never put a colour or a long text that changes while scrolling in a custom property on `html`: every element restyles (`inked` in `main.js` is the list that follows the sky).
- Problems are shown with `Notice` (`Notice.tsx`, look.md rule 11). A failed visual's reason comes from `said()` in `server/app/text_api.py`: a provider's error becomes words there.
- Buttons are `IconButton` (`icons.tsx`), menus `Menu` (a bottom sheet on a phone, by CSS alone), copying `copyWords` (`copy.ts`: the clipboard API is missing on plain http). Rules in `docs/look.md`.
- Ambient motion must cost the main thread nothing. Never give many elements their own CSS animation, and never animate an `@property` value or run a `requestAnimationFrame` loop on the page: one main-thread frame makes Chrome restyle every animated element, every frame (this once took ~70% of a core while idle). The sky's haze, beams and motes and the start page's dust are drawn in a worker (`sky-paint.ts`, `sky.worker.ts`), the sky at 30 frames a second; the comet turns as a layer (`.comet`). Check with `scripts/perf.mjs`.
- Motion (`web/src/motion.ts`): anything marked `data-stay="key"` travels from its old place to its new one when the `when` string in `App.tsx` changes. New state that moves things on the page must be part of `when`.
- Bars and lines share `ChartView`. Give every axis option explicitly (also `null`), because updates are merged into the last one.
- A part of a visual is known by its name from `partsOf`, not its label: two rows called Delhi are "Delhi (1)" and "Delhi (2)".
