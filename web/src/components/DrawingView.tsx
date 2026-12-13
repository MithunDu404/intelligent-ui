import { useState } from "react";
import { partsOf } from "../edit-spec.ts";
import { still } from "../motion.ts";
import { PickList } from "../PickList.tsx";
import type { Picture } from "../visual-spec.gen.ts";
import { Stage } from "./Stage.tsx";

/** What a thing looks like, with its parts named. */
export default function DrawingView({ spec, streaming }: { spec: Picture; streaming: boolean }) {
  const moves = spec.parts.some((p) => /<animate/.test(p.svg));
  const [moving, setMoving] = useState(() => !still());
  return (
    <div className="drawing" role="group" aria-label={spec.title}>
      <Stage spec={spec} streaming={streaming} moving={moving} />
      {moves && !streaming && <p className="plane-zoom"><button type="button" className="link" onClick={() => setMoving(!moving)}>{moving ? "Hold still" : "Let it move"}</button></p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
