# Chrome Web Store Submission Pack — TableScout 1.0.0

Status: **Draft item created with listing, images, privacy answers, distribution, and reviewer instructions filled in. Polar product, TSCOUT license benefit, and checkout link exist, but Polar is still in test mode until the account review/KYC is completed.** Remaining actions are account verification steps that only the account owner can perform (Chrome Web Store contact-email link, Polar support-email code, Stripe Identity, and Stripe payout onboarding).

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

## 7. Submission blockers (external, one step each)

| Blocker | Why it is needed | Resume step |
|---|---|---|
| Chrome Web Store contact email is unverified | The dashboard requires a verified, public contact address before "Submit for review" is enabled. A verification email was sent to `ymatsu678@gmail.com`. | Open the email from Chrome Web Store, click the verification link, then reply "verified". |
| Polar support email is unverified | Polar sent a 6-digit code to `ymatsu678@gmail.com`; the code is valid for 30 minutes. | Enter the code in the open Polar dialog (or click Resend), then reply "verified". |
| Polar owner identity + payout account | Stripe Identity (photo ID + selfie) and Stripe Connect Express payout onboarding are legally required before Polar can accept live payments. Checkout currently shows "TableScout is in test mode / Payments are currently unavailable". | In Polar **Finance → Account**, click **Verify** and **Connect**, complete Stripe's forms, then submit the Polar account for review. |
| Chrome Web Store API OAuth secrets | Needed only for fully automated future releases via `.github/workflows/release.yml`. The item and publisher IDs are already known. | Create OAuth credentials/refresh token per `AUTO_UPDATE_SETUP.md`, then add the five GitHub secrets. |

The item is a draft with all listing copy, images, privacy answers, distribution settings, and reviewer instructions filled in. Do not submit the Chrome Web Store item for review until the Polar account review is approved and the checkout no longer shows test mode; otherwise reviewers will see an unavailable payment button. The 3 free Pro runs remain fully functional regardless.

---

## 8. Post-approval checklist

- [ ] Paste the public Chrome Web Store URL into `docs/index.html` (`free-install-link`, optional hero CTA).
- [ ] Confirm the live privacy URL returns HTTP 200.
- [ ] Confirm the Polar checkout and Customer Portal links in `extension/config.js`.
- [ ] Test a real sandbox license purchase and activate/deactivate on two devices.
- [ ] Tag the first public release (`v1.0.0`) after the initial manual submission; subsequent releases are automated.
