import { z } from "zod";
import { fields, configVersion } from "./fields.js";
import { normalize, validateRecord } from "./validate.server.js";
import { verifyFile, ProviderFault } from "./pulse.server.js";
import { withClaim, requireReviewer } from "../workflow.server.js";
import { asArray, todayIso } from "../sdk.js";
import { logTransition } from "../audit.server.js";
import { classifyAdjustment, buildHistoryIndex, calibrateWinProbability } from "../module2.js";
import catalog from "../../../fixtures/v1/catalog.json" with { type: "json" };

const versioned = { id: z.string().regex(/^DD-\d{3}$/), revision: z.number().int().min(0) };
const request = z.union([
  z.object({ action: z.literal("list") }).strict(),
  z.object({ action: z.literal("read"), id: versioned.id }).strict(),
  z.object({ action: z.enum(["advance", "accept", "dismiss"]), ...versioned }).strict(),
]);
const getRows = async (db, query) =>
  asArray(await db.entities.DocumentJob.filter(query, "-created_date", 100));
const busyMessage = "Work is already in progress or needs reconciliation. Refresh the queue.";
const stateOf = (row) => (row.busy ? "locked" : row.state);
const summary = (meta, row) => ({
  ...meta,
  canonical: catalog.find((c) => c.sha256 === meta.sha256).id,
  state: row ? stateOf(row) : "unassigned",
  revision: row?.revision ?? 0,
  mode: row?.mode,
});
const describe = (meta, row) => ({ ...summary(meta, row), ...row.detail });

async function accept(db, user, job, meta, today) {
  const proposal = job.detail.proposal;
  const id = job.detail.claimId;
  if (!id || !proposal || job.detail.sha256 !== meta.sha256 || job.detail.version !== configVersion)
    throw Error("Invalid proposal");
  return withClaim(db, user, id, "acceptDocument", async (claim, begin, operation) => {
    const check = await validateRecord(db, user, proposal, today);
    if (check.issues.length || check.claimId !== id)
      return { state: "review", issues: check.issues.length ? check.issues : ["Claim changed"] };
    const payer = await db.entities.Payer.get(claim.payer_id);
    const v = proposal.values;
    const amount = Number(v.deniedAmount);
    const route = classifyAdjustment(v.carc);
    const calibration = calibrateWinProbability({
      index: buildHistoryIndex(asArray(await db.entities.Denial.list())),
      payerKey: claim.payer_name,
      carcCode: v.carc,
      atRiskAmount: amount,
      denialDate: v.denialDate,
      timelyFilingDays: payer.contract_terms?.timely_filing_days ?? payer.timely_filing_days,
      today,
    });
    await begin({ document_hash: meta.sha256, job_id: job.id, carc: v.carc });
    const denial = await db.entities.Denial.create({
      claim_id: id,
      claim_number: claim.claim_number,
      payer_name: claim.payer_name,
      service_date: claim.service_date,
      patient_name: claim.patient_name,
      provider_name: claim.provider_name,
      carc_code: v.carc,
      denial_code: v.carc,
      denied_amount: amount,
      at_risk_amount: amount,
      denial_date: v.denialDate,
      received_date: today,
      denial_reason: v.reason,
      appeal_deadline: v.filingDeadline,
      status: "queued",
      denial_status: "AWAITING_TRIAGE",
      routing_class: route.routingClass,
      routing_detail: route.nextStep,
      win_probability: calibration.final_probability,
      calibration,
      document_hash: meta.sha256,
      document_job_id: job.id,
    });
    // Explicit reviewer action changes only lifecycle fields on the associated claim.
    await db.entities.Claim.update(id, { status: "denied", claim_status: "DENIED" });
    await logTransition(db, {
      entityType: "denial",
      entityId: denial.id,
      denialId: denial.id,
      claimId: id,
      action: "DOCUMENT_ACCEPTED",
      actor: "human",
      actorName: user.id,
      payload: { operation, document_hash: meta.sha256, job_id: job.id, field_count: fields.length },
    });
    return { state: "accepted", denialId: denial.id };
  });
}

