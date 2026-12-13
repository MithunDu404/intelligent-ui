import { WebGLRenderer, type Camera, type Scene } from "three";
import { CannotDraw } from "../kinds.ts";

// A page may have only about 16 of these at once, and the oldest is taken away without a word. So every 3D view shares one,
// and keeps its own copy of the picture.
let engine: WebGLRenderer | undefined;
const redraws = new Set<() => void>();

export function getEngine(): WebGLRenderer {
  if (engine) return engine;
  try { engine = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" }); } catch { throw new CannotDraw("this browser can't show 3D"); }
  engine.setPixelRatio(1);
  engine.domElement.addEventListener("webglcontextrestored", () => redraws.forEach((r) => r()));
  return engine;
}
export function onRestored(redraw: () => void) {
  redraws.add(redraw);
  return () => { redraws.delete(redraw); };
}

/** Draws the scene and puts the picture on `canvas`. */
export function drawOn(canvas: HTMLCanvasElement, scene: Scene, camera: Camera) {
  const gl = getEngine();
  if (gl.getContext().isContextLost()) return;
  const { width, height } = canvas;
  const [w, h] = [width, height].map((side) => Math.min(side, gl.capabilities.maxTextureSize));
  if (w <= 0 || h <= 0) return;
  const own = gl.domElement;
  if (own.width < w || own.height < h) gl.setSize(Math.max(own.width, w), Math.max(own.height, h), false);
  gl.setViewport(0, 0, w, h);
  gl.setScissor(0, 0, w, h);
  gl.setScissorTest(true);
  gl.render(scene, camera);
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(own, 0, own.height - h, w, h, 0, 0, width, height);
}
