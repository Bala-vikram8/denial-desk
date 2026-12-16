# Restricted demonstration and recovery

## Boundaries

**Loopback.** The reproducible demo listens on 127.0.0.1 port 4178. It serves an in-memory Vite bundle, accepts a bounded JSON request from that exact origin with a same-site HTTP-only session cookie, and runs with one simulated reviewer. There is no external identity check. Every local process with access to the listener is inside this trust boundary. Keep it on a single operator's machine. Never tunnel or publish it. Restart resets documents, claims, approvals and audit events. It never contacts Pulse, a hosted database, a language model or a payer.

**Connected application.** The existing TanStack Start app uses Base44 authentication, server functions and entity policies. The document route requires sign-in. Only an assigned administrator can process a slot. Claim ownership is checked separately. Direct app-user writes are denied by policy design. The service client is privileged. The five original entities have shared synthetic read visibility. DocumentJob denies direct reads and writes. No new document tool is granted to MCP or the copilot. Verify effective permissions independently before any deployment.

**Files.** Only exact SHA-256 matches from the synthetic catalog are supported. PDF bytes come from a server-owned allowlist. Client selection sends a document ID. The server checks signature, trailer, catalog page count, size up to 10 MiB and exact hash. All approved files have one page. The catalog is the page-count authority. This is not a generic PDF scanner. Raw text and page images are never sent to an agent. Untrusted strings render as text, never HTML. Only a supported adjustment and matching reason can enter the workflow. The review page overlays normalized evidence on an original-page rendering, with the original PDF available to save.

## Connected setup, pending separate authorization

1. Use a disposable, restricted synthetic app and a private administrator account. Keep scheduled connectors, mail and submissions disabled. Never attach a real organization or patient data.
2. Review entity definitions, current SDK conditional update support, service role permissions, release size limits, account credits and retention settings before applying anything. The server bundle includes the small synthetic PDFs and page previews. Inspect compressed Worker size and request sizes on the selected plan. Private object storage would be preferable for a larger corpus.
3. Run `node scripts/prepare-seed.js` locally to generate payer rows and an example mapping in the ignored directory `.synthetic-seed/`. In an authorized sandbox only, provision those fictional payers once. Copy the mapping example to a private mapping file and supply the reviewer ID and the four actual payer IDs. These are record IDs, never tokens. Run `node scripts/prepare-seed.js .synthetic-seed/mapping.json` to prepare claim and job rows. This script performs no network writes.
4. Import into empty, reviewed tables using authorized administrative tooling. Check 4 payers, 18 claims and 19 offline slots, each assigned to that reviewer. Never use mock payer IDs as live record IDs or reimport over existing records. The SDK explicitly warns that concurrent upserts can duplicate records, so workers do not provision slots. The service refuses missing, duplicate or mismatched slots. Separate mode-specific rows would be needed for a controlled live pilot.
5. Verify access, upload restrictions, state transitions and recovery with two independent sessions as described in [Phase 2](phase-2-integrity.md). Confirm bulk operations and actual authentication behavior. Use the isolated harness for the December 2026 fixture clock. Connected deadlines use current UTC, so expired samples must remain blocked.
6. The existing connected model features have their own credit costs. Obtain explicit approval before any model calls, hosted changes, publication or pushes. The offline harness uses a template only.

## Pulse V2 gate

There is no client switch. The reviewed server policy in `src/lib/documents/assets.server.js` has an empty hash set and zero approved credits. A key alone does not enable usage. An authorized change must specify a unique hash set, a budget, separate job slots and a key stored using the platform secret manager. Only a server handler may read PULSE_API_KEY. Keep it out of VITE variables, recordings, shell history, error bodies and the repository.

Use TLS to api.runpulse.com. The adapter fixes the destination, rejects redirects and sends x-api-key plus Pulse-Version 2. Parse uses multipart PDF, model ultra-2, async and save false. Extract consumes the completed parse ID with a nullable Draft 7 schema and standard effort. Server handlers advance one stage per request. Successful submissions are checkpointed. The browser schedules subsequent requests and reload resumes from the persisted state. There is no independent background worker. Read the dependent Extract result before reading Parse. Resolve element or table-cell IDs, then check the text span and normalized polygon. Missing pages, warnings, unsupported values or uncorroborated citations prevent acceptance.

