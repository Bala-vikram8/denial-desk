import { todayIso } from "./sdk.js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { denialStatusFor, appealStatusFor, roundMoney, roundPercent } from "@/lib/module1";
import { validateAppealSubmission } from "@/lib/module1.server";
import { ingest } from "./ingest.server.js";
import { review } from "./review.server.js";
import { reviewCommand } from "./review-command.js";
import { requireReviewer, withClaim, checkLink, deadline } from "./workflow.server.js";
import {
  classifyAdjustment,
  buildHistoryIndex,
  calibrateWinProbability,
  categoryForCarc,
  timelyFilingDaysFor,
} from "@/lib/module2";
import { verifyAppealGrounding } from "@/lib/module3";
import { runSelfTest } from "@/lib/selftest.server";

export const getServerInfo = createServerFn({ method: "GET" }).handler(async () => ({
  renderedAt: new Date().toISOString(),
}));

const asArray = (result) => (Array.isArray(result) ? result : (result?.items ?? []));

// Models occasionally answer 0-1 instead of 0-100; normalize either way.
const toPercent = (value) => {
  const n = Number(value) || 0;
  return Math.max(0, Math.min(100, Math.round(n > 0 && n <= 1 ? n * 100 : n)));
};

const modelJson = (properties, required) => ({ type: "object", properties, required });

const invoke = (base44, prompt, schema) =>
  base44.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema });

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
  .validator(z.object({ claimId: z.string().min(1).max(128) }))
  .handler(async ({ data, context }) => {
    const base44 = requireReviewer(context);
    return withClaim(base44, context.user, data.claimId, "scrub", async (claim, begin) => {
      if (
        claim.claim_status !== "SUBMITTED" ||
        !["intake", "scrubbing", "needs_fix", "ready"].includes(claim.status)
      ) {
        throw new Error("Only unsubmitted claims can be scrubbed.");
      }
      const payer = await base44.entities.Payer.get(claim.payer_id);
      if (!payer?.id || payer.name !== claim.payer_name) throw new Error("Payer mismatch.");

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
      await begin({ status: patch.status });
      await base44.entities.Claim.update(claim.id, patch);
      await log(base44, context.user?.email, {
        claim_id: claim.id,
        entity_id: claim.id,
        entity_type: "claim",
        actor: "ai",
        action: "Claim scrubbed",
        detail: `Risk ${risk}/100 · ${flags.length} flag${flags.length === 1 ? "" : "s"}`,
        payload: {
          risk_score: risk,
          risk_level: patch.risk_level,
          flag_count: flags.length,
          status: patch.status,
        },
        occurred_at: new Date().toISOString(),
      });

      return { ...patch, claim_id: claim.id };
    });
  });

/* ------------------------------------------------------------------ *
 * Denial triage: free-text reason in, category + expected value out.
 * ------------------------------------------------------------------ */
