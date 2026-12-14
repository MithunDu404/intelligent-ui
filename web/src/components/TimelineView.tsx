import { useMemo, useState } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { pointAt, usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { measure, useWidth } from "../use-width.ts";
import type { Timeline } from "../visual-spec.gen.ts";
import { BAR, DATES, LINE, layOut } from "./timeline-layout.ts";

/** Events where their dates put them. Wide: time goes right, in lanes. On a phone it goes down. */
export default function TimelineView({ spec, streaming }: { spec: Timeline; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { picked, marked, toggle, live } = usePicking();
  const [over, setOver] = useState("");
  const laid = useMemo(() => layOut(spec, width || 700, measure), [spec, width]);
  if (!streaming && !laid.events.length) throw new CannotDraw(spec.events.length ? "none of its dates can be read" : "it has no events");
  const on = picked.length ? picked : marked;
  const { events, lanes, ticks, left, height, badStarts, badEnds, tall } = laid;
  const wide = (e: (typeof events)[number]) => Math.max(...e.label.map((l) => measure(l, 600)));
  const told = events.find((e) => e.name === (over || picked[0]));
  const bottom = height - 30;
  return (
    <div className="timeline" role="group" aria-label={spec.title}>
      <div ref={ref}>
        {width > 0 && events.length > 0 && (
          <svg className={`picture${toggle ? " can-pick" : ""}${live ? " timeline-live" : ""}`} width={width} height={height} aria-hidden="true">
            {tall ? <line className="timeline-axis" x1={DATES + 8} x2={DATES + 8} y1={events[0].y} y2={events.at(-1)!.y} /> : <>
              {ticks.map((t, i) => <g key={i}><line className="timeline-grid" x1={t.x} x2={t.x} y1={4} y2={bottom} /><text className="timeline-quiet" x={t.textX} y={height - 9} textAnchor="middle">{t.text}</text></g>)}
              <line className="timeline-axis" x1={left} x2={width} y1={bottom} y2={bottom} />
              {lanes.map((l) => <text key={l.name} className="timeline-lane" y={l.y + 5}>{l.lines.map((words, i) => <tspan key={i} x={0} dy={i ? LINE : 0}>{words}</tspan>)}</text>)}
            </>}
            {events.map((e) => {
              const laneLines = tall && e.lane ? e.lane.split("\n") : [];
              const rows = tall ? Math.max(e.label.length + laneLines.length, e.date.split("\n").length) : e.label.length;
              return (
              <g key={e.name} className={`timeline-event${on.length && !on.includes(e.name) ? " timeline-dim" : ""}${picked.includes(e.name) ? " timeline-on" : ""}`} style={{ transform: `translate(0, ${e.y}px)` }}
                onClick={(m) => toggle?.(e.name, m.shiftKey)} onPointerEnter={() => setOver(e.name)} onPointerLeave={() => setOver("")}>
                <rect className="timeline-hit" x={tall ? 0 : Math.min(e.x - 8, e.end ? e.textX - wide(e) : e.x)} y={-BAR / 2}
                  width={tall ? width : e.inside ? e.width : wide(e) + e.width + 24} height={tall || rows > 1 ? Math.max(BAR, rows * LINE + 4) : BAR} />
                {e.width > 0 ? <rect className="timeline-bar" x={tall ? e.x - e.width / 2 : e.x} y={-BAR / 2} width={e.width} height={e.span ?? BAR} rx={4} /> : <circle className="timeline-dot" cx={e.x} cy={0} r={5} />}
                {tall && e.date.split("\n").map((d, i) => <text key={i} className="timeline-quiet" x={DATES - 8} y={5 + i * LINE} textAnchor="end">{d}</text>)}
                {e.label.map((l, i) => <text key={i} className={`timeline-label${e.inside ? " timeline-inside" : ""}`} x={e.textX} y={5 + i * LINE} textAnchor={e.end ? "end" : "start"}>{l}</text>)}
                {laneLines.map((l, i) => <text key={i} className="timeline-quiet" x={e.textX} y={5 + (e.label.length + i) * LINE}>{l}</text>)}
              </g>
              );
            })}
          </svg>
        )}
      </div>
      {events.some((e) => e.note || !tall) && <p className="timeline-note" aria-live="polite">{told ? <><b>{told.date.replace("\n", " ")}</b> {told.note ?? told.label.join(" ")}</> : !streaming && <span className="quiet">{pointAt()} an event to read about it</span>}</p>}
      {badStarts.length > 0 && !streaming && <p className="problem" role="status">Left out, because the date can't be read: {badStarts.join(", ")}.</p>}
      {badEnds.length > 0 && !streaming && <p className="problem" role="status">Shown without its end, because that can't be right: {badEnds.join(", ")}.</p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
