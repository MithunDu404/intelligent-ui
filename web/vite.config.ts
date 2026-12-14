import { readdir, readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Puts a packed copy next to each text file of the build, which the server sends as it is (`Built` in server/app/main.py). */
const packed: Plugin = {
  name: "packed", apply: "build",
  async writeBundle({ dir }) {
    const files = (await readdir(dir!, { recursive: true })).filter((f) => /\.(js|css|html|json|svg|webmanifest)$/.test(f));
    await Promise.all(files.map(async (f) => {
      const raw = await readFile(`${dir}/${f}`);
      await writeFile(`${dir}/${f}.br`, await promisify(brotliCompress)(raw, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }));
      await writeFile(`${dir}/${f}.gz`, await promisify(gzip)(raw, { level: 9 }));
    }));
  },
};

// Dev: the browser talks only to Vite, which forwards the text API to uvicorn (8000)
// and the voice bot's WebRTC signalling to Pipecat's dev runner (7860).
export default defineConfig({
  plugins: [react(), packed],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/start": "http://localhost:7860",
      "/sessions": "http://localhost:7860",
    },
  },
});
