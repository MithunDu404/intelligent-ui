# Intelligent UI

Give any text task, or a voice assistant, a visual answer: a chart, table, diagram, map, formula, code or a small interactive widget that appears under the reply and fills in as it streams.

![Intelligent UI in light mode](docs/screenshots/light.png)

Typing and talking go to one agent, so follow-ups like "now make it a bar chart" work either way. It comes from the `voice-agent` kit, runs in the browser, and calls a `show_visual` tool. The server (Python, FastAPI) holds the keys and writes the visuals; the page (TypeScript, React) shows them through a component registry for trusted visuals and a sandboxed iframe for model-written widgets. One JSON Schema is shared between the two.

```
 typed text ─┐
             ├─ agent in the page (voice-agent kit) ── /api/voice-agent/* ──> OpenRouter, Deepgram, Sarvam
 microphone ─┘        │
                      └─ show_visual ── POST /api/visualize ── router ── spec writer (OpenRouter LLM, structured output)
                                                                                         │
                                                          SSE: ui.render / ui.patch ──> browser
                                                                                         │
                         VisualStore (seq-ordered JSON patches, resync on gaps)          │
                         ├─ Tier 1: schema-checked registry (ECharts, Mermaid, KaTeX, Leaflet, table)
                         └─ Tier 2: widget HTML in a sandboxed iframe (opaque origin, CSP, no network)
```

## What it can show

| | |
| --- | --- |
| Charts | Bars, grouped and stacked bars, lines, areas, pie, scatter and bubble, heat map, radar, gauge, funnel, flow (Sankey), tree map, box plot, price (candlestick) |
| Diagrams | Flowchart, sequence, class, state, database (ER), journey, Gantt, 2 by 2, git, mind map, task board, packet |
| Maps | Pins with notes, real road routes with distance and time, flight paths, lines and areas |
| Pictures | Drawings with their parts named, and animations that go step by step, with play, pause and a slider |
| Maths | Graphs of functions with sliders, tangents and areas, and geometry figures you can drag |
| Timelines | From minutes to billions of years, with lanes and things that lasted |
| Photos, video, sound | Free photos and recordings found by name, with who made them; videos from YouTube or Wikimedia; notes and chords the page plays itself |
| Networks | Who or what is linked to whom, with groups, labels and arrows |
| 3D | Solids, orbits, vectors and surfaces to turn around |
| Globe | The Earth to turn: places, flights and voyages, countries coloured by a number |
| Molecules | Structural formulas and 3D shapes from PubChem, proteins and DNA from the Protein Data Bank |
| Sheet music | Scales, chords and old tunes, played in the page with the notes lit up |
| The rest | Tables, formulas, code with coloured words and notes, and small interactive widgets |

![Some of the visuals](docs/screenshots/visuals.png)
![Drawings, animation, graphs, geometry and timelines](docs/screenshots/visuals-2.png)
![Photos, sound, networks and 3D](docs/screenshots/visuals-3.png)
![Globe, molecules and sheet music](docs/screenshots/visuals-4.png)

How these were chosen is in [docs/visuals-plan.md](docs/visuals-plan.md).

## What is in here

