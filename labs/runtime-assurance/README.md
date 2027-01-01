# DenialDesk Runtime Assurance Lab

A separate, runnable Node.js and SQLite prototype inspired by the existing DenialDesk approval workflow. Not a modification of the original React, TanStack Start or Base44 application. This local lab tests one synthetic claim and demonstrates a transactionally protected simulated effect. No real patient records, model inference, payer integration, genuine reviewer authentication, or production deployment.

## Run

Requires Node.js 22.16 or later with `node:sqlite` (tested on 22.16.0; experimental warning expected). No npm packages or API keys are required. From the repository root:

```sh
node --test labs/runtime-assurance/engine.test.mjs
node labs/runtime-assurance/server.mjs
```

Open http://127.0.0.1:4178/ locally. Do not run alongside the original demo on the same port; set PORT to override it. Keep the server bound to loopback. Use Reset synthetic lab to start over. The database is created beside the server; set DB_PATH to override it. Reset intentionally clears local synthetic state and audit history. Roles are scenario controls, not authentication.

## Try it

1. Ingest notice, generate template draft, approve.
2. Replace evidence, simulate submission. The gate reports STALE and effects remain zero.
3. Generate a fresh draft, approve, change the display note, simulate submission. The gate records one effect.
4. Repeat submission. Effects stay at one. Resolve to record a fictional outcome.
5. Restart the server to inspect durable state and journal.

## Design

The fixed notice is parsed deterministically; the draft is a template. The approval fingerprint is SHA-256 over an ordered, versioned array of material fields, including revisions of evidence, policy, draft and reviewer. It is not a signature. A SQLite BEGIN IMMEDIATE transaction contains the authoritative read, verdict, unique effect insert, state change and journal. The model is not a distributed transaction and cannot guarantee safety across independent remote systems. Revocation and expiry are simulated. The synthetic business date is fixed unless advanced by a scenario. The journal is not immutable. Database administrators and filesystem compromise are outside the threat model. The lab does not support arbitrary uploads or claim-specific payer policy decisions.

## Evidence

- `test-results.txt`: 17 passing Node tests, including eight competing OS processes for one simulated submission, a restart, and an injected rollback. The original engine, test, server and HTML files were transferred byte for byte from the local tested prototype, verified using Git blob hashes. A second local test run passed 17/17 on Node 22.16.0.
- `http-results.txt`: HTTP smoke test of serving the interface, stale approval, reapproval, irrelevant metadata, duplicate prevention, resolution and origin rejection.
- Browser automation: NOT VERIFIED; Chromium navigation to loopback was blocked by the execution environment. The HTTP interface passed, but no browser behavior is claimed independently verified.
- Original application regression suite: NOT VERIFIED in this environment. The new lab is deliberately separate from application code, framework routing and Base44 state.

## Existing evaluation integrations

The original [evaluation lab](../../docs/evaluation-lab.md) already runs the owner's Agent Eval Proxy and Google Research Harness² against pinned synthetic experiments. See the [runner](../../scripts/lab/run.js), [proxy stack](../../scripts/lab/local-stack.js), [Harness² experiment](../../scripts/lab/native/experiment.js), and [saved results](../../docs/lab-results.json). Those results record 10 reconciled traces with a mock model and judge, and 14 internal harness executions over two artificial ledgers using a scripted proposer. They are not new measurements of this SQLite lab.

Next integration gate: inspect all original mutation paths, preserve Base44 authorization and existing approval logic, establish supported conditional-write semantics, add genuine approved model inference, connect runtime outcomes to the existing evaluation runner and run original and new regression suites. Do not substitute this local SQLite design for connected platform guarantees.
