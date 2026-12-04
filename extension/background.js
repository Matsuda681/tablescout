/*
 * TableScout background service worker.
 *
 * Responsibilities:
 *  - Open the side panel from the toolbar action.
 *  - Inject / re-inject the content script on demand (works after full page loads).
 *  - Drive the multi-page crawl loop and persist all state in chrome.storage.local.
 *  - Bridge between the side panel and the active tab.
 *
 * No remote code, no eval, no external scripts.
 */

const BOT_KEY = "tablescout.bot";
const MAX_ROWS = 20000;
const SPA_SETTLE_MS = 4500;

let runToken = 0;
let watchdogTimer = null;
let delayTimer = null;
let processingTabId = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => Date.now();

async function getBotState() {
  const result = await chrome.storage.local.get(BOT_KEY);
  return result[BOT_KEY] || null;
}

async function saveBotState(state) {
  await chrome.storage.local.set({ [BOT_KEY]: state });
  broadcastBotState(state);
}

function broadcastBotState(state) {
  chrome.runtime.sendMessage({ type: "BOT_STATE", state }).catch(() => {
    /* No side panel listening. */
  });
}

function clearTimers() {
  if (watchdogTimer) clearTimeout(watchdogTimer);
  if (delayTimer) clearTimeout(delayTimer);
  watchdogTimer = null;
  delayTimer = null;
}

function isRestrictedUrl(url = "") {
  return /^(chrome|edge|about|devtools|chrome-extension|edge-extension|view-source):/i.test(url);
}

async function resolveTabId(tabId) {
  if (Number.isInteger(tabId)) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab && !isRestrictedUrl(tab.url)) return tab.id;
  }
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const active = tabs.find((tab) => tab.id && tab.url && /^https?:/i.test(tab.url));
  if (active) return active.id;
  const all = await chrome.tabs.query({});
  const candidates = all.filter((tab) => tab.id && tab.url && /^https?:/i.test(tab.url));
  candidates.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return candidates[0]?.id ?? null;
}

async function pingContent(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: "PING" });
    return Boolean(response && response.ok);
  } catch {
    return false;
  }
}

async function ensureContent(tabId) {
  const id = await resolveTabId(tabId);
  if (!id) throw new Error("No normal web page is available. Open an http(s) page first.");

  if (await pingContent(id)) return id;

  try {
    await chrome.scripting.insertCSS({
      target: { tabId: id },
      files: ["content.css"]
    });
    await chrome.scripting.executeScript({
      target: { tabId: id },
      files: ["content.js"]
    });
  } catch (error) {
    throw new Error(
      "TableScout cannot access this page. Click the TableScout toolbar icon on the page you want to scan, then try again. " +
        (error?.message || "")
    );
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (await pingContent(id)) return id;
    await sleep(120);
  }
  throw new Error("The page did not accept the TableScout content script. Reload the page and try again.");
}

async function sendToTab(tabId, message, timeoutMs = 15000) {
  let timer;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, message),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("The page did not respond in time.")), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function normalizeCell(value) {
  if (value === null || value === undefined) return "";
  return String(value);
}

function mergeExtract(state, extract) {
  const incomingHeaders = Array.isArray(extract?.headers)
    ? extract.headers.map((h) => String(h || "Column"))
    : [];
  const incomingRows = Array.isArray(extract?.rows) ? extract.rows : [];

  if (!state.data || typeof state.data !== "object") {
    state.data = { headers: [], rows: [] };
  }
  if (!state.data.headers.length) {
    state.data.headers = incomingHeaders.slice();
  } else if (incomingHeaders.length > state.data.headers.length) {
    for (let i = state.data.headers.length; i < incomingHeaders.length; i += 1) {
      state.data.headers.push(incomingHeaders[i] || `Column ${i + 1}`);
    }
  }

  const width = Math.max(state.data.headers.length, incomingHeaders.length, 1);
  while (state.data.headers.length < width) state.data.headers.push(`Column ${state.data.headers.length + 1}`);

  const seen = new Set(state.data.rows.map((row) => JSON.stringify(row.map(normalizeCell))));
  let added = 0;
  for (const row of incomingRows) {
    if (!Array.isArray(row)) continue;
    const padded = [];
    for (let i = 0; i < width; i += 1) padded.push(normalizeCell(row[i]));
    const key = JSON.stringify(padded);
    if (seen.has(key)) continue;
    seen.add(key);
    state.data.rows.push(padded);
    added += 1;
    if (state.data.rows.length >= MAX_ROWS) break;
  }
  return added;
}

function safeNext(next) {
  if (!next || typeof next !== "object" || !next.selector) return null;
  return {
    selector: String(next.selector),
    label: String(next.label || "Next"),
    href: String(next.href || ""),
    score: Number(next.score || 0)
  };
}

function publicState(state) {
  if (!state) return null;
  return { ...state, next: state.next || null };
}

async function finishBot(runId, status, message) {
  if (runId !== runToken) return;
  clearTimers();
  const state = await getBotState();
  if (!state) return;
  state.active = false;
  state.status = status;
  state.phase = "done";
  state.message = message;
  state.finishedAt = now();
  state.awaitingNavigation = false;
  await saveBotState(state);
  runToken += 1;
}

