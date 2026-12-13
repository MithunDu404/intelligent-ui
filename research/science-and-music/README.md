# Science and music notation

**Priority: 12 (last). Effort: M in total, S per component. Libraries: 3Dmol.js 3.0.0 (BSD-3-Clause, ~163 KB gzip, no `eval`) for 3D molecules; SmilesDrawer 2.4.2 (MIT, ~59 KB gzip measured, no `eval`) for 2D chemical structures; abcjs 6.7.3 (MIT, ~149 KB gzip, no `eval`) for sheet music with playback.**

## Summary

Three specialised visuals that general tools draw badly:

| Visual | Example questions | Component |
| --- | --- | --- |
| 2D chemical structure | "structure of caffeine", "draw benzene" | `molecule` with `view: "2d"` |
| 3D molecule or protein | "show DNA's double helix", "3D model of methane" | `molecule` with `view: "3d"` |
| Sheet music | "show the C major scale", "how does Twinkle Twinkle go", "what's a ii–V–I" | `music_score` |

All three take a compact text format that models already know well: SMILES strings for molecules, and ABC notation for music. That makes them cheap to add once the core components exist.

## `molecule`

### Inputs the model can produce

- **SMILES** (`CN1C=NC2=C1C(=O)N(C(=O)N2C)C` is caffeine). Models write SMILES for common molecules reasonably well and invent wrong ones for complex molecules. Validate by parsing (SmilesDrawer throws on invalid input) and prefer a server lookup by name when possible.
- **Name lookup** (recommended for accuracy): the server resolves a name through PubChem PUG REST (`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/<name>/property/IsomericSMILES,MolecularFormula,IUPACName/JSON`), which is free and needs no key; PubChem asks clients to stay under 5 requests per second. For 3D, PubChem also serves 3D conformers as SDF (`.../compound/cid/<cid>/record/SDF?record_type=3d`).
- **PDB id** for proteins and nucleic acids (`1BNA` is a DNA dodecamer): the server fetches `https://files.rcsb.org/download/<id>.pdb` (or `.cif`) and caches it. RCSB PDB data is free to use (CC0).

### Schema

```python
class Molecule(Strict):
    component: Literal["molecule"]
    title: str
    view: Literal["2d", "3d"]
    name: str | None            # preferred: resolved by the server through PubChem
    smiles: str | None          # fallback when the name is unknown or for made-up molecules
    pdb_id: str | None          # ^[0-9][A-Za-z0-9]{3}$ ; 3d only
    style: Literal["stick", "ball_and_stick", "sphere", "cartoon"]   # cartoon for proteins
    highlight_atoms: list[int] | None
    caption: str | None
```

The server adds a server-only `resolved` patch: `{ smiles, formula, iupac_name, sdf_url | pdb_url }` where the URLs point at the app's own `/api/chem/...` proxy, never at PubChem or RCSB directly.

### Rendering

- 2D: `const { default: SmilesDrawer } = await import("smiles-drawer")`; `const sd = new SmilesDrawer.SmiDrawer({ themes: { light: {...}, dark: {...} } })` (the first argument is the molecule options, which include `themes`); `sd.draw(smiles, svgElement, theme === "dark" ? "dark" : "light", onOk, onError)`. Theme colours come from the app tokens (dark mode needs light bonds). The 2.x API differs from 1.x tutorials online; follow the package's own README.
- 3D: `const $3Dmol = await import("3dmol")`; `const viewer = $3Dmol.createViewer(el, { backgroundAlpha: 0 })`; `viewer.addModel(text, "sdf" | "pdb")`; `viewer.setStyle({}, { stick: {} })` or `{ cartoon: { color: "spectrum" } }`; `viewer.zoomTo(); viewer.render()`. Pass file contents fetched from the app's proxy, not URLs, so 3Dmol never makes network requests itself. 3Dmol uses WebGL; share the WebGL context budget and the no-WebGL fallback (show the 2D drawing) from `research/3d-views/`.
- Show formula and IUPAC name under the drawing.

