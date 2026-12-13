import { useEffect, useState } from "react";

const SHOWN_MS = 10_000;

/** What just happened, with a way back. It stays while the mouse or the keyboard focus is on it. */
export function Toast({ text, onUndo, onDone }: { text: string; onUndo?: () => void; onDone: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const t = setTimeout(onDone, SHOWN_MS);
    return () => clearTimeout(t);
  }, [held, text]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <p className="toast" role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>{text}{" "}
      {onUndo && <button type="button" className="link" onClick={() => { onUndo(); onDone(); }}>Undo</button>}</p>
  );
}
