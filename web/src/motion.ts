/** How things move. The plan is in docs/motion-plan.md. */
export const MS = { quick: 120, leave: 160, move: 280, data: 280, morph: 480 };
export const CURVE = { move: "cubic-bezier(0.32, 0.72, 0, 1)", out: "cubic-bezier(0, 0, 0.38, 0.9)", in: "cubic-bezier(0.2, 0, 1, 0.9)" };
const STEP = 25;        // between rows or pins that follow each other
const STEPS = 5;

const reduced = () => (typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null);
export const still = () => !!reduced()?.matches;
export function onStill(listen: (calm: boolean) => void): () => void {
  const m = reduced();
  if (!m) return () => {};
  const on = (e: MediaQueryListEvent) => listen(e.matches);
  m.addEventListener("change", on);
  return () => m.removeEventListener("change", on);
}
export const after = (i: number) => Math.min(i, STEPS) * STEP;

/** Where everything stood before the page changed, the waiting line, and the words that are about to be sent. */
export interface Places { at: Map<string, DOMRect>; line?: DOMRect; words?: DOMRect }

const stays = () => [...document.querySelectorAll<HTMLElement>("[data-stay]")];
const seen = (r: DOMRect) => r.bottom > 0 && r.top < window.innerHeight;

function textIn(el: Element): DOMRect {
  if (el instanceof HTMLTextAreaElement) {
    const { left, top } = el.getBoundingClientRect();
    const { paddingLeft, paddingTop } = getComputedStyle(el);
    return new DOMRect(left + parseFloat(paddingLeft), top + parseFloat(paddingTop));
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
}

/** Call just before the page changes. `question` is the one being sent, if one is. */
export function notice(question?: string): Places {
  const button = question && [...document.querySelectorAll(".examples button, .choices button")].find((b) => b.textContent === question);
  const source = button || (document.querySelector(".say-heard > span") ?? document.querySelector("#prompt"));
  const lines = document.querySelectorAll(".waiting .ripple");
  return {
    at: new Map(stays().map((el) => [el.dataset.stay!, el.getBoundingClientRect()])),
    line: lines[lines.length - 1]?.getBoundingClientRect(), words: question && source ? textIn(source) : undefined,
  };
}

/** Call just after. Whatever is still there travels to its new place, and whatever is new fades in. `asked` is the new message. */
export function glide(before: Places, asked?: HTMLElement | null) {
  if (still()) return;
  const all = stays();
  for (const el of all) for (const a of el.getAnimations()) if (a.id === "glide") a.cancel();
  const now = new Map(all.map((el) => [el, el.getBoundingClientRect()]));
  const shifts = new Map<Element, [number, number]>();
  const timing = { duration: MS.move, easing: CURVE.move, id: "glide" };
  for (const el of all) {
    const to = now.get(el)!;
    const from = before.at.get(el.dataset.stay!);
    const around = el.parentElement!.closest<HTMLElement>("[data-stay]");
    const carried = (around && shifts.get(around)) || [0, 0];
    if (!from || (!seen(from) && !seen(to))) {
      shifts.set(el, carried as [number, number]);
      const withParent = around && !before.at.has(around.dataset.stay!) && !around.contains(asked ?? null);
      if (!from && seen(to) && !withParent && !el.contains(asked ?? null)) el.animate([{ opacity: 0 }, {}], { duration: MS.leave, easing: CURVE.out });
      continue;
    }
    const far = window.innerHeight;
    const dx = from.left - to.left;
    const down = el.dataset.from === "bottom" ? from.bottom - to.bottom : from.top - to.top;
    const dy = seen(from) ? down : Math.max(-far, Math.min(far, down));
    shifts.set(el, [dx, dy]);
    const [x, y] = [dx - carried[0], dy - carried[1]];
    if (Math.abs(x) >= 1 || Math.abs(y) >= 1) {
      const over = el.classList.contains("figure-box") ? { zIndex: 5, backgroundColor: "var(--page)" } : {};   // it passes over the words on its way
      el.animate([{ transform: `translate(${x}px, ${y}px)`, ...over }, { transform: "none", ...over }], timing);
    }
  }
  if (asked && before.words) {
    const to = asked.querySelector("h2")!.getBoundingClientRect();
    const start = `translate(${before.words.left - to.left}px, ${before.words.top - to.top}px)`;
    asked.animate([{ transform: start, zIndex: 12 }, { transform: "none", zIndex: 12 }], timing);
    asked.querySelector(".bubble")!.animate([{ backgroundColor: "transparent" }, {}], { duration: MS.move, easing: CURVE.out });
  }
  // The line that showed the app was waiting becomes the one the visual stands on.
  const axes = [...document.querySelectorAll<HTMLElement>(".skeleton .ripple")].filter((a) => !before.at.has(a.closest<HTMLElement>("[data-stay]")?.dataset.stay ?? ""));
  const axis = axes.at(-1);
  const end = axis?.getBoundingClientRect();
  const from = end && before.line?.width ? `translate(${before.line.left - end.left}px, ${before.line.top - end.top}px) scaleX(${before.line.width / end.width})` : "scaleX(0)";
  axis?.animate([{ transform: from }, { transform: "none" }], timing);
}

/** Changes the page at once and lets everything travel to where that puts it. */
export function travel(run: () => void) {
  const before = notice();
  run();
  glide(before);
}

/** Fades something away. Take it off the page when this is done. */
export function leave(el: Element | null | undefined): Promise<unknown> {
  if (!el || still()) return Promise.resolve();
  return el.animate([{}, { opacity: 0, transform: "scale(0.98)" }], { duration: MS.leave, easing: CURVE.in, fill: "forwards" }).finished;
}

/** Opens a full-screen element out of the place it had. */
export function openFrom(el: HTMLElement, from: DOMRect) {
  if (still()) return;
  const inset = `inset(${Math.max(0, from.top)}px ${Math.max(0, window.innerWidth - from.right)}px ${Math.max(0, window.innerHeight - from.bottom)}px ${Math.max(0, from.left)}px)`;
  el.animate([{ clipPath: inset }, { clipPath: "inset(0)" }], { duration: MS.move, easing: CURVE.move });
}

const MAX_KEPT = 200;
const kept = new Map<string, unknown>();
/** A visual that moves to another reply, or is edited, is built again. This hands how it looked to the new one. */
export const keep = (key: string, what: unknown) => {
  if (kept.has(key)) kept.delete(key);
  else if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value!);
  kept.set(key, what);
};
export const isKept = (key: string) => kept.has(key);
export function recall<T>(key: string): T | undefined {
  const was = kept.get(key) as T | undefined;
  kept.delete(key);
  return was;
}