async function advance(db, user, row, meta, assets, env) {
  const info = row.detail ?? {};
  const now = Date.now();
  if (row.state !== "idle" && (now - info.started > 180000 || info.polls >= 36))
    throw new ProviderFault("POLL_LIMIT");
  const provider = env.provider(meta, assets);
  if (row.state === "idle") {
    const parseId = await provider.parse(assets.bytes, meta);
    return {
      state: "parsing",
      documentId: meta.id,
      sha256: meta.sha256,
      parseId,
      started: now,
      polls: 0,
      model: env.mode === "live" ? "ultra-2" : "Tesseract (offline replay)",
      version: configVersion,
    };
  }
  const parse = row.state === "parsing";
  const status = await provider.status(parse ? "parse" : "extract", parse ? info.parseId : info.extractId);
  if (["queued", "processing"].includes(status))
    return { state: row.state, polls: info.polls + 1, providerStatus: status };
  if (status !== "completed") throw new ProviderFault("JOB_" + status.toUpperCase());
  if (parse)
    return {
      state: "extracting",
      extractId: await provider.extract(info.parseId),
      providerStatus: "queued",
      polls: info.polls + 1,
    };
  const raw = await provider.results(info.parseId, info.extractId);
  const proposal = normalize(raw, meta, assets.ocr);
  const { claimId, issues } = await validateRecord(db, user, proposal, env.today?.() ?? todayIso());
  let claimSummary = null;
  if (claimId && !issues.length) {
    const { claim_number, payer_name, service_date, total_charged, expected_denied_amount } =
      await db.entities.Claim.get(claimId);
    claimSummary = { claim_number, payer_name, service_date, total_charged, expected_denied_amount };
  }
  return {
    claimSummary,
    state: issues.length ? "review" : "ready",
    proposal,
    claimId,
    issues,
    finished: Date.now(),
    providerStatus: "completed",
  };
}

// Exactly one pre-provisioned slot per approved hash and mode. No check-then-create
// race, implicit upsert or lock expiry. A crashed worker leaves the slot locked.
export async function documents(context, input, env) {
  const db = requireReviewer(context);
  const cmd = request.parse(input);
  const user = context.user;
  if (cmd.action === "list") {
    const rows = await getRows(db, { reviewer_id: user.id, mode: env.mode });
    return catalog.map((meta) =>
      summary(
        meta,
        rows.find((r) => r.content_hash === meta.sha256),
      ),
    );
  }
  const meta = catalog.find((c) => c.id === cmd.id);
  if (!meta) throw Error("Unknown synthetic PDF.");
  const matches = await getRows(db, { content_hash: meta.sha256, mode: env.mode });
  const row = matches[0];
  if (
    matches.length !== 1 ||
    row.reviewer_id !== user.id ||
    row.mode !== env.mode ||
    row.content_hash !== meta.sha256
  )
    throw Error("A unique assigned document slot is required.");
  const assets = await env.load(meta);
  await verifyFile(assets.bytes, meta);
  if (cmd.action === "read") return { ...describe(meta, row), preview: assets.preview, pdf: assets.pdf };
  if (row.busy || row.revision !== cmd.revision) throw Error(busyMessage);
  const allowed = {
    advance: ["idle", "parsing", "extracting"],
    accept: ["ready"],
    dismiss: ["review", "ready"],
  };
  if (!allowed[cmd.action].includes(row.state)) throw Error("Invalid document transition.");
  if (cmd.action === "advance" && row.detail?.nextPoll > Date.now()) return describe(meta, row);
  const jobs = db.entities.DocumentJob;
  const guard = {
    id: row.id,
    content_hash: meta.sha256,
    reviewer_id: user.id,
    mode: env.mode,
    revision: row.revision,
    state: row.state,
  };
  const lock = await jobs.updateMany({ ...guard, busy: false }, { $set: { busy: true } });
  if (!lock.success || lock.updated !== 1) throw Error(busyMessage);
  let result;
  if (cmd.action === "accept") result = await accept(db, user, row, meta, env.today?.() ?? todayIso());
  else if (cmd.action === "dismiss") result = { state: "dismissed" };
  else {
    try {
      result = await advance(db, user, row, meta, assets, env);
    } catch (e) {
      result = { state: "blocked", failure: e instanceof ProviderFault ? e.code : "CHECK_PROVIDER_STATE" };
    }
  }
  const { state, ...patch } = result;
  const detail = { ...row.detail, ...patch };
  if (env.mode === "live" && ["parsing", "extracting"].includes(state)) {
    detail.nextPoll = Date.now() + Math.min(15000, 1000 * 2 ** Math.min(4, detail.polls));
  }
  if (cmd.action !== "advance") {
    detail.decisionBy = user.id;
    detail.decisionAt = new Date().toISOString();
  }
  const update = { state, detail, revision: row.revision + 1, busy: false };
  // The final slot write also stores each transition. Preserve the history across retries.
  update.history = [
    ...(row.history ?? []),
    { actor: user.id, at: new Date().toISOString(), from: row.state, to: state, action: cmd.action },
  ];
  const saved = await jobs.updateMany({ ...guard, busy: true }, { $set: update });
  if (!saved.success || saved.updated !== 1) throw Error(busyMessage);
  return describe(meta, { ...row, ...update });
}
