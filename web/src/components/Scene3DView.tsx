import { useMemo } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { PickList } from "../PickList.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import type { Scene3D } from "../visual-spec.gen.ts";
import { build } from "./solids.ts";
import { Space } from "./Space.tsx";

export default function Scene3DView({ spec, streaming }: { spec: Scene3D; streaming: boolean }) {
  const c = CHART_COLORS[useTheme()];
  const world = useMemo(() => {
    if (streaming && !spec.solids.length) return null;
    try { return build(spec, c); } catch (e) { if (streaming && e instanceof CannotDraw) return null; throw e; }
  }, [spec, c, streaming]);
  return (
    <>
      <Space title={spec.title} alt={spec.alt} view={spec.view} world={world} axes={!spec.axes ? "none" : spec.solids.some((s) => s.kind === "surface") ? "edges" : "through"} />
      {world && !streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </>
  );
}
