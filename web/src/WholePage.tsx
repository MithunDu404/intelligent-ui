import { Component, type ReactNode } from "react";
import { Notice } from "./Notice.tsx";

/** Keeps a reply that can't be shown from taking the whole page with it. */
export class ReplyNet extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    const { error } = this.state;
    return error ? <Notice compact title="This message can't be shown">{error.message.replace(/\.$/, "")}. The rest of the chat is fine.</Notice> : this.props.children;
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
        <span className="notice-mark whole-page-mark" aria-hidden="true">!</span>
        <h1>Something went wrong</h1>
        <p className="muted">Nothing is lost: your chats are kept in this browser. Reload to go on.</p>
        <button type="button" className="btn btn-primary" onClick={() => location.reload()}>Reload</button>
        <details className="whole-page-why"><summary>What happened</summary><p>{error.message}</p></details>
      </main>
    );
  }
}
