# New visuals, in four rounds

From the reports in `research/`. Each round is built, tested and shown before the next one starts.

| Round | What | State |
| --- | --- | --- |
| 1 | Ten new charts, grouped and stacked bars, areas, coloured code, every diagram type, map routes, lines and areas | Done, 13 Dec 2026 |
| 2 | Drawings (SVG), 2D animation, maths plots and geometry, timelines | Done, 13 Dec 2026 |
| 3 | 3D, photos, video and sound, network graphs | Next |
| 4 | Globe, molecules, sheet music | |

## Decisions

- **Five new libraries at most:** Shiki (round 1), three.js, SmilesDrawer, 3Dmol and abcjs. The reports suggest more (Mafs, globe.gl, Motion and others); what is already here does those jobs.
- **The model writes names, the server finds the thing.** For a route it writes "Howrah Station, Howrah, India", never coordinates. Photos, videos and molecules will work the same way.
- **What leaves the server:** only search words and place names, to Wikimedia, Openverse, OpenStreetMap, OSRM, PubChem and RCSB. YouTube only once its free key is added in Settings.
- **One strong colour** for what matters and quiet ones for the rest, with names written beside the shapes instead of in a colour key where they fit.
- **Wrong is worse than nothing:** a pie with negative values, or a flow that goes in a circle, says why it can't be drawn.
- **Drawings and animations are the same thing:** a picture made of named parts. The app writes the names, so they are never misspelled into the drawing, stay readable on a phone, and each part can be picked and asked about.
- **What the model draws is never part of the page.** It is cleaned and shown as an image. Formulas are read, not run. Widgets can't load anything or take their frame to another site (`frame-src` in `index.html`).
- **No library for round 2:** graphs, geometry, timelines and the player are our own, and together smaller than any of the suggested ones.
- **Voice needed no work:** speaking and typing already use the same tool, so every new visual works in both. The voice report describes the old Pipecat bot.
