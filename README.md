# TableScout — Chrome table & list scraper

TableScout is a Manifest V3 Chrome extension that detects web tables and repeating card/list groups, previews them as clean columns, follows pagination (full reloads **and** SPA DOM updates), and exports CSV, JSON, Markdown, TSV, or genuine `.xlsx` files. It is built with vanilla JavaScript and has **no build step inside the extension**.

**Direct ZIP distribution is active.** The Chrome Web Store listing is paused while TableScout moves to direct distribution. Download the official ZIP from the GitHub Release, load it as an unpacked extension, and activate Pro with a license from Polar.

- Install page: https://matsuda681.github.io/tablescout/download.html
- Release ZIP: https://github.com/Matsuda681/tablescout/releases/download/v1.0.0/tablescout-v1.0.0.zip
- SHA-256: `051f04e9915f193ff4313d25ef1abc6f5e84f79b3e02c9f5ed9d65be33054a13`
- Store build: `dist/tablescout-v1.0.0.zip`
- Store listing answers: `PUBLISH_READY.md`
- Automated updates: `AUTO_UPDATE_SETUP.md`
- Product site: https://matsuda681.github.io/tablescout/
- Privacy policy: https://matsuda681.github.io/tablescout/privacy-policy.html
- Public demo: https://matsuda681.github.io/tablescout/demo/page1.html

## What is implemented

### Extension (`extension/`)
- `manifest.json` — MV3, side panel, activeTab + scripting, storage, Polar host permissions only.
- `background.js` — on-demand/re-injection content script, persisted crawl state, tab-navigation handling, SPA settle handling, emergency stop, trial-independent state.
- `content.js` / `content.css` — generic `<table>` detection, repeating card/list heuristics, table/list extraction, text/link/image columns, in-page highlight overlays, Next/Load More detection, manual selector support.
- `sidepanel.html` / `.css` / `.js` — English UI with scan, candidate selection, column toggles, trim/dedupe, preview, auto-pagination, free exports, Pro XLSX, trial counter, license activation/deactivation, portal link, lock screen.
- `lib/xlsx-writer.js` — zero-dependency CRC32 + ZIP Store + minimal OpenXML `.xlsx` generator.
- `lib/license.js` — Polar public Customer Portal API: activate (403 → validate fallback), validate with 24-hour revalidation and 7-day offline grace, deactivate; local trial accounting.
- `config.js` — public Polar configuration placeholders only.

### Tooling (`scripts/`)
- `test-site.mjs` — local 3-page catalog + SPA fixture server.
- `e2e-test.mjs` — real Chromium with unpacked extension; 35 checks covering detection, full-reload crawl, SPA crawl, CSV BOM, XLSX signature/contents, trial lock, free exports, UI.
- `unit-test.mjs` — 42 checks: license API flows, offline grace, trials, XLSX internals, manifest/CSP/no-remote-code compliance.
- `gen-assets.mjs` — real UI screenshots composed into 1280×800 store art + 440×280 promo tile.
- `gen-icons.mjs` — icon PNGs at 16/32/48/128 (128 has 16 px transparent padding).
- `gen-demo.mjs` — static public demo pages.
- `build-zip.mjs` / `verify-zip.mjs` — deterministic store ZIP, manifest at root, CRC verification, forbidden-file checks.
- `polar-setup.mjs` — idempotent Polar product/benefit/checkout provisioning.

### Publishing
- `docs/` — privacy policy, landing page, public demo, store screenshots.
- `.github/workflows/release.yml` — tests, builds, creates GitHub Release, uploads to Chrome Web Store API v2 (`/upload/v2/...`) and publishes (`/v2/...:publish`).
- `PUBLISH_READY.md` — complete store copy, permission justifications, data-use answers, reviewer steps.
- `AUTO_UPDATE_SETUP.md` — OAuth, secrets, release procedure, troubleshooting.

## Local development

Requirements: Node 18+ (tested on Node 26), npm, Python 3 (optional ZIP cross-check), Chrome/Chromium.

```bash
npm install
npx playwright install chromium

npm run test:unit     # 42 unit + compliance checks
npm test              # 35 real-browser E2E checks (opens Chromium)
npm run assets        # regenerate icons? no — screenshots + promo only
node scripts/gen-icons.mjs
npm run release       # build dist ZIP + verify CRCs
```

