import { useEffect, useMemo, useState } from "react";
import { partsOf } from "../edit-spec.ts";
import { onStill, still } from "../motion.ts";
import { PickList } from "../PickList.tsx";
import type { Picture } from "../visual-spec.gen.ts";
import { cleanPart, stageSize } from "./picture.ts";
import { Stage } from "./Stage.tsx";

/** What a thing looks like, with its parts named. */
export default function DrawingView({ spec, streaming }: { spec: Picture; streaming: boolean }) {
  const [w, h] = stageSize(spec.width, spec.height);
  const moves = useMemo(() => typeof DOMParser !== "undefined" && spec.parts.some((p) => {
    const c = cleanPart(p.svg, w, h);
    return c !== null && c.moving !== c.still;
  }), [spec.parts, w, h]);
  const [moving, setMoving] = useState(() => !still());
  useEffect(() => onStill((calm) => setMoving(!calm)), []);
  return (
    <div className="drawing" role="group" aria-label={spec.title}>
      <Stage spec={spec} streaming={streaming} moving={moving} />
      {moves && !streaming && <p className="plane-zoom"><button type="button" className="link" onClick={() => setMoving(!moving)}>{moving ? "Hold still" : "Let it move"}</button></p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
