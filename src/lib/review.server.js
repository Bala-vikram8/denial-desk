import { reviewCommand } from "./review-command.js";
import { appealStatusFor, denialStatusFor } from "./module1.js";
import { classifyAdjustment } from "./module2.js";
import { validateAppealSubmission } from "./module1.server.js";
import { editRatio, editSummary } from "./diff.js";
import { daysBetween, todayIso } from "./sdk.js";
import { requireReviewer, withClaim, checkLink, digest } from "./workflow.server.js";
import { approvalContext } from "./approval-context.js";
import { logTransition } from "./audit.server.js";

const transitions = {
  approve: ["draft", "review", "approved", "review"],
  reject: ["draft", "review", "rejected", "triaged"],
  reopen: ["approved", "review", "draft", "review"],
  simulate: ["approved", "review", "submitted", "submitted"],
  resolve: ["submitted", "submitted"],
};

export async function review(context, input, recalibrate) {
  const db = requireReviewer(context);
  const data = reviewCommand.parse(input);
  const { Appeal, Denial, Payer } = db.entities;
  const initial = await Appeal.get(data.appealId);
  return withClaim(db, context.user, initial.claim_id, data.command, async (claim, begin, operation) => {
    const appeal = await Appeal.get(data.appealId);
    const denial = await Denial.get(appeal.denial_id);
    const payer = await Payer.get(claim.payer_id);
    checkLink(claim, denial, payer);
    const [from, stage, status = data.outcome, next = data.outcome] = transitions[data.command];
    const carc = denial.carc_code ?? denial.denial_code;
    if (
      appeal.claim_id !== claim.id ||
      appeal.claim_number !== claim.claim_number ||
      appeal.payer_name !== payer.name ||
      appeal.denial_code !== carc ||
      appeal.updated_date !== data.version ||
      appeal.status !== from ||
      denial.status !== stage ||
      appeal.appeal_status !== appealStatusFor(from) ||
      denial.denial_status !== denialStatusFor(stage) ||
      !classifyAdjustment(carc).appealable ||
      !carc
    ) {
      throw new Error("Stale review or inconsistent claim links. Refresh and review.");
    }
    const patch = { status, appeal_status: appealStatusFor(status) };
    const related = { status: next, denial_status: denialStatusFor(next) };
    if (data.command === "approve" || data.command === "simulate") {
      if (claim.claim_status !== "DENIED" || claim.status !== "denied")
        throw new Error("Claim is not denied.");
      const text = data.text ?? appeal.final_text;
      if (!text?.trim()) throw new Error("Missing approved letter.");
      const quote = appeal.clinical_evidence_quote;
      const verified = await validateAppealSubmission(
        db,
        denial.id,
        { clinical_evidence_quote: quote, draft_text: text },
        { actorName: context.user.id },
      );
      const { grounding } = verified;
      const snapshot = (c, d, p) => approvalContext({
        appeal, claim: c, denial: d, payer: p,
        reviewer: context.user.id, text, quote,
      });
      const hash = await digest(snapshot(claim, denial, payer));
      // Validation rereads records. Reject if the decision context changed between reads.
      // The claim lock serializes cooperating writers, not all external administrative writes.
      if (hash !== await digest(snapshot(verified.claim, verified.denial, verified.payer))) {
        throw new Error("Approval context changed during validation. Refresh and review.");
      }
      if (data.command === "approve") {
        const original = appeal.ai_draft_text || appeal.ai_draft || "";
        Object.assign(patch, {
          final_text: text,
          grounding,
          grounding_status: grounding.status,
          edit_ratio: editRatio(original, text),
          edit_summary: editSummary(original, text),
          approved_at: new Date().toISOString(),
          approved_by: context.user.id,
          approval_hash: hash,
        });
      } else {
        if (appeal.approved_by !== context.user.id || !appeal.approved_at || hash !== appeal.approval_hash) {
          await logTransition(db, {
            entityType: "appeal", entityId: appeal.id, appealId: appeal.id,
            claimId: claim.id, denialId: denial.id, actor: "human",
            actorName: context.user.id, action: "STALE_APPROVAL_BLOCKED",
            payload: { operation, rule: "APPROVAL_CONTEXT_MISMATCH" },
          });
          throw new Error("Approval missing or stale. Return to review before submission.");
        }
        patch.submitted_at = todayIso();
      }
    }
    if (data.command === "reopen") {
      // Preserve the draft and prior audit event, but remove the executable approval.
      Object.assign(patch, { approved_by: "", approved_at: "", approval_hash: "" });
    }
    if (data.command === "resolve") {
      if (
        !appeal.approval_hash ||
        !Number.isFinite(denial.denied_amount) ||
        data.recovered > denial.denied_amount ||
        (status === "upheld" && data.recovered !== 0)
      ) {
        throw new Error("Invalid recovery or missing approval.");
      }
      const resolution = { recovered_amount: data.recovered, resolved_date: todayIso() };
      Object.assign(patch, resolution);
      Object.assign(related, resolution, { days_to_resolve: daysBetween(denial.denial_date) });
    }
    const metadata = {
      appeal_id: appeal.id,
      denial_id: denial.id,
      from,
      status,
      next,
      approval_hash: patch.approval_hash ?? appeal.approval_hash,
      recovered: data.recovered,
      ...(data.command === "reopen" ? { previous_approval_hash: appeal.approval_hash, previous_approved_by: appeal.approved_by } : {}),
    };
    await begin(metadata);
    await Appeal.update(appeal.id, patch);
    await Denial.update(denial.id, related);
    await logTransition(db, {
      entityType: "appeal",
      entityId: appeal.id,
      appealId: appeal.id,
      claimId: claim.id,
      denialId: denial.id,
      actor: "human",
      actorName: context.user.id,
      action: data.command === "simulate" ? "Appeal submission simulated" : data.command === "reopen" ? "Appeal returned to review" : "Appeal " + status,
      payload: { operation, ...metadata },
    });
    if (data.command === "resolve") {
      await recalibrate(db, { payerName: payer.name, carcCode: carc, actorName: context.user.id });
    }
    return { id: appeal.id, status };
  });
}