async function failBot(runId, error) {
  const message = typeof error === "string" ? error : error?.message || "Unknown error";
  await finishBot(runId, "error", message);
}

async function extractFromTab(tabId, selection, manualNextSelector, runId) {
  const id = await ensureContent(tabId);
  const response = await sendToTab(id, {
    type: "EXTRACT_FOR_BOT",
    selection,
    manualNextSelector: manualNextSelector || ""
  });
  if (!response || !response.ok) {
    throw new Error(response?.error || "Could not extract data from this page.");
  }
  if (runId !== runToken) return null;
  return { ...response.data, next: safeNext(response.next), url: response.url, title: response.title };
}

function scheduleWatchdog(runId, cycle) {
  if (watchdogTimer) clearTimeout(watchdogTimer);
  watchdogTimer = setTimeout(async () => {
    if (runId !== runToken || processingTabId) return;
    const state = await getBotState();
    if (!state || !state.active || !state.awaitingNavigation || state.cycle !== cycle) return;
    processingTabId = state.tabId;
    try {
      state.awaitingNavigation = false;
      state.phase = "extracting";
      await saveBotState(state);

      const extract = await extractFromTab(state.tabId, state.selection, state.nextSelector, runId);
      if (!extract || runId !== runToken) return;

      const before = state.data.rows.length;
      const added = mergeExtract(state, extract);
      state.data.rows = state.data.rows.slice(0, MAX_ROWS);

      if (!added && state.data.rows.length === before) {
        state.next = extract.next;
        await finishBot(runId, "done", "The next-page action did not reveal any new rows.");
        return;
      }

      state.pagesVisited += 1;
      state.page = state.pagesVisited;
      state.currentUrl = extract.url || state.currentUrl;
      state.next = extract.next;
      state.lastAdded = added;
      state.totalRows = state.data.rows.length;
      state.phase = "running";
      state.updatedAt = now();
      await saveBotState(state);
      await scheduleNext(state, runId);
    } catch (error) {
      await failBot(runId, error);
    } finally {
      processingTabId = null;
    }
  }, SPA_SETTLE_MS);
}

async function scheduleNext(state, runId) {
  if (runId !== runToken || !state.active) return;
  if (state.pagesVisited >= state.maxPages) {
    await finishBot(runId, "done", `Collected ${state.pagesVisited} pages · ${state.data.rows.length} rows.`);
    return;
  }
  if (!state.next || !state.next.selector) {
    await finishBot(runId, "done", `No next-page control found · ${state.pagesVisited} page${
      state.pagesVisited === 1 ? "" : "s"
    }, ${state.data.rows.length} rows.`);
    return;
  }
  if (state.data.rows.length >= MAX_ROWS) {
    await finishBot(runId, "done", "Row limit reached.");
    return;
  }

  state.phase = "delaying";
  state.updatedAt = now();
  await saveBotState(state);

  const delay = state.crawlDelayMs || 1500 + Math.round(Math.random() * 1300);
  delayTimer = setTimeout(async () => {
    if (runId !== runToken) return;
    const fresh = await getBotState();
    if (!fresh || !fresh.active) return;

    fresh.cycle = (fresh.cycle || 0) + 1;
    fresh.phase = "waiting";
    fresh.awaitingNavigation = true;
    fresh.clickedAt = now();
    await saveBotState(fresh);

    const cycle = fresh.cycle;
    try {
      const response = await sendToTab(
        fresh.tabId,
        { type: "CLICK_NEXT", selector: fresh.next?.selector || "", manualNextSelector: fresh.nextSelector || "" },
        4000
      );
      if (response && response.ok === false) {
        await finishBot(runId, "done", response.error || "Could not click the next-page control.");
        return;
      }
    } catch {
      /* Navigating away destroys the message channel. The onUpdated handler takes over. */
    }
    scheduleWatchdog(runId, cycle);
  }, delay);
}

async function processNavigation(state, runId) {
  if (processingTabId === state.tabId) return;
  processingTabId = state.tabId;
  try {
    clearTimers();
    state.awaitingNavigation = false;
    state.phase = "extracting";
    state.updatedAt = now();
    await saveBotState(state);

    await sleep(450);
    const extract = await extractFromTab(state.tabId, state.selection, state.nextSelector, runId);
    if (!extract || runId !== runToken) return;

    const before = state.data.rows.length;
    const added = mergeExtract(state, extract);
    state.data.rows = state.data.rows.slice(0, MAX_ROWS);

    if (!added && state.data.rows.length === before) {
      state.next = extract.next;
      await finishBot(runId, "done", "No new rows were found after navigating.");
      return;
    }

    state.pagesVisited += 1;
    state.page = state.pagesVisited;
    state.currentUrl = extract.url || state.currentUrl;
    state.next = extract.next;
    state.lastAdded = added;
    state.totalRows = state.data.rows.length;
    state.phase = "running";
    state.updatedAt = now();
    await saveBotState(state);
    await scheduleNext(state, runId);
  } catch (error) {
    await failBot(runId, error);
  } finally {
    processingTabId = null;
  }
}