export const triageDenial = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ denialId: z.string().min(1).max(128) }))
  .handler(async ({ data, context }) => {
    const base44 = requireReviewer(context);
    const initial = await base44.entities.Denial.get(data.denialId);
    return withClaim(base44, context.user, initial.claim_id, "triageDenial", async (claim, begin) => {
      const denial = await base44.entities.Denial.get(data.denialId);
      const payer = await base44.entities.Payer.get(claim.payer_id);
      checkLink(claim, denial, payer);
      if (
        claim.claim_status !== "DENIED" ||
        claim.status !== "denied" ||
        !["queued", "triaged"].includes(denial.status) ||
        denial.denial_status !== "AWAITING_TRIAGE"
      ) {
        throw new Error("This denial cannot transition from its current state.");
      }
      const allDenials = asArray(await base44.entities.Denial.list());
      // Module 2A: the CAS group/CARC pair decides the route before any model call.
      const carc = denial.carc_code ?? denial.denial_code;
      const route = classifyAdjustment(carc);
      const isWriteOff = route.routingClass === "CONTRACTUAL_WRITE_OFF";

      // Module 2B: the win probability is arithmetic over observed outcomes.
      const calibration = calibrateWinProbability({
        index: buildHistoryIndex(allDenials.filter((d) => d.id !== denial.id)),
        // Denials carry payer_name, so the history bucket is keyed on it everywhere.
        payerKey: denial.payer_name ?? payer?.name,
        carcCode: carc,
        atRiskAmount: denial.at_risk_amount ?? denial.denied_amount,
        denialDate: denial.denial_date,
        timelyFilingDays: timelyFilingDaysFor(payer),
        evidenceVerified: Boolean(claim.clinical_evidence_quote?.trim()),
        priorAuthOnFile: Boolean(claim?.prior_auth_on_file),
        outcomeKnown: denial.denial_status === "RESOLVED",
      });

      // The CARC decides the category, not the route: a manual-review PR-27 is an
      // eligibility termination, never a coding error.
      let category = categoryForCarc(carc) ?? route.category ?? null;
      let difficulty = route.routingClass === "MANUAL_REVIEW" ? "medium" : "easy";
      let confidence = 100;
      let analysis = route.analysis;
      let recommended = route.nextStep;
      let llmWinGuess = null;

      // Deterministic routes never reach the model at all.
      if (route.routingClass === "MANUAL_REVIEW" || route.routingClass === "CLINICAL_NECESSITY_DENIAL") {
        const result = await invoke(
          base44,
          `You triage denied healthcare claims. Classify this denial for a human reviewer.

DENIAL
Payer: ${denial.payer_name}
CAS/CARC: ${carc}
Payer's stated reason (verbatim, may be vague or contradict the claim data): "${denial.denial_reason}"
Denied amount: $${denial.denied_amount}
Denial date: ${denial.denial_date}
Appeal deadline: ${denial.appeal_deadline ?? "unknown"}

CLAIM CONTEXT
${
  claim
    ? `Claim ${claim.claim_number} · ${claim.provider_name} (${claim.provider_specialty}) · service date ${claim.service_date} · CPT ${(claim.cpt_codes || []).join(", ")} · ICD-10 ${(claim.icd_codes || []).join(", ")} · modifiers ${(claim.modifiers || []).join(", ") || "none"} · prior auth ${claim.prior_auth_on_file ? "on file" : "not on file"}`
    : "Claim record unavailable."
}

PAYER POLICY
${payer?.policy_summary ?? "Standard payer appeal rules."}

The routing decision and the win probability are computed deterministically outside this call; do not try to own them. Return the best category, the difficulty of building a winning package, your confidence, an analysis that names the gap between the payer's stated reason and the claim data, and the next concrete step.`,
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
              confidence: { type: "number" },
              analysis: { type: "string" },
              recommended_action: { type: "string" },
              win_probability: { type: "number" },
            },
            ["category", "difficulty", "confidence", "analysis", "recommended_action"],
          ),
        );
        category = categoryForCarc(carc) ?? result?.category ?? "Documentation insufficient";
        difficulty = result?.difficulty ?? "medium";
        confidence = toPercent(result?.confidence);
        analysis = result?.analysis ?? route.analysis;
        recommended = result?.recommended_action ?? route.nextStep;
        llmWinGuess = toPercent(result?.win_probability);
      }

      const win = isWriteOff ? 0 : calibration.final_probability;
      const nextStage = isWriteOff ? "written_off" : denial.status === "queued" ? "triaged" : denial.status;

      const patch = {
        ai_category: category,
        ai_difficulty: difficulty,
        ai_win_probability: win,
        ai_expected_value: isWriteOff ? 0 : calibration.expected_value,
        ai_confidence: confidence,
        ai_analysis: analysis,
        ai_recommended_action: recommended,
        ai_triaged_at: new Date().toISOString(),
        status: nextStage,
        carc_code: carc,
        at_risk_amount: roundMoney(denial.at_risk_amount ?? denial.denied_amount),
        win_probability: roundPercent(win),
        denial_status: isWriteOff ? "UNAPPEALABLE" : denialStatusFor(nextStage),
        routing_class: route.routingClass,
        routing_detail: route.nextStep,
        calibration: { ...calibration, llm_win_guess: llmWinGuess },
      };
      await begin({ denial_id: denial.id, status: patch.status });
      await base44.entities.Denial.update(denial.id, patch);
      await log(base44, context.user?.email, {
        denial_id: denial.id,
        claim_id: denial.claim_id,
        entity_id: denial.id,
        entity_type: "denial",
        actor: isWriteOff ? "system" : "ai",
        action: isWriteOff ? "Denial routed to write-off" : "Denial triaged",
        detail: `${route.routingClass} · ${category} · ${roundPercent(win).toFixed(2)}% win probability · $${calibration.expected_value.toFixed(2)} expected value`,
        payload: {
          routing_class: route.routingClass,
          category,
          win_probability: roundPercent(win),
          expected_value: calibration.expected_value,
          calibration,
          llm_win_guess: llmWinGuess,
          denial_status: patch.denial_status,
        },
        occurred_at: new Date().toISOString(),
      });

      return { ...patch, denial_id: denial.id };
    });
  });

