import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { IconButton } from "../icons.tsx";
import { CannotDraw } from "../kinds.ts";
import { still } from "../motion.ts";
import { pointAt, usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { shortNumber } from "../spec-text.ts";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Globe } from "../visual-spec.gen.ts";
import { mix } from "./charts/drawing.ts";
import { arcOver, countryAt, facing, getEarth, middleOf, readGlobe, scaleOf, seen, segDist, spotAt, toEye, toVec, traceRing, type Country, type Eye, type Vec } from "./globe.ts";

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
const GRATICULE: Vec[][] = [
  ...Array.from({ length: 12 }, (_, j) => Array.from({ length: 33 }, (_, i) => toVec({ lon: -180 + j * GRID, lat: -80 + i * 5 }))),
  ...Array.from({ length: 5 }, (_, j) => Array.from({ length: 73 }, (_, i) => toVec({ lon: i * 5, lat: -60 + j * GRID }))),
];
export const clipEdge = (a: Vec, b: Vec): [number, number] => {
  let t: number;
  if (a[2] < 0 && b[2] < 0) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const [A, B, C] = [dx * dx + dy * dy, a[0] * dx + a[1] * dy, a[0] * a[0] + a[1] * a[1] - 1];
    const disc = Math.sqrt(Math.max(0, B * B - A * C));
    t = A > 0 ? (C > 0 ? -B - disc : -B + disc) / A : 0;
  } else {
    t = a[2] !== b[2] ? a[2] / (a[2] - b[2]) : 0;
  }
  t = Math.max(0, Math.min(1, t));
  const [x, y] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  const d = Math.hypot(x, y) || 1;
  return [x / d, y / d];
};

