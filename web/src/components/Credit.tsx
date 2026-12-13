import type { FoundFile } from "../visual-spec.gen.ts";

/** An address that is safe to put in a link. */
export const web = (url: string | null) => (url && /^https?:\/\//.test(url) ? url : undefined);
/** The app's own copy of a found file. Anything else is refused: an address must never come from the model. */
export const ours = (src: string | null | undefined) => (src?.startsWith("/api/media?u=") ? src : undefined);

/** Who made it, and how it may be used. The free licences ask for this. */
export function Credit({ file, at }: { file: FoundFile; at?: string }) {
  return (
    <span className="credit">
      {file.author && <>{file.author}, </>}
      {file.licence && <>{web(file.licence_url) ? <a href={web(file.licence_url)} target="_blank" rel="noopener noreferrer">{file.licence}</a> : file.licence}, </>}
      <a href={web(file.page)} target="_blank" rel="noopener noreferrer">{at ?? "source"}</a>
    </span>
  );
}
