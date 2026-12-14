/** What is typed in the text box. It lives outside the page's state, so that a key press redraws the box and nothing else. */
export class Draft {
  private text: string;
  private listeners = new Set<() => void>();
  constructor(text: string) { this.text = text; }
  get = () => this.text;
  set = (to: string) => { if (to === this.text) return; this.text = to; for (const l of this.listeners) l(); };
  subscribe = (listen: () => void) => { this.listeners.add(listen); return () => { this.listeners.delete(listen); }; };
}
