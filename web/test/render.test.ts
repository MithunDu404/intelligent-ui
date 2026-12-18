import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSrcDoc } from "../src/sandbox-doc.ts";

test("a widget can't take its frame to another site", () => {
  assert.match(readFileSync(new URL("../index.html", import.meta.url), "utf8"), /frame-src https:\/\/www\.youtube-nocookie\.com;/);
});

test("sandbox srcdoc carries the CSP and the bridge", () => {
  const doc = buildSrcDoc("<div id=x></div>");
  assert.match(doc, /connect-src 'none'/);
  assert.match(doc, /default-src 'none'/);
  assert.match(doc, /script-src 'unsafe-inline';/);   // and no other source
  assert.match(doc, /window\.host = \{ reducedMotion: .* emit/);
});
