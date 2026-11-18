// Module 1 — Relational Data Integrity & Cross-Table Guardrails
// Shared (isomorphic) vocabulary: canonical statuses, CARC classes and the
// stage -> status maps that keep the console's pipeline in sync with the
// constrained status columns.

export const CLAIM_STATUSES = ["SUBMITTED", "DENIED", "PAID", "WRITTEN_OFF"];
export const DENIAL_STATUSES = ["AWAITING_TRIAGE", "IN_APPEAL", "RESOLVED", "UNAPPEALABLE"];
export const APPEAL_STATUSES = ["PENDING_REVIEW", "APPROVED", "REJECTED"];

// CARC codes that are a contractual write-off, not a disputable denial.
export const UNAPPEALABLE_CARC_CODES = ["CO-45", "CO-4", "CO-234", "CO-109"];

// CARC codes that require verbatim clinical documentation to appeal.
export const CLINICAL_NECESSITY_CARC_CODES = ["CO-50", "CO-151", "CO-197"];

export const normalizeCarc = (code) =>
  String(code ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s_]+/g, "-");

export const isUnappealableCarc = (code) =>
  UNAPPEALABLE_CARC_CODES.includes(normalizeCarc(code));

export const requiresClinicalEvidence = (code) =>
  CLINICAL_NECESSITY_CARC_CODES.includes(normalizeCarc(code));

const CLAIM_STAGE_MAP = {
  intake: "SUBMITTED",
  scrubbing: "SUBMITTED",
  needs_fix: "SUBMITTED",
  ready: "SUBMITTED",
  submitted: "SUBMITTED",
  denied: "DENIED",
  paid: "PAID",
  written_off: "WRITTEN_OFF",
};

const DENIAL_STAGE_MAP = {
  queued: "AWAITING_TRIAGE",
  triaged: "AWAITING_TRIAGE",
  drafting: "IN_APPEAL",
  review: "IN_APPEAL",
  submitted: "IN_APPEAL",
  overturned: "RESOLVED",
  upheld: "RESOLVED",
  written_off: "UNAPPEALABLE",
};

const APPEAL_STAGE_MAP = {
  draft: "PENDING_REVIEW",
  approved: "APPROVED",
  submitted: "APPROVED",
  overturned: "APPROVED",
  upheld: "APPROVED",
  rejected: "REJECTED",
};

export const claimStatusFor = (stage) => CLAIM_STAGE_MAP[stage] ?? "SUBMITTED";
export const denialStatusFor = (stage) => DENIAL_STAGE_MAP[stage] ?? "AWAITING_TRIAGE";
export const appealStatusFor = (stage) => APPEAL_STAGE_MAP[stage] ?? "PENDING_REVIEW";

export const roundMoney = (value) =>
  Math.round((Number(value) || 0) * 100) / 100;

export const roundPercent = (value) =>
  Math.min(100, Math.max(0, Math.round((Number(value) || 0) * 100) / 100));