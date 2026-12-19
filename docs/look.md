# The look

Set on 14 December 2026, and given the Stardust theme on 16 December 2026 and the landing page's inks on 19 December 2026. It replaces the colours, type and start page in [ui-plan.md](ui-plan.md).

**A quiet, neutral page with one orange, so that the visuals carry the colour.**

## The inks

The landing page (`web/public/welcome/`) is loud, the app is not. They share the cream, the orange (the sun) and the
headline's typeface.

- **Day** is cream `#fff3df` with night words `#06282e`. **Night** is a warm, neutral charcoal `#171614` with words `#f4efe6`: no teal or
  blue tint on the page, the sidebar or a card.
- **The sun** (`--sun`) is for one thing at a time: the text box's main button, the icon of *New chat*, a switch that is on, what matters
  in a visual. Words on it are always night (paper on it is too faint).
- **The sidebar** is one step away from the page in the same colour, with a hairline. A chat has a plain grey icon for what it last drew,
  the one you are in a soft grey row. No coloured tiles.
- **The text box** is the same light or charcoal card on Start and in a chat.
- **Start** shows what the app can draw, growing out of the text box (`figures.ts`): one set of solid pills that rearranges every seven
  seconds into the answer to each example question, whose button is lit meanwhile. Pointing at a question shows its figure. The
  figures are true: the flight's great circle, the signups, a loan's interest, caffeine's bonds, the tune's notes. The sign-in page has the
  same picture. Both stand on a curve of `.ground`: orange by day, a lighter charcoal by night.
- **A light runs round the text box** (`Light.tsx`): one streak on the edge, sun to amber, with a faint halo. It is there on Start, while
  there is something to send, and three times faster while an answer is made. Never two lights, never another hue.
- **Settings** has the sidebar's look: a list of pages with icons, a run of rows as one card, and a plain icon (`Tile`) before a row.
- **Big type** is Bricolage Grotesque (`--display`, from Google Fonts, like the landing page), for the line on Start and sign-in only.
  Everything else is Anek Devanagari.

## The baseline

Measured in December 2026. Claude's values come from screenshots and other people's teardowns, so treat them as close, not exact.

| | Claude, Claude Code | Antigravity | Gemini | Ours |
|---|---|---|---|---|
| Sidebar | 288px | about 258px | 288px, rows 32px | 272px, rows 36px |
| Column | 768px | about 770px | 660px text box | 780px, 820px at the start |
| Controls | about 14px | about 14px | 14px, weight 500 | 14px, weight 500 |
| Dark page, raised | `#141413`, `#30302E` | `#070708`, `#131317` | `#131314`, `#1E1F20` | `#171614`, `#1E1C1A` |
| Accents | one | one | one or two | two: teal to point, sun for what matters |
| Question | quiet bubble | quiet bubble, right | quiet bubble, right | quiet bubble, right |
| Start | one line and the text box | one line, rows of ideas | one line and the text box | one line, text box, ideas as chips |

## Rules

1. **The page is quiet: cream or charcoal.** Teal (`--mark`) is for what you point at and for the focus ring, the sun for what is said
   above. Other main buttons are ink.
2. **Sizes:** 16px for answers, 15px for questions and tables, 14px for controls, 13px for what is secondary. Weights 400, 500 and 600.
   Only the line on Start and a page's title in Settings are bigger.
3. **A hairline holds a visual.** Words have no box, a question has a small bubble on the right.
4. **Corners:** rows 8px, buttons and switches 9px, a visual 14px, Settings 16px, the text box 22px.
5. **Controls are 32px with a mouse and 44px with a finger** (`--tap`).
6. **Flat, calm and fast.** Only Start's picture and the text box's light move by themselves. No dust, grain or glass panels, no other glow, no blue-to-purple gradients or coloured halos, nothing that follows
   the pointer, no icon that dances. A change of page or panel is one fade or slide of under 0.2 seconds.
7. **An icon for an action everyone knows, words for the rest.** Every icon button is an `IconButton` with a name, which is also
   its tooltip. One set, drawn in `icons.tsx`; never an emoji.
8. **Say a fact once, in two or three words.** Where the numbers come from is a tag under the visual ("AI memory"); the full
   sentence opens from it. No line on the page explains how the app works.
9. **Two tools on a visual, the rest behind "…"** (`Menu.tsx`). On a phone that menu, and any other, is a sheet at the bottom
   that closes with a swipe down.
10. **On a phone**, tap a question for its time, Copy and Edit. Tools of older answers wait for the same tap.
11. **A problem is a `Notice`** (`Notice.tsx`): a card like the others, colour only in its small mark. A title says
   what failed ("Couldn't answer"), the line under it why, in plain words, and the way out sits inside it (Try again,
   Open Settings), the likely one as the primary button. Never a provider's raw error, never red paragraphs. What a
   visual had to leave out is a quiet note with a dot, not an error.

## Where we go further

- Pointing at a number or a name in an answer marks its part in the visual (`use-said.ts`).
- The list of chats shows what each one drew last (`Kind` in `icons.tsx`).
- Every visual says, in its tag, how many of its numbers the AI filled in. Opening the tag marks them.
- Comparing two visuals uses the width of the window instead of the column.

## Visuals: one thing in the sun

- **One thing lit.** The largest bar, the leading slice, the first line, a picked part: `palette[0]`, the sun. Everything else is
  `soft`, a quiet teal. Marks are one flat colour.
- **Other hues** (`palette[1..]`) only tell things apart: a second line, groups, a loss (`palette[2]`, the cold side of zero).
  `accent`, the same sun, is the one highlight of a drawing, a widget, a diagram or a 3D scene, where the ink is the outline
  (`var(--mark)` to the model).
- **Grids are dotted**, never solid lines. The line a chart stands on is a hairline.
- **A tooltip is glass**, so the marks under it can still be seen.
- **Marks arrive once:** they rise or draw in with a short stagger (`inTurn`, timed by `use-chart.ts`), never loop, and reduced motion
  stops them. Never a curve or shape the data does not contain.
- **The card** is cream by day and charcoal by night, with a hairline and 14px corners.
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
