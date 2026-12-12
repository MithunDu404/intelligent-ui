import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

// Mermaid's parser needs a DOM (DOMPurify). jsdom is enough to check syntax on the
// server before we send a diagram spec, so a broken diagram never reaches the screen.
const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser });

test("mermaid.parse accepts good diagrams and rejects broken ones", async () => {
  const mermaid = (await import("mermaid")).default;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
  assert.ok(await mermaid.parse("flowchart LR\n  A[Mic] --> B[STT] --> C[LLM] --> D[TTS]"));
  assert.equal(await mermaid.parse("flowchart LR\n  A --> ", { suppressErrors: true }), false);
});
