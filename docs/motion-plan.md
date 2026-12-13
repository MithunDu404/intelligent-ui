# Motion plan

How the app moves. It builds on the motion report in `docs/research/` and on [design-direction.md](design-direction.md), and wins
where they differ, because both were written before the page became a chat.

## The idea: nothing is replaced, things go somewhere

Filmed frame by frame, the old page blinked from one state to the next. The text box teleported from the middle to the bottom, and a
bar chart was thrown away and drawn again as a line. A person had to work out what had happened.

So there is one rule: **whatever is still there after a change travels to its new place, and whatever is new grows out of what
was there before.** Three things carry it:

1. **Your words.** They lift off the text box, or the example you clicked, and become your message.
2. **The line.** While the AI works, a thin line has a ripple running along it, the same one you see when you talk. When it
   starts a visual, that line stretches out and becomes the axis. The bars grow from it.
3. **The visual.** When you change a chart it travels down to the new reply and turns into its new form there.

## Rules

1. Motion follows a real event: sent, asked for, arrived, changed. No timers and no decoration. The ripple is the one loop, and only while something is being waited for.
2. Nothing grows or fades in an old chat. Its charts are simply there.
3. Data never lies on the way. Bars start at zero, and one part keeps its identity: leave out July, and July goes; August does not become July.
4. The user wins. Everything can be clicked while it moves, and a new change starts from where things are at that moment.
5. With reduced motion on, everything is simply in its new place.
6. No animation library. The browser's own animation API, CSS and ECharts do it all.

## Timing

| Name | Time | Curve | For |
|---|---|---|---|
| quick | 120ms | ease out | Picking a part, small things appearing |
| leave | 160ms | ease in | Anything going away |
| move | 280ms | `cubic-bezier(0.32, 0.72, 0, 1)` | Anything that travels, panels |
| data | 280ms | cubic out | Bars, points and rows arriving or changing value |
| morph | 480ms | cubic in and out | Bars turning into a line, and back |

Things that move together move at the same time. Only new rows and pins follow each other, 25ms apart, for the first five.

## Moment by moment

| Moment | What happens |
|---|---|
| Send | Your words rise from the text box to the top and gain their bubble. The chat above slides up with them. On the start page the text box glides down at the same time |
| Click an example or a suggested answer | The words fly from that button instead |
| Send by voice | They fly from the line that was showing what you said |
| Waiting | A short line with a ripple, next to what the AI is doing |
| Words arrive | Each new word starts pale and dries to ink in a moment. The text itself is never held back |
| A visual is chosen | The waiting line stretches to the width of the visual and becomes the axis, or the rule under a table's header. The ripple goes on until data comes |
| Bars, points | Grow from the axis as each piece arrives |
| Table rows | Come up 4px and fade in |
| Diagram | Boxes appear in reading order and the arrows between them are drawn. A box that was already there slides to its new spot |
| Map | Pins pop in. The map moves only when a pin would be out of sight |
| Formula | Uncovered from left to right, the new part only |
| "Make it a line chart" | The chart travels down from its old reply to the new one, and its bars fold into the line |
| Bars, Lines | The same, in place. Going back, the line fades while the bars grow up to it |
| Chart, Table | The names and numbers travel between their places in the chart and in the table |
| Leave out, largest first, edit | Parts slide to their new places. In a table, a changed cell is lit for a moment |
| Remove, put back | The visual fades, then the chat closes over the gap |
| Compare | The first visual slides to the left half, the second appears on the right, and both stretch to one scale |
| Full screen | Opens out of the visual's own place |
| Going to an earlier visual | The chat slides there |
| Sidebar, drawer, panels | Slide in, and now also slide out. The chat moves over as one piece |
| Talk | The line opens inside the text box, and closes when you end. Muting parts it in the middle |

## How it is built

- `web/src/motion.ts`: the engine. Anything marked `data-stay="name"` is measured just before React changes the page and again after, and travels from one place to the other.
- `web/src/Before.tsx`: the one React class here. Only classes are told about the moment just before the page changes.
- `web/src/components/ChartView.tsx`: bars and lines share one chart, so one can turn into the other. `fold.ts` draws the turn itself, because ECharts tilts the bars on the way.
- `web/src/use-ink.ts`: colours the newest words with CSS highlights, so the text itself is never touched.
- A visual that moves to another reply is built again by React. `keep` and `recall` pass on how it last looked, so it goes on from there.

## Left out on purpose

- **Sounds.** The report suggests four short ones for voice. Worth trying once the voice runs with real keys.
- **View Transitions.** They freeze the page while they run and cannot be turned round half way.
- **Numbers rolling up while data arrives.** For a moment they would show numbers nobody gave.
- **Springs that overshoot.** A bar that goes past its value and back shows a wrong number.
