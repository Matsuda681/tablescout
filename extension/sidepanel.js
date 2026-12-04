import { buildXlsxBlob } from "./lib/xlsx-writer.js";
import * as License from "./lib/license.js";

const CONFIG = globalThis.TABLESCOUT_CONFIG || {};
const $ = (id) => document.getElementById(id);

const el = {
  planTag: $("plan-tag"),
  trialBanner: $("trial-banner"),
  trialTitle: $("trial-title"),
  trialCount: $("trial-count"),
  trialNote: $("trial-note"),
  trialDots: $("trial-dots"),
  trialUpgrade: $("trial-upgrade"),
  targetTitle: $("target-title"),
  targetUrl: $("target-url"),
  refreshTarget: $("refresh-target"),
  scanBtn: $("scan-btn"),
  scanStatus: $("scan-status"),
  candidatesCard: $("candidates-card"),
  candidateCount: $("candidate-count"),
  candidateList: $("candidate-list"),
  previewCard: $("preview-card"),
  previewMeta: $("preview-meta"),
  columnToggles: $("column-toggles"),
  trimToggle: $("trim-toggle"),
  dedupeToggle: $("dedupe-toggle"),
  previewTable: $("preview-table"),
  previewFooter: $("preview-footer"),
  maxPages: $("max-pages"),
  nextSelector: $("next-selector"),
  botStart: $("bot-start"),
  botStop: $("bot-stop"),
  botProgressWrap: $("bot-progress-wrap"),
  botProgressBar: $("bot-progress-bar"),
  botStatus: $("bot-status"),
  exportMeta: $("export-meta"),
  xlsxBtn: $("xlsx-btn"),
  licenseBadge: $("license-badge"),
  licenseStatus: $("license-status"),
  licenseSub: $("license-sub"),
  licenseKey: $("license-key"),
  licenseActivate: $("license-activate"),
  licenseMessage: $("license-message"),
  licenseDeactivate: $("license-deactivate"),
  portalLink: $("portal-link"),
  privacyLink: $("privacy-link"),
  supportLink: $("support-link"),
  toast: $("toast"),
  proLock: $("pro-lock"),
  lockCopy: $("lock-copy"),
  lockCheckout: $("lock-checkout"),
  lockClose: $("lock-close"),
  lockDismiss: $("lock-dismiss"),
  lockLicense: $("lock-license")
};

const state = {
  target: null,
  candidates: [],
  selection: null,
  hiddenColumns: new Set(),
  trim: true,
  dedupe: true,
  trial: { limit: License.TRIAL_LIMIT, remaining: License.TRIAL_LIMIT, used: 0 },
  license: null,
  licensed: false,
  bot: null,
  scanBusy: false,
  botBusy: false,
  xlsxBusy: false,
  licenseBusy: false,
  lastBotSync: "",
  toastTimer: 0,
  targetTimer: 0
};

/* ------------------------------- utilities ------------------------------ */

function isPlaceholder(value) {
  return !value || /^YOUR_/i.test(String(value).trim()) || /example\.com/i.test(String(value));
}

function toast(message, timeout = 2600) {
  if (!el.toast) return;
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, timeout);
}

function setStatus(node, message, kind = "") {
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-error", kind === "error");
  node.classList.toggle("is-success", kind === "success");
}

async function sendBackground(message) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    if (!response) return { ok: false, error: "The extension background worker did not respond." };
    return response;
  } catch (error) {
    return { ok: false, error: error?.message || "Extension communication failed." };
  }
}

function makeUniqueHeaders(headers) {
  const counts = new Map();
  return headers.map((header, index) => {
    const base = String(header == null ? "" : header).trim() || `Column ${index + 1}`;
    const count = counts.get(base) || 0;
    counts.set(base, count + 1);
    return count ? `${base} ${count + 1}` : base;
  });
}

function normalizeCell(value, trim) {
  const text = value == null ? "" : String(value);
  if (!trim) return text;
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function todayStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(
    now.getMinutes()
  )}`;
}

function safeHost(url) {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${parsed.hostname}${path}`.slice(0, 90);
  } catch {
    return String(url || "").slice(0, 90);
  }
}

