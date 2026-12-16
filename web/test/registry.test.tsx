import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { getReady, Visual } from "../src/registry.tsx";

await getReady(["table", "math"]);

async function html(el: React.ReactElement) {
  const { prelude } = await prerenderToNodeStream(el);   // waits for lazy components
  let out = ""; for await (const c of prelude) out += c; return out;
}

test("registry renders a valid table spec once its code is here", async () => {
  const out = await html(<Visual streaming={false} spec={{ component: "table", title: "Plans",
    columns: [{ key: "n", label: "Name" }], rows: [["Pro"]] }} />);
  assert.match(out, /<caption class="sr-only">Plans<\/caption>/);
  assert.match(out, /<th scope="row">Pro<\/th>/);            // first column labels the row
});

test("invalid spec: skeleton while streaming, message when done", async () => {
  const bad = { component: "table", title: "Plans" };
  assert.match(await html(<Visual streaming spec={bad} />), /aria-busy="true"/);
  assert.match(await html(<Visual streaming={false} spec={bad} />), /can&#x27;t be shown/);
});

test("model text in a spec is escaped, not run as HTML", async () => {
  const out = await html(<Visual streaming={false} spec={{ component: "table", title: "<img src=x onerror=alert(1)>",
    columns: [{ key: "n", label: "N" }], rows: [["<script>x</script>"]] }} />);
  assert.doesNotMatch(out, /<img src=x/);
  assert.doesNotMatch(out, /<script>x/);
});
