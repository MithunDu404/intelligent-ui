import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3 } from "three";
import { IconButton } from "../icons.tsx";
import { still } from "../motion.ts";
import { pointAt, usePicking } from "../pick.ts";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Point3 } from "../visual-spec.gen.ts";
import { drawOn, getEngine, onRestored } from "./engine.ts";
import { marksAlong } from "./plane-math.ts";
import { dispose, distanceFor, fade, lineThrough, place, type Ball, type World } from "./solids.ts";

const OPEN = 34;            // degrees the camera sees, up and down
const STEEPEST = 1.54;      // radians: straight down would lose which way is up
const NEAREST = 0.35;
const FURTHEST = 2.5;
const TURN = 0.008;         // radians for each px dragged
const FRAME = 0.05;
const ALL_NAMES = 14;       // with more named parts, only the one pointed at is named
const LINE = 18;
const SHARP = 2;            // also on a plain screen: a saved image is that sharp
const CLICK = 5;            // px
const START = { x: 1, y: -2.2, z: 1.1 };

/** Words that stand in the scene. `part` is the part they name; a number on an axis has none and gives way. */
interface Word { part: string | null; text: string; at: () => Vector3; lift: number; number?: boolean }
const XYZ = ["x", "y", "z"] as const;

/** Axes with a few numbers on them: through 0, or along the edges of the box when a surface would hide them. */
function axesOf({ box: { min, max }, radius, balls }: World, color: string, edges: boolean) {
  const origin = new Vector3(...XYZ.map((k) => Math.min(max[k], Math.max(min[k], 0))));
  const room = radius * 0.16;
  const words: Word[] = [];
  const box = new Box3(min.clone(), max.clone());
  const ends: Ball[] = [...balls];
  const lines = XYZ.map((k, i) => {
    const start = !edges ? origin : k === "y" ? new Vector3(max.x, min.y, min.z) : min.clone();
    const beside = !edges ? new Vector3() : k === "x" ? new Vector3(0, -room / 2, 0) : new Vector3(k === "y" ? room / 2 : -room / 2, 0, 0);
    const [from, to] = [start.clone(), start.clone()];
    from[k] = min[k];
    to[k] = max[k] + room;
    box.expandByPoint(to).expandByPoint(start.clone().add(beside));
    ends.push({ at: to, r: 0 }, { at: from.clone().add(beside), r: 0 });
    words.push({ part: null, text: k, at: () => to, lift: 0 });
    for (const m of marksAlong(from[k], max[k] > from[k] ? max[k] : from[k] + (room || 1), 3)) {
      if (!edges && Math.abs(m.at - start[k]) < room / 2) continue;
      const at = start.clone().setComponent(i, m.at).add(beside);
      words.push({ part: null, text: m.text, at: () => at, lift: 0, number: true });
    }
    return lineThrough([from, to], color, 1.5);
  });
  return { lines, words, box, balls: ends };
}

interface Props {
  title: string; alt: string; view: Point3 | null;
  /** What is in it. Null while it is still being written. It is cleared away here when another takes its place. */
  world: World | null;
  axes?: "none" | "through" | "edges";
  /** Whether the names of the parts stand in the picture. */
  named?: boolean;
}

