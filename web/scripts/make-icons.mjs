// Draws the Spark icon: public/icon.svg for the tab, and the PNGs a phone or computer installs.
// Run from web/: node scripts/make-icons.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const STAR = "M0,-10 C1.3,-1.3 1.3,-1.3 10,0 C1.3,1.3 1.3,1.3 0,10 C-1.3,1.3 -1.3,1.3 -10,0 C-1.3,-1.3 -1.3,-1.3 0,-10Z";
const DUST = [[22, 24], [76, 18], [64, 34], [30, 42], [86, 44], [14, 56], [40, 14], [58, 10], [80, 80], [18, 84]];

function icon({ radius = 0, scale = 1, dust = true }) {
  const t = (v) => 50 + (v - 50) * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<defs>
<radialGradient id="sky" cx="50%" cy="28%" r="80%"><stop offset="0" stop-color="#1f5563"/><stop offset=".55" stop-color="#0a2633"/><stop offset="1" stop-color="#040a10"/></radialGradient>
<linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ffb37a" stop-opacity=".2"/></linearGradient>
<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>
<rect width="100" height="100" rx="${radius}" fill="url(#sky)"/>
<circle cx="26" cy="30" r="26" fill="#2c6470" opacity=".4" filter="url(#blur)"/>
<ellipse cx="50" cy="104" rx="62" ry="24" fill="#ff8440" opacity=".75" filter="url(#blur)"/>
${dust ? DUST.map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".7" fill="#fff" opacity=".55"/>`).join("") : ""}
<rect x="${t(44)}" y="${t(44)}" width="${12 * scale}" height="${40 * scale}" rx="${6 * scale}" fill="url(#beam)"/>
<circle cx="50" cy="${t(28)}" r="${11 * scale}" fill="#ffc894" opacity=".55" filter="url(#blur)"/>
<path d="${STAR}" transform="translate(50 ${t(28)}) scale(${1.5 * scale})" fill="#fff"/>
</svg>`;
}

writeFileSync("public/icon.svg", icon({ radius: 22, dust: false }));

const browser = await chromium.launch({ channel: "chrome" });   // the computer's Chrome: no download
const page = await browser.newPage();
async function png(file, size, svg) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
}
await png("icon-180.png", 180, icon({}));
await png("icon-192.png", 192, icon({}));
await png("icon-512.png", 512, icon({}));
await png("icon-maskable.png", 512, icon({ scale: 0.78 }));   // inside the round cut Android makes
await browser.close();
