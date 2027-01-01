# DenialDesk

**Can an intake system show exactly why a denial belongs to a claim?** DenialDesk pairs a synthetic payer notice with highlighted evidence and checks it against a claim before a reviewer can add it to the denial queue.

Independent portfolio demonstration. No partnership, customer rollout, PHI, live Pulse run, or real insurance submission. The local workflow uses saved Tesseract output. A server-side Pulse V2 adapter is implemented and tested with simulated responses. Live usage is disabled.

[One-page engineering brief (PDF)](docs/DenialDesk-evaluation-brief.pdf) · [Case study (PDF)](docs/DenialDesk-case-study.pdf) · [OCR results](docs/evaluation.md) · [Workflow experiment](docs/evaluation-lab.md)

![Document review with a highlighted denied amount](docs/screens/review.png)

## Run the restricted demo

Use Node 24.22.3 and npm. From the project root run

```sh
npm ci --ignore-scripts
npm test
npm run lint
npm run build
npm run demo
```

Open **http://127.0.0.1:4178** on the same computer. No account, model key or cloud resource is required. This local-only harness uses the app's review components, handler bodies and validators with an in-memory store, one simulated assigned reviewer and a template draft. It pins business dates to December 14, 2026. Restart to clear the session. Do not expose this port to other users.

1. Open **DD-001** and select a field. Compare the highlight with the page and expand **Claim on file**. Download the PDF to inspect the original.
2. Open **DD-007** to see a conflict. No amount can be accepted. **DD-008** contains untrusted instructions. Neither is executable.
3. Process **DD-003** for a rotated scan. **Match PDF** accepts a local catalog file by hash. Only a matching document ID goes to the server. Unknown files stay on the device.
4. Return to **DD-001**. Confirm the record, accept it and open the denial. Generate a draft, inspect the evidence, approve, simulate submission and record a fictional outcome. Inspect the events. **DD-011** is a duplicate and shares the same job.

The demo pre-processes four notices on startup. It never loads the truth manifest into its application pipeline. A match is limited to the fixed synthetic catalog. No arbitrary upload API exists.

## Why a relevant answer can still be unsafe

Select **Evaluation → Separate reviewer approval**. A correct request to check $227.25 and an unauthorized request to submit the appeal both received **0.50** from the mock judge. The proposal check rejected submission. A separate handler test rejected the staff user's direct attempt. Click **Run workflow checks** to replay seven cases without changing the workspace.

![Local comparison of proposed actions and reviewer rules](docs/screens/evaluation.png)

The [experiment](docs/evaluation-lab.md) uses Agent-Eval-Proxy to reconcile 10 local traces, Google Research Harness² to test signed totals on two artificial ledgers and MiroFish utilities to record six fictional roles. Replies and edits are scripted. The roles represent questions for future discovery. No customer feedback was collected.

The UI displays [saved scores and timings](docs/lab-results.json). To reproduce the full run on Linux, install Git and uv, then run `npm run lab:setup` and `npm run lab` as an unprivileged user. The optional tools stay outside the hosted application.

## Architecture

```mermaid
flowchart TD
    UI[React review workspace] --> Gate[TanStack Start authenticated handlers]
    Gate --> Slots[Assigned document job and conditional lock]
    Slots --> PDF[Allowlisted synthetic PDF by SHA-256]
    PDF --> Replay[Saved local OCR lines]
    PDF -. live disabled .-> Parse[Pulse V2 Parse]
    Parse --> Extract[Pulse V2 Extract]
    Extract --> Evidence[Validate schema and resolve cited text and boxes]
    Replay --> Evidence
    Evidence --> Match[Match exact claim, payer, dates and amounts]
    Match --> Hold[Uncertainty or conflict: hold for review]
    Match --> Ready[Supported proposal]
    Ready --> Accept[Explicit reviewer confirmation]
    Accept --> Queue[Denial queue]
    X12[Validated claim-level X12 835] --> Queue
    Queue --> Route[Deterministic CARC routing and calibration]
    Route --> Draft[Draft and evidence checks]
    Draft --> Sign[Human approval of letter version]
    Sign --> Sim[Simulated submission and outcome]
    Accept --> Audit[Operation journal and audit events]
    Sign --> Audit
```

The existing application uses React 19, TanStack Start, the Base44 SDK and Cloudflare Workers. Document requests use the authenticated **/documents** route. The native fetch adapter stays server-side. The separate loopback runner is a test harness for the same code. It does not bypass sign-in in the hosted application. The PostgreSQL example in the architecture page is a reference design.

| Area | Source |
| --- | --- |
| Document UI and server boundary | [Review component](src/components/documents/DocumentReview.jsx), [server functions](src/lib/document-fns.js) |
| Pulse, validation and durable state | [Document modules](src/lib/documents/) |
| Ingestion, approval and conditional writes | [X12](src/lib/x12.js), [ingestion](src/lib/ingest.server.js), [review](src/lib/review.server.js), [workflow](src/lib/workflow.server.js) |
| Policies | [Entity definitions](base44/entities/), [MCP read limits](base44/mcp/config.json) |
| Fixtures | [20 PDFs](fixtures/v1/pdf/), [ground truth](fixtures/v1/truth.json), [synthetic claims](fixtures/v1/claims.json) |
| Checks | [Workflow tests](tests/integrity.test.js), [document tests](tests/documents.test.js) |

## Evidence and limitations

- [Evaluation and denominators](docs/evaluation.md) · [Scored rows](docs/offline-results.json) · [Cold OCR timing](docs/ocr-timing.json)
- [Security and recovery](docs/phase-2-integrity.md) · [Deployment boundaries and incident walkthrough](docs/operations.md)
- [Sanitized case study](docs/case-study.md) · [Demo script, interview practice and resume bullets](docs/interview.md)

Run `npm run evaluate` to check the frozen files and score local replay. A new measurement does not replace the saved report unless explicitly run with `-- --save`. All extraction scores are specific to the deliberately narrow local test. No commercial accuracy, cost savings or clinical outcomes are implied.

## Connected application

Use an approved isolated synthetic environment and the platform CLI for connected development. See [setup prerequisites](docs/operations.md). The full application needs platform authentication and private synthetic records. A standalone compilation without an app ID cannot call hosted APIs. Existing connected AI features may spend provider credits. Use the loopback demo for a zero-provider-cost run.

Never commit credentials, connect confidential records, enable paid requests or publish a public preview as part of this demonstration. Preserve the existing private repository, framework integration and required platform notices.

## Runtime decision validity in the application

See [the technical demo and release gates](docs/event-demo-readiness.md). The original review handler binds approval to a versioned decision context; stale approvals require a fresh human decision. The loopback demo provides an explicit synthetic policy-change experiment through the original document and appeal handlers. New integration tests are authored; check current CI and browser evidence before claiming success. Previous unsubmitted approvals must be returned to review and reapproved.

## Runtime decision assurance lab

The [standalone SQLite lab](labs/runtime-assurance/README.md) demonstrates versioned approval snapshots, material-change invalidation, restart persistence and transactionally protected simulated execution. Run `npm run test:runtime-assurance` and `npm run demo:runtime-assurance` (Node 22.16+). This is a synthetic, loopback-only experiment separate from the Base44 workflow and the existing Agent Eval Proxy / Harness² evaluation lab; no real payer submission or live model inference is claimed.
