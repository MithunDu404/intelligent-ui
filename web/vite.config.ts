import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: the browser talks only to Vite, which forwards the text API to uvicorn (8000)
// and the voice bot's WebRTC signalling to Pipecat's dev runner (7860).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8000",
      "/start": "http://localhost:7860",
      "/sessions": "http://localhost:7860",
    },
  },
});
