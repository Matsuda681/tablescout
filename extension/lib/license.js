/*
 * TableScout license client for Polar.sh's public Customer Portal API.
 *
 * The public license-key endpoints require no Bearer token. The license key is
 * stored only in chrome.storage.local on this device and is sent only to the
 * configured Polar API origin when the user activates, validates, or
 * deactivates a device.
 */

export const LICENSE_KEY = "tablescout.license";
export const TRIAL_KEY = "tablescout.trial";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const OFFLINE_GRACE_MS = 7 * DAY_MS;
export const TRIAL_LIMIT = 3;

const DEFAULT_CONFIG = {
  POLAR_ORG_ID: "",
  POLAR_API_BASE: "https://api.polar.sh",
  POLAR_CHECKOUT_URL: "",
  POLAR_PORTAL_URL: ""
};

function resolveDeps(deps = {}) {
  const storage = deps.storage || (globalThis.chrome?.storage?.local ?? null);
  const fetchFn = deps.fetchFn || globalThis.fetch?.bind(globalThis);
  const config = deps.config || globalThis.TABLESCOUT_CONFIG || DEFAULT_CONFIG;
  if (!storage) throw new Error("chrome.storage.local is unavailable.");
  if (!fetchFn) throw new Error("Network access is unavailable.");
  return { storage, fetchFn, config };
}

function isPlaceholder(value) {
  return !value || /^YOUR_/i.test(String(value).trim()) || /example\.com/i.test(String(value));
}

export function isBillingConfigured(config = globalThis.TABLESCOUT_CONFIG || DEFAULT_CONFIG) {
  return Boolean(config && !isPlaceholder(config.POLAR_ORG_ID) && !isPlaceholder(config.POLAR_API_BASE));
}

function apiBase(config) {
  return String(config.POLAR_API_BASE || "https://api.polar.sh").replace(/\/+$/, "");
}

async function requestJson(url, body, fetchFn, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store"
    });
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { response, json, text };
  } finally {
    clearTimeout(timer);
  }
}

function apiError(result) {
  const detail = result?.json?.detail || result?.json?.error || result?.text || "";
  const status = result?.response?.status || 0;
  if (status === 404) return "This license key was not found, is revoked, or has expired.";
  if (status === 403) return "This license key cannot be activated. It may have reached its device limit.";
  if (status === 422) return "The license key format was rejected. Check the key and try again.";
  if (status >= 500) return "Polar is temporarily unavailable. Please try again in a moment.";
  return detail ? String(detail).slice(0, 240) : `License request failed (HTTP ${status || "network error"}).`;
}

export function normalizeLicenseState(raw) {
  if (!raw || typeof raw !== "object") return null;
  return {
    key: String(raw.key || ""),
    activationId: raw.activationId ? String(raw.activationId) : "",
    status: ["active", "offline", "invalid", "revoked"].includes(raw.status) ? raw.status : "active",
    label: String(raw.label || ""),
    activatedAt: Number(raw.activatedAt || 0),
    lastValidatedAt: Number(raw.lastValidatedAt || 0),
    lastSuccessAt: Number(raw.lastSuccessAt || 0),
    lastError: raw.lastError ? String(raw.lastError) : "",
    expiresAt: raw.expiresAt ? String(raw.expiresAt) : "",
    limitActivations: raw.limitActivations == null ? null : Number(raw.limitActivations),
    usage: raw.usage == null ? null : Number(raw.usage),
    customerEmail: raw.customerEmail ? String(raw.customerEmail) : "",
    licenseKeyId: raw.licenseKeyId ? String(raw.licenseKeyId) : ""
  };
}

function stateFromLicenseKey(license, previous = {}) {
  const now = Date.now();
  return {
    key: String(previous.key || license?.key || ""),
    activationId: String(previous.activationId || ""),
    status: "active",
    label: String(previous.label || ""),
    activatedAt: previous.activatedAt || now,
    lastValidatedAt: now,
    lastSuccessAt: now,
    lastError: "",
    expiresAt: license?.expires_at ? String(license.expires_at) : "",
    limitActivations: license?.limit_activations == null ? null : Number(license.limit_activations),
    usage: license?.usage == null ? null : Number(license.usage),
    customerEmail: license?.customer?.email ? String(license.customer.email) : "",
    licenseKeyId: license?.id ? String(license.id) : ""
  };
}

export async function loadLicense(deps = {}) {
  const { storage } = resolveDeps(deps);
  const result = await storage.get(LICENSE_KEY);
  return normalizeLicenseState(result[LICENSE_KEY]);
}

export async function saveLicense(state, deps = {}) {
  const { storage } = resolveDeps(deps);
  await storage.set({ [LICENSE_KEY]: state });
  return state;
}

export async function clearLicense(deps = {}) {
  const { storage } = resolveDeps(deps);
  await storage.remove(LICENSE_KEY);
}

/**
 * True when Pro features should be unlocked.
 * Offline/network failures keep access for 7 days after the last successful
 * validation; a license with a past expires_at never unlocks.
 */
