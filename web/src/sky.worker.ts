import { handle, type Note } from "./sky-paint.ts";

self.onmessage = (e: MessageEvent<Note>) => handle(e.data);
