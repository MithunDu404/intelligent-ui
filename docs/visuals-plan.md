# New visuals, in four rounds

From the reports in `research/`. Each round is built, tested and shown before the next one starts.

| Round | What | State |
| --- | --- | --- |
| 1 | Ten new charts, grouped and stacked bars, areas, coloured code, every diagram type, map routes, lines and areas | Done, 13 Dec 2026 |
| 2 | Drawings (SVG), 2D animation, maths plots and geometry, timelines | Done, 13 Dec 2026 |
| 3 | 3D, photos, video and sound, network graphs | Done, 13 Dec 2026 |
| 4 | Globe, molecules, sheet music | Done, 13 Dec 2026 |

## Decisions

- **Three new libraries:** Shiki, three.js and abcjs. SmilesDrawer and 3Dmol were allowed too, but PubChem already gives the place of every atom, and ribbons share the 3D engine. The reports suggest more (Mafs, globe.gl, Motion and others); what is already here does those jobs.
- **The model writes names, the server finds the thing.** For a route it writes "Howrah Station, Howrah, India", never coordinates. Photos, sounds and videos and molecules work the same way.
- **What leaves the server:** only search words and place names, to Wikimedia, Openverse, OpenStreetMap, OSRM, PubChem and RCSB. YouTube only once its free key is added in Settings.
- **One strong colour** for what matters and quiet ones for the rest, with names written beside the shapes instead of in a colour key where they fit.
- **Wrong is worse than nothing:** a pie with negative values, or a flow that goes in a circle, says why it can't be drawn.
- **Drawings and animations are the same thing:** a picture made of named parts. The app writes the names, so they are never misspelled into the drawing, stay readable on a phone, and each part can be picked and asked about.
- **What the model draws is never part of the page.** It is cleaned and shown as an image. Formulas are read, not run. Widgets can't load anything or take their frame to another site (`frame-src` in `index.html` allows only the YouTube player).
- **No library for round 2:** graphs, geometry, timelines and the player are our own, and together smaller than any of the suggested ones.
- **Photos and sounds come from Openverse.** Wikimedia turns away programs that give no contact, so Commons is used only once you add one in Settings. Results are ranked by what they share with each other: the photo of a band called Cumulonimbus has none of the sky and storm of the others.
- **Who made it is always shown**, and that a photo was found by name: nobody has looked whether it fits the caption.
- **Nothing is asked of YouTube before you press play**, and then only of `youtube-nocookie.com`.
- **Networks are our own layout**, not Cytoscape, and 3D uses three.js alone, with one drawing engine for all views.
- **The globe needs no WebGL.** It is drawn on a plain canvas from one small map, so it works everywhere and asks no server for pictures.
- **Borders are India's**, from Natural Earth's own file for that view. To use another view, run `web/scripts/make-world.mjs` on another of its files.
- **Atoms never come from the model.** A name PubChem doesn't know is said to be unknown. If the model gives the number of another protein, it is noticed, and the right one is searched for.
- **Music is checked:** a bar that doesn't add up to the time signature is pointed out under the score. Only tunes old enough to be free are written out.
- **Voice needed no work:** speaking and typing already use the same tool, so every new visual works in both. The voice report describes the old Pipecat bot.
