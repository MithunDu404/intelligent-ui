import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/anek-devanagari/standard.css";
import "katex/dist/katex.min.css";
import "leaflet/dist/leaflet.css";
import "voice-agent/styles.css";
import "./styles.css";
import { configureVoiceAgent } from "voice-agent";
import { App } from "./App.tsx";
import { guardFocus } from "./keep-focus.ts";
import { WholePage } from "./WholePage.tsx";

configureVoiceAgent({ appName: "Intelligent UI", storageKey: "iui-voice" });

guardFocus();
createRoot(document.getElementById("root")!).render(<StrictMode><WholePage><App /></WholePage></StrictMode>);
