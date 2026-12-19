<div align="center">

<img src="web/public/icon-192.png" width="84" alt="">

# Intelligent UI

**Ask a question. Get the answer as a picture you can use.**

A chart, a map, a 3D globe, a molecule, sheet music or a working calculator,<br>drawn on the page while the model is still writing it.

[![ci](https://github.com/MithunDu404/intelligent-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/MithunDu404/intelligent-ui/actions/workflows/ci.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-1f6feb)](LICENSE)
[![Live app](https://img.shields.io/badge/live-intelligent--ui.vercel.app-ff5a24)](https://intelligent-ui.vercel.app)

[**Open the app**](https://intelligent-ui.vercel.app) &nbsp;·&nbsp; [**Take the tour**](https://intelligent-ui.vercel.app/welcome/) &nbsp;·&nbsp; [Read the guide](docs/guide.md)

<br>

<img src="docs/screenshots/demo.gif" width="880" alt="Three questions answered in the app: a flight path drawn on a globe that is then turned by hand, a loan calculator asked for in Hindi whose payment changes as the amount is typed, and Twinkle Twinkle written out as sheet music">

<sub>Recorded in the app's demo mode, which streams built-in sample answers. With an OpenRouter key, any question gets its own.</sub>

</div>

<br>

## Try asking

| Ask | You get |
| --- | --- |
| Show a flight from Delhi to Tokyo on the globe | A globe with the route, which you can turn and point at |
| What stands out? Signups: Jul 120, Aug 180, Sep 240, Oct 310, Nov 390 | A chart of the signups, and what stands out, in words |
| लोन की EMI निकालने का कैलकुलेटर बनाओ | A working loan calculator, asked for in Hindi |
| What does a caffeine molecule look like? | The real molecule, built from PubChem's data |
| Play Twinkle Twinkle and show me the notes | Sheet music you can play, at full speed or slower |

Answers can also be timelines, networks, maps with real roads, graphs of functions, geometry you can drag, labelled drawings, small animations, proteins, photos and video: over 30 kinds in all. Every one comes with words, and you can talk to it as well as type.

![A wall of visuals the app drew: a sine wave with sliders, a plant cell, a water molecule, sheet music, a geometry proof, a food web, a bicycle pump, a heatmap, a radar chart, a candlestick chart, a timeline and an energy flow](docs/screenshots/visuals.jpg)

## Then keep going

A visual is a starting point, not the end of the answer.

- **Point at it.** Click a bar, a country or a part of a cell and ask about that.
- **Change it.** Edit the numbers, switch the chart type, compare two versions side by side, undo.
- **Talk to it.** Voice in English and Hindi, and you can interrupt. Typing and talking share one chat.
- **Take it away.** Save any visual as an image, or its numbers as a CSV.
- **Connect your own tools.** Add any MCP server and the agent can use it. Anything that would change your data waits for your yes.

| Start | Night | Phone |
| --- | --- | --- |
| ![The start page](docs/screenshots/start.jpg) | ![A chart in the dark theme](docs/screenshots/dark.jpg) | ![A chart on a phone](docs/screenshots/phone.jpg) |

## How it works

```mermaid
flowchart LR
  U[You type or talk] --> A[Agent in the browser]
  A -->|"words"| P[Page]
  A -->|"show_visual"| S[FastAPI server]
  S --> R{Router picks the kind}
  R --> W[Model writes the spec]
  W -->|"JSON patches, streamed"| P
  P --> C[Checked React component]
  P --> I[Sandboxed iframe for widgets]
```

The parts I'd point an engineer at first:

- **Drawing while writing.** The model's half-finished JSON is turned into a stream of JSON patches, so a chart grows bar by bar instead of appearing at the end. [`streamer.py`](server/schemas/streamer.py), [`patches.ts`](web/src/patches.ts)
- **One schema, three users.** Pydantic models produce the JSON Schema the model must fill, the checks the server runs, and the TypeScript types the page is built on. [`components.py`](server/schemas/components.py)
- **The model is never trusted.** Its widgets run in an iframe with no network and no way into the page, and a real-browser test tries to break out on every push. Its drawings are cleaned and shown only as images, and its formulas are parsed, never run. [`SandboxFrame.tsx`](web/src/SandboxFrame.tsx), [`sandbox.spec.mjs`](web/test/sandbox.spec.mjs)
- **Facts from sources, not from memory.** Molecules come from PubChem, proteins from the Protein Data Bank, places and roads from OpenStreetMap. The model writes names, never atoms, coordinates or web addresses. [`chem.py`](server/app/chem.py), [`media.py`](server/app/media.py)
- **Your keys stay yours.** Online, API keys live in your browser and travel with each request. The server keeps none, and row-level security keeps each person's settings apart. [`hosted.py`](server/app/hosted.py), [`schema.sql`](db/schema.sql)
- **Fast when idle.** Nothing on the page animates on the main thread while you read, and a long chat draws only what is near the screen. [`near.ts`](web/src/near.ts), [`perf.mjs`](web/scripts/perf.mjs)

Built with React, TypeScript, Vite, Three.js and ECharts on the page, and Python, FastAPI and Pydantic on the server. Hosted on Vercel, with sign-in and data on Neon Postgres. Models through OpenRouter, with a different model allowed for each kind of work.

## Run it yourself

You need Python 3.13 and Node 22. No key is needed to look around: without one, the app runs in demo mode with the samples above.

```bash
# the server
cd server
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000

# the page, in a second terminal
cd web
npm install
npm run dev                                       # http://localhost:5173
```

For real answers, add an [OpenRouter](https://openrouter.ai) key in the app under **Settings → Keys**. Voice, hosting your own copy, connectors and every setting are in the [guide](docs/guide.md).

## Tests

```bash
cd server && python -m pytest -q
cd web && npm run build && npm test && npm run test:sandbox
```

Over 700 tests run on every push: 425 for the server, 324 for the page, and the sandbox escape test in a real browser.

## Where things are

| Folder | What is in it |
| --- | --- |
| [`server/`](server) | The API, the router, the visual writer, lookups and connectors |
| [`web/`](web) | The React app, and the tour in `public/welcome/` |
| [`docs/`](docs) | The [guide](docs/guide.md), the [design rules](docs/look.md) and the plans behind them |
| [`research/`](research) | Notes on how each kind of visual was chosen |

## Credits and licence

Country shapes are from [Natural Earth](https://www.naturalearthdata.com) (public domain), and maps from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Photos and recordings show their own credits in the app.

Made by [Mithun Dutta](https://github.com/MithunDu404). The code is under the [MIT licence](LICENSE).
