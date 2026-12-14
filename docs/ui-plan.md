# UI plan

> Colours, type and the start page are now set in [look.md](look.md).

> The page is now a scrolling chat: [chat-plan.md](chat-plan.md) replaces what is said here about one answer at a time,
> the headline question and History. Colours, type and charts still hold.

Your choices: the **Instrument** look, **one answer at a time**, and a **big question** start page.
This covers how it looks. How it behaves is in [ux-plan.md](ux-plan.md), which wins where the two differ. The full motion design comes after it (see [design-direction.md](design-direction.md)).

## 1. Screens

### Start
- Headline: "Ask a question. See the answer." Text box right under it, with the line below the box.
- Three example questions as plain text, one in Hindi. No icons, tiles or visual type buttons.
- One quiet sentence says where your voice goes.

### Answer
Top to bottom: question (headline), short answer, visual, source. The text box is fixed at the bottom.

- The question moves up the moment you send it. "Thinking" shows in the answer's place.
- The last visual stays, clear and usable, until the new one starts.
- Very long questions are cut to three lines with "Show all".

### History
A panel from the right on desktop, from the bottom on a phone. One list: question, then the answer's first line.
Clicking one shows it again, with Previous, Next and Newest above it. **New** starts a fresh conversation. History is kept in the browser, grouped by conversation, and can be searched and deleted.

### Settings
Same options as now, restyled, plus **Appearance** (light, dark, system), which leaves the top bar.
The model name also leaves the top bar.

## 2. The text box and voice

| State | Line | Words | Buttons |
|---|---|---|---|
| Resting | Flat, ink | none | Add a file, Dictate, Talk, Send |
| Answering | Flat, ink | your question, then "Thinking" | Add a file, Dictate, Talk, Stop |
| Dictating | Flat, ink | what it hears | Stop dictating, Send |
| Listening, hearing you | Your voice, orange | "Listening", then your words live | Mute, End |
| Thinking | One slow ripple | "Thinking" | Mute, Stop, End |
| Speaking | The answer's voice, ink | "Speaking. Talk to interrupt" | Mute, Stop, End |
| Muted | Broken, grey | "Microphone off" | Unmute, End |
| Error | Broken, red | What went wrong, and Try again | Mic |

- Enter sends, Shift+Enter adds a line, `/` jumps to the box, Esc stops.
- With a key missing, the mic button still works: it says which key is needed.

## 3. The visual

Every kind of visual sits in the same frame:

```text
Title  unit                             Bars  Lines  Table
                      the visual
All 5 numbers came from you          Copy  Edit data  Compare  More
```

- No box around it, except maps and widgets, which get a thin border.
- **Source line:** "All 5 numbers came from you", "2 of 5 numbers didn't come from you", "From the AI's memory, not checked", or
  "The AI's estimate". Demo mode says "Sample data". **More** holds Full screen, Save image and Remove.
- **Chart / Table:** charts can be read as a table.
- **Copy** gives something useful: table rows, the formula, or the diagram's text. Not raw code.
- **Remove** leaves **Put it back** in its place.
- A visual that stops or fails keeps what arrived and offers "Draw again".

| Kind | Changes |
|---|---|
| Bar chart | Values on the bars, the largest one highlighted. Losses get the second colour. Sideways bars when the labels are long |
| Line chart | Straight lines, named at their ends. No fake curves. The axis leaves out zero when the changes are small |
| Table | Rules between rows only, numbers lined up on the right |
| Diagram | White nodes, thin ink lines, our font |
| Map | Greyed tiles, inverted in dark mode, our marker and buttons |
| Formula | Larger, on the page, no box |
| Widget | Gets our colours, font, and dark mode inside its safe frame |

While a visual is on its way, its space is held by the line and the words "Drawing a bar chart". No shimmer.

## 4. Look

**Colour**

| | Light | Dark |
|---|---|---|
| Page, raised surface | `#F7F9FA`, `#FFFFFF` | `#0B1317`, `#132026` |
| Ink, quiet text | `#101E24`, `#4B5E66` | `#EAF2F5`, `#92A8B2` |
| Thin rule, control border | `#CEDAE0`, `#7A9099` | `#243740`, `#5A7582` |
| Live microphone | `#B8420A` | `#F48A56` |
| Error | `#B3261E` | `#FF8A80` |
| Charts 1 to 4 | `#0E8F93` `#DF7140` `#303FBA` `#9E2B4C` | `#35B8BC` `#F89F7E` `#6064E2` `#CA4068` |

Every pair of chart colours stays apart for all three kinds of colour blindness. From the fifth line on, charts use
grey with different dashes.

**Type:** Anek Devanagari only.

| Use | Size | Weight, width |
|---|---|---|
| Start headline | 64px, phone 42px | 700, condensed |
| Question | 44px, phone 30px | 700, condensed |
| Answer | 20px, phone 18px | 400 |
| Visual title | 17px | 600, slightly condensed |
| Body, controls | 16px | 400 |
| Labels, source | 14px | 400 |
| Chart text | 13px | 500 |

Hindi gets more line height and never any letter-spacing. The Hindi part of the font (726 KB) loads only when Hindi
appears on the page.

**Space:** 940px page column, 640px for answers, 8px steps. **Shape:** 6px corners, round buttons for mic and send.
**Shadows:** only on panels that float. **Icons:** thin line icons, only where a word would not fit.

## 5. Never

Gradients, glow, blur, sparkles, pills, cards inside cards, all-caps labels, bouncing, shimmer, icons beside headings.

## 6. How we know it is done

- Every state above seen in a real browser: desktop and phone, light and dark, English and Hindi.
- No sideways scrolling from 360px to 1440px. Buttons at least 44px on phones.
- Text contrast at least 4.5:1. Everything works from the keyboard.
- All existing tests pass, with new ones for the new logic.
