import { handle, type Note } from "./figures.ts";

self.onmessage = (e: MessageEvent<Note>) => handle(e.data);
