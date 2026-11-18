// Module 2 — deterministic routing and calibrated triage math.
// Isomorphic and pure: the queue, the intake preview and the server functions
// all run this same arithmetic, so a reviewer can reproduce every number.
import { normalizeCarc, roundMoney, roundPercent } from "@/lib/module1";

export const ROUTING_CLASSES = [
  "CONTRACTUAL_WRITE_OFF",
  "ADMINISTRATIVE_CODING_ERROR",
  "CLINICAL_NECESSITY_DENIAL",
  "MANUAL_REVIEW",
];

export const ROUTING_LABEL = {
  CONTRACTUAL_WRITE_OFF: "Contractual write-off",
  ADMINISTRATIVE_CODING_ERROR: "Administrative / coding",
  CLINICAL_NECESSITY_DENIAL: "Clinical necessity",
  MANUAL_REVIEW: "Manual review",
};

export const CALIBRATION_PRIOR = 50;
export const EVIDENCE_MODIFIER = 15;
export const AUTH_MODIFIER = 10;
// A calibrated probability is an estimate, never a certainty: 95.00% is the ceiling.
export const WIN_PROBABILITY_CEILING = 95;

const WRITE_OFF_CODES = ["CO-45"];
const ADMIN_CODES = ["CO-16", "CO-97"];
const CLINICAL_CODES = ["CO-50", "CO-151", "CO-197"];

/**
 * classifyAdjustment — the deterministic gate that runs before any model call.
 * The CAS group/CARC pair alone decides where the denial goes.
 */
export function classifyAdjustment(carcCode) {
  const carc = normalizeCarc(carcCode);

  if (WRITE_OFF_CODES.includes(carc)) {
    return {
      carc,
      routingClass: "CONTRACTUAL_WRITE_OFF",
      appealable: false,
      forcedWinProbability: 0,
      category: "Contractual adjustment",
      analysis: `${carc} is a contractual adjustment: the charged amount exceeds the payer's fee schedule or contracted allowable. It is not a disputable denial and carries no recoverable dollars.`,
      nextStep: "Write the balance off against the contracted adjustment and post the patient responsibility. Appeal generation is blocked.",
    };
  }

  if (ADMIN_CODES.includes(carc)) {
    return {
      carc,
      routingClass: "ADMINISTRATIVE_CODING_ERROR",
      appealable: false,
      forcedWinProbability: null,
      category: "Coding error",
      analysis:
        carc === "CO-97"
          ? `${carc} is an NCCI bundling edit: the payer considers this service included in another line already adjudicated. This is a coding problem, not a clinical disagreement.`
          : `${carc} means the claim lacked information or a prior authorization pointer. The medical necessity of the service was never reviewed.`,
      nextStep:
        "Correct and resubmit: verify modifier 25 or 59 is appropriate and the prior authorization number is on the claim, then file a corrected claim. No clinical appeal letter.",
    };
  }

  if (CLINICAL_CODES.includes(carc)) {
    return {
      carc,
      routingClass: "CLINICAL_NECESSITY_DENIAL",
      appealable: true,
      forcedWinProbability: null,
      category: "Medical necessity",
      analysis: `${carc} is a medical necessity denial: the payer is disputing whether the service was clinically warranted, which is answerable with documented evidence and a written appeal.`,
      nextStep: "Route to the clinical appeal generator and cite verbatim documentation plus the payer's own policy.",
    };
  }

  return {
    carc,
    routingClass: "MANUAL_REVIEW",
    appealable: true,
    forcedWinProbability: null,
    category: "Coding error",
    analysis: `${carc} is not on a deterministic route. It needs a specialist to read the payer's reason against the claim before money is spent.`,
    nextStep: "Review the payer's stated reason against the claim and decide between a correction and an appeal.",
  };
}

export const historyKey = (payerKey, carcCode) => `${payerKey ?? ""}|${normalizeCarc(carcCode)}`;

/** Resolved outcomes only: the observed overturn rate per (payer, CARC). */
export function buildHistoryIndex(denials = []) {
  const index = {};
  for (const d of denials) {
    if (String(d.denial_status ?? "").toUpperCase() !== "RESOLVED") continue;
    const key = historyKey(d.payer_id ?? d.payer_name, d.carc_code ?? d.denial_code);
    const row = index[key] ?? { resolved: 0, overturned: 0 };
    row.resolved += 1;
    if (Number(d.recovered_amount) > 0) row.overturned += 1;
    index[key] = row;
  }
  return index;
}

export const timelyFilingDaysFor = (payer) =>
  Number(payer?.contract_terms?.timely_filing_days ?? payer?.timely_filing_days ?? 90) || 90;

export const filingDeadline = (denialDate, timelyFilingDays) => {
  const start = new Date(`${String(denialDate ?? "").slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return "";
  const end = new Date(start.getTime() + timelyFilingDays * 86400000);
  return end.toISOString().slice(0, 10);
};

/**
 * calibrateWinProbability — base rate from observed outcomes blended with
 * deterministic modifiers. Never a model guess.
 */
export function calibrateWinProbability({
  index = {},
  payerKey,
  carcCode,
  atRiskAmount,
  denialDate,
  timelyFilingDays = 90,
  evidenceVerified = false,
  priorAuthOnFile = false,
  today = new Date().toISOString().slice(0, 10),
} = {}) {
  const key = historyKey(payerKey, carcCode);
  const stats = index[key] ?? { resolved: 0, overturned: 0 };
  const hasHistory = stats.resolved > 0;

  const base_rate = hasHistory
    ? roundPercent((stats.overturned / stats.resolved) * 100)
    : CALIBRATION_PRIOR;
  const evidence_modifier = evidenceVerified ? EVIDENCE_MODIFIER : 0;
  const auth_modifier = priorAuthOnFile ? AUTH_MODIFIER : 0;

  const deadline = filingDeadline(denialDate, timelyFilingDays);
  const filing_expired = Boolean(deadline) && String(today).slice(0, 10) > deadline;

  const blended = roundPercent(base_rate + evidence_modifier + auth_modifier);
  const capped = !filing_expired && blended > WIN_PROBABILITY_CEILING;
  const final_probability = filing_expired
    ? 0
    : Math.min(WIN_PROBABILITY_CEILING, Math.max(0, blended));
  const expected_value = roundMoney((Number(atRiskAmount) || 0) * (final_probability / 100));

  return {
    base_rate,
    sample_size: stats.resolved,
    overturns: stats.overturned,
    has_history: hasHistory,
    prior: hasHistory ? null : CALIBRATION_PRIOR,
    evidence_modifier,
    auth_modifier,
    filing_expired,
    timely_filing_days: timelyFilingDays,
    timely_filing_deadline: deadline,
    ceiling: WIN_PROBABILITY_CEILING,
    capped,
    final_probability,
    expected_value,
    formula: `${
      hasHistory
        ? `${stats.overturned}/${stats.resolved} resolved → ${base_rate.toFixed(2)}% base`
        : `no resolved history → ${CALIBRATION_PRIOR.toFixed(2)}% prior`
    } + ${evidence_modifier.toFixed(2)}% evidence + ${auth_modifier.toFixed(2)}% prior auth = ${
      filing_expired
        ? "0.00% (timely filing expired)"
        : `${final_probability.toFixed(2)}%${capped ? ` (${WIN_PROBABILITY_CEILING.toFixed(2)}% ceiling)` : ""}`
    }`,
    computed_at: new Date().toISOString(),
  };
}