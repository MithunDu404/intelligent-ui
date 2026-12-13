import { useMemo, useState, type MouseEvent } from "react";
import { CannotDraw, pictureNames } from "../kinds.ts";
import { listed } from "../edit-spec.ts";
import { usePicking } from "../pick.ts";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Picture } from "../visual-spec.gen.ts";
import { TAG_LINE, besides, cleanPart, inTheme, partAt, spotOf, spread, transformOf } from "./picture.ts";
import type { XY } from "./plane-math.ts";
import { AS_DRAWN, type Pose } from "./scene.ts";
import { folded } from "./timeline-layout.ts";

const ROOMY = 600;       // px: from here on names stand beside the picture, below it numbers do
const COLUMN = 158;
const GAP = 14;
const TALL = 520;
const DOT = 11;

/** A picture made of parts, with their names around it. Names follow their parts when those move. */
export function Stage({ spec, streaming, poses, moving }: { spec: Pick<Picture, "title" | "alt" | "width" | "height" | "parts">; streaming: boolean; poses?: Pose[]; moving: boolean }) {
  const { ref, width } = useWidth();
  const { picked, marked, toggle, live } = usePicking();
  const c = CHART_COLORS[useTheme()];
  const [over, setOver] = useState("");
  const sized = [spec.width, spec.height].every((n) => n >= 10 && n <= 10_000);
  const [w, h] = sized ? [spec.width, spec.height] : [800, 500];
  const names = useMemo(() => pictureNames(spec), [spec]);
  const clean = useMemo(() => spec.parts.map((p) => cleanPart(p.svg, w, h)), [spec.parts, w, h]);
  const urls = useMemo(() => clean.map((p) => (p ? inTheme(moving ? p.moving : p.still, c) : "")), [clean, c, moving]);
  if (!streaming && clean.every((p) => !p)) throw new CannotDraw("none of its parts could be drawn");
  const spots = useMemo(() => spec.parts.map((p) => spotOf(p, w, h)), [spec.parts, w, h]);
  const poseOf = (i: number) => poses?.[i] ?? AS_DRAWN;

  const named = spec.parts.flatMap((p, i) => (names[i] && clean[i] && p.x !== null && p.y !== null ? [i] : []));
  const beside = width >= ROOMY && named.length > 0;
  const laid = useMemo(() => {
    if (!width) return null;
    const lines = named.map((i) => folded(names[i]!, COLUMN, measure));
    const column = beside ? Math.min(width * 0.3, Math.max(...lines.flat().map((l) => measure(l, 600))) + GAP * 2) : 0;
    const scale = Math.min((width - 2 * column) / w, Math.max(TALL, window.innerHeight * 0.6) / h);
    const [left, height] = [(width - w * scale) / 2, h * scale];
    const px = (i: number): XY => [left + spots[i][0] * scale, spots[i][1] * scale];
    const tags = beside ? besides(named.map((i, n) => ({ name: names[i]!, lines: lines[n], at: px(i) })), width / 2, height, left - GAP, width - left + GAP) : [];
    const dots = beside ? [] : spread(named.map(px), DOT * 2 + 3);
    const tall = Math.max(height, ...tags.map((t) => t.y + (t.lines.length * TAG_LINE) / 2 + 6));
    return { scale, left, height, tall, tags, dots };
  }, [width, beside, spec, names, w, h]);   // eslint-disable-line react-hooks/exhaustive-deps

  const on = picked.length ? picked : marked.length ? marked : over ? [over] : [];
  const seen = (name: string | null) => (!on.length || (name !== null && on.includes(name)) ? 1 : picked.length || marked.length ? 0.22 : 0.45);
  const told = spec.parts[names.indexOf(over || picked[0])];
  const indexOf = (name: string) => names.indexOf(name);
  const shift = (i: number): XY => { const p = poseOf(i); return [p.x * (laid?.scale ?? 1), p.y * (laid?.scale ?? 1)]; };
  const broken = clean.flatMap((p, i) => (p ? [] : [names[i] ?? "a detail"]));

  async function press(e: MouseEvent<SVGSVGElement>) {
    if (!toggle) return;
    const range = e.shiftKey;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());   // its box counts what sticks out of it
    const known = spec.parts.flatMap((_, i) => (names[i] ? [i] : []));
    const hit = await partAt([x, y], known.map((i) => ({ url: urls[i], spot: spots[i], pose: poseOf(i) })), w, h);
    if (hit >= 0) toggle(names[known[hit]]!, range);
  }
  const handle = (name: string) => ({ onClick: (e: { shiftKey: boolean }) => toggle?.(name, e.shiftKey), onPointerEnter: () => setOver(name), onPointerLeave: () => setOver("") });

  return (
    <>
      <div ref={ref}>
        {laid && (
          <svg className={`picture stage${toggle ? " can-pick" : ""}`} width={width} height={laid.tall} role="img" aria-label={spec.alt}>
            <svg x={laid.left} y={0} width={w * laid.scale} height={laid.height} viewBox={`0 0 ${w} ${h}`} onClick={(e) => void press(e)}>
              <rect width={w} height={h} fill="transparent" />
              {urls.map((url, i) => url && (
                <g key={i} transform={transformOf(spots[i], poseOf(i))} opacity={poseOf(i).opacity}>
                  <g className={live === "data" ? "stage-part stage-new" : "stage-part"} style={{ opacity: seen(names[i]) }}><image href={url} x={-w} y={-h} width={3 * w} height={3 * h} /></g>
                </g>
              ))}
            </svg>
            {laid.tags.map((t) => {
              const i = indexOf(t.name);
              const [dx, dy] = shift(i);
              const [x, y] = [t.at[0] + dx, t.at[1] + dy];
              const edge = t.x + (t.right ? -5 : 5);
              const elbow = t.right ? Math.max(x, edge - 26) : Math.min(x, edge + 26);
              return (
                <g key={t.name} className={`stage-name${picked.includes(t.name) ? " stage-on" : ""}`} opacity={poseOf(i).opacity * (seen(t.name) < 1 ? 0.5 : 1)} {...handle(t.name)}>
                  <path className="stage-halo" d={`M${edge},${t.y}L${elbow},${t.y}L${x},${y}`} /><path className="stage-lead" d={`M${edge},${t.y}L${elbow},${t.y}L${x},${y}`} />
                  <circle className="stage-end" cx={x} cy={y} r={3.5} />
                  <rect className="stage-hit" x={t.right ? t.x - 4 : 0} y={t.y - (t.lines.length * TAG_LINE) / 2 - 4} width={t.right ? Math.max(0, width - t.x + 4) : t.x + 4} height={t.lines.length * TAG_LINE + 8} />
                  {t.lines.map((l, n) => <text key={n} x={t.x} y={t.y + 5 + (n - (t.lines.length - 1) / 2) * TAG_LINE} textAnchor={t.right ? "start" : "end"}>{l}</text>)}
                </g>
              );
            })}
            {laid.dots.map(([x, y], n) => {
              const [dx, dy] = shift(named[n]);
              return <g key={n} className="stage-dot" opacity={poseOf(named[n]).opacity * seen(names[named[n]])} {...handle(names[named[n]]!)}><circle cx={x + dx} cy={y + dy} r={DOT} /><text x={x + dx} y={y + dy + 5} textAnchor="middle">{n + 1}</text></g>;
            })}
          </svg>
        )}
      </div>
      {!beside && named.length > 0 && width > 0 && (
        <ol className="stage-list">
          {named.map((i, n) => <li key={i}><button type="button" aria-pressed={picked.includes(names[i]!)} disabled={!toggle} onClick={(e) => toggle?.(names[i]!, e.shiftKey)}><span aria-hidden="true">{n + 1}</span>{names[i]}</button></li>)}
        </ol>
      )}
      {spec.parts.some((p) => p.note) && !streaming && (
        <p className="stage-note" aria-live="polite">{told?.note ? <><b>{over || picked[0]}</b> {told.note}</> : <span className="quiet">{beside ? "Point at a name" : "Tap a name"} to read about it</span>}</p>
      )}
      {broken.length > 0 && !streaming && <p className="problem" role="status">Left out, because the drawing of {broken.length === 1 ? "it" : "them"} was broken: {listed([...new Set(broken)])}.</p>}
    </>
  );
}
