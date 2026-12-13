import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

/** A modal dialog that closes on a click beside it, but not when a drag that began inside ends there. */
export function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBeside = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) {
      // The page's scrollbar goes while a dialog is open. Keep its width, so nothing behind jumps.
      const root = document.documentElement;
      root.style.setProperty("--bar", `${window.innerWidth - root.clientWidth}px`);
      d.showModal();
    }
    if (!open && d?.open) d.close();
  }, [open]);
  return {
    ref,
    onPointerDown: (e: PointerEvent) => { pressedBeside.current = e.target === ref.current; },
    onClick: (e: MouseEvent) => { if (e.target === ref.current && pressedBeside.current) onClose(); },
  };
}
