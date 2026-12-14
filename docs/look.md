# The look

Set on 14 December 2026. It replaces the colours, type and start page in [ui-plan.md](ui-plan.md).

**Grey, small and quiet, so that the visuals carry the colour.**

## The baseline

Measured in December 2026. Claude's values come from screenshots and other people's teardowns, so treat them as close, not exact.

| | Claude, Claude Code | Antigravity | Gemini | Ours |
|---|---|---|---|---|
| Sidebar | 288px | about 258px | 288px, rows 32px | 264px, rows 34px |
| Column | 768px | about 770px | 660px text box | 780px, 640px at the start |
| Controls | about 14px | about 14px | 14px, weight 500 | 14px, weight 500 |
| Dark page, raised | `#141413`, `#30302E` | `#070708`, `#131317` | `#131314`, `#1E1F20` | `#141514`, `#1A1B1A` |
| Accents | one | one | one or two | one, the first chart colour |
| Question | quiet bubble | quiet bubble, right | quiet bubble, right | quiet bubble, right |
| Start | one line and the text box | one line, rows of ideas | one line and the text box | one line, text box, rows of ideas |

## Rules

1. **The page is grey.** Blue is for data, for what you point at and for the focus ring. The main button is ink. Nothing
   else on the page has a colour, except a live microphone and an error.
2. **Sizes:** 16px for answers, 15px for questions and tables, 14px for controls, 13px for what is secondary. The only
   bigger text is the 26px line on the start page. Weights 400, 500 and 600, at normal width.
3. **A hairline, not a shadow, holds a visual** (`--rule`, 12px corners). Words have no box. Only the text box has a faint lift.
4. **Corners:** 8px on controls, 12px on a visual, 14 to 16px on a question and the text box.
5. **Controls are 32px with a mouse and 44px with a finger** (`--tap`).
6. **No** gradients, glass, coloured panels, big display type, or decoration that says nothing.

7. **An icon for an action everyone knows, words for the rest.** Every icon button is an `IconButton` with a name, which is also
   its tooltip. One set, drawn in `icons.tsx`; never an emoji.
8. **Say a fact once, in two or three words.** Where the numbers come from is a tag under the visual ("AI memory"); the full
   sentence opens from it. No line on the page explains how the app works.
9. **Two tools on a visual, the rest behind "…"** (`Menu.tsx`). On a phone that menu, and any other, is a sheet at the bottom
   that closes with a swipe down.
10. **On a phone**, tap a question for its time, Copy and Edit. Tools of older answers wait for the same tap.

## Where we go further

- Pointing at a number or a name in an answer marks its part in the visual (`use-said.ts`).
- The list of chats shows what each one drew last (`Kind` in `icons.tsx`).
- Every visual says, in its tag, how many of its numbers the AI filled in. Opening the tag marks them.
- Comparing two visuals uses the width of the window instead of the column.

## Colours

`styles.css` has them all. `theme.ts` repeats them for the drawing libraries. Inside a visual `--page` is the colour of its
sheet, so gaps and halos match. Every two chart colours stay apart for all three kinds of colour blindness.

## Maps

Far away (below zoom 5) the app draws the countries itself, from `world.json`. Nearer, OpenStreetMap's streets lie on top.
Labels pick the side of their pin where they fit.
