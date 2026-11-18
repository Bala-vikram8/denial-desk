// Module 3 — programmatic grounding verifier for appeal letters.
// Deterministic substring verification: no model judges its own output.
import { normalizeCarc } from "@/lib/module1";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const FAILED = { passed: false, start: -1, end: -1 };

/**
 * Whitespace-tolerant verbatim search. Wrapping and line breaks inside the
 * letter must not hide the match; the words themselves must match exactly.
 */
export function findVerbatimSpan(text, quote) {
  const haystack = String(text ?? "");
  const needle = String(quote ?? "")
    .trim()
    .replace(/^["'“”]+/, "")
    .replace(/["'“”]+$/, "")
    .trim();
  if (!haystack || !needle) return { ...FAILED, needle };

  const tokens = needle.split(/\s+/).filter(Boolean).map(escapeRegex);
  const match = new RegExp(tokens.join("\\s+")).exec(haystack);
  if (!match) return { ...FAILED, needle, tokens: tokens.length };

  return {
    passed: true,
    start: match.index,
    end: match.index + match[0].length,
    matched: match[0],
    needle,
    tokens: tokens.length,
  };
}

export function findCarcSpan(text, carcCode) {
  const haystack = String(text ?? "");
  const carc = normalizeCarc(carcCode);
  const [group, reason] = carc.split("-");
  if (!haystack || !group || !reason) return { ...FAILED, carc };

  const match = new RegExp(`${escapeRegex(group)}[\\s-]?${escapeRegex(reason)}(?![0-9])`, "i").exec(
    haystack,
  );
  if (!match) return { ...FAILED, carc };
  return { passed: true, start: match.index, end: match.index + match[0].length, matched: match[0], carc };
}

/** The payer's timely filing rule has to be cited with its number of days. */
export function findTimelyFilingSpan(text, timelyFilingDays) {
  const haystack = String(text ?? "");
  const days = Number(timelyFilingDays) || 0;
  if (!haystack || !days) return { ...FAILED, days };

  const numberPattern = new RegExp(`\\b${days}\\b`, "g");
  let match = numberPattern.exec(haystack);
  while (match) {
    const windowStart = Math.max(0, match.index - 140);
    const windowEnd = Math.min(haystack.length, match.index + 140);
    const window = haystack.slice(windowStart, windowEnd);
    if (/timely filing|filing limit|filing period|days of service/i.test(window)) {
      return {
        passed: true,
        start: match.index,
        end: match.index + String(days).length,
        matched: window.slice(window.indexOf(String(days)), window.indexOf(String(days)) + String(days).length),
        days,
      };
    }
    match = numberPattern.exec(haystack);
  }
  return { ...FAILED, days };
}

/**
 * verifyAppealGrounding — the post-generation gate.
 * Every assertion in the letter must be traceable to a stored field.
 */
export function verifyAppealGrounding({
  draftText,
  clinicalEvidenceQuote,
  payerContractTerms,
  carcCode,
} = {}) {
  const text = String(draftText ?? "");
  const timelyFilingDays = Number(
    payerContractTerms?.timely_filing_days ?? payerContractTerms?.contract_terms?.timely_filing_days ?? 0,
  );

  const quote = findVerbatimSpan(text, clinicalEvidenceQuote);
  const carc = findCarcSpan(text, carcCode);
  const filing = findTimelyFilingSpan(text, timelyFilingDays);

  const failures = [];
  if (!text.trim()) failures.push("The letter is empty.");
  if (!quote.passed)
    failures.push(
      clinicalEvidenceQuote
        ? "The clinical evidence quote does not appear verbatim in the letter."
        : "No clinical evidence quote is on file to verify against.",
    );
  if (!carc.passed) failures.push(`The denial code ${normalizeCarc(carcCode) || "(unknown)"} is not cited in the letter.`);
  if (!filing.passed)
    failures.push(
      timelyFilingDays
        ? `The payer's ${timelyFilingDays}-day timely filing rule is not cited in the letter.`
        : "There is no timely filing rule on file for this payer.",
    );

  return {
    status: failures.length ? "FAILED_UNGROUNDED_ASSERTION" : "VERIFIED_EXACT_MATCH",
    checks: { quote, carc, filing },
    failures,
    text_length: text.length,
    verified_at: new Date().toISOString(),
  };
}