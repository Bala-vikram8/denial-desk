// Ordered, versioned approval context. No general record timestamps or display notes.
// A digest detects changes; it is not a signature or a cross-service transaction.
export function approvalContext({ appeal, claim, denial, payer, reviewer, text, quote }) {
  return [
    "denialdesk-approval-v2", "simulate",
    reviewer, claim.reviewer_id || claim.created_by_id,
    appeal.id, claim.id, claim.claim_number, claim.service_date, claim.submitted_date,
    claim.clinical_evidence_quote, claim.patient_id, claim.patient_name, claim.patient_dob,
    claim.provider_name, claim.provider_specialty,
    claim.cpt_codes, claim.icd_codes, claim.modifiers, claim.cpt_code,
    claim.billed_amount, claim.total_charged, claim.prior_auth_on_file, claim.eligibility_verified,
    denial.id, denial.denied_amount, denial.denial_date, denial.appeal_deadline,
    denial.carc_code ?? denial.denial_code, denial.denial_reason,
    denial.document_hash, denial.document_job_id, denial.event_key, denial.event_hash,
    denial.confirmed_denial_date,
    payer.id, payer.name, payer.policy_summary, payer.portal,
    payer.contract_terms?.timely_filing_days ?? payer.timely_filing_days,
    payer.contract_terms?.appeal_window_days ?? payer.appeal_window_days,
    text, quote,
  ];
}
