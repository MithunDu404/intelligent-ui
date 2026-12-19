# The look

Set on 14 December 2026, and given the Stardust theme on 16 December 2026 and the landing page's light (dawn) on 18 December 2026. It replaces the colours, type and start page in [ui-plan.md](ui-plan.md).

**Quiet words over a living sky, so that the visuals carry the colour.**

## Stardust

The app is a deep teal sky, cream words and a low sun. The landing page (`web/public/welcome/`) shares its dust and colours, but since 19 December 2026 is a poster: four inks (cream, teal-black, sun, teal) with two tints, a day sky and a night sky, and its own large type (Bricolage Grotesque, weight 800). Words are solid text above everything, at least 4.5:1 against what is behind them; texture stays in the skies and the shapes.
Both themes share one scene, drawn by `Sky.tsx` behind the whole app: two layers of dust that drift up and twinkle, faint
haze, film grain and a vignette, moving a little with the pointer. Dark is the sky before sunrise; light is a cream, sunlit room, with soft
beams and motes. The start page and the sign-in page (`.gate`) stand on the rim of a planet lit from behind (`.horizon`). The text box is glass with a
comet of light running round its edge: slow at rest, faster while typing, two while answering. In a live conversation the
voice shows as bars and dots in the box (`VoiceLine.tsx`), and its level (`--lv`) brightens the box and the horizon.
The sidebar, top bar, menus and Settings are glass over the sky. A visual keeps its solid sheet. With reduced motion,
nothing moves.

## The baseline

Measured in December 2026. Claude's values come from screenshots and other people's teardowns, so treat them as close, not exact.

| | Claude, Claude Code | Antigravity | Gemini | Ours |
|---|---|---|---|---|
| Sidebar | 288px | about 258px | 288px, rows 32px | 264px, rows 34px |
| Column | 768px | about 770px | 660px text box | 780px, 640px at the start |
| Controls | about 14px | about 14px | 14px, weight 500 | 14px, weight 500 |
| Dark page, raised | `#141413`, `#30302E` | `#070708`, `#131317` | `#131314`, `#1E1F20` | `#060D12`, `#0E171D` |
| Accents | one | one | one or two | two: teal to point, sun for what matters |
| Question | quiet bubble | quiet bubble, right | quiet bubble, right | quiet bubble, right |
| Start | one line and the text box | one line, rows of ideas | one line and the text box | one line, text box, rows of ideas |

## Rules

1. **The page is quiet: teal-black or cream.** Teal (`--mark`) is for what you point at and for the focus ring. The sun's
   orange is for what matters in a visual and for what is alive (the horizon, the comet, the voice). The main button is
   ink. Nothing else on the page has a colour, except an error.
2. **Sizes:** 16px for answers, 15px for questions and tables, 14px for controls, 13px for what is secondary. The only
   bigger text is the 26px line on the start page. Weights 400, 500 and 600, at normal width.
3. **A hairline, not a shadow, holds a visual** (`--rule`, 12px corners). Words have no box. Only the text box has a faint lift.
4. **Corners:** 8px on controls, 16px on a visual, 14 to 16px on a question and the text box.
5. **Controls are 32px with a mouse and 44px with a finger** (`--tap`).
6. **The sky is the only decoration.** Glow only where something is alive (the text box, the voice). No coloured
   panels, big display type, or decoration that says nothing.
7. **Material, not glow.** Panels, menus and cards are neutral: light falls from above (`--sheen`, a 1px `--lit` top
   edge), a `--hairline` border, a soft neutral shadow (`--rest`), and fine grain (`--noise`), since their blur wipes out
   the sky's own. A chosen item is a raised `--chip`, never a coloured glow.
