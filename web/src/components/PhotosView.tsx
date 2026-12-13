import { useState } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { useDialog } from "../use-dialog.ts";
import type { Photos } from "../visual-spec.gen.ts";
import { Credit, ours } from "./Credit.tsx";

/** Real photos, with who took them. The model wrote what to look for; the server found them. */
export default function PhotosView({ spec, streaming }: { spec: Photos; streaming: boolean }) {
  const { picked, marked, toggle } = usePicking();
  const [big, setBig] = useState<number | null>(null);
  const [broken, setBroken] = useState<number[]>([]);
  const close = () => setBig(null);
  const dialog = useDialog(big !== null, close);
  const names = partsOf(spec).map((p) => p.name);
  const files = spec.found?.files ?? [];
  if (!streaming && !files.some(Boolean)) throw new CannotDraw(spec.found?.problem ?? "no free photo of it was found");
  const one = spec.photos.length === 1;
  const on = picked.length ? picked : marked;
  const shown = big === null ? null : files[big];
  const ready = files.flatMap((f, i) => (f ? [i] : []));
  const step = (by: number) => setBig(ready[(ready.indexOf(big!) + by + ready.length) % ready.length]);
  return (
    <div className={`photos${one ? " photos-one" : ""}`} role="group" aria-label={spec.title}>
      {spec.photos.map((p, i) => {
        const file = files[i];
        const dim = on.length > 0 && !on.includes(names[i]);
        return (
          <figure key={i} className={`${dim ? "photo-dim" : ""}${picked.includes(names[i]) ? " photo-on" : ""}`}>
            {file && !broken.includes(i) ? (
              <button type="button" className="photo" style={one && file.width && file.height ? { aspectRatio: file.width / file.height, width: `min(100%, ${Math.min(file.width, 1280)}px, 62vh * ${file.width / file.height})` } : undefined} aria-label={`Show larger: ${p.caption}`} onClick={() => setBig(i)}>
                <img src={ours(file.src)} alt={p.caption} width={file.width ?? undefined} height={file.height ?? undefined} loading="lazy" decoding="async" onError={() => setBroken((b) => [...b, i])} />
              </button>
            ) : <div className="photo photo-none">{spec.found && <p className="quiet small">{broken.includes(i) ? "The photo didn't load" : `No free photo of “${p.query}” was found`}</p>}</div>}
            <figcaption>{p.caption}{file && <Credit file={file} />}</figcaption>
          </figure>
        );
      })}
      {spec.found?.problem && <p className="problem" role="status">Some are missing: {spec.found.problem}.</p>}
      <dialog {...dialog} tabIndex={-1} autoFocus className="photo-big" aria-label={big === null ? undefined : spec.photos[big].caption} onClose={close} onCancel={close}
        onKeyDown={(e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by && ready.length > 1) step(by); }}>
        {shown && big !== null && <>
          <img src={ours(shown.src)} alt={spec.photos[big].caption} />
          <div>
            <p>{spec.photos[big].caption} <Credit file={shown} /></p>
            <p className="photo-acts">
              {ready.length > 1 && <><button type="button" className="link" onClick={() => step(-1)}>Back</button><button type="button" className="link" onClick={() => step(1)}>Next</button></>}
              {toggle && <button type="button" className="link" onClick={() => { if (!picked.includes(names[big])) toggle(names[big]); close(); }}>Ask about it</button>}
              <button type="button" className="link" onClick={close}>Close</button>
            </p>
          </div>
        </>}
      </dialog>
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