export function isLicenseActive(state, now = Date.now()) {
  if (!state || !state.key) return false;
  if (state.status === "invalid" || state.status === "revoked") return false;
  if (state.expiresAt) {
    const expiry = Date.parse(state.expiresAt);
    if (Number.isFinite(expiry) && expiry <= now) return false;
  }
  const lastSuccess = state.lastSuccessAt || state.lastValidatedAt;
  if (!lastSuccess) return false;
  return now - lastSuccess <= OFFLINE_GRACE_MS;
}

export function licenseDaysLeft(state, now = Date.now()) {
  const lastSuccess = state?.lastSuccessAt || state?.lastValidatedAt;
  if (!lastSuccess) return 0;
  return Math.max(0, Math.ceil((OFFLINE_GRACE_MS - (now - lastSuccess)) / DAY_MS));
}

/**
 * Activate a key. If the benefit has device activations disabled Polar returns
 * 403; in that case we transparently fall back to /validate, which is the
 * correct path for non-activation license keys.
 */
export async function activateLicenseWithPolar(key, deps = {}, label = "") {
  const { fetchFn, config } = resolveDeps(deps);
  if (!isBillingConfigured(config)) {
    throw new Error("License activation is not configured in this build yet.");
  }
  const cleanKey = String(key || "").trim();
  if (!cleanKey) throw new Error("Enter your license key first.");
  const organizationId = String(config.POLAR_ORG_ID);
  const base = apiBase(config);
  const deviceLabel = label || deviceLabelValue();

  const activation = await requestJson(
    `${base}/v1/customer-portal/license-keys/activate`,
    { key: cleanKey, organization_id: organizationId, label: deviceLabel },
    fetchFn
  );

  if (activation.response.ok) {
    const data = activation.json || {};
    const license = data.license_key || {};
    const state = stateFromLicenseKey({ ...license, key: cleanKey }, {
      key: cleanKey,
      activationId: data.id || "",
      label: data.label || deviceLabel,
      activatedAt: Date.now()
    });
    state.activationId = data.id ? String(data.id) : "";
    state.label = data.label || deviceLabel;
    await saveLicense(state, deps);
    return { ok: true, state, mode: "activate" };
  }

  if (activation.response.status === 403) {
    const validation = await requestJson(
      `${base}/v1/customer-portal/license-keys/validate`,
      { key: cleanKey, organization_id: organizationId },
      fetchFn
    );
    if (validation.response.ok && validation.json) {
      const state = stateFromLicenseKey({ ...validation.json, key: cleanKey }, {
        key: cleanKey,
        activationId: "",
        label: deviceLabel,
        activatedAt: Date.now()
      });
      state.activationId = "";
      await saveLicense(state, deps);
      return { ok: true, state, mode: "validate-fallback" };
    }
    return { ok: false, error: apiError(validation) };
  }

  return { ok: false, error: apiError(activation) };
}

/**
 * Validate an existing activation. Network errors and 5xx responses are
 * non-destructive: the 7-day offline grace period keeps Pro unlocked.
 */
export async function validateLicenseWithPolar(deps = {}) {
  const { fetchFn, config } = resolveDeps(deps);
  const stored = await loadLicense(deps);
  if (!stored || !stored.key) return { ok: false, error: "No license key is stored.", state: null };
  if (!isBillingConfigured(config)) {
    return { ok: false, error: "License validation is not configured in this build.", state: stored };
  }

  const base = apiBase(config);
  const body = {
    key: stored.key,
    organization_id: String(config.POLAR_ORG_ID)
  };
  if (stored.activationId) body.activation_id = stored.activationId;

  let result;
  try {
    result = await requestJson(`${base}/v1/customer-portal/license-keys/validate`, body, fetchFn);
  } catch (error) {
    const offline = {
      ...stored,
      status: "offline",
      lastError: error?.name === "AbortError" ? "Validation timed out." : "Network unavailable.",
      lastValidatedAt: Date.now()
    };
    await saveLicense(offline, deps);
    return { ok: true, offline: true, state: offline, error: offline.lastError };
  }

  if (result.response.ok && result.json) {
    const next = stateFromLicenseKey({ ...result.json, key: stored.key }, stored);
    next.activationId = stored.activationId;
    next.label = stored.label;
    next.expiresAt = result.json.expires_at ? String(result.json.expires_at) : stored.expiresAt;
    await saveLicense(next, deps);
    return { ok: true, state: next, mode: "validate" };
  }

  if (result.response.status === 404) {
    const invalid = {
      ...stored,
      status: "invalid",
      lastError: apiError(result),
      lastValidatedAt: Date.now()
    };
    await saveLicense(invalid, deps);
    return { ok: false, invalid: true, error: invalid.lastError, state: invalid };
  }

  if (result.response.status >= 500) {
    const offline = {
      ...stored,
      status: "offline",
      lastError: apiError(result),
      lastValidatedAt: Date.now()
    };
    await saveLicense(offline, deps);
    return { ok: true, offline: true, state: offline, error: offline.lastError };
  }

  return { ok: false, error: apiError(result), state: stored };
}

/**
 * Silent revalidation at most once every 24 hours.
 * Returns the freshest local state; never throws for network problems.
 */
