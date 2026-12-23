"use strict";

const lerp = (a, b, t) => a + (b - a) * t;
const eased = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (a, b, dt, rate) => lerp(a, b, 1 - Math.exp(-dt * rate));
const between = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, lerp(a[k], b[k], t)]));
const flood = (x, w, h, color) => { x.fillStyle = color; x.fillRect(-w, -h, w * 3, h * 3); };
const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function drag(el, { down, move, up, over }) {
  let held = null;
  el.addEventListener("pointerdown", (e) => { if (e.target.closest("button, input, label")) return; held = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); down?.(e); });
  el.addEventListener("pointermove", (e) => { if (!held) { over?.(e); return; } move(e.clientX - held[0], e.clientY - held[1]); held = [e.clientX, e.clientY]; });
  for (const end of ["pointerup", "pointercancel"]) el.addEventListener(end, () => { if (held) up?.(); held = null; });
}

const TOWNS = { London: PLACES.London, Tokyo: PLACES.Tokyo, "São Paulo": [-46.6, -23.6], Sydney: PLACES.Sydney, Nairobi: PLACES.Nairobi, "New York": [-74, 40.7] };
function globeDemo(el, page) {
  const home = onEarth(...PLACES.Delhi), { sin, cos, PI } = Math;
  const towns = Object.entries(TOWNS).map(([name, at]) => {
    const end = onEarth(...at), mid = arc(home, end, 0.5, 0), long = Math.hypot(...mid);
    return { name, end, way: Array.from({ length: 37 }, (_, i) => arc(home, end, clamp(i / 36, 0.0001, 0.9999))), km: Math.acos(home.reduce((n, v, i) => n + v * end[i], 0)) * 6371, yaw: -Math.atan2(mid[0], mid[2]), tip: Math.asin(mid[1] / long) * 0.8 };
  });
  const spots = el.querySelector(".spots"), km = el.querySelector(".big b"), route = el.querySelector(".note");
  spots.innerHTML = `<span>Delhi</span>${towns.map((t, i) => `<button type="button" data-i="${i}">${t.name}</button>`).join("")}`;
  const tags = [...spots.children].map((node, i) => ({ node, at: i ? towns[i - 1].end : home, shown: null }));
  const now = { yaw: -1.35, tip: 0.35, turn: 0, tilt: 0, to: 0, age: 0, aim: true, touched: false, held: false, km: towns[0].km };
  let soil = null;
  landAt().then((isLand) => {
    const out = [];
    for (let lat = -56; lat < 82; lat += 1.9) for (let lon = -180; lon < 180; lon += 1.9 / cos((lat * PI) / 180)) if (isLand(lon, lat)) out.push(...onEarth(lon, lat));
    soil = new Float32Array(out);
  });
  const pick = (i) => { now.to = i; now.age = 0; now.aim = true; };
  spots.addEventListener("click", (e) => { const i = e.target.dataset.i; if (i) { now.touched = true; pick(+i); } });
  drag(el, {
    down: () => { now.held = true; now.touched = true; now.aim = false; now.turn = now.tilt = 0; },
    move: (dx, dy) => { const by = 1.15 / place(page.w, page.h, 1).R; now.yaw += dx * by; now.tip = clamp(now.tip + dy * by, -1.1, 1.1); now.turn = lerp(now.turn, dx * by * 60, 0.4); now.tilt = lerp(now.tilt, dy * by * 60, 0.4); },
    up: () => { now.held = false; },
  });
  const place = (w, h, open) => between({ R: h * 0.74, cx: w * 0.5, cy: h * 0.92 }, page.tall ? { R: Math.min(w * 0.47, h * 0.27), cx: w * 0.5, cy: h * 0.55 } : { R: Math.min(h * 0.6, w * 0.33), cx: w * 0.67, cy: h * 0.13 + Math.min(h * 0.6, w * 0.33) }, open);
  const see = ([a, b, c]) => {
    const X = cos(now.yaw) * a + sin(now.yaw) * c, Z = cos(now.yaw) * c - sin(now.yaw) * a;
    return [X, cos(now.tip) * b - sin(now.tip) * Z, sin(now.tip) * b + cos(now.tip) * Z];
  };
  return {
    tick(dt, on) {
      now.age += dt;
      if (!now.touched && now.age > 3.6) pick((now.to + 1) % towns.length);
      const { yaw, tip, km: far } = towns[now.to];
      if (now.aim) {
        const goal = yaw + Math.round((now.yaw - yaw) / (2 * PI)) * 2 * PI;
        now.turn += ((goal - now.yaw) * 22 - now.turn * 8) * dt; now.tilt += ((tip - now.tip) * 22 - now.tilt * 8) * dt;
      } else if (!now.held) { now.turn *= Math.exp(-dt * 1.8); now.tilt *= Math.exp(-dt * 3); }
      if (!now.held) { now.yaw += now.turn * dt; now.tip = clamp(now.tip + now.tilt * dt, -1.1, 1.1); }
      now.km = damp(now.km, far, dt, 5);
      if (!on) return;
      setText(km, Math.round(Math.abs(now.km - far) < 1 ? far : now.km).toLocaleString("en-US"));
      setText(route, `Delhi to ${towns[now.to].name}`);
    },
    paint(x, w, h, t, open = 0) {
      flood(x, w, h, INK.mist);
      const { R, cx, cy } = place(w, h, open), put = (p) => { const [a, b, z] = see(p); return [cx + a * R, cy - b * R, z]; };
      x.fillStyle = "rgb(13 119 115 / .3)"; x.beginPath();
      for (let r = 0; r < 4; r++) for (let k = 0; k < 96; k++) { const a = ((k + (r % 2) / 2) / 96) * 2 * PI + now.yaw * 0.25, far = R * (1.045 + r * 0.04), s = R * (0.0105 - r * 0.0024); x.moveTo(cx + cos(a) * far + s, cy + sin(a) * far); x.arc(cx + cos(a) * far, cy + sin(a) * far, s, 0, 7); }
      x.fill();
      const drawn = eased(0.25, 1.7, now.age), flown = towns[now.to];
      const thread = (pts, front) => { x.beginPath(); let pen = false; for (const [a, b, z] of pts) { if (z >= -0.02 !== front) { pen = false; continue; } if (pen) x.lineTo(a, b); else x.moveTo(a, b); pen = true; } x.stroke(); };
      const all = towns.map((town) => town.way.map(put)), one = [...flown.way.filter((_, i) => i / 36 < drawn), arc(home, flown.end, clamp(drawn, 0.002, 0.9999))].map(put);
      const routes = (front) => {
        x.lineCap = x.lineJoin = "round";
        x.strokeStyle = front ? INK.paper : INK.sea; x.lineWidth = R / 150; x.setLineDash([R / 300, R / 40]);
        for (const pts of all) thread(pts, front);
        x.setLineDash([]); x.strokeStyle = INK.sun; x.lineWidth = R / 38; thread(one, front);
      };
      routes(false);
      x.fillStyle = INK.sea; ring(x, cx, cy, R); x.fill();
      x.save(); ring(x, cx, cy, R); x.clip(); x.fillStyle = "rgb(6 40 46 / .2)"; x.beginPath(); x.rect(cx - R * 2, cy - R * 2, R * 4, R * 4); x.moveTo(cx + R * 0.89, cy - R * 0.15); x.arc(cx - R * 0.13, cy - R * 0.15, R * 1.02, 0, 7); x.fill("evenodd"); x.restore();
      if (soil) {
        const s = Math.max(2.2, R / 42), [cy1, sy1, ct, st] = [cos(now.yaw), sin(now.yaw), cos(now.tip), sin(now.tip)];
        x.fillStyle = INK.paper; x.beginPath();
        for (let i = 0; i < soil.length; i += 3) {
          const Z = cy1 * soil[i + 2] - sy1 * soil[i], z = st * soil[i + 1] + ct * Z;
          if (z < 0.03) continue;
          const r = s * (0.19 + z * 0.28), px = cx + (cy1 * soil[i] + sy1 * soil[i + 2]) * R, py = cy - (ct * soil[i + 1] - st * Z) * R;
          x.moveTo(px + r, py); x.arc(px, py, r, 0, 7);
        }
        x.fill();
      }
      routes(true);
      for (const [p, c] of [[home, INK.night], ...towns.map((v) => [v.end, v === flown ? INK.sun : INK.night])]) { const [a, b, z] = put(p); if (z > 0) { x.fillStyle = INK.paper; ring(x, a, b, R / 40); x.fill(); x.fillStyle = c; ring(x, a, b, R / 58); x.fill(); } }
      const u = clamp(drawn, 0.02, 0.98), [ax, ay, az] = put(arc(home, flown.end, u)), [bx, by] = put(arc(home, flown.end, u - 0.015));
      if ((az > 0 || Math.hypot(ax - cx, ay - cy) > R) && drawn < 0.999) {
        const s = R / 15;
        x.save(); x.translate(ax, ay); x.rotate(Math.atan2(ay - by, ax - bx)); x.fillStyle = INK.night; x.beginPath(); x.moveTo(s, 0); x.lineTo(-s * 0.75, s * 0.72); x.lineTo(-s * 0.3, 0); x.lineTo(-s * 0.75, -s * 0.72); x.closePath(); x.fill(); x.restore();
      }
    },
    place(w, h) {
      const { R, cx, cy } = place(w, h, 1);
      tags.forEach((tag, i) => {
        const [a, b, z] = see(tag.at), shown = z > 0.16;
        if (shown !== tag.shown) { tag.shown = shown; tag.node.classList.toggle("away", !shown); }
        if (shown) tag.node.style.transform = `translate(${clamp(cx + a * R, 60, w - 60).toFixed(1)}px, ${(cy - b * R).toFixed(1)}px) translate(-50%, ${i ? 16 : -46}px)`;
        if (i) tag.node.setAttribute("aria-pressed", i - 1 === now.to);
      });
    },
  };
}

