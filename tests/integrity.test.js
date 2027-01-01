import {loadHandlers} from "../scripts/offline-handlers.js";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runSelfTest } from "../src/lib/selftest.server.js";
import { review } from "../src/lib/review.server.js";
import { ingest } from "../src/lib/ingest.server.js";
import { parseX12Remittance } from "../src/lib/x12.js";
import { X12_SAMPLES } from "../src/lib/x12Samples.js";
import { deadline } from "../src/lib/workflow.server.js";
import { todayIso } from "../src/lib/sdk.js";

const quote = "Synthetic finding documented.";
const text = quote + " CO-50. Timely filing 90 days.";
const approve = { appealId: "a", version: "1", command: "approve", text };
const simulate = { appealId: "a", version: "2", command: "simulate" };
const raw = X12_SAMPLES[0].raw;

function fixture() {
  const payer = { id: "p", name: "UNITEDHEALTHCARE", timely_filing_days: 90, appeal_window_days: 60 };
  const claim = {
    id: "c",
    reviewer_id: "owner",
    claim_number: "SYN",
    payer_id: "p",
    payer_name: payer.name,
    clinical_evidence_quote: quote,
    service_date: todayIso(),
    submitted_date: todayIso(),
    claim_status: "DENIED",
    status: "denied",
  };
  const link = { claim_id: "c", claim_number: "SYN", payer_name: payer.name, denial_code: "CO-50" };
  const denial = {
    ...link,
    id: "d",
    denied_amount: 80,
    denial_date: todayIso(),
    appeal_deadline: deadline(todayIso(), 60),
    denial_status: "IN_APPEAL",
    status: "review",
  };
  const appeal = {
    ...link,
    id: "a",
    updated_date: "1",
    denial_id: "d",
    status: "draft",
    appeal_status: "PENDING_REVIEW",
    clinical_evidence_quote: quote,
    ai_draft_text: text,
  };
  const rows = { Claim: [claim], Denial: [denial], Appeal: [appeal], Payer: [payer], ActivityLog: [] };
  const entities = {};
  const matches = (row, q) =>
    Object.entries(q).every(([k, v]) =>
      v && typeof v === "object" && "$ne" in v ? row[k] !== v.$ne : row[k] === v,
    );
  for (const [key, items] of Object.entries(rows)) {
    entities[key] = {
      list: async () => structuredClone(items),
      get: async (id) => structuredClone(items.find((x) => x.id === id)),
      filter: async (q, sort, limit) => structuredClone(items.filter((x) => matches(x, q)).slice(0, limit)),
      create: async (data) => {
        const row = { id: crypto.randomUUID(), ...data };
        items.push(row);
        return structuredClone(row);
      },
      delete: async (id) =>
        items.splice(
          items.findIndex((x) => x.id === id),
          1,
        ),
      update: async (id, data) => {
        const row = items.find((x) => x.id === id);
        Object.assign(row, data, { updated_date: String(Number(row.updated_date || 0) + 1) });
        return structuredClone(row);
      },
      updateMany: async (q, op) => {
        const found = items.filter((x) => matches(x, q));
        for (const row of found) Object.assign(row, op.$set);
        return { success: true, updated: found.length };
      },
    };
  }
  const db = { entities };
  const context = { user: { role: "admin", id: "owner" }, getBase44: () => ({ asServiceRole: db }) };
  return { db, entities, rows, claim, denial, appeal, context, payer };
}

test("existing self-test passes all five assertions", async () => {
  const result = await runSelfTest(fixture().db);
  assert.equal(result.passed, 5, JSON.stringify(result.assertions));
});

