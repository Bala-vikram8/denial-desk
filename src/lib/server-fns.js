import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { editRatio, editSummary } from "@/lib/diff";
import { todayIso } from "@/lib/sdk";
import {
  GuardrailError,
  logTransition,
  optional,
  round2,
  validateAppealSubmission,
} from "@/lib/module1.server";

export const getServerInfo = createServerFn({ method: "GET" }).handler(async () => ({
  renderedAt: new Date().toISOString(),
}));

const asArray = (result) => (Array.isArray(result) ? result : result?.items ?? []);

// Models occasionally answer 0-1 instead of 0-100; normalize either way.
const toPercent = (value) => {
  const n = Number(value) || 0;
  return Math.max(0, Math.min(100, Math.round(n > 0 && n <= 1 ? n * 100 : n)));
};

const modelJson = (properties, required) => ({ type: "object", properties, required });

const invoke = (base44, prompt, schema) =>
  base44.asServiceRole.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema });

const log = (base44, context, body) =>
  logTransition(base44, { actor_name: context.user?.email, ...body });

/* ------------------------------------------------------------------ *
 * Pre-submission scrub: payer rules in, risk score and fixes out.
 * ------------------------------------------------------------------ */
export const scrubClaim = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ claimId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const claim = await base44.entities.Claim.get(data.claimId);
    const payer = claim.payer_id ? await optional(base44.entities.Payer.get(claim.payer_id)) : null;

    const result = await invoke(
      base44,
      `You are a certified professional coding auditor reviewing a claim BEFORE it is submitted to a payer.

CLAIM
Claim number: ${claim.claim_number}
Payer: ${claim.payer_name} (${payer?.payer_type ?? "Commercial"}, appeal window ${payer?.appeal_window_days ?? 90} days, timely filing ${payer?.contract_terms?.timely_filing_days ?? payer?.timely_filing_days ?? 90} days)
Provider: ${claim.provider_name} (${claim.provider_specialty})
Service date: ${claim.service_date}
Claim type: ${claim.claim_type}
CPT: ${claim.cpt_code}
ICD-10: ${claim.icd10_code}
Modifiers: ${(claim.modifiers || []).join(", ") || "none"}
Charged: $${claim.total_charged} · Allowed: $${claim.total_allowed}
Prior auth on file: ${claim.prior_auth_on_file ? "yes" : "no"}
Eligibility verified: ${claim.eligibility_verified ? "yes" : "no"}
Payer prior-auth CPT list: ${(payer?.contract_terms?.requires_prior_auth_cpts || []).join(", ") || "none on file"}

PAYER RULES ON FILE
${payer?.policy_summary ?? "Standard commercial edit rules apply."}

Audit this claim for the denial risks that realistically cause CO-16, CO-97, PR-27, CO-29, CO-50, CO-45 or CO-11 denials. Be specific and operational: each flag names the exact field at fault; each fix is an action a biller can take right now. Do not invent codes that are not on the claim. risk_score is 0-100 (higher = likelier denial). Return 0-4 flags; an empty flags array means the claim is clean.`,
      modelJson(
        {
          risk_score: { type: "number" },
          risk_level: { type: "string", enum: ["low", "medium", "high"] },
          flags: { type: "array", items: { type: "string" } },
          fixes: { type: "array", items: { type: "string" } },
          summary: { type: "string" },
        },
        ["risk_score", "risk_level", "flags", "fixes", "summary"],
      ),
    );

    const flags = Array.isArray(result?.flags) ? result.flags.slice(0, 5) : [];
    const fixes = Array.isArray(result?.fixes) ? result.fixes.slice(0, 5) : [];
    const risk = Math.max(0, Math.min(100, Math.round(Number(result?.risk_score) || 0)));
    const level = risk >= 65 ? "high" : risk >= 35 ? "medium" : "low";

    const patch = {
      risk_score: risk,
      risk_level: result?.risk_level ?? level,
      scrub_flags: flags,
      scrub_fixes: fixes,
      scrub_summary: result?.summary ?? "",
      scrubbed_at: new Date().toISOString(),
      pipeline_stage: flags.length ? "needs_fix" : "ready",
    };
    await base44.entities.Claim.update(claim.id, patch);
    await log(base44, context, {
      entity_type: "claim",
      entity_id: claim.id,
      claim_id: claim.id,
      actor: "ai",
      action: "Claim scrubbed",
      detail: `Risk ${risk}/100 · ${flags.length} flag${flags.length === 1 ? "" : "s"} · ${flags[0] ?? "no issues found"}`,
      payload: {
        risk_score: risk,
        pipeline_stage: patch.pipeline_stage,
        flags,
        total_charged: claim.total_charged,
      },
    });

    return { ...patch, claim_id: claim.id };
  });