/** Things in space, to turn with a finger, the mouse or the arrow keys. z goes up. */
export function Space({ title, alt, view, world, axes: how = "none", named = true }: Props) {
  getEngine();   // says at once when this browser has no 3D
  const { ref, width } = useWidth();
  const { picked, marked, toggle } = usePicking();
  const c = CHART_COLORS[useTheme()];
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<SVGGElement>(null);
  const [over, setOver] = useState("");
  const calm = useRef(still()).current;
  const [playing, setPlaying] = useState(false);
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const height = Math.ceil(Math.min(width * 0.72, Math.max(420, vh * 0.58)));

  const stage = useMemo(() => {
    if (!world) return null;
    const scene = new Scene();
    const light = new DirectionalLight("#ffffff", 2.1);
    const axes = how !== "none" ? axesOf(world, c.muted, how === "edges") : { lines: [], words: [], box: world.box, balls: world.balls };
    scene.add(world.root, new HemisphereLight("#ffffff", "#8a98a0", 1.7), light, ...axes.lines);
    const words: Word[] = [...axes.words, ...world.bodies.flatMap((b): Word[] => (b.name === null || !named ? [] : [{ part: b.name, text: b.name, lift: b.lift, at: () => b.holder.localToWorld(b.tag.clone()) }]))];
    return { scene, light, words, axes, middle: axes.box.getCenter(new Vector3()) };
  }, [world, how, named, c]);
  useEffect(() => () => { if (world) dispose(world); }, [world]);
  useEffect(() => () => {
    stage?.axes.lines.forEach((l) => { l.geometry.dispose(); l.material.dispose(); });
  }, [stage]);

  const start = useMemo(() => {
    const v = view && Math.hypot(view.x, view.y, view.z) > 0 ? view : START;
    return { round: Math.atan2(v.y, v.x), up: Math.max(-STEEPEST, Math.min(STEEPEST, Math.atan2(v.z, Math.hypot(v.x, v.y)))), near: 1 };
  }, [view]);
  const eye = useRef({ ...start });
  const [moved, setMoved] = useState(false);
  const time = useRef(0);
  const camera = useRef(new PerspectiveCamera(OPEN)).current;

  const on = picked.length ? picked : marked;
  const few = (stage?.words.filter((w) => w.part !== null).length ?? 0) <= ALL_NAMES;
  const draw = useRef(() => {});
  draw.current = () => {
    if (!world || !stage || !canvas.current || !width) return;
    place(world, time.current);
    const { round, up, near } = eye.current;
    const open = (OPEN / 2) * (Math.PI / 180);
    const down = Math.tan(open) * 0.88;   // the rest is air, and room for names
    const far = distanceFor(stage.axes.balls, stage.middle, up, down * (width / height), down) * near || 1;
    const reach = stage.axes.box.getSize(new Vector3()).length() || 1;
    camera.aspect = width / height;
    camera.near = far / 200; camera.far = far + reach;
    camera.up.set(0, 0, 1);
    camera.position.set(Math.cos(round) * Math.cos(up), Math.sin(round) * Math.cos(up), Math.sin(up)).multiplyScalar(far).add(stage.middle);
    camera.lookAt(stage.middle);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const side = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const above = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    stage.light.position.copy(camera.position).addScaledVector(above, far * 0.7).addScaledVector(side, -far * 0.5);
    stage.light.target.position.copy(stage.middle);
    stage.light.target.updateMatrixWorld();
    fade(world, on);
    drawOn(canvas.current, stage.scene, camera);
    world.root.updateMatrixWorld();

    // Names stand over their parts, and move down when another is in the way. Numbers give way to names.
    const taken: { x: number; y: number; w: number }[] = [];
    const spots = stage.words.map((w) => {
      const at = w.at();
      const p = at.clone().project(camera);
      const high = w.lift ? at.clone().addScaledVector(above, w.lift).project(camera).y : p.y;
      return { ...w, ahead: p.z > -1 && p.z < 1, x: ((p.x + 1) / 2) * width, y: ((1 - high) / 2) * height + (w.lift ? -8 : 5) };
    });
    const order = [...spots.keys()].sort((a, b) => Number(!!spots[a].number) - Number(!!spots[b].number) || spots[a].y - spots[b].y);
    for (const i of order) {
      const w = spots[i];
      const wide = measure(w.text, w.number ? 500 : 600, w.number ? 13 : 14) / 2;
      const x = Math.min(width - wide - 3, Math.max(wide + 3, w.x));
      let y = Math.min(height - 6, Math.max(15, w.y));
      const lit = w.part === null || over === w.part || !on.length || on.includes(w.part);
      const wanted = few || w.part === null || over === w.part || on.includes(w.part);
      const other = () => taken.find((t) => Math.abs(t.x - x) < t.w + wide + 4 && Math.abs(t.y - y) < LINE);
      let shown = w.ahead && wanted && !(w.number && other());
      if (shown) for (let t = other(); t; t = other()) y = t.y + LINE + 1;   // a whole px more, or rounding could keep them touching for ever
      if (y > height - 4) {
        y = Math.min(height - 6, Math.max(15, w.y));
        for (let t = other(); t; t = other()) y = t.y - LINE - 1;
        if (y < 15) shown = false;
      }
      if (shown) taken.push({ x, y, w: wide });
      const node = tags.current!.children[i] as SVGTextElement;
      node.setAttribute("x", x.toFixed(1));
      node.setAttribute("y", y.toFixed(1));
      node.style.display = shown ? "" : "none";
      node.style.opacity = lit ? "" : "0.4";
    }
  };
  const asked = useRef(0);
  const redraw = useRef(() => { cancelAnimationFrame(asked.current); asked.current = requestAnimationFrame(() => draw.current()); }).current;
  useLayoutEffect(() => { draw.current(); }, [stage, width, height, on, over]);
  useEffect(() => { const off = onRestored(redraw); return () => { off(); cancelAnimationFrame(asked.current); }; }, [redraw]);
  useEffect(() => { eye.current = { ...start }; setMoved(false); redraw(); }, [start, redraw]);
  useEffect(() => { time.current = 0; setPlaying(!!world?.moves && !calm); }, [world, calm]);
  useEffect(() => {
    if (!playing) return;
    let [last, frame, seen] = [0, 0, true];
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    watch.observe(ref.current!);
    const tick = (now: number) => {
      if (seen) { time.current += last ? Math.min(FRAME, (now - last) / 1000) : 0; draw.current(); }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [playing, ref]);

  function look(round: number, up: number, near = 1) {
    const e = eye.current;
    eye.current = { round: e.round + round, up: Math.max(-STEEPEST, Math.min(STEEPEST, e.up + up)), near: Math.max(NEAREST, Math.min(FURTHEST, e.near * near)) };
    setMoved(true);
    redraw();
  }
  const ray = useRef(new Raycaster()).current;
  function under(e: PointerEvent<SVGSVGElement>): string {
    if (!world) return "";
    const box = e.currentTarget.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    ray.params.Line2 = { threshold: 8 };
    const hits = ray.intersectObject(world.root, true).filter((h) => h.object.userData.body !== undefined && world.bodies[h.object.userData.body].name !== null);
    const hit = hits.find((h) => world.bodies[h.object.userData.body].materials.every((m) => m.opacity >= 1)) ?? hits[0];
    return hit ? world.bodies[hit.object.userData.body].name! : "";
  }
  const pointers = useRef(new Map<number, { x: number; y: number }>()).current;
  const drag = useRef<{ id: number; x: number; y: number; far: number; captured: boolean } | null>(null);
  const hoverAt = useRef(0);
  function move(e: PointerEvent<SVGSVGElement>) {
    if (!e.buttons) { pointers.delete(e.pointerId); if (drag.current?.id === e.pointerId) drag.current = null; }   // let go of outside the picture
    if (pointers.size >= 2 && pointers.has(e.pointerId)) {
      const [a, b] = [...pointers.values()];
      const [ox, oy, od] = [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(b.x - a.x, b.y - a.y)];
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c2, d2] = [...pointers.values()];
      const [nx, ny, nd] = [(c2.x + d2.x) / 2, (c2.y + d2.y) / 2, Math.hypot(d2.x - c2.x, d2.y - c2.y)];
      look(-(nx - ox) * TURN, (ny - oy) * TURN, od > 0 && nd > 0 ? od / nd : 1);
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) {
      if (!d && e.pointerType === "mouse" && performance.now() - hoverAt.current > 32) { hoverAt.current = performance.now(); setOver(under(e)); }
      return;
    }
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    const far = d.far + Math.hypot(dx, dy);
    drag.current = { id: d.id, x: e.clientX, y: e.clientY, far, captured: d.captured || far > CLICK };
    if (far > CLICK) { if (!d.captured) e.currentTarget.setPointerCapture?.(e.pointerId); look(-dx * TURN, dy * TURN); }
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    pointers.delete(e.pointerId);
    const d = drag.current;
    if (e.type === "pointercancel" || pointers.size > 0) { if (d?.id === e.pointerId || pointers.size > 0) drag.current = null; return; }
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.far > CLICK) return;
    const name = under(e);
    if (e.pointerType !== "mouse") setOver(name);
    if (name) toggle?.(name, e.shiftKey);
  }
  function leave(e: PointerEvent<SVGSVGElement>) {
    setOver("");
    const held = e.currentTarget.hasPointerCapture ? e.currentTarget.hasPointerCapture(e.pointerId) : drag.current?.id === e.pointerId && drag.current.captured;
    if (!held) { pointers.delete(e.pointerId); if (drag.current?.id === e.pointerId) drag.current = null; }
  }
  function keys(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === "Home") { e.preventDefault(); eye.current = { ...start }; setMoved(false); redraw(); return; }
    if (e.key === " " && world?.moves) { e.preventDefault(); setPlaying((p) => !p); return; }
    const by = { ArrowLeft: [0.15, 0, 1], ArrowRight: [-0.15, 0, 1], ArrowUp: [0, 0.12, 1], ArrowDown: [0, -0.12, 1], "+": [0, 0, 0.85], "=": [0, 0, 0.85], "-": [0, 0, 1.18] }[e.key];
    if (!by) return;
    e.preventDefault();
    look(by[0], by[1], by[2]);
  }

  const told = world?.bodies.find((b) => b.name !== null && b.name === (over || picked.at(-1)));
  return (
    <div className="scene3d" role="group" aria-label={title}>
      <div ref={ref} className="scene3d-box" style={{ height: height || undefined }}>
        {width > 0 && stage && <>
          <canvas ref={canvas} width={width * SHARP} height={height * SHARP} />
          <svg className="picture scene3d-over" width={width} height={height} tabIndex={0} role="application" aria-label={`${alt} The arrow keys turn it.`} onKeyDown={keys}
            onPointerDown={(e) => { if (e.pointerType !== "touch" && e.button !== 0) return; pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag.current = pointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, captured: false } : null; }}
            onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leave}>
            <rect width={width} height={height} fill="transparent" />
            <g ref={tags} aria-hidden="true">{stage.words.map((w, i) => <text key={i} className={w.number ? "timeline-quiet scene3d-number" : "timeline-label"} textAnchor="middle">{w.text}</text>)}</g>
          </svg>
        </>}
      </div>
      {world && <>
        <div className="plane-zoom">
          {world.moves && <IconButton icon={playing ? "pause" : "play"} label={playing ? "Pause" : "Play"} className="scene3d-play" onClick={() => setPlaying(!playing)} />}
          <IconButton icon="plus" label="Zoom in" onClick={() => look(0, 0, 0.8)} />
          <IconButton icon="minus" label="Zoom out" onClick={() => look(0, 0, 1.25)} />
          {moved && <IconButton icon="reset" label="Start view" onClick={() => { eye.current = { ...start }; setMoved(false); redraw(); }} />}
        </div>
        <p className="stage-note" aria-live="polite">{told ? <><b>{told.name}</b>{told.note && <>. {told.note}</>}</> : <span className="quiet">Drag to turn it{world.bodies.some((b) => b.note) ? `. ${pointAt()} a part to read about it` : ""}</span>}</p>
        {world.broken.length > 0 && <p className="problem" role="status">Left out, because the shape isn't complete: {world.broken.join(", ")}.</p>}
        {world.more > 0 && <p className="problem" role="status">{world.more} more parts don't fit and are left out.</p>}
      </>}
    </div>
  );
}
