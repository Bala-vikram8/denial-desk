import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import {
  denialStatusFor,
  appealStatusFor,
  roundMoney,
  roundPercent,
} from "@/lib/module1";
import { validateAppealSubmission } from "@/lib/module1.server";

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

// Module 1: every transition writes an append-only row.
const log = (base44, actorEmail, body) =>
  base44.entities.ActivityLog.create({
    actor_name: actorEmail,
    performed_at: new Date().toISOString(),
    payload: {},
    ...body,
  });

/* ------------------------------------------------------------------ *
 * Pre-submission scrub: payer rules in, risk score and fixes out.
 * ------------------------------------------------------------------ */
export const scrubClaim = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ claimId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const claim = await base44.entities.Claim.get(data.claimId);
    const payers = asArray(await base44.entities.Payer.list());
    const payer = payers.find((p) => p.name === claim.payer_name);

    const result = await invoke(
      base44,
      `You are a certified professional coding auditor reviewing a claim BEFORE it is submitted to a payer.

CLAIM
Claim number: ${claim.claim_number}
Payer: ${claim.payer_name} (${payer?.payer_type ?? "Commercial"}, appeal window ${payer?.appeal_window_days ?? 90} days, timely filing ${payer?.timely_filing_days ?? 90} days)
Provider: ${claim.provider_name} (${claim.provider_specialty})
Service date: ${claim.service_date}
Claim type: ${claim.claim_type}
CPT: ${(claim.cpt_codes || []).join(", ")}
ICD-10: ${(claim.icd_codes || []).join(", ")}
Modifiers: ${(claim.modifiers || []).join(", ") || "none"}
Billed: $${claim.billed_amount}
Prior auth on file: ${claim.prior_auth_on_file ? "yes" : "no"}
Eligibility verified: ${claim.eligibility_verified ? "yes" : "no"}

PAYER RULES ON FILE
${payer?.policy_summary ?? "Standard commercial edit rules apply."}

Audit this claim for the denial risks that realistically cause CO-16, CO-97, PR-27, CO-29, CO-50 or CO-11 denials. Be specific and operational: each flag names the exact field at fault; each fix is an action a biller can take right now. Do not invent codes that are not on the claim. risk_score is 0-100 (higher = likelier denial). Return 0-4 flags; an empty flags array means the claim is clean.`,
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
      status: flags.length ? "needs_fix" : "ready",
      claim_status: "SUBMITTED",
      total_charged: roundMoney(claim.total_charged ?? claim.billed_amount),
    };
    await base44.entities.Claim.update(claim.id, patch);
    await log(base44, context.user?.email, {
      claim_id: claim.id,
      entity_id: claim.id,
      entity_type: "claim",
      actor: "ai",
      action: "Claim scrubbed",
      detail: `Risk ${risk}/100 · ${flags.length} flag${flags.length === 1 ? "" : "s"} · ${flags[0] ?? "no issues found"}`,
      payload: { risk_score: risk, risk_level: patch.risk_level, flags, status: patch.status },
      occurred_at: new Date().toISOString(),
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
    const [claim, payers] = await Promise.all([
      denial.claim_id ? base44.entities.Claim.get(denial.claim_id).catch(() => null) : null,
      base44.entities.Payer.list().then(asArray),
    ]);
    const payer = payers.find((p) => p.name === denial.payer_name);

    const result = await invoke(
      base44,
      `You triage denied healthcare claims. Classify this denial and estimate how winnable an appeal is.

DENIAL
Payer: ${denial.payer_name}
CARC code: ${denial.denial_code}
Payer's stated reason (verbatim, may be vague or contradict the claim data): "${denial.denial_reason}"
Denied amount: $${denial.denied_amount}
Denial date: ${denial.denial_date}
Appeal deadline: ${denial.appeal_deadline ?? "unknown"}

CLAIM CONTEXT
${claim ? `Claim ${claim.claim_number} · ${claim.provider_name} (${claim.provider_specialty}) · service date ${claim.service_date} · CPT ${(claim.cpt_codes || []).join(", ")} · ICD-10 ${(claim.icd_codes || []).join(", ")} · modifiers ${(claim.modifiers || []).join(", ") || "none"} · prior auth ${claim.prior_auth_on_file ? "on file" : "not on file"} · eligibility ${claim.eligibility_verified ? "verified" : "unverified"} · billed $${claim.billed_amount}` : "Claim record unavailable."}

PAYER POLICY
${payer?.policy_summary ?? "Standard payer appeal rules."}

Pick the single best category. win_probability is an integer percentage from 0 to 100 (for example 72, never 0.72) and should reflect the documentary evidence, not optimism. difficulty is the effort to build a winning appeal package. analysis explains the gap between what the payer said and what the claim data shows — flag contradictions explicitly. recommended_action is the next concrete step (corrected claim vs. written appeal vs. write-off).`,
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
      ai_win_probability: win,
      ai_expected_value: Math.round((Number(denial.denied_amount) || 0) * (win / 100)),
      ai_confidence: toPercent(result?.confidence),
      ai_analysis: result?.analysis ?? "",
      ai_recommended_action: result?.recommended_action ?? "",
      ai_triaged_at: new Date().toISOString(),
      status: denial.status === "queued" ? "triaged" : denial.status,
      carc_code: denial.carc_code ?? denial.denial_code,
      at_risk_amount: roundMoney(denial.at_risk_amount ?? denial.denied_amount),
      win_probability: roundPercent(win),
      denial_status: denialStatusFor(denial.status === "queued" ? "triaged" : denial.status),
    };
    await base44.entities.Denial.update(denial.id, patch);
    await log(base44, context.user?.email, {
      denial_id: denial.id,
      claim_id: denial.claim_id,
      entity_id: denial.id,
      entity_type: "denial",
      actor: "ai",
      action: "Denial triaged",
      detail: `${result?.category ?? "Unclassified"} · ${win}% win probability · expected value $${patch.ai_expected_value}`,
      payload: {
        ai_category: patch.ai_category,
        win_probability: patch.win_probability,
        at_risk_amount: patch.at_risk_amount,
        denial_status: patch.denial_status,
      },
      occurred_at: new Date().toISOString(),
    });

    return { ...patch, denial_id: denial.id };
  });