/* ------------------------------------------------------------------ *
 * Denial triage: free-text reason in, category + expected value out.
 * ------------------------------------------------------------------ */
export const triageDenial = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ denialId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const denial = await base44.entities.Denial.get(data.denialId);
    const claim = denial.claim_id ? await optional(base44.entities.Claim.get(denial.claim_id)) : null;
    const payer = claim?.payer_id ? await optional(base44.entities.Payer.get(claim.payer_id)) : null;

    const result = await invoke(
      base44,
      `You triage denied healthcare claims. Classify this denial and estimate how winnable an appeal is.

DENIAL
Payer: ${denial.payer_name}
CARC code: ${denial.carc_code}
Payer's stated reason (verbatim, may be vague or contradict the claim data): "${denial.denial_reason}"
Amount at risk: $${denial.at_risk_amount}
Denial date: ${denial.denial_date}
Appeal deadline: ${denial.appeal_deadline ?? "unknown"}

CLAIM CONTEXT
${claim ? `Claim ${claim.claim_number} · ${claim.provider_name} (${claim.provider_specialty}) · service date ${claim.service_date} · CPT ${claim.cpt_code} · ICD-10 ${claim.icd10_code} · modifiers ${(claim.modifiers || []).join(", ") || "none"} · prior auth ${claim.prior_auth_on_file ? "on file" : "not on file"} · eligibility ${claim.eligibility_verified ? "verified" : "unverified"} · charged $${claim.total_charged} · allowed $${claim.total_allowed}` : "Claim record unavailable."}

PAYER POLICY
${payer?.policy_summary ?? "Standard payer appeal rules."}

Pick the single best category. win_probability is an integer percentage from 0 to 100 (for example 72, never 0.72) and should reflect the documentary evidence, not optimism. difficulty is the effort to build a winning appeal package. analysis explains the gap between what the payer said and what the claim data shows — flag contradictions explicitly, and say so when CARC CO-45 makes the denial a contractual write-off rather than a disputable denial. recommended_action is the next concrete step (corrected claim vs. written appeal vs. write-off).`,
      modelJson(
        {
          category: {
            type: "string",
            enum: [
              "Coding error",
              "Missing prior authorization",
              "Eligibility / coverage",
              "Timely filing",
              "Duplicate claim",
              "Medical necessity",
              "Bundling / NCCI edit",
              "Documentation insufficient",
            ],
          },
          difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
          win_probability: { type: "number" },
          confidence: { type: "number" },
          analysis: { type: "string" },
          recommended_action: { type: "string" },
        },
        ["category", "difficulty", "win_probability", "confidence", "analysis", "recommended_action"],
      ),
    );

    const win = toPercent(result?.win_probability);
    const patch = {
      ai_category: result?.category,
      ai_difficulty: result?.difficulty ?? "medium",
      win_probability: win,
      ai_expected_value: Math.round((Number(denial.at_risk_amount) || 0) * (win / 100)),
      ai_confidence: toPercent(result?.confidence),
      ai_analysis: result?.analysis ?? "",
      ai_recommended_action: result?.recommended_action ?? "",
      ai_triaged_at: new Date().toISOString(),
      status: denial.status === "AWAITING_TRIAGE" ? "AWAITING_TRIAGE" : denial.status,
    };
    await base44.entities.Denial.update(denial.id, patch);
    await log(base44, context, {
      entity_type: "denial",
      entity_id: denial.id,
      denial_id: denial.id,
      claim_id: denial.claim_id,
      actor: "ai",
      action: "Denial triaged",
      detail: `${result?.category ?? "Unclassified"} · ${win}% win probability · expected value $${patch.ai_expected_value}`,
      payload: {
        carc_code: denial.carc_code,
        ai_category: patch.ai_category,
        win_probability: win,
        ai_expected_value: patch.ai_expected_value,
        status: patch.status,
      },
    });

    return { ...patch, denial_id: denial.id };
  });