// "Twinkle, twinkle, little star, how I wonder what you are": steps above middle C, beats, syllable.
const SONG = [...TUNE, [3, 1, "how"], [3, 1, "I"], [2, 1, "won-"], [2, 1, "der"], [1, 1, "what"], [1, 1, "you"], [0, 2, "are"]];
function scoreDemo(el, page) {
  const STARTS = SONG.reduce((all, [, beats]) => [...all, all.at(-1) + beats], [0]), SEMI = [0, 2, 4, 5, 7, 9], clef = new Path2D(CLEF);
  const words = el.querySelector(".words"), button = el.querySelector(".play"), slow = el.querySelector(".slow");
  words.innerHTML = SONG.map(([, , word], k) => `<button type="button" data-k="${k}">${word}</button>`).join("");
  const keys = [...words.children], plucks = [];
  let sound = null, voices = [], playing = null, beat = 0, last = -1, rate = 1.9;
  const count = () => (page.tall ? 7 : 14), long = () => STARTS[count()];
  function note(k, when, secs) {
    const out = sound.createGain(), pitch = 261.63 * 2 ** (SEMI[SONG[k][0]] / 12);
    out.connect(sound.destination);
    out.gain.setValueAtTime(0, when); out.gain.linearRampToValueAtTime(0.22, when + 0.012); out.gain.exponentialRampToValueAtTime(0.0008, when + secs * 1.5 + 0.25);
    for (const [type, times, loud] of [["triangle", 1, 1], ["sine", 2, 0.35], ["sine", 4, 0.1]]) {
      const o = sound.createOscillator(), g = sound.createGain();
      o.type = type; o.frequency.value = pitch * times; g.gain.value = loud;
      o.connect(g).connect(out); o.start(when); o.stop(when + secs * 1.5 + 0.3); voices.push(o);
    }
  }
  const ready = () => { sound ??= new AudioContext(); return sound.resume(); };
  const mark = () => { const on = !!playing; button.classList.toggle("on", on); setText(button.lastElementChild, on ? "Stop" : "Play"); };
  function stop() {
    for (const o of voices) o.stop();
    voices = []; playing = null; mark();
  }
  async function play(from = 0) {
    stop(); await ready();
    const start = sound.currentTime + 0.08 - from / rate;
    playing = { start }; last = -1;
    for (let k = 0; k < count(); k++) if (STARTS[k] >= from - 0.01) note(k, start + STARTS[k] / rate, SONG[k][1] / rate);
    mark();
  }
  button.addEventListener("click", () => { if (playing) { stop(); beat = 0; } else play(); });
  slow.addEventListener("click", () => {
    const on = slow.getAttribute("aria-pressed") !== "true", from = beat;
    slow.setAttribute("aria-pressed", on); rate = on ? 1.05 : 1.9;
    if (playing) play(from);
  });
  words.addEventListener("click", async (e) => {
    const k = e.target.dataset.k;
    if (k === undefined) return;
    if (playing) stop();
    await ready(); note(+k, sound.currentTime + 0.01, 0.6); pluck(+k); beat = STARTS[+k]; last = +k;
  });
  const pluck = (k) => { plucks.push({ k, age: 0 }); if (plucks.length > 5) plucks.shift(); };
  const place = (w, h, open) => between({ gap: h * 0.095, top: h * 0.3, first: w * 0.1, step: w * 0.133, clef: -h * 0.6 }, page.tall ? { gap: w * 0.07, top: h * 0.42, first: w * 0.115, step: w * 0.128, clef: -w * 0.4 } : { gap: h * 0.058, top: h * 0.5, first: w * 0.135, step: w * 0.0615, clef: w * 0.045 }, open);
  const bendAt = (px, L, t) => {
    let y = Math.sin(px / L.step * 0.42 + t * 0.7) * L.gap * 0.3;
    for (const { k, age } of plucks) { const far = (px - L.first - k * L.step) / L.step; y += Math.exp(-far * far * 0.5 - age * 3.4) * Math.sin(age * 34 - Math.abs(far) * 2) * L.gap * 0.3; }
    return y;
  };
  const headAt = (k, L, t) => { const px = L.first + k * L.step; return [px, L.top + L.gap * (5 - SONG[k][0] / 2) + bendAt(px, L, t)]; };
  return {
    stop: () => { if (playing) stop(); },
    tick(dt, on) {
      for (const p of plucks) p.age += dt;
      if (playing) {
        beat = Math.max(0, (sound.currentTime - playing.start) * rate);
        if (beat >= long() + 0.4) { stop(); beat = 0; }
      } else beat = (beat + dt * 1.7) % long();
      const k = STARTS.findLastIndex((b, i) => i < count() && b <= beat);
      if (k !== last) { last = k; pluck(k); }
      if (on) keys.forEach((b, i) => { const lit = i === k; if (b.lit !== lit) { b.lit = lit; b.classList.toggle("on", lit); } });
    },
    paint(x, w, h, t, open = 0) {
      flood(x, w, h, INK.sun);
      const L = place(w, h, open), { gap, top } = L, n = count(), k = Math.min(n - 1, Math.max(0, last)), into = clamp((beat - STARTS[k]) / SONG[k][1]);
      x.strokeStyle = x.fillStyle = INK.night; x.lineWidth = Math.max(1, gap / 17); x.lineCap = "round";
      const bend = []; for (let px = -w * 0.2; px <= w * 1.2; px += 12) bend.push([px, top + bendAt(px, L, t)]);
      for (let i = 0; i < 5; i++) { x.beginPath(); for (const [px, y] of bend) x.lineTo(px, y + i * gap); x.stroke(); }
      x.save(); x.translate(L.clef, top + 3 * gap + bendAt(L.clef, L, t)); x.scale(gap / 7.75, gap / 7.75); x.fill(clef); x.restore();
      for (const b of [3, 6, 10, 13]) if (b < n) { const px = L.first + (b + 0.55) * L.step, y = top + bendAt(px, L, t); x.globalAlpha = open; x.fillRect(px, y, Math.max(1.5, gap / 15), gap * 4); }
      x.globalAlpha = 1;
      const hot = (i) => i === k && into < 0.92;
      for (let i = 0; i < (open > 0 ? n : 7); i++) {
        const [px, y0] = headAt(i, L, t), [step, beats] = SONG[i], dip = i === k ? Math.exp(-into * 7) * gap * 0.3 : 0, py = y0 + dip;
        x.fillStyle = x.strokeStyle = hot(i) ? INK.paper : INK.night;
        x.save(); x.translate(px, py); x.rotate(-0.36); x.beginPath(); x.ellipse(0, 0, gap * 0.68, gap * 0.47, 0, 0, 7);
        if (beats === 2) { x.lineWidth = gap * 0.2; x.stroke(); } else x.fill();
        x.restore();
        x.fillRect(px + gap * 0.52, py - gap * 3.3, gap * 0.14, gap * 3.2);
        if (step === 0) x.fillRect(px - gap * 1.05, y0 - gap / 34, gap * 2.1, Math.max(1, gap / 17));
      }
      const [ax, ay] = headAt(k, L, t), [bx, by] = k + 1 < n ? headAt(k + 1, L, t) : [ax, ay], up = 4 * into * (1 - into), squash = 1 + 0.4 * Math.exp(-into * 16), r = gap * 0.4;
      x.fillStyle = INK.paper; x.save(); x.translate(lerp(ax, bx, into), lerp(ay, by, into) - gap * 0.9 - r - up * gap * 1.9); x.scale(squash, 1 / squash); ring(x, 0, 0, r); x.fill(); x.restore();
    },
    place(w, h) {
      const L = place(w, h, 1), y = L.top + L.gap * 6.1;
      keys.forEach((b, k) => { b.hidden = k >= count(); b.style.transform = `translate(${(L.first + k * L.step).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0)`; });
    },
  };
}