/* ------------------------------------------------------------------ *
 * Appeal drafting: denial code + payer policy in, letter out.
 * The draft is stored verbatim and never overwritten.
 * ------------------------------------------------------------------ */
export const draftAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ denialId: z.string().min(1).max(128) }))
  .handler(async ({ data, context }) => {
    const base44 = requireReviewer(context);
    const initial = await base44.entities.Denial.get(data.denialId);
    return withClaim(base44, context.user, initial.claim_id, "draftAppeal", async (claim, begin) => {
      const denial = await base44.entities.Denial.get(data.denialId);
      const payer = await base44.entities.Payer.get(claim.payer_id);
      checkLink(claim, denial, payer);
      if (
        claim.claim_status !== "DENIED" ||
        claim.status !== "denied" ||
        !["queued", "triaged"].includes(denial.status) ||
        denial.denial_status !== "AWAITING_TRIAGE"
      ) {
        throw new Error("This denial cannot transition from its current state.");
      }
      const carc = denial.carc_code ?? denial.denial_code;
      const timelyFilingDays = timelyFilingDaysFor(payer);
      const contractTerms = { timely_filing_days: timelyFilingDays };

      const priorQuote = claim.clinical_evidence_quote?.trim();
      if (
        (denial.event_key && denial.confirmed_denial_date !== denial.denial_date) ||
        !priorQuote ||
        !carc ||
        !classifyAdjustment(carc).appealable
      ) {
        throw new Error("An appealable denial and protected claim evidence are required.");
      }
      const active = asArray(
        await base44.entities.Appeal.filter(
          { denial_id: denial.id, status: { $ne: "rejected" } },
          "-created_date",
          1,
        ),
      );
      if (active.length) throw new Error("This denial already has an active appeal.");

      const result = await invoke(
        base44,
        `Write a formal first-level appeal letter for a denied medical claim, ready for a billing specialist to edit and sign.

DENIAL
Payer: ${denial.payer_name}
CAS/CARC: ${carc} — ${denial.denial_reason}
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
Appeal window: ${payer?.appeal_window_days ?? 90} days. Timely filing limit: ${timelyFilingDays} days from the date of service. Submission channel: ${payer?.portal ?? "payer portal"}.

VERIFIED CLINICAL EVIDENCE ON FILE
${priorQuote}

GROUNDING CONTRACT — this letter is machine-verified after generation, so follow it exactly:
1. Insert the token [[EVIDENCE_QUOTE]] exactly once, unquoted, at the point where you quote the clinical documentation supporting medical necessity. Do not paraphrase the evidence.
2. Write the denial code as [[CARC]] every time you cite it.
3. Insert [[FILING_DAYS]] in the sentence where you state that the claim was filed inside the payer's timely filing limit.
Those tokens are replaced with the exact stored values before a human reads the letter. A letter that drops them fails grounding verification.

Requirements: 250-400 words, plain business letter (no markdown headers, no placeholders like [Name]). Address the payer's appeals department. Open by identifying the claim and the denial code. Then make the argument: tie the documentation to the payer's own policy and the specific CARC. Where the payer's stated reason contradicts the claim data, say so factually. State the amount in dispute and the requested action (reprocess and pay). Close with contact details for the billing team at Northpoint Medical Group. Do not fabricate clinical facts beyond what is given.`,
        modelJson(
          {
            letter: { type: "string" },
            citations: { type: "array", items: { type: "string" } },
            argument_summary: { type: "string" },
          },
          ["letter", "citations", "argument_summary"],
        ),
      );

      const evidenceQuote = priorQuote;
      const letter = String(result?.letter ?? "")
        .split("[[EVIDENCE_QUOTE]]")
        .join(evidenceQuote)
        .split("[[CARC]]")
        .join(carc)
        .split("[[FILING_DAYS]]")
        .join(String(timelyFilingDays))
        .trim();

      // Module 3: verify the substituted letter against stored fields only.
      const grounding = verifyAppealGrounding({
        draftText: letter,
        clinicalEvidenceQuote: evidenceQuote,
        payerContractTerms: contractTerms,
        carcCode: carc,
      });

      // Module 1: the guardrail runs before the Appeals row exists.
      await validateAppealSubmission(
        base44,
        denial.id,
        { clinical_evidence_quote: evidenceQuote },
        { actorName: context.user?.email },
      );

      await begin({ denial_id: denial.id });
      const appeal = await base44.entities.Appeal.create({
        denial_id: denial.id,
        claim_id: denial.claim_id,
        claim_number: denial.claim_number,
        payer_name: denial.payer_name,
        denial_code: carc,
        ai_draft: letter,
        ai_draft_text: letter,
        clinical_evidence_quote: evidenceQuote,
        final_text: "",
        status: "draft",
        appeal_status: appealStatusFor("draft"),
        citations: Array.isArray(result?.citations) ? result.citations.slice(0, 6) : [],
        reviewer_note: result?.argument_summary ?? "",
        grounding_status: grounding.status,
        grounding,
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
        },
        occurred_at: new Date().toISOString(),
      });

      if (grounding.status === "FAILED_UNGROUNDED_ASSERTION") {
        await log(base44, context.user?.email, {
          denial_id: denial.id,
          claim_id: denial.claim_id,
          appeal_id: appeal.id,
          entity_id: appeal.id,
          entity_type: "appeal",
          actor: "system",
          action: "FAILED_GROUNDING_VERIFICATION",
          detail: grounding.failures.join(" "),
          payload: { status: grounding.status, stage: "draft_generation" },
          occurred_at: new Date().toISOString(),
        });
      }

      return appeal;
    });
  });