// Evaluate only the exact checked-in rule subset. Fail on unknown syntax.
function permits(rule, role) {
  if (typeof rule === "boolean") return rule;
  if (rule.$and) return rule.$and.every((x) => permits(x, role));
  if (rule.user_condition) return rule.user_condition.role === role;
  throw new Error("unexpected rule");
}
for (const name of ["Appeal", "Claim", "Denial", "Payer", "ActivityLog"]) {
  test(name + " denies direct mutations under checked-in rules", () => {
    const { rls } = JSON.parse(
      readFileSync(new URL("../base44/entities/" + name + ".jsonc", import.meta.url), "utf8"),
    );
    for (const role of ["admin", "user", undefined])
      for (const op of ["create", "update", "delete"]) {
        assert.equal(permits(rls[op], role), false);
        if (op !== "delete") assert.ok(rls[op].$and);
      }
  });
}
test("ordinary users cannot enter review or intake even with a valid request", async () => {
  const context = {
    user: { id: "owner", role: "user" },
    getBase44: () => assert.fail("unexpected privilege"),
  };
  for (const command of [approve, simulate]) await assert.rejects(review(context, command), /Reviewer/);
  await assert.rejects(ingest(context, raw), /Reviewer/);
});
for (const [label, change] of Object.entries({
  "wrong owner": (f) => (f.claim.reviewer_id = "other"),
  "wrong claim": (f) => (f.denial.claim_id = "wrong"),
  "wrong payer": (f) => (f.claim.payer_name = "Other"),
  "wrong CARC": (f) => (f.denial.carc_code = "CO-16"),
  paid: (f) => (f.claim.claim_status = "PAID"),
  "expired appeal": (f) =>
    Object.assign(f.denial, { denial_date: "2001-01-01", appeal_deadline: "2001-03-02" }) &&
    Object.assign(f.claim, { service_date: "2000-12-01", submitted_date: "2000-12-02" }),
  "late filing": (f) => (f.claim.service_date = "2000-01-01"),
  "missing filing date": (f) => delete f.claim.submitted_date,
  "conflicting deadline": (f) => (f.denial.appeal_deadline = deadline(todayIso(), 61)),
  "unbacked quote": (f) => delete f.claim.clinical_evidence_quote,
  "stale view": (f) => (f.appeal.updated_date = "2"),
  "inconsistent lifecycle": (f) => (f.denial.denial_status = "RESOLVED"),
})) {
  test("blocks " + label, async () => {
    const f = fixture();
    change(f);
    await assert.rejects(review(f.context, approve));
    assert.equal(f.appeal.status, "draft");
    assert.ok(!f.claim.workflow_busy);
  });
}
test("rejects patch injection, empty or ungrounded letters and premature submission", async () => {
  const f = fixture();
  for (const data of [
    simulate,
    { ...approve, denialPatch: { status: "submitted" } },
    { ...approve, text: " " },
    { ...approve, text: "Missing" },
  ]) {
    await assert.rejects(review(f.context, data));
  }
  assert.equal(f.appeal.status, "draft");
});
test("review, simulated submission and resolution use server-owned transitions", async () => {
  const f = fixture();
  await review(f.context, approve);
  assert.equal(f.appeal.status, "approved");
  assert.equal(f.appeal.approved_by, "owner");
  assert.equal(f.denial.status, "review");
  await review(f.context, simulate);
  assert.equal(f.denial.status, "submitted");
  await assert.rejects(review(f.context, simulate));
  const resolve = { command: "resolve", outcome: "overturned", recovered: 75, version: "3", appealId: "a" };
  await assert.rejects(review(f.context, { ...resolve, recovered: 81 }));
  await review(f.context, resolve, async () => {});
  assert.equal(f.denial.recovered_amount, 75);
  assert.equal(f.appeal.status, "overturned");
  assert.ok(!JSON.stringify(f.rows.ActivityLog).includes(quote));
});
test("edited letter invalidates approval even when grounding still passes", async () => {
  const f = fixture();
  await review(f.context, approve);
  f.appeal.final_text += " Extra.";
  await assert.rejects(review(f.context, simulate), /stale/);
});
test("failed intent prevents business writes", async () => {
  const f = fixture();
  f.entities.ActivityLog.create = async () => {
    throw new Error("offline");
  };
  await assert.rejects(review(f.context, approve), /offline/);
  assert.equal(f.appeal.status, "draft");
  assert.equal(f.claim.workflow_busy, false);
});
for (const point of ["Appeal", "Denial", "ActivityLog", "WORKFLOW_COMPLETE"]) {
  test("uncertain " + point + " write quarantines claim and blocks retries", async () => {
    const f = fixture();
    if (point === "ActivityLog" || point === "WORKFLOW_COMPLETE") {
      const create = f.entities.ActivityLog.create;
      f.entities.ActivityLog.create = async (data) => {
        if (data.action === (point === "ActivityLog" ? "Appeal approved" : point)) throw new Error("offline");
        return create(data);
      };
    } else
      f.entities[point].update = async () => {
        throw new Error("offline");
      };
    await assert.rejects(review(f.context, approve), /reconciliation/);
    assert.equal(f.claim.workflow_busy, true);
    assert.ok(
      f.rows.ActivityLog.some(
        (row) => row.action === "WORKFLOW_INTENT" && row.payload.operation === f.claim.workflow_operation,
      ),
    );
    await assert.rejects(review(f.context, simulate), /busy/);
  });
}
test("bundled X12 samples balance, including repeated CAS tuples", () => {
  assert.deepEqual(
    X12_SAMPLES.map((s) => parseX12Remittance(s.raw).totalAdjusted),
    [2803, 2066],
  );
  const repeated = raw.replace("CAS*CO*50*1204.00", "CAS*CO*50*1000**97*204");
  assert.equal(parseX12Remittance(repeated).claims[0].adjustments.length, 2);
});
test("rejects malformed inputs inside an otherwise valid envelope", () => {
  for (const [from, to] of [
    ["SE*21", "SE*18"],
    ["ST*835", "ST*810"],
    ["1772.00", "bogus"],
    ["20261001", "20261345"],
    ["DD-2026-1085", ""],
    ["1204.00~\nNM1", "1200.00~\nNM1"],
    ["LX*1", "SVC*1"],
    ["CAS*CO*50*1204.00", "CAS*CO*50*-1204.00"],
  ]) {
    const bad = raw.replace(from, to);
    assert.notEqual(bad, raw);
    assert.throws(() => parseX12Remittance(bad));
  }
});
function intakeFixture() {
  const f = fixture();
  f.rows.Denial.length = 0;
  Object.assign(f.claim, {
    claim_number: "DD-2026-1085",
    service_date: "2026-10-01",
    total_charged: 1772,
    status: "submitted",
    claim_status: "SUBMITTED",
  });
  return f;
}
test("concurrent ingestion, replay, revision and subsequent event", async () => {
  const f = intakeFixture();
  const results = await Promise.allSettled([ingest(f.context, raw), ingest(f.context, raw)]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(f.rows.Denial.length, 1);
  assert.equal((await ingest(f.context, raw)).results[0].outcome, "ALREADY_ON_FILE");
  assert.equal(
    (await ingest(f.context, raw.replace("CAS*CO*50", "CAS*CO*16"))).results[0].outcome,
    "REVISION_REVIEW",
  );
  assert.equal((await ingest(f.context, raw.replace("TRN*1*000000101", "TRN*1*000000103"))).ingested, 1);
  assert.equal(f.rows.Denial.length, 2);
});
test("ambiguous claim and wrong payer create no denials", async () => {
  const f = intakeFixture();
  f.payer.name = "Other";
  assert.equal((await ingest(f.context, raw)).ingested, 0);
  f.rows.Claim.push({ ...f.claim, id: "second" });
  assert.equal((await ingest(f.context, raw)).results[0].outcome, "AMBIGUOUS_CLAIM");
  assert.equal(f.rows.Denial.length, 0);
});

const handlers = await loadHandlers();
test("protected application handlers deny ordinary users before service access", async () => {
  const inputs = {
    advanceClaim: { claimId: "c", command: "submit" },
    scrubClaim: { claimId: "c" },
    triageDenial: { denialId: "d" },
    draftAppeal: { denialId: "d" },
    submitCorrectedClaim: { denialId: "d", modifiers: [] },
    ingestX12Remittance: { rawEdi: raw },
    updateAppeal: approve,
    confirmDenialDate: { denialId: "d", version: "1", decisionDate: todayIso() },
    runGuardrailSelfTest: undefined,
  };
  for (const [name, data] of Object.entries(inputs)) {
    const context = {
      user: { id: "owner", role: "user" },
      getBase44: () => assert.fail("unexpected service access"),
    };
    await assert.rejects(handlers[name](context, data), (e) => e.status === 403, name);
  }
});
test("X12 receipt requires an assigned reviewer to confirm the decision date", async () => {
  const f = fixture();
  Object.assign(f.denial, { event_key: "synthetic", received_date: todayIso(), updated_date: "1" });
  await assert.rejects(handlers.updateAppeal(f.context, approve), /independent confirmation/);
  const input = { denialId: "d", version: "1", decisionDate: todayIso() };
  await assert.rejects(handlers.confirmDenialDate(f.context, { ...input, decisionDate: "2026-13-45" }));
  await handlers.confirmDenialDate(f.context, input);
  await assert.rejects(handlers.confirmDenialDate(f.context, input));
  await handlers.updateAppeal(f.context, approve);
  assert.equal(f.appeal.status, "approved");
});
test("scrub transitions require a ready claim and cannot reopen a denial", async () => {
  const f = fixture();
  const command = { claimId: "c", command: "submit" };
  await assert.rejects(handlers.advanceClaim(f.context, command));
  Object.assign(f.claim, {
    status: "needs_fix",
    claim_status: "SUBMITTED",
    scrubbed_at: new Date().toISOString(),
  });
  await assert.rejects(handlers.advanceClaim(f.context, command));
  await handlers.advanceClaim(f.context, { ...command, command: "accept" });
  await handlers.advanceClaim(f.context, command);
  assert.equal(f.claim.status, "submitted");
  await assert.rejects(handlers.advanceClaim(f.context, command));
});
test("correction handler cannot submit clinical denials", async () => {
  const f = fixture();
  Object.assign(f.denial, { status: "triaged", denial_status: "AWAITING_TRIAGE" });
  await assert.rejects(
    handlers.submitCorrectedClaim(f.context, { denialId: "d", modifiers: [] }),
    /Correction route/,
  );
  assert.equal(f.claim.status, "denied");
});
test("drafting uses protected claim evidence and rejects model-supplied evidence", async () => {
  const f = fixture();
  f.rows.Appeal.length = 0;
  Object.assign(f.denial, { status: "triaged", denial_status: "AWAITING_TRIAGE" });
  f.db.integrations = {
    Core: {
      InvokeLLM: async () => ({
        letter: "[[EVIDENCE_QUOTE]] [[CARC]]. Timely filing [[FILING_DAYS]] days.",
        evidence_quote: "Untrusted",
      }),
    },
  };
  const draft = await handlers.draftAppeal(f.context, { denialId: "d" });
  assert.equal(draft.clinical_evidence_quote, quote);
  assert.equal(draft.ai_draft, text);
  assert.equal(f.denial.status, "review");
});
test("concurrent reviewers can record only one decision", async () => {
  const f = fixture();
  const outcomes = await Promise.allSettled(
    [approve, { command: "reject", appealId: "a", version: "1" }].map((data) =>
      handlers.updateAppeal(f.context, data),
    ),
  );
  assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(f.rows.ActivityLog.filter((x) => x.action === "WORKFLOW_COMPLETE").length, 1);
});
test("partial intake is locked until reconciled", async () => {
  const f = intakeFixture();
  f.entities.Claim.update = async () => {
    throw new Error("write interrupted");
  };
  await assert.rejects(ingest(f.context, raw), /reconciliation/);
  await assert.rejects(ingest(f.context, raw), /busy/);
  assert.equal(f.rows.Denial.length, 1);
});

for (const [label, change] of Object.entries({
  "source provenance": (f) => (f.denial.document_hash = "revised-source"),
  "payer policy text": (f) => (f.payer.policy_summary = "Updated policy"),
  "denial amount": (f) => (f.denial.denied_amount = 81),
  "reviewer reassignment": (f) => {
    f.claim.reviewer_id = "new-owner";
    f.context.user.id = "new-owner";
  },
})) {
  test("runtime context blocks " + label + " after approval", async () => {
    const f = fixture();
    await review(f.context, approve);
    change(f);
    await assert.rejects(review(f.context, simulate), /stale/);
    assert.equal(f.appeal.status, "approved");
    assert.equal(f.denial.status, "review");
    assert.ok(!f.claim.workflow_busy);
    assert.ok(f.rows.ActivityLog.some((e) => e.action === "STALE_APPROVAL_BLOCKED"));
    assert.ok(!f.rows.ActivityLog.some((e) => e.action === "Appeal submission simulated"));
  });
}
test("runtime context ignores display notes and keeps valid approval", async () => {
  const f = fixture();
  await review(f.context, approve);
  f.claim.notes = "Operator display note";
  f.appeal.reviewer_note = "Display note";
  await review(f.context, simulate);
  assert.equal(f.appeal.status, "submitted");
});
test("stale approval can return to review and be explicitly reapproved", async () => {
  const f = fixture();
  await review(f.context, approve);
  const prior = f.appeal.approval_hash;
  f.payer.policy_summary = "Updated policy";
  await assert.rejects(review(f.context, simulate), /stale/);
  await review(f.context, { ...simulate, command: "reopen" });
  assert.equal(f.appeal.status, "draft");
  assert.equal(f.appeal.approval_hash, "");
  assert.equal(f.appeal.approved_by, "");
  assert.ok(f.rows.ActivityLog.some((e) => e.action === "Appeal returned to review" && e.payload.previous_approval_hash === prior));
  await review(f.context, { ...approve, version: "3" });
  assert.notEqual(f.appeal.approval_hash, prior);
  await review(f.context, { ...simulate, version: "4" });
  assert.equal(f.appeal.status, "submitted");
});
test("legacy or altered approval digest fails closed", async () => {
  const f = fixture();
  await review(f.context, approve);
  f.appeal.approval_hash = "0".repeat(64);
  await assert.rejects(review(f.context, simulate), /stale/);
  assert.equal(f.denial.status, "review");
});
test("context changed during validation blocks approval before writing", async () => {
  const f = fixture();
  const get = f.entities.Payer.get;
  let reads = 0;
  f.entities.Payer.get = async (id) => {
    if (++reads === 2) f.payer.policy_summary = "Changed between reads";
    return get(id);
  };
  await assert.rejects(review(f.context, approve), /context changed/);
  assert.equal(f.appeal.status, "draft");
  assert.ok(!f.claim.workflow_busy);
});