| Path | What it does |
| --- | --- |
| `schemas/visual_spec.schema.json` | The shared schema, generated from the Pydantic models. Both sides validate against it. |
| `server/schemas/` | Pydantic component models, strict-mode checker, and `PatchStreamer`, which turns a growing JSON string into numbered RFC 6902 patches. |
| `server/app/router.py` | Rules router that picks a component before any model runs. |
| `server/app/spec_writer.py` | Writes the spec. `OpenRouterSpecWriter` calls any OpenRouter model with structured outputs so every chunk is a prefix of valid JSON (and falls back to plain JSON mode for models without it); `demo_write_spec` streams canned specs with no key. Also an LLM classifier for text the rules can't place. |
| `server/app/guides.py` | What the model is told about writing one kind of visual, with an example for each type of diagram. Only the guide for that kind is sent. |
| `server/app/lookups.py`, `geo.py` | What a visual needs from outside: the model writes place names, the server finds the places and the road between them. |
| `server/app/media.py` | The same for photos, sounds and videos: the model writes what to look for, never an address. `/api/media` hands the files on from a short list of hosts, so the page never talks to them itself. |
| `server/app/chem.py` | Molecules by name from PubChem, and proteins and DNA from the Protein Data Bank. The model never writes atoms. `/api/structure` gives the page a protein as points for a ribbon. |
| `server/app/connectors.py`, `connectors_api.py` | Connectors: apps the agent can use through their MCP servers. Keeps their addresses, keys and sign-ins, and runs their tools. |
| `server/app/memory.py` | What the agent remembers between chats: short notes, for one channel or for all. |
| `server/app/text_api.py` | `POST /api/visualize`: any text in, a stream of envelopes out (Server-Sent Events). |
| `server/app/model_settings.py`, `settings_api.py` | Which OpenRouter model writes the visuals and which one you talk to, our recommended picks, and the `/api/settings` and `/api/models` endpoints behind the Settings page. |
| `server/app/ui_bridge.py` | Pipecat side: the `show_visual` tool and the frame processor that sends spec patches to the browser over RTVI. |
| `server/bot.py` | The voice bot: Deepgram speech-to-text, an OpenRouter LLM with the `show_visual` tool, Cartesia or Sarvam text-to-speech, Silero VAD, WebRTC. |
| `server/app/api.py` | Serves large envelopes by reference, scoped to the session that made them. |
| `server/schemas/check.py` | Checks a finished visual before it counts as done. One that is cut off, empty or off the map is asked for once more, with the reason. |
| `server/app/spending.py` | What the services have cost since the server started, the budget, and how many requests a minute one visitor may make. |
| `server/app/voice_api.py` | The agent's four routes: chat, a short-lived Deepgram token, speech, and status. The keys stay here. |
| `web/src/agent.ts` | The agent's instructions, its `show_visual` tool, and what it is told about the visuals in the chat. |
| `web/src/Turn.tsx`, `Figure.tsx`, `Chats.tsx` | One message and its reply, the frame around each visual, and the sidebar. |
| `web/src/use-scroll.ts`, `search.ts`, `CompareWith.tsx` | Keeping the page on the message you asked, searching the chats, and choosing a second visual. |
| `web/src/edit-spec.ts`, `DataEditor.tsx` | Changes the app makes to a visual itself (leave out, highlight, sort, edit data), without the AI. |
| `web/src/check-numbers.ts` | Compares the numbers in a visual with the ones you gave. |
| `web/src/pick.ts`, `PickList.tsx`, `PickBar.tsx` | Picking parts of a visual, and what can be done with them. |
| `web/src/attach.ts` | Files and long pasted text that go along with a question. |
| `web/src/saved.ts` | Keeps each conversation in the browser's storage, one key each, safe with two tabs open. |
| `web/src/save-image.ts`, `fonts.ts` | Turns a chart or diagram into a PNG with its title, source and font. |
| `web/src/Composer.tsx`, `VoiceLine.tsx` | The text box with the microphone, and the line that moves with your voice and the agent's. |
| `web/src/entries.ts` | The messages, the visuals in each reply, and where a changed visual moves to. |
| `web/vendor/` | The packed `voice-agent` kit (see "Updating the voice agent"). |
| `web/src/store.ts` | `VisualStore`: applies patches in order, marks a visual stale on a gap and asks for a snapshot. |
| `web/src/registry.tsx` | Component registry with lazy loading, schema validation and an error boundary. |
| `web/src/SandboxFrame.tsx`, `sandbox-doc.ts` | Tier 2 sandbox: `sandbox="allow-scripts"` only, strict CSP, `host.emit` bridge. |
| `web/src/text-client.ts`, `voice.ts` | The two ways visuals reach the store: text over SSE, voice over Pipecat's WebRTC client. |
| `web/src/App.tsx` | The page: first screen, the current answer, keyboard shortcuts, and starting over. |
| `web/src/theme.ts`, `styles.css` | Light, dark and system themes (saved per browser), design tokens, and chart colours that follow the theme. |
| `web/src/voice-state.ts` | A small state machine for the voice panel: connecting, listening, hearing you, thinking, speaking. |
| `web/src/Skeleton.tsx`, `Ripple.tsx` | Holds the space for a visual that is still being written, on the line that becomes its axis. |
| `web/src/motion.ts`, `Before.tsx`, `use-ink.ts` | Motion: whatever is still there after a change travels to its new place, and new words dry to ink. |
| `web/src/components/ChartView.tsx`, `fold.ts` | Bars and lines in one chart, so one turns into the other. |
| `web/src/kinds.ts`, `components/MoreChart.tsx`, `components/charts/` | Every other chart. `kinds.ts` says what its parts are, which is all that picking, editing, copying and the table need; `charts/` has how each is drawn. |
| `components/Stage.tsx`, `picture.ts`, `scene.ts` | Drawings and animations. The model writes each part as SVG, which is cleaned and only ever shown as an image, where nothing in it can run. The app writes the names around it. An animation is worked out for any moment from its steps. |
| `web/src/formula.ts`, `components/PlotView.tsx`, `GeometryView.tsx` | Graphs and geometry on a shared plane (`Plane.tsx`, `plane-math.ts`). Formulas are read by a small parser and never run as code. |
| `web/src/when.ts`, `components/TimelineView.tsx`, `timeline-layout.ts` | Reading dates of any age, and placing events so that none covers another. |
| `components/PhotosView.tsx`, `VideoView.tsx`, `SoundView.tsx`, `sound.ts`, `web/src/playing.ts` | Photos with their credits, a player that asks nothing of YouTube until you press play, and tones worked out in the page. One clip plays at a time, and the microphone is off while it does. |
| `components/NetworkView.tsx`, `network-layout.ts` | Networks, laid out so that no name covers another. |
| `components/GlobeView.tsx`, `globe.ts`, `web/src/world.json` | The globe, drawn on a plain canvas. `web/scripts/make-world.mjs` made the map from Natural Earth's file with India's view of the borders (public domain). |
| `components/MoleculeView.tsx`, `molecule.ts`, `MoleculeSpace.tsx`, `ribbon.ts` | Structural formulas, balls and sticks, and ribbons for proteins and DNA. |
| `components/ScoreView.tsx`, `score.ts`, `use-player.tsx` | Sheet music. abcjs engraves it; the sound is made in the page. |
| `components/Space.tsx`, `Scene3DView.tsx`, `solids.ts`, `engine.ts` | 3D with three.js. All views share one drawing engine, because a page may only have a few. |
| `web/src/CodeBlock.tsx`, `highlight.ts`, `components/CodeView.tsx` | Code in a reply and as a visual, coloured with Shiki. Only the language shown is loaded. |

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

