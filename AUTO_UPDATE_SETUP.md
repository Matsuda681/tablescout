# Automated Chrome Web Store releases (API v2)

TableScout's `.github/workflows/release.yml` tests, builds, uploads, and submits the extension to the Chrome Web Store whenever a `v*` tag is pushed. Secrets live only in GitHub Actions. Nothing sensitive is written to the repository.

The Chrome Web Store API **cannot create a new store item**. The TableScout item was created, published, and then temporarily unpublished on 2026-12-07 while the public trader address is being replaced. After the address update, re-publish it; after that, later versions can be uploaded by CI once the OAuth secrets below exist.

---

## 1. One-time prerequisites

1. Register as a Chrome Web Store developer (one-time $5 fee):
   https://chrome.google.com/webstore/devconsole
2. Create the TableScout item manually:
   - Upload `dist/tablescout-v1.0.0.zip`.
   - Complete the listing with `PUBLISH_READY.md` and `store-assets/`.
   - Submit it for review.
3. Collect two identifiers (already recorded for this listing):
   - **Publisher ID** — `0afc7900-5a77-4ea0-b1f2-8ae2cc643980`
   - **Item ID** — `jpjkhppfkghdmfdgoinigbjdnnbfnled` (also the extension ID once installed)
4. Keep the item in the same publisher account that owns the OAuth credentials.

---

## 2. Enable the Chrome Web Store API and create OAuth credentials

1. Open https://console.cloud.google.com/ and create/select a project (for example `tablescout-release`).
2. Go to **APIs & Services → Library**, search for **Chrome Web Store API**, and enable it.
3. Go to **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - App name: `TableScout Release`.
   - Add your Google account as a test user while in Testing mode.
   - Publish the consent screen when ready; the refresh token keeps working for the authorized account.
4. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application** (recommended for OAuth Playground) or **Desktop app**.
   - If using OAuth Playground, add `https://developers.google.com/oauthplayground` as an authorized redirect URI.
5. Save the **Client ID** and **Client secret**.

> The Chrome Web Store API cannot use a normal API key. It requires OAuth 2.0 with the `https://www.googleapis.com/auth/chromewebstore` scope.

---

## 3. Get a refresh token (OAuth 2.0 Playground)

1. Open https://developers.google.com/oauthplayground/
2. Click the gear icon, enable **Use your own OAuth credentials**, and paste your Client ID and Client secret.
3. In **Step 1**, scroll to the input box, enter this scope exactly, and click **Authorize APIs**:
   ```
   https://www.googleapis.com/auth/chromewebstore
   ```
4. Sign in with the account that owns the store item and approve access.
5. In **Step 2**, click **Exchange authorization code for tokens**.
6. Copy the **Refresh token** (not the short-lived access token).
7. Never commit or paste this token into an issue, chat, source file, or shell history shared with others.

### Alternative: local token exchange test

Set the variables in your own terminal only, then run a read-only status call. This command deliberately does not print the access token.

```bash
export CHROME_CLIENT_ID="..."
export CHROME_CLIENT_SECRET="..."
export CHROME_REFRESH_TOKEN="..."
export CHROME_PUBLISHER_ID="..."
export CHROME_ITEM_ID="..."

TOKEN=$(curl -fsS -X POST https://oauth2.googleapis.com/token \
  -d "client_id=$CHROME_CLIENT_ID" \
  -d "client_secret=$CHROME_CLIENT_SECRET" \
  -d "refresh_token=$CHROME_REFRESH_TOKEN" \
  -d "grant_type=refresh_token" | jq -r '.access_token')

curl -fsS -H "Authorization: Bearer $TOKEN" \
  "https://chromewebstore.googleapis.com/v2/publishers/$CHROME_PUBLISHER_ID/items/$CHROME_ITEM_ID:fetchStatus" | jq .
```

If this returns item status JSON, the credentials are valid.

---

## 4. Add GitHub Actions secrets

Using the GitHub CLI (from the repository root):

```bash
gh secret set CHROME_CLIENT_ID       --body "your-client-id"
gh secret set CHROME_CLIENT_SECRET   --body "your-client-secret"
gh secret set CHROME_REFRESH_TOKEN   --body "your-refresh-token"
gh secret set CHROME_PUBLISHER_ID    --body "your-publisher-id"
gh secret set CHROME_ITEM_ID         --body "your-item-id"
```

Or add them in **GitHub → Settings → Secrets and variables → Actions → New repository secret**.

Required names:

