# Security Policy

## Reporting a vulnerability

Please report security issues **privately** through GitHub Security Advisories:

https://github.com/Matsuda681/tablescout/security/advisories/new

Do **not** open a public issue containing:

- extracted page content or customer data,
- license keys or activation IDs,
- Polar / Chrome Web Store / GitHub tokens or secrets,
- details that would let someone reproduce an attack before it is fixed.

If you are unsure whether something is sensitive, report it privately and redact the sensitive values.

## Scope

In scope:
- `extension/` source and the packaged Chrome extension;
- license activation, validation, offline grace and deactivation logic;
- local storage of scans, trial state and license state;
- ZIP build and GitHub Actions release workflow;
- publication site under `docs/`.

Out of scope:
- Polar.sh and Stripe account security (report to those providers);
- Chrome Web Store or Google account security;
- vulnerabilities in third-party sites whose data a user chooses to extract;
- social engineering of the publisher or customers.

## Supported versions

Security fixes are provided for the latest published `1.0.x` release and the current `main` branch. Older builds may not receive patches.

## Handling of secrets

This repository must never contain access tokens, OAuth client secrets, refresh tokens, license keys or customer data. Runtime configuration contains only public identifiers and URLs. Release credentials belong in GitHub Actions secrets or the maintainer's local environment.

## Privacy requests

Privacy / data-subject requests are handled through the support email published on the Chrome Web Store listing, not through public GitHub issues. See `docs/privacy-policy.html` for data flows and rights.

## Response

Reports are acknowledged on a best-effort basis. Please allow time for triage and a coordinated fix before public disclosure.
