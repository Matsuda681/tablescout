# Chrome Web Store Submission Pack — TableScout 1.0.0

Status: **Temporarily unpublished (draft) on 2026-12-07 to remove the public home address from the Chrome Web Store listing.** Existing installations continue to work. The store detail page now returns “This item is not available.” Do not republish until the Google Payments business address is replaced and verified; republishing may require review.

- Chrome Web Store: **Temporarily unpublished** — the item is a draft; store URL is not publicly available
- GitHub release: **v1.0.0** — https://github.com/Matsuda681/tablescout/releases/tag/v1.0.0
- Polar account: **Approved**
- Checkout: **Production, live** — available to existing users
- Contact email: **Verified**
- Status: The public listing was removed to stop displaying the home address. Re-publish after the business-address update.

```text
Chrome Web Store Publisher ID: 0afc7900-5a77-4ea0-b1f2-8ae2cc643980
Chrome Web Store Item ID:      jpjkhppfkghdmfdgoinigbjdnnbfnled
Polar organization:            TableScout (tablescout)
Polar product:                 466e4d7d-41f0-45dc-b299-e95b0a04eeed — TableScout Pro (Lifetime), $24
Polar license benefit:         3f5a7ff6-d612-4842-8cf7-65d0b8ad2a6c — prefix TSCOUT, 3 activations
Live checkout:                 https://buy.polar.sh/polar_cl_fpJAzW8nmC9wpyYUKpqzRptEgDoVTPPeCCteV0uYDT8
Customer portal:               https://polar.sh/tablescout/portal
```

Everything needed to finish the submission is below.

## Privacy hardening applied after submission (no package change)

The following changes do **not** alter the ZIP or the submitted store item, so they do not reset the review:

- Expanded `docs/privacy-policy.html` to describe Polar/Stripe customer and order data, processor roles, legal bases, international transfers, retention, data-subject rights, and private contact routing.
- Added `SECURITY.md` and enabled GitHub private vulnerability reporting.
- Removed all personal email addresses and token patterns from tracked files; verified no active Polar organization access tokens remain.
- Confirmed the shipped extension has no page-data network calls, no analytics, and only Polar license API host permissions.

Deferred to a post-approval v1.0.1 (requires a new package submission):
- Remove the unnecessary `customerEmail` field from local license state and the license panel display.
- Add an in-panel “Clear cached data” action for scans/crawl state.
- Revisit the Chrome Web Store data-usage disclosure if the customer email remains locally processed.

---

## 1. Store listing copy

### Title (33 / 75 characters)
`TableScout — Table & List Scraper`

### Short description (123 / 132 characters)
`Extract tables and repeating lists, auto-paginate, clean, and export CSV, JSON, Markdown, or Excel. Local-only. No account.`

### Detailed description

```
TableScout turns a web table or repeated card/list group into clean, structured data — no copy-paste, no scripts, and no server.

WHY TABLESCOUT
• Automatically detects native <table> elements and card/list structures that repeat three or more times.
• Highlights every candidate directly on the page with row and column counts.
• Splits text, link URLs, and image URLs into separate, export-ready columns.
• Preview before you export. Toggle columns, trim whitespace, and remove duplicate rows.
• Follows Next, ›, », Load More, and in-place SPA updates to collect data across pages.
• Uses a human-like 1.5–2.8 second delay between pagination clicks.
• Emergency stop and a max-page limit keep every crawl predictable.
• Everything is processed locally in your browser.

EXPORT WHAT YOU NEED
Free forever:
• CSV with UTF-8 BOM (opens cleanly in Excel and Google Sheets)
• JSON
• Markdown tables
• TSV copied to your clipboard

Pro adds:
• Unlimited auto-pagination runs
• Unlimited genuine .xlsx workbooks with styled headers and a frozen header row
• Priority access to future Pro improvements

PRICING
TableScout is free to use. Every user gets 3 free Pro runs to try auto-pagination and Excel export. A one-time $24 lifetime license unlocks unlimited Pro features and can be activated on up to 3 devices. License activation, validation, and device deactivation are handled through Polar.sh's public Customer Portal. No subscription and no TableScout account.

PRIVACY BY DEFAULT
Page content never leaves your browser. TableScout contains no analytics, telemetry, ads, tracking pixels, remote code, eval, or inline scripts. The only optional network calls are license activation, 24-hour validation, and deactivation with api.polar.sh — only when you enter a license key. The license key is stored locally, never in source code or a repository. Read the full policy: https://matsuda681.github.io/tablescout/privacy-policy.html

GOOD FIT FOR
Product catalogs, directories, real-estate listings, research tables, sports stats, financial tables, inventory pages, job boards, and any normal HTML page with structured data.

Please respect website terms of service, robots policies, rate limits, and applicable law when collecting data. TableScout adds a delay between page clicks and is intended for data you have permission to access.

Support: https://github.com/Matsuda681/tablescout/issues
```

