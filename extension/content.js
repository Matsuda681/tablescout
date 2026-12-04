/*
 * TableScout content script.
 *
 * Injected on demand by the background worker (activeTab + scripting). It never
 * runs remote code and never transmits page data anywhere. Everything stays
 * inside the extension until the user exports it.
 */
(() => {
  if (globalThis.__TABLESCOUT_LOADED__) return;
  globalThis.__TABLESCOUT_LOADED__ = true;

  const MAX_CANDIDATES = 14;
  const MAX_ROWS = 5000;
  const MAX_FIELDS = 14;

  const state = {
    candidates: [],
    selectedSelector: "",
    overlayRoot: null,
    boxes: new Map(),
    raf: 0
  };

  const TEXT_SELECTOR = "h1,h2,h3,h4,h5,h6,p,li,time,span,strong,em,button,td,th";
  const FIELD_SELECTOR = "a[href],h1,h2,h3,h4,h5,h6,p,li,time,span,strong,em,img,button";

  function cleanText(value) {
    return String(value == null ? "" : value)
      .replace(/\u00a0/g, " ")
      .replace(/[\t\r\n]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function absoluteUrl(value) {
    if (!value) return "";
    try {
      const url = new URL(value, location.href);
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
      return "";
    } catch {
      return "";
    }
  }

  function isVisible(el) {
    if (!(el instanceof Element)) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
    if (Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 2 && rect.height > 2;
  }

  function cssEscape(value) {
    if (globalThis.CSS && typeof CSS.escape === "function") return CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
  }

  function buildSelector(el) {
    if (!(el instanceof Element)) return "";
    if (el.id) {
      const candidate = `#${cssEscape(el.id)}`;
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch {
        /* fall through */
      }
    }
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && node !== document.documentElement && depth < 8) {
      let part = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children).filter((child) => child.tagName === node.tagName);
        if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
      }
      const stableClass = Array.from(node.classList || [])
        .filter((name) => name.length > 1 && name.length < 36 && !/^\d/.test(name))
        .slice(0, 2);
      if (stableClass.length) part += stableClass.map((name) => `.${cssEscape(name)}`).join("");
      parts.unshift(part);
      const selector = parts.join(" > ");
      try {
        if (document.querySelectorAll(selector).length === 1) return selector;
      } catch {
        /* keep walking */
      }
      node = parent;
      depth += 1;
    }
    return parts.join(" > ");
  }

  function labelFromElement(el, fallback) {
    if (!(el instanceof Element)) return fallback;
    const explicit = el.getAttribute("data-label") || el.getAttribute("aria-label") || el.getAttribute("title");
    if (explicit && cleanText(explicit).length <= 40) return cleanText(explicit);
    const tokens = Array.from(el.classList || [])
      .flatMap((name) => name.split(/[-_]+/))
      .map((token) => token.replace(/[^a-z0-9]/gi, "").toLowerCase())
      .filter(Boolean);
    const preferred = [
      "title",
      "name",
      "price",
      "date",
      "description",
      "author",
      "category",
      "rating",
      "location",
      "email",
      "phone",
      "sku",
      "stock",
      "image",
      "link"
    ];
    for (const key of preferred) {
      if (tokens.includes(key)) return key.charAt(0).toUpperCase() + key.slice(1);
    }
    const tag = el.tagName.toLowerCase();
    const map = {
      h1: "Title",
      h2: "Title",
      h3: "Title",
      h4: "Title",
      h5: "Title",
      h6: "Title",
      p: "Description",
      time: "Date",
      img: "Image",
      a: "Link",
      li: "Item",
      td: "Value",
      th: "Header"
    };
    return map[tag] || fallback;
  }

  function candidateLabel(el, type, index) {
    const caption = el.tagName === "TABLE" ? el.querySelector("caption") : null;
    if (caption && cleanText(caption.textContent)) return cleanText(caption.textContent).slice(0, 80);
    const aria = el.getAttribute("aria-label");
    if (aria) return cleanText(aria).slice(0, 80);
    const id = el.id ? cleanText(el.id).replace(/[-_]+/g, " ") : "";
    if (id) return id.replace(/\b\w/g, (c) => c.toUpperCase());
    let section = el.closest("section,article,main");
    while (section) {
      const heading = section.querySelector("h1,h2,h3");
      if (heading && !el.contains(heading)) return cleanText(heading.textContent).slice(0, 80);
      section = section.parentElement?.closest("section,article,main") || null;
    }
    return `${type === "table" ? "Table" : "List"} ${index + 1}`;
  }

  function uniqueHeaders(headers) {
    const seen = new Map();
    return headers.map((header, index) => {
      const base = cleanText(header) || `Column ${index + 1}`;
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      return count ? `${base} ${count + 1}` : base;
    });
  }

  function tableExtract(table) {
    if (!isVisible(table)) return null;
    const allRows = Array.from(table.rows || []).filter((row) => isVisible(row));
    if (allRows.length < 2) return null;

    const headRow = table.tHead?.rows?.[table.tHead.rows.length - 1] || null;
    let headerCells = headRow ? Array.from(headRow.cells) : [];
    let headerRow = headRow;
    if (!headerCells.length) {
      const first = allRows[0];
      if (first && first.querySelector("th")) {
        headerCells = Array.from(first.cells);
        headerRow = first;
      }
    }

    const dataRows = allRows.filter((row) => row !== headerRow && row.cells && row.cells.length);
    if (!dataRows.length) return null;

    const columnCount = Math.max(
      headerCells.length,
      ...dataRows.map((row) => row.cells.length)
    );
    if (columnCount < 2) return null;

    const headers = uniqueHeaders(
      Array.from({ length: columnCount }, (_, index) => {
        const cell = headerCells[index];
        const raw = cell ? cleanText(cell.textContent) : "";
        return raw || `Column ${index + 1}`;
      })
    );

    const linkColumns = new Set();
    const imageColumns = new Set();
    for (let c = 0; c < columnCount; c += 1) {
      for (const row of dataRows) {
        const cell = row.cells[c];
        if (!cell) continue;
        if (cell.querySelector("a[href]")) linkColumns.add(c);
        if (cell.querySelector("img[src],img[data-src]")) imageColumns.add(c);
      }
    }

    const columns = [];
    for (let c = 0; c < columnCount; c += 1) {
      columns.push({ label: headers[c], kind: "text", column: c });
      if (linkColumns.has(c)) columns.push({ label: `${headers[c]} URL`, kind: "link", column: c });
      if (imageColumns.has(c)) columns.push({ label: `${headers[c]} Image`, kind: "image", column: c });
    }

    const rows = dataRows.slice(0, MAX_ROWS).map((row) => {
      const values = [];
      for (let c = 0; c < columnCount; c += 1) {
        const cell = row.cells[c];
        const text = cell ? cleanText(cell.innerText || cell.textContent) : "";
        const anchor = cell?.querySelector("a[href]");
        const image = cell?.querySelector("img[src],img[data-src]");
        values.push(text);
        if (linkColumns.has(c)) values.push(anchor ? absoluteUrl(anchor.getAttribute("href")) : "");
        if (imageColumns.has(c)) {
          const src = image?.getAttribute("src") || image?.getAttribute("data-src") || "";
          values.push(absoluteUrl(src));
        }
      }
      return values;
    });

    return {
      type: "table",
      element: table,
      headers: columns.map((column) => column.label),
      rows,
      rowCount: dataRows.length,
      colCount: columns.length
    };
  }

  function signatureFor(el) {
    if (!(el instanceof Element)) return "";
    const tag = el.tagName.toLowerCase();
    const classes = Array.from(el.classList || [])
      .filter((name) => name.length < 40 && !/^(active|selected|first|last|odd|even)$/i.test(name))
      .sort()
      .slice(0, 3)
      .join(".");
    return classes ? `${tag}.${classes}` : tag;
  }

  function cardFields(card) {
    const fields = [];
    const usedAnchors = new Set();

    const anchors = Array.from(card.querySelectorAll("a[href]")).filter(isVisible);
    for (const anchor of anchors) {
      const text = cleanText(anchor.innerText || anchor.textContent);
      const href = absoluteUrl(anchor.getAttribute("href"));
      const img = anchor.querySelector("img[src],img[data-src]");
      if (!text && !href && !img) continue;
      if (!text && !href) continue;
      usedAnchors.add(anchor);
      fields.push({
        kind: "link",
        el: anchor,
        text: text || href,
        href,
        src: img ? absoluteUrl(img.getAttribute("src") || img.getAttribute("data-src")) : "",
        label: labelFromElement(anchor, "Link")
      });
    }

    const headings = Array.from(card.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,time,span,strong,em,button")).filter(
      (el) => isVisible(el) && !usedAnchors.has(el) && !Array.from(usedAnchors).some((anchor) => anchor.contains(el))
    );
    for (const el of headings) {
      if (el.querySelector(FIELD_SELECTOR)) continue;
      const text = cleanText(el.innerText || el.textContent);
      if (!text) continue;
      fields.push({
        kind: el.matches("time") ? "date" : "text",
        el,
        text,
        href: "",
        src: "",
        label: labelFromElement(el, "Text")
      });
    }

    const images = Array.from(card.querySelectorAll("img[src],img[data-src]")).filter(isVisible);
    for (const img of images) {
      if (usedAnchors.has(img)) continue;
      const src = absoluteUrl(img.getAttribute("src") || img.getAttribute("data-src"));
      if (!src) continue;
      fields.push({
        kind: "image",
        el: img,
        text: cleanText(img.getAttribute("alt") || ""),
        href: "",
        src,
        label: labelFromElement(img, "Image")
      });
    }

    fields.sort((a, b) => {
      if (a.el === b.el) return 0;
      const position = a.el.compareDocumentPosition(b.el);
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });

    const deduped = [];
    const keys = new Set();
    for (const field of fields) {
      const key = `${field.kind}|${field.text}|${field.href}|${field.src}`;
      if (keys.has(key)) continue;
      keys.add(key);
      deduped.push(field);
      if (deduped.length >= MAX_FIELDS) break;
    }
    return deduped;
  }

  function listExtract(container, cards) {
    const cardData = cards.map((card) => cardFields(card));
    if (!cardData.length) return null;

    const slotOrder = [];
    const slotMeta = new Map();
    cardData.forEach((fields) => {
      const seen = new Map();
      fields.forEach((field) => {
        const base = signatureFor(field.el) + "|" + field.label;
        const occurrence = seen.get(base) || 0;
        seen.set(base, occurrence + 1);
        const key = `${base}|${occurrence}`;
        if (!slotMeta.has(key)) {
          slotMeta.set(key, {
            key,
            kind: field.kind,
            label: field.label,
            hasHref: false,
            hasSrc: false
          });
          slotOrder.push(key);
        }
        const meta = slotMeta.get(key);
        if (field.href) meta.hasHref = true;
        if (field.src) meta.hasSrc = true;
        field._key = key;
      });
    });

    const columns = [];
    for (const key of slotOrder) {
      const meta = slotMeta.get(key);
      if (meta.kind === "image") {
        columns.push({ key, label: `${meta.label} URL`, kind: "image" });
        continue;
      }
      columns.push({ key, label: meta.label, kind: "text" });
      if (meta.kind === "link" && meta.hasHref) {
        columns.push({ key, label: `${meta.label} URL`, kind: "link" });
      }
    }

    if (!columns.length) return null;
    const headers = uniqueHeaders(columns.map((column, index) => column.label || `Field ${index + 1}`));

    const rows = cardData.map((fields) => {
      const byKey = new Map();
      for (const field of fields) {
        if (!byKey.has(field._key)) byKey.set(field._key, field);
      }
      return columns.map((column) => {
        const field = byKey.get(column.key);
        if (!field) return "";
        if (column.kind === "image") return field.src || "";
        if (column.kind === "link") return field.href || "";
        return field.text || "";
      });
    });

    return {
      type: "list",
      element: container,
      headers,
      rows: rows.slice(0, MAX_ROWS),
      rowCount: rows.length,
      colCount: headers.length
    };
  }

  function collectTables() {
    const found = [];
    const tables = Array.from(document.querySelectorAll("table")).filter(isVisible);
    tables.forEach((table, index) => {
      const extract = tableExtract(table);
      if (!extract) return;
      const textLength = cleanText(table.innerText).length;
      const score = extract.rowCount * 6 + extract.colCount * 4 + Math.min(textLength / 40, 20);
      found.push({
        ...extract,
        type: "table",
        selector: buildSelector(table),
        label: candidateLabel(table, "table", index),
        score
      });
    });
    return found;
  }

  function collectLists() {
    const found = [];
    const containers = Array.from(
      document.querySelectorAll("main,section,article,aside,div,ul,ol,[role='list']")
    ).filter((el) => isVisible(el) && !el.closest("table") && !el.matches("table,tr,td,th"));

    let order = 0;
    for (const container of containers) {
      const children = Array.from(container.children).filter(isVisible);
      if (children.length < 3 || children.length > 80) continue;
      if (container.children.length > children.length + 12) continue;

      const groups = new Map();
      for (const child of children) {
        if (child.matches("table,tr,td,th,script,style,br")) continue;
        const text = cleanText(child.innerText || child.textContent);
        if (text.length < 2) continue;
        if (child.children.length === 0) continue;
        const key = signatureFor(child);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(child);
      }

      for (const cards of groups.values()) {
        if (cards.length < 3) continue;
        const extract = listExtract(container, cards);
        if (!extract || !extract.colCount) continue;
        const textLength = cards.reduce((sum, card) => sum + cleanText(card.innerText || card.textContent).length, 0);
        if (textLength / cards.length < 8) continue;
        const hasImages = cards.some((card) => card.querySelector("img"));
        const hasLinks = cards.some((card) => card.querySelector("a[href]"));
        const inChrome = Boolean(container.closest("nav,header,footer"));
        const navPenalty = inChrome && !hasImages ? 30 : 0;
        const score = cards.length * 8 + extract.colCount * 2 + (hasImages ? 6 : 0) + (hasLinks ? 3 : 0) - navPenalty;
        if (score <= 0) continue;
        found.push({
          ...extract,
          type: "list",
          selector: buildSelector(container),
          label: candidateLabel(container, "list", order),
          score,
          cardSignature: cards.slice(0, 3).map(buildSelector).join("||")
        });
        order += 1;
      }
    }
    return found;
  }

  function dedupeCandidates(candidates) {
    const sorted = candidates.sort((a, b) => b.score - a.score);
    const kept = [];
    for (const candidate of sorted) {
      const duplicate = kept.some((existing) => {
        if (candidate.type !== existing.type) return false;
        if (candidate.element === existing.element) return true;
        if (candidate.type === "list") {
          const shared = candidate.cardSignature && existing.cardSignature &&
            candidate.cardSignature.split("||").filter((value) => existing.cardSignature.includes(value)).length;
          return shared >= 2;
        }
        if (existing.element.contains(candidate.element)) {
          return cleanText(candidate.element.innerText).length <= cleanText(existing.element.innerText).length;
        }
        if (candidate.element.contains(existing.element)) {
          return cleanText(existing.element.innerText).length <= cleanText(candidate.element.innerText).length;
        }
        return false;
      });
      if (!duplicate) kept.push(candidate);
      if (kept.length >= MAX_CANDIDATES) break;
    }
    return kept;
  }

  function collectCandidates() {
    const all = [...collectTables(), ...collectLists()];
    return dedupeCandidates(all).map((candidate, index) => ({
      ...candidate,
      id: `candidate-${index}`,
      label: candidate.label || `${candidate.type === "table" ? "Table" : "List"} ${index + 1}`
    }));
  }

  function summary(candidate) {
    return {
      id: candidate.id,
      type: candidate.type,
      label: candidate.label,
      selector: candidate.selector,
      headers: candidate.headers,
      rowCount: candidate.rowCount,
      colCount: candidate.colCount,
      score: Math.round(candidate.score),
      sample: candidate.rows.slice(0, 2)
    };
  }

  function findCandidateBySelector(selector) {
    let element = null;
    try {
      element = document.querySelector(selector);
    } catch {
      element = null;
    }
    if (!element) return null;
    const found = collectCandidates().find((candidate) => candidate.element === element);
    if (found) return found;
    if (element.tagName === "TABLE") {
      const extract = tableExtract(element);
      if (extract) {
        return {
          ...extract,
          selector: buildSelector(element),
          label: candidateLabel(element, "table", 0)
        };
      }
    }
    return null;
  }

  function findBestMatch(selection) {
    const direct = findCandidateBySelector(selection?.selector || "");
    if (direct) return direct;
    const candidates = collectCandidates();
    const sameType = candidates.filter((candidate) => candidate.type === selection?.type);
    if (!sameType.length) return null;
    const wanted = new Set((selection?.headers || []).map((header) => cleanText(header).toLowerCase()));
    let best = null;
    let bestScore = -1;
    for (const candidate of sameType) {
      const overlap = candidate.headers.filter((header) => wanted.has(cleanText(header).toLowerCase())).length;
      if (overlap > bestScore) {
        bestScore = overlap;
        best = candidate;
      }
    }
    return best || sameType[0];
  }

  function findNextControl(manualSelector) {
    const overlay = state.overlayRoot;
    if (manualSelector) {
      try {
        const manual = document.querySelector(manualSelector);
        if (manual && isVisible(manual)) {
          return {
            element: manual,
            selector: buildSelector(manual),
            label: cleanText(manual.innerText || manual.getAttribute("aria-label") || "Next"),
            href: manual.getAttribute("href") || "",
            score: 999
          };
        }
      } catch {
        /* invalid selector */
      }
    }

    const candidates = Array.from(
      document.querySelectorAll(
        "a[href],button,[role='button'],input[type='submit'],input[type='button'],[aria-label],[title]"
      )
    ).filter((el) => {
      if (!isVisible(el)) return false;
      if (overlay && overlay.contains(el)) return false;
      if (el.matches(":disabled,[aria-disabled='true']")) return false;
      if (el.classList.contains("disabled")) return false;
      const href = el.getAttribute("href") || "";
      if (href === "#" || href.toLowerCase().startsWith("javascript:void")) return false;
      return true;
    });

    const scored = [];
    for (const el of candidates) {
      const text = cleanText(el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("title") || "");
      if (!text || text.length > 70) continue;
      const lower = text.toLowerCase();
      const aria = cleanText(el.getAttribute("aria-label") || "").toLowerCase();
      const rel = cleanText(el.getAttribute("rel") || "").toLowerCase();
      const cls = Array.from(el.classList || []).join(" ").toLowerCase();
      let score = 0;

      if (rel.split(/\s+/).includes("next")) score += 70;
      if (/^next$/.test(lower)) score += 55;
      if (/^next\s*(page|→|›|»|>)/.test(lower)) score += 50;
      if (/^(›|»|→|>>)$/.test(lower)) score += 35;
      if (/load\s*more|show\s*more|more\s*results|view\s*more/.test(lower)) score += 40;
      if (/^older(\s+posts)?$/.test(lower)) score += 25;
      if (/next/.test(aria) || /next/.test(cls)) score += 20;
      if (el.closest("nav,[role='navigation'],.pagination,.pager,[class*='pagination' i],[class*='pager' i]")) score += 15;
      if (el.tagName === "A") score += 5;
      if (el.querySelector("svg,img")) score += 2;
      if (score > 0) {
        scored.push({
          element: el,
          selector: buildSelector(el),
          label: text.slice(0, 40),
          href: el.getAttribute("href") || "",
          score
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored[0] || null;
  }

  function extractForSelection(selection, manualNextSelector) {
    const candidate = findBestMatch(selection);
    if (!candidate) throw new Error("The selected table or list could not be found on this page.");
    const next = findNextControl(manualNextSelector);
    return {
      headers: candidate.headers,
      rows: candidate.rows,
      rowCount: candidate.rowCount,
      colCount: candidate.colCount,
      matchedSelector: candidate.selector,
      candidateType: candidate.type,
      next,
      url: location.href,
      title: document.title
    };
  }

  /* --------------------------------------------------------------------- */
  /* Overlay UI                                                             */
  /* --------------------------------------------------------------------- */

  function removeOverlays() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    if (state.overlayRoot) state.overlayRoot.remove();
    state.overlayRoot = null;
    state.boxes.clear();
    window.removeEventListener("scroll", schedulePositionUpdate, true);
    window.removeEventListener("resize", schedulePositionUpdate, true);
  }

  function selectCandidate(selector) {
    const candidate = state.candidates.find((item) => item.selector === selector);
    if (!candidate) return null;
    state.selectedSelector = selector;
    updateOverlayStyles();
    return candidate;
  }

  function updateOverlayStyles() {
    for (const [selector, box] of state.boxes.entries()) {
      box.classList.toggle("ts-selected", selector === state.selectedSelector);
    }
  }

  function schedulePositionUpdate() {
    if (state.raf) return;
    state.raf = requestAnimationFrame(() => {
      state.raf = 0;
      for (const [selector, box] of state.boxes.entries()) {
        const candidate = state.candidates.find((item) => item.selector === selector);
        if (!candidate) continue;
        const rect = candidate.element.getBoundingClientRect();
        box.style.transform = `translate(${Math.max(0, rect.left)}px, ${Math.max(0, rect.top)}px)`;
        box.style.width = `${Math.max(24, Math.min(rect.width, window.innerWidth - Math.max(0, rect.left)))}px`;
        box.style.height = `${Math.max(20, Math.min(rect.height, window.innerHeight - Math.max(0, rect.top)))}px`;
      }
    });
  }

  function renderOverlays() {
    removeOverlays();
    if (!state.candidates.length) return;
    const root = document.createElement("div");
    root.className = "ts-overlay-root";
    root.setAttribute("data-tablescout", "overlay");

    state.candidates.forEach((candidate, index) => {
      const box = document.createElement("div");
      box.className = "ts-candidate-box";
      box.setAttribute("role", "button");
      box.setAttribute("tabindex", "0");
      box.setAttribute("aria-label", `Select ${candidate.label}`);
      const badge = document.createElement("span");
      badge.className = "ts-candidate-badge";
      badge.textContent = `${index + 1} · ${candidate.rowCount} rows · ${candidate.colCount} cols`;
      box.appendChild(badge);
      const action = document.createElement("span");
      action.className = "ts-candidate-action";
      action.textContent = "Click to select";
      box.appendChild(action);
      const choose = () => {
        selectCandidate(candidate.selector);
        chrome.runtime
          .sendMessage({
            type: "CANDIDATE_CLICKED",
            candidate: {
              ...summary(candidate),
              rows: candidate.rows,
              label: candidate.label
            }
          })
          .catch(() => {
            /* Side panel is not open. */
          });
      };
      box.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        choose();
      });
      box.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          choose();
        }
      });
      state.boxes.set(candidate.selector, box);
      root.appendChild(box);
    });

    document.documentElement.appendChild(root);
    state.overlayRoot = root;
    state.selectedSelector = state.selectedSelector || "";
    updateOverlayStyles();
    schedulePositionUpdate();
    window.addEventListener("scroll", schedulePositionUpdate, true);
    window.addEventListener("resize", schedulePositionUpdate, true);
  }

  /* --------------------------------------------------------------------- */
  /* Message bridge                                                         */
  /* --------------------------------------------------------------------- */

  function clickNext(selector, manualSelector) {
    let target = null;
    if (selector) {
      try {
        target = document.querySelector(selector);
      } catch {
        target = null;
      }
    }
    if (!target || !isVisible(target)) {
      target = findNextControl(manualSelector)?.element || null;
    }
    if (!target) return { ok: false, error: "No next-page control was found on this page." };
    if (target.matches(":disabled,[aria-disabled='true']")) {
      return { ok: false, error: "The next-page control is disabled." };
    }

    if (target.tagName === "A" && target.getAttribute("target") === "_blank") {
      target.setAttribute("target", "_self");
    }
    target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const href = target.getAttribute("href") || "";
    try {
      target.click();
    } catch (error) {
      return { ok: false, error: error?.message || "The next-page control could not be clicked." };
    }
    return { ok: true, clicked: true, href };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return false;

    switch (message.type) {
      case "PING":
        sendResponse({ ok: true, version: "1.0.0" });
        return false;
      case "SCAN": {
        state.candidates = collectCandidates();
        state.selectedSelector = "";
        renderOverlays();
        sendResponse({
          ok: true,
          url: location.href,
          title: document.title,
          candidates: state.candidates.map(summary),
          count: state.candidates.length
        });
        return false;
      }
      case "SELECT_CANDIDATE": {
        const candidate = selectCandidate(message.selector);
        if (!candidate) {
          sendResponse({ ok: false, error: "That candidate is no longer on the page. Scan again." });
          return false;
        }
        sendResponse({
          ok: true,
          data: {
            type: candidate.type,
            label: candidate.label,
            selector: candidate.selector,
            headers: candidate.headers,
            rows: candidate.rows,
            rowCount: candidate.rowCount,
            colCount: candidate.colCount
          },
          next: findNextControl(message.manualNextSelector || ""),
          url: location.href,
          title: document.title
        });
        return false;
      }
      case "EXTRACT_FOR_BOT": {
        try {
          const data = extractForSelection(message.selection, message.manualNextSelector || "");
          sendResponse({ ok: true, data, next: data.next, url: data.url, title: data.title });
        } catch (error) {
          sendResponse({ ok: false, error: error?.message || "Extraction failed." });
        }
        return false;
      }
      case "CLICK_NEXT": {
        removeOverlays();
        sendResponse(clickNext(message.selector, message.manualNextSelector));
        return false;
      }
      case "CLEAR_OVERLAYS":
        removeOverlays();
        sendResponse({ ok: true });
        return false;
      case "HIGHLIGHT":
        renderOverlays();
        sendResponse({ ok: true });
        return false;
      default:
        return false;
    }
  });
})();
