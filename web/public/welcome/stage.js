// The fixed canvas behind the page: a sky printed in a few inks, sprayed into each other, and 65,536 specks of dust that take shapes.
"use strict";

const EYE = 4;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

const QUAD = HEAD + `
uniform vec4 uRect;
out vec2 vUv;
void main(){
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUv = c;
  gl_Position = vec4(mix(uRect.xy, uRect.zw, c), 0., 1.);
}`;

const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*noise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
`;

// The second sky spreads from a point: x, y, how far.
const FLOOD = NOISE + `
uniform vec3 uFlood;
uniform vec4 uLook;     // height of the planet's edge, streaks, unused, planet
uniform float uT, uAspect;
float edge(vec2 p){ float R = 8. + uAspect * 9.; return length(p - vec2(0., uLook.x - R)) - R; }
float height(vec2 p){ return mix((p.y + 1.) * .5, edge(p) * .5, uLook.w); }
float wander(vec2 p){ return fbm(vec2(p.x*.8 + uT*.012, height(p)*5.5 - uT*.006)); }
float flooded(vec2 p, float drift){ return uFlood.z > 0. ? smoothstep(0., .2, uFlood.z - length(p - uFlood.xy) + (drift - .5) * .9) : 0.; }
`;

// Alpha says how far the print may spray a colour here: hardly at an edge, widely in the open sky.
const SKY = HEAD + FLOOD + `
in vec2 vUv; out vec4 o;
uniform vec3 uC[4], uD[4];
uniform vec3 uG, uH, uSunC;
uniform vec4 uSun;      // x, y, size, how much of it shows
void main(){
  vec2 p = (vUv*2.-1.) * vec2(uAspect, 1.);
  float d = edge(p), up = height(p), h = clamp(up, 0., 1.);
  float drift = wander(p);
  float fine = fbm(vec2(p.x*1.7 - uT*.02 + drift*1.6, up*21. + drift*2.));
  float bend = h + (drift - .5) * .2 * uLook.y;
  float over = flooded(p, drift);
  vec3 k0 = mix(uC[0], uD[0], over), k1 = mix(uC[1], uD[1], over), k2 = mix(uC[2], uD[2], over), k3 = mix(uC[3], uD[3], over);
  vec3 c = mix(k0, k1, smoothstep(.04, .17, bend));
  c = mix(c, k2, smoothstep(.24, .42, bend));
  c = mix(c, k3, smoothstep(.56, .82, bend));
  c = mix(c, k1, smoothstep(.56, .74, fine) * exp(-abs(up - .24) * 4.) * uLook.y * .8);
  float spray = 1.;

  vec2 s = p - uSun.xy; float sd = length(s) - uSun.z;
  if (uSun.w > .001) {
    c = mix(c, uSunC, smoothstep(.004, -.004, sd) * uSun.w);
    spray = min(spray, abs(sd) * 5. + step(0., sd) * .02);
  }
  if (uLook.w > .001) {
    vec3 ground = mix(uG, uH, over);
    float land = fbm(vec2(p.x * 3.4 + uT*.006, d * 15. + p.x * .5));
    ground = mix(ground, k0, exp(d * 13.) * smoothstep(.3, .75, land) * .4);
    c = mix(c, ground, smoothstep(.004, -.004, d) * uLook.w);
    spray = min(spray, max(abs(d) * 4.2, .035));
  }
  o = vec4(c, spray);
}`;

const DUST = HEAD + `
uniform sampler2D tPA, tPB, tCA, tCB;
uniform vec4 uA[3], uB[3];
uniform vec4 uWake[6];
uniform vec3 uDustC;
uniform vec2 uLevel;    // dust alpha, how solid
uniform float uT, uP, uAspect, uPx, uScroll, uGrow, uStir;
out vec4 vC; out float vSoft;

vec3 dice(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return vec3(v) / 4294967295.; }
vec3 ry(vec3 q, float a){ float c = cos(a), s = sin(a); return vec3(c*q.x + s*q.z, q.y, c*q.z - s*q.x); }
vec3 tilt(vec3 q, float x, float z){
  float c = cos(x), s = sin(x); q = vec3(q.x, c*q.y - s*q.z, s*q.y + c*q.z);
  c = cos(z); s = sin(z); return vec3(c*q.x - s*q.y, s*q.x + c*q.y, q.z);
}
const vec3 L = vec3(-.62, .30, .72);

