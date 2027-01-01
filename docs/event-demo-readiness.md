# Runtime decision validity: technical demonstration

Scope: synthetic engineering demonstration. No real patients, real payer submission, customer deployment, or verified production readiness. The five-minute story focuses on approval becoming stale between authorization and execution, not a generic guardrail pitch.

## Reproduce after checks pass

Use Node 24.22.3, npm ci --ignore-scripts, npm test, npm run test:runtime-assurance, npm run lint, npm run build, npm run evaluate. Run npm run demo on the same machine and open http://127.0.0.1:4178. Never publish or tunnel the loopback server.

1. Open DD-001, inspect the source evidence, accept the document and open the denial.
2. Generate the local template letter and approve it. The original review handler binds the decision context.
3. In the local-only decision context experiment, change synthetic payer policy. Try simulated submission; expect STALE_APPROVAL and no submission. Refresh events.
4. Return to review, inspect the current context and explicitly approve again. Change only a display note. Simulate submission; expect success. Record a fictional outcome if desired.
5. Show src/lib/approval-context.js, src/lib/review.server.js, the blocked event and tests. Repeat from a fresh local process.

These are expected results, not a new measured run until CI and browser verification succeed. The local fixture injector deliberately modifies one synthetic record outside the normal handler to emulate changed upstream state. It is not included in the hosted route. The original connected app uses trusted auth middleware and conditional claim locking; live platform permissions and cross-record consistency are unverified.

## Evidence and release gates

| Check | Status at authoring |
| --- | --- |
| Prior SQLite lab | 17 recorded passing tests, HTTP smoke recorded; separate proof |
| New original workflow context and recovery tests | Authored; execution pending |
| Original app integration browser walkthrough | Pending |
| Live provider inference | Not run; local template remains |
| Agent Eval Proxy and Harness² | Existing mock/scripted experiments preserved; not newly connected to runtime outcomes |
| Connected deployment | Pending; see operations.md |

The v2 fingerprint intentionally invalidates previous unsubmitted approvals. Return to review and perform a new human decision rather than silently migrate an old hash. If the evidence quote no longer matches, reject and regenerate. Preserve prior approval events. A fingerprint detects change, not a signature, tamper-resistant log or external exactly-once guarantee. The claim lock applies to cooperating writers; platform behavior and mutations outside this lock need separate verification.

## Deployment

Do not expose the loopback demo as a public service. For a hosted portfolio demonstration use a separate, invite-only Base44 synthetic app. First confirm that the platform supports the existing TanStack Start/Cloudflare server runtime and app linkage. Do not use static SPA hosting as a substitute for authenticated server handlers. Review checked-in connector and scheduled workflow definitions; do not authorize them or run bulk deploy without review. Follow docs/operations.md for private synthetic seed preparation and verification of two sessions. Keep live Pulse disabled and paid model calls off until budget and provider permissions are explicitly approved. Verify actual server-side role enforcement, no direct app-user mutation, expiry, stale decision blocking, safe retry behavior, and persistent state before sharing a URL. Roll back via the hosting provider to a known verified revision if a check fails.

## Next work

P0: run regression and browser checks, record commit and results, rehearse local demo and submit event proposal. P1: isolated hosted synthetic demo, approved real model call, structured correlation of runtime verdicts with the existing proxy evaluation. Later: production tenancy, stronger provenance, distributed effect/reconciliation architecture and real domain expert feedback. No new frameworks or repositories.
