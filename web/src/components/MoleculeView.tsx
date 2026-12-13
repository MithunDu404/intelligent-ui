import { useEffect, useMemo, useState, type ComponentType } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { formatNumber } from "../spec-text.ts";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Atoms, FoundPart, Molecule } from "../visual-spec.gen.ts";
import { web } from "./Credit.tsx";
import { flatOf, lowered, type FlatBond } from "./molecule.ts";
import type { Structure } from "./ribbon.ts";

type SpaceView = ComponentType<{ title: string; alt: string; shape: Atoms | Structure; parts: FoundPart[] }>;
const WEDGE = 5;
const LETTER = 17;

/** A molecule as chemistry books print it, or in space; a protein or DNA as a ribbon. The shape comes from PubChem or the protein bank, never from the model. */
export default function MoleculeView({ spec, streaming }: { spec: Molecule; streaming: boolean }) {
  const { ref, width } = useWidth();
  const found = spec.found ?? null;
  if (!streaming && (!found || found.problem)) throw new CannotDraw(found?.problem ?? "its structure didn't arrive");
  const [look, setLook] = useState(spec.look);
  const [every, setEvery] = useState(false);
  const [space, setSpace] = useState<{ View: SpaceView } | null>(null);
  const [structure, setStructure] = useState<Structure | null>(null);
  const [problem, setProblem] = useState("");
  const [tries, setTries] = useState(0);

  const { flat = null, solid = null, structure: id = null } = found ?? {};
  useEffect(() => { setLook(spec.look); setEvery(false); setProblem(""); }, [spec.look, spec.name, id, flat, solid]);
  const inSpace = !!id || (!problem && !!solid && (look === "3d" || !flat));
  useEffect(() => {
    if (!inSpace || space) return;
    let gone = false;
    Promise.all([import("./MoleculeSpace.tsx"), import("./engine.ts")]).then(([{ default: View }, { getEngine }]) => { getEngine(); if (!gone) setSpace({ View }); })
      .catch((e: Error) => { if (!gone) setProblem(e.message); });
    return () => { gone = true; };
  }, [inSpace, space, tries]);
  useEffect(() => {
    setStructure(null);
    if (!id) return;
    const stop = new AbortController();
    fetch(`/api/structure/${encodeURIComponent(id)}`, { signal: stop.signal }).then(async (res) => {
      const isJson = res.headers.get("content-type")?.includes("json");
      const body = isJson ? await res.json() as Structure & { detail?: string } : null;
      if (!res.ok) throw new Error(body?.detail ?? `the server answered ${res.status}`);
      if (!body) throw new Error("the server sent an unexpected answer");
      setStructure(body);
    }).catch((e: Error) => { if (e.name !== "AbortError") setProblem(e.message.replace(/\.$/, "")); });
    return () => stop.abort();
  }, [id, tries]);

  if (!found || found.problem) return <div ref={ref} className="molecule"><p className="quiet" role="status">Looking up {spec.name}…</p></div>;
  const shape = id ? structure : solid;
  const partsText = found.parts.map((p) => `${p.name}: ${p.note}`).join(". ");
  const alt = `${found.name}${found.formula ? `, ${found.formula}` : ""}.${partsText ? ` ${partsText}.` : ""}`;
  const other = found.systematic && found.systematic.toLowerCase() !== found.name?.toLowerCase() ? found.systematic : found.formula ? null : found.name;
  return (
    <div className="molecule" role="group" aria-label={spec.title}>
      {flat && solid && (
        <div className="switch molecule-look" role="group" aria-label="Show it">
          <button type="button" aria-pressed={!inSpace} onClick={() => setLook("flat")}>Flat</button>
          <button type="button" aria-pressed={inSpace} disabled={!!problem} onClick={() => setLook("3d")}>3D</button>
        </div>
      )}
      <div ref={ref}>
        {inSpace ? space && shape ? <space.View title={spec.title} alt={alt} shape={shape} parts={found.parts} /> : !problem && <p className="molecule-wait quiet" role="status">Fetching its shape…</p>
          : flat && width > 0 && <FlatPicture atoms={flat} parts={found.parts} width={width} every={every} alt={alt} onEvery={() => setEvery(!every)} />}
      </div>
      {spec.caption && <p className="molecule-about">{spec.caption}</p>}
      <p className="molecule-about quiet">
        {found.formula && <><b className="molecule-formula">{lowered(found.formula)}</b>{found.weight !== null && `, ${formatNumber(found.weight)} g/mol`}. </>}
        {other && `${other}. `}
        {web(found.page) && <a href={web(found.page)} target="_blank" rel="noopener noreferrer">{id ?? "PubChem"}</a>}
      </p>
      {problem && <p className="problem" role="status">{id ? "Its shape couldn't be opened" : "It can't be shown in 3D"}: {problem}. {id && <button type="button" className="link" onClick={() => { setProblem(""); setTries(tries + 1); }}>Try again</button>}</p>}
      <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />
    </div>
  );
}