The LLM runs through [OpenRouter](https://openrouter.ai), so one OpenRouter key is all you need: open the app and add it in **Settings**, under Keys. It works at once. (`OPENROUTER_API_KEY` in `server/.env` still works too.) Without a key the server runs in **demo mode**: the whole pipeline works (routing, streaming patches, registry, sandbox), but every visual is a canned example. `GET /api/health` tells you which mode is on (`openrouter` or `demo`).

### 2. Web app

```bash
cd web
npm install
npm run dev                   # http://localhost:5173, proxies /api to port 8000
```

Type or paste any text and press Enter. To get a certain kind of visual, say so ("as a table", "on a map").

### The interface

A chatbot that answers in words, with a visual, or with both. The page is described in [docs/chat-plan.md](docs/chat-plan.md), what you can do with a visual in [docs/ux-plan.md](docs/ux-plan.md), and the look in [docs/look.md](docs/look.md). What was wrong with the first versions is in [docs/ui-review.md](docs/ui-review.md) and [docs/ux-review.md](docs/ux-review.md), and what the last audit found in [docs/audit.md](docs/audit.md).

- **Words, a visual, or both:** "Why is the sky blue?" gets words, "How did signups do?" gets words and a chart, "Make an EMI calculator" gets just the calculator. The AI decides; the rules are in `SYSTEM_PROMPT` (`web/src/agent.ts`).
- **One scrolling chat:** your messages on the right, answers below them. A new question goes to the top of the window and the answer fills in under it. **Edit** replaces a message and what came after it, **Answer again** asks once more, and both can be undone.
- **Your chats** are in the sidebar (a drawer on a phone), with search inside messages, charts and file names. They are kept in this browser; nothing goes to the server until you ask. The AI is told what was said when you go on with an old one.
- **Point at it:** click or tap a bar, point, row, box or pin, and the next question is about it. **Only this**, **Leave out** and **Highlight** work at once. Pick two numbers to see the difference, more to see the total and the average.
- **Change it:** "make it a line chart" or "leave out July" moves the visual down to the new reply, changed. Every change is a version, with **Undo** and **Redo**. **Edit data** opens the numbers as a grid.
- **Give it a file:** add, drop or paste a .csv or a text, and ask about it. The visual is made from the whole file, up to 16,000 characters.
- **Compare** puts two visuals side by side, on one scale when they measure the same thing. **Compare with before** does it with an earlier version.
- **Each visual** says where its numbers came from, and the app itself counts the ones you didn't give. Charts switch between bars, lines and a table, and tables sort by column. **Copy** takes the data, **More** has Full screen, Largest first, Copy image, Save image (PNG), Save as CSV and Remove, and a visual that stopped early offers **Draw again**.
- **Voice:** the line by the text box moves with real sound levels: orange while it hears you, ink while it speaks, broken when muted. You can talk over it, mute, or keep typing.
- **Motion:** nothing blinks from one state to the next. Your words become the message, the waiting line becomes the axis, bars fold into a line, and a changed chart travels to the new reply. An old chat is simply there, and with reduced motion nothing moves. The plan is in [docs/motion-plan.md](docs/motion-plan.md).
- **Themes:** light, dark or match the device, in **Settings**. Charts, diagrams, maps and widgets follow.
- **Keyboard and accessibility:** Enter sends, Shift+Enter adds a line, the up arrow brings back your last question, `/` jumps to the text box, Esc stops the answer or drops what you picked. In a chart, arrow keys move between its parts and Enter picks one. Ctrl+Z undoes a change to the visual, and `?` lists the keys. Skip link, visible focus, live status for screen readers, reduced motion, and chart colours checked for colour blindness.

| Dark | Phone | Talking |
| --- | --- | --- |
| ![Dark theme](docs/screenshots/dark.png) | ![Phone layout](docs/screenshots/mobile.png) | ![The line moving while it listens](docs/screenshots/voice.png) |

Comparing two answers: [compare.png](docs/screenshots/compare.png). The first version, for comparison: [before.png](docs/screenshots/before.png).

For a single-server setup, run `npm run build` in `web/`; the FastAPI app then serves `web/dist` at http://localhost:8000.

### Choosing models

Open **Settings**, at the bottom of the sidebar, then **Models**. There is one model for each part of the app:

- **Chat:** answers you and decides when to show a visual. It also makes charts and tables along with the answer, which is fastest.

The visuals are in five groups, by how much is left to the model, easiest first:

| Group | What | What is hard about it |
| --- | --- | --- |
| **Basic** | Charts from files, photos, videos, sounds, formulas, code, molecules | Nothing: names and numbers, and the app does the rest |
| **Exact** | Maps, globe, flowcharts, networks, graphs, geometry, sheet music | The facts and the logic have to be right; the app lays them out |
| **Interactive** | Calculators, small games, 3D made of separate solids (planets, vectors) | Short code, which most models write well |
| **Drawings** | Labelled pictures | Every shape has to look right and be in its place, drawn without seeing it |
| **Animation and detailed 3D** | Engines, machines, bridges | The same, with parts that stay joined while they move, or meet in space |

The agent says whether a 3D scene is simple or detailed. A group without a model of its own uses that of another, which the page names. To have the basic model make all charts, change **Charts and tables**.

For each one you see our picks, with a badge and a one-line reason, and every model OpenRouter lists, with search, a filter for models that can do the job (structured outputs for visuals, tool calling for voice), sorting by price, name or context, and live prices. You can also type any model id, and set how much the model thinks before answering. Only the levels that model takes are offered; some can't stop thinking, and **Auto** is the model's own default, often a high one.

Our picks, read from OpenRouter on 12 Dec 2026:

| Badge | Model | Price per 1M tokens (in / out) | Why |
| --- | --- | --- | --- |
| Recommended for chat and the first three groups | `anthropic/claude-haiku-5.5` | $0.10 / $0.50 | Reliable tool calls and valid specs at a low price. The default when nothing is chosen. |
| Cheapest | `z-ai/glm-5.3-flash` | $0.036 / $0.082 | Low price; quality depends on which provider serves it. |
| Fastest for voice | `openai/gpt-6-luna` | $0.10 / $0.50 | Quickest first word on a call, weaker at deciding when to show a visual. |
| Recommended for drawings | `anthropic/claude-sonnet-5.5` | $2.00 / $10.00 | Accurate, believable drawings, at about 20 times Haiku's cost. |
| Recommended for animation and detailed 3D | `google/gemini-4-neon` | $3.00 / $15.00 | Parts stay joined when they move, at about 30 times Haiku's cost. Slow: up to a minute. |

They come from OpenRouter's listings, its tool-calling test and the Design Arena votes it shows (read on 14 Dec 2026), and from 13 live runs that day: Haiku got a calculator, a game and the solar system right but not a heart, Sonnet got the heart right, and of the three only Neon got a four-stroke engine right. One run each is little to go by, so a few real requests with your own key are the real test.

A choice is saved at once, in `server/settings.json` (git-ignored). They switch from the next question; no restart. The page wins over `OPENROUTER_MODEL` and `OPENROUTER_VOICE_MODEL` in `.env`, and **Use the defaults** hands control back to them. Only the computer running the server can save, since a model change spends your OpenRouter credit. If OpenRouter's model list can't be fetched, the page shows our picks and still lets you type any id.

| Picking a model | Every OpenRouter model |
| --- | --- |
| ![Settings: one model for each part](docs/screenshots/settings.png) | ![Settings: the model list](docs/screenshots/settings-models.png) |

### 3. Voice (optional)

Add a Deepgram key (hears you) and a Sarvam key (speaks the answers) in **Settings**, then press **Talk** and ask something like "compare the three phone plans". The microphone next to it only dictates into the text box, so you can correct it before sending. There is no second server to start. It understands and speaks English, Hindi and the two mixed.

Your voice goes from the browser straight to Deepgram, with a token that lasts 60 seconds. Only sound around speech is sent.

With a Google AI Studio key (free tier) there are two more choices under **Settings, Voice**:

- **Hearing: Gemini Transcribe Live** instead of Deepgram, for talking and dictating. It tells Hindi, English and the two mixed apart by itself.
- **Talking: Gemini Live**. One Google session hears you, answers with the same tools (visuals, apps, memory) and speaks, so OpenRouter, Deepgram and Sarvam are not used during a call. Pick its voice, language and how much it thinks. Typing outside a call still uses your OpenRouter model.

The page opens Google's socket itself with a one-use token the server makes, locked to the setup it wrote, so the key never leaves the server. On the free tier Google may use what is sent to improve its products.

**Settings, Quick choices** lets Gemini Decision (the same key) make small choices that would otherwise cost a model call or not be made at all: picking the visual when no rule fits, sending only the memory notes that matter for a question, putting the photo that best shows the thing first, and looking at a finished drawing to redraw it once when it is poor. Each is off until you turn it on; a failure is shown, never quietly replaced.

Text longer than 1,200 characters skips the agent and goes straight to the visual writer, as everything does in demo mode.

### On your phone

Open the app's address in the phone's browser and choose **Add to Home Screen**: it then opens like an app. Browsers allow the microphone, sharing a picture and copying one only over `https`, so a plain `http://192.168…` address can type but not talk. Chats are kept per browser, so the phone has its own. Keys and models can be changed only on the computer running the server.

### Connectors

**Connectors**, in **Settings**, lets the agent use any app that has an MCP server. Give it a name, the address of the server (it usually ends in `/mcp`) and a key if it needs one, then ask things like "what did I spend this week?" or "add 20 for tea", typed or spoken.

- **Key or sign-in.** A key goes along as `Authorization: Bearer …`, or in a header you name. An app that has its own sign-in (OAuth with automatic registration) shows a **Sign in** button, and the sign-in renews itself.
- **What a tool may do.** Tools the app marks as only reading run at once. All others ask first, with everything they would be given. You can change that for each tool, for all that a search finds, or switch it off.
- **For your own apps:** mark reading tools with `readOnlyHint`, describe each tool in a sentence or two, put what the agent should know in the server's `instructions` (2,000 characters are used), and keep answers under 3,800 characters, since longer ones are cut.
- Connectors are kept in `connectors.json`, outside Git, and work only on the computer running the server. What a tool finds is sent to your conversation model.
- Not supported: servers that start as a program instead of having an address (stdio), pictures in a tool's answer, and sign-ins that need an app to be registered by hand first.

### Your chats

Chats are kept in this browser only. The "…" beside one renames or deletes it. **Settings**, under **General**, saves a copy of all of them to a file and puts one back, here or in another browser.

### Channels and memory

Each connector gets a channel in the sidebar, with its own chats. The agent there has that app's tools. **Main** has none of them: it knows each channel in a line or two and hands it tasks (several at once when needed), so the tools and raw results of an app cost tokens only in its own channel. When a channel needs your yes, the question shows in Main. A channel's start page lists what it last did for Main.

**Memory** holds short notes that go along with every question: those for everywhere, and those of the channel you are in. The agent adds one when you ask it to or tell it something lasting, and shows that it did. You can read, add, change and forget them under **Memory**. They are kept in `memory.json`, outside Git, at most 60 in one place.

### The old voice bot

`server/bot.py` is the first version of voice, on Pipecat and WebRTC. The page no longer connects to it. It stays, with `server/app/ui_bridge.py` and `web/src/voice.ts`, `connect.ts` and `voice-state.ts`, until the new voice has been tried with real keys.

### Updating the voice agent

The kit is installed from a packed copy in `web/vendor/`, so a fresh clone and CI need nothing else. After changing the kit, run its `npm run build`, then from `web/`:

```bash
(cd <path to voice-agent> && npm pack --pack-destination <path to this repo>/web/vendor)
npm install ./vendor/voice-agent-0.1.0.tgz
```

## Settings

**Keys** can be added, changed and removed on the Settings page. Each one is checked with its own service before it is saved, without spending anything. They are kept as plain text in `server/keys.json` (git-ignored, like `.env`), win over `.env`, and are never sent back to the browser, which sees only the last four characters. Only the computer running the server can change them, at `localhost`.

Everything else is in `server/.env` (copy from `.env.example`; git-ignored, never commit it).

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | unset | Your OpenRouter key. Without it, the text path runs in demo mode. |
| `OPENROUTER_MODEL` | `anthropic/claude-haiku-5.5` | Model for the visuals, used only when the Settings page hasn't saved one. |
| `OPENROUTER_VOICE_MODEL` | `OPENROUTER_MODEL` | Model for the conversation, used only when the Settings page hasn't saved one. |
| `INTELLIGENT_UI_SETTINGS` | `server/settings.json` | Where the Settings page saves your model choices. `keys.json` is kept next to it. |
| `INTELLIGENT_UI_ALLOW_REMOTE_SETTINGS` | unset | Set to `1` to let other computers change keys and models (only behind your own login). |
| `INTELLIGENT_UI_HOSTS` | unset | Names the app may be opened under besides `localhost` and plain addresses, when a proxy on the same computer passes requests on. |
| `INTELLIGENT_UI_PER_MINUTE` | `60` | How many visuals, and how many answers, one visitor may ask for in a minute. `0` for no limit. |
| `INTELLIGENT_UI_DEMO` | unset | Set to `1` to force demo mode. |
| `DEEPGRAM_API_KEY` | unset | Hears you, unless Settings picks Gemini to hear. |
| `GEMINI_API_KEY` | unset | Google AI Studio: Gemini Transcribe Live, Gemini Live and Gemini Decision, each chosen in Settings. `GEMINI_BASE_URL` points it elsewhere. |
| `VOICE_AGENT_BUDGET_USD` | no limit | Stop the conversation after this much OpenRouter spend since the server started. Visuals are not counted. |
| `VOICE_AGENT_TTS_CHAR_LIMIT` | no limit | Stop speaking after this many characters since the server started. |
| `GEOCODER_URL`, `ROUTING_URL` | OpenStreetMap's free services | Where place names are looked up (Nominatim) and roads are found (OSRM). |
| `YOUTUBE_API_KEY` | unset | Finds videos on YouTube (YouTube Data API v3, free, about 100 searches a day). Can be added in Settings. |
| `WIKIMEDIA_CONTACT` | unset | Not a key: an email address, website or `User:Name`, which Wikimedia asks every program for. With it, videos can come from Wikimedia Commons. Can be added in Settings. |
| `OPENVERSE_URL`, `COMMONS_URL`, `YOUTUBE_SEARCH_URL` | the real services | Where photos, sounds and videos are looked up. |
| `PUBCHEM_URL`, `RCSB_FILES_URL`, `RCSB_SEARCH_URL`, `RCSB_ENTRY_URL` | the real services | Where molecules, proteins and DNA are looked up. |
| `LOOKUP_USER_AGENT` | `IntelligentUI/0.1` | The app name these services see. |
| `TTS_PROVIDER` | `cartesia` | Old voice bot only: its text-to-speech: `cartesia` or `sarvam`. |
| `CARTESIA_API_KEY`, `CARTESIA_VOICE_ID` | unset | Needed when `TTS_PROVIDER=cartesia`. |
| `SARVAM_API_KEY` | unset | Speaks the answers. Without it, answers to spoken questions are text only. |
| `SARVAM_TTS_MODEL` | `bulbul:v3` | Old voice bot only, like the next two. Sarvam model. `bulbul:v4-flash` is lower latency but has its own speaker names. |
| `SARVAM_VOICE` | `shubh` | Sarvam speaker, such as `shubh`, `ritu`, `priya`, `rahul` or `kavya`. |
| `SARVAM_LANGUAGE` | `en-IN` | `en-IN`, `bn-IN`, `hi-IN`, `ta-IN`, `te-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `gu-IN`, `pa-IN` or `od-IN`. |

Spec requests ask OpenRouter for strict `json_schema` output and set `provider.require_parameters` so they only go to providers that support it. If your model has no such provider, the writer retries once in `json_object` mode with the schema in the prompt; the browser validates every spec either way.

## Put it online (Vercel + Neon)

Online, everyone signs in (Neon Auth, email and password with a code by email) and brings their own API keys. The keys stay in their browser and go along with each request; the server never keeps them, and never uses its own `.env` keys. Settings, connected apps and memory notes are each person's own rows in Neon, read with their sign-in, so Neon's row rules keep people apart. Chats stay in the browser, under each account's own name. Without `NEON_DATA_URL` the server works as before, for one person on this computer.

1. Neon: a project with Auth on, then the Data API with "Use Neon Auth". Run `db/schema.sql` in its SQL Editor.
2. Vercel: import the GitHub repo. `vercel.json` builds the page (`VITE_ONLINE=1`) and runs `api/index.py`, which serves the FastAPI app. Set one setting, `NEON_DATA_URL`: the Data API's address, ending in `/rest/v1`. It is not a secret. Set no API keys there.
3. Neon, Auth: add the Vercel address under trusted domains (`https://…`, no slash at the end), and turn off "Allow localhost" when you are done testing.

Apps with a "Sign in" button (OAuth) work online too: what finishing the sign-in needs is kept with the app in your row, since the other site may send you back to another machine, and the way back is known by your sign-in cookie. Online, an app's address must be `https://` and on the internet.

To try online mode on this computer: `npm run build` with `VITE_ONLINE=1` (from `web/`), then start the server with `NEON_DATA_URL` set and open it at its own port (`.claude/launch.json`, "online").

## Speed

- **One model where one is enough.** For charts, tables and timelines the agent writes the rows itself (unless Settings gives them to the visuals model), and the page draws them as they arrive (`web/src/rows.ts`, `sketches.ts`). Only other visuals, and any made from a file, wait for the visual writer. So the model for the **conversation** decides how fast a chart is, and the one for **visuals** how fast a drawing, map or widget is. Free models can take 10 to 25 seconds.
- **Warm connections.** The server connects to OpenRouter when the page opens or you start typing, and keeps the connection for five minutes.
- **Less to send.** Claude keeps the instructions and tools between questions (prompt caching), which makes follow-up questions several times cheaper. `npm run build` packs every file, and the browser keeps them.
- **Less to draw.** Typing redraws only the text box, charts out of sight wait until the page is idle, and a save writes only the chat that changed.

## Tests

```bash
cd server && python -m pytest -q          # 354 tests
cd web && npm run build && npm test       # type check + 243 tests
```

What the tests cover: the agent's routes (our model is used whatever the page asks, spending limits, other websites refused, no key in any reply), the `show_visual` tool and what the agent is told about the screen, schema strictness for every component and the widget, patch streaming that rebuilds the exact spec, gap and bad-patch recovery in the store, by-reference envelopes scoped per session, the text endpoint end to end in demo mode, the OpenRouter writer's request (model setting, strict JSON schema, provider routing) against a mocked chat-completions stream, the JSON-mode fallback, cut-off handling, the Pipecat bridge (tool answers first, then streams; snapshots; barge-in safety), the voice pipeline building with `show_visual` registered, choosing Cartesia or Sarvam text-to-speech from settings, server-side SVG/PNG rendering, Mermaid syntax checks, KaTeX rendering, that widget HTML only ever lands in the sandboxed iframe, formulas and drawings with hostile text in them, dates, timeline layout, geometry rules, found photos and sounds (only free ones, only from known places, with the address checked), notes and tones, network layout, 3D shapes and orbits, which country a spot is in, molecules and proteins (read from their files, never from the model), sheet music and its bars, API keys from the Settings page (checked before saving, kept, never shown, changed only from this computer and this page), and model choice: where each role's model comes from, the settings API (validation, local-only saves, no key in responses), the trimmed and marked model list with its offline fallback, the writer and voice bot picking up a saved model and thinking level, and the Settings page's search, filters and picker.

`web/test/sandbox.spec.mjs` is a real-browser escape test for the sandbox (cookies, storage, parent DOM, network, top navigation). It needs Chromium: `npx playwright install chromium && npm run test:sandbox`, or point it at an existing build with `CHROMIUM_PATH=/path/to/chrome npm run test:sandbox`. With Playwright's Chromium 1255 on Windows the browser itself crashes before the test finishes (the older code crashes it too); the same attack run from a page served by the app was blocked in every way.

## What has not been run yet

- **Real OpenRouter calls.** The writer and classifier are tested against a mocked OpenRouter stream, not the live API, because openrouter.ai wasn't reachable from where this was built. The first run with your key is the real check, including whether our recommended models behave as their listings suggest.
- **Thinking settings.** How each model treats the thinking setting (`reasoning` sent as `enabled: false`, or `effort: none` for OpenAI models) is from OpenRouter's documented parameter, not seen live.
- **The conversation with real services.** Typing and talking were tested in Chromium with a generated microphone sound and stand-ins for OpenRouter, Deepgram and Sarvam. A real call still needs your keys and a microphone.
- **How well the model writes the new visuals.** Every kind was drawn from written samples. Whether your model picks the right one, and fills it well, shows only with a real key.
- **Roads** come from free services that ask for at most one request a second, so a route takes about three seconds. For real traffic, run your own and set `GEOCODER_URL` and `ROUTING_URL`.
- **Map tiles** load from `tile.openstreetmap.org`. Follow its usage policy, or point `MapView.tsx` at your own tile server for production.

## Where to take it next

- Swap the in-memory envelope store in `app/api.py` for Redis with a TTL, and the bearer check for real tokens.
- Let the agent change and remove visuals, and tell it what people do inside widgets.
- Add components: each one is a Pydantic model in `server/schemas/components.py`, a rule in `app/router.py`, a guide in `app/guides.py`, a sample in `DEMO_SPECS`, a line in `KINDS` (`web/src/agent.ts`), a name in `icons.tsx`, a view, and a line in `web/src/registry.tsx`. A chart also needs its entry in `web/src/kinds.ts`. Run `python -m schemas.export ../schemas` and `npm run gen-types` after changing a model.