The client limits each request to 10 seconds, retries at most twice for permitted errors and respects short Retry-After instructions. Longer waits stop for operator review. Polling stops after 36 waiting steps or 180 seconds at the next advancement. There is no assumed provider idempotency key. A response naming an existing job resumes that ID. An ambiguous submission blocks further submission. The budget check is a static estimate for this configuration, not a real-time billing cap. Confirm organization spending controls separately. Saving off for Parse can still mean 24 hours of retention. It does not establish the same policy for Extract. Confirm both, including delete-on-read behavior and any logging, before a live call.

[Authentication](https://docs.runpulse.com/v2/authentication) · [Files](https://docs.runpulse.com/v2/files) · [Parse](https://docs.runpulse.com/v2/parse) · [Extract](https://docs.runpulse.com/v2/extract) · [Coordinates](https://docs.runpulse.com/v2/elements) · [Jobs](https://docs.runpulse.com/v2/jobs) · [Errors](https://docs.runpulse.com/v2/errors) · [Credits](https://docs.runpulse.com/v2/pricing) · [Plans](https://www.runpulse.com/pricing)

## Incident walkthrough

| Observation | Contain and diagnose | Recovery |
| --- | --- | --- |
| Parse POST timed out | Hold the slot. Correlate operation history, hash, timestamp, provider dashboard and request usage. | Resume only a confirmed existing ID through controlled recovery. With no conclusive record, keep it blocked and contact provider support. Never immediately repeat the POST. |
| Authentication or budget failure | Stop dispatch and check key scope, approved hashes and remaining allowance in private settings. | Rotate exposed credentials if necessary. Resume after approval and confirmation that no job exists. |
| Rate limit | Check Retry-After and throughput per organization. Check whether the response named a job. | Back off. Re-submit only when the provider explicitly confirms a retryable no-job rejection. |
| Expired result, failed page or missing citation | Keep the proposal outside the queue. Check the original page, element IDs, orientation, OCR and retention settings. | Dismiss unsupported proposals or prepare a new, separately authorized run. Never manufacture evidence. |
| Locked slot or incomplete acceptance | Pause that hash and claim. Match job history, operation ID, denial.document_hash, status and audit events. | Follow the [claim recovery checklist](phase-2-integrity.md). Complete verified missing effects only. Persist an administrative recovery record before releasing a matching lock. |
| Wrong association suspected | Suspend affected approvals and isolate related records. Compare payer, reference, dates, amounts and independently reviewed sources. | Require a new decision. Preserve the original event and avoid overwriting an authoritative claim. |

**Monitoring design.** Job history records actor, operation, timestamp and state. Claim logs record intent and completion. A connected operator should track oldest pending age, blocked or locked jobs, 401/402/429 counts, provider p50/p95 latency, request credits, missing pages, exception reasons and acceptance reversals. Page on unexpected spend, unauthorized successful writes or persistent locks. Log only opaque IDs and sanitized categories. There is no deployed monitoring service or automatic reconciliation in this demonstration.

## Deployment decisions

| Environment | Fit | Additional requirements |
| --- | --- | --- |
| Existing managed app | Smallest integration, existing auth and workflow | Verify deployed policies, network egress, conditional updates, quotas, asset size and failure handling. |
| Minimal independent cloud | Consider only for verified runtime or durability gaps | Authenticated JS service, private object storage, durable queue, transactional job table and outbox, managed secrets and monitoring. More components to secure and operate. |
| Enterprise isolated environment | Separate customer discovery and architecture | Agree tenancy, approved regions, IAM, encryption, contractual terms, retention, restricted service endpoints, connectivity, support and restore drills. A VPC, on-premises Pulse runtime and compliance certifications are outside this project. |

No infrastructure was provisioned. No live service-level objective was measured.
