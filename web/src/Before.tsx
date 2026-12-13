import { Component } from "react";

/** Runs `run` just before the page changes, whenever `when` is different. Only a class is told about that moment. */
export class Before extends Component<{ when: string; run: () => void }> {
  getSnapshotBeforeUpdate(was: { when: string }) {
    if (was.when !== this.props.when) this.props.run();
    return null;
  }
  componentDidUpdate() {}
  render() { return null; }
}
