# Intelligent UI

Give any text task, or a voice assistant, a visual answer: a chart, table, diagram, map, formula or a small interactive widget that appears next to the reply and fills in as it streams.

It follows the architecture from the "Intelligent UI on any stack" report: Python with Pipecat for voice and the agent, TypeScript with React for the UI, one shared JSON Schema between them, a `show_visual` tool, a component registry for trusted visuals, and a sandboxed iframe for model-written widgets.

```
 text box ──POST /api/visualize──┐                     ┌── SSE: ui.render / ui.patch ──> browser
                                 ├─ router ─ spec writer (Claude, structured output)
 voice ──Pipecat bot─show_visual─┘                     └── RTVI server messages ─────> browser
                                                                                         │
                         VisualStore (seq-ordered JSON patches, resync on gaps)          │
                         ├─ Tier 1: schema-checked registry (ECharts, Mermaid, KaTeX, Leaflet, table)
                         └─ Tier 2: widget HTML in a sandboxed iframe (opaque origin, CSP, no network)
```

## What is in here

| Path | What it does |
| --- | --- |
| `schemas/visual_spec.schema.json` | The shared schema, generated from the Pydantic models. Both sides validate against it. |
| `server/schemas/` | Pydantic component models, strict-mode checker, and `PatchStreamer`, which turns a growing JSON string into numbered RFC 6902 patches. |
| `server/app/router.py` | Rules router that picks a component before any model runs. |
| `server/app/spec_writer.py` | Writes the spec. `ClaudeSpecWriter` uses Claude with structured outputs so every chunk is a prefix of valid JSON; `demo_write_spec` streams canned specs with no key. Also an LLM classifier for text the rules can't place. |
| `server/app/text_api.py` | `POST /api/visualize`: any text in, a stream of envelopes out (Server-Sent Events). |
| `server/app/ui_bridge.py` | Pipecat side: the `show_visual` tool and the frame processor that sends spec patches to the browser over RTVI. |
| `server/bot.py` | The voice bot: Deepgram speech-to-text, Claude, Cartesia text-to-speech, Silero VAD, WebRTC. |
| `server/app/api.py` | Serves large envelopes by reference, scoped to the session that made them. |
| `server/app/vega.py` | Server-side Vega-Lite rendering to SVG or PNG (for email, PDF, previews). |
| `web/src/store.ts` | `VisualStore`: applies patches in order, marks a visual stale on a gap and asks for a snapshot. |
| `web/src/registry.tsx` | Component registry with lazy loading, schema validation and an error boundary. |
| `web/src/SandboxFrame.tsx`, `sandbox-doc.ts` | Tier 2 sandbox: `sandbox="allow-scripts"` only, strict CSP, `host.emit` bridge. |
| `web/src/text-client.ts`, `voice.ts` | The two ways visuals reach the store: text over SSE, voice over Pipecat's WebRTC client. |
| `web/src/App.tsx` | The page: a text box with kind hints and examples, a Start voice button, and the stream of visuals. |

## Run it

You need Python 3.13 and Node 22.

### 1. Server

```bash
cd server
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # then fill in what you have (see below)
uvicorn app.main:app --reload --port 8000
```

With no Anthropic credentials the server runs in **demo mode**: the whole pipeline works (routing, streaming patches, registry, sandbox), but every visual is a canned example. To get real visuals from your own text, either run `ant auth login` once (Claude Console sign-in, no key to copy), or put `ANTHROPIC_API_KEY` in `server/.env`. `GET /api/health` tells you which mode is on.

### 2. Web app

```bash
cd web
npm install
npm run dev                   # http://localhost:5173, proxies /api to port 8000
```

Type or paste any text, pick a kind hint or leave it on `auto`, and press **Show visual**. The example buttons cover every component, including the loan EMI widget that runs in the sandbox.

For a single-server setup, run `npm run build` in `web/`; the FastAPI app then serves `web/dist` at http://localhost:8000.

### 3. Voice (optional)

```bash
cd server && . .venv/bin/activate
python bot.py                 # Pipecat dev runner on http://localhost:7860
```

Then press **Start voice** in the web app and allow the microphone. Ask something like "compare the three phone plans" and the bot calls `show_visual` while it talks. The bot needs `ANTHROPIC_API_KEY`, `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY` and `CARTESIA_VOICE_ID` in `server/.env`.

## Settings

All in `server/.env` (copy from `.env.example`; `.env` is git-ignored, never commit it).

| Variable | Default | Meaning |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | unset | Claude credentials. `ant auth login` works too for the text path. |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Model for spec writing and the voice bot. |
| `CLAUDE_SPEC_EFFORT` | `low` | Effort for spec writing. Specs are short, so low keeps visuals fast. |
| `INTELLIGENT_UI_DEMO` | unset | Set to `1` to force demo mode. |
| `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY`, `CARTESIA_VOICE_ID` | unset | Voice bot only. |

Spec requests turn on Anthropic's server-side fallback (`fallbacks: "default"`): if a safety classifier declines, the API retries on a fallback model in the same call. Remove it in `ClaudeSpecWriter(fallbacks=False)` if you don't want that.

## Tests

```bash
cd server && python -m pytest -q          # 51 tests
cd web && npm run build && npm test       # type check + 17 tests
```

What the tests cover: schema strictness for every component and the widget, patch streaming that rebuilds the exact spec, gap and bad-patch recovery in the store, by-reference envelopes scoped per session, the text endpoint end to end in demo mode, the Claude writer's request (structured output, effort, fallbacks) against a mocked API stream, refusal handling, the Pipecat bridge (tool answers first, then streams; snapshots; barge-in safety), the voice pipeline building with `show_visual` registered, server-side SVG/PNG rendering, Mermaid syntax checks, KaTeX rendering, and that widget HTML only ever lands in the sandboxed iframe.

`web/test/sandbox.spec.mjs` is a real-browser escape test for the sandbox (cookies, storage, parent DOM, network, top navigation). It needs Chromium: `npx playwright install chromium && npm run test:sandbox`.

## What has not been run yet

- **Real Claude calls.** The Claude writer and classifier are tested against a mocked API stream, not the live API. The first run with your key is the real check.
- **The voice bot end to end.** The pipeline is built in tests, but a live call needs the Deepgram, Cartesia and Anthropic keys, a microphone and a browser.
- **The app in a browser and the sandbox escape test.** The app type-checks, builds and its pieces are tested in Node, but no browser was available when this was built.
- **Map tiles** load from `tile.openstreetmap.org`; follow its usage policy, or point `MapView.tsx` at your own tile server for production.

## Where to take it next

- Swap the in-memory envelope store in `app/api.py` for Redis with a TTL, and the bearer check for real tokens.
- Give the voice bot data tools (search, your own APIs) and pass their result ids as `data_refs`.
- Add components: each one is a Pydantic model in `server/schemas/components.py`, a rule in `app/router.py`, a view in `web/src/components/`, and a line in `web/src/registry.tsx`. Run `python -m schemas.export ../schemas` and `npm run gen-types` after changing a model.
