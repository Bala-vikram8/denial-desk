// Module 1 — deterministic pre-commit validation for the Appeals table.
// Mirrors the plpgsql trigger documented on the architecture page.
import {
  normalizeCarc,
  isUnappealableCarc,
  requiresClinicalEvidence,
} from "@/lib/module1";
import { verifyAppealGrounding } from "@/lib/module3";

export class Module1Violation extends Error {
  constructor(message, context = {}) {
    super(message);
    this.name = "Module1Violation";
    this.statusCode = 422;
    this.context = context;
  }
}

/** Append-only transition log. Never updated, never deleted. */
export async function logTransition(base44, entry) {
  const now = new Date().toISOString();
  return base44.entities.ActivityLog.create({
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    action: entry.action,
    payload: entry.payload ?? {},
    performed_at: now,
    actor: entry.actor ?? "system",
    actor_name: entry.actorName ?? "system",
    detail: entry.detail ?? "",
    claim_id: entry.claimId,
    denial_id: entry.denialId,
    appeal_id: entry.appealId,
    occurred_at: now,
  });
}

/** Load the denial and walk up to its claim and payer. */
export async function loadAppealContext(base44, denialId) {
  const denial = await base44.entities.Denial.get(denialId);
  const claim = denial?.claim_id
    ? await base44.entities.Claim.get(denial.claim_id).catch(() => null)
    : null;
  const payers = await base44.entities.Payer.list();
  const rows = Array.isArray(payers) ? payers : payers?.items ?? [];
  const payer =
    rows.find((p) => claim?.payer_id && p.id === claim.payer_id) ??
    rows.find((p) => p.name === denial?.payer_name) ??
    null;
  return { denial, claim, payer };
}

/**
 * validateAppealSubmission — the pre-commit guardrail.
 * Runs before any Appeals row is created or updated. Every rejection writes an
 * immutable BLOCKED_INVALID_APPEAL row to ActivityLog and throws a hard error.
 */
export async function validateAppealSubmission(base44, denialId, payload = {}, options = {}) {
  const { denial, claim, payer } = await loadAppealContext(base44, denialId);
  const actorName = options.actorName ?? "system";

  const reject = async (rule, message, extra = {}) => {
    await logTransition(base44, {
      entityType: "appeal",
      entityId: denialId,
      denialId,
      claimId: denial?.claim_id,
      action: "BLOCKED_INVALID_APPEAL",
      actor: "system",
      actorName,
      detail: message,
      payload: {
        rule,
        denied_reason: message,
        carc_code: denial?.carc_code ?? denial?.denial_code ?? null,
        claim_status: claim?.claim_status ?? null,
        claim_id: denial?.claim_id ?? null,
        attempted_payload: {
          clinical_evidence_quote: payload.clinical_evidence_quote ?? null,
          status: payload.status ?? null,
        },
        ...extra,
      },
    });
    throw new Module1Violation(message, { rule, denialId });
  };

  if (!denial) {
    await reject("DENIAL_MISSING", `Denial ${denialId} does not exist, so no appeal can reference it.`);
  }

  // a) Parent claim already closed out of the appeals process.
  if (!claim) {
    await reject(
      "CLAIM_MISSING",
      `Denial ${denialId} has no parent claim on file, so the appeal cannot be validated.`,
    );
  }

  const claimStatus = String(claim.claim_status ?? "").toUpperCase();
  if (claimStatus === "WRITTEN_OFF" || claimStatus === "PAID") {
    await reject(
      "CLAIM_CLOSED",
      `Cannot appeal claim ${claim.claim_number ?? claim.id} in status ${claimStatus}.`,
      { claim_status: claimStatus },
    );
  }

  // b) Contractual write-off codes are not disputable denials.
  const carc = normalizeCarc(denial.carc_code ?? denial.denial_code);
  if (isUnappealableCarc(carc)) {
    await reject(
      "CARC_UNAPPEALABLE",
      `${carc} is a contractual adjustment, not an appealable denial. Rotate the balance to patient responsibility instead.`,
      { carc_code: carc },
    );
  }

  // c) Clinical necessity denials need a verbatim clinical evidence quote.
  const quote = String(payload.clinical_evidence_quote ?? "").trim();
  if (requiresClinicalEvidence(carc) && !quote) {
    await reject(
      "MISSING_CLINICAL_EVIDENCE",
      `${carc} is a clinical necessity denial. The appeal needs a verbatim clinical_evidence_quote before it can be filed.`,
      { carc_code: carc, payer: payer?.name ?? denial.payer_name },
    );
  }

  // d) Module 3: a letter being signed must pass the grounding verifier.
  const draftText = String(payload.draft_text ?? "").trim();
  if (draftText) {
    const grounding = verifyAppealGrounding({
      draftText,
      clinicalEvidenceQuote: quote,
      payerContractTerms: payer?.contract_terms ?? { timely_filing_days: payer?.timely_filing_days },
      carcCode: carc,
    });
    if (grounding.status === "FAILED_UNGROUNDED_ASSERTION") {
      await logTransition(base44, {
        entityType: "appeal",
        entityId: denialId,
        denialId,
        claimId: denial?.claim_id,
        action: "FAILED_GROUNDING_VERIFICATION",
        actor: "system",
        actorName,
        detail: grounding.failures.join(" "),
        payload: { grounding, stage: "approval" },
      });
      throw new Module1Violation(
        `Module 3 grounding verification failed: ${grounding.failures[0]}`,
        { rule: "GROUNDING_FAILED", denialId, grounding },
      );
    }
  }

  return { denial, claim, payer };
}