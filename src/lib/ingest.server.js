import { requireReviewer, withClaim, deadline, digest } from "./workflow.server.js";
import {
  classifyAdjustment,
  buildHistoryIndex,
  calibrateWinProbability,
  timelyFilingDaysFor,
} from "./module2.js";
import { roundMoney, roundPercent } from "./module1.js";
import { parseX12Remittance } from "./x12.js";
import { asArray, todayIso } from "./sdk.js";
import { logTransition } from "./audit.server.js";

const MODELLED_CARC_CODES = ["CO-16", "CO-97", "PR-27", "CO-29", "CO-50", "CO-11", "CO-45"];

const canonical = (name) =>
  String(name ?? "")
    .trim()
    .toUpperCase();

export async function ingest(context, raw) {
  const db = requireReviewer(context);
  const parsed = parseX12Remittance(raw);
  const { Claim, Denial, Payer } = db.entities;
  const today = todayIso();
  const results = [];
  let ingested = 0;
  for (const remit of parsed.claims) {
    const matches = asArray(await Claim.filter({ claim_number: remit.claimId }, "-created_date", 2));
    const report = (outcome, carc) => results.push({ claimId: remit.claimId, outcome, carc });
    if (matches.length !== 1) {
      report(matches.length ? "AMBIGUOUS_CLAIM" : "CLAIM_NOT_FOUND");
      continue;
    }
    await withClaim(db, context.user, matches[0].id, "ingest", async (claim, begin, operation) => {
      const payer = claim.payer_id && (await Payer.get(claim.payer_id));
      if (
        !payer ||
        payer.name !== claim.payer_name ||
        canonical(remit.payerName) !== canonical(payer.name) ||
        claim.claim_number !== remit.claimId ||
        !remit.serviceDate ||
        claim.service_date !== remit.serviceDate ||
        !remit.receivedDate ||
        remit.receivedDate < remit.serviceDate ||
        remit.receivedDate > today ||
        !(
          (claim.status === "submitted" && claim.claim_status === "SUBMITTED") ||
          (claim.status === "denied" && claim.claim_status === "DENIED")
        ) ||
        remit.chargedAmount !== (claim.total_charged ?? claim.billed_amount)
      ) {
        report("CLAIM_CONFLICT");
        return;
      }
      if (!remit.adjustments.length) {
        report("NO_ADJUSTMENT");
        return;
      }
      const key = await digest([payer.id, claim.id, remit.trace]);
      const eventHash = await digest([
        remit.clpSegment,
        remit.serviceDate,
        remit.receivedDate,
        remit.adjustments.map((a) => [a.carc, a.amount]),
      ]);
      const existing = asArray(await Denial.filter({ claim_id: claim.id }, "-created_date", 500));
      if (existing.length >= 500) throw new Error("History requires manual reconciliation.");
      const prior = existing.filter((row) => row.event_key === key);
      if (prior.length) {
        report(
          prior.length === remit.adjustments.length && prior.every((row) => row.event_hash === eventHash)
            ? "ALREADY_ON_FILE"
            : "REVISION_REVIEW",
        );
        return;
      }
      if (
        existing.some(
          (row) =>
            !row.event_key && remit.adjustments.some((a) => a.carc === (row.carc_code ?? row.denial_code)),
        )
      ) {
        report("LEGACY_EVENT_REVIEW");
        return;
      }
      if (remit.adjustments.some((a) => !MODELLED_CARC_CODES.includes(a.carc) || a.amount <= 0)) {
        report("CARC_NOT_MODELLED");
        return;
      }
      const index = buildHistoryIndex(asArray(await Denial.list()));
      const timelyFilingDays = timelyFilingDaysFor(payer);
      const appealDeadline = deadline(
        remit.receivedDate,
        payer.contract_terms?.appeal_window_days ?? payer.appeal_window_days,
      );
      await begin({ event_key: key, event_hash: eventHash, count: remit.adjustments.length });
      for (const adjustment of remit.adjustments) {
        const carc = adjustment.carc;
        const route = classifyAdjustment(carc);
        const isWriteOff = route.routingClass === "CONTRACTUAL_WRITE_OFF";
        const charged = Number(claim.total_charged ?? claim.billed_amount) || adjustment.amount;
        const atRisk = roundMoney(Math.min(adjustment.amount, charged));
        // Provisional for the existing queue. Approval requires a separately confirmed decision date.
        const denialDate = remit.receivedDate;
        const calibration = calibrateWinProbability({
          index,
          payerKey: claim.payer_name,
          carcCode: carc,
          atRiskAmount: atRisk,
          denialDate,
          timelyFilingDays,
          evidenceVerified: false,
          priorAuthOnFile: Boolean(claim.prior_auth_on_file),
          today,
        });
        const win = isWriteOff ? 0 : calibration.final_probability;

        const denial = await Denial.create({
          claim_id: claim.id,
          claim_number: claim.claim_number,
          payer_name: claim.payer_name,
          patient_name: claim.patient_name,
          provider_name: claim.provider_name,
          service_date: remit.serviceDate,
          carc_code: carc,
          denial_code: carc,
          denial_reason: `${carc} — ${adjustment.description}`,
          denied_amount: roundMoney(adjustment.amount),
          at_risk_amount: atRisk,
          denial_date: denialDate,
          received_date: remit.receivedDate,
          event_key: key,
          event_hash: eventHash,
          appeal_deadline: appealDeadline,
          status: isWriteOff ? "written_off" : "queued",
          denial_status: isWriteOff ? "UNAPPEALABLE" : "AWAITING_TRIAGE",
          win_probability: roundPercent(win),
          routing_class: route.routingClass,
          routing_detail: route.nextStep,
          calibration,
          x12_segment: remit.clpSegment,
        });

        ingested += 1;
        results.push({
          claimId: remit.claimId,
          carc,
          outcome: "INGESTED",
          denialId: denial.id,
          routingClass: route.routingClass,
          atRisk,
          win,
        });
        await logTransition(db, {
          entityType: "denial",
          entityId: denial.id,
          claimId: claim.id,
          denialId: denial.id,
          actorName: context.user.id,
          action: "X12 835 remittance ingested",
          payload: { operation, event_key: key, carc, atRisk },
        });
      }
      await Claim.update(claim.id, { claim_status: "DENIED", status: "denied" });
    });
  }
  return {
    parsed: {
      claims: parsed.claims.length,
      segments: parsed.segmentCount,
      totalPaid: parsed.totalPaid,
      totalAdjusted: parsed.totalAdjusted,
    },
    ingested,
    results,
  };
}
