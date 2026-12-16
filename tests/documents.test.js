import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sandbox, load } from "../scripts/sandbox.js";
import { offlineClient } from "../src/lib/documents/offline.server.js";
import { pulseClient, verifyFile } from "../src/lib/documents/pulse.server.js";
import { documents } from "../src/lib/documents/workbench.server.js";
import { normalize } from "../src/lib/documents/validate.server.js";
import catalog from "../fixtures/v1/catalog.json" with { type: "json" };

const meta = catalog[0],
  { bytes, ocr } = load(meta),
  id = meta.id;
const raw = () => offlineClient(ocr).results("parse-1", "extract-2");
const response = (data, status = 200, headers = {}) => Response.json(data, { status, headers });
const client = (fetcher, wait = async () => {}) => pulseClient({ apiKey: "fixture-only", fetcher, wait });
const run = (f, action, revision, key = id) => documents(f.context, { action, revision, id: key }, f.env);
const processDoc = async (f, key = id) => {
  let result;
  for (let i = 0; i < 3; i++) {
    result = await run(f, "advance", i, key);
    if (!["parsing", "extracting"].includes(result.state)) break;
  }
  return result;
};

test("corpus is hash-locked, has 19 unique files, no family crosses split", async () => {
  const manifest = JSON.parse(readFileSync("fixtures/v1/truth.json"));
  const groups = new Map();
  for (const entry of manifest.documents) {
    const asset = load(entry);
    await verifyFile(asset.bytes, entry);
    assert.equal(entry.sha256, asset.ocr.sha256);
    if (groups.has(entry.sha256)) assert.equal(groups.get(entry.sha256), entry.split);
    groups.set(entry.sha256, entry.split);
    if (entry.parent) assert.equal(manifest.documents.find((m) => m.id === entry.parent).split, entry.split);
  }
  assert.equal(groups.size, 19);
  assert.equal(manifest.documents.filter((e) => e.split === "evaluation").length, 8);
});
test("oversized, non-PDF or changed bytes never reach transport", async () => {
  let calls = 0;
  for (const buffer of [new Uint8Array(11 * 1024 * 1024), new Uint8Array(20), load(catalog[1]).bytes]) {
    await assert.rejects(
      client(() => {
        calls++;
      }).parse(buffer, meta),
    );
  }
  assert.equal(calls, 0);
});
test("simulated V2 protocol persists both IDs across requests and validates before acceptance", async () => {
  const f = sandbox(),
    original = await raw();
  original.parse.usage = { request: { credits_used: 1 } };
  original.extract.usage = { request: { credits_used: 1 } };
  const log = [];
  f.env.provider = () =>
    client(async (url, options) => {
      const path = new URL(url).pathname;
      log.push(path);
      assert.equal(options.headers["Pulse-Version"], "2");
      assert.equal(options.headers["x-api-key"], "fixture-only");
      assert.equal(options.redirect, "error");
      if (path === "/parse") {
        assert.equal(options.body.get("async"), "true");
        assert.equal(options.body.get("file").type, "application/pdf");
        assert.equal(JSON.parse(options.body.get("config")).storage.save, false);
        return response({ parse_id: "parse-1" }, 202);
      }
      if (path === "/extract") {
        const body = JSON.parse(options.body);
        assert.equal(body.parse_id, "parse-1");
        assert.equal(body.async, true);
        assert.equal(body.config.input_schema.required.length, 9);
        return response({ extract_id: "extract-2" }, 202);
      }
      if (path.endsWith("/result"))
        return response(path.startsWith("/extract") ? original.extract : original.parse);
      return response({ status: "completed" });
    });
  const d = await processDoc(f);
  assert.equal(d.state, "ready");
  assert.equal(d.proposal.credits, 2);
  assert.equal(d.extractId, "extract-2");
  assert.equal(f.rows.Denial.length, 0);
  assert.deepEqual(log, [
    "/parse",
    "/parse/parse-1",
    "/extract",
    "/extract/extract-2",
    "/extract/extract-2/result",
    "/parse/parse-1/result",
  ]);
  assert.equal((await run(f, "accept", 3)).state, "accepted");
  assert.equal(f.rows.Denial.length, 1);
  assert.equal(f.rows.Denial[0].document_hash, meta.sha256);
  assert.equal(f.rows.Claim[0].claim_status, "DENIED");
  assert.ok(!JSON.stringify(f.rows).includes("fixture-only"));
});
test("GET rate limit respects Retry-After and bounds retries", async () => {
  const delays = [];
  let n = 0;
  const api = client(
    async () => {
      n++;
      return response({}, 429, { "Retry-After": "2" });
    },
    async (ms) => delays.push(ms),
  );
  await assert.rejects(api.status("parse", "p"), /RATE_LIMITED/);
  assert.deepEqual(delays, [2000, 2000]);
  assert.equal(n, 3);
});
test("explicit capacity rejection may retry, known job resumes with no second POST", async () => {
  let n = 0;
  const api = client(async () =>
    ++n === 1
      ? response({ code: "CAPACITY_EXCEEDED", retryable: true }, 429)
      : response({ parse_id: "known-1", retryable: true }, 503),
  );
  assert.equal(await api.parse(bytes, meta), "known-1");
  assert.equal(n, 2);
});
test("timeouts, malformed acknowledgements and ambiguous failures never cause a second submission", async () => {
  for (const send of [
    () => {
      throw Error("timeout");
    },
    () => response({}, 503),
    () => new Response("oops"),
  ]) {
    const f = sandbox();
    let calls = 0;
    f.env.provider = () =>
      client(() => {
        calls++;
        return send();
      });
    const result = await processDoc(f);
    assert.equal(result.state, "blocked");
    assert.equal(result.failure, "AMBIGUOUS_SUBMISSION");
    await assert.rejects(run(f, "advance", 1));
    assert.equal(calls, 1);
  }
});
test("auth, billing, unreadable and expired responses are sanitized", async () => {
  for (const [code, msg] of [
    [401, "AUTH_FAILED"],
    [403, "AUTH_FAILED"],
    [402, "BUDGET_BLOCKED"],
    [410, "RESULT_EXPIRED"],
    [422, "PROVIDER_REJECTED"],
  ]) {
    await assert.rejects(
      client(() => response({ detail: "confidential" }, code)).parse(bytes, meta),
      (e) => e.message === msg,
    );
  }
});
test("bounded status reads, invalid status and job identity", async () => {
  let n = 0;
  await assert.rejects(
    client(() => {
      n++;
      throw Error();
    }).status("parse", "p"),
    /READ_TIMEOUT/,
  );
  assert.equal(n, 3);
  await assert.rejects(client(() => response({ status: "unknown" })).status("parse", "p"), /BAD_STATUS/);
  await assert.rejects(
    client(() => response({ parse_id: "other", status: "completed" })).status("parse", "p"),
    /WRONG_JOB/,
  );
});
test("nonterminal statuses persist, polling ends at configured cap", async () => {
  const f = sandbox();
  f.env.provider = () => ({ ...offlineClient(ocr), status: async () => "queued" });
  await run(f, "advance", 0);
  assert.equal((await run(f, "advance", 1)).providerStatus, "queued");
  f.rows.DocumentJob[0].detail.polls = 36;
  assert.equal((await run(f, "advance", 2)).failure, "POLL_LIMIT");
});
test("bad value types, phantom citations and partial pages cannot pass", async () => {
  const bad = await raw();
  bad.extract.extraction.enriched.deniedAmount.value = 227.25;
  assert.throws(() => normalize(bad, meta, ocr), /MALFORMED/);
  for (const change of [
    (d) => (d.parse.failed_pages = [1]),
    (d) => (d.extract.extraction.enriched.payer.citation = []),
    (d) => (d.extract.extraction.enriched.payer.citation = [{ element_id: "wrong" }]),
    (d) => (d.extract.extraction.enriched.payer.value = "Solstice Kite Mutual"),
    (d) => d.parse.elements.forEach((e) => (e.bbox = Array(8).fill(0))),
    (d) => d.parse.elements.forEach((e) => (e.page = 2)),
    (d) => d.parse.elements.forEach((e) => (e.bbox = [0, 0, 2, 0, 2, 1, 0, 1])),
  ]) {
    const data = structuredClone(await raw());
    change(data);
    assert.ok(normalize(data, meta, ocr).issues.length);
  }
});
test("cell provenance resolves only through the cited table", async () => {
  const data = structuredClone(await raw()),
    leaf = data.extract.extraction.enriched.deniedAmount;
  const e = data.parse.elements.find((v) => v.id === leaf.citation[0].element_id);
  e.cells = [{ ...e, id: "Table-1-r0c1", content: "$" + leaf.value }];
  e.id = "Table-1";
  e.content = "<table/>";
  leaf.citation = [{ element_id: e.id, sub_element_id: e.cells[0].id }];
  const result = normalize(data, meta, ocr);
  assert.equal(result.evidence.deniedAmount[0].start, 1);
  leaf.citation[0].sub_element_id = "Table-2-r0c1";
  assert.equal(normalize(data, meta, ocr).evidence.deniedAmount, undefined);
});
test("one slot per hash under concurrent requests, even through a duplicate alias", async () => {
  const f = sandbox();
  const attempts = await Promise.allSettled([run(f, "advance", 0), run(f, "advance", 0, "DD-011")]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  await run(f, "advance", 1);
  await run(f, "advance", 2);
  const accepts = await Promise.allSettled([run(f, "accept", 3), run(f, "accept", 3, "DD-011")]);
  assert.equal(accepts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.rows.Denial.length, 1);
});
test("instruction text, revisions, conflicting amounts, missing or wrong identifiers stay out of workflow", async () => {
  for (const i of [6, 7, 8, 9, 10, 12]) {
    const f = sandbox(),
      key = catalog[i - 1].id;
    assert.equal((await processDoc(f, key)).state, "review");
    await assert.rejects(run(f, "accept", 3, key));
    assert.equal((await run(f, "dismiss", 3, key)).state, "dismissed");
    assert.equal(f.rows.Denial.length, 0);
  }
});
test("acceptance rechecks source ownership, unique claim, changes and deadlines", async () => {
  for (const change of [
    (f) => f.rows.Claim[0].total_charged++,
    (f) => f.rows.Claim.push({ ...f.rows.Claim[0], id: "other" }),
    (f) => (f.rows.Claim[0].reviewer_id = "other"),
    (f) => (f.env.today = () => "2030-01-01"),
  ]) {
    const f = sandbox();
    await processDoc(f);
    change(f);
    const [decision] = await Promise.allSettled([run(f, "accept", 3)]);
    assert.ok(decision.status === "rejected" || decision.value.state === "review");
    assert.equal(f.rows.Denial.length, 0);
  }
});
test("ordinary users, unassigned reviewers and arbitrary input cannot initiate jobs", async () => {
  const f = sandbox();
  f.context.user.role = "user";
  await assert.rejects(run(f, "advance", 0), /Reviewer/);
  f.context.user.role = "admin";
  f.context.user.id = "other";
  await assert.rejects(run(f, "advance", 0), /assigned/);
  await assert.rejects(
    documents(f.context, { action: "advance", id, revision: 0, file_url: "invalid" }, f.env),
  );
  const policy = JSON.parse(readFileSync("base44/entities/DocumentJob.jsonc")).rls;
  assert.equal(policy.read, false);
  assert.equal(policy.delete, false);
  for (const op of ["create", "update"])
    assert.deepEqual(
      policy[op].$and.map((r) => r.user_condition.role),
      ["admin", "user"],
    );
});
test("persistence failure after submission leaves lock, not a repeatable POST", async () => {
  const f = sandbox(),
    table = f.db.entities.DocumentJob,
    write = table.updateMany;
  table.updateMany = (query, op) => (query.busy ? Promise.reject(Error("offline")) : write(query, op));
  await assert.rejects(run(f, "advance", 0));
  assert.equal(f.rows.DocumentJob[0].busy, true);
  await assert.rejects(run(f, "advance", 0), /reconciliation/);
});
test("document acceptance through human approval and simulated outcome exercises the existing handlers", async () => {
  const { loadHandlers } = await import("../scripts/offline-handlers.js");
  const f = sandbox(),
    handlers = await loadHandlers(f.env.today());
  f.db.integrations = {
    Core: {
      InvokeLLM: async () => ({ letter: "[[EVIDENCE_QUOTE]] [[CARC]]. Timely filing [[FILING_DAYS]] days." }),
    },
  };
  await processDoc(f);
  const { denialId } = await run(f, "accept", 3);
  const appeal = await handlers.draftAppeal(f.context, { denialId });
  const decision = (command, details = {}) =>
    handlers.updateAppeal(f.context, {
      appealId: appeal.id,
      command,
      version: f.rows.Appeal[0].updated_date,
      ...details,
    });
  await assert.rejects(decision("simulate"));
  await decision("approve", { text: appeal.ai_draft });
  await decision("simulate");
  await decision("resolve", { outcome: "overturned", recovered: 227.25 });
  assert.equal(f.rows.Denial[0].status, "overturned");
  assert.equal(f.rows.Appeal[0].approved_by, f.context.user.id);
  assert.equal(f.rows.ActivityLog.filter((a) => a.action === "WORKFLOW_COMPLETE").length, 5);
});
