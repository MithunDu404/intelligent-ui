# Intelligent UI

[![ci](https://github.com/MithunDu404/intelligent-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/MithunDu404/intelligent-ui/actions/workflows/ci.yml)

An AI assistant that answers with visuals, not only words. Ask by typing or talking, and the answer comes with a chart, map, diagram, 3D scene, molecule, sheet music or small interactive tool that draws itself while the model is still writing it.

**[Open the app](https://intelligent-ui.vercel.app)** · **[See the tour](https://intelligent-ui.vercel.app/welcome/)** · [Read the guide](docs/guide.md)

![A question answered with a globe that can be turned](docs/screenshots/globe.jpg)

## What it does

- **Over 30 kinds of visual:** charts, diagrams, maps with real routes, graphs of functions, geometry you can drag, labelled drawings, animations, timelines, networks, globes, 3D, molecules and proteins, sheet music, photos and video.
- **Voice, in English and Hindi.** You can talk over it. Typing and talking share one agent and one chat.
- **Answers you can work on.** Click a bar and ask about it, edit the numbers, switch the chart type, compare two visuals, undo, or save as an image or CSV.
- **Your own apps.** Connect any MCP server, and the agent uses its tools. Anything that changes data asks you first.
- **Any model.** A model can be chosen for each kind of work, from simple charts to detailed 3D, through OpenRouter.

![Some of the visuals, drawn from the built-in samples](docs/screenshots/visuals.jpg)

| Start page | Dark | Phone |
| --- | --- | --- |
| ![Start page](docs/screenshots/start.jpg) | ![A chart in the dark theme](docs/screenshots/dark.jpg) | ![A chart on a phone](docs/screenshots/phone.jpg) |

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

A few parts worth a look:

- **Visuals that draw while they are written.** The model's unfinished JSON becomes a stream of JSON patches, so a chart grows bar by bar ([`streamer.py`](server/schemas/streamer.py), [`patches.ts`](web/src/patches.ts)).
- **One schema on both sides.** Pydantic models produce the JSON Schema that the model must follow, the server checks, and the TypeScript types come from ([`components.py`](server/schemas/components.py)).
- **The model's output is never trusted.** Widgets run in an iframe with no network and no access to the page, with a real-browser escape test. Drawings are cleaned and shown only as images, and formulas are parsed, never run ([`SandboxFrame.tsx`](web/src/SandboxFrame.tsx), [`sandbox.spec.mjs`](web/test/sandbox.spec.mjs)).
- **Facts come from sources where they can.** Molecules come from PubChem, proteins from the Protein Data Bank, places and roads from OpenStreetMap. The model writes names, never atoms, coordinates or web addresses ([`chem.py`](server/app/chem.py), [`media.py`](server/app/media.py)).
- **Your keys stay yours.** Online, API keys live in your browser and go along with each request; the server does not store them. Row-level security keeps each person's settings apart ([`hosted.py`](server/app/hosted.py), [`schema.sql`](db/schema.sql)).

**Built with** React, TypeScript, Vite, Three.js, ECharts, Python, FastAPI and Pydantic. Hosted on Vercel, with sign-in and data on Neon Postgres.

## Run it

You need Python 3.13 and Node 22. No API key is needed to look around: without one, the app runs in demo mode with ready-made samples.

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

For real answers, add an [OpenRouter](https://openrouter.ai) key in the app under **Settings, Keys**. Voice, online hosting, connectors and every setting are in the [guide](docs/guide.md).

## Tests

```bash
cd server && python -m pytest -q
cd web && npm run build && npm test && npm run test:sandbox
```

Over 700 tests run on every push: 425 for the server, 324 for the page, and the sandbox escape test in a real browser.

## Find your way around

| Folder | What is in it |
| --- | --- |
| [`server/`](server) | The API, the router, the visual writer, lookups and connectors |
| [`web/`](web) | The React app, and the tour in `public/welcome/` |
| [`docs/`](docs) | The [guide](docs/guide.md), the [design rules](docs/look.md) and the plans behind them |
| [`research/`](research) | Notes on how each kind of visual was chosen |

## Credits and licence

Country shapes are from [Natural Earth](https://www.naturalearthdata.com) (public domain), and maps from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Photos and recordings show their own credits in the app.

The code is under the [MIT licence](LICENSE).
