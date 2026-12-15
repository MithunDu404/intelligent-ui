import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/anek-devanagari/wght.css";
import "katex/dist/katex.min.css";
import "leaflet/dist/leaflet.css";
import "voice-agent/styles.css";
import "./styles.css";
import { configureVoiceAgent } from "voice-agent";
import { App } from "./App.tsx";
import { sendSignedIn } from "./api-fetch.ts";
import { ONLINE } from "./session.ts";
import { SignedIn } from "./SignIn.tsx";
import { guardFocus } from "./keep-focus.ts";
import { WholePage } from "./WholePage.tsx";

configureVoiceAgent({ appName: "Intelligent UI", storageKey: "iui-voice" });

guardFocus();
if (ONLINE) sendSignedIn();
const page = ONLINE ? <SignedIn>{(user) => <App key={user.id} />}</SignedIn> : <App />;
createRoot(document.getElementById("root")!).render(<StrictMode><WholePage>{page}</WholePage></StrictMode>);
