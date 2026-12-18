// The fixed canvas behind the page: a sky that runs from before dawn to night, and 65,536 specks of dust that take shapes.
"use strict";

const SIDE = 256, COUNT = SIDE * SIDE, EYE = 4;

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

const SKY = HEAD + NOISE + `
in vec2 vUv; out vec4 o;
uniform vec3 uC[4];
uniform vec3 uSunC;
uniform vec4 uSun;      // x, y, strength, disc
uniform vec4 uLook;     // limb height, haze, beams, planet
uniform vec2 uPt;
uniform float uT, uAspect;
void main(){
  vec2 p = (vUv*2.-1.) * vec2(uAspect, 1.);
  float R = 3. + uAspect * 3.2;
  float d = length(p - vec2(0., uLook.x - R)) - R;
  float up = mix((p.y + 1.) * .5, d * .5, uLook.w);
  float h = clamp(up, 0., 1.);

  float drift = fbm(vec2(p.x*.8 + uT*.012, up*5.5 - uT*.006));
  float fine = fbm(vec2(p.x*2.2 - uT*.02 + drift*1.6, up*17. + drift*2.));
  float bend = h + (drift - .5) * .13 * uLook.y;

  vec3 c = mix(uC[0], uC[1], smoothstep(0., .22, bend));
  c = mix(c, uC[2], smoothstep(.16, .55, bend));
  c = mix(c, uC[3], smoothstep(.45, 1., bend));

  vec2 toSun = p - uSun.xy;
  float far = length(toSun * vec2(.72, 1.));
  float reach = exp(-far * 1.15);
  c += uSunC * reach * uSun.z * .62;
  c += uSunC * exp(-far * 4.2) * uSun.z * .34;

  float lit = smoothstep(.46, .86, fine) * exp(-abs(up - .2) * 3.4);
  c = mix(c, mix(uC[0], uSunC, .55) * 1.08, lit * uLook.y * (.25 + reach * 1.1) * .62);

  float disc = smoothstep(.2, .193, length(toSun));
  c += uSunC * exp(-max(length(toSun) - .2, 0.) * 9.) * .3 * uSun.w;
  c = mix(c, mix(vec3(1.,.97,.88), uSunC, (1. - smoothstep(-.2, .1, toSun.y)) * .3) * 1.75, disc * uSun.w);

  // light through a tall window, for the day
  float slant = p.x * .82 + p.y * .57 + (uPt.x * .06);
  float rays = smoothstep(.1,.75, noise(vec2(slant*1.5 + uT*.02, 3.))) * smoothstep(.2,.8, noise(vec2(slant*4.6 - uT*.03, 9.)) * .6 + .35);
  c = mix(c, c * vec3(1.02,1.0,.965) + vec3(.035,.024,.0), rays * uLook.z);
  c -= (1. - rays) * vec3(.032,.026,.016) * uLook.z;

  if (uLook.w > .001) {
    float facing = exp(-abs(p.x - uSun.x) * (1.5 / max(uAspect, 1.)));
    float above = exp(-max(d, 0.) * 13.) * .75 + exp(-max(d, 0.) * 3.6) * .3;
    c += mix(uC[0], uSunC, .5) * above * facing * uSun.z * uLook.w;
    float land = fbm(vec2(p.x * 3.4 + uT*.006, d * 15. + p.x * .5));
    vec3 ground = uC[3] * .42 + mix(uC[0], uSunC, .4) * exp(d * 10.) * facing * (.18 + land * .75) * (.16 + uSun.z * .55);
    float edge = exp(-abs(d) * 190.) * facing * min(1.4, .5 + uSun.z);
    float on = smoothstep(.004, -.004, d) * uLook.w;
    c = mix(c, ground, on);
    c += (mix(uSunC, vec3(1.), .55)) * edge * uLook.w;
  }
  o = vec4(max(c, 0.), 1.);
}`;

