import { Component, type ReactNode } from "react";

/** Keeps a reply that can't be shown from taking the whole page with it. */
export class ReplyNet extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    const { error } = this.state;
    return error ? <p className="problem" role="alert">This message couldn't be shown ({error.message}). The rest of the chat is fine.</p> : this.props.children;
  }
}

/** The last net: an error outside any visual leaves a way back instead of an empty page. */
export class WholePage extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="whole-page" role="alert">
        <h1>Something went wrong</h1>
        <p className="muted">Your chats are kept in this browser. Reload to go on.</p>
        <button type="button" className="btn btn-primary" onClick={() => location.reload()}>Reload</button>
        <p className="muted small">{error.message}</p>
      </main>
    );
  }
}
