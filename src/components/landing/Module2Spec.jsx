import { FileCode2 } from "lucide-react";
import SpecDisclosure from "@/components/landing/SpecDisclosure";

const RULES = [
  "parseX12Remittance() walks CLP, CAS, NM1 and DTM segments. The parser supports one claim-level 835 transaction with tilde or newline segment separators.",
  "Routing is settled from the CAS group/CARC pair before any model call: CO-45 writes off, CO-16 and CO-97 correct & resubmit, CO-50 drafts a clinical appeal. The category follows the CARC itself, not the route: PR-27 is eligibility, CO-29 timely filing, CO-16/CO-97 coding, even in manual review.",
  "Win probability = observed overturn rate for (payer, carc_code) once that bucket holds at least 3 resolved outcomes, otherwise the empirical CARC baseline (PR-27 25.00%, CO-29 15.00%) or a 50.00% global prior, plus 15.00% verified evidence and 10.00% prior auth, capped at 95.00% and forced to 0.00% once the timely filing window has closed.",
  "expected_value = round(at_risk_amount × win_probability / 100.00, 2). No component of the score comes from a language model.",
];

const CODE = `-- Module 2B: base rate from resolved outcomes for this payer and CARC
SELECT
    COUNT(*) FILTER (WHERE recovered_amount > 0)::NUMERIC
      / NULLIF(COUNT(*), 0) * 100 AS observed_rate,
    COUNT(*) AS sample_size
FROM denials
WHERE denial_status = 'RESOLVED'
  AND payer_name = $1
  AND carc_code = $2;

-- an under-sampled bucket cannot set the base rate; fall back to the CARC itself
base_rate = CASE WHEN sample_size >= 3   THEN observed_rate
                 WHEN $2 = 'PR-27'       THEN 25.00    -- coverage terminated
                 WHEN $2 = 'CO-29'       THEN 15.00    -- timely filing
                 ELSE 50.00 END;

-- calibrated probability, blending deterministic modifiers
final = LEAST(95.00, GREATEST(0.00,
             base_rate
           + CASE WHEN evidence_quote_verified THEN 15.00 ELSE 0.00 END
           + CASE WHEN claim.prior_auth_on_file THEN 10.00 ELSE 0.00 END
         ))
         * CASE WHEN CURRENT_DATE > denial_date + payer.timely_filing_days
                THEN 0.00 ELSE 1.00 END;

expected_value = ROUND(at_risk_amount * final / 100.00, 2);

-- Module 2A: deterministic routing, evaluated before any model call
--   CO-45              -> CONTRACTUAL_WRITE_OFF       win 0.00  appeal blocked
--   CO-16 / CO-97      -> ADMINISTRATIVE_CODING_ERROR correct & resubmit
--   CO-50              -> CLINICAL_NECESSITY_DENIAL  clinical appeal
--   anything else      -> MANUAL_REVIEW              specialist decides
--
-- category follows the CARC, never the route:
--   PR-27 -> Eligibility / coverage    CO-29 -> Timely filing
--   CO-16 -> Coding error              CO-97 -> Bundling / NCCI edit
--   CO-50 -> Medical necessity         CO-45 -> Contractual adjustment

// parser contract (src/lib/x12.js)
parseX12Remittance(rawEdi) -> {
  claims: [{ claimId, chargedAmount, paidAmount, serviceDate,
             adjustments: [{ groupCode, reasonCode, carc, amount }],
             clpSegment }],
  totalPaid, totalAdjusted, segmentCount
}`;

export default function Module2Spec() {
  return (
    <SpecDisclosure
      icon={FileCode2}
      title="Module 2: X12 835 Parser & Deterministic Triage Math"
      subtitle="CLP · CAS · NM1 · DTM · calibrated probability · expected value"
      rules={RULES}
      code={CODE}
      codeLabel="module2.sql · x12.js"
    />
  );
}