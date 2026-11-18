import { ScanSearch } from "lucide-react";
import SpecDisclosure from "@/components/landing/SpecDisclosure";

const RULES = [
  "verifyAppealGrounding() runs after generation and again at the moment of approval. The model is never asked to judge its own letter.",
  "The clinical evidence quote must appear verbatim — whitespace-tolerant, but word for word — and the match is returned with its character indices.",
  "The CARC code and the payer's timely filing limit, including its number of days, must both be cited in the letter.",
  "FAILED_UNGROUNDED_ASSERTION disables approval, blocks the transition server-side, and writes an immutable FAILED_GROUNDING_VERIFICATION row to the activity log.",
];

const CODE = `export function verifyAppealGrounding({
  draftText, clinicalEvidenceQuote, payerContractTerms, carcCode,
}) {
  const quote  = findVerbatimSpan(draftText, clinicalEvidenceQuote); // -> { passed, start, end }
  const carc   = findCarcSpan(draftText, carcCode);                  // -> /CO[-\\s]?97/i
  const filing = findTimelyFilingSpan(
    draftText,
    payerContractTerms.timely_filing_days,                           // e.g. 90
  );

  const status =
    quote.passed && carc.passed && filing.passed
      ? 'VERIFIED_EXACT_MATCH'
      : 'FAILED_UNGROUNDED_ASSERTION';

  return { status, checks: { quote, carc, filing } };
}

-- enforced twice, in two places
-- 1. draft generation : result stored with the appeal, failure logged
-- 2. approval         : validate_appeal_submission() re-verifies the signed text
--                       and RAISES EXCEPTION 'Module 3 grounding verification failed'
--                       before the status transition is allowed.`;

export default function Module3Spec() {
  return (
    <SpecDisclosure
      icon={ScanSearch}
      title="Module 3: Verbatim Substring & Policy Grounding Verifier"
      subtitle="exact substring · CARC citation · timely filing citation · approval gate"
      rules={RULES}
      code={CODE}
      codeLabel="module3.js · verify_appeal_grounding()"
    />
  );
}