function setLink(node, url, unavailableMessage) {
  if (!node) return;
  const valid = typeof url === "string" && /^https?:\/\//i.test(url) && !isPlaceholder(url);
  node.href = valid ? url : "#";
  node.classList.toggle("is-disabled", !valid);
  node.addEventListener("click", (event) => {
    if (!valid) {
      event.preventDefault();
      toast(unavailableMessage || "This link will be available after release setup.");
    }
  });
}

/* ------------------------------- rendering ------------------------------ */

function renderTarget() {
  if (state.target) {
    el.targetTitle.textContent = state.target.title || "Untitled page";
    el.targetUrl.textContent = safeHost(state.target.url);
    el.targetTitle.title = state.target.title || "";
    el.targetUrl.title = state.target.url || "";
  } else {
    el.targetTitle.textContent = "No page available";
    el.targetUrl.textContent = "Open a website, then click the TableScout toolbar icon.";
  }
  updateControls();
}

function renderTrial() {
  const licensed = state.licensed;
  const remaining = state.trial?.remaining ?? 0;
  const limit = state.trial?.limit ?? License.TRIAL_LIMIT;

  el.trialBanner.classList.toggle("is-licensed", licensed);
  el.trialBanner.classList.toggle("is-exhausted", !licensed && remaining <= 0);

  if (licensed) {
    el.trialTitle.textContent = "Pro license active";
    el.trialCount.textContent = "Unlimited Pro runs";
    el.trialNote.textContent = "Lifetime license on this device";
  } else if (remaining > 0) {
    el.trialTitle.textContent = "Free Pro trial";
    el.trialCount.textContent = `${remaining} of ${limit} runs left`;
    el.trialNote.textContent = "Auto-pagination & Excel runs";
  } else {
    el.trialTitle.textContent = "Pro trial complete";
    el.trialCount.textContent = "Free exports still unlimited";
    el.trialNote.textContent = "CSV · JSON · Markdown · TSV";
  }

  el.trialDots.replaceChildren();
  for (let i = 0; i < limit; i += 1) {
    const dot = document.createElement("span");
    if (!licensed && i >= remaining) dot.classList.add("is-used");
    el.trialDots.appendChild(dot);
  }
  el.trialUpgrade.textContent = licensed ? "License" : remaining > 0 ? "Upgrade" : "See Pro";
  el.trialUpgrade.hidden = false;
}

function renderLicense() {
  const active = state.licensed;
  el.planTag.textContent = active ? "PRO" : "FREE";
  el.planTag.className = `tag ${active ? "tag-pro" : "tag-free"}`;
  el.licenseBadge.textContent = active ? "PRO" : "FREE";
  el.licenseBadge.className = `tag ${active ? "tag-pro" : "tag-free"}`;
  el.licenseDeactivate.disabled = !state.license?.key || state.licenseBusy;
  el.licenseActivate.disabled = state.licenseBusy;

  if (active) {
    const offline = state.license.status === "offline";
    const days = License.licenseDaysLeft(state.license);
    el.licenseStatus.textContent = offline
      ? `Pro active · offline grace (${days} day${days === 1 ? "" : "s"} left)`
      : "Pro license active";
    const key = License.maskLicenseKey(state.license.key);
    const email = state.license.customerEmail ? ` · ${state.license.customerEmail}` : "";
    el.licenseSub.textContent = `Key ${key}${email}`;
  } else if (state.license?.key) {
    el.licenseStatus.textContent = "License inactive";
    el.licenseSub.textContent = state.license.lastError || "Validate the key again or contact support.";
  } else {
    el.licenseStatus.textContent = "Free plan";
    el.licenseSub.textContent = "3 free Pro runs included. Free exports stay unlimited.";
  }

  renderTrial();
}