const LOAN = 5e6;
const monthly = (rate, years) => { const r = rate / 1200, k = (1 + r) ** (years * 12); return (LOAN * r * k) / (k - 1); };
function interestIn(year, rate, years) {
  const r = rate / 1200, k = (1 + r) ** (years * 12), owed = (m) => (LOAN * (k - (1 + r) ** Math.min(m, years * 12))) / (k - 1), months = Math.min(12, (years - year) * 12);
  return clamp(1 - (owed(year * 12) - owed((year + 1) * 12)) / (monthly(rate, years) * months));
}
function loanDemo(el, page) {
  const [rateIn, yearsIn] = el.querySelectorAll("input"), emi = el.querySelector(".big b"), sum = el.querySelector(".note"), tip = el.querySelector(".tip");
  const now = { rate: 8.5, years: 12, touched: false, year: -1, age: 0, emi: 0 };
  const show = (input) => {
    input.style.setProperty("--at", (input.value - input.min) / (input.max - input.min));
    setText(input.previousElementSibling, input === rateIn ? `${(+input.value).toFixed(1)}%` : `${input.value} years`);
  };
  for (const input of [rateIn, yearsIn]) { show(input); input.addEventListener("input", () => { now.touched = true; show(input); }); }
  const place = (w, h, open) => between({ l: w * 0.06, r: w * 0.94, t: h * 0.12, b: h * 0.74 }, page.tall ? { l: w * 0.047, r: w * 0.953, t: h * 0.3, b: h * 0.62 } : { l: w * 0.545, r: w - page.gut, t: h * 0.16, b: h * 0.93 }, open);
  const yearAt = (px, py) => { const { l, r, t, b } = place(page.w, page.h, 1); return px < l || px > r || py < t || py > b ? -1 : Math.floor(((px - l) / (r - l)) * Math.round(now.years)); };
  const point = (e) => { now.year = yearAt(e.clientX, e.clientY); };
  drag(el, { down: point, move: () => {}, over: point });
  el.addEventListener("pointerleave", () => { now.year = -1; });
  return {
    tick(dt, on, t) {
      now.age = on ? now.age + dt : 0;
      const wander = 17 + Math.sin(t * 0.55) * 8;
      now.years = damp(now.years, on || now.touched ? +yearsIn.value : wander, dt, 4.5); now.rate = damp(now.rate, +rateIn.value, dt, 6);
      if (Math.abs(now.years - yearsIn.value) < 0.004) now.years = +yearsIn.value;
      if (!on) return;
      const pay = monthly(+rateIn.value, +yearsIn.value), extra = pay * yearsIn.value * 12 - LOAN;
      now.emi = damp(now.emi, pay, dt, 9);
      setText(emi, rupees(Math.abs(now.emi - pay) < 1 ? pay : now.emi));
      setText(sum, `Interest: ₹${(extra / 1e5).toFixed(1)} lakh${extra > LOAN ? ", more than the loan" : ""}`);
    },
    paint(x, w, h, t, open = 0) {
      flood(x, w, h, INK.sea);
      const { l, r, t: top, b } = place(w, h, open), { years, rate } = now, each = (r - l) / years, tall = b - top, gap = Math.min(each * 0.14, 5);
      for (let j = 0; j < years; j++) {
        const part = Math.min(1, years - j), wide = Math.max(0, each * part - gap), at = l + j * each + gap / 2, cost = interestIn(j, rate, years), lift = j === now.year && open > 0.98 ? tall * 0.03 : 0, cut = top + tall * cost, sway = Math.sin(t * 1.2 - j * 0.35) * tall * 0.006;
        x.fillStyle = INK.sun; x.beginPath(); x.roundRect(at, top - lift, wide, Math.max(0, cut - top + sway - gap / 2), Math.min(5, wide / 2)); x.fill();
        x.fillStyle = INK.paper; x.beginPath(); x.roundRect(at, cut + sway + gap / 2 - lift * 0.4, wide, Math.max(0, b - cut - sway - gap / 2 + lift * 0.4), Math.min(5, wide / 2)); x.fill();
      }
    },
    place(w, h) {
      const { l, r, t: top, b } = place(w, h, 1), j = now.year, n = Math.round(now.years);
      tip.classList.toggle("away", j < 0 || j >= n);
      if (j < 0 || j >= n) return;
      setText(tip, `Year ${j + 1}: ${Math.round(interestIn(j, now.rate, now.years) * 100)}% interest`);
      tip.style.transform = `translate(${clamp(l + ((j + 0.5) / n) * (r - l), l + 90, r - 90).toFixed(1)}px, ${(top + (b - top) * interestIn(j, now.rate, now.years)).toFixed(1)}px) translate(-50%, -50%)`;
    },
  };
}

