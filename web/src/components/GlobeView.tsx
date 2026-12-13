import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { shortNumber, withUnit } from "../spec-text.ts";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Globe } from "../visual-spec.gen.ts";
import { mix } from "./charts/drawing.ts";
import { arcOver, countryAt, facing, getEarth, middleOf, readGlobe, scaleOf, seen, spotAt, toVec, type Country, type Eye, type Vec } from "./globe.ts";

const SHARP = 2;
const ROOM = 0.85;          // of the box, the rest is for arcs and names
const HIGHEST = 80;         // degrees of latitude the eye goes up to
const NEAREST = 6;
const GRID = 30;            // degrees
const CLICK = 5;            // px
const LINE = 18;
const ALL_NAMES = 14;       // with more places, only the one pointed at is named
const FLY = 900;            // ms
const ROUND = 60;           // seconds for one turn
const DOT = { least: 4, most: 17 };
const ease = (t: number) => 1 - (1 - t) ** 3;
const apart = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

/** The Earth, to turn with a finger, the mouse or the arrow keys: places, the shortest ways between them, and coloured countries. */
export default function GlobeView({ spec, streaming }: { spec: Globe; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { picked, marked, toggle, live } = usePicking();
  const c = CHART_COLORS[useTheme()];
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<SVGGElement>(null);
  const shown = useMemo(() => readGlobe(spec), [spec]);
  if (!streaming && !shown.places.length && !shown.countries.length) throw new CannotDraw("none of its places was found on the globe");
  const height = Math.ceil(Math.min(width * 0.94, Math.max(400, window.innerHeight * 0.6)));
  const radius = (Math.min(width, height) / 2) * ROOM;

  const arcs = useMemo(() => shown.arcs.map((a) => ({ ...a, line: arcOver(shown.places[a.from].at, shown.places[a.to].at) })), [shown]);
  const spots = useMemo(() => shown.places.map((p) => toVec(p.at)), [shown]);
  const scale = useMemo(() => scaleOf(shown.countries.flatMap((x) => x.value ?? [])), [shown]);
  const sizes = useMemo(() => {
    const most = Math.max(0, ...shown.places.map((p) => Math.abs(p.value ?? 0)));
    return shown.places.map((p) => (p.value === null || !most ? 5 : Math.max(DOT.least, Math.sqrt(Math.abs(p.value) / most) * DOT.most)));
  }, [shown]);
  const start = useMemo((): Eye => {
    const at = (spec.view && Number.isFinite(spec.view.lon + spec.view.lat) ? spec.view : null) ?? middleOf([...shown.places.map((p) => p.at), ...shown.countries.map((x) => x.country.at)]) ?? shown.places[0]?.at ?? shown.countries[0]?.country.at ?? { lon: 20, lat: 10 };
    return { lon: at.lon, lat: Math.max(-50, Math.min(50, at.lat)) };
  }, [spec.view, shown]);

  const calm = useRef(still()).current;
  const eye = useRef({ lon: start.lon - (live && !calm ? 50 : 0), lat: start.lat, near: 1 });
  const grown = useRef(live && !calm ? 0 : 1);
  const [moved, setMoved] = useState(false);
  const [turning, setTurning] = useState(false);
  const [over, setOver] = useState<{ name: string; country?: Country } | null>(null);

  const on = picked.length ? picked : marked;
  const lit = (name: string) => !on.length || on.includes(name) || over?.name === name;
  const pale = mix(c.page, c.palette[0], 0.2);
  const land = mix(c.surface, c.soft, 0.42);
  const none = mix(c.surface, c.muted, 0.24);
  const shade = (value: number | null) => {
    if (value === null || !scale) return c.palette[0];
    const t = scale.at(value);
    return scale.both ? mix(none, c.palette[t < 0.5 ? 1 : 0], Math.abs(t - 0.5) * 2) : mix(pale, c.palette[0], t);
  };
  // One with its own name on the globe, unless there are too many.
  const bare = (name: string) => name.replace(/ \(\d+\)$/, "");
  const words = [
    ...shown.places.map((p, i) => ({ name: p.name, text: bare(p.name), at: spots[i], lift: sizes[i] })),
    ...shown.countries.filter((x) => !shown.places.some((p) => bare(p.name) === bare(x.name))).map((x) => ({ name: x.name, text: bare(x.name), at: toVec(x.country.at), lift: -5 })),
  ];
  const few = words.length <= ALL_NAMES;

  const draw = useRef(() => {});
  draw.current = () => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !width) return;
    const { places, spans, countries } = getEarth();
    const f = facing(eye.current);
    const R = radius * eye.current.near;
    const [cx, cy] = [width / 2, height / 2];
    const put = ([x, y]: Vec | number[]): [number, number] => [cx + x * R, cy - y * R];
    ctx.setTransform(SHARP, 0, 0, SHARP, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.fillStyle = c.surface; ctx.fill();

    ctx.beginPath();
    const trace = (line: Vec[]) => { let pen = false; for (const v of line) { const p = seen(f, v); if (p[2] < 0) { pen = false; continue; } if (pen) ctx.lineTo(...put(p)); else ctx.moveTo(...put(p)); pen = true; } };
    for (let lon = -180; lon < 180; lon += GRID) trace(Array.from({ length: 33 }, (_, i) => toVec({ lon, lat: -80 + i * 5 })));
    for (let lat = -60; lat <= 60; lat += GRID) trace(Array.from({ length: 73 }, (_, i) => toVec({ lon: i * 5, lat })));
    ctx.strokeStyle = c.grid; ctx.lineWidth = 1; ctx.stroke();

    const n = places.length / 3;
    const [px, py, pz] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]];
      px[i] = x * f.right[0] + y * f.right[1];
      py[i] = x * f.up[0] + y * f.up[1] + z * f.up[2];
      pz[i] = x * f.out[0] + y * f.out[1] + z * f.out[2];
    }
    const of = new Map(shown.countries.map((x) => [x.country, x]));
    const outline = (country: Country) => {
      ctx.beginPath();
      for (const ring of country.rings) {
        if (!ring.some((i) => pz[i] >= 0)) continue;
        ring.forEach((i, at) => {
          const far = pz[i] < 0 ? Math.hypot(px[i], py[i]) || 1 : 1;   // what lies behind follows the edge
          const [x, y] = put([px[i] / far, py[i] / far]);
          if (at) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.closePath();
      }
    };
    for (const country of countries) {
      const own = of.get(country);
      ctx.globalAlpha = 1;
      outline(country);
      ctx.fillStyle = own ? (lit(own.name) ? shade(own.value) : mix(land, shade(own.value), 0.25)) : scale ? none : land;
      ctx.fill();
    }
    ctx.beginPath();
    for (const [from, to] of spans) {
      let pen = false;
      for (let i = from; i < to; i++) {
        if (pz[i] < 0) { pen = false; continue; }
        const [x, y] = put([px[i], py[i]]);
        if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        pen = true;
      }
    }
    ctx.strokeStyle = c.surface; ctx.lineWidth = 0.9; ctx.stroke();
    for (const x of shown.countries) if (picked.includes(x.name) || over?.name === x.name) { outline(x.country); ctx.strokeStyle = c.text; ctx.lineWidth = 1.75; ctx.stroke(); }

    const round = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.3, cx, cy, R);
    round.addColorStop(0, `${c.text}00`); round.addColorStop(1, `${c.text}24`);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.fillStyle = round; ctx.fill();
    ctx.strokeStyle = c.border; ctx.lineWidth = 1; ctx.stroke();

    for (const a of arcs) {
      const line = a.line.slice(0, Math.ceil(a.line.length * grown.current)).map((v) => seen(f, v));
      const inView = (p: Vec) => p[2] >= 0 || Math.hypot(p[0], p[1]) > 1;
      ctx.globalAlpha = lit(a.name) ? 1 : 0.22;
      ctx.strokeStyle = ctx.fillStyle = scale ? c.text : c.palette[0];
      ctx.lineWidth = picked.includes(a.name) || over?.name === a.name ? 3.5 : 2.25;
      ctx.beginPath();
      line.forEach((p, i) => { if (!inView(p)) return; if (i && inView(line[i - 1])) ctx.lineTo(...put(p)); else ctx.moveTo(...put(p)); });
      ctx.stroke();
      const half = Math.floor(a.line.length * 0.55);
      if (line.length > half + 1 && inView(line[half])) {
        const [[x, y], [u, v]] = [put(line[half]), put(line[half + 1])];
        const way = Math.atan2(v - y, u - x);
        if (Math.hypot(u - x, v - y) > 0.8) {
          ctx.beginPath();
          for (const [far, turn] of [[7, 0], [6, 2.5], [6, -2.5]]) ctx.lineTo(x + Math.cos(way + turn) * far, y + Math.sin(way + turn) * far);
          ctx.closePath(); ctx.fill();
        }
      }
    }
    shown.places.forEach((p, i) => {
      const v = seen(f, spots[i]);
      if (v[2] < 0) return;
      const [x, y] = put(v);
      const big = sizes[i] > 6;
      ctx.globalAlpha = lit(p.name) ? 1 : 0.3;
      ctx.beginPath(); ctx.arc(x, y, sizes[i], 0, 2 * Math.PI);
      ctx.fillStyle = big ? `${c.palette[0]}99` : scale ? c.text : c.palette[0]; ctx.fill();
      ctx.lineWidth = picked.includes(p.name) || over?.name === p.name ? 2.5 : big ? 1.5 : 2;
      ctx.strokeStyle = picked.includes(p.name) || over?.name === p.name ? c.text : big ? c.palette[0] : c.surface; ctx.stroke();
    });
    ctx.globalAlpha = 1;

    const taken: { x: number; y: number; w: number }[] = [];
    words.forEach((w, i) => {
      const node = tags.current!.children[i] as SVGTextElement;
      const v = seen(f, w.at);
      const wanted = v[2] > 0 && (few || over?.name === w.name || on.includes(w.name));
      const [x0, y0] = put(v);
      const half = measure(w.text, 600, 14) / 2;
      const inside = x0 > 0 && x0 < width && y0 > 0 && y0 < height;
      const x = Math.min(width - half - 3, Math.max(half + 3, x0));
      const hit = (y: number) => taken.some((t) => Math.abs(t.x - x) < t.w + half + 4 && Math.abs(t.y - y) < LINE);
      const y = [y0 - w.lift - 7, y0 + w.lift + 18, y0 - w.lift - 7 - LINE, y0 + w.lift + 18 + LINE].find((at) => at > 14 && at < height - 4 && !hit(at));
      const there = wanted && inside && y !== undefined;
      node.style.display = there ? "" : "none";
      if (!there) return;
      taken.push({ x, y, w: half });
      node.setAttribute("x", x.toFixed(1)); node.setAttribute("y", y.toFixed(1));
      node.style.opacity = lit(w.name) ? "" : "0.4";
    });
  };
  const asked = useRef(0);
  const redraw = useRef(() => { cancelAnimationFrame(asked.current); asked.current = requestAnimationFrame(() => draw.current()); }).current;
  useLayoutEffect(() => { draw.current(); });

  const flight = useRef(0);
  /** Turns until this spot faces the user. */
  const fly = useRef((to: Eye, near = eye.current.near) => {
    cancelAnimationFrame(flight.current);
    const from = { ...eye.current };
    const way = apart(to.lon, from.lon);
    const lat = Math.max(-HIGHEST, Math.min(HIGHEST, to.lat));
    const first = performance.now();
    const step = (now: number) => {
      const t = calm ? 1 : Math.min(1, Math.max(0, (now - first) / FLY));
      eye.current = { lon: from.lon + way * ease(t), lat: from.lat + (lat - from.lat) * ease(t), near: from.near + (near - from.near) * ease(t) };
      if (t < 1) flight.current = requestAnimationFrame(step);
      draw.current();
    };
    step(first);
  }).current;
  useEffect(() => { fly(start); setMoved(false); }, [start, fly]);
  useEffect(() => {
    if (grown.current === 1 || streaming) return;
    let frame = 0;
    const first = performance.now();
    const step = (now: number) => { grown.current = Math.min(1, ease(Math.max(0, now - first) / (FLY * 1.6))); redraw(); if (grown.current < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); grown.current = 1; };
  }, [streaming, redraw]);
  useEffect(() => () => { cancelAnimationFrame(flight.current); cancelAnimationFrame(asked.current); }, []);
  useEffect(() => {
    if (!turning) return;
    let [last, frame, inSight] = [0, 0, true];
    const watch = new IntersectionObserver(([e]) => { inSight = e.isIntersecting; });
    watch.observe(ref.current!);
    const tick = (now: number) => {
      if (inSight && !drag.current) { eye.current.lon += last ? (Math.min(50, now - last) / 1000) * (360 / ROUND) : 0; draw.current(); }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [turning, ref]);

  const was = useRef(picked);
  useEffect(() => {
    const added = picked.find((n) => !was.current.includes(n));
    was.current = picked;
    const w = added === undefined ? undefined : words.find((x) => x.name === added);
    if (w && seen(facing(eye.current), w.at)[2] < 0.35) { const at = shown.places.find((p) => p.name === added)?.at ?? shown.countries.find((x) => x.name === added)!.country.at; fly(at); setMoved(true); }
  });

  function look(lon: number, lat: number, near = 1) {
    cancelAnimationFrame(flight.current);
    const e = eye.current;
    eye.current = { lon: e.lon + lon, lat: Math.max(-HIGHEST, Math.min(HIGHEST, e.lat + lat)), near: Math.max(1, Math.min(NEAREST, e.near * near)) };
    setMoved(true);
    redraw();
  }
  function under(e: PointerEvent<SVGSVGElement>): typeof over {
    const box = e.currentTarget.getBoundingClientRect();
    const R = radius * eye.current.near;
    const [x, y] = [(e.clientX - box.left - width / 2) / R, (height / 2 - (e.clientY - box.top)) / R];
    const f = facing(eye.current);
    const slack = (e.pointerType === "mouse" ? 8 : 16) / R;
    const near = shown.places.map((p, i) => { const v = seen(f, spots[i]); return { p, far: v[2] < 0 ? 9 : Math.hypot(v[0] - x, v[1] - y) - sizes[i] / R }; }).sort((a, b) => a.far - b.far)[0];
    if (near && near.far < slack / 2) return { name: near.p.name };
    const arc = arcs.find((a) => a.line.some((v) => { const p = seen(f, v); return (p[2] >= 0 || Math.hypot(p[0], p[1]) > 1) && Math.hypot(p[0] - x, p[1] - y) < slack / 1.4; }));
    if (arc) return { name: arc.name };
    const at = spotAt(f, x, y);
    const country = at && countryAt(at);
    return country ? { name: shown.countries.find((s) => s.country === country)?.name ?? country.name, country } : null;
  }
  const drag = useRef<{ x: number; y: number; far: number } | null>(null);
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d) { if (e.pointerType === "mouse") { const now = under(e); if (now?.name !== over?.name) setOver(now); } return; }
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    drag.current = { x: e.clientX, y: e.clientY, far: d.far + Math.hypot(dx, dy) };
    const by = 180 / Math.PI / (radius * eye.current.near);
    if (drag.current.far > CLICK) look(-dx * by / Math.max(0.3, Math.cos((eye.current.lat * Math.PI) / 180)), dy * by);
  }
  const parts = partsOf(spec);
  function up(e: PointerEvent<SVGSVGElement>) {
    const click = !!drag.current && drag.current.far <= CLICK;
    drag.current = null;
    if (!click) return;
    const now = under(e);
    if (e.pointerType !== "mouse") setOver(now);
    if (now && parts.some((p) => p.name === now.name)) toggle?.(now.name, e.shiftKey);
  }
  function keys(e: KeyboardEvent) {
    const by = { ArrowLeft: [-12, 0, 1], ArrowRight: [12, 0, 1], ArrowUp: [0, 9, 1], ArrowDown: [0, -9, 1], "+": [0, 0, 1.25], "=": [0, 0, 1.25], "-": [0, 0, 0.8] }[e.key];
    if (!by || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    look(by[0], by[1], by[2]);
  }

  const told = over?.name ?? picked.at(-1);
  const about = told === undefined ? undefined : parts.find((p) => p.name === told) ?? { name: told, detail: scale && over?.country ? "no number for it" : undefined };
  const behind = words.filter((w) => seen(facing(start), w.at)[2] < 0).length;
  const mark = (v: number) => (spec.unit && /^[%°₹$€£]/.test(spec.unit) ? withUnit(v, spec.unit) : shortNumber(v));
  return (
    <div className="globe" role="group" aria-label={spec.title}>
      <div ref={ref} className="scene3d-box" style={{ height: height || undefined }}>
        {width > 0 && <>
          <canvas ref={canvas} width={width * SHARP} height={height * SHARP} />
          <svg className="picture scene3d-over" width={width} height={height} tabIndex={0} role="img" aria-label={`A globe. ${parts.slice(0, 30).map((p) => p.name).join(", ")}. The arrow keys turn it.`} onKeyDown={keys}
            onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, far: 0 }; } }}
            onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setOver(null)}>
            <rect width={width} height={height} fill="transparent" />
            <g ref={tags} aria-hidden="true">{words.map((w, i) => <text key={i} className="timeline-label globe-name" textAnchor="middle">{w.text}</text>)}</g>
          </svg>
        </>}
      </div>
      {scale && scale.marks[0] !== scale.marks[2] && (
        <div className="globe-key" aria-label={`Colours from ${mark(scale.marks[0])} to ${mark(scale.marks[2])}`} role="img">
          <span className="globe-scale" style={{ background: `linear-gradient(to right, ${scale.both ? `${c.palette[1]}, ${none}` : pale}, ${c.palette[0]})` }} />
          <span>{scale.below && "under "}{mark(scale.marks[0])}</span><span>{mark(scale.marks[1])}</span><span>{mark(scale.marks[2])}</span>
        </div>
      )}
      <p className="plane-zoom">
        {!streaming && <button type="button" className="link scene3d-play" onClick={() => { setTurning(!turning); setMoved(true); }}>{turning ? "Stop turning" : "Turn it"}</button>}
        <button type="button" className="link" onClick={() => look(0, 0, 1.35)}>Closer</button>
        <button type="button" className="link" onClick={() => look(0, 0, 1 / 1.35)}>Further</button>
        <button type="button" className="link" disabled={!moved} onClick={() => { setTurning(false); fly(start, 1); setMoved(false); }}>Start view</button>
      </p>
      <p className="stage-note" aria-live="polite">{about ? <><b>{about.name}</b>{about.detail && <>. {about.detail}</>}</> : <span className="quiet">Drag to turn it{!few || !behind ? ". Point at a place to read about it" : behind === 1 ? ": one more is on the other side" : `: ${behind} more are on the other side`}</span>}</p>
      {!streaming && shown.lost.length > 0 && <p className="problem" role="status">Not found on the globe: {shown.lost.join(", ")}.</p>}
      <PickList parts={parts} label={spec.title} spec={spec} />
    </div>
  );
}