/* ------------------------------------------------------------------ *
 * Appeal drafting: denial code + payer policy in, letter out.
 * The draft is stored verbatim and never overwritten.
 * ------------------------------------------------------------------ */
export const draftAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ denialId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const denial = await base44.entities.Denial.get(data.denialId);
    const [claim, payers] = await Promise.all([
      denial.claim_id ? base44.entities.Claim.get(denial.claim_id).catch(() => null) : null,
      base44.entities.Payer.list().then(asArray),
    ]);
    const payer = payers.find((p) => p.name === denial.payer_name);

    const result = await invoke(
      base44,
      `Write a formal first-level appeal letter for a denied medical claim, ready for a billing specialist to edit and sign.

DENIAL
Payer: ${denial.payer_name}
CARC: ${denial.denial_code} — ${denial.denial_reason}
Denied amount: $${denial.denied_amount}
Denial date: ${denial.denial_date}
Appeal deadline: ${denial.appeal_deadline ?? "per plan terms"}
Claim number: ${denial.claim_number}

CLAIM
Patient: ${claim?.patient_name ?? denial.patient_name} (DOB ${claim?.patient_dob ?? "on file"})
Provider: ${claim?.provider_name ?? denial.provider_name} (${claim?.provider_specialty ?? ""})
Service date: ${claim?.service_date ?? denial.service_date}
CPT: ${(claim?.cpt_codes || []).join(", ") || "n/a"}
ICD-10: ${(claim?.icd_codes || []).join(", ") || "n/a"}
Modifiers: ${(claim?.modifiers || []).join(", ") || "none"}
Billed: $${claim?.billed_amount ?? denial.denied_amount}
Prior authorization on file: ${claim?.prior_auth_on_file ? "yes" : "no"}
Eligibility verified on date of service: ${claim?.eligibility_verified ? "yes" : "no"}

PAYER POLICY LANGUAGE TO CITE
${payer?.policy_summary ?? "Standard commercial appeals process."}
Appeal window: ${payer?.appeal_window_days ?? 90} days. Submission channel: ${payer?.portal ?? "payer portal"}.

Also return evidence_quote: one to two verbatim sentences from the clinical documentation that support medical necessity for this service. This is mandatory when the denial is a clinical necessity code such as CO-50; derive it only from the claim facts above and never invent findings.

Requirements: 250-400 words, plain business letter (no markdown headers, no placeholders like [Name]). Address the payer's appeals department. Open by identifying the claim and the denial code. Then make the argument: tie the documentation to the payer's own policy and the specific CARC code. Where the payer's stated reason contradicts the claim data, say so factually. State the amount in dispute and the requested action (reprocess and pay). Close with contact details for the billing team at Northpoint Medical Group. Do not fabricate clinical facts beyond what is given.`,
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
    const evidenceQuote = String(result?.evidence_quote ?? "").trim();

    // Module 1: the guardrail runs before the Appeals row exists.
    await validateAppealSubmission(
      base44,
      denial.id,
      { clinical_evidence_quote: evidenceQuote },
      { actorName: context.user?.email },
    );

    const appeal = await base44.entities.Appeal.create({
      denial_id: denial.id,
      claim_id: denial.claim_id,
      claim_number: denial.claim_number,
      payer_name: denial.payer_name,
      denial_code: denial.denial_code,
      ai_draft: letter,
      ai_draft_text: letter,
      clinical_evidence_quote: evidenceQuote,
      final_text: "",
      status: "draft",
      appeal_status: appealStatusFor("draft"),
      citations: Array.isArray(result?.citations) ? result.citations.slice(0, 6) : [],
      reviewer_note: result?.argument_summary ?? "",
      generated_at: new Date().toISOString(),
    });
    await base44.entities.Denial.update(denial.id, {
      status: "review",
      denial_status: denialStatusFor("review"),
    });
    await log(base44, context.user?.email, {
      denial_id: denial.id,
      claim_id: denial.claim_id,
      appeal_id: appeal.id,
      entity_id: appeal.id,
      entity_type: "appeal",
      actor: "ai",
      action: "Appeal draft generated",
      detail: `${letter.split(/\s+/).length} words citing ${denial.denial_code} · awaiting human review`,
      payload: {
        denial_id: denial.id,
        appeal_status: appeal.appeal_status,
        clinical_evidence_quote: evidenceQuote || null,
      },
      occurred_at: new Date().toISOString(),
    });

    return appeal;
  });