/* ------------------------------------------------------------------ *
 * Appeal review: approve, reject or record the payer's decision.
 * Every write re-runs the Module 1 guardrail first.
 * ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ *
 * Module 2B — the base rate is not frozen at triage. The moment a payer
 * decision lands, every open denial in that (payer, CARC) bucket is
 * re-scored from the new observed history.
 * ------------------------------------------------------------------ */

async function resyncBucketCalibration(base44, { payerName, carcCode, actorName }) {
  if (!payerName || !carcCode) return null;

  const denials = asArray(await base44.entities.Denial.list());
  const index = buildHistoryIndex(denials);
  const target = String(carcCode).toUpperCase();
  const bucket = denials.filter(
    (d) =>
      String(d.payer_name ?? "") === String(payerName) &&
      String(d.carc_code ?? d.denial_code).toUpperCase() === target &&
      !["overturned", "upheld", "written_off"].includes(d.status),
  );
  if (!bucket.length) return { rescored: 0, base_rate: null };

  const payer = asArray(await base44.entities.Payer.list()).find((p) => p.name === payerName) ?? null;
  const timelyFilingDays = timelyFilingDaysFor(payer);
  const rescored = [];

  for (const denial of bucket) {
    const route = classifyAdjustment(denial.carc_code ?? denial.denial_code);
    if (route.routingClass === "CONTRACTUAL_WRITE_OFF") continue;

    // Hold the claim's own modifiers steady; only the observed base rate moved.
    const prior = denial.calibration ?? {};
    const calibration = calibrateWinProbability({
      index,
      payerKey: denial.payer_name,
      carcCode: denial.carc_code ?? denial.denial_code,
      atRiskAmount: denial.at_risk_amount ?? denial.denied_amount,
      denialDate: denial.denial_date,
      timelyFilingDays,
      evidenceVerified: Number(prior.evidence_modifier) > 0,
      priorAuthOnFile: Number(prior.auth_modifier) > 0,
    });

    await base44.entities.Denial.update(denial.id, {
      win_probability: roundPercent(calibration.final_probability),
      ai_win_probability: calibration.final_probability,
      ai_expected_value: calibration.expected_value,
      calibration: { ...calibration, llm_win_guess: prior.llm_win_guess ?? null },
    });
    rescored.push(denial.id);
  }

  const sample = calibrateWinProbability({
    index,
    payerKey: payerName,
    carcCode,
    atRiskAmount: 0,
    denialDate: todayIso(),
    timelyFilingDays,
  });

  await log(base44, actorName, {
    entity_type: "payer",
    entity_id: payer?.id ?? payerName,
    denial_id: bucket[0]?.id,
    actor: "system",
    action: "CALIBRATION_BASE_RATE_RECOMPUTED",
    detail: `${payerName} · ${target} · base rate now ${sample.base_rate.toFixed(2)}% from ${sample.sample_size} resolved · ${rescored.length} open denial(s) re-scored · ceiling ${sample.ceiling.toFixed(2)}%`,
    payload: {
      payer_name: payerName,
      carc_code: target,
      base_rate: sample.base_rate,
      sample_size: sample.sample_size,
      overturns: sample.overturns,
      rescored_denials: rescored.length,
      ceiling: sample.ceiling,
    },
    occurred_at: new Date().toISOString(),
  });

  return { rescored: rescored.length, base_rate: sample.base_rate, sample_size: sample.sample_size };
}

