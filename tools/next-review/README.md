# Synthetic Agent Eval Proxy pilot

This isolated evaluation tool is a supplement to the existing DenialDesk local evaluation lab. It does not modify application handlers, authorize actions, submit claims, or introduce a production dependency.

## Verify without external services

Use Node 22 or later:

    node --test tools/next-review/proxy-pilot.test.mjs

The six tests exercise endpoint restrictions, strict proposal checks, injected mock transport, failure handling, trace reconciliation and actual loopback HTTP against a mock server. No paid model requests are needed.

## Authorized synthetic model pilot

Only after approving an upstream provider, judge configuration and spending limits, start Agent Eval Proxy locally with its database and evaluation worker. Configure DD_PROXY_URL to the literal loopback chat-completions endpoint, DD_PROXY_KEY to a local secret and DD_PROXY_MODEL to an approved model. Create a private .local directory; do not commit credentials or pilot reports.

    node tools/next-review/proxy-pilot.mjs --authorized-synthetic-pilot .local/proxy-pilot.json

The client sends eight synthetic state/amount scenarios. It verifies the exact supported action and amount and records unique request and response identifiers. It neither writes application state nor supplies patient or claim records. The configured upstream can still incur costs.

Independently inspect the proxy database and export only the eight corresponding sanitized trace rows into a private JSON array. Map the real schema to run, responseId, status, evaluation, judge and score. Do not export messages or secrets.

    node tools/next-review/reconcile-pilot.mjs .local/proxy-pilot.json .local/proxy-traces.json

Reconciliation verifies supplied metadata, not its authenticity or judge calibration. The real model and judge have not been exercised in this change. Correlation support must be checked against the actual proxy version. Passing these checks would not establish customer value, production readiness or authorization.

## Scope and baseline

This branch ports three standalone scripts from the supplemental local review package into the older remote main baseline. The later local application revision and benchmark are not included. Keep the latest local engineering work intact; reconcile this branch with it before merging. The full project, hosted security, OCR portability, customer validation and comparative operational effectiveness require separate review. No production deployment or real healthcare transactions are authorized.