| Secret | Purpose |
|---|---|
| `CHROME_CLIENT_ID` | Google OAuth client ID |
| `CHROME_CLIENT_SECRET` | Google OAuth client secret |
| `CHROME_REFRESH_TOKEN` | Long-lived OAuth refresh token with `chromewebstore` scope |
| `CHROME_PUBLISHER_ID` | Chrome Web Store publisher ID |
| `CHROME_ITEM_ID` | Store item ID / extension ID |

If the secrets are missing, the workflow still runs tests and creates a GitHub Release with the ZIP and store images. The Chrome Web Store upload step is skipped with a warning instead of failing.

---

## 5. Release procedure

1. Update the version in `extension/manifest.json` (and `package.json` if desired):
   ```json
   { "version": "1.0.1" }
   ```
2. Run local checks:
   ```bash
   npm ci
   npx playwright install chromium
   npm run test:unit
   npm test
   npm run release
   ```
3. Commit and tag:
   ```bash
   git add -A
   git commit -m "Release v1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```
4. The **Release** workflow will:
   - install dependencies and Playwright Chromium;
   - run 42 unit checks and the full extension E2E suite under Xvfb;
   - build and CRC-verify `dist/tablescout-v1.0.1.zip`;
   - verify the tag matches the manifest version;
   - create a GitHub Release with the ZIP and `store-assets/*.png`;
   - exchange the OAuth refresh token for an access token;
   - upload with `POST https://chromewebstore.googleapis.com/upload/v2/publishers/{publisherId}/items/{itemId}:upload?uploadType=media`;
   - poll `GET .../v2/publishers/{publisherId}/items/{itemId}:fetchStatus` until the async upload succeeds;
   - submit with `POST https://chromewebstore.googleapis.com/v2/publishers/{publisherId}/items/{itemId}:publish` and `{"publishType":"DEFAULT_PUBLISH"}`.
5. Watch the run:
   ```bash
   gh run list --workflow release.yml
   gh run watch
   ```
6. Approval is still controlled by Google. A successful publish request means **submitted for review**, not instantly live. Check the Developer Dashboard for review status.

---

## 6. Notes and troubleshooting

- **Version must increase.** Chrome rejects a package whose manifest version is not newer than the currently published/submitted version.
- **Initial item creation is manual.** API v2 intentionally does not support creating new items or changing visibility.
- **403 / insufficient permissions.** The OAuth account must be a member of the publisher with permission to publish. Re-authorize with the `chromewebstore` scope if the consent screen was changed.
- **`invalid_grant` during token exchange.** The refresh token was revoked/expired or belongs to a different OAuth client. Generate a new one.
- **Upload returns `UPLOAD_IN_PROGRESS`.** The workflow polls `fetchStatus`; this is normal for larger packages.
- **`UPLOAD_FAILED`.** Check the workflow log and the Developer Dashboard. Common causes: malformed ZIP, manifest errors, version not increased, missing required icons, policy violations.
- **Review warnings.** Publishing uses `blockOnWarnings: false`. Inspect `warningInfo` in the publish response and the dashboard; address warnings before the next release.
- **Rollout percentages.** This workflow publishes to the default public channel at 100%. Use `deployInfos` in the publish body for a staged rollout.
- **Never print secrets.** The workflow masks the access token. Do not add `set -x` around token exchange or echo the refresh token.
- **Rotate credentials** immediately if a client secret or refresh token is exposed. Revoke the OAuth grant in your Google account and create new secrets.

---

## 7. Security model

- The repository contains no tokens, client secrets, refresh tokens, license keys, or API keys.
- `extension/config.js` holds only public values: Polar organization ID, checkout URL, portal URL, and API base.
- `.gitignore` excludes `.env*`, build output, test profiles, and local artifacts.
- GitHub Actions masks the OAuth access token and uses repository secrets.
- The Polar access token used by `scripts/polar-setup.mjs` is read from the environment only and is never written to disk.

---

## 8. What is already automated

- E2E: real Chromium + unpacked extension, detection, full-reload crawl, SPA crawl, CSV BOM, real XLSX binary, trial lock.
- Unit: Polar activate/403 fallback/validate/deactivate, 7-day offline grace, trial accounting, XLSX CRC/ZIP/XML, manifest and CSP compliance.
- Assets: icons, three 1280×800 screenshots, 440×280 promo tile.
- ZIP: deterministic build, manifest at root, CRC verification, no tests/docs/secrets.
- GitHub Pages: product site, privacy policy, public demo catalog.
- Store upload/publish: API v2 workflow above, once secrets and the initial item exist.
