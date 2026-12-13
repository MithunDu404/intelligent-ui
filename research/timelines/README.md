# Timelines

**Priority: 10. Effort: S to M. Library: none for the first version (a React + SVG component of about 250 lines). Mermaid's `timeline` and `gantt` types already exist for simple cases. `vis-timeline` 8.6.0 (Apache-2.0 OR MIT, ~160 KB gzip, no `eval`) only if users need a zoomable timeline with thousands of items.**

## Summary

History, biographies, project plans and "what happened when" questions want a timeline: events on a time axis, some with spans (a war, a reign), grouped into lanes (people, countries), with the right scale from minutes to millions of years.

Mermaid's `timeline` draws sections with text but no real time scale, and `gantt` is for tasks with dates in the common era only. Neither handles "65 million years ago", BCE dates, or overlapping spans with proportional spacing. A small dedicated component does.

## Schema

```python
class TimePoint(Strict):
    year: int                          # negative for BCE; for deep time use "ago" below
    month: int | None                  # 1 to 12
    day: int | None
    ago_years: float | None            # alternative for deep time: 6.6e7 = 66 million years ago

class TimelineEvent(Strict):
    id: str
    label: str                         # up to 40 characters
    start: TimePoint
    end: TimePoint | None              # null = a point event
    lane: str | None                   # e.g. "Rome", "China"
    note: str | None
    importance: Literal["major", "minor"]

class Timeline(Strict):
    component: Literal["timeline"]
    title: str
    events: list[TimelineEvent]        # up to 150
    scale: Literal["auto", "linear", "log_ago"]   # log_ago for deep time
    caption: str | None
```

Avoid ISO strings for dates: models produce inconsistent formats, and JavaScript `Date` cannot represent most of history (years before −271,821) or BCE cleanly. Integers are unambiguous.

## Rendering (`web/src/components/TimelineView.tsx`)

- Convert each `TimePoint` to a single number: fractional year (`year + (month-1)/12 + (day-1)/365`), or `-ago_years + currentYear` for deep time. Year 0 does not exist in the historical calendar (1 BCE is followed by 1 CE); store BCE as negative and label with "BCE", and accept the one-year off-by-one for spans crossing it.
- Scale: `linear` maps years to pixels; `log_ago` maps `log10(yearsAgo)` (for "Big Bang to today"); `auto` picks `log_ago` when the range exceeds 100,000 years and both ends are in the past.
- Axis ticks: choose a step from {1, 2, 5} × 10ⁿ years (or months and days when the range is under 3 years) to get 5 to 10 ticks; label with "1200 BCE", "1850", "66 Ma".
- Layout: one row per lane; within a lane, greedy row packing so spans that overlap stack (sort by start; put each event in the first sub-row whose last end is before its start).
- Point events: a dot and a label; resolve label collisions by alternating above and below and hiding `minor` labels when they still collide (show on hover).
- Spans: rounded bars with the label inside when it fits, outside when not.
- Orientation: horizontal on wide screens, vertical (time going down, a "story" layout) under 600 px wide.
- Interaction: horizontal scroll plus pinch or Ctrl+wheel zoom around the cursor (keep the transform in state, recompute ticks). Tap an event to show its `note`.
- Colours per lane from the chart palette; `importance: major` bolder.
- Accessibility: a visually hidden ordered list of events in time order.
- Streaming: render events as they arrive; recompute the axis only when the range grows by more than 10% to avoid jitter.

Draw with SVG, not canvas, so text is selectable and theme colours apply with CSS variables.

## When to use vis-timeline instead

Choose `vis-timeline` if you need: thousands of items, editing by drag, nested groups, or a production-grade zoom down to milliseconds. It works with `Date` objects (common-era dates), so deep time still needs the custom component.

## Writer guidance

```
For timeline, use integer years (negative for BCE). For events millions of years ago,
use ago_years instead of year. Mark the 5 to 10 events that matter most as major.
Use lanes when comparing parallel histories.
```

## Router

```python
("timeline", re.compile(r"\b(timeline|chronolog(y|ical)|history of|what happened (in|during|when)|sequence of events|when did .+ (happen|begin|start|end))\b", re.I), "timeline"),
```

Place before `diagram` and `line`. The current `diagram` rule matches "sequence" and "steps", so "sequence of events" goes to Mermaid today, and the `line` rule matches "history", so "history of Rome" becomes a line chart today.

## Security

Data only; text nodes in SVG via React. No libraries.

## Effort

| Step | Effort |
| --- | --- |
| Schema, router, prompt, demo (the space race) | S |
| Scale and tick maths, BCE and deep time, with unit tests | S |
| Lane packing, label collisions, zoom, vertical layout | M |

## Acceptance criteria

- "Timeline of the Roman Republic and Empire" shows spans for the Republic and the Empire with BCE/CE labels in the right order.
- "History of life on Earth" uses a log scale with "Ma" labels.
- Overlapping spans in one lane never draw on top of each other.
- Under 600 px wide, the timeline is vertical and readable without horizontal scrolling.