8. **Hierarchy in Settings.** A run of rows is one inset card (`--well`, hairline, rounded ends) under a small label.
   Fields are set into the surface (`--sunk`); buttons are lit from above. A soft white lamp (`--lamp`) follows the
   pointer over panels (`--lx`, `--ly`, measured from each panel's own corner in `Sky.tsx`).
9. **Dust in the light.** Above the start page's horizon, fine dust (`Dust.tsx`, one canvas) shows only where the
   pointer's light falls, swirls in its wake and stirs with the voice. With no pointer the light drifts on its own; with
   reduced motion it stands still. The planet hides it below the horizon.
10. **No blue-violet.** No blue-to-purple gradients, coloured halos or gradient text: they read as machine-made. Light
   is the low sun (`--glow`), the haze is teal on one side and warm on the other.

7. **An icon for an action everyone knows, words for the rest.** Every icon button is an `IconButton` with a name, which is also
   its tooltip. One set, drawn in `icons.tsx`; never an emoji.
8. **Say a fact once, in two or three words.** Where the numbers come from is a tag under the visual ("AI memory"); the full
   sentence opens from it. No line on the page explains how the app works.
9. **Two tools on a visual, the rest behind "…"** (`Menu.tsx`). On a phone that menu, and any other, is a sheet at the bottom
   that closes with a swipe down.
10. **On a phone**, tap a question for its time, Copy and Edit. Tools of older answers wait for the same tap.
11. **A problem is a `Notice`** (`Notice.tsx`): a card of the same material, colour only in its small mark. A title says
   what failed ("Couldn't answer"), the line under it why, in plain words, and the way out sits inside it (Try again,
   Open Settings), the likely one as the primary button. Never a provider's raw error, never red paragraphs. What a
   visual had to leave out is a quiet note with a dot, not an error.

## Where we go further

- Pointing at a number or a name in an answer marks its part in the visual (`use-said.ts`).
- The list of chats shows what each one drew last (`Kind` in `icons.tsx`).
- Every visual says, in its tag, how many of its numbers the AI filled in. Opening the tag marks them.
- Comparing two visuals uses the width of the window instead of the column.

## Visuals: lit and dust

A visual speaks the sky's language. What matters is lit, the rest is dust.

- **One thing lit.** The largest bar, the leading slice, the first line, a picked part: `palette[0]`, the
  sunlight (orange). Everything else is `soft`, the dust. A lit bar is brightest at its value and fades
  towards zero (`lit()` in `chart-theme.ts`).
- **Other hues** (`palette[1..]`) only tell things apart: a second line, groups, a loss (`palette[2]`, the cold side of zero).
  `accent`, the same sun, is the one highlight of a drawing, a widget, a diagram or a 3D scene, where the ink is the outline
  (`var(--mark)` to the model).
- **Grids are dust:** dotted, never solid lines. The line a chart stands on is a hairline.
- **A tooltip is glass**, like the menus.
- **Marks arrive once:** they rise or draw in with a short stagger (`inTurn`, timed by `use-chart.ts`), never loop, and reduced motion
  stops them. Never a curve or shape the data does not contain.
- **The card** has the panels' material: hairline, top light, the lamp under the pointer.
- **A table** puts a quiet bar under each amount, lit under the largest. Dates read as the chart writes them.
- **Inside a visual `--mark` is `--accent`**, the sun of `theme.ts`, so sliders, pins, points and picks match the charts.
- **Boards, maps, video and widgets** sit in a hairline frame with 12px corners, in the card's own colour; labels on a map are glass.
- **A network** without sizes draws the ones with most links larger, where the screen is wide enough.
- **A bubble never covers what it explains**: a pie's stays beside the ring.

## Colours

`styles.css` has them all. `theme.ts` repeats them for the drawing libraries. Inside a visual `--page` is the colour of its
sheet, so gaps and halos match. Every two chart colours stay apart for all three kinds of colour blindness.

## Maps

Far away (below zoom 5) the app draws the countries itself, from `world.json`. Nearer, OpenStreetMap's streets lie on top.
Labels pick the side of their pin where they fit.
