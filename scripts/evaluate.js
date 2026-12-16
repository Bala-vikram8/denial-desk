// The scorer reads the frozen answers. The extraction and job pipeline do not.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { sandbox } from "./sandbox.js";
import { documents } from "../src/lib/documents/workbench.server.js";
import { fields } from "../src/lib/documents/fields.js";
import truth from "../fixtures/v1/truth.json" with { type: "json" };

for (const [file, prefix] of [
  ["fixtures/v1/SHA256SUMS", "fixtures/v1/"],
  ["fixtures/v1/DERIVED.sha256", "fixtures/v1/"],
  ["fixtures/v1/protocol.sha256", ""],
]) {
  for (const line of readFileSync(file, "utf8").trim().split("\n")) {
    const [hash, path] = line.split("  ");
    if (
      createHash("sha256")
        .update(readFileSync(prefix + path))
        .digest("hex") !== hash
    )
      throw Error("Frozen input changed: " + path);
  }
}
const { context, env, rows } = sandbox();
const results = [];
const seen = new Set();
for (const source of truth.documents) {
  const { id, sha256, split, expected } = source;
  const call = (action, revision) => documents(context, { id, action, revision }, env);
  const duplicate = seen.has(sha256);
  const start = performance.now();
  let doc;
  if (duplicate) {
    doc = await documents(context, { action: "read", id }, env);
    if (doc.revision === 0) throw Error("Replay opened a second job");
  } else {
    seen.add(sha256);
    for (let revision = 0; revision < 3; revision++) {
      doc = await call("advance", revision);
      if (!["parsing", "extracting"].includes(doc.state)) break;
    }
  }
  const ms = Number((performance.now() - start).toFixed(3));
  const { values = {}, evidence = {} } = doc.proposal ?? {};
  const expectedCritical = truth.critical.filter((k) => expected[k] !== null);
  const missing = expectedCritical.filter((k) => !values[k]);
  const incorrect = expectedCritical.filter((k) => values[k] && values[k] !== expected[k]);
  const spurious = fields.filter((k) => expected[k] === null && values[k] != null);
  const supported = fields.filter(
    (k) =>
      evidence[k]?.length &&
      evidence[k].every(
        (s) =>
          s.page === 1 &&
          s.bbox.length === 8 &&
          s.content.slice(s.start, s.end) === values[k] &&
          values[k] === expected[k] &&
          env
            .load(source)
            .ocr.elements.some(
              (e) =>
                e.id === s.elementId &&
                e.content === s.content &&
                JSON.stringify(s.bbox) === JSON.stringify(e.bbox),
            ),
      ),
  );
  const record = {
    id,
    split,
    expected: source.expectedRoute,
    actual: duplicate ? "duplicate" : doc.state,
    ms: duplicate ? null : ms,
    critical: expectedCritical.length,
    missing,
    incorrect,
    spurious,
    allMissing: fields.filter((k) => expected[k] !== null && !values[k]),
    allIncorrect: fields.filter((k) => expected[k] !== null && values[k] && expected[k] !== values[k]),
    absent: fields.filter((k) => expected[k] === null),
    supported: supported.length,
    issues: doc.issues ?? [],
  };
  if (!duplicate && doc.state === "ready") {
    // Simulated reviewer in the isolated test store only. Production has no auto-approval.
    const outcome = await call("accept", doc.revision);
    const denial = rows.Denial.find((d) => d.id === outcome.denialId);
    if (!denial) throw Error("Unexpected approval failure");
    record.accepted = fields.length;
    record.wrongClaim =
      denial.claim_number !== expected.claimReference || denial.payer_name !== expected.payer;
  }
  results.push(record);
}
function stats(split) {
  const samples = results.filter((r) => r.split === split && r.actual !== "duplicate");
  const sum = (fn) => samples.reduce((n, r) => n + Number(fn(r)), 0);
  const times = samples.map((r) => r.ms).sort((a, b) => a - b);
  const percentile = (p) => times[Math.ceil(times.length * p) - 1];
  const expectedMissing = (r) => r.absent.some((k) => truth.critical.includes(k)) || r.missing.length > 0;
  return {
    n: samples.length,
    expectedCritical: sum((r) => r.critical),
    missing: sum((r) => r.missing.length),
    incorrect: sum((r) => r.incorrect.length),
    correct: sum((r) => r.critical - r.missing.length - r.incorrect.length),
    absentOrConflicting: sum((r) => r.absent.length),
    spurious: sum((r) => r.spurious.length),
    allPresent: sum((r) => fields.length - r.absent.length),
    allMissing: sum((r) => r.allMissing.length),
    allIncorrect: sum((r) => r.allIncorrect.length),
    review: sum((r) => r.actual === "review"),
    needsReview: sum((r) => r.expected === "review"),
    correctReview: sum((r) => r.actual === "review" && r.expected === "review"),
    missingCriticalCases: sum(expectedMissing),
    missingRouted: sum((r) => expectedMissing(r) && r.actual === "review"),
    accepted: sum((r) => !!r.accepted),
    acceptedFields: sum((r) => r.accepted ?? 0),
    supportedAcceptedFields: sum((r) => (r.accepted ? r.supported : 0)),
    incorrectClaims: sum((r) => !!r.wrongClaim),
    failures: sum((r) => r.actual === "blocked"),
    p50ms: percentile(0.5),
    p95ms: percentile(0.95),
  };
}
const summary = {
  development: stats("development"),
  evaluation: stats("evaluation"),
  replayed: results.length - seen.size,
  duplicateDenials: rows.Denial.length - new Set(rows.Denial.map((d) => d.document_hash)).size,
  providerRequests: 0,
  credits: 0,
};
console.log(summary);
const report = {
  mode: "Offline saved OCR replay, synthetic reviewer, no provider",
  truthVersion: truth.version,
  summary,
  results,
};
if (process.argv.includes("--save"))
  writeFileSync("docs/offline-results.json", JSON.stringify(report, null, 2) + "\n");