/* ------------------------------------------------------------------ *
 * Appeal drafting: Module 1 guardrails run first, then the letter.
 * The draft is stored verbatim and never overwritten.
 * ------------------------------------------------------------------ */
export const draftAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      denialId: z.string().min(1),
      clinicalEvidenceQuote: z.string().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const { denial, claim, payer, clinical_evidence_quote } = await validateAppealSubmission(
      base44,
      data.denialId,
      { clinical_evidence_quote: data.clinicalEvidenceQuote },
    );

    const result = await invoke(
      base44,
      `Write a formal first-level appeal letter for a denied medical claim, ready for a billing specialist to edit and sign.

DENIAL
Payer: ${denial.payer_name}
CARC: ${denial.carc_code} — ${denial.denial_reason}
Amount at risk: $${denial.at_risk_amount}
Denial date: ${denial.denial_date}
Appeal deadline: ${denial.appeal_deadline ?? "per plan terms"}
Claim number: ${denial.claim_number}

CLAIM
Patient: ${claim.patient_name} (id ${claim.patient_id}, DOB ${claim.patient_dob ?? "on file"})
Provider: ${claim.provider_name} (${claim.provider_specialty})
Service date: ${claim.service_date}
CPT: ${claim.cpt_code}
ICD-10: ${claim.icd10_code}
Modifiers: ${(claim.modifiers || []).join(", ") || "none"}
Charged: $${claim.total_charged} · Contract allowed: $${claim.total_allowed}
Prior authorization on file: ${claim.prior_auth_on_file ? "yes" : "no"}
Eligibility verified on date of service: ${claim.eligibility_verified ? "yes" : "no"}
Verified clinical evidence on file: ${clinical_evidence_quote || "none supplied"}

PAYER POLICY LANGUAGE TO CITE
${payer?.policy_summary ?? "Standard commercial appeals process."}
Appeal window: ${payer?.appeal_window_days ?? 90} days. Submission channel: ${payer?.portal ?? "payer portal"}.

Requirements: 250-400 words, plain business letter (no markdown headers, no placeholders like [Name]). Address the payer's appeals department. Open by identifying the claim and the denial code. Then make the argument: tie the documentation to the payer's own policy and the specific CARC code. Where the payer's stated reason contradicts the claim data, say so factually. State the amount in dispute and the requested action (reprocess and pay). Close with contact details for the billing team at Northpoint Medical Group. Do not fabricate clinical facts beyond what is given. Also return evidence_quote: the verbatim clinical documentation sentence the argument rests on (copy the verified evidence above when supplied; return an empty string for purely administrative denials).`,
      modelJson(
        {
          letter: { type: "string" },
          citations: { type: "array", items: { type: "string" } },
          argument_summary: { type: "string" },
          evidence_quote: { type: "string" },
        },
        ["letter", "citations", "argument_summary", "evidence_quote"],
      ),
    );

    const letter = String(result?.letter ?? "").trim();
    const quote =
      clinical_evidence_quote ||
      String(result?.evidence_quote ?? "").trim() ||
      `No clinical documentation required — administrative denial under CARC ${denial.carc_code}.`;

    const appeal = await base44.entities.Appeal.create({
      denial_id: denial.id,
      claim_id: denial.claim_id,
      claim_number: denial.claim_number,
      payer_name: denial.payer_name,
      carc_code: denial.carc_code,
      clinical_evidence_quote: quote,
      ai_draft_text: letter,
      status: "PENDING_REVIEW",
      citations: Array.isArray(result?.citations) ? result.citations.slice(0, 6) : [],
      reviewer_note: result?.argument_summary ?? "",
      generated_at: new Date().toISOString(),
    });
    await base44.entities.Denial.update(denial.id, { status: "IN_APPEAL" });
    await log(base44, context, {
      entity_type: "appeal",
      entity_id: appeal.id,
      denial_id: denial.id,
      claim_id: denial.claim_id,
      appeal_id: appeal.id,
      actor: "ai",
      action: "Appeal draft generated",
      detail: `${letter.split(/\s+/).length} words citing ${denial.carc_code} · awaiting human review`,
      payload: {
        carc_code: denial.carc_code,
        clinical_evidence_quote: quote,
        denial_status: "IN_APPEAL",
        appeal_status: "PENDING_REVIEW",
      },
    });

    return appeal;
  });

