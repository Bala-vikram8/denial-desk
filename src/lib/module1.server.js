import { todayIso } from "./sdk.js";
import { logTransition } from "./audit.server.js";
import { checkDeadlines, checkLink } from "./workflow.server.js";
// Module 1 — deterministic pre-commit validation for the Appeals table.
// Application checks. The PostgreSQL example is a separate reference design.
import { normalizeCarc, isUnappealableCarc, requiresClinicalEvidence } from "./module1.js";
import { verifyAppealGrounding } from "./module3.js";

export class Module1Violation extends Error {
  constructor(message, context = {}) {
    super(message);
    this.name = "Module1Violation";
    this.statusCode = 422;
    this.context = context;
  }
}

/** Load the denial and walk up to its claim and payer. */
export async function loadAppealContext(base44, denialId) {
  const denial = await base44.entities.Denial.get(denialId);
  const claim = denial?.claim_id ? await base44.entities.Claim.get(denial.claim_id).catch(() => null) : null;
  const payer = claim?.payer_id ? await base44.entities.Payer.get(claim.payer_id) : null;
  return { denial, claim, payer };
}

/**
 * validateAppealSubmission — the pre-commit guardrail.
 * Applies eligibility rules during drafting and rechecks evidence at sign-off.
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
  if (payload.draft_text !== undefined) {
    if (!draftText) await reject("EMPTY_DRAFT", "A nonempty appeal is required.");
    if (!quote || quote !== claim.clinical_evidence_quote?.trim()) {
      await reject("SOURCE_MISMATCH", "Evidence must match the protected claim record.");
    }
    try {
      checkLink(claim, denial, payer);
      checkDeadlines(claim, denial, payer, todayIso());
    } catch (error) {
      await reject("REVIEW_REQUIRED", error.message);
    }
    const grounding = verifyAppealGrounding({
      draftText,
      clinicalEvidenceQuote: quote,
      payerContractTerms: {
        timely_filing_days: payer.contract_terms?.timely_filing_days ?? payer.timely_filing_days,
      },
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
        payload: { status: grounding.status, stage: "approval" },
      });
      throw new Module1Violation(`Module 3 grounding verification failed: ${grounding.failures[0]}`, {
        rule: "GROUNDING_FAILED",
        denialId,
      });
    }
    return { denial, claim, payer, grounding };
  }

  return { denial, claim, payer };
}
