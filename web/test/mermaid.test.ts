import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("each example the model is given is one Mermaid can draw", async () => {
  const mermaid = (await import("mermaid")).default;
  const python = readFileSync(new URL("../../server/app/guides.py", import.meta.url), "utf8").split("DIAGRAMS:")[1].split("\n]\n")[0];
  const examples = [...python.matchAll(/re\.compile\(.*\),\n([^]*?)\),\n?(?= {4}\(|$)/g)].map(([, text]) =>
    [...text.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map((m) => (m[1] ?? m[2]).replace(/\\n/g, "\n").replace(/\\(.)/g, "$1")).join(""));
  assert.ok(examples.length >= 12, `only ${examples.length} found`);
  for (const text of examples) assert.ok(await mermaid.parse(text), text);
});
