import { logTransition } from "./audit.server.js";

export function requireReviewer(context) {
  const user = context.user;
  if (!user?.id || user.role !== "admin") {
    throw Object.assign(new Error("Reviewer access required."), { status: 403 });
  }
  return context.getBase44().asServiceRole;
}

export function assertOwner(claim, user) {
  if (!user?.id || user.role !== "admin" || (claim?.reviewer_id || claim?.created_by_id) !== user.id) {
    throw new Error("Claim is outside your review assignment.");
  }
}

export function checkLink(claim, denial, payer) {
  if (
    !claim?.id ||
    !denial?.id ||
    !claim.claim_number ||
    (denial.carc_code && denial.denial_code && denial.carc_code !== denial.denial_code) ||
    claim.id !== denial?.claim_id ||
    claim.claim_number !== denial.claim_number ||
    !payer?.id ||
    claim.payer_id !== payer.id ||
    !payer.name ||
    claim.payer_name !== payer.name ||
    denial.payer_name !== payer.name ||
    (denial.service_date && denial.service_date !== claim.service_date)
  ) {
    throw new Error("Claim, denial and payer must agree. Manual review required.");
  }
}

export function dateOnly(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function deadline(start, days) {
  if (!dateOnly(start) || !Number.isSafeInteger(days) || days <= 0 || days > 36500) {
    throw new Error("Missing or invalid filing rule.");
  }
  return new Date(Date.parse(start) + days * 86400000).toISOString().slice(0, 10);
}

export function checkDeadlines(claim, denial, payer, today) {
  // DTM*050 is receipt, not proof of a denial decision or the appeal clock.
  if (denial.event_key && denial.confirmed_denial_date !== denial.denial_date) {
    throw new Error("Remittance date requires independent confirmation.");
  }
  const terms = payer.contract_terms;
  for (const key of ["timely_filing_days", "appeal_window_days"]) {
    if (terms?.[key] != null && payer[key] != null && terms[key] !== payer[key]) {
      throw new Error("Conflicting payer rules.");
    }
  }
  const filing = deadline(claim.service_date, terms?.timely_filing_days ?? payer.timely_filing_days);
  const appeal = deadline(denial.denial_date, terms?.appeal_window_days ?? payer.appeal_window_days);
  if (
    !dateOnly(claim.submitted_date) ||
    claim.submitted_date < claim.service_date ||
    claim.submitted_date > filing ||
    claim.submitted_date > denial.denial_date ||
    denial.denial_date > today ||
    denial.appeal_deadline !== appeal ||
    today > appeal
  ) {
    throw new Error("Expired, missing or conflicting filing dates. Manual review required.");
  }
}

export async function digest(value) {
  const data = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

// The claim is the serialization boundary. Never steal an uncertain lock on timeout.
// A failed write can have committed remotely. Leave its operation ID for reconciliation.
export async function withClaim(db, user, id, command, work) {
  if (typeof id !== "string" || !id.trim()) throw new Error("Missing claim identity.");
  const claims = db.entities.Claim;
  const before = await claims.get(id);
  assertOwner(before, user);
  if (before.id !== id) throw new Error("Claim identity mismatch.");
  const operation = crypto.randomUUID();
  const lock = await claims.updateMany(
    { id, workflow_busy: { $ne: true } },
    { $set: { workflow_busy: true, workflow_operation: operation } },
  );
  if (!lock.success || lock.updated !== 1) throw new Error("Claim busy or awaiting reconciliation.");
  const release = async () => {
    const result = await claims.updateMany(
      { id, workflow_operation: operation, workflow_busy: true },
      { $set: { workflow_busy: false } },
    );
    if (!result.success || result.updated !== 1) throw new Error("Claim release requires reconciliation.");
  };
  const audit = (action, metadata) =>
    logTransition(db, {
      entityType: "claim",
      entityId: id,
      claimId: id,
      actor: "human",
      actorName: user.id,
      action,
      payload: { operation, command, ...metadata },
    });
  let writing = false;
  const begin = async (metadata = {}) => {
    await audit("WORKFLOW_INTENT", metadata);
    writing = true;
  };
  let result;
  try {
    const claim = await claims.get(id);
    assertOwner(claim, user);
    if (claim.workflow_operation !== operation || !claim.workflow_busy) throw new Error("Claim lock lost.");
    result = await work(claim, begin, operation);
    if (writing) await audit("WORKFLOW_COMPLETE");
  } catch (error) {
    if (!writing) {
      await release();
      throw error;
    }
    await audit("RECONCILIATION_REQUIRED").catch(() => {});
    throw new Error("Write outcome uncertain. Claim locked for reconciliation: " + operation);
  }
  await release();
  return result;
}
