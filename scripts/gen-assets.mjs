/**
 * Generate Chrome Web Store / Edge Add-ons image assets from the real
 * extension running against the local fixture site.
 *
 * Outputs:
 *   store-assets/screenshot-1.png .. screenshot-3.png (1280x800)
 *   store-assets/promo-small.png (440x280)
 *
 * Raw captures are written to tests/.artifacts/assets-raw (gitignored).
 */
import { chromium } from "playwright";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createTestSiteServer } from "./test-site.mjs";

const ROOT = path.resolve(process.cwd());
const EXT_SRC = path.join(ROOT, "extension");
const EXT_TEST = path.join(ROOT, "tests", ".tmp-extension");
const PROFILE = path.join(ROOT, "tests", ".tmp-assets-profile");
const RAW = path.join(ROOT, "tests", ".artifacts", "assets-raw");
const OUT = path.join(ROOT, "store-assets");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function prepareExtensionCopy() {
  await rm(EXT_TEST, { recursive: true, force: true });
  await cp(EXT_SRC, EXT_TEST, { recursive: true });
  const manifestPath = path.join(EXT_TEST, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = [
    ...new Set([...(manifest.host_permissions || []), "http://127.0.0.1/*", "http://localhost/*"])
  ];
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
}

async function scrollPageTo(page, selector) {
  await page.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (node) node.scrollIntoView({ block: "center", inline: "nearest" });
  }, selector);
  await sleep(600);
}

async function scrollPanelTo(page, selector) {
  await page.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) return;
    const top = node.getBoundingClientRect().top + window.scrollY - 66;
    window.scrollTo(0, Math.max(0, top));
  }, selector);
  await sleep(450);
}

async function waitForBotDone(page, previousRunId, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await page.evaluate(async () => {
      const result = await chrome.storage.local.get("tablescout.bot");
      return result["tablescout.bot"] || null;
    });
    if (state && Number(state.runId) > Number(previousRunId) && !state.active && state.status === "done") {
      return state;
    }
    await sleep(250);
  }
  throw new Error("Crawl did not finish while generating assets.");
}

async function isolateTableHighlight(page) {
  await page.evaluate(() => {
    const table = document.querySelector("#catalog-table");
    if (!table) return;
    const target = table.getBoundingClientRect();
    const boxes = Array.from(document.querySelectorAll(".ts-candidate-box"));
    let best = null;
    let bestArea = 0;
    for (const box of boxes) {
      const rect = box.getBoundingClientRect();
      const width = Math.max(0, Math.min(target.right, rect.right) - Math.max(target.left, rect.left));
      const height = Math.max(0, Math.min(target.bottom, rect.bottom) - Math.max(target.top, rect.top));
      const area = width * height;
      if (area > bestArea) {
        bestArea = area;
        best = box;
      }
    }
    for (const box of boxes) {
      if (box === best) box.classList.add("ts-selected");
      else box.remove();
    }
  });
  await sleep(350);
}

async function directScan(page, urlPart) {
  await sleep(500);
  const result = await page.evaluate(async (part) => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find((candidate) => candidate.url && candidate.url.includes(part));
    if (!tab) return { ok: false, error: "tab not found" };
    try {
      const ensured = await chrome.runtime.sendMessage({ type: "ENSURE_CONTENT", tabId: tab.id });
      if (!ensured?.ok) return { ok: false, error: ensured?.error || "content injection failed" };
      await new Promise((resolve) => setTimeout(resolve, 200));
      const response = await chrome.tabs.sendMessage(tab.id, { type: "SCAN" });
      return { ok: Boolean(response?.ok), count: response?.count };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  }, urlPart);
  await sleep(700);
  if (!result?.ok) throw new Error(`Direct scan failed: ${result?.error || "unknown"}`);
  return result;
}

