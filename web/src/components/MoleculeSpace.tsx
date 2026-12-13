import { useMemo } from "react";
import { CHART_COLORS, useTheme } from "../theme.ts";
import type { Atoms, FoundPart } from "../visual-spec.gen.ts";
import { byFold, chainColors, foldColors, moleculeWorld, structureWorld, type Structure } from "./ribbon.ts";
import { Space } from "./Space.tsx";

const FROM_ABOVE = { x: 0.5, y: -1.5, z: 1.5 };   // PubChem lays a molecule down flat
const MOST_NAMED = 8;

export default function MoleculeSpace({ title, alt, shape, parts }: { title: string; alt: string; shape: Atoms | Structure; parts: FoundPart[] }) {
  const c = CHART_COLORS[useTheme()];
  const large = "chains" in shape ? shape : null;
  const world = useMemo(() => ("chains" in shape ? structureWorld(shape, parts, c) : moleculeWorld(shape, parts, c)), [shape, parts, c]);
  const folds = foldColors(c);
  const colors: [string, string][] = !large || large.chains.length > MOST_NAMED ? [] : byFold(large) ? [["Spirals", folds.H], ["Strands", folds.S], ["Loops", folds["-"]]]
    : large.chains.map((x, i) => [`${x.id}. ${x.about ?? x.kind}`, chainColors(c)[i]]);
  return (
    <>
      <Space title={title} alt={alt} view={large ? null : FROM_ABOVE} world={world} named={false} />
      {colors.length > 0 && <ul className="molecule-colors">{colors.map(([name, color], i) => <li key={i}><i style={{ background: color }} aria-hidden="true" />{name}</li>)}</ul>}
    </>
  );
}
