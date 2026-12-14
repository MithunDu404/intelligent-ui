const KEYS: [string, string][] = [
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

export const Shortcuts = () => (
  <dl className="keys">{KEYS.map(([key, what]) => <div key={what}><dt>{what}</dt><dd>{key.split(" ").map((k) => <kbd key={k}>{k}</kbd>)}</dd></div>)}</dl>
);