const DUST = HEAD + `
uniform sampler2D tPA, tPB, tCA, tCB;
uniform vec4 uA[3], uB[3];
uniform vec4 uWake[6];
uniform vec3 uDustC;
uniform vec4 uLevel;    // your voice, its voice, dust alpha, how solid
uniform float uT, uP, uAspect, uPx, uSide, uScroll, uGrow;
out vec4 vC; out float vSoft;

vec3 dice(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return vec3(v) / 4294967295.; }
vec3 ry(vec3 q, float a){ float c = cos(a), s = sin(a); return vec3(c*q.x + s*q.z, q.y, c*q.z - s*q.x); }
vec3 tilt(vec3 q, float x, float z){
  float c = cos(x), s = sin(x); q = vec3(q.x, c*q.y - s*q.z, s*q.y + c*q.z);
  c = cos(z); s = sin(z); return vec3(c*q.x - s*q.y, s*q.x + c*q.y, q.z);
}
const vec3 L = vec3(-.62, .30, .72);

// xyz on the stage, w = brightness. front says which side of the headline it is on.
vec4 place(vec4 t, float phase, vec4 a, vec4 b, vec4 k, vec3 r, out float front, out float blur){
  int m = int(a.x + .5);
  front = 0.; blur = 0.;
  if (t.w < 0.) return vec4(t.xyz + b.xyz, 1.);
  if (m == 0) {
    float z = r.z * r.z * 4.6 - 2.6;
    float wide = (EYEZ - z) / EYEZ;
    float y = fract(r.y + uT * (.0035 + .006 * r.x) + uScroll * (.10 + .22 * (z + 2.6) / 4.6)) * 2.7 - 1.35;
    float x = (fract(r.x + sin(uT * .05 + r.y * 40.) * .006) * 2. - 1.) * (uAspect + .3);
    blur = smoothstep(.5, 1.9, z);
    front = step(.4, z);
    float tw = .55 + .45 * sin(uT * (.5 + r.x * 1.6) + r.y * 60.);
    return vec4(x * wide, y * wide, z, tw * (.25 + .75 * r.x * r.x));
  }
  vec3 q = t.xyz; float lum = 1.;
  if (m == 5) {
    float you = step(.5, q.z), lv = mix(uLevel.y, uLevel.x, you);
    float x = q.x, env = exp(-x*x*2.6);
    float s = q.y;
    float dir = mix(1., -1., you);
    float w = sin(x*5.2*dir - uT*1.9 + s*2.4) * .55 + sin(x*9.4*dir - uT*3.1 + s*4.6) * .3 + sin(x*17. + uT*4.3 + s*7.) * .13;
    float yy = w * env * (.05 + lv * .62) * (.45 + s*.75) + (s - .5) * .07 * (1. - env*.6);
    float zz = cos(x*3. + s*5. + uT*.8) * .35 * env;
    front = step(.12, zz);
    float glow = .22 + lv * 1.05;
    return vec4(x * uAspect * 1.12 + b.x, yy * a.y + b.y, zz, glow * (.35 + env) * a.w);
  }
  if (m == 2) {
    float rr = length(q.xz);
    if (phase < .5) q = ry(q, uT * .34 / pow(rr, 1.5));
    vec3 v = tilt(q, k.x, k.y);
    if (phase > .5) {
      lum = smoothstep(-.04, .12, v.z) * (.05 + 1.05 * max(0., dot(normalize(v), L)));
    } else {
      float along = dot(v, L);
      float off = length(v - L * along);
      lum = (along < 0. ? smoothstep(.97, 1.03, off) * .93 + .07 : 1.);
      if (v.z < 0. && length(v.xy) < .985) lum = 0.;
    }
    front = phase > .5 ? 0. : step(a.z, v.z);
    return vec4(v * a.y + b.xyz, lum * a.w);
  }
  q = ry(q, b.w);
  q = tilt(q, k.x, k.y);
  if (m == 3) {
    float rr = length(q); vec3 n = q / rr;
    bool high = rr > 1.004;
    lum = high ? ((q.z < 0. && length(q.xy) < 1.) ? 0. : 1.) : mix(.035, 1., smoothstep(-.08, .25, n.z)) * (.3 + .95 * max(0., dot(n, L)));
    if (high) front = step(a.z, q.z);
  } else {
    front = step(a.z, q.z);
    lum = .45 + .55 * smoothstep(-.9, .9, q.z);
  }
  if (phase > 0.) {
    float beat = fract(phase - uT * k.z);
    lum *= k.w + (2.6 - k.w) * pow(1. - abs(beat * 2. - 1.), 10.);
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
  float fa, fb, ba, bb;
  vec4 P = place(a, ca.a, A0, uA[1], uA[2], r, fa, ba);
  vec4 Q = place(b, cb.a, B0, uB[1], uB[2], r, fb, bb);

  float s = more.y * .42;
  float t = clamp((uP - s) / .58, 0., 1.);
  t = t*t*t*(t*(t*6.-15.)+10.);
  vec3 pos = mix(P.xyz, Q.xyz, t);
  float mid = sin(3.14159 * t);
  if (!always) {
    vec3 f = pos * 2.1 + r * .5;
    vec3 c = vec3(sin(f.y*1.7 + uT*.5) + cos(f.z*1.3), sin(f.z*1.5 + uT*.4) + cos(f.x*1.9), sin(f.x*1.6 - uT*.45) + cos(f.y*1.4));
    pos += c * mid * (.10 + .24 * r.y);
    float turn = mid * (.5 + r.x * .7);
    vec2 m = pos.xy - uB[1].xy;
    pos.xy = uB[1].xy + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * m;
  }
  float front = mix(fa, fb, step(.5, t));
  if (mid > .4 && t > 0. && t < 1.) front = step(.0, pos.z);

  float persp = EYEZ / max(EYEZ - pos.z, .4);
  vec2 scr = pos.xy * persp;
  for (int i = 0; i < 6; i++) {
    vec2 d = scr - uWake[i].xy;
    float g = exp(-dot(d, d) / .030) * uWake[i].z;
    scr += (normalize(d + 1e-4) * .055 + vec2(-d.y, d.x) * .65) * g;
  }

  bool dA = A0.x < .5 && a.w > 0., dB = B0.x < .5 && b.w > 0.;
  vec4 cA = dA ? vec4(uDustC, uLevel.z) : vec4(ca.rgb, 1.);
  vec4 cB = dB ? vec4(uDustC, uLevel.z) : vec4(cb.rgb, 1.);
  vec4 col = mix(cA, cB, t);
  float lum = mix(P.w, Q.w, t);
  float blur = mix(ba, bb, t);
  float size = uPx * uGrow * mix(abs(a.w), abs(b.w), t) * persp * (1. + mid * .25);
  float big = size * (1. + blur * 15.);
  float al = col.a * lum * mix(1., mix(.035, .0, uLevel.w), smoothstep(0., .45, blur));
  if (big < 1.4) { al *= big / 1.4; big = 1.4; }
  vSoft = blur;
  vC = vec4(col.rgb, al);
  gl_PointSize = big;
  bool hide = (front > .5) != (uSide > .5) || al < .004;
  gl_Position = hide ? vec4(9., 9., 9., 1.) : vec4(scr.x / uAspect, scr.y, 0., 1.);
}`.replaceAll("EYEZ", EYE.toFixed(1));