/* ------------------------------------------------------------------ *
 * Appeal review: approve, reject or record the payer's decision.
 * Every write re-runs the Module 1 guardrail first.
 * ------------------------------------------------------------------ */
const AppealPatch = z.object({
  status: z.enum(["draft", "approved", "submitted", "overturned", "upheld", "rejected"]).optional(),
  final_text: z.string().optional(),
  submitted_at: z.string().optional(),
  resolved_date: z.string().optional(),
  reviewer_note: z.string().optional(),
  edit_ratio: z.number().optional(),
  edit_summary: z.string().optional(),
  recovered_amount: z.number().optional(),
  clinical_evidence_quote: z.string().optional(),
});

const DenialPatch = z.object({
  status: z
    .enum(["queued", "triaged", "drafting", "review", "submitted", "overturned", "upheld", "written_off"])
    .optional(),
  resolved_date: z.string().optional(),
  days_to_resolve: z.number().optional(),
  recovered_amount: z.number().optional(),
  hours_saved: z.number().optional(),
});

export const updateAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      appealId: z.string().min(1),
      patch: AppealPatch,
      denialPatch: DenialPatch.optional(),
      action: z.string().min(1),
      detail: z.string().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const appeal = await base44.entities.Appeal.get(data.appealId);

    const updated = await validateAppealSubmission(
      base44,
      appeal.denial_id,
      { clinical_evidence_quote: data.patch.clinical_evidence_quote ?? appeal.clinical_evidence_quote },
      { actorName: context.user?.email },
    );
    const denial = updated.denial;

    const nextAppealStatus = data.patch.status ?? appeal.status;
    const appealPatch = {
      ...data.patch,
      appeal_status: appealStatusFor(nextAppealStatus),
      ai_draft_text: appeal.ai_draft_text || appeal.ai_draft || "",
      clinical_evidence_quote:
        data.patch.clinical_evidence_quote ?? appeal.clinical_evidence_quote,
    };

    // final_text is required: keep the reviewed letter once a human signs off.
    if (!appealPatch.final_text) {
      appealPatch.final_text =
        data.patch.status === "rejected" ? "" : appeal.final_text || appeal.ai_draft_text || "";
    }

    await base44.entities.Appeal.update(appeal.id, appealPatch);

    if (data.denialPatch) {
      await base44.entities.Denial.update(denial.id, {
        ...data.denialPatch,
        denial_status: denialStatusFor(data.denialPatch.status ?? denial.status),
      });
    }

    await log(base44, context.user?.email, {
      denial_id: denial.id,
      claim_id: denial.claim_id,
      appeal_id: appeal.id,
      entity_id: appeal.id,
      entity_type: "appeal",
      actor: "human",
      action: data.action,
      detail: data.detail ?? "",
      payload: {
        appeal_status: appealPatch.appeal_status,
        status: appealPatch.status ?? appeal.status,
        clinical_evidence_quote: appealPatch.clinical_evidence_quote || null,
        recovered_amount: appealPatch.recovered_amount ?? null,
      },
      occurred_at: new Date().toISOString(),
    });

    return { ...appeal, ...appealPatch };
  });