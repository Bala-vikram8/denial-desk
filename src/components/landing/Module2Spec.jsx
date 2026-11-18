import { FileCode2 } from "lucide-react";
import SpecDisclosure from "@/components/landing/SpecDisclosure";

const RULES = [
  "parseX12Remittance() walks CLP, CAS, NM1 and DTM segments. The element and segment separators are read from the ISA envelope, never assumed.",
  "Routing is settled from the CAS group/CARC pair before any model call: CO-45 writes off, CO-16 and CO-97 correct & resubmit, CO-50 drafts a clinical appeal.",
  "Win probability = observed overturn rate for (payer_id, carc_code) + 15.00% verified evidence + 10.00% prior auth, forced to 0.00% once the timely filing window has closed.",
  "expected_value = round(at_risk_amount × win_probability / 100.00, 2). No component of the score comes from a language model.",
];

const CODE = `-- Module 2B: base rate from resolved outcomes for this payer and CARC
SELECT
    COUNT(*) FILTER (WHERE recovered_amount > 0)::NUMERIC
      / NULLIF(COUNT(*), 0) * 100 AS base_rate,
    COUNT(*) AS sample_size
FROM denials
WHERE denial_status = 'RESOLVED'
  AND payer_id = $1
  AND carc_code = $2;

-- calibrated probability, blending deterministic modifiers
final = LEAST(100.00, GREATEST(0.00,
             COALESCE(base_rate, 50.00)                       -- prior when no history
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