/**
 * Local demo / E2E fixture site for TableScout.
 * Three normal pages (full reload navigation) plus one SPA that mutates its
 * table in place. Served by scripts/e2e-test.mjs and scripts/gen-assets.mjs.
 */
import http from "node:http";

const PRODUCTS = [
  // page 1
  { name: "Aurora Desk Lamp", category: "Lighting", price: "$49.00", stock: 24, color: "#f59e0b" },
  { name: "Nimbus Wireless Headphones", category: "Audio", price: "$129.00", stock: 8, color: "#6366f1" },
  { name: "Terra Ceramic Planter", category: "Home", price: "$32.50", stock: 41, color: "#d97706" },
  { name: "Drift Canvas Backpack", category: "Bags", price: "$78.00", stock: 16, color: "#0e7490" },
  // page 2
  { name: "Solstice Wall Clock", category: "Home", price: "$64.00", stock: 12, color: "#0d9488" },
  { name: "Pebble Bluetooth Speaker", category: "Audio", price: "$89.00", stock: 5, color: "#9333ea" },
  { name: "Fern Linen Throw", category: "Home", price: "$54.00", stock: 30, color: "#15803d" },
  { name: "Atlas Travel Mug", category: "Kitchen", price: "$28.00", stock: 62, color: "#b45309" },
  // page 3
  { name: "Orbit Monitor Stand", category: "Office", price: "$119.00", stock: 7, color: "#334155" },
  { name: "Cove Desk Organizer", category: "Office", price: "$39.00", stock: 22, color: "#0f766e" },
  { name: "Lumen LED Strip", category: "Lighting", price: "$26.00", stock: 55, color: "#a16207" },
  { name: "Harbor Notebook Set", category: "Stationery", price: "$18.50", stock: 88, color: "#be123c" }
];

