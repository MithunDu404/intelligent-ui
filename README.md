# Intelligent UI

Give any text task, or a voice assistant, a visual answer: a chart, table, diagram, map, formula or a small interactive widget that appears next to the reply and fills in as it streams.

![Intelligent UI in light mode](docs/screenshots/light.png)

It follows the architecture from the "Intelligent UI on any stack" report: Python with Pipecat for voice and the agent, TypeScript with React for the UI, one shared JSON Schema between them, a `show_visual` tool, a component registry for trusted visuals, and a sandboxed iframe for model-written widgets.

```
 text box ──POST /api/visualize──┐                     ┌── SSE: ui.render / ui.patch ──> browser
                                 ├─ router ─ spec writer (OpenRouter LLM, structured output)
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
| `server/app/spec_writer.py` | Writes the spec. `OpenRouterSpecWriter` calls any OpenRouter model with structured outputs so every chunk is a prefix of valid JSON (and falls back to plain JSON mode for models without it); `demo_write_spec` streams canned specs with no key. Also an LLM classifier for text the rules can't place. |
| `server/app/text_api.py` | `POST /api/visualize`: any text in, a stream of envelopes out (Server-Sent Events). |
| `server/app/model_settings.py`, `settings_api.py` | Which OpenRouter model writes the visuals and which one you talk to, our recommended picks, and the `/api/settings` and `/api/models` endpoints behind the Settings page. |
| `server/app/ui_bridge.py` | Pipecat side: the `show_visual` tool and the frame processor that sends spec patches to the browser over RTVI. |
| `server/bot.py` | The voice bot: Deepgram speech-to-text, an OpenRouter LLM with the `show_visual` tool, Cartesia or Sarvam text-to-speech, Silero VAD, WebRTC. |
| `server/app/api.py` | Serves large envelopes by reference, scoped to the session that made them. |
| `server/app/vega.py` | Server-side Vega-Lite rendering to SVG or PNG (for email, PDF, previews). |
| `web/src/store.ts` | `VisualStore`: applies patches in order, marks a visual stale on a gap and asks for a snapshot. |
| `web/src/registry.tsx` | Component registry with lazy loading, schema validation and an error boundary. |
| `web/src/SandboxFrame.tsx`, `sandbox-doc.ts` | Tier 2 sandbox: `sandbox="allow-scripts"` only, strict CSP, `host.emit` bridge. |
| `web/src/text-client.ts`, `voice.ts` | The two ways visuals reach the store: text over SSE, voice over Pipecat's WebRTC client. |
| `web/src/App.tsx` | The page: composer with kind chips and examples, the voice panel, and the feed of visual cards. |
| `web/src/theme.ts`, `styles.css` | Light, dark and system themes (saved per browser), design tokens, and chart colours that follow the theme. |
| `web/src/voice-state.ts` | A small state machine for the voice panel: connecting, listening, hearing you, thinking, speaking. |
| `web/src/Skeleton.tsx` | Loading placeholders shaped like the visual that is coming (bars, a line, rows, a diagram). |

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

The LLM runs through [OpenRouter](https://openrouter.ai), so one OpenRouter key is all you need: copy `server/.env.example` to `server/.env` and set `OPENROUTER_API_KEY`. Without a key the server runs in **demo mode**: the whole pipeline works (routing, streaming patches, registry, sandbox), but every visual is a canned example. `GET /api/health` tells you which mode is on (`openrouter` or `demo`).

### 2. Web app

```bash
cd web
npm install
npm run dev                   # http://localhost:5173, proxies /api to port 8000
```

Type or paste any text, pick a kind hint or leave it on `auto`, and press **Show visual**. The example buttons cover every component, including the loan EMI widget that runs in the sandbox.

### The interface

- **Layout:** a sticky composer and voice panel on the left, visuals on the right. Below 880px it becomes one column and the examples scroll sideways.
- **Themes:** light, dark or follow the system, chosen in the top bar. Charts and diagrams redraw in the matching colours.
- **Streaming:** each card shows a skeleton shaped like the visual while it writes, a progress bar and the patch count, then fades the visual in. **Stop** cancels a request mid-stream.
- **Cards:** view the spec, copy it as JSON, or remove the card. Widgets size themselves to their content. Events a widget sends show under it.
- **States:** a health pill shows demo mode, the OpenRouter model or that the server is offline. Errors say what went wrong and offer **Try again**.
- **Voice:** an orb that shows connecting, listening, hearing you, thinking and speaking, with live audio levels and the running transcript.
- **Keyboard and accessibility:** `/` jumps to the text box and Ctrl or Cmd+Enter sends. A skip link, visible focus rings, labelled controls, live regions for status, scrollable tables with row headers, reduced-motion support and Windows high-contrast support.

| Dark | Mobile | While streaming |
| --- | --- | --- |
| ![Dark theme](docs/screenshots/dark.png) | ![Mobile layout](docs/screenshots/mobile.png) | ![A widget while it streams](docs/screenshots/streaming.png) |

The first version, for comparison: [before.png](docs/screenshots/before.png).

For a single-server setup, run `npm run build` in `web/`; the FastAPI app then serves `web/dist` at http://localhost:8000.

### Choosing models

Open **Settings** (the gear at the top right, or click the model name beside it). There are two choices, one for each part of the app:

- **Visuals:** the model that writes every chart, table, diagram, map, formula and widget.
- **Voice conversation:** the model you talk to on a call, which decides when to show a visual.

For each one you see what it uses now and where that came from, our picks with a badge and a one-line reason, and every model OpenRouter lists, with search, a filter for models that can do the job (structured outputs for visuals, tool calling for voice), sorting by price, name or context, and live prices. You can also type any model id, and set how much the model thinks before answering.

Our picks, read from OpenRouter on 12 Dec 2026:

| Badge | Model | Price per 1M tokens (in / out) | Why |
| --- | --- | --- | --- |
| Recommended | `anthropic/claude-haiku-5.5` | $0.10 / $0.50 | Reliable tool calls and valid specs at a low price. The default when nothing is chosen. |
| Cheapest | `z-ai/glm-5.3-flash` | $0.036 / $0.082 | About a quarter of Haiku's cost; quality depends on which provider serves it. |
| Fastest for voice | `openai/gpt-6-luna` | $0.10 / $0.50 | Quickest first word on a call, weaker at deciding when to show a visual. |
| Best quality | `anthropic/claude-sonnet-5.5` | $2.00 / $10.00 | Richest visuals and widgets, at about 20 times Haiku's cost. |

They come from OpenRouter's listings and its tool-calling test, not from live runs, so a few real requests with your own key are the real test.

Saving writes `server/settings.json` (git-ignored). Visuals switch from the next request and voice from the next call; no restart. The page wins over `OPENROUTER_MODEL` and `OPENROUTER_VOICE_MODEL` in `.env`, and **Reset to defaults** hands control back to them. Only the computer running the server can save, since a model change spends your OpenRouter credit; the key itself stays in `server/.env` and never reaches the browser. If OpenRouter's model list can't be fetched, the page shows our picks and still lets you type any id.

| Picking a model | Every OpenRouter model |
| --- | --- |
| ![Settings: our picks](docs/screenshots/settings.png) | ![Settings: the model list](docs/screenshots/settings-models.png) |

(The model list in the second screenshot is a small sample, because openrouter.ai was blocked where it was taken.)

### 3. Voice (optional)

```bash
cd server && . .venv/bin/activate
python bot.py                 # Pipecat dev runner on http://localhost:7860
```

Then press **Start voice** in the web app and allow the microphone. Ask something like "compare the three phone plans" and the bot calls `show_visual` while it talks. The bot needs `OPENROUTER_API_KEY` and `DEEPGRAM_API_KEY` in `server/.env`, plus keys for one text-to-speech provider:

- **Cartesia** (default): `CARTESIA_API_KEY` and `CARTESIA_VOICE_ID`.
- **Sarvam AI**: set `TTS_PROVIDER=sarvam` and `SARVAM_API_KEY`. It uses Sarvam's Bulbul v3 voices, which speak Indian English and Indian languages; set `SARVAM_LANGUAGE=bn-IN` for Bengali, `hi-IN` for Hindi and so on. Note that the LLM's replies need to be in that language too, so change the system prompt in `bot.py` if you switch away from English.

## Settings

All in `server/.env` (copy from `.env.example`; `.env` is git-ignored, never commit it).

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | unset | Your OpenRouter key. Without it, the text path runs in demo mode. |
| `OPENROUTER_MODEL` | `anthropic/claude-haiku-5.5` | Model for the visuals, used only when the Settings page hasn't saved one. |
| `OPENROUTER_VOICE_MODEL` | `OPENROUTER_MODEL` | Model for voice calls, used only when the Settings page hasn't saved one. |
| `INTELLIGENT_UI_SETTINGS` | `server/settings.json` | Where the Settings page saves your model choices. |
| `INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS` | unset | Set to `1` to let other computers change models (for example behind your own login). |
| `INTELLIGENT_UI_DEMO` | unset | Set to `1` to force demo mode. |
| `DEEPGRAM_API_KEY` | unset | Voice bot only: speech-to-text. |
| `TTS_PROVIDER` | `cartesia` | Voice bot's text-to-speech: `cartesia` or `sarvam`. |
| `CARTESIA_API_KEY`, `CARTESIA_VOICE_ID` | unset | Needed when `TTS_PROVIDER=cartesia`. |
| `SARVAM_API_KEY` | unset | Needed when `TTS_PROVIDER=sarvam`. |
| `SARVAM_TTS_MODEL` | `bulbul:v3` | Sarvam model. `bulbul:v4-flash` is lower latency but has its own speaker names. |
| `SARVAM_VOICE` | `shubh` | Sarvam speaker, such as `shubh`, `ritu`, `priya`, `rahul` or `kavya`. |
| `SARVAM_LANGUAGE` | `en-IN` | `en-IN`, `bn-IN`, `hi-IN`, `ta-IN`, `te-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `gu-IN`, `pa-IN` or `od-IN`. |

