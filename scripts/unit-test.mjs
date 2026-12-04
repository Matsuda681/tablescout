/**
 * Focused unit tests for TableScout's license client, trial accounting, XLSX
 * writer, and store-compliance constraints. Runs with plain Node (no browser).
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  activateLicenseWithPolar,
  validateLicenseWithPolar,
  deactivateLicenseWithPolar,
  isLicenseActive,
  licenseDaysLeft,
  loadLicense,
  saveLicense,
  consumeProTrial,
  refundProTrial,
  getTrialState,
  LICENSE_KEY,
  TRIAL_KEY,
  DAY_MS
} from "../extension/lib/license.js";
import { buildXlsx, crc32 } from "../extension/lib/xlsx-writer.js";

const ROOT = path.resolve(process.cwd());
let passed = 0;
let failed = 0;

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async get(keys) {
      if (typeof keys === "string") return { [keys]: map.get(keys) };
      if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, map.get(key)]));
      if (keys && typeof keys === "object") {
        return Object.fromEntries(
          Object.entries(keys).map(([key, fallback]) => [key, map.has(key) ? map.get(key) : fallback])
        );
      }
      return Object.fromEntries(map.entries());
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) map.set(key, value);
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) map.delete(key);
    }
  };
}

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body))
  };
}

const CONFIG = {
  POLAR_ORG_ID: "00000000-0000-4000-8000-000000000001",
  POLAR_API_BASE: "https://sandbox-api.polar.sh",
  POLAR_CHECKOUT_URL: "https://sandbox-api.polar.sh/checkout/abc",
  POLAR_PORTAL_URL: "https://sandbox.polar.sh/org/portal"
};

const licensePayload = {
  id: "11111111-1111-4111-8111-111111111111",
  organization_id: CONFIG.POLAR_ORG_ID,
  status: "granted",
  key: "TSCOUT-TEST-1234",
  limit_activations: 3,
  usage: 1,
  expires_at: null,
  customer: { email: "buyer@example.com" }
};

function testCrc32() {
  check("CRC32 vector", crc32(new TextEncoder().encode("123456789")) === 0xcbf43926);
}

function testXlsx() {
  const bytes = buildXlsx({
    sheetName: "My Data",
    headers: ["Name", "Price"],
    rows: [
      ["Aurora <Lamp>", "$49"],
      ["Cove & Co", "$39"]
    ]
  });
  const buffer = Buffer.from(bytes);
  check("XLSX zip signature", buffer.subarray(0, 4).toString("hex") === "504b0304");
  check("XLSX includes sheet path", buffer.includes(Buffer.from("xl/worksheets/sheet1.xml")));
  check("XLSX includes workbook", buffer.includes(Buffer.from("xl/workbook.xml")));
  check("XLSX escapes XML", buffer.includes(Buffer.from("Aurora &lt;Lamp&gt;")));
  check("XLSX sheet name sanitized", buffer.includes(Buffer.from('name="My Data"')));
}

async function testActivateFallback() {
  const storage = makeStorage();
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    if (url.endsWith("/activate")) return response(403, { error: "NotPermitted", detail: "Activations disabled" });
    if (url.endsWith("/validate")) return response(200, licensePayload);
    throw new Error("Unexpected URL");
  };
  const result = await activateLicenseWithPolar("TSCOUT-TEST-1234", { storage, fetchFn, config: CONFIG }, "Test device");
  check("403 activation falls back to validate", result.ok && result.mode === "validate-fallback", JSON.stringify(result));
  const stored = await loadLicense({ storage });
  check("fallback stores active license", stored?.status === "active" && stored.key === "TSCOUT-TEST-1234");
  check("fallback sends organization_id", calls[1].body.organization_id === CONFIG.POLAR_ORG_ID);
  check("fallback has no activation id", stored.activationId === "");
}

async function testActivateSuccess() {
  const storage = makeStorage();
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, options });
    return response(200, {
      id: "22222222-2222-4222-8222-222222222222",
      license_key_id: "33333333-3333-4333-8333-333333333333",
      label: "TableScout on Windows",
      license_key: licensePayload
    });
  };
  const result = await activateLicenseWithPolar("TSCOUT-TEST-1234", { storage, fetchFn, config: CONFIG }, "TableScout on Windows");
  check("activation succeeds", result.ok && result.mode === "activate");
  const stored = await loadLicense({ storage });
  check("activation id persisted", stored.activationId === "22222222-2222-4222-8222-222222222222");
  check("license stores customer email", stored.customerEmail === "buyer@example.com");
  check("license activation uses POST body label", calls[0].options.body.includes("TableScout on Windows"));
}

async function testValidateAndDeactivate() {
  const storage = makeStorage({
    [LICENSE_KEY]: {
      key: "TSCOUT-TEST-1234",
      activationId: "22222222-2222-4222-8222-222222222222",
      status: "active",
      lastSuccessAt: Date.now(),
      lastValidatedAt: Date.now() - DAY_MS - 1000,
      label: "TableScout on Windows"
    }
  });
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    if (url.endsWith("/validate")) return response(200, licensePayload);
    if (url.endsWith("/deactivate")) return response(204, "");
    throw new Error("Unexpected URL");
  };
  const validation = await validateLicenseWithPolar({ storage, fetchFn, config: CONFIG });
  check("validation succeeds", validation.ok && !validation.offline);
  check("validation includes activation_id", calls[0].body.activation_id === "22222222-2222-4222-8222-222222222222");
  check("validation refreshes lastSuccessAt", validation.state.lastValidatedAt > 0);

  const deactivated = await deactivateLicenseWithPolar({ storage, fetchFn, config: CONFIG });
  check("deactivation succeeds", deactivated.ok && deactivated.removed);
  check("deactivation sends activation_id", calls[1].body.activation_id === "22222222-2222-4222-8222-222222222222");
  check("deactivation clears local key", !(await loadLicense({ storage })));
}

async function testOfflineGrace() {
  const now = Date.now();
  const activeOffline = {
    key: "X",
    status: "offline",
    lastSuccessAt: now - 6 * DAY_MS,
    lastValidatedAt: now - 1 * DAY_MS
  };
  const expiredOffline = {
    key: "X",
    status: "offline",
    lastSuccessAt: now - 8 * DAY_MS,
    lastValidatedAt: now - 1 * DAY_MS
  };
  check("offline license active within 7 days", isLicenseActive(activeOffline, now));
  check("offline license locked after 7 days", !isLicenseActive(expiredOffline, now));
  check("offline days left is bounded", licenseDaysLeft(activeOffline, now) <= 7 && licenseDaysLeft(activeOffline, now) >= 1);
  check(
    "expired license overrides grace",
    !isLicenseActive({ ...activeOffline, expiresAt: new Date(now - 1000).toISOString() }, now)
  );

  const storage = makeStorage({
    [LICENSE_KEY]: {
      key: "TSCOUT-TEST-1234",
      activationId: "22222222-2222-4222-8222-222222222222",
      status: "active",
      lastSuccessAt: now - 6 * DAY_MS,
      lastValidatedAt: now - 2 * DAY_MS
    }
  });
  const fetchFn = async () => {
    throw new Error("offline");
  };
  const result = await validateLicenseWithPolar({ storage, fetchFn, config: CONFIG });
  check("network failure is non-destructive", result.ok && result.offline);
  const stored = await loadLicense({ storage });
  check("offline state keeps grace timestamp", stored.status === "offline" && isLicenseActive(stored));
}

async function testInvalidLicense() {
  const storage = makeStorage({
    [LICENSE_KEY]: {
      key: "TSCOUT-BAD",
      status: "active",
      lastSuccessAt: Date.now()
    }
  });
  const fetchFn = async () => response(404, { error: "ResourceNotFound", detail: "Not found" });
  const result = await validateLicenseWithPolar({ storage, fetchFn, config: CONFIG });
  check("404 marks license invalid", !result.ok && result.invalid);
  const stored = await loadLicense({ storage });
  check("invalid license no longer unlocks Pro", !isLicenseActive(stored));
}

async function testTrial() {
  const storage = makeStorage({
    [TRIAL_KEY]: { limit: 3, remaining: 3, used: 0, updatedAt: Date.now() }
  });
  const first = await consumeProTrial(null, { storage });
  const second = await consumeProTrial(null, { storage });
  const third = await consumeProTrial(null, { storage });
  const fourth = await consumeProTrial(null, { storage });
  check("three trial runs allowed", first.ok && second.ok && third.ok);
  check("fourth trial run blocked", !fourth.ok && fourth.reason === "trial-exhausted");
  const trial = await getTrialState({ storage });
  check("trial decrements to zero", trial.remaining === 0 && trial.used === 3);

  await refundProTrial(third, { storage });
  const refunded = await getTrialState({ storage });
  check("failed Pro action refunds trial", refunded.remaining === 1);

  const licensedResult = await consumeProTrial(
    { key: "X", status: "active", lastSuccessAt: Date.now() },
    { storage }
  );
  check("licensed users never consume trial", licensedResult.ok && licensedResult.licensed);
  check("licensed consumption leaves trial untouched", (await getTrialState({ storage })).remaining === 1);
}

async function testCompliance() {
  const extensionDir = path.join(ROOT, "extension");
  const manifest = JSON.parse(await readFile(path.join(extensionDir, "manifest.json"), "utf8"));
  check("manifest v3", manifest.manifest_version === 3);
  check("side panel declared", manifest.side_panel?.default_path === "sidepanel.html");
  check(
    "required permissions present",
    ["sidePanel", "activeTab", "storage", "scripting"].every((permission) => manifest.permissions.includes(permission))
  );
  check(
    "host permissions limited to Polar",
    manifest.host_permissions.every((url) => /^https:\/\/(sandbox-)?api\.polar\.sh\/\*$/.test(url)),
    JSON.stringify(manifest.host_permissions)
  );
  check(
    "no optional all-urls grant",
    !(manifest.optional_host_permissions || []).some((url) => url.includes("*://*/*"))
  );

  const files = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else files.push(full);
    }
  }
  await walk(extensionDir);

  const jsFiles = files.filter((file) => file.endsWith(".js"));
  const htmlFiles = files.filter((file) => file.endsWith(".html"));
  let badJs = [];
  for (const file of jsFiles) {
    const content = await readFile(file, "utf8");
    if (/\beval\s*\(/.test(content) || /\bnew\s+Function\s*\(/.test(content)) badJs.push(file);
    if (/https?:\/\/(cdn|unpkg|jsdelivr|cdnjs)/i.test(content)) badJs.push(`${file} (CDN)`);
  }
  check("no eval / Function / remote CDN code", badJs.length === 0, badJs.join(", "));

  let inline = [];
  for (const file of htmlFiles) {
    const html = await readFile(file, "utf8");
    if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) inline.push(file);
    if (/\son[a-z]+\s*=/i.test(html)) inline.push(`${file} (inline handler)`);
  }
  check("no inline scripts or inline event handlers", inline.length === 0, inline.join(", "));
  check("CSP locks scripts to self", /script-src 'self'/.test(manifest.content_security_policy.extension_pages));
}

try {
  testCrc32();
  testXlsx();
  await testActivateFallback();
  await testActivateSuccess();
  await testValidateAndDeactivate();
  await testOfflineGrace();
  await testInvalidLicense();
  await testTrial();
  await testCompliance();
} catch (error) {
  failed += 1;
  console.error("UNEXPECTED ERROR", error);
}

console.log(`\nUnit tests: ${passed} passed, ${failed} failed.`);
process.exitCode = failed ? 1 : 0;