function renderCandidates() {
  el.candidateList.replaceChildren();
  el.candidateCount.textContent = String(state.candidates.length);
  el.candidatesCard.hidden = state.candidates.length === 0;

  for (const candidate of state.candidates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "candidate-item";
    button.dataset.selector = candidate.selector;
    button.dataset.type = candidate.type;
    button.dataset.id = candidate.id;
    button.setAttribute("role", "listitem");
    if (state.selection?.selector === candidate.selector) button.classList.add("is-selected");

    const type = document.createElement("span");
    type.className = "candidate-type";
    type.textContent = candidate.type === "table" ? "TABLE" : "LIST";

    const main = document.createElement("span");
    main.className = "candidate-main";
    const label = document.createElement("strong");
    label.className = "candidate-label";
    label.textContent = candidate.label;
    const meta = document.createElement("span");
    meta.className = "candidate-meta";
    const headerPreview = candidate.headers.slice(0, 4).join(" · ");
    meta.textContent = `${candidate.rowCount} rows · ${candidate.colCount} cols${
      headerPreview ? ` · ${headerPreview}` : ""
    }`;
    meta.title = candidate.headers.join(" | ");
    main.appendChild(label);
    main.appendChild(meta);

    const chevron = document.createElement("span");
    chevron.className = "candidate-chevron";
    chevron.textContent = "›";

    button.append(type, main, chevron);
    button.addEventListener("click", () => selectCandidate(candidate));
    el.candidateList.appendChild(button);
  }
}

function markCandidateSelected(selector) {
  for (const button of el.candidateList.querySelectorAll(".candidate-item")) {
    button.classList.toggle("is-selected", button.dataset.selector === selector);
  }
}

function renderColumnChips() {
  el.columnToggles.replaceChildren();
  if (!state.selection) return;
  const displayHeaders = makeUniqueHeaders(state.selection.headers);
  displayHeaders.forEach((header, index) => {
    const label = document.createElement("label");
    label.className = "column-chip";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = !state.hiddenColumns.has(index);
    input.addEventListener("change", () => {
      if (input.checked) state.hiddenColumns.delete(index);
      else state.hiddenColumns.add(index);
      renderPreviewTable();
    });
    const span = document.createElement("span");
    span.textContent = header;
    span.title = header;
    label.append(input, span);
    el.columnToggles.appendChild(label);
  });
}