const PARTS = {
  N: ["Nitrogen", "Four of them, all part of the two rings."], O: ["Oxygen", "Two of them, both on the larger ring."],
  C: ["Carbon", "Eight of them: five in the rings, three at the ends."], H: ["Hydrogen", "Ten of them, nine at the three ends."],
};
function moleculeDemo(el, page) {
  const name = el.querySelector(".big b"), fact = el.querySelector(".note"), tag = el.querySelector(".tip"), pickers = el.querySelector(".atoms");
  const now = { yaw: 0.4, tip: -0.15, turn: 0, tilt: 0, at: 0, age: 0, touched: false, held: false, spot: null };
  const TOUR = [0, 5, 8, 3, 1, 14], lit = ATOMS.map(() => 0), kind = () => ATOMS[now.at][0];
  let seen = [];
  pickers.innerHTML = Object.entries(PARTS).map(([e, [word]]) => `<button type="button" data-e="${e}" aria-label="${word}">${e}</button>`).join("");
  pickers.addEventListener("click", (e) => { const k = e.target.dataset.e; if (k) { now.touched = true; now.at = ATOMS.findIndex(([v]) => v === k); } });
  const place = (w, h, open) => between({ s: h * 0.118, cx: w * 0.5, cy: h * 0.5 }, page.tall ? { s: Math.min(w * 0.112, h * 0.058), cx: w * 0.5, cy: h * 0.53 } : { s: Math.min(h * 0.115, w * 0.066), cx: w * 0.725, cy: h * 0.55 }, open);
  const point = (e) => {
    const hit = seen.filter((q) => Math.hypot(q.x - e.clientX, q.y - e.clientY) < q.r * 1.15).sort((a, b) => b.z - a.z)[0];
    now.spot = hit ? hit.i : null;
    if (hit) { now.touched = true; now.at = hit.i; }
  };
  drag(el, {
    down: (e) => { point(e); now.held = true; now.turn = now.tilt = 0; },
    move: (dx, dy) => { now.touched = true; now.yaw += dx * 0.008; now.tip = clamp(now.tip + dy * 0.006, -1.2, 1.2); now.turn = lerp(now.turn, dx * 0.48, 0.4); },
    up: () => { now.held = false; now.spot = null; }, over: point,
  });
  const TONES = { C: [INK.paper, "#ffffff"], N: [INK.sea, INK.mist], O: [INK.sun, INK.glow], H: [INK.glow, INK.paper] }, dark = hex(INK.night);
  const faded = Object.fromEntries(Object.entries(TONES).map(([e, two]) => [e, two.map((c) => Array.from({ length: 11 }, (_, i) => `rgb(${blend(hex(c), dark, i * 0.056).map(Math.round)})`))]));
  return {
    tick(dt, on, t) {
      now.age += dt;
      if (!now.touched && now.age > 2.6) { now.age = 0; now.at = TOUR[(TOUR.indexOf(now.at) + 1) % TOUR.length]; }
      // it is flat, so it sways about the side that shows it whole
      if (!now.held && now.spot === null) { const goal = Math.round(now.yaw / Math.PI) * Math.PI + Math.sin(t * 0.55) * 0.6; now.turn += ((goal - now.yaw) * 2.2 - now.turn * 2.4) * dt; now.yaw += now.turn * dt; now.tip = damp(now.tip, -0.15, dt, 0.8); }
      lit.forEach((v, i) => { lit[i] = damp(v, i === now.at ? 1 : 0, dt, 12); });
      if (!on) return;
      setText(name, PARTS[kind()][0]); setText(fact, PARTS[kind()][1]);
      for (const b of pickers.children) b.setAttribute("aria-pressed", b.dataset.e === kind());
    },
    paint(x, w, h, t, open = 0) {
      flood(x, w, h, INK.night);
      const { s, cx, cy } = place(w, h, open), { sin, cos } = Math, [cy1, sy1, ct, st] = [cos(now.yaw), sin(now.yaw), cos(now.tip), sin(now.tip)];
      const at = ATOMS.map(([e, a, b, c], i) => { const X = cy1 * a + sy1 * c, Z = cy1 * c - sy1 * a, y = ct * b - st * Z, z = st * b + ct * Z, p = 1 + z * 0.06; return { i, e, at: [X, y, z], x: cx + X * s * p, y: cy - y * s * p, z, r: s * CPK[e][1] * 1.28 * p * (1 + lit[i] * 0.16) }; });
      if (open > 0.98) seen = at;
      const things = [...at.map((q) => ({ z: q.z, q })), ...BONDS.map(([i, j, n]) => ({ z: (at[i - 1].z + at[j - 1].z) / 2 - 0.2, a: at[i - 1], b: at[j - 1], n }))].sort((m, n) => m.z - n.z);
      const same = kind();
      for (const { q, a, b, n } of things) {
        if (!q) {
          const long = Math.hypot(...a.at.map((v, i) => v - b.at[i])), [u, v] = [a, b].map((m) => (CPK[m.e][1] * 1.2) / long), [ax, ay, bx, by] = [lerp(a.x, b.x, u), lerp(a.y, b.y, u), lerp(b.x, a.x, v), lerp(b.y, a.y, v)];
          const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, [nx, ny] = [-(b.y - a.y) / d, (b.x - a.x) / d], off = n === 2 ? s * 0.1 : 0;
          x.strokeStyle = "#2b8f8a"; x.lineWidth = s * (n === 2 ? 0.11 : 0.15);
          for (const k of n === 2 ? [-off, off] : [0]) { x.beginPath(); x.moveTo(ax + nx * k, ay + ny * k); x.lineTo(bx + nx * k, by + ny * k); x.stroke(); }
          continue;
        }
        const dim = Math.round(10 * open * (q.e === same ? 0.25 * (1 - lit[q.i]) : 1)), tone = faded[q.e];
        x.fillStyle = tone[0][dim]; ring(x, q.x, q.y, q.r); x.fill();
        x.fillStyle = tone[1][dim]; ring(x, q.x - q.r * 0.32, q.y - q.r * 0.36, q.r * 0.3); x.fill();
        if (lit[q.i] > 0.02 && open > 0.5) {
          x.fillStyle = INK.paper; x.beginPath();
          for (let r = 0; r < 2; r++) for (let k = 0; k < 26; k++) { const v = ((k + r / 2) / 26) * 6.2832 + t * 0.35, far = q.r * (1.2 + r * 0.15) * (0.7 + 0.3 * lit[q.i]), size = q.r * (0.045 - r * 0.014) * lit[q.i]; x.moveTo(q.x + cos(v) * far + size, q.y + sin(v) * far); x.arc(q.x + cos(v) * far, q.y + sin(v) * far, size, 0, 7); }
          x.fill();
        }
      }
    },
    place() {
      const q = seen[now.at];
      if (!q) return;
      setText(tag, PARTS[q.e][0]);
      tag.style.transform = `translate(${q.x.toFixed(1)}px, ${(q.y - q.r * 1.55).toFixed(1)}px) translate(-50%, -100%)`;
    },
  };
}

const page = { w: 1, h: 1, gut: 0, tall: false }, DEMOS = {};
function makeDemos() {
  const at = (k) => document.querySelector(`.demo[data-k=${k}]`);
  Object.assign(DEMOS, { globe: globeDemo(at("globe"), page), score: scoreDemo(at("score"), page), loan: loanDemo(at("loan"), page), molecule: moleculeDemo(at("molecule"), page) });
  const all = Object.entries(DEMOS).map(([k, demo]) => ({ k, demo, el: at(k), on: false }));
  return {
    all,
    layout(size) { Object.assign(page, size); },
    tick(dt, t, on) {
      for (const d of all) {
        const now = d.k === on;
        if (now !== d.on) { d.on = now; d.el.classList.toggle("on", now); if (!now) d.demo.stop?.(); }
        d.demo.tick(Math.min(dt, 0.05), now, t);
        if (now) d.demo.place(page.w, page.h);
      }
    },
  };
}