### Router

```python
("molecule", re.compile(r"\b(molecule|molecular structure|chemical structure|structure of [a-z]+(ine|ol|ide|ate|ene|ane|yne|acid|ose)|smiles|protein structure|pdb)\b", re.I), "molecule"),
```

## `music_score`

### Why ABC notation

ABC is a plain-text music notation with decades of use; models have seen a lot of it (folk tune collections). Example, C major scale:

```
X:1
T:C major scale
M:4/4
L:1/4
K:C
C D E F | G A B c |]
```

abcjs renders ABC to SVG and plays it with a built-in synth (`abcjs.synth`, Web Audio with soundfont samples).

### Schema

```python
class MusicScore(Strict):
    component: Literal["music_score"]
    title: str
    abc: str                    # ABC notation, up to 4,000 characters
    tempo_bpm: int | None       # 40 to 240
    show_chords: bool
    caption: str | None
```

### Rendering (`web/src/components/MusicScoreView.tsx`)

```ts
const abcjs = await import("abcjs");
const [visual] = abcjs.renderAbc(el, spec.abc, { responsive: "resize", add_classes: true });
if (abcjs.synth.supportsAudio()) {
  const synth = new abcjs.synth.CreateSynth();
  await synth.init({ visualObj: visual, options: { soundFontUrl: "/soundfonts/" } });
  // play on button press only, never autoplay
}
```

- Soundfonts: abcjs fetches instrument samples from `https://paulrosen.github.io/midi-js-soundfonts/abcjs/` by default (other sets there: `FluidR3_GM/`, `MusyngKite/`). Copy the acoustic grand piano files into `web/public/soundfonts/` and set `soundFontUrl: "/soundfonts/"` so no third party is contacted. Check and record the licence of the set you copy (the midi-js-soundfonts repository states one per set) and keep its attribution.
- Use `abcjs.TimingCallbacks` to highlight notes as they play (`.abcjs-note` gets a class).
- Colour via CSS on `.abcjs-*` classes using theme tokens (dark mode needs light staff lines).
- Parse errors: `visual.warnings` lists problems; show the score anyway plus "some notes couldn't be read" when warnings exist.
- The same voice-path playback caution as `research/video-and-audio/` applies.

### Router

```python
("music", re.compile(r"\b(sheet music|notation|score for|scale|chord progression|melody|notes of|how does .+ (go|sound)|arpeggio|key signature)\b", re.I), "music_score"),
```

"Scale" is ambiguous (map scale, scale of a chart); require a musical word nearby ("major", "minor", "C", "notes", "piano") or leave it to the classifier.

## Security

- Molecules: the model writes names, SMILES or a PDB id matching a strict pattern; the server does the fetching; files are parsed by the libraries, not executed.
- Scores: ABC is parsed by abcjs into SVG; the title (`T:`) and other text fields become SVG text. Run DOMPurify over the produced SVG's text nodes only if you see abcjs inserting raw HTML (it uses DOM APIs in current versions; verify with a test score containing `<img onerror>` in `T:`).
- Caps on string lengths; tempo and duration clamps.

## Effort

| Step | Effort |
| --- | --- |
| `molecule` 2D with SmilesDrawer, PubChem resolver and proxy, cache | M |
| `molecule` 3D with 3Dmol (SDF and PDB) | S |
| `music_score` with abcjs, local soundfont, play and highlight | S |
| Router entries, prompts, demos | S |

## Acceptance criteria

- "Structure of caffeine" shows the correct 2D structure and formula C8H10N4O2 (resolved through PubChem, not the model's SMILES).
- "Show DNA in 3D" loads a PDB entry through the app's proxy and renders a cartoon or stick model that can be rotated.
- "Show the C major scale" renders eight notes and plays them on button press, with notes highlighted in time.
- A `T:` line containing `<img src=x onerror=alert(1)>` shows as text.
- No request leaves the app's origin when any of these cards render.