function dataUri(buffer) {
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

function marketingHtml({ kicker, headline, sub, accent, pill, pageShot, panelShot, logoUri }) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box} html,body{margin:0;width:1280px;height:800px;overflow:hidden}
  body{
    background:#050d18;color:#eaf2fc;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;
    background-image:
      radial-gradient(720px 380px at 88% 0%, ${accent}22, transparent 65%),
      radial-gradient(620px 340px at 0% 100%, rgba(124,58,237,.12), transparent 68%),
      linear-gradient(rgba(148,163,184,.035) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148,163,184,.035) 1px, transparent 1px);
    background-size:auto,auto,44px 44px,44px 44px;
  }
  .canvas{position:relative;width:1280px;height:800px;padding:0 40px}
  .top-line{position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,${accent},#8b5cf6,rgba(139,92,246,0))}
  .brandline{display:flex;align-items:center;gap:10px;height:30px;padding-top:24px}
  .brandline img{width:26px;height:26px;border-radius:7px}
  .wordmark{font-size:15px;font-weight:800;letter-spacing:-.02em}
  .slash{color:#3c5877;font-size:13px}
  .kicker{font-size:10px;font-weight:800;letter-spacing:.14em;color:${accent};text-transform:uppercase}
  h1{margin:12px 0 6px;max-width:900px;font-size:35px;line-height:1.08;letter-spacing:-.042em;font-weight:800}
  .sub{margin:0;max-width:780px;color:#9db1c9;font-size:13.5px;line-height:1.5}
  .right-pill{position:absolute;right:40px;top:52px;display:flex;align-items:center;gap:7px;padding:7px 12px;border:1px solid ${accent}44;border-radius:999px;background:${accent}12;color:${accent};font-size:9.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
  .right-pill i{width:6px;height:6px;border-radius:50%;background:${accent};box-shadow:0 0 10px ${accent}}
  .browser{position:absolute;left:40px;top:151px;width:770px;height:625px;border:1px solid #223a58;border-radius:14px;background:#fff;overflow:hidden;box-shadow:0 30px 70px rgba(0,0,0,.5)}
  .browser-bar{height:31px;display:flex;align-items:center;gap:10px;padding:0 12px;background:#0a1526;border-bottom:1px solid #1a304b}
  .dots{display:flex;gap:4px}.dots i{width:7px;height:7px;border-radius:50%;background:#36516f}
  .address{flex:1;height:17px;display:flex;align-items:center;padding:0 8px;border-radius:5px;background:#06101e;color:#6f89a6;font-size:8px;letter-spacing:.02em}
  .browser img{display:block;width:770px;height:594px;object-fit:cover;object-position:left top}
  .panel{position:absolute;left:830px;top:139px;width:410px;height:637px;border:1px solid #29435f;border-radius:16px;overflow:hidden;background:#07101e;box-shadow:0 34px 80px rgba(0,0,0,.62)}
  .panel img{display:block;width:410px;height:637px;object-fit:cover;object-position:top}
  .panel::after{content:"";position:absolute;inset:0;border-radius:16px;box-shadow:0 0 0 1px rgba(255,255,255,.04) inset;pointer-events:none}
  .panel-label{position:absolute;right:16px;bottom:-1px;padding:5px 9px;border-radius:7px 7px 0 0;background:#0f2138;color:#9fb6d1;font-size:8.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
  .footnote{position:absolute;left:40px;bottom:10px;color:#4f6684;font-size:8.5px;letter-spacing:.03em}
  .footnote b{color:#7892ae;font-weight:700}
</style></head>
<body><div class="canvas">
  <div class="top-line"></div>
  <div class="brandline"><img src="${logoUri}" alt=""><span class="wordmark">TableScout</span><span class="slash">/</span><span class="kicker">${kicker}</span></div>
  <div class="right-pill"><i></i>${pill}</div>
  <h1>${headline}</h1>
  <p class="sub">${sub}</p>
  <div class="browser">
    <div class="browser-bar"><div class="dots"><i></i><i></i><i></i></div><div class="address">northstar-supply.example / catalog</div></div>
    <img src="${dataUri(pageShot)}" alt="">
  </div>
  <div class="panel"><img src="${dataUri(panelShot)}" alt=""><span class="panel-label">Live extension UI</span></div>
  <div class="footnote"><b>TableScout 1.0</b> · Manifest V3 · local-only processing · free CSV / JSON / Markdown / TSV</div>
</div></body></html>`;
}

function promoHtml({ panelShot, logoUri }) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}html,body{margin:0;width:440px;height:280px;overflow:hidden}
  body{
    background:#050d18;color:#eaf2fc;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;
    background-image:
      radial-gradient(320px 220px at 96% 4%, rgba(45,212,191,.2), transparent 68%),
      radial-gradient(300px 200px at 10% 110%, rgba(124,58,237,.2), transparent 70%),
      linear-gradient(rgba(148,163,184,.04) 1px,transparent 1px),
      linear-gradient(90deg,rgba(148,163,184,.04) 1px,transparent 1px);
    background-size:auto,auto,28px 28px,28px 28px;
  }
  .bar{position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,#2dd4bf,#8b5cf6,rgba(139,92,246,0))}
  .logo{position:absolute;left:22px;top:20px;display:flex;align-items:center;gap:8px}
  .logo img{width:26px;height:26px;border-radius:7px}
  .logo span{font-size:13px;font-weight:800;letter-spacing:-.02em}
  h1{position:absolute;left:22px;top:60px;margin:0;width:248px;font-size:30px;line-height:1.04;letter-spacing:-.045em;font-weight:800}
  h1 em{font-style:normal;color:#2dd4bf}
  .sub{position:absolute;left:22px;top:150px;width:235px;margin:0;color:#9db1c9;font-size:10.5px;line-height:1.45}
  .chips{position:absolute;left:22px;top:204px;display:flex;gap:5px}
  .chips span{padding:4px 7px;border:1px solid #29435f;border-radius:5px;background:#0b1728;color:#9fb6d1;font-size:8px;font-weight:800;letter-spacing:.06em}
  .chips span.hot{border-color:rgba(45,212,191,.4);color:#2dd4bf;background:rgba(45,212,191,.08)}
  .free{position:absolute;left:22px;top:236px;color:#5f7897;font-size:8px;letter-spacing:.03em}
  .shot{position:absolute;right:18px;top:22px;width:154px;height:236px;border:1px solid #2a4563;border-radius:12px;overflow:hidden;background:#07101e;box-shadow:0 18px 44px rgba(0,0,0,.55)}
  .shot img{display:block;width:154px;height:236px;object-fit:cover;object-position:top}
  .shot::after{content:"";position:absolute;inset:0;border-radius:12px;box-shadow:0 0 0 1px rgba(255,255,255,.04) inset}
  .glow{position:absolute;right:32px;bottom:8px;width:160px;height:16px;border-radius:50%;background:rgba(45,212,191,.18);filter:blur(12px)}
</style></head>
<body>
  <div class="bar"></div>
  <div class="logo"><img src="${logoUri}" alt=""><span>TableScout</span></div>
  <h1>Any table.<br>Every page.<br><em>One click.</em></h1>
  <p class="sub">Turn web tables and repeating cards into clean CSV and real Excel files.</p>
  <div class="chips"><span class="hot">CSV</span><span>JSON</span><span>XLSX</span><span>MD</span></div>
  <div class="free">CHROME EXTENSION · 3 FREE PRO RUNS · NO ACCOUNT</div>
  <div class="shot"><img src="${dataUri(panelShot)}" alt=""></div>
  <div class="glow"></div>
</body></html>`;
}

function pngSize(buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

let site;
let context;
try {
  await mkdir(RAW, { recursive: true });
  await mkdir(OUT, { recursive: true });
  await prepareExtensionCopy();
  site = await createTestSiteServer();

  await rm(PROFILE, { recursive: true, force: true });
  context = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    viewport: { width: 900, height: 700 },
    acceptDownloads: true,
    args: [
      `--disable-extensions-except=${EXT_TEST}`,
      `--load-extension=${EXT_TEST}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-features=DialMediaRouteProvider",
      "--disable-background-networking"
    ]
  });
  context.setDefaultTimeout(20000);

  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 20000 });
  const extensionId = new URL(worker.url()).host;

  const fixture = await context.newPage();
  await fixture.setViewportSize({ width: 900, height: 700 });
  await fixture.goto(`${site.url}/page1.html`, { waitUntil: "load" });

  const sidepanel = await context.newPage();
  await sidepanel.setViewportSize({ width: 400, height: 760 });
  await sidepanel.goto(`chrome-extension://${extensionId}/sidepanel.html`, { waitUntil: "load" });
  await sidepanel.evaluate(async () => chrome.storage.local.clear());
  await sidepanel.reload({ waitUntil: "load" });
  await sidepanel.waitForFunction(() => /3 of 3/.test(document.querySelector("#trial-count")?.textContent || ""));

  await sidepanel.click("#refresh-target");
  await sidepanel.waitForFunction(() => /Northstar Supply — Page 1/.test(document.querySelector("#target-title")?.textContent || ""));
  await sidepanel.click("#scan-btn");
  await sidepanel.waitForSelector('.candidate-item[data-type="table"]');
  await sidepanel.locator('.candidate-item[data-type="table"]').first().click();
  await sidepanel.waitForFunction(() => document.querySelectorAll("#preview-table tbody tr").length === 4);
  await sidepanel.evaluate(() => (document.querySelector("#toast").hidden = true));

  // Hide the image/URL columns for a more readable marketing preview.
  for (const label of ["PRODUCT Image", "DETAILS URL"]) {
    const chip = sidepanel.locator(".column-chip", { hasText: label }).locator("input");
    if ((await chip.count()) > 0) await chip.first().uncheck();
  }

  // Shot 1: detection + preview
  await isolateTableHighlight(fixture);
  await scrollPageTo(fixture, "#catalog-table");
  const page1 = await fixture.screenshot({ type: "png" });
  await scrollPanelTo(sidepanel, "#preview-card");
  const panel1 = await sidepanel.screenshot({ type: "png" });
  await writeFile(path.join(RAW, "shot1-page.png"), page1);
  await writeFile(path.join(RAW, "shot1-panel.png"), panel1);

  // Shot 2: real 3-page crawl result
  const before = await sidepanel.evaluate(async () => {
    const result = await chrome.storage.local.get("tablescout.bot");
    return result["tablescout.bot"] || null;
  });
  await sidepanel.fill("#max-pages", "3");
  await sidepanel.click("#bot-start");
  await waitForBotDone(sidepanel, before?.runId || 0);

  await directScan(sidepanel, "/page3.html");
  await isolateTableHighlight(fixture);
  await scrollPageTo(fixture, "#catalog-table");
  const page2 = await fixture.screenshot({ type: "png" });
  await scrollPanelTo(sidepanel, "#bot-card");
  const panel2 = await sidepanel.screenshot({ type: "png" });
  await writeFile(path.join(RAW, "shot2-page.png"), page2);
  await writeFile(path.join(RAW, "shot2-panel.png"), panel2);

  // Shot 3: export-ready state on page 2
  await fixture.goto(`${site.url}/page2.html`, { waitUntil: "load" });
  await sleep(700);
  await directScan(sidepanel, "/page2.html");
  await isolateTableHighlight(fixture);
  await scrollPageTo(fixture, "#catalog-table");
  const page3 = await fixture.screenshot({ type: "png" });
  await sidepanel.setViewportSize({ width: 400, height: 1000 });
  await scrollPanelTo(sidepanel, "#export-card");
  await sidepanel.evaluate(() => (document.querySelector("#toast").hidden = true));
  const panel3 = await sidepanel.screenshot({ type: "png" });
  await writeFile(path.join(RAW, "shot3-page.png"), page3);
  await writeFile(path.join(RAW, "shot3-panel.png"), panel3);

  const logoUri = dataUri(await readFile(path.join(ROOT, "extension", "icons", "icon128.png")));
  const composer = await context.newPage();
  await composer.setViewportSize({ width: 1280, height: 800 });

  const shots = [
    {
      file: "screenshot-1.png",
      kicker: "Table & list scraper · Chrome extension",
      headline: "Point. Click. Extract any table.",
      sub: "TableScout highlights every table and repeating card group, then builds a clean, column-aware preview with links and image URLs intact.",
      accent: "#2dd4bf",
      pill: "3 free Pro runs",
      pageShot: page1,
      panelShot: panel1
    },
    {
      file: "screenshot-2.png",
      kicker: "Auto-pagination · full reload + SPA",
      headline: "Crawl every page. Keep every row.",
      sub: "Follows Next, Load More and in-place app updates — with human-like 1.5–2.8 s delays, duplicate removal and 12 merged rows from 3 pages.",
      accent: "#a78bfa",
      pill: "One-click crawl",
      pageShot: page2,
      panelShot: panel2
    },
    {
      file: "screenshot-3.png",
      kicker: "Clean data out · no account needed",
      headline: "From messy page to ready-to-use file.",
      sub: "Export free CSV with UTF-8 BOM, JSON, Markdown and TSV copy. Unlock genuine .xlsx workbooks and unlimited crawls with Pro.",
      accent: "#38bdf8",
      pill: "CSV · JSON · XLSX",
      pageShot: page3,
      panelShot: panel3
    }
  ];

  for (const shot of shots) {
    await composer.setContent(marketingHtml({ ...shot, logoUri }), { waitUntil: "load" });
    await sleep(250);
    const buffer = await composer.screenshot({ type: "png" });
    const size = pngSize(buffer);
    if (size.width !== 1280 || size.height !== 800) throw new Error(`Bad screenshot size ${size.width}x${size.height}`);
    await writeFile(path.join(OUT, shot.file), buffer);
    console.log(`${shot.file} ${size.width}x${size.height} ${(buffer.length / 1024).toFixed(0)} KB`);
  }

  await composer.setViewportSize({ width: 440, height: 280 });
  await composer.setContent(promoHtml({ panelShot: panel1, logoUri }), { waitUntil: "load" });
  await sleep(250);
  const promo = await composer.screenshot({ type: "png" });
  const promoSize = pngSize(promo);
  if (promoSize.width !== 440 || promoSize.height !== 280) throw new Error("Bad promo size");
  await writeFile(path.join(OUT, "promo-small.png"), promo);
  console.log(`promo-small.png ${promoSize.width}x${promoSize.height} ${(promo.length / 1024).toFixed(0)} KB`);

  console.log("STORE ASSETS GENERATED");
} finally {
  if (context) await context.close().catch(() => {});
  if (site) await site.close().catch(() => {});
}