function getExportData() {
  if (!state.selection) return { headers: [], rows: [] };
  const { headers, rows } = state.selection;
  const indices = [];
  headers.forEach((_, index) => {
    if (!state.hiddenColumns.has(index)) indices.push(index);
  });

  const displayHeaders = makeUniqueHeaders(indices.map((index) => headers[index]));
  let outputRows = rows.map((row) => indices.map((index) => normalizeCell(row[index], state.trim)));

  if (state.trim) {
    outputRows = outputRows.filter((row) => row.some((cell) => cell !== ""));
  }
  if (state.dedupe) {
    const seen = new Set();
    outputRows = outputRows.filter((row) => {
      const key = JSON.stringify(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return { headers: displayHeaders, rows: outputRows };
}

function renderPreviewTable() {
  if (!state.selection) return;
  const { headers, rows } = getExportData();
  const rawRows = state.selection.rows.length;
  const pages = state.selection.pages || 1;

  el.previewMeta.textContent = `${rows.length} row${rows.length === 1 ? "" : "s"} · ${headers.length} col${
    headers.length === 1 ? "" : "s"
  }`;

  const thead = el.previewTable.tHead || el.previewTable.createTHead();
  const tbody = el.previewTable.tBodies[0] || el.previewTable.createTBody();
  thead.replaceChildren();
  tbody.replaceChildren();

  const headRow = document.createElement("tr");
  if (!headers.length) {
    const th = document.createElement("th");
    th.textContent = "No columns selected";
    headRow.appendChild(th);
  } else {
    for (const header of headers) {
      const th = document.createElement("th");
      th.textContent = header;
      th.title = header;
      headRow.appendChild(th);
    }
  }
  thead.appendChild(headRow);

  const visibleRows = rows.slice(0, 100);
  if (!visibleRows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = Math.max(1, headers.length);
    td.textContent = rawRows ? "No rows remain after filtering." : "No data rows were detected.";
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    for (const row of visibleRows) {
      const tr = document.createElement("tr");
      for (const value of row) {
        const td = document.createElement("td");
        td.textContent = value;
        td.title = value;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
  }

  const footerParts = [];
  if (rows.length > visibleRows.length) footerParts.push(`Showing first ${visibleRows.length} of ${rows.length} rows`);
  else footerParts.push(`${rows.length} rows ready`);
  if (pages > 1) footerParts.push(`merged from ${pages} pages`);
  if (state.trim || state.dedupe) footerParts.push("cleaned view");
  el.previewFooter.textContent = footerParts.join(" · ");

  el.exportMeta.textContent = rows.length ? `${rows.length} rows ready` : "No data";
  for (const button of document.querySelectorAll("[data-export]")) {
    button.disabled = !rows.length;
  }
  updateControls();
}

function renderPreview() {
  if (!state.selection) {
    el.previewCard.hidden = true;
    el.exportMeta.textContent = "No data";
    for (const button of document.querySelectorAll("[data-export]")) button.disabled = true;
    updateControls();
    return;
  }
  el.previewCard.hidden = false;
  renderColumnChips();
  renderPreviewTable();
}

function updateControls() {
  const botActive = Boolean(state.bot?.active);
  el.scanBtn.disabled = state.scanBusy || botActive || !state.target;
  el.refreshTarget.disabled = state.scanBusy;
  el.botStart.disabled = state.botBusy || botActive || !state.selection || !state.target;
  el.botStop.disabled = !botActive;
  el.licenseActivate.disabled = state.licenseBusy;
  el.xlsxBtn.disabled = state.xlsxBusy || !state.selection;

  if (!state.selection) {
    el.botStatus.textContent = "Select a table or list first.";
    el.botProgressWrap.setAttribute("aria-hidden", "true");
    el.botProgressBar.style.width = "0%";
  }
}

function botStatusText(bot) {
  if (!bot) return "Select a table or list first.";
  if (bot.status === "done") return bot.message || `Crawl complete · ${bot.data?.rows?.length || 0} rows`;
  if (bot.status === "error") return bot.message || "The crawl failed.";
  if (bot.status === "stopped") return bot.message || "Crawl stopped.";
  if (bot.status === "paused") return bot.message || "Crawl paused.";
  const page = Math.max(1, bot.pagesVisited || 0);
  if (bot.phase === "starting") return "Reading the first page…";
  if (bot.phase === "extracting") return `Extracting page ${page + 1}…`;
  if (bot.phase === "delaying") return `Page ${page} collected · waiting before next click…`;
  if (bot.phase === "waiting") return `Page ${page} collected · waiting for the next page…`;
  return `Collecting page ${page} of ${bot.maxPages || "?"}…`;
}

function renderBot() {
  const bot = state.bot;
  const active = Boolean(bot?.active);
  el.botStop.disabled = !active;
  el.botStart.disabled = state.botBusy || active || !state.selection || !state.target;

  if (bot) {
    const maxPages = Math.max(2, Number(bot.maxPages) || 3);
    const pages = Number(bot.pagesVisited) || 0;
    const percent = active
      ? Math.max(4, Math.min(96, (pages / maxPages) * 100))
      : bot.status === "done"
        ? 100
        : Math.min(100, (pages / maxPages) * 100);
    el.botProgressBar.style.width = `${percent}%`;
    el.botProgressWrap.setAttribute("aria-hidden", "false");
    setStatus(
      el.botStatus,
      botStatusText(bot),
      bot.status === "error" ? "error" : bot.status === "done" ? "success" : ""
    );
  } else {
    el.botProgressBar.style.width = "0%";
  }
  updateControls();
}

function clearSelection() {
  state.selection = null;
  state.hiddenColumns.clear();
  state.lastBotSync = "";
  renderPreview();
}

function adoptSelection(data) {
  if (!data) return;
  const sameTable = state.selection?.selector === data.selector;
  if (!sameTable) state.hiddenColumns.clear();
  state.selection = {
    id: data.id || "selection",
    type: data.type || "table",
    label: data.label || "Selected data",
    selector: data.selector || "",
    headers: Array.isArray(data.headers) ? data.headers : [],
    rows: Array.isArray(data.rows) ? data.rows : [],
    pages: data.pages || 1
  };
  markCandidateSelected(state.selection.selector);
  renderPreview();
  el.previewCard.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function syncBotData(bot) {
  if (!bot || !bot.data || !Array.isArray(bot.data.rows) || !bot.data.rows.length) return;
  const signature = `${bot.runId || 0}:${bot.pagesVisited || 0}:${bot.status}:${bot.data.rows.length}`;
  if (signature === state.lastBotSync) return;
  state.lastBotSync = signature;
  const wasBot = state.selection?.type === "bot";
  const preserve = wasBot ? new Set(state.hiddenColumns) : new Set();
  state.selection = {
    id: "bot-result",
    type: "bot",
    label: `Auto-paginated data · ${bot.pagesVisited || 1} pages`,
    selector: bot.selection?.selector || state.selection?.selector || "",
    headers: bot.data.headers || [],
    rows: bot.data.rows || [],
    pages: bot.pagesVisited || 1
  };
  state.hiddenColumns = preserve;
  renderPreview();
  el.previewCard.hidden = false;
}

function adoptBotState(bot) {
  if (!bot) return;
  const current = state.bot;
  if (
    current &&
    Number(bot.runId) < Number(current.runId) &&
    bot.status !== "done" &&
    bot.status !== "error" &&
    bot.status !== "stopped"
  ) {
    return;
  }
  state.bot = bot;
  if (bot.data?.rows?.length) syncBotData(bot);
  renderBot();
  if (bot.status === "done" && bot.message) toast(bot.message);
  if (bot.status === "error" && bot.message) toast(bot.message, 3600);
}

/* -------------------------------- target -------------------------------- */

async function refreshTarget(showErrors = false) {
  const response = await sendBackground({ type: "GET_TARGET_TAB" });
  if (response?.ok && response.tab) {
    const changed = !state.target || state.target.id !== response.tab.id || state.target.url !== response.tab.url;
    state.target = response.tab;
    renderTarget();
    if (changed && state.bot?.active && state.bot.tabId !== response.tab.id) {
      setStatus(el.botStatus, "The crawl is running on another tab.", "");
    }
  } else {
    state.target = null;
    renderTarget();
    if (showErrors) setStatus(el.scanStatus, response?.error || "No normal web page is available.", "error");
  }
  return state.target;
}

function scheduleTargetRefresh() {
  clearTimeout(state.targetTimer);
  state.targetTimer = setTimeout(() => {
    refreshTarget().catch(() => {});
  }, 280);
}

/* -------------------------------- scanning ------------------------------- */

async function selectCandidate(candidate, suppliedData = null) {
  if (!candidate?.selector) return;
  if (state.bot?.active) {
    toast("Stop the active crawl before changing the selection.");
    return;
  }
  try {
    let data = suppliedData;
    if (!data) {
      const target = state.target || (await refreshTarget(true));
      if (!target) throw new Error("Open a normal web page first.");
      await sendBackground({ type: "ENSURE_CONTENT", tabId: target.id });
      const response = await chrome.tabs.sendMessage(target.id, {
        type: "SELECT_CANDIDATE",
        selector: candidate.selector,
        manualNextSelector: el.nextSelector.value.trim()
      });
      if (!response?.ok) throw new Error(response?.error || "Could not read this data block.");
      data = response.data;
      data.id = candidate.id;
    }
    markCandidateSelected(candidate.selector);
    adoptSelection({
      ...data,
      id: candidate.id,
      label: candidate.label || data.label,
      pages: 1
    });
    setStatus(el.scanStatus, `Selected ${candidate.type === "table" ? "table" : "list"} · ${data.rowCount ?? data.rows.length} rows.`, "success");
    renderBot();
  } catch (error) {
    setStatus(el.scanStatus, error?.message || "Could not select this data block.", "error");
    toast(error?.message || "Selection failed.");
  }
}

async function scanPage() {
  if (state.scanBusy || state.bot?.active) return;
  state.scanBusy = true;
  updateControls();
  setStatus(el.scanStatus, "Scanning page for tables and repeated lists…", "");
  try {
    const target = await refreshTarget(true);
    if (!target) throw new Error("Open a normal web page first, then click the TableScout toolbar icon.");
    const ensured = await sendBackground({ type: "ENSURE_CONTENT", tabId: target.id });
    if (!ensured?.ok) throw new Error(ensured?.error || "TableScout cannot access this page.");
    const response = await chrome.tabs.sendMessage(target.id, { type: "SCAN" });
    if (!response?.ok) throw new Error(response?.error || "The page did not respond to the scan.");

    state.candidates = response.candidates || [];
    clearSelection();
    renderCandidates();
    if (!state.candidates.length) {
      setStatus(
        el.scanStatus,
        "No tables or repeating lists found. Try scrolling the page to load more content, then scan again.",
        "error"
      );
      toast("No data blocks detected.");
    } else {
      const tables = state.candidates.filter((candidate) => candidate.type === "table").length;
      const lists = state.candidates.length - tables;
      setStatus(
        el.scanStatus,
        `Found ${state.candidates.length} data block${state.candidates.length === 1 ? "" : "s"} (${tables} table${
          tables === 1 ? "" : "s"
        }, ${lists} list${lists === 1 ? "" : "s"}). Choose one to preview.`,
        "success"
      );
    }
    renderBot();
  } catch (error) {
    setStatus(el.scanStatus, error?.message || "The scan failed.", "error");
    toast(error?.message || "Scan failed.", 3600);
  } finally {
    state.scanBusy = false;
    updateControls();
  }
}

/* ---------------------------------- bot --------------------------------- */

async function startBot() {
  if (!state.selection || state.botBusy || state.bot?.active) {
    if (!state.selection) toast("Scan and select a table or list first.");
    return;
  }
  const target = await refreshTarget(true);
  if (!target) {
    toast("No target page is available.");
    return;
  }

  const action = await License.consumeProTrial(state.license);
  state.trial = action.trial;
  renderTrial();
  if (!action.ok) {
    showLock("You’ve used all 3 free Pro runs. Free CSV, JSON, Markdown and TSV exports are still unlimited.");
    return;
  }

  state.botBusy = true;
  updateControls();
  setStatus(el.botStatus, "Starting the crawl…", "");

  const maxPages = Math.max(2, Math.min(50, Number(el.maxPages.value) || 3));
  el.maxPages.value = String(maxPages);
  const response = await sendBackground({
    type: "START_BOT",
    tabId: target.id,
    maxPages,
    selection: {
      selector: state.selection.selector,
      type: state.selection.type,
      headers: state.selection.headers
    },
    nextSelector: el.nextSelector.value.trim()
  });

  state.botBusy = false;
  if (!response?.ok) {
    await License.refundProTrial(action);
    state.trial = await License.getTrialState();
    renderTrial();
    setStatus(el.botStatus, response?.error || "Could not start the crawl.", "error");
    toast(response?.error || "Could not start the crawl.", 3600);
    updateControls();
    return;
  }
  if (response.state) adoptBotState(response.state);
  updateControls();
}

async function stopBot() {
  const response = await sendBackground({ type: "STOP_BOT" });
  if (response?.state) adoptBotState(response.state);
  toast("Crawl stopped.");
  updateControls();
}

/* -------------------------------- exports -------------------------------- */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function markdownCell(value) {
  return String(value == null ? "" : value)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, "<br>");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

async function exportFree(kind) {
  const { headers, rows } = getExportData();
  if (!rows.length) {
    toast("There is no data to export yet.");
    return;
  }
  const stamp = todayStamp();

  if (kind === "csv") {
    const lines = [headers.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
    downloadBlob(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `tablescout-${stamp}.csv`);
    toast(`CSV exported · ${rows.length} rows with UTF-8 BOM.`);
    return;
  }

  if (kind === "json") {
    const objects = rows.map((row) => {
      const object = {};
      headers.forEach((header, index) => {
        object[header] = row[index] ?? "";
      });
      return object;
    });
    downloadBlob(
      new Blob([JSON.stringify(objects, null, 2)], { type: "application/json;charset=utf-8" }),
      `tablescout-${stamp}.json`
    );
    toast(`JSON exported · ${rows.length} rows.`);
    return;
  }

  if (kind === "md") {
    const lines = [
      `| ${headers.map(markdownCell).join(" | ")} |`,
      `| ${headers.map(() => "---").join(" | ")} |`,
      ...rows.map((row) => `| ${row.map(markdownCell).join(" | ")} |`)
    ];
    downloadBlob(
      new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }),
      `tablescout-${stamp}.md`
    );
    toast(`Markdown exported · ${rows.length} rows.`);
    return;
  }

  if (kind === "tsv") {
    const text = [headers, ...rows]
      .map((row) => row.map((cell) => String(cell ?? "").replace(/\t/g, " ").replace(/\r?\n/g, " ")).join("\t"))
      .join("\r\n");
    const copied = await copyText(text);
    if (copied) toast(`TSV copied · ${rows.length} rows.`);
    else toast("Clipboard access was blocked. Use CSV instead.", 3200);
  }
}

async function exportXlsx() {
  if (state.xlsxBusy) return;
  const { headers, rows } = getExportData();
  if (!rows.length) {
    toast("There is no data to export yet.");
    return;
  }

  const action = await License.consumeProTrial(state.license);
  state.trial = action.trial;
  renderTrial();
  if (!action.ok) {
    showLock("You’ve used all 3 free Pro runs. Free CSV, JSON, Markdown and TSV exports are still unlimited.");
    return;
  }

  state.xlsxBusy = true;
  updateControls();
  try {
    const blob = buildXlsxBlob({
      sheetName: "TableScout",
      headers,
      rows
    });
    downloadBlob(blob, `tablescout-${todayStamp()}.xlsx`);
    toast(`Excel workbook exported · ${rows.length} rows.`);
  } catch (error) {
    await License.refundProTrial(action);
    state.trial = await License.getTrialState();
    renderTrial();
    setStatus(el.scanStatus, error?.message || "Could not build the workbook.", "error");
    toast("Excel export failed. The trial run was refunded.", 3600);
  } finally {
    state.xlsxBusy = false;
    updateControls();
  }
}

/* -------------------------------- license -------------------------------- */

async function activateLicense() {
  if (state.licenseBusy) return;
  const key = el.licenseKey.value.trim();
  if (!key) {
    setStatus(el.licenseMessage, "Enter your license key first.", "error");
    el.licenseKey.focus();
    return;
  }
  if (!License.isBillingConfigured(CONFIG)) {
    setStatus(el.licenseMessage, "Licensing is not configured in this build yet.", "error");
    return;
  }

  state.licenseBusy = true;
  renderLicense();
  setStatus(el.licenseMessage, "Checking your key with Polar…", "");
  try {
    const result = await License.activateLicenseWithPolar(key, { config: CONFIG });
    if (!result.ok) {
      setStatus(el.licenseMessage, result.error || "The license key could not be activated.", "error");
      return;
    }
    state.license = result.state;
    state.licensed = License.isLicenseActive(result.state);
    el.licenseKey.value = "";
    setStatus(el.licenseMessage, "License activated. Pro features are unlocked.", "success");
    renderLicense();
    renderBot();
    updateControls();
    closeLock();
    toast("TableScout Pro activated.");
  } catch (error) {
    setStatus(el.licenseMessage, error?.message || "Activation failed. Check your connection.", "error");
  } finally {
    state.licenseBusy = false;
    renderLicense();
  }
}

async function deactivateLicense() {
  if (state.licenseBusy) return;
  const label = state.license?.activationId ? "Deactivate this device" : "Remove this license from this device";
  if (!confirm(`${label}? You can reactivate later from the Customer Portal.`)) return;
  state.licenseBusy = true;
  renderLicense();
  setStatus(el.licenseMessage, "Releasing the activation…", "");
  try {
    const result = await License.deactivateLicenseWithPolar({ config: CONFIG });
    if (!result.ok) {
      setStatus(el.licenseMessage, result.error || "Deactivation failed.", "error");
      return;
    }
    state.license = null;
    state.licensed = false;
    setStatus(el.licenseMessage, "This device has been released.", "success");
    renderLicense();
    renderBot();
    updateControls();
  } catch (error) {
    setStatus(el.licenseMessage, error?.message || "Deactivation failed.", "error");
  } finally {
    state.licenseBusy = false;
    renderLicense();
  }
}

async function silentValidation() {
  if (!state.license?.key || !License.isBillingConfigured(CONFIG)) return;
  try {
    const result = await License.maybeRevalidate({ config: CONFIG });
    if (result?.state) {
      state.license = result.state;
      state.licensed = License.isLicenseActive(result.state);
      renderLicense();
      if (result.offline) {
        setStatus(el.licenseMessage, "Offline — Pro stays unlocked during the 7-day grace period.", "");
      } else if (result.invalid) {
        setStatus(el.licenseMessage, result.error || "This license key is no longer valid.", "error");
      }
      renderBot();
      updateControls();
    }
  } catch {
    /* Silent revalidation must never interrupt the UI. */
  }
}

/* --------------------------------- modal --------------------------------- */

function showLock(copy) {
  el.lockCopy.textContent =
    copy || "You’ve used all 3 free Pro runs. Free CSV, JSON, Markdown and TSV exports are still unlimited.";
  el.proLock.hidden = false;
  el.lockClose.focus();
}

function closeLock() {
  el.proLock.hidden = true;
}

/* --------------------------------- init ---------------------------------- */

function bindEvents() {
  el.scanBtn.addEventListener("click", scanPage);
  el.refreshTarget.addEventListener("click", () => refreshTarget(true));
  el.trimToggle.addEventListener("change", () => {
    state.trim = el.trimToggle.checked;
    renderPreviewTable();
  });
  el.dedupeToggle.addEventListener("change", () => {
    state.dedupe = el.dedupeToggle.checked;
    renderPreviewTable();
  });
  for (const button of document.querySelectorAll("[data-export]")) {
    button.addEventListener("click", () => exportFree(button.dataset.export));
  }
  el.xlsxBtn.addEventListener("click", exportXlsx);
  el.botStart.addEventListener("click", startBot);
  el.botStop.addEventListener("click", stopBot);
  el.trialUpgrade.addEventListener("click", () => {
    if (state.licensed) {
      $("license-card").scrollIntoView({ block: "center", behavior: "smooth" });
      el.licenseKey.focus();
    } else {
      showLock();
    }
  });
  el.licenseActivate.addEventListener("click", activateLicense);
  el.licenseDeactivate.addEventListener("click", deactivateLicense);
  el.licenseKey.addEventListener("keydown", (event) => {
    if (event.key === "Enter") activateLicense();
  });
  el.lockClose.addEventListener("click", closeLock);
  el.lockDismiss.addEventListener("click", closeLock);
  el.lockLicense.addEventListener("click", () => {
    closeLock();
    $("license-card").scrollIntoView({ block: "center", behavior: "smooth" });
    el.licenseKey.focus();
  });
  el.proLock.addEventListener("click", (event) => {
    if (event.target?.dataset?.closeLock === "true") closeLock();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !el.proLock.hidden) closeLock();
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !el.scanBtn.disabled) scanPage();
  });

  chrome.tabs.onActivated.addListener(scheduleTargetRefresh);
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === "complete") scheduleTargetRefresh();
  });
  chrome.tabs.onRemoved.addListener(scheduleTargetRefresh);

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "BOT_STATE" && message.state) adoptBotState(message.state);
    if (message.type === "CANDIDATE_CLICKED" && message.candidate) {
      const candidate = message.candidate;
      if (state.bot?.active) return;
      const data = {
        id: candidate.id,
        type: candidate.type,
        label: candidate.label,
        selector: candidate.selector,
        headers: candidate.headers,
        rows: candidate.rows,
        rowCount: candidate.rowCount,
        colCount: candidate.colCount
      };
      markCandidateSelected(candidate.selector);
      adoptSelection(data);
      setStatus(el.scanStatus, `Selected ${candidate.type === "table" ? "table" : "list"} from the page.`, "success");
      renderBot();
    }
  });
}

