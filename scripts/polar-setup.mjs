/**
 * Provision TableScout Pro on Polar.sh.
 *
 * Required: POLAR_ACCESS_TOKEN in the environment (never passed on the command
 * line, never written to disk). Optional: POLAR_SANDBOX=true,
 * POLAR_ORG_SLUG, POLAR_ORG_ID.
 *
 * Creates (idempotently):
 *   - license_keys benefit with prefix TSCOUT, 3 activations, customer admin
 *   - $24 one-time product "TableScout Pro (Lifetime)"
 *   - attaches the benefit
 *   - persistent Stripe checkout link
 *   - writes the PUBLIC ids/urls to extension/config.js and dist/polar-setup-result.json
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const CONFIG_PATH = path.join(ROOT, "extension", "config.js");
const RESULT_PATH = path.join(ROOT, "dist", "polar-setup-result.json");
const TOKEN = process.env.POLAR_ACCESS_TOKEN || "";
const SANDBOX = /^(1|true|yes)$/i.test(process.env.POLAR_SANDBOX || "");
const API_BASE = (process.env.POLAR_API_BASE || (SANDBOX ? "https://sandbox-api.polar.sh" : "https://api.polar.sh")).replace(
  /\/+$/,
  ""
);
const PORTAL_BASE = (process.env.POLAR_PORTAL_BASE || (SANDBOX ? "https://sandbox.polar.sh" : "https://polar.sh")).replace(
  /\/+$/,
  ""
);
const DRY_RUN = process.argv.includes("--dry-run");
const API_VERSION = "2026-10";
const BENEFIT_DESCRIPTION = "TableScout Pro lifetime license";
const PRODUCT_NAME = "TableScout Pro (Lifetime)";
const PRODUCT_DESCRIPTION =
  "Unlimited auto-pagination and real .xlsx exports for TableScout. One-time payment, lifetime license, activate on up to 3 devices.";
const CHECKOUT_LABEL = "TableScout Pro Checkout";
const PRICE_AMOUNT = 2400;
const ORG_SCOPED_TOKEN = TOKEN.startsWith("polar_oat_");
const ORG_BODY = (organizationId) => (ORG_SCOPED_TOKEN ? {} : { organization_id: organizationId });
const ORG_QUERY = (organizationId) =>
  ORG_SCOPED_TOKEN ? "" : `&organization_id=${encodeURIComponent(organizationId)}`;

class PolarError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

function log(message) {
  console.log(message);
}

async function api(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Polar-Version": API_VERSION,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!response.ok) {
    const detail =
      json?.detail ||
      json?.error_description ||
      json?.error ||
      (Array.isArray(json?.detail) ? JSON.stringify(json.detail) : text.slice(0, 300)) ||
      response.statusText;
    throw new PolarError(
      `Polar ${options.method || "GET"} ${endpoint} failed (${response.status}): ${
        typeof detail === "string" ? detail : JSON.stringify(detail)
      }`,
      response.status,
      json
    );
  }
  return json;
}

async function resolveOrganization() {
  if (process.env.POLAR_ORG_ID) {
    log(`Using organization id from POLAR_ORG_ID: ${process.env.POLAR_ORG_ID}`);
    const organization = await api(`/v1/organizations/?limit=100`);
    const found = organization.items?.find((item) => item.id === process.env.POLAR_ORG_ID);
    if (!found) throw new Error("POLAR_ORG_ID is not visible to this token. Check the token's organization access.");
    return found;
  }
  const response = await api("/v1/organizations/?limit=100");
  const items = response.items || [];
  if (!items.length) throw new Error("No Polar organization is available for this token.");
  const slug = process.env.POLAR_ORG_SLUG;
  if (slug) {
    const match = items.find((item) => item.slug === slug);
    if (!match) throw new Error(`Organization slug "${slug}" was not found. Available: ${items.map((i) => i.slug).join(", ")}`);
    return match;
  }
  if (items.length > 1) {
    throw new Error(
      `This token can access ${items.length} organizations. Set POLAR_ORG_SLUG to one of: ${items
        .map((item) => item.slug)
        .join(", ")}`
    );
  }
  return items[0];
}

async function findBenefit(organizationId) {
  const response = await api(`/v1/benefits/?limit=100${ORG_QUERY(organizationId)}`);
  return (
    response.items?.find(
      (item) => item.type === "license_keys" && item.description === BENEFIT_DESCRIPTION && !item.is_deleted
    ) || null
  );
}

async function createBenefit(organizationId) {
  const payload = {
    type: "license_keys",
    description: BENEFIT_DESCRIPTION,
    ...ORG_BODY(organizationId),
    properties: {
      prefix: "TSCOUT",
      activations: {
        limit: 3,
        enable_customer_admin: true
      }
    }
  };
  if (DRY_RUN) {
    log("DRY RUN POST /v1/benefits/");
    log(JSON.stringify(payload, null, 2));
    return { id: "dry-run-benefit", ...payload };
  }
  return api("/v1/benefits/", { method: "POST", body: payload });
}

async function findProduct(organizationId) {
  const response = await api(`/v1/products/?limit=100${ORG_QUERY(organizationId)}`);
  return response.items?.find((item) => item.name === PRODUCT_NAME && !item.is_archived) || null;
}

async function createProduct(organizationId) {
  const payload = {
    name: PRODUCT_NAME,
    description: PRODUCT_DESCRIPTION,
    ...ORG_BODY(organizationId),
    visibility: "public",
    recurring_interval: null,
    prices: [
      {
        amount_type: "fixed",
        price_amount: PRICE_AMOUNT,
        price_currency: "usd"
      }
    ]
  };
  if (DRY_RUN) {
    log("DRY RUN POST /v1/products/");
    log(JSON.stringify(payload, null, 2));
    return { id: "dry-run-product", ...payload };
  }
  return api("/v1/products/", { method: "POST", body: payload });
}

async function attachBenefit(productId, benefitId) {
  if (DRY_RUN) {
    log(`DRY RUN POST /v1/products/${productId}/benefits`);
    return;
  }
  const product = await api(`/v1/products/${productId}`);
  const attached = (product.benefits || []).some((benefit) => benefit.id === benefitId);
  if (attached) {
    log("Benefit already attached to product.");
    return;
  }
  await api(`/v1/products/${productId}/benefits`, {
    method: "POST",
    body: { benefits: [benefitId] }
  });
  log("Attached license-key benefit to product.");
}

async function findCheckoutLink(organizationId, productId) {
  const response = await api(
    `/v1/checkout-links/?limit=100${ORG_QUERY(organizationId)}&product_id=${encodeURIComponent(productId)}`
  );
  return response.items?.find((item) => item.label === CHECKOUT_LABEL && item.url) || null;
}

async function createCheckoutLink(productId) {
  const payload = {
    payment_processor: "stripe",
    products: [productId],
    label: CHECKOUT_LABEL
  };
  if (DRY_RUN) {
    log("DRY RUN POST /v1/checkout-links/");
    log(JSON.stringify(payload, null, 2));
    return { id: "dry-run-checkout", ...payload, url: "https://dry-run.invalid/checkout" };
  }
  return api("/v1/checkout-links/", { method: "POST", body: payload });
}

async function updateConfig(values) {
  let content = await readFile(CONFIG_PATH, "utf8");
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp(`(${key}\\s*:\\s*")[^"]*(")`);
    if (!pattern.test(content)) throw new Error(`Could not find ${key} placeholder in extension/config.js`);
    content = content.replace(pattern, (_match, prefix, suffix) => `${prefix}${value}${suffix}`);
  }
  await writeFile(CONFIG_PATH, content, "utf8");
  log("Updated extension/config.js with public values only.");
}

async function updateDocsLinks(checkoutUrl, portalUrl) {
  const docsPath = path.join(ROOT, "docs", "index.html");
  let content;
  try {
    content = await readFile(docsPath, "utf8");
  } catch {
    return;
  }
  const replaceHref = (html, id, href) =>
    html.replace(new RegExp(`<a([^>]*\\bid="${id}"[^>]*)>`, "g"), (_match, attrs) => {
      const updated = attrs.replace(/\bhref="[^"]*"/, `href="${href}"`);
      return `<a${updated}>`;
    });
  for (const id of ["nav-buy-link", "hero-buy-link", "buy-link", "bottom-buy-link"]) {
    content = replaceHref(content, id, checkoutUrl);
  }
  content = replaceHref(content, "portal-link", portalUrl);
  await writeFile(docsPath, content, "utf8");
  log("Updated docs/index.html checkout and portal links.");
}

async function main() {
  if (DRY_RUN) {
    log(`Polar dry run · API ${API_BASE} · version ${API_VERSION}`);
    log("No network calls and no config writes will be made.");
  } else if (!TOKEN) {
    console.error("POLAR_ACCESS_TOKEN is not set.");
    console.error("");
    console.error("ONE STEP TO RESUME:");
    console.error('  Set POLAR_ACCESS_TOKEN in your shell/user environment (never in this repo), then run:');
    console.error("    npm run polar:setup");
    console.error("");
    console.error("Sandbox test: set POLAR_SANDBOX=true as well.");
    process.exitCode = 2;
    return;
  }

  let organization;
  let benefit;
  let product;
  let checkout;

  if (DRY_RUN) {
    organization = { id: "00000000-0000-4000-8000-000000000001", slug: "tablescout", name: "TableScout" };
  } else {
    organization = await resolveOrganization();
  }
  log(`Organization: ${organization.name} (${organization.slug}) · ${organization.id}`);

  if (DRY_RUN) {
    benefit = await createBenefit(organization.id);
    product = await createProduct(organization.id);
    log(`DRY RUN would attach benefit ${benefit.id} to product ${product.id}`);
    checkout = await createCheckoutLink(product.id);
    log("DRY RUN public config values:");
    log(
      JSON.stringify(
        {
          POLAR_ORG_ID: organization.id,
          POLAR_CHECKOUT_URL: checkout.url,
          POLAR_PORTAL_URL: `${PORTAL_BASE}/${organization.slug}/portal`,
          POLAR_API_BASE: API_BASE
        },
        null,
        2
      )
    );
    return;
  }

  benefit = await findBenefit(organization.id);
  if (benefit) {
    log(`Reusing license-key benefit ${benefit.id}`);
  } else {
    benefit = await createBenefit(organization.id);
    log(`Created license-key benefit ${benefit.id}`);
  }

  product = await findProduct(organization.id);
  if (product) {
    log(`Reusing product ${product.id}`);
  } else {
    product = await createProduct(organization.id);
    log(`Created product ${product.id}`);
  }

  await attachBenefit(product.id, benefit.id);

  checkout = await findCheckoutLink(organization.id, product.id);
  if (checkout) {
    log(`Reusing checkout link ${checkout.id}`);
  } else {
    checkout = await createCheckoutLink(product.id);
    log(`Created checkout link ${checkout.id}`);
  }

  const portalUrl =
    process.env.POLAR_PORTAL_URL || `${PORTAL_BASE}/${encodeURIComponent(organization.slug)}/portal`;
  const publicValues = {
    POLAR_ORG_ID: organization.id,
    POLAR_CHECKOUT_URL: checkout.url,
    POLAR_PORTAL_URL: portalUrl,
    POLAR_API_BASE: API_BASE
  };

  if (DRY_RUN) {
    log("DRY RUN public config values:");
    log(JSON.stringify(publicValues, null, 2));
    return;
  }

  for (const [key, value] of Object.entries(publicValues)) {
    if (!value || /dry-run\.invalid/.test(value)) throw new Error(`Refusing to write invalid ${key}`);
  }

  await updateConfig(publicValues);
  await updateDocsLinks(publicValues.POLAR_CHECKOUT_URL, publicValues.POLAR_PORTAL_URL);
  await mkdir(path.dirname(RESULT_PATH), { recursive: true });
  await writeFile(
    RESULT_PATH,
    JSON.stringify(
      {
        environment: SANDBOX ? "sandbox" : "production",
        organization: { id: organization.id, slug: organization.slug, name: organization.name },
        benefit: {
          id: benefit.id,
          type: "license_keys",
          prefix: "TSCOUT",
          activations_limit: 3,
          enable_customer_admin: true
        },
        product: {
          id: product.id,
          name: PRODUCT_NAME,
          price_amount: PRICE_AMOUNT,
          amount_type: "fixed",
          currency: "usd"
        },
        checkout_link: { id: checkout.id, url: checkout.url, label: CHECKOUT_LABEL },
        portal_url: portalUrl,
        api_base: API_BASE,
        configured_at: new Date().toISOString()
      },
      null,
      2
    ),
    "utf8"
  );
  log(`Wrote public setup result to ${path.relative(ROOT, RESULT_PATH)}`);
  log("");
  log("DONE. Public values:");
  log(JSON.stringify(publicValues, null, 2));
}

main().catch((error) => {
  console.error("POLAR SETUP FAILED:", error?.message || error);
  if (error instanceof PolarError && error.status === 401) {
    console.error("The token was rejected. Check that it is a valid Polar access token for the chosen environment.");
  }
  if (error instanceof PolarError && error.status === 403) {
    console.error("The token lacks one of: organizations:read, benefits:write, products:write, checkout_links:write.");
  }
  process.exitCode = 1;
});