/** The names and numbers in a visual, with where they are. The numbers along an axis are left out: they belong to no part. */
export interface Labels { at: Map<string, DOMRect[]>; height: number }
const AXIS_ROOM = 50;
const partsIn = (body: Element) => {
  const left = body.getBoundingClientRect().left;
  return [...body.querySelectorAll<HTMLElement | SVGElement>(".chart svg text, tbody td, tbody th")].flatMap((el) => {
    const text = el.textContent!.trim();
    const at = textIn(el);
    const onAxis = el instanceof SVGElement && /^[−\d.,-]+\p{L}?$/u.test(text) && at.right < left + AXIS_ROOM;
    return text && at.width && !onAxis ? [{ el, text, at }] : [];
  });
};
export function labelsIn(body: Element): Labels {
  const at = new Map<string, DOMRect[]>();
  for (const p of partsIn(body)) at.set(p.text, [...(at.get(p.text) ?? []), p.at]);
  return { at, height: body.getBoundingClientRect().height };
}
/** A chart became a table, or a table a chart: its names and numbers travel from one to the other. */
export function carry(body: HTMLElement, { at, height }: Labels) {
  if (still()) return;
  const timing = { duration: MS.move, easing: CURVE.move };
  for (const { el, text, at: to } of partsIn(body)) {
    const from = at.get(text)?.shift();
    if (from && (seen(from) || seen(to))) el.animate([{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: "0px 0px" }], timing);
  }
  const now = body.getBoundingClientRect().height;
  if (Math.abs(now - height) > 1) body.animate([{ height: `${height}px`, overflow: "clip" }, { height: `${now}px`, overflow: "clip" }], timing);
}