### Category and metadata
| Field | Value |
|---|---|
| Category | Tools |
| Secondary category | Developer Tools (optional) |
| Language | English (United States) |
| Homepage | https://matsuda681.github.io/tablescout/ |
| Support URL | https://github.com/Matsuda681/tablescout/issues |
| Privacy policy | https://matsuda681.github.io/tablescout/privacy-policy.html |
| Pricing | Free install; optional $24 one-time Pro license sold through Polar.sh |
| Regions | All regions |
| Mature content | No |
| Ads / affiliate links | No |
| Single purpose | Extract structured table/list data from the page the user chooses and export it in standard file formats. |

---

## 2. Permission justifications (paste into the Privacy practices tab)

**sidePanel**
> TableScout's entire interface is a Chrome side panel. It is the only UI and needs no toolbar popup or separate tab.

**activeTab**
> The user explicitly invokes TableScout from the toolbar on the page they want to scan. activeTab grants narrowly scoped access to that tab only, instead of requesting persistent access to all websites. It is also what allows re-injection after same-site pagination navigation.

**scripting**
> Used to inject TableScout's own packaged content.js and content.css into the active tab so it can detect tables/lists, draw highlight overlays, and click Next/Load More during a user-started crawl. Only local extension files are injected; no remote code is loaded or executed.

**storage**
> Stores scan results, crawl state, column/cleanup preferences, the remaining free Pro run count, and (only if the user activates Pro) the license key locally in chrome.storage.local. This lets the side panel survive navigation and browser restarts without sending page data anywhere.

**Host permission: https://api.polar.sh/\* and https://sandbox-api.polar.sh/\***
> Required only for optional Polar.sh license-key activation, 24-hour silent validation, and user-initiated device deactivation. These hosts are never used to read or transmit web page content.

**Remote code**
> No. All JavaScript, CSS, and images are packaged in the extension ZIP. There is no eval, new Function, remote script tag, CDN, or remotely hosted WASM. Content Security Policy is `script-src 'self'; object-src 'self'`.

**Tabs / browsing activity**
> TableScout checks the URL/title of the active tab to show which page will be scanned, and reacts to that same tab finishing a navigation during a user-started crawl. It does not collect or transmit browsing history.

**Downloads**
> File exports are triggered by a user click using a local Blob URL and the browser's normal download mechanism. No `downloads` permission is requested.

---

## 3. Data usage disclosure (Privacy practices tab)

| Chrome data category | Collected/transmitted off device? | Notes |
|---|---|---|
| Personally identifiable information | No | No account, name, email, address, or ID is collected by the extension. |
| Health information | No | Not applicable. |
| Financial and payment information | No | Checkout is completed on Polar.sh's website. The extension never sees card data. |
| Authentication information | Yes — optional license key only | If the user chooses Pro, the license key is stored locally and sent to api.polar.sh solely to activate/validate/deactivate the license. No passwords or account credentials. |
| Personal communications | No | Not applicable. |
| Location | No | Not requested or collected. |
| Web history | No | No browsing history is collected or transmitted. Only the active tab's URL/title is shown to the user and used to coordinate the current scan. |
| User activity | No | No analytics, clicks, keystroke logging, or telemetry. |
| Website content | No — processed locally only | Page tables/lists are read and exported on-device. They are never transmitted to the developer or any third party. |
| Ads / tracking | No | No advertising, tracking pixels, or analytics SDKs. |

**Certifications to check:**
- [x] I do not sell or transfer user data to third parties, outside of the approved use cases.
- [x] I do not use or transfer user data for purposes unrelated to the extension's single purpose.
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes.
- [x] My use of data adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.
- [x] I have a privacy policy that covers the extension's data handling.

**Data retention/deletion statement**
> Page data and preferences remain in chrome.storage.local until the user clears extension data or uninstalls. The optional Pro license key remains locally until the user deactivates the device or uninstalls. Deactivation releases the device slot with Polar.sh. Exported files are saved wherever the user chooses and are not retained by TableScout.

---

## 4. Reviewer test instructions (paste into "Notes for reviewers")

No login, purchase, or test account is required to review all core functionality.

