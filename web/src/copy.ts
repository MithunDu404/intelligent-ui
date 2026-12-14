/** Copies text. Browsers keep their clipboard from pages opened at a plain http address, as on a phone in the same network, so those get the old way. */
export async function copyWords(text: string): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const box = document.createElement("textarea");
  const had = document.activeElement as HTMLElement | null;
  box.value = text;
  box.readOnly = true;
  box.style.cssText = "position:fixed;top:0;opacity:0";
  (document.querySelector("dialog[open], .figure-big") ?? document.body).append(box);   // all else is out of reach while one of these is open
  box.select();
  const done = document.execCommand("copy");
  box.remove();
  had?.focus({ preventScroll: true });
  if (!done) throw new Error("the browser doesn't allow it here");
}
