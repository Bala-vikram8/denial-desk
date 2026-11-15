/* ------------------------------------------------------------------ *
 * Module 1 — relational integrity and cross-table guardrails.
 * Every write path that touches an appeal runs through
 * validateAppealSubmission() before it commits.
 * ------------------------------------------------------------------ */

export const CLAIM_STATUSES = ["SUBMITTED", "DENIED", "PAID", "WRITTEN_OFF"];
export const APPEAL_BLOCKED_CLAIM_STATUSES = ["WRITTEN_OFF", "PAID"];
export const UNAPPEALABLE_CARC = ["CO-45"];
export const CLINICAL_NECESSITY_CARC = ["CO-50"];

export class GuardrailError extends Error {
  constructor(message, code = "MODULE_1") {
    super(message);
    this.name = "GuardrailError";
    this.code = code;
  }
}

export const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export const optional = async (promise, fallback = null) => {
  try {
    return await promise;
  } catch {
    return fallback;
  }
};

// Append-only audit row. ActivityLog is immutable at the RLS layer.
export const logTransition = (base44, entry) =>
  base44.entities.ActivityLog.create({
    entity_type: entry.entity_type,
    entity_id: String(entry.entity_id ?? ""),
    action: entry.action,
    payload: entry.payload ?? {},
    performed_at: new Date().toISOString(),
    actor: entry.actor ?? "system",
    actor_name: entry.actor_name,
    detail: entry.detail,
    claim_id: entry.claim_id,
    denial_id: entry.denial_id,
    appeal_id: entry.appeal_id,
  });

const blockAppeal = async (base44, denialId, reason, detail, payload = {}) => {
  await logTransition(base44, {
    entity_type: "appeal",
    entity_id: denialId,
    denial_id: denialId,
    action: "BLOCKED_INVALID_APPEAL",
    actor: "system",
    actor_name: "module-1-guardrail",
    detail,
    payload: { reason, ...payload },
  });
  throw new GuardrailError(detail, reason);
};

/* Deterministic pre-commit validation for every appeal write. */
export async function validateAppealSubmission(base44, denialId, payload = {}) {
  if (!denialId) {
    throw new GuardrailError("An appeal must reference a denial.", "missing_denial");
  }

  const denial = await base44.entities.Denial.get(denialId);
  if (!denial?.claim_id) {
    throw new GuardrailError("Denial has no parent claim on file.", "missing_claim");
  }
  const claim = await base44.entities.Claim.get(denial.claim_id);
  const payer = claim?.payer_id ? await optional(base44.entities.Payer.get(claim.payer_id)) : null;

  // a) A claim already paid or written off cannot be appealed.
  if (APPEAL_BLOCKED_CLAIM_STATUSES.includes(claim.status)) {
    await blockAppeal(
      base44,
      denialId,
      "claim_status",
      `Module 1 Guardrail Violation: Cannot appeal claim ${claim.claim_number} in status ${claim.status}.`,
      { claim_status: claim.status, claim_id: claim.id },
    );
  }

  // b) Contractual write-offs are not disputable denials.
  if (UNAPPEALABLE_CARC.includes(denial.carc_code)) {
    await blockAppeal(
      base44,
      denialId,
      "unappealable_carc",
      `Module 1 Guardrail Violation: CARC ${denial.carc_code} is a contractual write-off, not a disputable denial.`,
      { carc_code: denial.carc_code },
    );
  }

  // c) Clinical-necessity denials need verified evidence quoted verbatim.
  const quote = String(payload.clinical_evidence_quote ?? "").trim();
  if (CLINICAL_NECESSITY_CARC.includes(denial.carc_code) && !quote) {
    await blockAppeal(
      base44,
      denialId,
      "missing_clinical_evidence",
      `Module 1 Guardrail Violation: CARC ${denial.carc_code} requires a non-empty clinical evidence quote before an appeal can be drafted.`,
      { carc_code: denial.carc_code },
    );
  }

  return { denial, claim, payer, clinical_evidence_quote: quote };
}