export const updateAppeal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(reviewCommand)
  .handler(({ data, context }) => review(context, data, resyncBucketCalibration));

/* ------------------------------------------------------------------ *
 * Module 2A — X12 835 intake. Parse, route and score; no model is
 * consulted anywhere in this handler.
 * ------------------------------------------------------------------ */
export const ingestX12Remittance = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ rawEdi: z.string().min(20).max(20000) }))
  .handler(({ data, context }) => ingest(context, data.rawEdi));

/* ------------------------------------------------------------------ *
 * Module 2A — the correct & resubmit path for administrative and
 * coding denials. No appeal letter is written for these.
 * ------------------------------------------------------------------ */
export const submitCorrectedClaim = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      denialId: z.string().min(1).max(128),
      modifiers: z.array(z.enum(["25", "59"])).max(2),
      priorAuthNumber: z.string().max(40).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = requireReviewer(context);
    const initial = await base44.entities.Denial.get(data.denialId);
    return withClaim(base44, context.user, initial.claim_id, "submitCorrectedClaim", async (claim, begin) => {
      const denial = await base44.entities.Denial.get(data.denialId);
      const payer = await base44.entities.Payer.get(claim.payer_id);
      checkLink(claim, denial, payer);
      if (
        claim.claim_status !== "DENIED" ||
        claim.status !== "denied" ||
        !["queued", "triaged"].includes(denial.status) ||
        denial.denial_status !== "AWAITING_TRIAGE"
      ) {
        throw new Error("This denial cannot transition from its current state.");
      }
      if (
        classifyAdjustment(denial.carc_code ?? denial.denial_code).routingClass !==
          "ADMINISTRATIVE_CODING_ERROR" ||
        todayIso() >
          deadline(claim.service_date, payer.contract_terms?.timely_filing_days ?? payer.timely_filing_days)
      ) {
        throw new Error("Correction route or filing date requires manual review.");
      }
      await begin({ denial_id: denial.id });
      const modifiers = Array.from(new Set([...(claim.modifiers ?? []), ...data.modifiers]));
      const auth = String(data.priorAuthNumber ?? "").trim();
      const notes = [claim.notes, auth ? `Prior auth ${auth} supplied for simulated resubmission.` : null]
        .filter(Boolean)
        .join(" ");

      await base44.entities.Claim.update(claim.id, {
        modifiers,
        prior_auth_on_file: Boolean(auth) || Boolean(claim.prior_auth_on_file),
        notes,
        status: "submitted",
        claim_status: "SUBMITTED",
        submitted_date: todayIso(),
      });
      await base44.entities.Denial.update(denial.id, {
        status: "submitted",
        denial_status: denialStatusFor("submitted"),
      });
      await log(base44, context.user?.email, {
        claim_id: claim.id,
        denial_id: denial.id,
        entity_id: claim.id,
        entity_type: "claim",
        actor: "human",
        action: "Corrected claim resubmission simulated",
        detail: `Modifiers ${modifiers.join(", ") || "unchanged"} · prior auth ${auth ? "provided" : "unchanged"} · ${denial.carc_code ?? denial.denial_code}`,
        payload: {
          modifiers,
          authorization_supplied: Boolean(auth),
          carc: denial.carc_code ?? denial.denial_code,
        },
        occurred_at: new Date().toISOString(),
      });

      return {
        claim_id: claim.id,
        modifiers,
        prior_auth_on_file: Boolean(auth) || Boolean(claim.prior_auth_on_file),
      };
    });
  });

