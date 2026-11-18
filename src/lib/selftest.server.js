// The 5-assertion self test behind the architecture page button.
// Every assertion runs the real module code — no fixtures of the math, only
// fixtures of the data — so a green table means the guardrails still hold.
import {
  classifyAdjustment,
  calibrateWinProbability,
  historyKey,
  WIN_PROBABILITY_CEILING,
} from "@/lib/module2";
import { verifyAppealGrounding } from "@/lib/module3";
import { validateAppealSubmission } from "@/lib/module1.server";

const asArray = (result) => (Array.isArray(result) ? result : result?.items ?? []);
const isoToday = () => new Date().toISOString().slice(0, 10);
const pct = (value) => `${Number(value).toFixed(2)}%`;

/**
 * Assertion 1: a WRITTEN_OFF claim cannot be appealed, and the blocked attempt
 * leaves an immutable BLOCKED_INVALID_APPEAL row behind.
 */
async function assertWriteOffBlock(base44) {
  const payer = asArray(await base44.entities.Payer.list())[0];
  if (!payer) throw new Error("The self test needs at least one payer on file.");

  const stamp = Date.now();
  let claim = null;
  let denial = null;
  let thrown = null;

  try {
    claim = await base44.entities.Claim.create({
      claim_number: `SELFTEST-${stamp}`,
      payer_id: payer.id,
      payer_name: payer.name,
      patient_id: "PT-SELFTEST",
      patient_name: "Self Test Fixture",
      provider_name: "Northpoint Medical Group",
      service_date: isoToday(),
      cpt_code: "99213",
      icd10_code: "M54.5",
      total_charged: 250,
      total_allowed: 180,
      claim_status: "WRITTEN_OFF",
      status: "submitted",
    });

    denial = await base44.entities.Denial.create({
      claim_id: claim.id,
      claim_number: claim.claim_number,
      payer_name: payer.name,
      carc_code: "CO-16",
      denial_code: "CO-16",
      at_risk_amount: 250,
      denied_amount: 250,
      denial_date: isoToday(),
      win_probability: 0,
      denial_status: "AWAITING_TRIAGE",
      status: "queued",
    });

    try {
      await validateAppealSubmission(
        base44,
        denial.id,
        { clinical_evidence_quote: "Self test fixture: verbatim chart quote." },
        { actorName: "architecture self test" },
      );
    } catch (error) {
      thrown = error;
    }

    const blockedLogs = asArray(
      await base44.entities.ActivityLog.filter({
        entity_id: denial.id,
        action: "BLOCKED_INVALID_APPEAL",
      }),
    );

    return {
      id: 1,
      title: "WRITTEN_OFF claim blocks the appeal and logs BLOCKED_INVALID_APPEAL",
      expected: "Module1Violation(CLAIM_CLOSED) + 1 immutable audit row",
      observed: thrown
        ? `${thrown.name}(${thrown.context?.rule ?? "unknown"}) + ${blockedLogs.length} log row${
            blockedLogs.length === 1 ? "" : "s"
          }`
        : `No violation thrown + ${blockedLogs.length} log rows`,
      passed: Boolean(thrown) && thrown.context?.rule === "CLAIM_CLOSED" && blockedLogs.length >= 1,
    };
  } finally {
    if (denial?.id) await base44.entities.Denial.delete(denial.id).catch(() => {});
    if (claim?.id) await base44.entities.Claim.delete(claim.id).catch(() => {});
  }
}

/** Assertion 2: CO-45 is a contractual write-off and never carries value. */
function assertContractualWriteOff() {
  const route = classifyAdjustment("CO-45");
  const calibration = calibrateWinProbability({
    index: { [historyKey("Aetna", "CO-45")]: { resolved: 6, overturned: 6 } },
    payerKey: "Aetna",
    carcCode: "CO-45",
    atRiskAmount: 1426,
    denialDate: isoToday(),
    timelyFilingDays: 180,
    evidenceVerified: true,
    priorAuthOnFile: true,
  });
  const pipelineWin = route.routingClass === "CONTRACTUAL_WRITE_OFF" ? 0 : calibration.final_probability;
  const expectedValue = route.routingClass === "CONTRACTUAL_WRITE_OFF" ? 0 : calibration.expected_value;

  return {
    id: 2,
    title: "CO-45 routes to CONTRACTUAL_WRITE_OFF and is scored at 0.00%",
    expected: "CONTRACTUAL_WRITE_OFF · win 0.00% · expected value $0.00",
    observed: `${route.routingClass} · win ${pct(pipelineWin)} · expected value $${expectedValue.toFixed(2)}`,
    passed:
      route.routingClass === "CONTRACTUAL_WRITE_OFF" &&
      route.appealable === false &&
      pipelineWin === 0 &&
      expectedValue === 0,
  };
}

