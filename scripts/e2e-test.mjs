/**
 * TableScout end-to-end test.
 *
 * Launches a real Chromium with the unpacked extension, serves a local 3-page
 * catalog + SPA fixture, and verifies detection, pagination merging, CSV,
 * XLSX validity, and the 3-run trial lock.
 *
 * The production manifest intentionally has no localhost host permission.
 * For this test only, a temporary copy receives the fixture host grant so that
 * dynamic injection can be exercised from an extension page.
 */
import { chromium } from "playwright";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createTestSiteServer } from "./test-site.mjs";

const ROOT = path.resolve(process.cwd());
const EXT_SRC = path.join(ROOT, "extension");
const EXT_TEST = path.join(ROOT, "tests", ".tmp-extension");
const PROFILE = path.join(ROOT, "tests", ".tmp-profile");
const ARTIFACTS = path.join(ROOT, "tests", ".artifacts");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const pageErrors = [];
const consoleErrors = [];
let context = null;
let site = null;
let sidepanel = null;
let fixture = null;

function check(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!condition) throw new Error(`Assertion failed: ${name}${detail ? ` (${detail})` : ""}`);
}

async function waitForBotDone(page, previousRunId = 0, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const state = await page.evaluate(async () => {
      const result = await chrome.storage.local.get("tablescout.bot");
      return result["tablescout.bot"] || null;
    });
    last = state;
    if (
      state &&
      Number(state.runId) > Number(previousRunId) &&
      !state.active &&
      ["done", "error", "stopped"].includes(state.status)
    ) {
      return state;
    }
    await sleep(250);
  }
  throw new Error(`Bot did not finish in ${timeoutMs}ms. Last state: ${JSON.stringify(last)?.slice(0, 500)}`);
}

async function startBotAndWait(page, timeoutMs = 60000) {
  const previous = await page.evaluate(async () => {
    const result = await chrome.storage.local.get("tablescout.bot");
    return result["tablescout.bot"] || null;
  });
  await page.click("#bot-start");
  return waitForBotDone(page, previous?.runId || 0, timeoutMs);
}

function readStoreZip(buffer) {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const dataStart = offset + 30 + nameLength + extraLength;
    if (method !== 0) throw new Error(`Unexpected compression method ${method} for ${name}`);
    entries.set(name, buffer.subarray(dataStart, dataStart + compressedSize));
    offset = dataStart + compressedSize;
  }
  return entries;
}

