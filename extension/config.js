/*
 * TableScout public configuration.
 * Only public identifiers belong here. Never place API tokens or secrets in this file.
 * Phase 4 (scripts/polar-setup.mjs) rewrites the placeholders below with live values.
 */
globalThis.TABLESCOUT_CONFIG = Object.freeze({
  POLAR_ORG_ID: "YOUR_POLAR_ORG_ID",
  POLAR_CHECKOUT_URL: "YOUR_POLAR_CHECKOUT_URL",
  POLAR_PORTAL_URL: "YOUR_POLAR_PORTAL_URL",
  POLAR_API_BASE: "https://api.polar.sh",
  SUPPORT_URL: "https://github.com/Matsuda681/tablescout/issues",
  PRIVACY_URL: "https://matsuda681.github.io/tablescout/privacy-policy.html",
  PRODUCT_NAME: "TableScout Pro (Lifetime)"
});