/** A bond that comes towards the reader is a wedge, one that goes away is hatched. */
function slanted({ look, x1, y1, x2, y2 }: FlatBond): string {
  const long = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [nx, ny] = [(-(y2 - y1) / long) * WEDGE, ((x2 - x1) / long) * WEDGE];
  if (look === "wedge") return `M${x1} ${y1}L${x2 + nx} ${y2 + ny}L${x2 - nx} ${y2 - ny}Z`;
  if (look === "wavy") {
    const count = Math.max(4, Math.round(long / 6));
    return `M${x1} ${y1}` + Array.from({ length: count }, (_, i) => {
      const [t, sign] = [(i + 0.5) / count, i % 2 ? -0.6 : 0.6];
      return `Q${x1 + (x2 - x1) * t + nx * sign} ${y1 + (y2 - y1) * t + ny * sign} ${x1 + (x2 - x1) * ((i + 1) / count)} ${y1 + (y2 - y1) * ((i + 1) / count)}`;
    }).join("");
  }
  const count = Math.max(4, Math.round(long / 5));
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 1) / count;
    const [x, y] = [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    return `M${x + nx * t} ${y + ny * t}L${x - nx * t} ${y - ny * t}`;
  }).join("");
}

function FlatPicture({ atoms, parts, width, every, alt, onEvery }: { atoms: Atoms; parts: FoundPart[]; width: number; every: boolean; alt: string; onEvery: () => void }) {
  const c = CHART_COLORS[useTheme()];
  const { picked, marked, toggle } = usePicking();
  const drawn = useMemo(() => flatOf(atoms, c, width, every), [atoms, c, width, every]);
  const on = picked.length ? picked : marked;
  const nameOf = (symbol: string) => parts.find(({ key: s }) => s === symbol)?.name ?? symbol;
  const chosen = (symbol: string) => on.includes(nameOf(symbol));
  const faded = (...symbols: string[]) => (!on.length || symbols.some(chosen) ? undefined : 0.35);
  return (
    <>
      <svg className={`picture${toggle ? " can-pick" : ""}`} width={width} height={drawn.height} role="img" aria-label={alt}>
        <g transform={`translate(${(width - drawn.width) / 2} 0)`}>
          {drawn.spots.filter((s) => chosen(s.symbol)).map((s, i) => <circle key={i} className="molecule-halo" cx={s.x} cy={s.y} r={15} />)}
          {chosen("H") && drawn.labels.filter((l) => !chosen(l.symbol) && (l.before || l.after.startsWith("H"))).map((l, i) => <circle key={`h-${i}`} className="molecule-halo" cx={l.x} cy={l.y} r={15} />)}
          {drawn.bonds.map((b, i) => (b.look === "line" || b.look === "dash" ? <line key={i} className="molecule-bond" opacity={faded(...b.ends)} strokeDasharray={b.look === "dash" ? "4 3" : undefined} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} />
            : <path key={i} className={b.look === "wedge" ? "molecule-wedge" : "molecule-bond"} opacity={faded(...b.ends)} d={slanted(b)} />))}
          {drawn.labels.map((l, i) => {
            const half = measure(l.symbol, 600, LETTER) / 2;
            const [, hAfter = "", restAfter = ""] = l.after.match(/^(H[₀-₉]*)?(.*)$/) ?? [];
            return (
              <g key={i} className="molecule-atom">
                {l.before && <text x={l.x - half} y={l.y + 6} textAnchor="end" opacity={faded("H")} style={{ fill: l.color }}>{l.before}</text>}
                <text x={l.x - half} y={l.y + 6} style={{ fill: l.color }}>
                  <tspan opacity={faded(l.symbol)}>{l.symbol}</tspan>
                  {hAfter && <tspan opacity={faded("H")}>{hAfter}</tspan>}
                  {restAfter && <tspan opacity={faded(l.symbol)}>{restAfter}</tspan>}
                </text>
              </g>
            );
          })}
          {toggle && drawn.spots.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={13} fill="transparent" onClick={(e) => toggle(nameOf(s.symbol), e.shiftKey)}><title>{nameOf(s.symbol)}</title></circle>)}
        </g>
      </svg>
      {(drawn.hidden > 0 || every) && <p className="plane-zoom"><button type="button" className="link" aria-pressed={every} onClick={onEvery}>{every ? "Hide the hydrogen" : "Show every atom"}</button></p>}
    </>
  );
}