Spec requests ask OpenRouter for strict `json_schema` output and set `provider.require_parameters` so they only go to providers that support it. If your model has no such provider, the writer retries once in `json_object` mode with the schema in the prompt; the browser validates every spec either way.

## Tests

```bash
cd server && python -m pytest -q          # 77 tests
cd web && npm run build && npm test       # type check + 31 tests
```

What the tests cover: schema strictness for every component and the widget, patch streaming that rebuilds the exact spec, gap and bad-patch recovery in the store, by-reference envelopes scoped per session, the text endpoint end to end in demo mode, the OpenRouter writer's request (model setting, strict JSON schema, provider routing) against a mocked chat-completions stream, the JSON-mode fallback, cut-off handling, the Pipecat bridge (tool answers first, then streams; snapshots; barge-in safety), the voice pipeline building with `show_visual` registered, choosing Cartesia or Sarvam text-to-speech from settings, server-side SVG/PNG rendering, Mermaid syntax checks, KaTeX rendering, that widget HTML only ever lands in the sandboxed iframe, and model choice: where each role's model comes from, the settings API (validation, local-only saves, no key in responses), the trimmed and marked model list with its offline fallback, the writer and voice bot picking up a saved model and thinking level, and the Settings page's search, filters and picker.

`web/test/sandbox.spec.mjs` is a real-browser escape test for the sandbox (cookies, storage, parent DOM, network, top navigation). It needs Chromium: `npx playwright install chromium && npm run test:sandbox`, or point it at an existing build with `CHROMIUM_PATH=/path/to/chrome npm run test:sandbox`. It passes: every escape is blocked and `host.emit` still reaches the page.