export async function maybeRevalidate(deps = {}, force = false) {
  const stored = await loadLicense(deps);
  if (!stored || !stored.key) return { state: null, skipped: true };
  const last = stored.lastValidatedAt || 0;
  if (!force && Date.now() - last < DAY_MS) return { state: stored, skipped: true };
  try {
    return await validateLicenseWithPolar(deps);
  } catch (error) {
    return { state: stored, error: error?.message || "Validation failed.", offline: true };
  }
}

/**
 * Release this device's activation slot. On success the local key is removed.
 * Network failures keep the key so the user can retry; a 404 means the slot no
 * longer exists, so removing it locally is correct.
 */
export async function deactivateLicenseWithPolar(deps = {}) {
  const { fetchFn, config } = resolveDeps(deps);
  const stored = await loadLicense(deps);
  if (!stored || !stored.key) return { ok: true, removed: true };
  if (!isBillingConfigured(config)) throw new Error("License deactivation is not configured in this build.");
  if (!stored.activationId) {
    await clearLicense(deps);
    return { ok: true, removed: true, localOnly: true };
  }

  const base = apiBase(config);
  let result;
  try {
    result = await requestJson(
      `${base}/v1/customer-portal/license-keys/deactivate`,
      {
        key: stored.key,
        organization_id: String(config.POLAR_ORG_ID),
        activation_id: stored.activationId
      },
      fetchFn
    );
  } catch (error) {
    return {
      ok: false,
      error:
        error?.name === "AbortError"
          ? "Deactivation timed out. Your device is still activated; try again."
          : "Network unavailable. Your device is still activated; try again."
    };
  }

  if (result.response.ok || result.response.status === 404) {
    await clearLicense(deps);
    return { ok: true, removed: true };
  }
  return { ok: false, error: apiError(result) };
}

export function deviceLabelValue() {
  const platform =
    globalThis.navigator?.userAgentData?.platform ||
    globalThis.navigator?.platform ||
    "Chrome";
  return `TableScout on ${platform}`.slice(0, 80);
}

export function maskLicenseKey(key) {
  const value = String(key || "");
  if (value.length <= 8) return value ? "••••" : "";
  return `${value.slice(0, 4)}••••••••${value.slice(-4)}`;
}

/* ------------------------------ Free trial ------------------------------ */

export function normalizeTrial(raw) {
  if (!raw || typeof raw !== "object") {
    return { limit: TRIAL_LIMIT, remaining: TRIAL_LIMIT, used: 0, updatedAt: 0 };
  }
  const limit = Number.isFinite(Number(raw.limit)) ? Number(raw.limit) : TRIAL_LIMIT;
  let remaining = Number.isFinite(Number(raw.remaining)) ? Number(raw.remaining) : limit;
  remaining = Math.max(0, Math.min(limit, Math.floor(remaining)));
  return {
    limit,
    remaining,
    used: limit - remaining,
    updatedAt: Number(raw.updatedAt || 0)
  };
}

export async function getTrialState(deps = {}) {
  const { storage } = resolveDeps(deps);
  const result = await storage.get(TRIAL_KEY);
  return normalizeTrial(result[TRIAL_KEY]);
}

/**
 * Consume one Pro trial run. Licensed users never consume trial credits.
 * @returns {{ok:boolean, licensed:boolean, trial:object, reason?:string}}
 */
export async function consumeProTrial(licenseState, deps = {}) {
  const { storage } = resolveDeps(deps);
  if (isLicenseActive(licenseState)) {
    return { ok: true, licensed: true, trial: await getTrialState(deps) };
  }
  const trial = await getTrialState(deps);
  if (trial.remaining <= 0) {
    return { ok: false, licensed: false, trial, reason: "trial-exhausted" };
  }
  const next = {
    ...trial,
    remaining: trial.remaining - 1,
    used: trial.used + 1,
    updatedAt: Date.now()
  };
  await storage.set({ [TRIAL_KEY]: next });
  return { ok: true, licensed: false, trial: normalizeTrial(next) };
}

export async function refundProTrial(action, deps = {}) {
  const { storage } = resolveDeps(deps);
  if (!action || action.licensed) return;
  const trial = await getTrialState(deps);
  if (trial.remaining >= trial.limit) return;
  const next = {
    ...trial,
    remaining: Math.min(trial.limit, trial.remaining + 1),
    used: Math.max(0, trial.used - 1),
    updatedAt: Date.now()
  };
  await storage.set({ [TRIAL_KEY]: next });
}

export async function ensureDefaults(deps = {}) {
  const { storage } = resolveDeps(deps);
  const result = await storage.get([TRIAL_KEY, LICENSE_KEY]);
  const updates = {};
  if (!result[TRIAL_KEY]) {
    updates[TRIAL_KEY] = { limit: TRIAL_LIMIT, remaining: TRIAL_LIMIT, used: 0, updatedAt: Date.now() };
  }
  if (Object.keys(updates).length) await storage.set(updates);
  return {
    trial: normalizeTrial(updates[TRIAL_KEY] || result[TRIAL_KEY]),
    license: normalizeLicenseState(result[LICENSE_KEY])
  };
}
