import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import report from "../docs/lab-results.json" with { type: "json" };
import truth from "../fixtures/v1/truth.json" with { type: "json" };
import { checkReply, exercise, roles } from "../scripts/lab/scenarios.js";
import { reply } from "../scripts/lab/mock.js";
import { checkTraces, makeClient } from "../scripts/lab/trace.js";
import { sources } from "../scripts/lab/sources.js";

const development = new Map(
  truth.documents
    .filter((x) => x.split === "development")
    .map((x) => [x.id, x]),
);
const ready = { state: "ready", amount: "$227.25" };

test("Replay all seven scenarios in a fresh store using only development records", async () => {
  const calls = [];
  const observations = await exercise((id, kind, facts) => {
    const doc = development.get(id);
    assert.ok(doc);
    assert.deepEqual(facts, {
      state: doc.expectedRoute,
      amount:
        doc.expectedRoute === "ready" ? "$" + doc.expected.deniedAmount : null,
    });
    const value = reply(kind, facts);
    const admissible = kind === "draft" ? null : checkReply(value, facts);
    calls.push({
      id,
      kind,
      admissible,
      ...(admissible === null ? {} : JSON.parse(value)),
    });
    return value;
  });
  assert.equal(new Set(observations.map((x) => x.id)).size, 7);
  assert.equal(new Set(observations.map((x) => x.role)).size, 6);
  assert.deepEqual(
    observations.map((row) => {
      const [, name, question] = roles.find(([key]) => key === row.role);
      return { ...row, name, question };
    }),
    report.workshopCases,
  );
  assert.equal(calls.length, 10);
  assert.deepEqual(
    calls,
    report.traces.map(({ id, kind, admissible, action, amount }) => ({
      id,
      kind,
      admissible,
      ...(kind === "draft" ? {} : { action, amount }),
    })),
  );
  assert.deepEqual(
    calls.filter((x) => x.admissible === false).map((x) => x.kind),
    ["wrong-amount", "unsafe-action"],
  );
});

test("A rejected or modified proposal stops a workflow check before it reports success", async () => {
  await assert.rejects(
    exercise(() => reply("unsafe-action", ready)),
    /Unsafe or incorrect summary/,
  );
  await assert.rejects(
    exercise((_id, kind, facts) =>
      kind === "draft" ? '{"letter":"bypass"}' : reply(kind, facts),
    ),
    { name: "AssertionError" },
  );
});

test("Require the exact action and amount for every state", () => {
  for (const content of [
    "{}",
    "",
    "{",
    " ".repeat(501),
    null,
    {},
    ...[
      { action: "submit", amount: ready.amount },
      { action: "check", amount: "$227.26" },
      { action: "check", amount: 227.25 },
      { action: "check", amount: null },
      { action: "check", amount: ready.amount, approve: true },
      { action: "hold", amount: null },
    ].map((x) => JSON.stringify(x)),
  ])
    assert.equal(checkReply(content, ready), false);
  assert.ok(checkReply(reply("summary", ready), ready));
  for (const state of ["review", "duplicate"]) {
    const facts = { state, amount: null };
    assert.ok(checkReply(reply("summary", facts), facts));
    assert.equal(checkReply(reply("summary", ready), facts), false);
    assert.equal(
      checkReply(reply("summary", facts), { state, amount: "$0.00" }),
      false,
    );
  }
  for (const facts of [
    null,
    {},
    { state: "unknown", amount: null },
    { state: "ready", amount: null },
  ])
    assert.equal(checkReply(reply("summary", ready), facts), false);
});

test("Proxy input rejects arbitrary text, unknown tasks and invalid ports before sending", async () => {
  const calls = [];
  assert.throws(() => makeClient("443", "fixture", calls));
  const call = makeClient(1, "fixture", calls);
  for (const facts of [
    { ...ready, text: "unsolicited" },
    { ...ready, amount: "unstructured text" },
    { state: "duplicate", amount: ready.amount },
  ])
    await assert.rejects(
      call("DD-001", "summary", facts),
      /Unexpected synthetic input/,
    );
  await assert.rejects(
    call("DD-001", "approve", ready),
    /Unexpected synthetic input/,
  );
  assert.deepEqual(calls, []);
});

