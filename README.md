# DenialDesk

A deterministic denial management console for a 10 to 25 provider medical group: X12 835 remittance intake, CARC routing, calibrated expected value, and appeal letters that are machine-verified word for word before a human signs them.

The demo runs entirely on synthetic data. There is no PHI in this repository.

---

## Contents

1. [The problem](#1-the-problem)
2. [What the console does](#2-what-the-console-does)
3. [Stack and local run](#3-stack-and-local-run)
4. [Data model](#4-data-model)
5. [Module 1: relational integrity and the appeal guardrail](#5-module-1-relational-integrity-and-the-appeal-guardrail)
6. [Module 2: deterministic intake and calibrated triage](#6-module-2-deterministic-intake-and-calibrated-triage)
7. [Module 3: grounding verification](#7-module-3-grounding-verification)
8. [What the model is allowed to do](#8-what-the-model-is-allowed-to-do)
9. [Security posture](#9-security-posture)
10. [Audit semantics](#10-audit-semantics)
11. [The 5-assertion self test](#11-the-5-assertion-self-test)
12. [Scheduled automation](#12-scheduled-automation)
13. [Repository map](#13-repository-map)
14. [Releasing](#14-releasing)
15. [Sources](#15-sources)

---

## 1. The problem

US providers lose more than **$260 billion a year** to insurance denials, and a large share of that loss is administrative rather than clinical. The numbers that shaped this build:

| Fact | Figure | Source |
| --- | --- | --- |
| Annual revenue lost to insurance denials | $260B+ | [Bessemer Venture Partners](https://www.bvp.com/news/amperos-tackling-healthcares-260b-denial-management-problem) |
| Industry figure cited by Amperos Health | ~$262B/yr denied; >$26B/yr spent recovering denials | [Fierce Healthcare, Apr 2026](https://www.fiercehealthcare.com/ai-and-machine-learning/amperos-health-secures-16m-series-funding-announces-industrys-new-first-ai) |
| Amperos Health Series A | $16M led by Bessemer, $21M raised to date | [Amperos announcement](https://www.amperos.com/blog/series-a-announcement) |
| Initial denial rate, 2024 | ~12% of claims denied on first submission | [Kodiak Solutions data, via Fierce Healthcare](https://www.fiercehealthcare.com/ai-and-machine-learning/amperos-health-secures-16m-series-funding-announces-industrys-new-first-ai) |
| Denial root causes | Authorization denied 30%, registration and eligibility 24%, missing or invalid claim data 16%, medical documentation requested 12% | [Optum / Change Healthcare 2024 Revenue Cycle Denials Index](https://marketplace.optum.com/content/dam/change-healthcare/marketplace-assets/outcomes-and-insights/2024-denials-index.pdf) |
| Recoverability split | 40% nonrecoverable, 21% recoverable | [Same index](https://marketplace.optum.com/content/dam/change-healthcare/marketplace-assets/outcomes-and-insights/2024-denials-index.pdf) |
| Cost to rework one denial | ~$25 per claim for practices, ~$181 for hospitals | [Journal of AHIMA](https://journal.ahima.org/page/claims-denials-a-step-by-step-approach-to-resolution) |
| Denials never resubmitted | as many as 60% of returned claims | [Journal of AHIMA](https://journal.ahima.org/page/claims-denials-a-step-by-step-approach-to-resolution) |
| Avoidable spend on denials | ~12% of claims rejected, ~$25B avoidable | [HFMA Vitalic Health](https://www.hfma.org/vitalichealth/hfmas-vitalic-health-to-gather-more-than-50-payers-providers-and-tech-leaders-to-address-rising-claim-denials/) |
| Administrative waste in US healthcare | ~$265B simplification opportunity; $12 to $19 per claim transaction cost across 9B+ claims a year | [McKinsey](https://www.mckinsey.com/industries/healthcare/our-insights/administrative-simplification-how-to-save-a-quarter-trillion-dollars-in-us-healthcare) |
| Automated payer denials as an operating-model problem | Denial automation needs an integrated revenue cycle response, not a workaround | [RSM US](https://www.rsmus.com/insights/industries/health-care/strategically-addressing-payer-automated-denials-with-robust-revenue-cycle-efforts) |
| AI in the revenue cycle | Moving from point solutions to enterprise value | [PwC Health Industries](https://www.pwc.com/us/en/industries/health-industries/library/revenue-cycle-ai.html) |
| Vendor claim on AI and denials | AI can reduce claim denials by up to 30% (vendor-published, not peer reviewed) | [JanBask](https://www.janbask.com/blog/how-ai-reduces-healthcare-claim-denials/) |
| Synthetic data | Open-source synthetic patient generator, HL7 FHIR output | [Synthea (MITRE)](https://github.com/synthetichealth/synthea) |

Three consequences drive the architecture:

1. **Most denials are decided before the claim leaves the building.** Authorization and claim-data defects are 46% of root causes, so the console scrubs before submission instead of only reacting afterwards.
2. **Only part of a denial is worth money.** With 40% nonrecoverable, a queue sorted by dollar value rather than by date is the difference between working the right 20 claims and working all of them.
3. **Appeals win on evidence, not prose.** A letter that cites something not in the chart is worse than no letter, so generation is gated on deterministic verification.

---

## 2. What the console does

| Screen | Route | What it does |
| --- | --- | --- |
| Case study | `/` | The public write-up: problem, market validation, workflow, module specifications, live self test |
| Payer intelligence | `/dashboard` | Denial rate, at-risk dollars, reason mix, payer table, drill-down into filtered queues |
| Pre-submission scrub | `/scrub` | Claim-level denial risk before submission, flags and fixes, accept-fixes path |
| Denial queue | `/denials` | Every denial with routing class, calibrated win probability, expected value, deadline risk |
| Denial detail | `/denials/:denialId` | Raw X12 CLP segment, calibration breakdown, correct-and-resubmit, appeal panel, grounding gate, audit timeline |
| Appeals | `/appeals` | Draft, review, submission and outcome, with the Module 3 grounding column |
| Claims | `/claims`, `/claims/:claimId` | Claim register and claim detail |
| Audit copilot | `/copilot` | Read-only agent chat over the app's own payer, claim, denial, appeal and log records |
| Connect | `/connect` | How to point an AI client at this app's MCP server |

---

## 3. Stack and local run

- **Frontend and server:** TanStack Start (React 19, JavaScript), file-based routes, server functions, server routes, Tailwind CSS.
- **Backend:** Base44 entities with row-level security, server functions, scheduled workflows, an in-app agent, an MCP server.
- **Hosting:** Base44 on Cloudflare Workers.

```bash
npm ci
base44 login   # one time per machine
base44 link    # one time per clone
base44 dev     # local backend + app
```

```bash
npm run build    # -> dist/client + dist/server
base44 deploy    # or Publish in the builder
```

Publishing is what makes the MCP server and the scheduled workflows live.

---

## 4. Data model

| Entity | Purpose | Key invariants |
| --- | --- | --- |
| `Payer` | Contract terms, filing limits, policy language | `name` non-empty; `timely_filing_days` > 0; `contract_terms` JSON |
| `Claim` | The billed claim | `total_charged` >= 0; `total_allowed` between 0 and `total_charged`; canonical `claim_status` |
| `Denial` | One CARC-level adjustment against a claim | `at_risk_amount` >= 0 and <= claim charge; `win_probability` 0 to 95; canonical `denial_status` plus routing and calibration |
| `Appeal` | Draft, review and resolution of one denial | `clinical_evidence_quote` non-empty; `ai_draft_text` verbatim and never overwritten; `appeal_status`; `grounding_status` |
| `ActivityLog` | Append-only audit trail | Every transition, actor, payload; no deletes |

Two status vocabularies are stored side by side on purpose: a canonical lifecycle (`claim_status`, `denial_status`, `appeal_status`) that the guardrails read, and an operational stage (`status`) that the console filters on. `src/lib/module1.js` maps one to the other so a stage change cannot produce an illegal lifecycle state.

---

## 5. Module 1: relational integrity and the appeal guardrail

The PostgreSQL schema the app's constraints mirror lives in `src/lib/module1Ddl.js`, and is rendered on the case study page.

**Schema level**

- `REFERENCES ... ON DELETE RESTRICT` on every parent link: payer to claim, claim to evidence, claim to denial, denial to appeal. A parent with children cannot be deleted.
- `CHECK` constraints on money and state: `total_allowed <= total_charged`, `at_risk_amount >= 0`, enumerated lifecycle statuses, `timely_filing_days > 0`.
- `ai_draft_text` and `verified_quote` are `NOT NULL` with a trimmed-length check, so an empty draft or empty evidence cannot be stored.

**Trigger level** (`trg_validate_appeal`, BEFORE INSERT OR UPDATE on `appeals`)

1. The claim is `WRITTEN_OFF` or `PAID`: reject.
2. `CURRENT_DATE` is past `denial_date + payer.timely_filing_days`: reject.
3. The evidence row belongs to a different claim than the denial: reject.

At runtime the same three rules run in `validateAppealSubmission` (`src/lib/module1.server.js`) before any appeal row is created or approved, so the console and the schema enforce one rule set.

### Why `BLOCKED_INVALID_APPEAL` commits in its own transaction

This is the part most guardrail designs get wrong.

`RAISE EXCEPTION` in PostgreSQL aborts the **entire transaction**. If the trigger, or anything else in the same transaction, tried to `INSERT` an audit row for the blocked attempt, that insert would be rolled back in exactly the case that matters: the attempt that was refused. A trigger cannot both veto a write and leave proof of the veto behind.

So the block is recorded **before** the attempt, in a separate, already committed transaction, by the application layer:

```sql
-- transaction B: committed on its own, survives any rollback
INSERT INTO activity_log (entity_type, entity_id, action, payload)
VALUES ('appeal', :denial_id, 'BLOCKED_INVALID_APPEAL', :rule_payload);
COMMIT;

-- transaction A: the attempt
BEGIN;
  INSERT INTO appeals (denial_id, evidence_id, ai_draft_text, ...);
  -- trg_validate_appeal raises: this statement and transaction A roll back
ROLLBACK;  -- A only; the audit row above is already durable
```

Ordering is the guardrail. The audit row is durable before the rejected write is attempted, so a blocked appeal can never vanish from the trail. Assertion 1 of the self test proves the pair: the violation is thrown **and** the row exists.

---

## 6. Module 2: deterministic intake and calibrated triage

### 2A: the CAS group and CARC decide the route

Routing runs before any model call, from the adjustment code alone (`src/lib/module2.js`).

| CARC | Routing class | Action |
| --- | --- | --- |
| `CO-45` | `CONTRACTUAL_WRITE_OFF` | Write off against the contracted adjustment. Win probability forced to 0, no appeal path |
| `CO-16`, `CO-97` | `ADMINISTRATIVE_CODING_ERROR` | Correct the modifier or prior auth and resubmit. No appeal letter is written |
| `CO-50`, `CO-151`, `CO-197` | `CLINICAL_NECESSITY_DENIAL` | Clinical appeal with verbatim documentation |
| Anything else | `MANUAL_REVIEW` | A specialist reads the payer's reason against the claim first |

Intake is a real X12 835 parser (`src/lib/x12.js`): envelope validation, `CLP` and `CAS` segment extraction, claim matching by control number, and idempotent skip when the same `(claim, CARC)` pair was already ingested.

### 2B: the win probability is arithmetic

```
base_rate      = overturned / resolved for this (payer, CARC) bucket, but only
                 once that bucket holds MIN_BUCKET_SAMPLE (3) resolved outcomes
               = otherwise the empirical CARC baseline (PR-27 25.00%, CO-29 15.00%)
                 or a 50.00% global prior for an unmapped code
               + 15.00% when a verified clinical evidence quote exists
               + 10.00% when prior auth was on file
final          = min(95.00, max(0, blended))    -- hard ceiling, never 100%
final          = 0.00 when the timely filing window has expired
expected_value = at_risk_amount * final / 100
```

An under-sampled bucket is reported, not trusted: `bucket_rate` keeps the observed number, `base_source` names what actually set the base rate, and the formula string reads "1/1 resolved, under the 3-result minimum to 25.00% PR-27 baseline". One resolved denial is an anecdote, and one code's outcomes never leak into another code's bucket.

**The category follows the CARC, not the route.** `categoryForCarc` maps PR-27 to `Eligibility / coverage`, CO-29 to `Timely filing`, CO-16 and CO-11 to `Coding error`, CO-97 to `Bundling / NCCI edit`, CO-50 to `Medical necessity` and CO-45 to `Contractual adjustment`. A PR-27 that lands in manual review stays an eligibility denial, and the triage audit row carries the same category, win probability and expected value the denial detail shows.

Every input is stored: `base_rate`, `sample_size`, `overturns`, both modifiers, the filing deadline, `ceiling`, `capped` and a human-readable `formula` string. The queue, the intake preview and the server all run the same pure function, so any number on screen can be reproduced by hand.

**It stays calibrated.** A `(payer, CARC)` bucket is not frozen at triage. When an appeal is marked `OVERTURNED` or `UPHELD`, `resyncBucketCalibration` rebuilds the observed history and re-scores every open denial in that bucket, writing a `CALIBRATION_BASE_RATE_RECOMPUTED` audit row with the new base rate and the number of rows re-scored.

The routing decision and the ceiling are not model outputs. A model may classify a manual-review denial, and its guess is stored as `llm_win_guess` next to the calibrated number purely so the two can be compared.

---

## 7. Module 3: grounding verification

`src/lib/module3.js` is a substring verifier, not a second model. A letter passes only when all three checks pass:

| Check | Passes when | Output |
| --- | --- | --- |
| Clinical quote | The stored evidence quote appears in the letter verbatim, whitespace-tolerant but word-exact | `start`, `end`, `matched` character indices |
| Denial code | The letter cites the CARC, matching `CO-50` or `CO 50` but not `CO-500` | character indices |
| Timely filing | The payer's number of days appears within 140 characters of filing language ("timely filing", "filing limit", "filing period", "days of service") | character indices |

Anything else returns `FAILED_UNGROUNDED_ASSERTION` with the failure reasons. The status is stored on the appeal, shown as a badge in the appeals table and the denial detail, and **re-checked at approval against the exact text being signed**, so editing the letter after generation cannot smuggle an unverified claim past the gate. A failed check also writes a `FAILED_GROUNDING_VERIFICATION` audit row.

Drafting uses explicit tokens (`[[EVIDENCE_QUOTE]]`, `[[CARC]]`, `[[FILING_DAYS]]`) that the server replaces from stored fields before verification, so the letter cannot cite a quote the database does not hold.

---

## 8. What the model is allowed to do

| Decision | Owner | Why |
| --- | --- | --- |
| Pre-submission risk score and flags | Model, reviewed by a biller | Judgment about a claim that has not been adjudicated yet |
| Routing class | Deterministic | One CARC maps to one route, always |
| Win probability and expected value | Deterministic | Arithmetic over observed outcomes with a fixed ceiling |
| Appeal category, difficulty, analysis | Model, for manual-review and clinical routes only | Reading a vague payer reason against claim data |
| Whether a letter is grounded | Deterministic | No model may grade its own output |
| Whether an appeal is submitted | Human | Approval is an explicit signed action |

---

## 9. Security posture

**Row-level security.** Every entity ships rules in `base44/entities/*.jsonc`.

| Entity | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| `Payer`, `Claim`, `Denial`, `Appeal` | admin or user | admin or user | admin or user | admin only |
| `ActivityLog` | admin or user | admin or user | append-only rule | nobody |

**Server code.** Every server function is gated with `requireUser`, and the two operations routes (`/api/ops/appeal-deadlines`, `/api/ops/payer-anomalies`) use `requireUserRoute` plus an explicit `role === "admin"` check before they touch the service-role client. Nothing in the app needs a third-party secret.

**MCP server is read-only.** `base44/mcp/config.json` narrows all five entities to `read`:

```json
{
  "auth": "oauth",
  "tools": {
    "entity_overrides": {
      "ActivityLog": { "operations": ["read"] },
      "Appeal": { "operations": ["read"] },
      "Claim": { "operations": ["read"] },
      "Denial": { "operations": ["read"] },
      "Payer": { "operations": ["read"] }
    }
  }
}
```

What an external client sees is therefore `query_activitylog`, `query_appeal`, `query_claim`, `query_denial`, `query_payer`, and `message_rcm_audit_policy_copilot`. There is **no** `create_`, `update_` or `delete_` tool for any entity, so a connected assistant cannot insert an appeal, rewrite a calibration, or erase an audit row. It can read the same records the signed-in user can read, and ask the copilot questions about them.

**The in-app agent is read-only too.** `rcm_audit_policy_copilot` holds read tools on payer, claim, denial, appeal and log, and no write tool at all. It answers "which denials are inside the timely filing window" and "why did this appeal fail grounding" by querying, never by mutating.

Both facts are deliberate: the guardrails are only as strong as the widest door into the database, and MCP plus an autonomous agent are exactly the doors most likely to be left open.

---

## 10. Audit semantics

- **Append only.** `ActivityLog` has no delete rule for any role, and no application code deletes a row. Nothing in the console can remove history.
- **Reruns never delete.** The two scheduled runners (`src/routes/api/ops/appeal-deadlines.js`, `src/routes/api/ops/payer-anomalies.js`) only insert. They do not call `delete`, `deleteMany` or any other cleanup: a scan rerun adds evidence, it does not replace it.
- **Every scan carries a batch id.** Each run stamps its rows with `run_id` (`adm-<ISO timestamp>` for deadline scans, `ppa-<ISO timestamp>` for payer scans) in the payload, and returns the same id in its response, so repeated weekly scans can be grouped and diffed without ambiguity.
- **Transitions are explicit.** Actions are verbs with a payload snapshot: `Denial triaged`, `Appeal draft generated`, `GROUNDING_VERIFICATION_BACKFILL`, `ESCALATED_DEADLINE_RISK`, `PAYER_ANOMALY_DETECTED`, `CALIBRATION_BASE_RATE_RECOMPUTED`, `BLOCKED_INVALID_APPEAL`.
- **Escalation is idempotent.** The deadline scan writes `ESCALATED_DEADLINE_RISK` once per denial per escalation, not once per run, so a daily schedule does not flood the trail.

---

## 11. The 5-assertion self test

On the case study page (`/`), the **Guardrail self test** panel runs the real module code from the browser against a live server function and prints expected versus observed. Each assertion calls the same functions production calls, so a green row means the guardrails still hold, not that a mock agrees with itself.

| # | Assertion | Expected |
| --- | --- | --- |
| 1 | A `WRITTEN_OFF` claim blocks the appeal | `Module1Violation(CLAIM_CLOSED)` plus an immutable `BLOCKED_INVALID_APPEAL` row |
| 2 | `CO-45` is a contractual write-off | `CONTRACTUAL_WRITE_OFF`, win 0.00%, expected value $0.00 |
| 3 | `CO-16` and `CO-97` are coding defects | `ADMINISTRATIVE_CODING_ERROR`, not appealable |
| 4 | The probability ceiling holds | blended 75.00% plus modifiers above the cap ends at exactly 95.00% |
| 5 | One altered word fails grounding | exact quote `VERIFIED_EXACT_MATCH` at an index, `18%` to `24%` `FAILED_UNGROUNDED_ASSERTION` at -1 |

How to run it:

1. Open `/` and scroll to **Guardrail self test**, then press **Run self test**. All five rows should read pass.
2. It creates its own fixture claim and denial, deletes them in a `finally` block, and leaves only the audit rows behind, which is the point of assertion 1.

The test needs at least one `Payer` record on file.

---

## 12. Scheduled automation

| Workflow | Schedule | What it writes |
| --- | --- | --- |
| `Appeal Deadline Management` | Daily, 06:30 America/Chicago | Flags open denials whose timely filing deadline (denial date plus the payer's filing days) falls inside 14 days, sets `deadline_risk`, writes `ESCALATED_DEADLINE_RISK` once per escalation |
| `Payer Performance Alerting` | Weekly, Monday 07:00 America/Chicago | Compares each payer's denial rate and CARC mix against the peer average at a 1.5x threshold, with minimum sample guards, and writes `PAYER_ANOMALY_DETECTED` per flagged payer |

Both are deterministic arithmetic. No model is involved, so a Monday alert reads the same today as it will next quarter.

---

## 13. Repository map

```
base44/
  entities/            Payer, Claim, Denial, Appeal, ActivityLog schemas + RLS
  agents/              rcm_audit_policy_copilot (read-only)
  workflows/           the two scheduled scans
  mcp/config.json      read-only MCP surface
src/
  lib/module1.js       shared vocabulary, status mapping, CARC groups
  lib/module1Ddl.js    PostgreSQL DDL and trigger, plus the transaction note
  lib/module1.server.js  pre-commit appeal guardrail
  lib/module2.js       routing and calibrated probability math
  lib/module3.js       grounding verifier
  lib/x12.js           X12 835 parser
  lib/selftest.server.js  the five assertions
  lib/server-fns.js    scrub, triage, draft, review, ingest, resubmit, self test
  routes/              public case study, auth, console (under _authed), ops routes
  components/console/  queue, calibration, grounding, appeal, copilot UI
  components/landing/  case study sections incl. Module 1/2/3 specs
```

---

## 14. Releasing

1. Press **Publish** in the builder. The MCP server answers on `/api/mcp`, and the scheduled workflows go live.
2. Any change to the exposed tools (a new entity, a new agent, or different `entity_overrides`) makes connected MCP clients authorize again, because the tool surface is part of what they consented to.
3. The exact MCP connection URL is shown on the app's MCP page. It is not hardcoded anywhere in this repository, and `/connect` builds it at runtime from the current origin.

This repository is a portfolio demo on synthetic data. It is not a HIPAA-covered system, and pointing it at real claims would require a BAA, encrypted-at-rest storage decisions the demo does not make, and an audit review of the model call boundary.

---

## 15. Sources

Every figure in section 1 is linked there. Full list:

- Bessemer Venture Partners, [Amperos: tackling healthcare's $260B+ denial management problem](https://www.bvp.com/news/amperos-tackling-healthcares-260b-denial-management-problem)
- Fierce Healthcare, [Amperos Health secures $16M in series A funding](https://www.fiercehealthcare.com/ai-and-machine-learning/amperos-health-secures-16m-series-funding-announces-industrys-new-first-ai) (Apr 22, 2026)
- Amperos Health, [Series A announcement](https://www.amperos.com/blog/series-a-announcement)
- Optum / Change Healthcare, [2024 Revenue Cycle Denials Index](https://marketplace.optum.com/content/dam/change-healthcare/marketplace-assets/outcomes-and-insights/2024-denials-index.pdf)
- Kodiak Solutions denial data, reported by Fierce Healthcare (link above)
- HFMA, [Vitalic Health initiative on claim denials](https://www.hfma.org/vitalichealth/hfmas-vitalic-health-to-gather-more-than-50-payers-providers-and-tech-leaders-to-address-rising-claim-denials/)
- Journal of AHIMA, [Claims denials: a step-by-step approach to resolution](https://journal.ahima.org/page/claims-denials-a-step-by-step-approach-to-resolution)
- McKinsey, [Administrative simplification: how to save a quarter-trillion dollars in US healthcare](https://www.mckinsey.com/industries/healthcare/our-insights/administrative-simplification-how-to-save-a-quarter-trillion-dollars-in-us-healthcare)
- RSM US, [Address automated payer denials with robust revenue cycle efforts](https://www.rsmus.com/insights/industries/health-care/strategically-addressing-payer-automated-denials-with-robust-revenue-cycle-efforts)
- PwC, [AI in revenue cycle: from point solutions to enterprise value](https://www.pwc.com/us/en/industries/health-industries/library/revenue-cycle-ai.html)
- JanBask, [How AI reduces healthcare claim denials](https://www.janbask.com/blog/how-ai-reduces-healthcare-claim-denials/) (vendor-published)
- MITRE Synthea, [synthetic patient generator](https://github.com/synthetichealth/synthea) and [downloads](https://synthea.mitre.org/downloads)