// xyz on the stage, w = brightness.
vec4 place(vec4 t, float phase, vec4 a, vec4 b, vec4 k, vec3 r, out float blur){
  int m = int(a.x + .5);
  blur = 0.;
  if (t.w < 0.) return vec4(t.xyz + b.xyz, 1.);
  if (m == 0) {
    float z = r.z * r.z * 4.6 - 2.6;
    float wide = (EYEZ - z) / EYEZ;
    float y = fract(r.y + uT * (.0035 + .006 * r.x) + uScroll * (.10 + .22 * (z + 2.6) / 4.6)) * 2.7 - 1.35;
    float x = (fract(r.x + sin(uT * .05 + r.y * 40.) * .006) * 2. - 1.) * (uAspect + .3);
    blur = smoothstep(.5, 1.9, z);
    float tw = .55 + .45 * sin(uT * (.5 + r.x * 1.6) + r.y * 60.);
    return vec4(x * wide, y * wide, z, tw * (.25 + .75 * r.x * r.x));
  }
  vec3 q = t.xyz; float lum = 1.;
  if (m == 2) {
    float rr = length(q.xz);
    if (phase < .5) q = ry(q, uT * .34 / pow(rr, 1.5));
    vec3 v = tilt(q, k.x, k.y);
    if (phase > .5) {
      lum = smoothstep(-.04, .06, v.z) * (.5 + .7 * max(0., dot(normalize(v), L)));
    } else {
      float along = dot(v, L);
      float off = length(v - L * along);
      lum = (along < 0. ? smoothstep(.97, 1.03, off) * .93 + .07 : 1.);
      if (v.z < 0. && length(v.xy) < .985) lum = 0.;
    }
    return vec4(v * a.y + b.xyz, lum * a.w);
  }
  q = ry(q, b.w);
  q = tilt(q, k.x, k.y);
  if (m == 3) {
    float rr = length(q); vec3 n = q / rr;
    bool high = rr > 1.004;
    lum = high ? ((q.z < 0. && length(q.xy) < 1.) ? 0. : 1.) : mix(.035, 1., smoothstep(-.04, .1, n.z)) * (.55 + .65 * max(0., dot(n, L)));
  } else {
    lum = .78 + .24 * smoothstep(-.9, .9, q.z);
  }
  if (phase > 0.) {
    float beat = fract(phase - uT * k.z);
    lum *= k.w + (1.7 - k.w) * pow(1. - abs(beat * 2. - 1.), 10.);
  }
  return vec4(q * a.y + b.xyz, lum * a.w);
}
void main(){
  int id = gl_VertexID;
  ivec2 at = ivec2(id & 255, id >> 8);
  vec3 r = dice(uvec3(id, 7, 31)), more = dice(uvec3(id, 101, 5));
  bool always = more.x < .07;
  vec4 a = texelFetch(tPA, at, 0), b = texelFetch(tPB, at, 0);
  vec4 ca = texelFetch(tCA, at, 0), cb = texelFetch(tCB, at, 0);
  vec4 A0 = uA[0], B0 = uB[0];
  if (always) { A0.x = 0.; B0.x = 0.; a.w = 1.; b.w = 1.; }
  float ba, bb;
  vec4 P = place(a, ca.a, A0, uA[1], uA[2], r, ba);
  vec4 Q = place(b, cb.a, B0, uB[1], uB[2], r, bb);

  float s = more.y * .42;
  float t = clamp((uP - s) / .58, 0., 1.);
  t = t*t*t*(t*(t*6.-15.)+10.);
  vec3 pos = mix(P.xyz, Q.xyz, t);
  float mid = sin(3.14159 * t);
  if (!always) {
    vec3 f = pos * 2.1 + r * .5;
    vec3 c = vec3(sin(f.y*1.7 + uT*.5) + cos(f.z*1.3), sin(f.z*1.5 + uT*.4) + cos(f.x*1.9), sin(f.x*1.6 - uT*.45) + cos(f.y*1.4));
    pos += c * mid * (.10 + .24 * r.y) * uStir;
    float turn = mid * (.5 + r.x * .7) * uStir;
    vec2 m = pos.xy - uB[1].xy;
    pos.xy = uB[1].xy + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * m;
  }
  float persp = EYEZ / max(EYEZ - pos.z, .4);
  vec2 scr = pos.xy * persp;
  for (int i = 0; i < 6; i++) {
    vec2 d = scr - uWake[i].xy;
    float g = exp(-dot(d, d) / .030) * uWake[i].z;
    scr += (normalize(d + 1e-4) * .055 + vec2(-d.y, d.x) * .65) * g;
  }

  bool dA = A0.x < .5 && a.w > 0., dB = B0.x < .5 && b.w > 0.;
  vec4 cA = dA ? vec4(uDustC, uLevel.x) : vec4(ca.rgb, 1.);
  vec4 cB = dB ? vec4(uDustC, uLevel.x) : vec4(cb.rgb, 1.);
  vec4 col = mix(cA, cB, t);
  float lum = mix(P.w, Q.w, t);
  float blur = mix(ba, bb, t);
  float ballA = abs(A0.x - 2.) < .5 && ca.a > .5 ? uA[2].w : 1., ballB = abs(B0.x - 2.) < .5 && cb.a > .5 ? uB[2].w : 1.;
  float size = uPx * uGrow * mix(abs(a.w) * ballA, abs(b.w) * ballB, t) * persp * (1. + mid * .25);
  float big = size * (1. + blur * 15.);
  // Solid dust keeps its place in the shade instead of fading, so a shape reads as a thing in front of the sky.
  float solid = uLevel.y * (1. - mix(dA ? 1. : 0., dB ? 1. : 0., t));   // loose dust stays light
  float there = mix(lum, max(min(lum, 1.), .94 * step(.02, lum)), solid);
  col.rgb *= mix(1., max(lum / max(there, .001), .2), solid);
  float al = col.a * there * mix(1., mix(.035, .0, uLevel.y), smoothstep(0., .45, blur));
  if (big < 1.4) { al *= big / 1.4; big = 1.4; }
  vSoft = blur;
  vC = vec4(col.rgb, al);
  gl_PointSize = big;
  bool hide = al < .004;
  gl_Position = hide ? vec4(9., 9., 9., 1.) : vec4(scr.x / uAspect, scr.y, 0., 1.);
}`.replaceAll("EYEZ", EYE.toFixed(1));

const DUST_F = HEAD + `
in vec4 vC; in float vSoft; out vec4 o;
uniform vec2 uLevel;
void main(){
  float r = length(gl_PointCoord * 2. - 1.);
  float a = smoothstep(1., mix(.25, .82, vSoft), r);
  if (a < .004) discard;
  a *= vC.a;
  o = vec4(vC.rgb * a, min(a, 1.) * uLevel.y);
}`;

// The sky's colours are scattered a little, speck by speck, and everything gets a faint tooth. Words are not in here: they stay clean.
const FINAL = HEAD + `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
in vec2 vUv; out vec4 o;
uniform sampler2D tSky, tDust;
uniform vec2 uRes; uniform float uDot;
void main(){
  vec2 cell = floor(vUv * uRes / uDot);
  float a = hash(cell + 3.7), b = hash(cell + 91.3), far = hash(cell * 1.31 + 17.9);
  float spray = texture(tSky, vUv).a;
  vec3 c = texture(tSky, vUv + vec2(a - .5, (b - .5) * 1.6) * far * far * .16 * spray).rgb;
  vec4 d = texture(tDust, vUv);
  c = c * (1. - clamp(d.a, 0., 1.)) + d.rgb;
  c += (a - .5) * .03;
  o = vec4(c, 1.);
}`;

class Stage {
  constructor(canvas) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL 2 is not available");
    Object.assign(this, { gl, canvas, p: 1, stir: 1, next: null, level: 0, time: 0, frames: [], wake: [], count: COUNT });
    this.half = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    gl.getExtension("OES_texture_float_linear");
    this.sky = this.program(QUAD, SKY);
    this.dust = this.program(DUST, DUST_F);
    this.final = this.program(QUAD, FINAL);
    this.most = Math.min(screen.width, screen.height) < 700 ? 24000 : COUNT;
    gl.bindVertexArray(gl.createVertexArray());
    this.shapes = {};
    this.add("dust", { pos: new Float32Array(COUNT * 4).fill(1), col: new Uint8Array(COUNT * 4).fill(255), view: () => ({ mode: 0 }) });
    this.from = this.to = this.shapes.dust;
  }
  program(vs, fs) {
    const { gl } = this, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return { p, at: {} };
  }
  // Asking a program anything before the driver is done would freeze the page until it is.
  async compiled() {
    const { gl } = this, ext = gl.getExtension("KHR_parallel_shader_compile"), all = [this.sky, this.dust, this.final];
    while (ext && !all.every(({ p }) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) await new Promise(requestAnimationFrame);
    for (const { p, at } of all) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p), ...gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s))].join("\n"));
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
        at[name] = gl.getUniformLocation(p, name);
      }
    }
  }
  texture(linear = true) {
    const { gl } = this, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, linear ? gl.LINEAR : gl.NEAREST);
    return t;
  }
  add(name, { pos, col, view, labels = [] }) {
    const { gl } = this, old = this.shapes[name], shape = old ?? { name, tp: this.texture(false), tc: this.texture(false) };
    gl.bindTexture(gl.TEXTURE_2D, shape.tp);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIDE, SIDE, 0, gl.RGBA, gl.FLOAT, pos);
    gl.bindTexture(gl.TEXTURE_2D, shape.tc);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIDE, SIDE, 0, gl.RGBA, gl.UNSIGNED_BYTE, col);
    return (this.shapes[name] = Object.assign(shape, { view, labels }));
  }
  get settled() { return this.p >= 1; }
  go(name, seconds = 2, stir = 1) {
    const last = this.next?.name ?? this.to.name;
    if (last === name) return;
    if (!this.settled) { this.next = { name, seconds, stir }; return; }
    this.from = this.to; this.to = this.shapes[name]; this.p = 0; this.seconds = seconds; this.stir = stir;
  }
  // The dust takes off from `name` (words, as points) towards `to`.
  burst(name, to, seconds, stir = 1) {
    this.from = this.shapes[name]; this.to = this.shapes[to]; this.p = 0; this.seconds = seconds; this.stir = stir; this.next = null;
  }
  target(w, h, small) {
    const { gl } = this, tex = this.texture(), fb = gl.createFramebuffer();
    gl.texImage2D(gl.TEXTURE_2D, 0, this.half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, this.half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }
  resize() {
    const { gl, canvas } = this, W = innerWidth, H = innerHeight;
    const cap = Math.min([2, 1.4, 1, 0.8][this.level], this.most < COUNT ? 1.6 : 2), most = [2.6e6, 1.8e6, 1.15e6, 0.75e6][this.level];
    this.dpr = Math.min(devicePixelRatio || 1, cap, Math.sqrt(most / (W * H)));
    this.count = Math.min(this.most, [COUNT, 46000, 30000, 18000][this.level], W < 700 ? 24000 : COUNT);
    const w = Math.max(2, Math.round(W * this.dpr)), h = Math.max(2, Math.round(H * this.dpr));
    canvas.width = w; canvas.height = h;
    this.aspect = W / H; this.W = W; this.H = H;
    for (const t of Object.values(this.targets ?? {})) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const part = (n) => [Math.max(2, Math.ceil(w / n)), Math.max(2, Math.ceil(h / n))];
    this.targets = { sky: this.target(...part(this.level > 1 ? 3 : 2)), dust: this.target(w, h) };
  }
  touch(x, y, force) {
    this.wake.unshift([x, y, force]);
    this.wake.length = Math.min(this.wake.length, 6);
  }
  /** Where a point of a shape is on the page, in CSS pixels. The same sums as the shader. */
  project([x, y, z], v, spin = true) {
    const yaw = spin ? v.yaw ?? 0 : 0, [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    [x, z] = [c * x + s * z, c * z - s * x];
    const [cx, sx, cz, sz] = [Math.cos(v.rx ?? 0), Math.sin(v.rx ?? 0), Math.cos(v.rz ?? 0), Math.sin(v.rz ?? 0)];
    [y, z] = [cx * y - sx * z, sx * y + cx * z];
    [x, y] = [cz * x - sz * y, sz * x + cz * y];
    const depth = z, k = v.scale;
    [x, y, z] = [x * k + (v.x ?? 0), y * k + (v.y ?? 0), z * k + (v.z ?? 0)];
    const persp = EYE / (EYE - z);
    return { x: ((x * persp) / this.aspect + 1) * 0.5 * this.W, y: (1 - y * persp) * 0.5 * this.H, depth };
  }
  use(prog, values) {
    const { gl } = this;
    gl.useProgram(prog.p);
    let unit = 0;
    for (const [k, v] of Object.entries(values)) {
      const at = prog.at[k];
      if (at === undefined) continue;
      if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(at, unit++); }
      else if (typeof v === "number") gl.uniform1f(at, v);
      else if (k === "uC" || k === "uD") gl.uniform3fv(at, v);
      else if (k === "uA" || k === "uB" || k === "uWake") gl.uniform4fv(at, v);
      else gl[`uniform${v.length}fv`](at, v);
    }
  }
  quad(to, prog, values, rect = [-1, -1, 1, 1]) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null);
    gl.viewport(0, 0, to?.w ?? this.canvas.width, to?.h ?? this.canvas.height);
    this.use(prog, { uRect: rect, ...values });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // Slow frames get fewer specks and pixels. If that does not help, the graphics were not what was slow, and it is undone.
  pace(dt) {
    if (document.hidden || dt > 0.25) return;
    this.frames.push(dt);
    if (this.frames.length < 40) return;
    const usual = this.frames.sort((a, b) => a - b)[20];
    this.frames = [];
    if (this.before) {
      if (usual > this.before * 0.9) { this.level--; this.resize(); this.patience = 12; }
      this.before = 0;
    } else if (this.patience > 0) this.patience--;
    else if (usual > 0.0195 && this.level < 3) { this.before = usual; this.level++; this.resize(); }
  }
  draw(dt, look, ctx) {
    const { gl } = this, T = this.targets;
    if (ctx.ready) this.pace(dt);
    this.time += Math.min(dt, 0.05);
    if (this.p < 1) {
      this.p = Math.min(1, this.p + (dt / this.seconds) * (this.next ? 2.6 : 1));
      if (this.p >= 1 && this.next) { const { name, seconds, stir } = this.next; this.next = null; this.go(name, seconds, stir); }
    }
    this.wake.forEach((w) => { w[2] *= Math.exp(-dt * 3.4); });
    this.seen = this.to.view(this.time, ctx);
    if (ctx.hidden) return;
    const wake = new Float32Array(24);
    this.wake.forEach((w, i) => wake.set(w, i * 4));

    gl.disable(gl.BLEND);
    const world = { uFlood: look.flood, uLook: look.look, uT: this.time, uAspect: this.aspect }, then = look.next;
    this.quad(T.sky, this.sky, { ...world, uC: look.stops, uD: then.stops, uG: look.ground, uH: then.ground, uSun: look.sun, uSunC: look.sunC });

    const pack = (v) => [v.mode, v.scale ?? 1, 0, v.gain ?? 1, v.x ?? 0, v.y ?? 0, v.z ?? 0, v.yaw ?? 0, v.rx ?? 0, v.rz ?? 0, v.beat ?? 0, v.rest ?? 1];
    const values = {
      tPA: this.from.tp, tPB: this.to.tp, tCA: this.from.tc, tCB: this.to.tc,
      uA: pack(this.from.view(this.time, ctx)), uB: pack(this.seen), uWake: wake, uDustC: look.dustC,
      uLevel: [look.dustA, look.solid], uT: this.time, uP: this.p, uStir: this.stir, uAspect: this.aspect,
      uPx: look.grain * this.dpr * Math.min(1.25, Math.max(0.8, this.H / 860)), uScroll: ctx.scroll, uGrow: this.W < 700 ? 1 : Math.min(1.5, Math.sqrt(COUNT / this.count) ** 0.8),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.dust.fb);
    gl.viewport(0, 0, T.dust.w, T.dust.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.use(this.dust, values);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.disable(gl.BLEND);

    this.quad(null, this.final, { tSky: T.sky.tex, tDust: T.dust.tex, uRes: [this.canvas.width, this.canvas.height], uDot: Math.max(1, Math.round(1.15 * this.dpr)) });
  }
}