const DUST_F = HEAD + `
in vec4 vC; in float vSoft; out vec4 o;
uniform vec4 uLevel;
void main(){
  float r = length(gl_PointCoord * 2. - 1.);
  float a = smoothstep(1., mix(.25, .82, vSoft), r);
  if (a < .004) discard;
  a *= vC.a;
  o = vec4(vC.rgb * a, min(a, 1.) * uLevel.w);
}`;

const TITLE = HEAD + NOISE + `
in vec2 vUv; out vec4 o;
uniform sampler2D tX; uniform float uShow, uT; uniform vec3 uTop, uLow;
void main(){
  vec2 uv = vec2(vUv.x, 1. - vUv.y);
  float n = fbm(uv * vec2(26., 7.)) * .7 + noise(uv * vec2(420., 110.)) * .3;
  float gone = 1. - uShow;
  vec4 t = texture(tX, uv + vec2((n - .5) * gone * .05, -gone * n * .12));
  float keep = smoothstep(gone * 1.25 - .18, gone * 1.25, n + .02);
  if (uShow >= .999) keep = 1.;
  float letter = t.r, shade = max(t.a - t.r, 0.);
  vec3 c = mix(uLow, uTop, smoothstep(.12, .62, vUv.y));
  float a = letter * keep;
  o = vec4(c * a, a + shade * .62 * uShow * (1. - a));
}`;