## What has not been run yet

- **Real OpenRouter calls.** The writer and classifier are tested against a mocked OpenRouter stream, not the live API, because openrouter.ai wasn't reachable from where this was built. The first run with your key is the real check, including whether our recommended models behave as their listings suggest.
- **The live model list and thinking settings.** The Settings page was tested with a sample list, because OpenRouter's model list couldn't be fetched from here. How each model treats the thinking setting (`reasoning` sent as `enabled: false`, or `effort: none` for OpenAI models) is from OpenRouter's documented parameter, not seen live.
- **The voice bot end to end.** The pipeline is built in tests, but a live call needs the OpenRouter and Deepgram keys, a Cartesia or Sarvam key, a microphone and a browser. Sarvam's voice and language defaults come from Pipecat 1.18's Sarvam service; Sarvam's own docs weren't reachable from where this was built.
- **Map tiles** load from `tile.openstreetmap.org`; they were blocked where the screenshots were taken, so maps show grey there. Follow its usage policy, or point `MapView.tsx` at your own tile server for production.

## Where to take it next

- Swap the in-memory envelope store in `app/api.py` for Redis with a TTL, and the bearer check for real tokens.
- Give the voice bot data tools (search, your own APIs) and pass their result ids as `data_refs`.
- Add components: each one is a Pydantic model in `server/schemas/components.py`, a rule in `app/router.py`, a view in `web/src/components/`, and a line in `web/src/registry.tsx`. Run `python -m schemas.export ../schemas` and `npm run gen-types` after changing a model.