`npm test` launches headed Chromium because Chrome extensions require a persistent, non-headless profile in this environment. On Linux CI, run it under `xvfb-run -a npm test` (the release workflow does this).

### Load the extension manually
1. Open `chrome://extensions`, enable Developer mode.
2. **Load unpacked** → select `extension/`.
3. Open the local fixture (`npm test` starts it) or the public demo.
4. Click the TableScout toolbar icon, then **Scan page**.

> The production manifest intentionally has no localhost host permission. The E2E suite loads a temporary copy with a localhost host grant so dynamic injection can be tested from an extension page; the shipped ZIP is unaffected.

## Polar.sh setup

The extension only needs **public** values at runtime:

```js
// extension/config.js
POLAR_ORG_ID
POLAR_CHECKOUT_URL
POLAR_PORTAL_URL
POLAR_API_BASE
```

Provision them (requires `POLAR_ACCESS_TOKEN` in the environment — never in this repo):

```bash
$env:POLAR_ACCESS_TOKEN = "..."   # PowerShell, current session only
npm run polar:setup

# Sandbox
$env:POLAR_SANDBOX = "true"
npm run polar:setup

# No network, prints the exact payloads and public URL shape
node scripts/polar-setup.mjs --dry-run
```

The script:
1. Finds the organization (`POLAR_ORG_SLUG` optional).
2. Reuses/creates a `license_keys` benefit with prefix `TSCOUT`, 3 activations, customer admin.
3. Reuses/creates the `$24` one-time product `TableScout Pro (Lifetime)` using the current 2026-10 `prices: [{ amount_type: "fixed", price_amount: 2400 }]` schema.
4. Attaches the benefit.
5. Reuses/creates the persistent Stripe checkout link.
6. Writes only public values to `extension/config.js` and `dist/polar-setup-result.json` (gitignored), and updates the landing-page checkout/portal links.

The license client uses the public (no Bearer token) endpoints:
- `POST /v1/customer-portal/license-keys/activate`
- `POST /v1/customer-portal/license-keys/validate`
- `POST /v1/customer-portal/license-keys/deactivate`

## Test results

Last local run:

```
Unit: 42 passed, 0 failed
E2E: 35/35 checks passed — ALL E2E TESTS PASSED
ZIP: 14 files, all CRCs valid, manifest v1.0.0 at root
XLSX: Python zipfile opens, contains xl/worksheets/sheet1.xml
```

E2E covers:
- table + repeating-list detection
- link/image URL columns
- 3-page full-reload crawl → 12 merged rows
- SPA in-place 3-batch crawl → 12 rows, URL unchanged
- CSV UTF-8 BOM + 12 data rows
- real `.xlsx` (`PK` signature, valid XML, merged data)
- 3-run trial consumption + lock modal
- free CSV after lock
- zero page errors / extension console errors

## Security and privacy

- Page data is processed locally; no analytics, telemetry, ads, tracking, or page-content server.
- Network traffic is limited to optional Polar license calls to `api.polar.sh` / `sandbox-api.polar.sh`.
- No eval, `new Function`, remote CDN, inline script, or obfuscation; CSP is `script-src 'self'`.
- Only public IDs/URLs are in `config.js`. Tokens and secrets are never committed.
- `.gitignore` excludes `node_modules`, `dist`, `.env*`, Playwright profiles, and test artifacts.
- Privacy policy: `docs/privacy-policy.html`.

## Project layout

```
extension/            shippable MV3 extension (no build step)
  icons/              generated PNG icon set
  lib/                XLSX writer + Polar license client
docs/                 GitHub Pages site, privacy policy, public demo
store-assets/         Chrome Web Store screenshots + promo tile
scripts/              test, asset, Polar, ZIP and demo tooling
dist/                 generated ZIP (gitignored)
.github/workflows/    release + CWS API v2 automation
```

## Known limitations

- Chrome system pages, the Web Store, and other extensions cannot be scanned (browser restriction).
- Auto-pagination follows same-site navigation; activeTab access persists for the user-selected tab during same-origin navigation.
- Cross-origin pagination may require invoking the extension on the new origin again.
- Very unusual virtualized tables/lists may need the optional manual Next-button selector.
- The store listing, live Polar values, and publisher/item IDs require external credentials; see `PUBLISH_READY.md` and `AUTO_UPDATE_SETUP.md`.

## License

The extension source is provided for the TableScout product. No license file is included in this repository; add your chosen license before distributing source separately.