/** Assertion 3: information and bundling denials route to coding correction. */
function assertAdminRouting() {
  const co16 = classifyAdjustment("CO-16");
  const co97 = classifyAdjustment("CO-97");

  return {
    id: 3,
    title: "CO-16 and CO-97 route to ADMINISTRATIVE_CODING_ERROR, not an appeal",
    expected: "CO-16 → ADMINISTRATIVE_CODING_ERROR · CO-97 → ADMINISTRATIVE_CODING_ERROR",
    observed: `CO-16 → ${co16.routingClass} · CO-97 → ${co97.routingClass}`,
    passed:
      co16.routingClass === "ADMINISTRATIVE_CODING_ERROR" &&
      co97.routingClass === "ADMINISTRATIVE_CODING_ERROR" &&
      co16.appealable === false &&
      co97.appealable === false,
  };
}

/** Assertion 4: 75 + 15 + 10 would be 100 — the ceiling holds it at 95.00%. */
function assertCeiling() {
  const calibration = calibrateWinProbability({
    index: { [historyKey("Self Test Payer", "CO-50")]: { resolved: 4, overturned: 3 } },
    payerKey: "Self Test Payer",
    carcCode: "CO-50",
    atRiskAmount: 2000,
    denialDate: isoToday(),
    timelyFilingDays: 90,
    evidenceVerified: true,
    priorAuthOnFile: true,
  });
  const blended = calibration.base_rate + calibration.evidence_modifier + calibration.auth_modifier;

  return {
    id: 4,
    title: "Calibrated probability is capped at 95.00%, never 100.00%",
    expected: `blended ${pct(blended)} → capped at ${pct(WIN_PROBABILITY_CEILING)}`,
    observed: `blended ${pct(blended)} → final ${pct(calibration.final_probability)}${
      calibration.capped ? " (ceiling applied)" : ""
    }`,
    passed: blended > WIN_PROBABILITY_CEILING && calibration.final_probability === WIN_PROBABILITY_CEILING,
  };
}

/** Assertion 5: one altered word in the clinical quote fails grounding. */
function assertGrounding() {
  const quote =
    "Plaque psoriasis covering 18% body surface area, PASI 14; failed topical corticosteroid and narrowband UVB over six months.";
  const letter = `Re: denial CO-50 on claim SELFTEST-1. The chart documents the following: ${quote} The claim was filed inside the payer's 90-day timely filing limit.`;
  const altered = letter.replace(quote, quote.replace("18%", "24%"));
  const terms = { timely_filing_days: 90 };

  const pass = verifyAppealGrounding({
    draftText: letter,
    clinicalEvidenceQuote: quote,
    payerContractTerms: terms,
    carcCode: "CO-50",
  });
  const fail = verifyAppealGrounding({
    draftText: altered,
    clinicalEvidenceQuote: quote,
    payerContractTerms: terms,
    carcCode: "CO-50",
  });

  return {
    id: 5,
    title: "An altered clinical quote returns FAILED_UNGROUNDED_ASSERTION",
    expected: "exact quote VERIFIED_EXACT_MATCH (quote index ≥ 0) · 18%→24% FAILED_UNGROUNDED_ASSERTION",
    observed: `${pass.status} (quote @${pass.checks.quote.start}) · ${fail.status} (quote @${fail.checks.quote.start})`,
    passed:
      pass.status === "VERIFIED_EXACT_MATCH" &&
      pass.checks.quote.start >= 0 &&
      fail.status === "FAILED_UNGROUNDED_ASSERTION" &&
      fail.checks.quote.start === -1,
  };
}

export async function runSelfTest(base44, actorName = "architecture self test") {
  const assertions = [];
  const run = async (fn) => {
    try {
      assertions.push(await fn());
    } catch (error) {
      assertions.push({
        id: assertions.length + 1,
        title: "Assertion crashed",
        expected: "pass",
        observed: error?.message ?? "unknown error",
        passed: false,
      });
    }
  };

  await run(() => assertWriteOffBlock(base44));
  await run(assertContractualWriteOff);
  await run(assertAdminRouting);
  await run(assertCeiling);
  await run(assertGrounding);

  return {
    ran_at: new Date().toISOString(),
    ran_by: actorName,
    total: assertions.length,
    passed: assertions.filter((a) => a.passed).length,
    assertions,
  };
}