async function prepareExtensionCopy() {
  await rm(EXT_TEST, { recursive: true, force: true });
  await cp(EXT_SRC, EXT_TEST, { recursive: true });
  const manifestPath = path.join(EXT_TEST, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = [
    ...new Set([
      ...(manifest.host_permissions || []),
      "http://127.0.0.1/*",
      "http://localhost/*"
    ])
  ];
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
}

async function launch() {
  await rm(PROFILE, { recursive: true, force: true });
  await prepareExtensionCopy();
  return chromium.launchPersistentContext(PROFILE, {
    headless: false,
    viewport: { width: 1440, height: 960 },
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
}

async function run() {
  await mkdir(ARTIFACTS, { recursive: true });
  site = await createTestSiteServer();
  console.log(`Fixture site: ${site.url}`);

  context = await launch();
  context.setDefaultTimeout(15000);

  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 20000 });
  const extensionId = new URL(worker.url()).host;
  console.log(`Extension ID: ${extensionId}`);
  check("extension service worker loaded", Boolean(extensionId));

  fixture = await context.newPage();
  fixture.on("pageerror", (error) => pageErrors.push(`fixture: ${error.message}`));
  fixture.on("console", (message) => {
    if (message.type() === "error" && !/favicon|Failed to load resource/i.test(message.text())) {
      consoleErrors.push(`fixture: ${message.text()}`);
    }
  });
  await fixture.goto(`${site.url}/page1.html`, { waitUntil: "load" });
  check("fixture page 1 loaded", (await fixture.title()).includes("Page 1"));

  sidepanel = await context.newPage();
  sidepanel.on("pageerror", (error) => pageErrors.push(`sidepanel: ${error.message}`));
  sidepanel.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(`sidepanel: ${message.text()}`);
  });
  await sidepanel.goto(`chrome-extension://${extensionId}/sidepanel.html`, { waitUntil: "load" });
  await sidepanel.evaluate(async () => {
    await chrome.storage.local.clear();
  });
  await sidepanel.reload({ waitUntil: "load" });
  await sidepanel.waitForFunction(() => {
    const node = document.querySelector("#trial-count");
    return node && /3 of 3/.test(node.textContent || "");
  });
  check("trial starts at 3 of 3", true);

  // Keep the side panel tab focused (like a real side panel); the background
  // picks the most recently accessed http(s) tab as the scan target.
  await sidepanel.click("#refresh-target");
  await sidepanel.waitForFunction(() =>
    /Northstar Supply — Page 1/.test(document.querySelector("#target-title")?.textContent || "")
  );
  check("target tab detected", true);

  await sidepanel.click("#scan-btn");
  await sidepanel.waitForSelector(".candidate-item", { timeout: 20000 });
  const candidates = await sidepanel.$$eval(".candidate-item", (nodes) =>
    nodes.map((node) => ({
      type: node.dataset.type,
      label: node.querySelector(".candidate-label")?.textContent,
      meta: node.querySelector(".candidate-meta")?.textContent
    }))
  );
  const tableCandidates = candidates.filter((candidate) => candidate.type === "table");
  const listCandidates = candidates.filter((candidate) => candidate.type === "list");
  check("table detected", tableCandidates.length >= 1, JSON.stringify(tableCandidates));
  check("repeating list detected", listCandidates.length >= 1, JSON.stringify(listCandidates));

  const tableButton = sidepanel.locator('.candidate-item[data-type="table"]').first();
  await tableButton.click();
  await sidepanel.waitForFunction(() => {
    const rows = document.querySelectorAll("#preview-table tbody tr");
    return rows.length >= 4 && !document.querySelector("#preview-card").hidden;
  });
  const preview = await sidepanel.evaluate(() => ({
    headers: Array.from(document.querySelectorAll("#preview-table thead th")).map((th) => th.textContent),
    rows: document.querySelectorAll("#preview-table tbody tr").length,
    meta: document.querySelector("#preview-meta")?.textContent
  }));
  check("preview shows 4 rows", preview.rows === 4, preview.meta);
  check(
    "link URL column extracted",
    preview.headers.some((header) => /URL/i.test(header)),
    preview.headers.join(" | ")
  );

  await sidepanel.fill("#max-pages", "3");
  let bot = await startBotAndWait(sidepanel, 60000);
  check("full-reload crawl completed", bot.status === "done", bot.message);
  check("3 pages crawled", bot.pagesVisited === 3, String(bot.pagesVisited));
  check("12 unique rows merged", bot.data.rows.length === 12, String(bot.data.rows.length));
  check("crawl reached page 3", /page3\.html/.test(bot.currentUrl || ""), bot.currentUrl);
  await sidepanel.waitForFunction(() => document.querySelectorAll("#preview-table tbody tr").length === 12);
  const trialAfterFirst = await sidepanel.textContent("#trial-count");
  check("one trial run consumed", /2 of 3/.test(trialAfterFirst), trialAfterFirst);

  const csvDownloadPromise = sidepanel.waitForEvent("download", { timeout: 20000 });
  await sidepanel.click('[data-export="csv"]');
  const csvDownload = await csvDownloadPromise;
  const csvPath = path.join(ARTIFACTS, "tablescout-crawl.csv");
  await csvDownload.saveAs(csvPath);
  const csvBuffer = await readFile(csvPath);
  check("CSV has UTF-8 BOM", csvBuffer[0] === 0xef && csvBuffer[1] === 0xbb && csvBuffer[2] === 0xbf);
  const csvText = csvBuffer.toString("utf8").replace(/^\uFEFF/, "");
  check("CSV includes page 1 and page 3 rows", csvText.includes("Aurora Desk Lamp") && csvText.includes("Harbor Notebook Set"));
  check("CSV has header + 12 data lines", csvText.trim().split(/\r?\n/).length === 13, String(csvText.split(/\r?\n/).length));
  check("CSV includes extracted link URLs", /https?:\/\/[^\"]+\/product\//.test(csvText));

  // SPA pagination
  await fixture.goto(`${site.url}/spa.html`, { waitUntil: "load" });
  await sidepanel.click("#refresh-target");
  await sidepanel.waitForFunction(() =>
    /Live inventory/.test(document.querySelector("#target-title")?.textContent || "")
  );
  await sidepanel.click("#scan-btn");
  await sidepanel.waitForSelector('.candidate-item[data-type="table"]', { timeout: 20000 });
  await sidepanel.locator('.candidate-item[data-type="table"]').first().click();
  await sidepanel.waitForFunction(() => document.querySelectorAll("#preview-table tbody tr").length === 4);
  await sidepanel.fill("#max-pages", "3");
  bot = await startBotAndWait(sidepanel, 60000);
  check("SPA crawl completed", bot.status === "done", bot.message);
  check("SPA crawl collected 3 DOM updates", bot.pagesVisited === 3, String(bot.pagesVisited));
  check("SPA merged 12 rows", bot.data.rows.length === 12, String(bot.data.rows.length));
  check("SPA stayed on one URL", /spa\.html/.test(bot.currentUrl || ""), bot.currentUrl);
  const spaPageBatch = await fixture.evaluate(() => window.__tablescoutSpaBatch?.());
  check("fixture reached SPA batch 3", spaPageBatch === 2, String(spaPageBatch));

  const trialAfterSecond = await sidepanel.textContent("#trial-count");
  check("two trial runs consumed", /1 of 3/.test(trialAfterSecond), trialAfterSecond);

  const xlsxDownloadPromise = sidepanel.waitForEvent("download", { timeout: 20000 });
  await sidepanel.click("#xlsx-btn");
  const xlsxDownload = await xlsxDownloadPromise;
  const xlsxPath = path.join(ARTIFACTS, "tablescout.xlsx");
  await xlsxDownload.saveAs(xlsxPath);
  const xlsxBuffer = await readFile(xlsxPath);
  check("XLSX starts with PK zip signature", xlsxBuffer.subarray(0, 4).toString("hex") === "504b0304");
  const entries = readStoreZip(xlsxBuffer);
  check("XLSX contains xl/worksheets/sheet1.xml", entries.has("xl/worksheets/sheet1.xml"));
  check("XLSX has content types", entries.has("[Content_Types].xml"));
  const sheetXml = entries.get("xl/worksheets/sheet1.xml").toString("utf8");
  check("XLSX sheet contains merged data", sheetXml.includes("Harbor Notebook Set") && sheetXml.includes("Aurora Desk Lamp"));
  check("XLSX sheet is well-formed XML", sheetXml.startsWith("<?xml") && sheetXml.includes("</worksheet>"));
  writeFile(path.join(ARTIFACTS, "xlsx-entries.txt"), [...entries.keys()].join("\n")).catch(() => {});

  const trialAfterXlsx = await sidepanel.textContent("#trial-count");
  check("three trial runs consumed", /Free exports still unlimited/.test(trialAfterXlsx), trialAfterXlsx);
  check("trial banner is exhausted", await sidepanel.$eval("#trial-banner", (node) => node.classList.contains("is-exhausted")));

  await sidepanel.click("#xlsx-btn");
  await sidepanel.waitForSelector("#pro-lock:not([hidden])", { timeout: 5000 });
  const lockText = await sidepanel.textContent("#pro-lock");
  check("lock screen shown after trial", /used all 3 free Pro runs/i.test(lockText), lockText.slice(0, 180));
  await sidepanel.click("#lock-dismiss");
  await sidepanel.waitForFunction(() => document.getElementById("pro-lock")?.hidden === true);

  const freeCsvPromise = sidepanel.waitForEvent("download", { timeout: 20000 });
  await sidepanel.click('[data-export="csv"]');
  const freeCsv = await freeCsvPromise;
  check("free CSV still works after lock", Boolean(await freeCsv.path()));

  const licenseUi = await sidepanel.evaluate(() => ({
    keyInput: Boolean(document.querySelector("#license-key")),
    activate: Boolean(document.querySelector("#license-activate")),
    deactivate: Boolean(document.querySelector("#license-deactivate")),
    portal: document.querySelector("#portal-link")?.textContent,
    checkout: Boolean(document.querySelector("#lock-checkout"))
  }));
  check(
    "license UI complete",
    licenseUi.keyInput && licenseUi.activate && licenseUi.deactivate && licenseUi.checkout,
    JSON.stringify(licenseUi)
  );

  await sidepanel.screenshot({ path: path.join(ARTIFACTS, "sidepanel-final.png"), fullPage: true });
  await fixture.screenshot({ path: path.join(ARTIFACTS, "fixture-final.png"), fullPage: true });

  check("no page errors", pageErrors.length === 0, pageErrors.join(" | "));
  check("no extension console errors", consoleErrors.length === 0, consoleErrors.join(" | "));
}

try {
  await run();
  console.log(`\n${results.filter((result) => result.ok).length}/${results.length} checks passed.`);
  console.log("ALL E2E TESTS PASSED");
} catch (error) {
  console.error("\nE2E FAILED:", error?.message || error);
  try {
    if (sidepanel && !sidepanel.isClosed()) {
      await sidepanel.screenshot({
        path: path.join(ARTIFACTS, "failure-sidepanel.png"),
        fullPage: true
      });
      const status = await sidepanel.evaluate(() => ({
        scan: document.querySelector("#scan-status")?.textContent,
        bot: document.querySelector("#bot-status")?.textContent,
        trial: document.querySelector("#trial-count")?.textContent,
        storage: document.querySelector("#preview-meta")?.textContent
      }));
      console.error("Side panel state:", status);
    }
    if (fixture && !fixture.isClosed()) {
      await fixture.screenshot({ path: path.join(ARTIFACTS, "failure-page.png"), fullPage: true });
    }
  } catch {
    /* best effort */
  }
  process.exitCode = 1;
} finally {
  if (context) await context.close().catch(() => {});
  if (site) await site.close().catch(() => {});
}

// Console/page error collection is attached inside run via these hooks.
// (Defined here so the checks above can reference the arrays.)