function productImage(product, index) {
  const letter = product.name.charAt(0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
    <rect width="80" height="80" rx="14" fill="${product.color}" opacity="0.16"/>
    <rect x="10" y="10" width="60" height="60" rx="12" fill="${product.color}" opacity="0.18"/>
    <circle cx="40" cy="34" r="14" fill="${product.color}" opacity="0.7"/>
    <path d="M22 62c4-12 12-18 18-18s14 6 18 18" fill="${product.color}" opacity="0.45"/>
    <text x="40" y="73" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="10" font-weight="700" fill="${product.color}">${letter}</text>
  </svg>`;
}

const pageCss = `
  :root { color-scheme: light; --ink:#0f172a; --muted:#64748b; --line:#e2e8f0; --brand:#0f766e; --brand-soft:#ccfbf1; }
  * { box-sizing: border-box; }
  body { margin:0; background:#f8fafc; color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif; font-size:14px; line-height:1.5; }
  header.site { background:#fff; border-bottom:1px solid var(--line); position:sticky; top:0; z-index:5; }
  .wrap { width:min(1180px, calc(100% - 48px)); margin:0 auto; }
  .nav { display:flex; align-items:center; justify-content:space-between; height:64px; gap:20px; }
  .logo { display:flex; align-items:center; gap:10px; font-weight:800; letter-spacing:-.03em; font-size:18px; }
  .logo-mark { width:30px; height:30px; border-radius:9px; background:linear-gradient(135deg,#14b8a6,#6366f1); }
  .nav-links { display:flex; gap:22px; color:var(--muted); font-size:13px; }
  .nav-links a { color:inherit; text-decoration:none; }
  .pill { padding:5px 11px; border-radius:999px; background:var(--brand-soft); color:var(--brand); font-weight:700; font-size:12px; }
  .hero { padding:38px 0 26px; }
  .eyebrow { color:var(--brand); font-size:11px; font-weight:800; letter-spacing:.12em; text-transform:uppercase; }
  h1 { margin:7px 0 8px; font-size:34px; line-height:1.1; letter-spacing:-.04em; }
  .sub { color:var(--muted); max-width:650px; font-size:14px; }
  .stats { display:flex; gap:12px; margin-top:20px; flex-wrap:wrap; }
  .stat { min-width:150px; padding:10px 14px; border:1px solid var(--line); border-radius:12px; background:#fff; }
  .stat b { display:block; font-size:16px; }
  .stat span { color:var(--muted); font-size:11px; }
  .section-head { display:flex; align-items:end; justify-content:space-between; gap:16px; margin:18px 0 10px; }
  .section-head h2 { margin:0; font-size:18px; letter-spacing:-.02em; }
  .section-head span { color:var(--muted); font-size:12px; }
  table.catalog { width:100%; border-collapse:separate; border-spacing:0; background:#fff; border:1px solid var(--line); border-radius:14px; overflow:hidden; box-shadow:0 8px 24px rgba(15,23,42,.04); }
  table.catalog caption { caption-side:top; text-align:left; font-weight:700; padding:0 0 8px; }
  table.catalog th { padding:11px 14px; background:#f1f5f9; color:#475569; font-size:11px; letter-spacing:.06em; text-transform:uppercase; text-align:left; border-bottom:1px solid var(--line); }
  table.catalog td { padding:12px 14px; border-bottom:1px solid #eef2f7; vertical-align:middle; }
  table.catalog tr:last-child td { border-bottom:0; }
  .product-cell { display:flex; align-items:center; gap:10px; font-weight:650; }
  .product-cell img { width:38px; height:38px; border-radius:9px; background:#f8fafc; }
  .stock { color:#166534; font-weight:650; }
  .view { color:var(--brand); font-weight:700; text-decoration:none; }
  .view:hover { text-decoration:underline; }
  .grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; margin-top:8px; }
  article.card { background:#fff; border:1px solid var(--line); border-radius:14px; padding:10px; box-shadow:0 6px 20px rgba(15,23,42,.035); }
  article.card > img { width:100%; height:130px; object-fit:cover; border-radius:10px; background:#f8fafc; display:block; }
  .card-body { padding:10px 4px 4px; }
  .card-body h3 { margin:0 0 4px; font-size:14px; letter-spacing:-.01em; }
  .card-body h3 a { color:var(--ink); text-decoration:none; }
  .card-body .desc { margin:0 0 8px; color:var(--muted); font-size:11px; min-height:32px; }
  .price { font-weight:800; font-size:15px; }
  .card-link { display:inline-block; margin-top:9px; color:var(--brand); font-size:11px; font-weight:700; text-decoration:none; }
  .pagination { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:20px 0 34px; padding:12px 14px; background:#fff; border:1px solid var(--line); border-radius:12px; }
  .pagination .pages { color:var(--muted); font-size:12px; }
  .next { display:inline-flex; align-items:center; gap:7px; padding:8px 14px; border-radius:9px; background:var(--brand); color:#fff; font-weight:700; font-size:12px; text-decoration:none; }
  .next.disabled { background:#cbd5e1; color:#64748b; cursor:not-allowed; }
  .next:hover:not(.disabled){ filter:brightness(1.06); }
  footer.site { border-top:1px solid var(--line); background:#fff; padding:22px 0 30px; color:var(--muted); font-size:12px; }
  .pagefoot { display:flex; justify-content:space-between; gap:12px; }
  .spa-note { margin:12px 0 0; color:#64748b; font-size:12px; }
  @media (max-width: 900px){ .grid { grid-template-columns:repeat(2,1fr); } .nav-links{display:none} h1{font-size:27px} }
`;

function tableRows(products) {
  return products
    .map(
      (product, index) => `
        <tr>
          <td><span class="product-cell"><img src="/assets/${encodeURIComponent(product.name)}.svg" alt="">${product.name}</span></td>
          <td>${product.category}</td>
          <td>${product.price}</td>
          <td class="stock">${product.stock} in stock</td>
          <td><a class="view" href="/product/${index + 1}">View</a></td>
        </tr>`
    )
    .join("");
}

function cards(products) {
  return products
    .slice(0, 4)
    .map(
      (product, index) => `
        <article class="product-card card">
          <img src="/assets/${encodeURIComponent(product.name)}.svg" alt="${product.name}">
          <div class="card-body">
            <h3><a href="/product/${index + 1}">${product.name}</a></h3>
            <p class="desc">Premium ${product.category.toLowerCase()} essential with a clean, modern finish.</p>
            <span class="price">${product.price}</span>
            <a class="card-link" href="/product/${index + 1}">View details</a>
          </div>
        </article>`
    )
    .join("");
}

function pagination(page) {
  if (page < 3) {
    return `<span class="pages">Page ${page} of 3</span><a class="next" rel="next" href="/page${page + 1}.html">Next ›</a>`;
  }
  return `<span class="pages">Page 3 of 3</span><span class="next disabled" aria-disabled="true">Next ›</span>`;
}

function pageHtml(page) {
  const start = (page - 1) * 4;
  const products = PRODUCTS.slice(start, start + 4);
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northstar Supply — Page ${page}</title><style>${pageCss}</style></head>
<body>
<header class="site"><div class="wrap nav">
  <div class="logo"><span class="logo-mark"></span>Northstar Supply</div>
  <nav class="nav-links"><a href="#">Shop</a><a href="#">Collections</a><a href="#">Journal</a><a href="#">About</a></nav>
  <span class="pill">Free shipping over $60</span>
</div></header>
<main class="wrap">
  <section class="hero">
    <div class="eyebrow">Spring catalog · Page ${page}</div>
    <h1>Objects for calmer, brighter rooms.</h1>
    <p class="sub">A small-batch collection of lighting, audio, desk and home goods. Prices and stock update every morning.</p>
    <div class="stats">
      <div class="stat"><b>${PRODUCTS.length} products</b><span>across the full catalog</span></div>
      <div class="stat"><b>3 pages</b><span>use Next to browse</span></div>
      <div class="stat"><b>Ships in 24h</b><span>from Portland, OR</span></div>
    </div>
  </section>

  <section aria-labelledby="catalog-heading">
    <div class="section-head"><h2 id="catalog-heading">Catalog table</h2><span>Structured product data</span></div>
    <table class="catalog" id="catalog-table">
      <caption>Northstar product catalog</caption>
      <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Details</th></tr></thead>
      <tbody>${tableRows(products)}</tbody>
    </table>
  </section>

  <section aria-labelledby="cards-heading">
    <div class="section-head"><h2 id="cards-heading">This page’s picks</h2><span>Repeating product cards</span></div>
    <div class="grid product-grid">${cards(products)}</div>
  </section>

  <nav class="pagination" aria-label="Pagination">${pagination(page)}</nav>
</main>
<footer class="site"><div class="wrap pagefoot"><span>© 2026 Northstar Supply</span><span>Portland, Oregon · hello@northstar.example</span></div></footer>
</body></html>`;
}

function spaHtml() {
  const first = PRODUCTS.slice(0, 4);
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northstar Supply — Live inventory (SPA)</title><style>${pageCss}</style></head>
<body>
<header class="site"><div class="wrap nav">
  <div class="logo"><span class="logo-mark"></span>Northstar Supply</div>
  <nav class="nav-links"><a href="#">Shop</a><a href="#">Collections</a><a href="#">Journal</a><a href="#">About</a></nav>
  <span class="pill">Live inventory</span>
</div></header>
<main class="wrap">
  <section class="hero">
    <div class="eyebrow">Single-page app demo</div>
    <h1>Live inventory, updated in place.</h1>
    <p class="sub">This page never reloads. “Load next inventory” replaces the rows below using JavaScript — TableScout must follow the DOM update.</p>
    <div class="stats">
      <div class="stat"><b>12 products</b><span>loaded in 3 batches</span></div>
      <div class="stat"><b>No page loads</b><span>SPA-style pagination</span></div>
      <div class="stat"><b>Watch the rows</b><span>same table, new content</span></div>
    </div>
  </section>

  <section aria-labelledby="spa-heading">
    <div class="section-head"><h2 id="spa-heading">Live catalog table</h2><span id="spa-page-label">Batch 1 of 3</span></div>
    <table class="catalog" id="spa-table">
      <caption>Live inventory</caption>
      <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Details</th></tr></thead>
      <tbody id="spa-body">${tableRows(first)}</tbody>
    </table>
    <p class="spa-note">Rows already sold are removed from later batches.</p>
    <nav class="pagination" aria-label="Pagination">
      <span class="pages" id="spa-status">Batch 1 of 3</span>
      <button id="next-page" class="next" type="button" style="border:0;cursor:pointer;font-family:inherit">Load next inventory ›</button>
    </nav>
  </section>
</main>
<footer class="site"><div class="wrap pagefoot"><span>© 2026 Northstar Supply</span><span>Live demo · no data leaves this page</span></div></footer>

<script>
(() => {
  const batches = ${JSON.stringify([PRODUCTS.slice(0, 4), PRODUCTS.slice(4, 8), PRODUCTS.slice(8, 12)])};
  let batch = 0;
  const body = document.getElementById("spa-body");
  const label = document.getElementById("spa-page-label");
  const status = document.getElementById("spa-status");
  const button = document.getElementById("next-page");

  function row(product, index) {
    const globalIndex = batch * 4 + index;
    return '<tr>' +
      '<td><span class="product-cell"><img src="/assets/' + encodeURIComponent(product.name) + '.svg" alt="">' + product.name + '</span></td>' +
      '<td>' + product.category + '</td>' +
      '<td>' + product.price + '</td>' +
      '<td class="stock">' + product.stock + ' in stock</td>' +
      '<td><a class="view" href="/product/' + (globalIndex + 1) + '">View</a></td>' +
      '</tr>';
  }

  function render() {
    body.innerHTML = batches[batch].map(row).join("");
    label.textContent = 'Batch ' + (batch + 1) + ' of 3';
    status.textContent = 'Batch ' + (batch + 1) + ' of 3';
    button.disabled = batch >= 2;
    if (batch >= 2) {
      button.textContent = 'End of inventory';
      button.classList.add("disabled");
    }
  }

  button.addEventListener("click", () => {
    if (batch >= 2) return;
    batch += 1;
    render();
  });
  window.__tablescoutSpaBatch = () => batch;
  render();
})();
</script>
</body></html>`;
}

export function createTestSiteServer() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
    const send = (status, type, body) => {
      response.writeHead(status, {
        "Content-Type": type,
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*"
      });
      response.end(body);
    };

    if (pathname === "/" || pathname === "/page1.html") return send(200, "text/html; charset=utf-8", pageHtml(1));
    const pageMatch = pathname.match(/^\/page([23])\.html$/);
    if (pageMatch) return send(200, "text/html; charset=utf-8", pageHtml(Number(pageMatch[1])));
    if (pathname === "/spa.html") return send(200, "text/html; charset=utf-8", spaHtml());

    if (pathname.startsWith("/assets/") && pathname.endsWith(".svg")) {
      const name = pathname.slice("/assets/".length, -4);
      const product = PRODUCTS.find((item) => item.name === name);
      if (product) {
        const index = PRODUCTS.indexOf(product);
        return send(200, "image/svg+xml", productImage(product, index));
      }
    }

    if (pathname.startsWith("/product/")) {
      return send(
        200,
        "text/html; charset=utf-8",
        `<!doctype html><html><head><meta charset="utf-8"><title>Product</title></head><body style="font-family:sans-serif;padding:40px"><h1>Product detail</h1><p>Demo detail page for TableScout tests.</p><p><a href="/page1.html">Back to catalog</a></p></body></html>`
      );
    }

    return send(404, "text/plain; charset=utf-8", "Not found");
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({
        server,
        port: address.port,
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}