async function startBot(message, sender) {
  const tabId = await resolveTabId(message.tabId || sender.tab?.id);
  if (!tabId) return { ok: false, error: "No normal web page is available." };
  if (!message.selection || !message.selection.selector) {
    return { ok: false, error: "Select a table or list before starting auto-pagination." };
  }

  runToken += 1;
  const runId = runToken;
  clearTimers();
  processingTabId = null;

  const maxPages = Math.max(2, Math.min(50, Number(message.maxPages) || 3));
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return { ok: false, error: "The target tab was closed." };

  const boot = {
    active: true,
    runId,
    status: "running",
    phase: "starting",
    tabId,
    tabTitle: tab.title || "",
    origin: tab.url || "",
    maxPages,
    page: 0,
    pagesVisited: 0,
    selection: message.selection,
    nextSelector: String(message.nextSelector || ""),
    next: null,
    cycle: 0,
    awaitingNavigation: false,
    clickedAt: 0,
    currentUrl: tab.url || "",
    startedAt: now(),
    updatedAt: now(),
    finishedAt: 0,
    message: "",
    lastAdded: 0,
    totalRows: 0,
    data: { headers: [], rows: [] }
  };
  await saveBotState(boot);

  try {
    const extract = await extractFromTab(tabId, boot.selection, boot.nextSelector, runId);
    if (!extract) return { ok: false, error: "Crawl was cancelled." };
    const added = mergeExtract(boot, extract);
    boot.pagesVisited = 1;
    boot.page = 1;
    boot.next = extract.next;
    boot.currentUrl = extract.url || boot.currentUrl;
    boot.lastAdded = added;
    boot.totalRows = boot.data.rows.length;
    boot.phase = "running";
    boot.updatedAt = now();
    await saveBotState(boot);

    if (!extract.next) {
      await finishBot(runId, "done", `No next-page control found · 1 page, ${boot.data.rows.length} rows.`);
    } else if (maxPages <= 1) {
      await finishBot(runId, "done", `Collected 1 page · ${boot.data.rows.length} rows.`);
    } else {
      await scheduleNext(boot, runId);
    }
    return { ok: true, state: publicState(await getBotState()) };
  } catch (error) {
    await failBot(runId, error);
    return { ok: false, error: error?.message || "Could not start auto-pagination." };
  }
}

async function stopBot() {
  runToken += 1;
  clearTimers();
  processingTabId = null;
  const state = await getBotState();
  if (state) {
    state.active = false;
    state.status = "stopped";
    state.phase = "done";
    state.awaitingNavigation = false;
    state.message = "Stopped by user.";
    state.finishedAt = now();
    await saveBotState(state);
  }
  return { ok: true, state: publicState(state) };
}

async function recoverInterruptedBot() {
  const state = await getBotState();
  if (!state || !state.active) return;
  const tab = await chrome.tabs.get(state.tabId).catch(() => null);
  if (!tab) {
    await stopBot();
    return;
  }
  if (state.awaitingNavigation) {
    state.awaitingNavigation = false;
    state.status = "paused";
    state.phase = "done";
    state.message = "Chrome restarted the extension worker. Stop and restart the crawl to continue.";
    await saveBotState(state);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  recoverInterruptedBot().catch(() => {});
});

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;
  const known = new Set([
    "ENSURE_CONTENT",
    "START_BOT",
    "STOP_BOT",
    "GET_BOT_STATE",
    "GET_TARGET_TAB"
  ]);
  if (!known.has(message.type)) return false;

  (async () => {
    switch (message.type) {
      case "ENSURE_CONTENT": {
        const tabId = await ensureContent(message.tabId);
        return { ok: true, tabId };
      }
      case "GET_TARGET_TAB": {
        const tabId = await resolveTabId(message.tabId);
        if (!tabId) return { ok: false, error: "No normal web page is available." };
        const tab = await chrome.tabs.get(tabId);
        return { ok: true, tab: { id: tab.id, url: tab.url, title: tab.title } };
      }
      case "START_BOT":
        return await startBot(message, sender);
      case "STOP_BOT":
        return await stopBot();
      case "GET_BOT_STATE":
        return { ok: true, state: publicState(await getBotState()) };
      default:
        return { ok: false, error: "Unknown message." };
    }
  })()
    .then((response) => {
      try {
        sendResponse(response);
      } catch {
        /* Channel closed. */
      }
    })
    .catch((error) => {
      try {
        sendResponse({ ok: false, error: error?.message || String(error) });
      } catch {
        /* Channel closed. */
      }
    });
  return true;
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status !== "complete") return;
  const state = await getBotState();
  if (!state || !state.active || state.tabId !== tabId) return;
  if (!state.awaitingNavigation) return;
  runToken += 1;
  const runId = runToken;
  await processNavigation(state, runId);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getBotState();
  if (state && state.active && state.tabId === tabId) {
    await stopBot();
  }
});
