const CAN_FOCUS = "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]";
const WAIT_MS = 60;

/** When the button that was just used goes away or is switched off, the browser drops the keyboard focus to the top of the
 *  page. This puts it back on that button once it works again, or on the nearest thing that is left. */
export function guardFocus(doc: Document = document): () => void {
  let path: HTMLElement[] = [];   // what had the focus, and all that it was in
  let due = 0;
  const lost = () => path.length > 0 && (doc.activeElement === doc.body || !doc.activeElement);
  const open = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0 && !el.closest("[inert]");
  function put() {
    if (!lost()) return;
    const [last, ...around] = path;
    if (open(last)) { if (!(last as HTMLButtonElement).disabled) last.focus({ preventScroll: true }); return; }
    const left = around.find((el) => !el.matches("html, body, #root") && open(el) && el.querySelector(CAN_FOCUS));
    const next = left && [...left.querySelectorAll<HTMLElement>(CAN_FOCUS)].find(open);
    if (next && !(next.matches("textarea, input") && matchMedia("(pointer: coarse)").matches)) next.focus({ preventScroll: true });   // not the phone's keyboard
  }
  const onFocus = (e: FocusEvent) => { path = []; for (let el = e.target as HTMLElement | null; el; el = el.parentElement) path.push(el); };
  const onPress = () => { path = []; };
  const seen = new MutationObserver(() => { if (lost()) { clearTimeout(due); due = window.setTimeout(put, WAIT_MS); } });
  doc.addEventListener("focusin", onFocus);
  doc.addEventListener("pointerdown", onPress, true);
  seen.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "inert", "open"] });
  return () => { seen.disconnect(); clearTimeout(due); doc.removeEventListener("focusin", onFocus); doc.removeEventListener("pointerdown", onPress, true); };
}

/** After something with the keyboard focus has gone from the page, moves the focus to the element with this id. */
export function keepFocus(id: string) {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body || !document.activeElement) document.getElementById(id)?.focus({ preventScroll: true });
  });
}
