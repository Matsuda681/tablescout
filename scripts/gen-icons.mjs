/**
 * Generate the TableScout icon set as real PNG files.
 * Uses the locally installed Playwright Chromium; no runtime dependency is
 * shipped inside the extension.
 */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const OUT = path.join(ROOT, "extension", "icons");

function logoSvg(size, paddingRatio = 0.125) {
  const pad = size * paddingRatio;
  const inner = size - pad * 2;
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:transparent;width:${size}px;height:${size}px;overflow:hidden}
  svg{display:block;width:${size}px;height:${size}px}
</style></head><body>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#22d3ee"/>
      <stop offset="0.52" stop-color="#0ea5e9"/>
      <stop offset="1" stop-color="#7c3aed"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.3"/>
      <stop offset="0.5" stop-color="#ffffff" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="${Math.max(1, size * 0.018)}" stdDeviation="${Math.max(
        1,
        size * 0.018
      )}" flood-color="#020617" flood-opacity="0.36"/>
    </filter>
  </defs>
  <g transform="translate(${pad} ${pad}) scale(${inner / 96})" filter="url(#shadow)">
    <rect x="0" y="0" width="96" height="96" rx="22" fill="url(#tile)"/>
    <rect x="0" y="0" width="96" height="96" rx="22" fill="url(#shine)"/>
    <!-- table glyph -->
    <g fill="none" stroke="#ffffff" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="17" y="18" width="49" height="42" rx="6" stroke-opacity="0.96"/>
      <path d="M17 32.5h49M17 46h49M34 18v42" stroke-opacity="0.92"/>
    </g>
    <!-- magnifier -->
    <g filter="url(#shadow)">
      <circle cx="64" cy="64" r="18.5" fill="#0b2a4a" fill-opacity="0.24" stroke="#ffffff" stroke-width="6.4"/>
      <path d="M77 77l10 10" fill="none" stroke="#ffffff" stroke-width="8.6" stroke-linecap="round"/>
    </g>
    <circle cx="64" cy="64" r="9.5" fill="#ffffff" fill-opacity="0.16"/>
  </g>
</svg>
</body></html>`;
}

const browser = await chromium.launch({ headless: true });
try {
  await mkdir(OUT, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    const paddingRatio = size === 128 ? 16 / 128 : size === 16 ? 0.04 : 0.07;
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(logoSvg(size, paddingRatio), { waitUntil: "load" });
    const buffer = await page.screenshot({ omitBackground: true, type: "png" });
    await writeFile(path.join(OUT, `icon${size}.png`), buffer);
    await page.close();
    console.log(`icon${size}.png`);
  }
} finally {
  await browser.close();
}