/* ------------------------------------------------------------------ *
 * Human gate: approval re-runs the Module 1 guardrails pre-commit.
 * ------------------------------------------------------------------ */
export const approveAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ appealId: z.string().min(1), finalText: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const appeal = await base44.entities.Appeal.get(data.appealId);
    const final = data.finalText.trim();
    if (!final) throw new GuardrailError("The final letter cannot be empty.", "empty_final_text");

    await validateAppealSubmission(base44, appeal.denial_id, {
      clinical_evidence_quote: appeal.clinical_evidence_quote,
    });

    const ratio = editRatio(appeal.ai_draft_text || "", final);
    await base44.entities.Appeal.update(appeal.id, {
      final_text: final,
      status: "APPROVED",
      submitted_at: todayIso(),
      edit_ratio: ratio,
      edit_summary: editSummary(appeal.ai_draft_text || "", final),
    });
    await base44.entities.Denial.update(appeal.denial_id, { status: "IN_APPEAL" });
    await log(base44, context, {
      entity_type: "appeal",
      entity_id: appeal.id,
      denial_id: appeal.denial_id,
      claim_id: appeal.claim_id,
      appeal_id: appeal.id,
      actor: "human",
      action: "Appeal approved and submitted",
      detail: `${appeal.payer_name} · ${appeal.carc_code} · ${ratio}% of draft edited by reviewer`,
      payload: { appeal_status: "APPROVED", denial_status: "IN_APPEAL", edit_ratio: ratio },
    });

    return { appeal_id: appeal.id, edit_ratio: ratio, status: "APPROVED" };
  });

export const rejectAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ appealId: z.string().min(1), note: z.string().optional() }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const appeal = await base44.entities.Appeal.get(data.appealId);

    await base44.entities.Appeal.update(appeal.id, {
      status: "REJECTED",
      final_text: "",
      reviewer_note: data.note || "Rejected by reviewer — draft not usable",
    });
    await base44.entities.Denial.update(appeal.denial_id, { status: "AWAITING_TRIAGE" });
    await log(base44, context, {
      entity_type: "appeal",
      entity_id: appeal.id,
      denial_id: appeal.denial_id,
      claim_id: appeal.claim_id,
      appeal_id: appeal.id,
      actor: "human",
      action: "Appeal draft rejected",
      detail: "Draft discarded; denial returned to triage",
      payload: { appeal_status: "REJECTED", denial_status: "AWAITING_TRIAGE" },
    });

    return { appeal_id: appeal.id, status: "REJECTED" };
  });

export const recordAppealOutcome = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      denialId: z.string().min(1),
      appealId: z.string().min(1),
      outcome: z.enum(["overturned", "upheld"]),
      recoveredAmount: z.number().min(0).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const denial = await base44.entities.Denial.get(data.denialId);
    const recovered = round2(
      data.outcome === "overturned" ? data.recoveredAmount || denial.at_risk_amount : 0,
    );
    const days = Math.max(
      0,
      Math.round((Date.now() - new Date(denial.denial_date).getTime()) / 86400000),
    );

    await base44.entities.Appeal.update(data.appealId, {
      recovered_amount: recovered,
      resolved_date: todayIso(),
    });
    await base44.entities.Denial.update(denial.id, {
      status: "RESOLVED",
      outcome: data.outcome,
      resolved_date: todayIso(),
      days_to_resolve: days,
      recovered_amount: recovered,
      hours_saved: 0.75,
    });
    await log(base44, context, {
      entity_type: "denial",
      entity_id: denial.id,
      denial_id: denial.id,
      claim_id: denial.claim_id,
      appeal_id: data.appealId,
      actor: "human",
      action: data.outcome === "overturned" ? "Payer overturned the denial" : "Payer upheld the denial",
      detail: `$${recovered.toFixed(2)} recovered after ${days} days · outcome logged from payer response`,
      payload: {
        denial_status: "RESOLVED",
        outcome: data.outcome,
        recovered_amount: recovered,
        days_to_resolve: days,
      },
    });

    return { denial_id: denial.id, status: "RESOLVED", outcome: data.outcome, recovered };
  });