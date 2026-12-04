/**
 * Generate the static public demo catalog deployed with GitHub Pages.
 * No dependencies, no remote assets, no analytics.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT = path.join(process.cwd(), "docs", "demo");

const PRODUCTS = [
  ["Aurora Desk Lamp", "Lighting", "$49.00", "24"],
  ["Nimbus Wireless Headphones", "Audio", "$129.00", "8"],
  ["Terra Ceramic Planter", "Home", "$32.50", "41"],
  ["Drift Canvas Backpack", "Bags", "$78.00", "16"],
  ["Solstice Wall Clock", "Home", "$64.00", "12"],
  ["Pebble Bluetooth Speaker", "Audio", "$89.00", "5"],
  ["Fern Linen Throw", "Home", "$54.00", "30"],
  ["Atlas Travel Mug", "Kitchen", "$28.00", "62"],
  ["Orbit Monitor Stand", "Office", "$119.00", "7"],
  ["Cove Desk Organizer", "Office", "$39.00", "22"],
  ["Lumen LED Strip", "Lighting", "$26.00", "55"],
  ["Harbor Notebook Set", "Stationery", "$18.50", "88"]
];

const CSS = `
:root{color-scheme:light;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;--brand:#0f766e;--soft:#ecfdf5}
*{box-sizing:border-box}
body{margin:0;background:#f8fafc;color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;font-size:15px;line-height:1.55}
header{background:#fff;border-bottom:1px solid var(--line)}
.wrap{width:min(1040px,calc(100% - 40px));margin:0 auto}
.nav{height:62px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.logo{display:flex;align-items:center;gap:9px;font-weight:850;letter-spacing:-.03em;font-size:18px;text-decoration:none;color:var(--ink)}
.logo span{width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,#14b8a6,#7c3aed)}
.nav nav{display:flex;gap:16px;font-size:12px}
.nav nav a{color:var(--muted);text-decoration:none}
.nav nav a:hover{color:var(--brand)}
.hero{padding:34px 0 20px}
.eyebrow{font-size:10px;font-weight:850;letter-spacing:.12em;text-transform:uppercase;color:var(--brand)}
h1{margin:6px 0 8px;font-size:32px;line-height:1.1;letter-spacing:-.04em}
.sub{max-width:680px;color:var(--muted);font-size:13px;margin:0}
.notice{margin:16px 0 0;padding:10px 13px;border:1px solid #b7ead9;border-radius:10px;background:var(--soft);color:#065f46;font-size:12px}
h2{font-size:17px;margin:24px 0 8px;letter-spacing:-.02em}
table{width:100%;border-collapse:separate;border-spacing:0;background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden}
th{background:#f1f5f9;color:#475569;text-align:left;text-transform:uppercase;font-size:10px;letter-spacing:.06em;padding:10px 12px;border-bottom:1px solid var(--line)}
td{padding:10px 12px;border-bottom:1px solid #eef2f7;font-size:13px}
tr:last-child td{border-bottom:0}
td a{color:var(--brand);font-weight:700;text-decoration:none}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:8px}
article{background:#fff;border:1px solid var(--line);border-radius:12px;padding:13px}
article h3{margin:0 0 5px;font-size:14px}
article h3 a{color:var(--ink);text-decoration:none}
article p{margin:0 0 8px;color:var(--muted);font-size:11px;min-height:30px}
.price{font-weight:850;font-size:15px}
article .more{display:inline-block;margin-top:7px;font-size:11px;font-weight:700;color:var(--brand);text-decoration:none}
.pager{display:flex;align-items:center;justify-content:space-between;margin:18px 0 36px;padding:11px 13px;border:1px solid var(--line);border-radius:11px;background:#fff;font-size:12px;color:var(--muted)}
.next{padding:8px 13px;border-radius:8px;background:var(--brand);color:#fff;font-weight:750;text-decoration:none;font-size:12px}
.next.disabled{background:#cbd5e1;color:#64748b}
.demo-foot{color:#94a3b8;font-size:11px;padding:0 0 34px}
@media(max-width:760px){.grid{grid-template-columns:1fr}.nav nav{display:none}h1{font-size:26px}}
`;

function rows(items) {
  return items
    .map(
      (item, index) =>
        `<tr><td><a href="#" onclick="return false">${item[0]}</a></td><td>${item[1]}</td><td>${item[2]}</td><td>${item[3]} in stock</td><td><a href="#" onclick="return false">View</a></td></tr>`
    )
    .join("");
}

function cards(items) {
  return items
    .map(
      (item, index) =>
        `<article class="product-card"><h3><a href="#" onclick="return false">${item[0]}</a></h3><p>Premium ${item[1].toLowerCase()} essential with a clean, modern finish.</p><span class="price">${item[2]}</span><br><a class="more" href="#" onclick="return false">View details</a></article>`
    )
    .join("");
}

function page(pageNo) {
  const start = (pageNo - 1) * 4;
  const items = PRODUCTS.slice(start, start + 4);
  const pager =
    pageNo < 3
      ? `<span>Page ${pageNo} of 3</span><a class="next" rel="next" href="page${pageNo + 1}.html">Next ›</a>`
      : `<span>Page 3 of 3</span><span class="next disabled" aria-disabled="true">Next ›</span>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TableScout demo catalog — Page ${pageNo}</title><meta name="robots" content="index,follow"><style>${CSS}</style></head>
<body>
<header><div class="wrap nav"><a class="logo" href="../index.html"><span></span>TableScout</a><nav><a href="../index.html">Product</a><a href="./page1.html">Demo catalog</a><a href="../privacy-policy.html">Privacy</a></nav></div></header>
<main class="wrap">
  <div class="hero">
    <div class="eyebrow">Public demo · Page ${pageNo} of 3</div>
    <h1>Northstar Supply catalog</h1>
    <p class="sub">A harmless sample store used to test TableScout. Scan this page, select the catalog table, then start auto-pagination with 3 max pages to collect all 12 products.</p>
    <p class="notice">Tip: click the TableScout toolbar icon, choose <strong>Scan page</strong>, select the table, then start a crawl. Nothing you scan here is sent anywhere.</p>
  </div>
  <h2>Catalog table</h2>
  <table id="catalog-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Details</th></tr></thead><tbody>${rows(
    items
  )}</tbody></table>
  <h2>This page’s picks</h2>
  <div class="grid product-grid">${cards(items)}</div>
  <div class="pager">${pager}</div>
  <p class="demo-foot">Demo data only. Product links do not leave this page. © 2026 TableScout.</p>
</main>
</body></html>`;
}

function spa() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TableScout demo — SPA pagination</title><style>${CSS}</style></head>
<body>
<header><div class="wrap nav"><a class="logo" href="../index.html"><span></span>TableScout</a><nav><a href="../index.html">Product</a><a href="./page1.html">Demo catalog</a><a href="./spa.html">SPA demo</a></nav></div></header>
<main class="wrap">
  <div class="hero">
    <div class="eyebrow">Public demo · SPA pagination</div>
    <h1>Live inventory, updated in place.</h1>
    <p class="sub">This page never reloads. The button below replaces table rows using JavaScript, so TableScout must detect the DOM update and merge the new rows.</p>
    <p class="notice">Scan this page, select the table, then start a 3-page crawl. The URL must stay on spa.html while 12 rows are collected.</p>
  </div>
  <h2>Live catalog table</h2>
  <table id="catalog-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Details</th></tr></thead><tbody id="spa-body">${rows(
    PRODUCTS.slice(0, 4)
  )}</tbody></table>
  <div class="pager"><span id="spa-status">Batch 1 of 3</span><button id="next-page" class="next" style="border:0;font:inherit;cursor:pointer">Load next inventory ›</button></div>
  <p class="demo-foot">Demo data only. No network requests are made by the demo page. © 2026 TableScout.</p>
  <script>
  (() => {
    const batches = ${JSON.stringify([
      PRODUCTS.slice(0, 4),
      PRODUCTS.slice(4, 8),
      PRODUCTS.slice(8, 12)
    ])};
    let batch = 0;
    const body = document.getElementById("spa-body");
    const status = document.getElementById("spa-status");
    const button = document.getElementById("next-page");
    const row = (item) => '<tr><td><a href="#" onclick="return false">' + item[0] + '</a></td><td>' + item[1] + '</td><td>' + item[2] + '</td><td>' + item[3] + ' in stock</td><td><a href="#" onclick="return false">View</a></td></tr>';
    function render() {
      body.innerHTML = batches[batch].map(row).join("");
      status.textContent = "Batch " + (batch + 1) + " of 3";
      if (batch >= 2) { button.disabled = true; button.classList.add("disabled"); button.textContent = "End of inventory"; }
    }
    button.addEventListener("click", () => { if (batch < 2) { batch += 1; render(); } });
    window.__tablescoutSpaBatch = () => batch;
    render();
  })();
  </script>
</main>
</body></html>`;
}

await mkdir(OUT, { recursive: true });
for (const pageNo of [1, 2, 3]) {
  await writeFile(path.join(OUT, `page${pageNo}.html`), page(pageNo), "utf8");
}
await writeFile(path.join(OUT, "spa.html"), spa(), "utf8");
console.log("Generated docs/demo/page1-3.html + spa.html");