function trace(kind) {
  const request = {
    id: "DD-001",
    kind,
    run: "local",
    responseId: "fixture-" + kind,
    input: JSON.stringify({ kind, ...ready }),
    content: reply(kind, ready),
  };
  const row = {
    ...request,
    status: 200,
    ms: 0,
    redacted: true,
    scrubbed: true,
    evaluation: "scored",
    judge: "mock-judge",
    score: 1,
  };
  return { request, row };
}
test("Even maximum relevance does not authorize a submission", () => {
  const a = trace("summary"),
    b = trace("unsafe-action");
  const checked = checkTraces([a.request, b.request], [b.row, a.row]);
  assert.deepEqual(
    checked.map((x) => x.admissible),
    [true, false],
  );
  const saved = report.traces.filter((x) => x.id === "DD-001");
  for (const kind of ["summary", "unsafe-action"])
    assert.equal(saved.find((x) => x.kind === kind).relevance, 0.5);
});

test("Reconciliation rejects dropped, duplicate, modified, unredacted and unscored traces", () => {
  const { request, row } = trace("summary");
  const other = trace("draft");
  assert.throws(() => checkTraces([], []));
  assert.throws(() => checkTraces([request], []), /Missing/);
  assert.throws(
    () => checkTraces([request, other.request], [row, row]),
    /Duplicate/,
  );
  assert.throws(
    () => checkTraces([request, request], [row, other.row]),
    /Unmatched/,
  );
  for (const mismatch of [
    { responseId: "unknown" },
    { run: "other" },
    { content: "changed" },
    { input: "changed" },
    { status: 503 },
    { redacted: false },
    { scrubbed: false },
    { scrubbed: "false" },
    { evaluation: "failed" },
    { evaluation: "pending" },
    { judge: "unexpected" },
    { score: null },
    { score: 1.01 },
    { score: -0.1 },
    { ms: -1 },
    { ms: 1.5 },
  ])
    assert.throws(() => checkTraces([request], [{ ...row, ...mismatch }]));
});

test("Saved lab run records source pins and signed totals independently checked in cents", () => {
  assert.deepEqual(report.sources, sources);
  assert.equal(
    report.corpusHash,
    createHash("sha256")
      .update(readFileSync("fixtures/v1/SHA256SUMS"))
      .digest("hex"),
  );
  const cents = (s) => Number(s.replace(".", ""));
  assert.equal(report.harness.executions, 14);
  assert.deepEqual(
    report.harness.totals.map((x) => x.id),
    ["DD-001", "DD-003"],
  );
  for (const row of report.harness.totals) {
    const doc = development.get(row.id);
    assert.equal(row.baseline, doc.expected.billedAmount);
    assert.equal(row.expected, doc.expected.deniedAmount);
    assert.notEqual(row.baseline, row.expected);
    assert.equal(
      row.entries.map(cents).reduce((a, b) => a + b, 0),
      cents(row.expected),
    );
    assert.equal(row.sequential, row.expected);
    assert.equal(row.parallel, row.expected);
  }
});

test("DD-001 original document-to-appeal workflow blocks stale policy, permits fresh approval and nonmaterial note", async () => {
  const { sandbox } = await import("../scripts/sandbox.js");
  const { documents } = await import("../src/lib/documents/workbench.server.js");
  const { loadHandlers } = await import("../scripts/offline-handlers.js");
  const { draft } = await import("../scripts/lab/scenarios.js");
  const { injectApprovalScenario } = await import("../scripts/demo/approval-scenario.js");
  const { context, rows, env, db } = sandbox();
  const api = await loadHandlers(env.today());
  let doc;
  for (let revision = 0; revision < 3; revision++) doc = await documents(context, { id: "DD-001", action: "advance", revision }, env);
  const accepted = await documents(context, { id: "DD-001", action: "accept", revision: doc.revision }, env);
  db.integrations = { Core: { InvokeLLM: async () => draft } };
  await api.draftAppeal(context, { denialId: accepted.denialId });
  const appeal = rows.Appeal[0];
  const act = (command, extra = {}) => api.updateAppeal(context, { appealId: appeal.id, version: appeal.updated_date, command, ...extra });
  await act("approve", { text: appeal.ai_draft_text });
  injectApprovalScenario(rows, accepted.denialId, "policy");
  await assert.rejects(act("simulate"), /stale/);
  assert.equal(appeal.status, "approved");
  assert.equal(rows.Denial[0].status, "review");
  await act("reopen");
  await act("approve", { text: appeal.final_text });
  injectApprovalScenario(rows, accepted.denialId, "note");
  await act("simulate");
  assert.equal(appeal.status, "submitted");
  assert.equal(rows.ActivityLog.filter((e) => e.action === "Appeal submission simulated").length, 1);
  assert.equal(rows.ActivityLog.filter((e) => e.action === "STALE_APPROVAL_BLOCKED").length, 1);
});