/** The Earth, to turn with a finger, the mouse or the arrow keys: places, the shortest ways between them, and coloured countries. */
export default function GlobeView({ spec, streaming }: { spec: Globe; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { picked, marked, toggle, live, big } = usePicking();
  const theme = useTheme();
  const c = CHART_COLORS[theme];
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const tags = useRef<SVGGElement>(null);
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const shown = useMemo(() => readGlobe(spec), [spec]);
  if (!streaming && !shown.places.length && !shown.countries.length) throw new CannotDraw("none of its places was found on the globe");
  const height = Math.ceil(Math.min(width * 0.94, Math.max(400, big ? vh - 200 : vh * 0.6)));
  const radius = (Math.min(width, height) / 2) * ROOM;

  const arcs = useMemo(() => shown.arcs.map((a, i) => {
    const same = shown.arcs.filter((b) => (b.from === a.from && b.to === a.to) || (b.from === a.to && b.to === a.from));
    const hasRev = same.some((b) => b.from === a.to && b.to === a.from);
    const sameDir = shown.arcs.filter((b, j) => j < i && b.from === a.from && b.to === a.to).length;
    const bend = hasRev ? 0.08 + sameDir * 0.06 : sameDir ? (sameDir % 2 ? 1 : -1) * Math.ceil(sameDir / 2) * 0.07 : 0;
    return { ...a, line: arcOver(shown.places[a.from].at, shown.places[a.to].at, a.look, bend) };
  }), [shown]);
  const spots = useMemo(() => shown.places.map((p) => toVec(p.at)), [shown]);
  const scale = useMemo(() => scaleOf(shown.countries.flatMap((x) => x.value ?? [])), [shown]);
  const sizes = useMemo(() => {
    const most = Math.max(0, ...shown.places.map((p) => Math.abs(p.value ?? 0)));
    return shown.places.map((p) => (p.value === null || !most ? 5 : Math.max(DOT.least, Math.sqrt(Math.abs(p.value) / most) * DOT.most)));
  }, [shown]);
  const start = useMemo((): Eye => {
    const given = spec.view && Number.isFinite(spec.view.lon + spec.view.lat) ? spec.view : null;
    const at = given ?? middleOf([...shown.places.map((p) => p.at), ...shown.countries.map((x) => x.country.at)]) ?? shown.places[0]?.at ?? shown.countries[0]?.country.at ?? { lon: 20, lat: 10 };
    const cap = given ? HIGHEST : 50;
    return { lon: at.lon, lat: Math.max(-cap, Math.min(cap, at.lat)) };
  }, [spec.view, shown]);

  const calm = useRef(still()).current;
  const eye = useRef({ lon: start.lon - (live && !calm ? 50 : 0), lat: start.lat, near: 1 });
  const grown = useRef(live && !calm ? 0 : 1);
  const movedRef = useRef(false);
  const [moved, setMoved] = useState(false);
  const [turning, setTurning] = useState(false);
  const [over, setOver] = useState<{ name: string; country?: Country } | null>(null);
  const [say, setSay] = useState("");
  const overRef = useRef(over);
  overRef.current = over;

  const on = picked.length ? picked : marked;
  const lit = (name: string) => !on.length || on.includes(name) || over?.name === name;
  const pale = mix(c.page, c.palette[0], theme === "dark" ? 0.34 : 0.2);
  const land = mix(c.surface, c.soft, 0.42);
  const none = theme === "dark" ? c.grid : mix(c.surface, c.muted, 0.24);
  const zero = theme === "dark" ? mix(c.surface, c.text, 0.14) : mix(c.page, c.soft, 0.15);
  const shade = (value: number | null) => {
    if (!scale) return c.palette[0];
    if (value === null) return none;
    const t = scale.at(value);
    return scale.both ? mix(zero, c.palette[t < 0.5 ? 1 : 0], Math.abs(t - 0.5) * 2) : mix(pale, c.palette[0], t);
  };
  const colors = scale?.both ? [c.palette[1], zero, c.palette[0]] : [pale, c.palette[0]];
  const bare = (name: string) => name.replace(/ \(\d+\)$/, "");
  const words = useMemo(() => [
    ...shown.places.map((p, i) => ({ name: p.name, text: bare(p.name), at: spots[i], lift: sizes[i], half: measure(bare(p.name), 600, 14) / 2, isArc: false })),
    ...shown.countries.filter((x) => !shown.places.some((p) => bare(p.name) === bare(x.name))).map((x) => ({ name: x.name, text: bare(x.name), at: toVec(x.country.at), lift: -5, half: measure(bare(x.name), 600, 14) / 2, isArc: false })),
    ...arcs.flatMap((a) => a.label && a.line.length ? [{ name: a.name, text: a.label, at: a.line[Math.floor(a.line.length / 2)], lift: -2, half: measure(a.label, 600, 14) / 2, isArc: true }] : []),
  ], [shown, spots, sizes, arcs]);
  const few = words.length <= ALL_NAMES;
  const proj = useRef<{ px: Float32Array; py: Float32Array; pz: Float32Array } | null>(null);

  const draw = useRef(() => {});
  draw.current = () => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !width) return;
    const { degrees, places, spans, countries } = getEarth();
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
    for (const line of GRATICULE) {
      let prev: Vec | null = null;
      for (const v of line) {
        const p = seen(f, v);
        if (prev && (prev[2] >= 0) !== (p[2] >= 0)) {
          const h = clipEdge(prev, p);
          if (prev[2] >= 0) ctx.lineTo(...put(h)); else ctx.moveTo(...put(h));
        }
        if (p[2] >= 0) { if (prev && prev[2] >= 0) ctx.lineTo(...put(p)); else ctx.moveTo(...put(p)); }
        prev = p;
      }
    }
    ctx.strokeStyle = c.grid; ctx.lineWidth = 1; ctx.stroke();

    const n = places.length / 3;
    const p = proj.current && proj.current.px.length === n ? proj.current : (proj.current = { px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n) });
    const { px, py, pz } = p;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]];
      px[i] = x * f.right[0] + y * f.right[1];
      py[i] = x * f.up[0] + y * f.up[1] + z * f.up[2];
      pz[i] = x * f.out[0] + y * f.out[1] + z * f.out[2];
    }
    const of = new Map(shown.countries.map((x) => [x.country, x]));
    const outline = (country: Country) => {
      ctx.beginPath();
      let any = false;
      for (const ring of country.rings) if (traceRing(ctx, ring, px, py, pz, cx, cy, R)) any = true;
      return any;
    };
    for (const country of countries) {
      if (!country.rings.some((r) => r.some((i) => pz[i] >= 0))) continue;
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
        if (i > from && Math.abs(Math.abs(degrees[i * 2]) - 180) < 0.05 && Math.abs(Math.abs(degrees[(i - 1) * 2]) - 180) < 0.05 && Math.abs(degrees[i * 2 + 1]) < 89.9) { pen = false; continue; }
        if (i > from && (pz[i - 1] >= 0) !== (pz[i] >= 0)) {
          const h = clipEdge([px[i - 1], py[i - 1], pz[i - 1]], [px[i], py[i], pz[i]]);
          if (pz[i - 1] >= 0) ctx.lineTo(...put(h)); else ctx.moveTo(...put(h));
          pen = pz[i] >= 0;
        }
        if (pz[i] < 0) { pen = false; continue; }
        const [x, y] = put([px[i], py[i]]);
        if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        pen = true;
      }
    }
    ctx.strokeStyle = c.surface; ctx.lineWidth = 0.55; ctx.stroke();
    for (const x of shown.countries) if ((picked.includes(x.name) || over?.name === x.name) && outline(x.country)) { ctx.strokeStyle = c.text; ctx.lineWidth = 1.75; ctx.stroke(); }

    const round = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.3, cx, cy, R);
    round.addColorStop(0, `${c.text}00`); round.addColorStop(1, `${c.text}24`);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.fillStyle = round; ctx.fill();
    ctx.strokeStyle = c.border; ctx.lineWidth = 1; ctx.stroke();

    for (const a of arcs) {
      const line = a.line.slice(0, Math.ceil(a.line.length * grown.current)).map((v) => seen(f, v));
      const inView = (q: Vec) => q[2] >= 0 || Math.hypot(q[0], q[1]) > 1;
      ctx.globalAlpha = lit(a.name) ? 1 : 0.22;
      ctx.strokeStyle = ctx.fillStyle = scale ? c.text : c.palette[0];
      ctx.lineWidth = picked.includes(a.name) || over?.name === a.name ? 3.5 : 2.25;
      ctx.setLineDash(a.look === "ground" ? [6, 4] : []);
      ctx.beginPath();
      line.forEach((q, i) => {
        if (i && inView(line[i - 1]) !== inView(q)) {
          const h = clipEdge(line[i - 1], q);
          if (inView(line[i - 1])) ctx.lineTo(...put(h)); else ctx.moveTo(...put(h));
        }
        if (!inView(q)) return;
        if (i && inView(line[i - 1])) ctx.lineTo(...put(q)); else ctx.moveTo(...put(q));
      });
      ctx.stroke();
      ctx.setLineDash([]);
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
    shown.places.forEach((pl, i) => {
      const v = seen(f, spots[i]);
      if (v[2] < 0) return;
      const [x, y] = put(v);
      const big = sizes[i] > 6;
      const dot = scale && (big || pl.value !== null) ? c.palette[2] : c.palette[0];
      ctx.globalAlpha = lit(pl.name) ? 1 : 0.3;
      ctx.beginPath(); ctx.arc(x, y, sizes[i], 0, 2 * Math.PI);
      ctx.fillStyle = big ? `${dot}99` : scale && pl.value === null ? c.text : dot; ctx.fill();
      ctx.lineWidth = picked.includes(pl.name) || over?.name === pl.name ? 2.5 : big ? 1.5 : 2;
      ctx.strokeStyle = picked.includes(pl.name) || over?.name === pl.name ? c.text : big ? dot : c.surface; ctx.stroke();
    });
    ctx.globalAlpha = 1;

    const taken: { x: number; y: number; w: number }[] = [];
    const order = words.map((w, i) => ({ w, i })).sort((a, b) => Number(over?.name === b.w.name || on.includes(b.w.name)) - Number(over?.name === a.w.name || on.includes(a.w.name)));
    for (const { w, i } of order) {
      const node = tags.current!.children[i] as SVGTextElement;
      const v = seen(f, w.at);
      const wanted = v[2] > 0 && (!w.isArc || grown.current > 0.6) && (few || over?.name === w.name || on.includes(w.name));
      const [x0, y0] = put(v);
      const inside = x0 > 0 && x0 < width && y0 > 0 && y0 < height;
      const x = Math.min(width - w.half - 3, Math.max(w.half + 3, x0));
      const hit = (y: number) => taken.some((t) => Math.abs(t.x - x) < t.w + w.half + 4 && Math.abs(t.y - y) < LINE);
      const y = [y0 - w.lift - 7, y0 + w.lift + 18, y0 - w.lift - 7 - LINE, y0 + w.lift + 18 + LINE].find((at) => at > 14 && at < height - 4 && !hit(at));
      const there = wanted && inside && y !== undefined;
      node.style.display = there ? "" : "none";
      if (!there) continue;
      taken.push({ x, y, w: w.half });
      node.setAttribute("x", x.toFixed(1)); node.setAttribute("y", y.toFixed(1));
      node.style.opacity = lit(w.name) ? "" : "0.4";
    }
  };
  const asked = useRef(0);
  const redraw = useRef(() => { cancelAnimationFrame(asked.current); asked.current = requestAnimationFrame(() => draw.current()); }).current;
  useLayoutEffect(() => { draw.current(); });

  const flight = useRef(0);
  const glide = useRef(0);
  const fly = useRef((to: Eye, near = eye.current.near) => {
    cancelAnimationFrame(flight.current);
    cancelAnimationFrame(glide.current);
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
  const [startLon, startLat] = [start.lon, start.lat];
  useEffect(() => { if (!movedRef.current) fly({ lon: startLon, lat: startLat }); }, [startLon, startLat, fly]);
  useEffect(() => {
    if (grown.current === 1 || streaming) return;
    let frame = 0;
    const first = performance.now();
    const step = (now: number) => { grown.current = Math.min(1, ease(Math.max(0, now - first) / (FLY * 1.6))); redraw(); if (grown.current < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); grown.current = 1; };
  }, [streaming, redraw]);
  useEffect(() => () => { cancelAnimationFrame(flight.current); cancelAnimationFrame(asked.current); cancelAnimationFrame(glide.current); }, []);
  const hitNow = useRef(hitAt);
  hitNow.current = hitAt;
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!turning) return;
    let [last, frame, inSight] = [0, 0, true];
    const watch = new IntersectionObserver(([e]) => { inSight = e.isIntersecting; });
    watch.observe(ref.current!);
    const tick = (now: number) => {
      if (inSight && !drag.current && !pointers.current.size) {
        eye.current.lon += last ? (Math.min(50, now - last) / 1000) * (360 / ROUND) : 0;
        draw.current();
        if (mouseRef.current && svg.current) {
          const box = svg.current.getBoundingClientRect();
          const hit = hitNow.current(mouseRef.current.x - box.left, mouseRef.current.y - box.top, 8);
          if (hit?.name !== overRef.current?.name) setOver(hit);
        }
      }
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
    if (added === undefined) return;
    const p = shown.places.find((x) => x.name === added);
    const k = shown.countries.find((x) => x.name === added);
    const a = arcs.find((x) => x.name === added);
    const at = p?.at ?? k?.country.at ?? (a?.line.length ? toEye(a.line[Math.floor(a.line.length / 2)]) : undefined);
    if (at && seen(facing(eye.current), toVec(at))[2] < 0.35) { fly(at); movedRef.current = true; setMoved(true); }
  });

  function look(lon: number, lat: number, near = 1) {
    cancelAnimationFrame(flight.current);
    cancelAnimationFrame(glide.current);
    const e = eye.current;
    eye.current = { lon: e.lon + lon, lat: Math.max(-HIGHEST, Math.min(HIGHEST, e.lat + lat)), near: Math.max(1, Math.min(NEAREST, e.near * near)) };
    movedRef.current = true;
    setMoved(true);
    redraw();
  }
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); look(0, 0, Math.exp(-e.deltaY * 0.002)); } };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });
  function hitAt(pxX: number, pxY: number, pxSlack: number): typeof over {
    const R = radius * eye.current.near;
    const [x, y] = [(pxX - width / 2) / R, (height / 2 - pxY) / R];
    const f = facing(eye.current);
    const slack = pxSlack / R;
    const near = shown.places.map((p, i) => { const v = seen(f, spots[i]); return { p, far: v[2] < 0 ? 9 : Math.hypot(v[0] - x, v[1] - y) - sizes[i] / R }; }).sort((a, b) => a.far - b.far)[0];
    if (near && near.far < slack / 2) return { name: near.p.name };
    const inView = (q: Vec) => q[2] >= 0 || Math.hypot(q[0], q[1]) > 1;
    const arc = arcs.find((a) => {
      const pts = a.line.map((v) => seen(f, v));
      for (let i = 1; i < pts.length; i++) if ((inView(pts[i - 1]) || inView(pts[i])) && segDist(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) < slack / 1.4) return true;
      return false;
    });
    if (arc) return { name: arc.name };
    const at = spotAt(f, x, y);
    const country = at && countryAt(at);
    return country ? { name: shown.countries.find((s) => s.country === country)?.name ?? country.name, country } : null;
  }
  function under(e: PointerEvent<SVGSVGElement>): typeof over {
    const box = e.currentTarget.getBoundingClientRect();
    return hitAt(e.clientX - box.left, e.clientY - box.top, e.pointerType === "mouse" ? 8 : 16);
  }
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ x: number; y: number; dist: number } | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; far: number; vx: number; vy: number; t: number; captured: boolean } | null>(null);
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    cancelAnimationFrame(glide.current);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, vx: 0, vy: 0, t: performance.now(), captured: false };
      pinch.current = null;
    } else if (pointers.current.size === 2) {
      drag.current = null;
      const [a, b] = [...pointers.current.values()];
      pinch.current = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(b.x - a.x, b.y - a.y) || 1 };
    }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (!e.buttons) cancel(e);   // let go of outside the picture
    if (e.pointerType === "mouse") mouseRef.current = { x: e.clientX, y: e.clientY };
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const [mx, my, dist] = [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(b.x - a.x, b.y - a.y) || 1];
      const by = 180 / Math.PI / (radius * eye.current.near);
      look(-(mx - pinch.current.x) * by / Math.max(0.3, Math.cos((eye.current.lat * Math.PI) / 180)), (my - pinch.current.y) * by, dist / pinch.current.dist);
      pinch.current = { x: mx, y: my, dist };
      return;
    }
    const d = drag.current;
    if (!d) { if (e.pointerType === "mouse") { const now = under(e); if (now?.name !== over?.name) setOver(now); } return; }
    if (d.id !== e.pointerId) return;
    const [dx, dy, now] = [e.clientX - d.x, e.clientY - d.y, performance.now()];
    const far = d.far + Math.hypot(dx, dy);
    const by = 180 / Math.PI / (radius * eye.current.near);
    const dLon = -dx * by / Math.max(0.3, Math.cos((eye.current.lat * Math.PI) / 180));
    const dLat = dy * by;
    const dt = Math.max(1, now - d.t);
    drag.current = { id: d.id, x: e.clientX, y: e.clientY, far, vx: dLon / dt, vy: dLat / dt, t: now, captured: d.captured || far > CLICK };
    if (far > CLICK) {
      if (!d.captured) e.currentTarget.setPointerCapture(e.pointerId);
      look(dLon, dLat);
    }
  }
  const parts = partsOf(spec);
  function up(e: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.far <= CLICK) {
      const now = under(e);
      if (e.pointerType !== "mouse") setOver(now);
      if (now && (!now.country || shown.countries.some((s) => s.country === now.country)) && parts.some((p) => p.name === now.name)) toggle?.(now.name, e.shiftKey);
      return;
    }
    if (!calm && performance.now() - d.t < 80 && Math.hypot(d.vx, d.vy) > 0.02) {
      let [vx, vy, last] = [d.vx, d.vy, performance.now()];
      const step = (now: number) => {
        const dt = Math.min(32, now - last);
        last = now;
        eye.current.lon += vx * dt;
        eye.current.lat = Math.max(-HIGHEST, Math.min(HIGHEST, eye.current.lat + vy * dt));
        const decay = 0.92 ** (dt / 16);
        vx *= decay; vy *= decay;
        draw.current();
        if (Math.hypot(vx, vy) > 0.004) glide.current = requestAnimationFrame(step);
      };
      glide.current = requestAnimationFrame(step);
    }
  }
  function cancel(e: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  }
  function leave(e: PointerEvent<SVGSVGElement>) {
    mouseRef.current = null;
    setOver(null);
    const held = e.currentTarget.hasPointerCapture ? e.currentTarget.hasPointerCapture(e.pointerId) : drag.current?.id === e.pointerId && drag.current.captured;
    if (!held) cancel(e);
  }
  function keys(e: KeyboardEvent) {
    const by = { ArrowLeft: [-12, 0, 1], ArrowRight: [12, 0, 1], ArrowUp: [0, 9, 1], ArrowDown: [0, -9, 1], "+": [0, 0, 1.25], "=": [0, 0, 1.25], "-": [0, 0, 0.8] }[e.key];
    if (!by || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    look(by[0], by[1], by[2]);
    const lon = apart(eye.current.lon, 0);
    setSay(by[2] !== 1 ? `Zoom ${eye.current.near.toFixed(1)} times` : `Facing ${Math.round(Math.abs(eye.current.lat))} degrees ${eye.current.lat >= 0 ? "north" : "south"}, ${Math.round(Math.abs(lon))} degrees ${lon >= 0 ? "east" : "west"}`);
  }

  const told = over?.name ?? picked.at(-1);
  const about = told === undefined ? undefined : parts.find((p) => p.name === told) ?? { name: told, detail: scale && over?.country ? "no number for it" : undefined };
  const behind = words.filter((w) => !w.isArc && seen(facing(start), w.at)[2] < 0).length;
  const mark = (v: number) => (spec.unit && /^[₹$€£]$/.test(spec.unit) ? `${spec.unit}${shortNumber(v)}` : spec.unit && /^[%°]/.test(spec.unit) ? `${shortNumber(v)}${spec.unit}` : shortNumber(v));
  return (
    <div className="globe" role="group" aria-label={spec.title}>
      <div ref={ref} className="scene3d-box" style={{ height: height || undefined }}>
        {width > 0 && <>
          <canvas ref={canvas} width={width * SHARP} height={height * SHARP} />
          <svg ref={svg} className="picture scene3d-over" width={width} height={height} tabIndex={0} role="img" aria-label={`A globe. ${parts.slice(0, 30).map((p) => p.name).join(", ")}. The arrow keys turn it.`} onKeyDown={keys}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={leave}>
            <rect width={width} height={height} fill="transparent" />
            <g ref={tags} aria-hidden="true">{words.map((w, i) => <text key={i} className="timeline-label globe-name" textAnchor="middle">{w.text}</text>)}</g>
          </svg>
        </>}
      </div>
      {scale && (scale.marks[0] !== scale.marks[2] ? (
        <div className="globe-key" aria-label={`Colours from ${mark(scale.marks[0])} to ${mark(scale.marks[2])}`} role="img">
          <span className="globe-scale" data-colors={colors.join()} style={{ background: `linear-gradient(to right, ${colors.join()})` }} />
          <span>{scale.below && "under "}{mark(scale.marks[0])}</span><span>{mark(scale.marks[1])}</span><span>{mark(scale.marks[2])}</span>
        </div>
      ) : (
        <div className="globe-key" aria-label={`All ${mark(scale.marks[0])}`} role="img">
          <span className="globe-scale" data-colors={`${c.palette[0]},${c.palette[0]}`} style={{ background: c.palette[0] }} />
          <span style={{ gridColumn: "1 / -1", textAlign: "center" }}>{mark(scale.marks[0])}</span>
        </div>
      ))}
      <div className="plane-zoom">
        {!streaming && <IconButton icon={turning ? "pause" : "spin"} label={turning ? "Hold still" : "Turn it"} className="scene3d-play" onClick={() => { setTurning(!turning); movedRef.current = true; setMoved(true); }} />}
        <IconButton icon="plus" label="Zoom in" onClick={() => look(0, 0, 1.35)} />
        <IconButton icon="minus" label="Zoom out" onClick={() => look(0, 0, 1 / 1.35)} />
        {moved && <IconButton icon="reset" label="Start view" onClick={() => { setTurning(false); fly(start, 1); movedRef.current = false; setMoved(false); }} />}
      </div>
      <span className="sr-only" aria-live="polite">{say}</span>
      <p className="stage-note" aria-live="polite">{about ? <><b>{about.name}</b>{about.detail && <>. {about.detail}</>}</> : <span className="quiet">Drag to turn it{!few || !behind ? `. ${pointAt()} a place to read about it` : behind === 1 ? ": one more is on the other side" : `: ${behind} more are on the other side`}</span>}</p>
      {!streaming && shown.lost.length > 0 && <p className="problem" role="status">Not found on the globe: {shown.lost.join(", ")}.</p>}
      <PickList parts={parts} label={spec.title} spec={spec} />
    </div>
  );
}