const BLUR = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D tX; uniform vec2 uStep; uniform float uBare;
void main(){
  vec4 s = texture(tX, vUv) * .227;
  s += (texture(tX, vUv + uStep*1.385) + texture(tX, vUv - uStep*1.385)) * .316;
  s += (texture(tX, vUv + uStep*3.231) + texture(tX, vUv - uStep*3.231)) * .0703;
  o = vec4(s.rgb * (1. - clamp(s.a, 0., 1.) * uBare), s.a);
}`;

const FINAL = HEAD + NOISE + `
in vec2 vUv; out vec4 o;
uniform sampler2D tSky, tDust, tNear, tWide;
uniform float uGlow, uT, uNight; uniform vec2 uRes;
void main(){
  vec3 c = texture(tSky, vUv).rgb;
  vec4 d = texture(tDust, vUv);
  c = c * (1. - clamp(d.a, 0., 1.)) + d.rgb;
  c += (texture(tNear, vUv).rgb * .55 + texture(tWide, vUv).rgb * .8) * uGlow;
  vec2 q = vUv - .5;
  c *= 1. - dot(q, q) * mix(.10, .62, uNight);
  float m = max(c.r, max(c.g, c.b)), k = m < .88 ? m : .88 + .12 * (1. - exp(-(m - .88) * 3.2));
  c = mix(c * k / max(m, .001), vec3(k), smoothstep(1.05, 3.2, m) * .75);
  float g = hash(floor(vUv * uRes) + fract(uT * 7.) * 91.) + hash(floor(vUv * uRes) + fract(uT * 5.3) * 47.) - 1.;
  c += g * mix(.026, .034, uNight);
  o = vec4(c, 1.);
}`;

class Stage {
  constructor(canvas) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL 2 is not available");
    Object.assign(this, { gl, canvas, p: 1, next: null, level: 0, time: 0, frames: [], wake: [], count: COUNT });
    this.half = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    gl.getExtension("OES_texture_float_linear");
    this.sky = this.program(QUAD, SKY);
    this.dust = this.program(DUST, DUST_F);
    this.title = this.program(QUAD, TITLE);
    this.blur = this.program(QUAD, BLUR);
    this.final = this.program(QUAD, FINAL);
    gl.bindVertexArray(gl.createVertexArray());
    this.shapes = {};
    this.add("dust", { pos: new Float32Array(COUNT * 4).fill(1), col: new Uint8Array(COUNT * 4).fill(255), view: () => ({ mode: 0 }) });
    this.from = this.to = this.shapes.dust;
    this.titleTex = this.texture();
    this.fitted = false;
  }
  program(vs, fs) {
    const { gl } = this, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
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
  go(name, seconds = 2) {
    const last = this.next?.name ?? this.to.name;
    if (last === name) return;
    if (!this.settled) { this.next = { name, seconds }; return; }
    this.from = this.to; this.to = this.shapes[name]; this.p = 0; this.seconds = seconds;
  }
  // The dust takes off from `name` (words, as points) towards `to`.
  burst(name, to, seconds) {
    this.from = this.shapes[name]; this.to = this.shapes[to]; this.p = 0; this.seconds = seconds; this.next = null;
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
    const cap = [2, 1.4, 1][this.level], most = [3.4e6, 2.2e6, 1.3e6][this.level];
    this.dpr = Math.min(devicePixelRatio || 1, cap, Math.sqrt(most / (W * H)));
    this.count = [COUNT, 42000, 24000][this.level];
    if (W < 700) this.count = Math.min(this.count, 24000);
    const w = Math.max(2, Math.round(W * this.dpr)), h = Math.max(2, Math.round(H * this.dpr));
    canvas.width = w; canvas.height = h;
    this.aspect = W / H; this.W = W; this.H = H;
    for (const t of Object.values(this.targets ?? {})) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const part = (n) => [Math.max(2, Math.ceil(w / n)), Math.max(2, Math.ceil(h / n))];
    this.targets = { sky: this.target(...part(2)), dust: this.target(w, h), n1: this.target(...part(4)), n2: this.target(...part(4)), w1: this.target(...part(12)), w2: this.target(...part(12)) };
  }
  setTitle(canvas, rect) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.titleTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.titleRect = rect;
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
      else if (k === "uC") gl.uniform3fv(at, v);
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
  // Slower frames get fewer specks, never a slower page.
  pace(dt) {
    if (document.hidden || dt > 0.25) return;
    this.frames.push(dt);
    if (this.frames.length < 70) return;
    const sorted = this.frames.sort((a, b) => a - b), usual = sorted[35];
    this.frames = [];
    if (usual > 0.024 && this.level < 2) { this.level++; this.resize(); this.onlevel?.(); }
  }
  draw(dt, look, ctx) {
    const { gl } = this, T = this.targets;
    this.pace(dt);
    this.time += Math.min(dt, 0.05);
    if (this.p < 1) {
      this.p = Math.min(1, this.p + (dt / this.seconds) * (this.next ? 2.6 : 1));
      if (this.p >= 1 && this.next) { const { name, seconds } = this.next; this.next = null; this.go(name, seconds); }
    }
    this.wake.forEach((w) => { w[2] *= Math.exp(-dt * 3.4); });
    const wake = new Float32Array(24);
    this.wake.forEach((w, i) => wake.set(w, i * 4));

    gl.disable(gl.BLEND);
    this.quad(T.sky, this.sky, { uC: look.stops, uSunC: look.sunC, uSun: look.sun, uLook: look.look, uPt: ctx.pointer, uT: this.time, uAspect: this.aspect });

    const pack = (v) => [v.mode, v.scale ?? 1, v.front ?? 9, v.gain ?? 1, v.x ?? 0, v.y ?? 0, v.z ?? 0, v.yaw ?? 0, v.rx ?? 0, v.rz ?? 0, v.beat ?? 0, v.rest ?? 1];
    this.seen = this.to.view(this.time, ctx);
    const values = {
      tPA: this.from.tp, tPB: this.to.tp, tCA: this.from.tc, tCB: this.to.tc,
      uA: pack(this.from.view(this.time, ctx)), uB: pack(this.seen), uWake: wake, uDustC: look.dustC,
      uLevel: [ctx.you, ctx.it, look.dustA, look.solid], uT: this.time, uP: this.p, uAspect: this.aspect,
      uPx: 1.75 * this.dpr * Math.min(1.25, Math.max(0.8, this.H / 860)), uScroll: ctx.scroll, uGrow: this.W < 700 ? 1 : Math.min(1.5, Math.sqrt(COUNT / this.count) ** 0.8),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.dust.fb);
    gl.viewport(0, 0, T.dust.w, T.dust.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.use(this.dust, { ...values, uSide: 0 });
    gl.drawArrays(gl.POINTS, 0, this.count);
    if (this.titleRect && ctx.title > 0.001) {
      const { x, y, w, h } = this.titleRect, top = y - ctx.y;
      if (top + h > 0 && top < this.H) {
        this.quad(T.dust, this.title, { tX: this.titleTex, uShow: ctx.title, uT: this.time, uTop: look.titleTop, uLow: look.titleLow },
          [(x / this.W) * 2 - 1, 1 - ((top + h) / this.H) * 2, ((x + w) / this.W) * 2 - 1, 1 - (top / this.H) * 2]);
      }
    }
    this.use(this.dust, { ...values, uSide: 1 });
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.disable(gl.BLEND);

    const step = (t, x, y) => [x / t.w, y / t.h];
    this.quad(T.n1, this.blur, { tX: T.dust.tex, uStep: step(T.n1, 0.7, 0), uBare: 0.8 });
    this.quad(T.n2, this.blur, { tX: T.n1.tex, uStep: step(T.n1, 0, 1), uBare: 0 });
    this.quad(T.n1, this.blur, { tX: T.n2.tex, uStep: step(T.n1, 1, 0), uBare: 0 });
    this.quad(T.w1, this.blur, { tX: T.n1.tex, uStep: step(T.w1, 1, 0) });
    this.quad(T.w2, this.blur, { tX: T.w1.tex, uStep: step(T.w1, 0, 1) });
    this.quad(T.w1, this.blur, { tX: T.w2.tex, uStep: step(T.w1, 1.6, 0) });
    this.quad(T.w2, this.blur, { tX: T.w1.tex, uStep: step(T.w1, 0, 1.6) });
    this.quad(null, this.final, { tSky: T.sky.tex, tDust: T.dust.tex, tNear: T.n1.tex, tWide: T.w2.tex, uGlow: look.glow, uT: this.time, uNight: look.night, uRes: [this.canvas.width, this.canvas.height] });
  }
}