function configureLinks() {
  setLink(el.portalLink, CONFIG.POLAR_PORTAL_URL, "The Customer Portal opens after Polar checkout setup.");
  setLink(el.lockCheckout, CONFIG.POLAR_CHECKOUT_URL, "Checkout opens after Polar product setup.");
  setLink(el.privacyLink, CONFIG.PRIVACY_URL, "Privacy policy deployment is in progress.");
  setLink(el.supportLink, CONFIG.SUPPORT_URL, "Support link is not available yet.");
  el.maxPages.value = "3";
}

async function init() {
  bindEvents();
  configureLinks();
  renderTarget();
  renderPreview();
  renderBot();

  try {
    const defaults = await License.ensureDefaults();
    state.trial = defaults.trial;
    state.license = defaults.license;
    state.licensed = License.isLicenseActive(defaults.license);
  } catch (error) {
    setStatus(el.licenseMessage, error?.message || "Local storage is unavailable.", "error");
  }
  renderLicense();
  renderTrial();
  updateControls();

  await refreshTarget();
  const botResponse = await sendBackground({ type: "GET_BOT_STATE" });
  if (botResponse?.ok && botResponse.state) {
    state.bot = botResponse.state;
    if (botResponse.state.data?.rows?.length) syncBotData(botResponse.state);
    renderBot();
  }

  silentValidation();
  setInterval(() => {
    if (state.license?.key) silentValidation();
  }, 60 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.license?.key) silentValidation();
  });
}

init().catch((error) => {
  toast(error?.message || "TableScout failed to initialize.", 5000);
});
