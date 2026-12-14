import { Icon } from "./icons.tsx";
import { useDialog } from "./use-dialog.ts";

export const KEYS: [string, string][] = [
  ["Enter", "Send the question"],
  ["Shift Enter", "Start a new line"],
  ["↑", "Bring back your last question, in an empty text box"],
  ["/", "Go to the text box"],
  ["Ctrl Shift O", "Start a new chat"],
  ["Ctrl B", "Show or hide the sidebar"],
  ["Esc", "Stop the answer, or drop what you picked"],
  ["Ctrl Z", "Undo the last change to the visual"],
  ["Ctrl Shift Z", "Redo it"],
  ["← →", "Move between the parts of a chart"],
  ["Enter", "Pick a part, when you are on a chart"],
  ["Shift click", "Pick everything up to there"],
  ["?", "Show this list"],
];

export function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <dialog {...useDialog(open, onClose)} className="sheet" aria-labelledby="keys-title" onClose={onClose}>
      <div className="sheet-inner">
        <header className="sheet-head">
          <h2 id="keys-title">Keys</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
        </header>
        <dl className="keys">
          {KEYS.map(([key, what]) => <div key={what}><dt>{key.split(" ").map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{what}</dd></div>)}
        </dl>
      </div>
    </dialog>
  );
}