/* ------------------------------------------------------------------ *
 * The 5-assertion self test a reviewer runs from the architecture page.
 * It creates its own fixture claim and removes it in the same request;
 * only the immutable audit rows it writes can outlive the run.
 * ------------------------------------------------------------------ */
export const runGuardrailSelfTest = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    // Service-role writes to the append-only audit trail: admins only, like the ops routes.
    if (context.user?.role !== "admin") {
      setResponseStatus(403);
      throw Object.assign(new Error("Admin only."), { status: 403, code: "FORBIDDEN" });
    }
    return runSelfTest(context.getBase44().asServiceRole, context.user.email);
  });
export const advanceClaim = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ claimId: z.string().min(1).max(128), command: z.enum(["accept", "submit"]) }).strict())
  .handler(({ context, data }) => {
    const db = requireReviewer(context);
    return withClaim(db, context.user, data.claimId, data.command, async (claim, begin) => {
      const submit = data.command === "submit";
      if (
        !claim.scrubbed_at ||
        claim.claim_status !== "SUBMITTED" ||
        claim.status !== (submit ? "ready" : "needs_fix")
      )
        throw new Error("Invalid claim transition.");
      const patch = { status: submit ? "submitted" : "ready" };
      if (submit) {
        const payer = await db.entities.Payer.get(claim.payer_id);
        patch.submitted_date = todayIso();
        if (
          payer.name !== claim.payer_name ||
          patch.submitted_date < claim.service_date ||
          patch.submitted_date >
            deadline(claim.service_date, payer.contract_terms?.timely_filing_days ?? payer.timely_filing_days)
        ) {
          throw new Error("Check payer and filing dates.");
        }
      }
      await begin(patch);
      await db.entities.Claim.update(claim.id, patch);
      await log(db, context.user.id, {
        claim_id: claim.id,
        entity_type: "claim",
        entity_id: claim.id,
        actor: "human",
        action: submit ? "Claim submission simulated" : "Scrub fixes accepted",
        occurred_at: new Date().toISOString(),
      });
      return patch;
    });
  });

// DTM*050 records receipt. Require the assigned reviewer to check the synthetic
// payer decision before treating any candidate date as the appeal clock.
export const confirmDenialDate = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z
      .object({
        denialId: z.string().min(1).max(128),
        version: z.string().min(1).max(128),
        decisionDate: z.string().length(10),
      })
      .strict(),
  )
  .handler(async ({ context, data }) => {
    const db = requireReviewer(context);
    const initial = await db.entities.Denial.get(data.denialId);
    return withClaim(db, context.user, initial.claim_id, "confirmDenialDate", async (claim, begin) => {
      const denial = await db.entities.Denial.get(data.denialId);
      const payer = await db.entities.Payer.get(claim.payer_id);
      checkLink(claim, denial, payer);
      if (
        !denial.event_key ||
        denial.confirmed_denial_date ||
        denial.updated_date !== data.version ||
        !["queued", "triaged", "review"].includes(denial.status) ||
        claim.claim_status !== "DENIED" ||
        data.decisionDate < denial.received_date ||
        data.decisionDate > todayIso()
      ) {
        throw new Error("Check the decision date and refresh the denial.");
      }
      const patch = {
        denial_date: data.decisionDate,
        confirmed_denial_date: data.decisionDate,
        appeal_deadline: deadline(
          data.decisionDate,
          payer.contract_terms?.appeal_window_days ?? payer.appeal_window_days,
        ),
      };
      await begin({ denial_id: denial.id, ...patch });
      await db.entities.Denial.update(denial.id, patch);
      return patch;
    });
  });
