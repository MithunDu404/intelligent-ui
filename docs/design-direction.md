# Design direction

Drawn from three research reports (visual design, UX and motion), checked against the code on 12 December 2026.
Status: approved. Look, layout and colours are now set in [ui-plan.md](ui-plan.md), which wins where the two differ.
Motion is now set in [motion-plan.md](motion-plan.md).

## The idea: one line

A single thin line runs through the whole product.

1. At rest, it is the rule under the text box.
2. When you talk, it becomes your voice, drawn live from the microphone.
3. When you stop, it settles flat. That is "thinking".
4. It moves up to become the base of the answer, and the visual grows out of it.

| Visual | What the line becomes |
|---|---|
| Bar chart, line chart | The horizontal axis |
| Table | The rule under the header |
| Diagram | The first connector |
| Map | The top edge of the map |
| Formula, widget | The rule above it |

Typed questions skip step 2. This replaces the orb, the bouncing bars, the shimmer and the running gradient.

## Rules

1. **Colour belongs to data.** Buttons, text and borders are ink and grey. Colour appears only in visuals, while
   the microphone is live, and for errors.
2. **The answer is the page.** One question, one sentence, one visual. No cards around them.
3. **Nothing moves without a cause.** Motion follows real events (sent, type chosen, data arrived), never a timer.
4. **Never look surer than we are.** Every visual says where its numbers came from.

## Layout

Desktop:

```text
 Intelligent UI                                        History   Settings

     Compare the Basic, Plus and Max phone plans            <- question
     Max costs more than double Basic, but has no data cap. <- answer

     Phone plans                             Chart | Table
     ---------------------------------------------------------
                          the visual
     From your message                    Copy   Data   Remove

     ---------------------------------------------------------
     Ask a follow-up                                   Mic  Send
```

- One visual at a time, up to 1040px wide. Text up to 720px.
- **History** is one list of past questions, each opening its visual. Closed at first. It replaces the message panel,
  the feed and the separate thumbnail strip the UX report suggested.
- A question answered only in words keeps the current visual and changes the sentence above it.
- Phone: the same order, text box fixed at the bottom, History as a sheet from the bottom.
- Empty page: a headline, the text box, and three example questions as plain text, one of them in Hindi.
- Enter sends, Shift+Enter adds a line. Today it needs Ctrl+Enter.

## Look

| | Light | Dark |
|---|---|---|
| Page / raised surface | `#F7F9FA` / `#FFFFFF` | `#0B1317` / `#132026` |
| Ink / quiet text | `#101E24` / `#4B5E66` | `#EAF2F5` / `#92A8B2` |
| Thin rule / control border | `#CEDAE0` / `#7A9099` | `#243740` / `#5A7582` |
| Chart colours 1-4 | `#02A09E` `#DE5511` `#3345BC` `#691F37` | `#5ADCDE` `#FEB288` `#6D82F9` `#DF547F` |
| Fifth series onwards | `#5A6B73` | `#92A8B2` |

- **Type:** Anek Devanagari for everything, English and Hindi. Condensed and bold for titles, normal width elsewhere.
  Sizes 36 / 20 / 16 / 14 / 12px. Body 16px, line height 1.55, or 1.65 for Hindi. No letter-spacing on Hindi.
- **Shape:** visuals have no box. Controls have 6px corners. Maps and widgets get a thin border. Shadows only on menus.
- **Icons:** the existing set in `icons.tsx`, thinned to 1.5px. No sparkle.

## Motion

| Moment | What happens | Time |
|---|---|---|
| Send | The question rises from the text box to its place as the heading | 220ms |
| Type chosen | The line moves into place; the visual's space is reserved | 280ms |
| Data arrives | Bars, points and rows grow from the line as each piece lands. The scale only ever grows | 260ms each |
| Table to chart, bar to line | Labels stay put and the marks change shape | 480ms |
| Remove | Fades out, with Undo | 160ms |
| Anything interrupted | Stops at once and goes to its end state | under 16ms |
| Reduced motion | Short fades only | 120ms |

No animation library. CSS and the browser's own animation API do the work, and ECharts changes its own shapes.
React's `<ViewTransition>` is used only for switching between visuals, because it cannot be interrupted smoothly.

## Where the reports disagree, and the choice

| Question | Reports say | Choice |
|---|---|---|
| Page layout | Visual: one scrolling column. UX: 70/30 stage, chat rail and thumbnail strip | One stage, one History list |
| Waiting | UX: shaped skeletons. Motion and Visual: none | None. The line and reserved space do that job |
| Voice | 7 bars, or 12-16 bars | The line. Bars are now the stock choice in voice kits |
| Hindi font | Visual: Anek. UX: Noto Sans or Mukta | Anek, one family for both scripts |
| Accent | Teal, also used as chart colour 1 | No accent. Ink only |

## Corrections to the reports

- **Chart colours.** The recommended light set fails for red-green colour blindness: vermilion and gold differ by 1.8
  (CIEDE2000; about 10 is comfortable). The set above keeps at least 26 in light and 19 in dark, for every type tested.
- **No fake sources.** The reports suggest "Checking sources..." and `[1]` citations. The app has no web search. Honest
  labels are "From your message" and "From the model's memory, not checked".
- **The question-to-title effect** needs matching words in the question and title, which we don't have. The whole
  question moves instead. The 620ms timing also assumes data arrives instantly; ours follows real events.
- **The study behind that effect** found people trusted the AI more, not that answers were more correct. It is also
  unnamed. So the source label always ships with it.
- **Maps.** CARTO needs a key. Start with the current map tiles, greyed with CSS.
- **Mermaid** is version 12 here, not 11.

## Missed by all three reports

- Widgets run in a frame fixed to white, so they glare in dark mode. They need our colours and font passed in.
- Line charts use `smooth: true`, which draws curves the data does not contain. Use straight lines.
- Chart titles and legends are drawn inside the chart. They should be page text, with lines labelled directly.
- Bar and line are separate components, so one cannot turn into the other until they share a chart.

## Build order

1. Layout: stage, text box, History, phone, empty and error states.
2. Look: colours, type, and one frame for every kind of visual, including widgets and maps.
3. The line: voice states, send, and visuals growing from it.
4. Chart and table switch, bar to line, source label, undo for remove.
5. Later: edit by talking, versions, pointing at part of a chart, comparing two visuals.

## To check before building

- Anek has equal-width digits. The report says yes; not confirmed here.
- Anek's download size: 114 KB for English. Hindi is 258 KB without the condensed width and 726 KB with it, so use the
  smaller one, loaded only when Hindi appears.
- The moving line holds up on a mid-range Android phone.
- Hindi wording, read by a Hindi speaker.