1. Load the submitted ZIP as an unpacked extension in Chrome 116 or newer.
2. Open https://matsuda681.github.io/tablescout/demo/page1.html
3. Pin TableScout, then click its toolbar icon. The side panel opens. If Chrome asks, confirm access to the page by invoking the extension from the toolbar (this is the activeTab grant).
4. Click **Scan page**. You should see highlight boxes on the product table and the repeating product cards.
5. Click the **Northstar Supply catalog** table candidate. The preview should show 4 rows and 7 columns, including Product Image URL and Details URL.
6. Set **Max pages** to `3`, then click **Start crawl**. The bot navigates page1 → page2 → page3 with a 1.5–2.8 second delay and finishes with 12 merged rows.
7. Click **CSV** and confirm the downloaded file starts with a UTF-8 BOM and contains 12 data rows. Click **Export Excel (.xlsx)** to test the Pro export (this consumes one of the 3 free Pro runs and downloads a valid .xlsx).
8. To test SPA pagination: return to the side panel, open https://matsuda681.github.io/tablescout/demo/spa.html, scan, select the table, and start a 3-page crawl. The URL must remain spa.html while 12 rows are collected.
9. After three Pro runs, a fourth Pro action shows the upgrade lock screen. Free CSV/JSON/Markdown/TSV exports still work.
10. The **License** section accepts a Polar license key. A live purchase is not required for review; the 3 free Pro runs cover auto-pagination and .xlsx. License API calls only go to api.polar.sh when a key is entered.

Known limitation (documented in the UI): auto-pagination works on normal http/https pages, not Chrome system pages, the Web Store, or other extensions. Highly customized widgets can use the optional manual Next-button CSS selector.

---

## 5. Assets checklist

| Asset | Path | Dimensions | Status |
|---|---|---|---|
| Store icon 16 | `extension/icons/icon16.png` | 16×16 RGBA | Ready |
| Store icon 32 | `extension/icons/icon32.png` | 32×32 RGBA | Ready |
| Store icon 48 | `extension/icons/icon48.png` | 48×48 RGBA | Ready |
| Store icon 128 | `extension/icons/icon128.png` | 128×128, 96 px mark + 16 px transparent padding | Ready |
| Screenshot 1 | `store-assets/screenshot-1.png` | 1280×800 RGB | Ready |
| Screenshot 2 | `store-assets/screenshot-2.png` | 1280×800 RGB | Ready |
| Screenshot 3 | `store-assets/screenshot-3.png` | 1280×800 RGB | Ready |
| Small promo tile | `store-assets/promo-small.png` | 440×280 RGB | Ready |
| Extension package | `dist/tablescout-v1.0.0.zip` | manifest at ZIP root | Ready, CRC-verified |

Optional Edge Add-ons: reuse the same ZIP, 128 px icon, 1280×800 screenshots, and 440×280 promo tile. Edge may also request a 300×300 logo; the source logo can be regenerated with `npm run assets` or exported from `extension/icons/icon128.png`.

---

## 6. Version and package details

- Version: **1.0.0**
- Manifest version: **3**
- Minimum Chrome: **116**
- ZIP size: ~57 KB, 14 files
- No external libraries, no build step, no source maps, no test files in the ZIP.
- Content Security Policy: `script-src 'self'; object-src 'self'`
- Permissions: `sidePanel`, `activeTab`, `storage`, `scripting`
- Host permissions: production/sandbox Polar APIs only
- No `eval`, `new Function`, remote CDN, inline script, or obfuscation.

Verify locally:
```bash
npm run release
python -c "import zipfile; z=zipfile.ZipFile('dist/tablescout-v1.0.0.zip'); print(z.testzip(), z.namelist())"
```

---

## 7. Submission status

| Item | Status |
|---|---|
| Chrome Web Store review | **Published then temporarily unpublished on 2026-12-07.** The public listing is removed to stop displaying the home address; the item is now a draft. Re-publish after the business-address update. |
| Store URL | Temporarily unavailable (returns “This item is not available”) |
| Polar account | **Approved.** Identity verified, payout account connected, support email verified. |
| Polar checkout | **Live production checkout** for existing users. |
| Chrome Web Store contact email | **Verified.** |
| ZIP / package | Version 1.0.0, MV3; manifest at ZIP root. |
| Future automated releases | The item/publisher IDs are known. Only Chrome Web Store OAuth secrets remain, per `AUTO_UPDATE_SETUP.md`; the first submission was manual because API v2 cannot create items. |

There are no remaining submission blockers. The only external wait is Google's review. After approval, the store listing will publish automatically. Test the live license flow once with a real or 100%-discount Polar order; the license client and trial logic already pass all automated tests.

---

## 8. Post-approval checklist

- [x] Confirm the live privacy URL returns HTTP 200.
- [x] Confirm the Polar checkout and Customer Portal links.
- [x] Verify the Chrome Web Store publisher contact email.
- [x] Polar account approved and production checkout live.
- [x] Public store listing removed temporarily to hide the home address.
- [ ] Replace the Google Payments trader address with a verified business/PO-box address.
- [ ] Republish the Chrome Web Store item after the address change (may require review).
- [ ] Paste the republished Chrome Web Store URL into `docs/index.html` and re-enable install CTAs.
- [ ] Test a real (or 100%-discount) Polar order and activate/deactivate the license on two devices. Automated license tests pass; complete one live order when convenient.
- [x] Tag the first public release (`v1.0.0`); subsequent releases are automated once the Chrome Web Store OAuth secrets are configured.
