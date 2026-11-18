import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { timelyFilingDaysFor, filingDeadline } from "@/lib/module2";
import { roundMoney } from "@/lib/module1";

// Appeal Deadline Management — the deterministic scan behind the scheduled workflow.
// Open, appealable denials only; deadline is denial_date + the payer's timely filing
// days; anything inside 14 days is flagged and audited exactly once per escalation.

const asArray = (result) => (Array.isArray(result) ? result : result?.items ?? []);
const isoToday = () => new Date().toISOString().slice(0, 10);
const WINDOW_DAYS = 14;
const OPEN_STATUSES = ["AWAITING_TRIAGE", "IN_APPEAL"];
const DAY = 86400000;

export const Route = createFileRoute("/api/ops/appeal-deadlines")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Admin only." }, { status: 403 });
        }
        const base44 = context.getBase44().asServiceRole;
        const [denials, payers] = await Promise.all([
          base44.entities.Denial.list().then(asArray),
          base44.entities.Payer.list().then(asArray),
        ]);

        // Append-only audit: a rerun never deletes an earlier
        // ESCALATED_DEADLINE_RISK row. The history stays intact and each scan
        // carries its own batch id.
        const today = isoToday();
        const now = new Date().toISOString();
        const run_id = `adm-${now}`;
        const flagged = [];
        const cleared = [];

        for (const denial of denials) {
          if (!OPEN_STATUSES.includes(String(denial.denial_status ?? "").toUpperCase())) continue;

          const payer = payers.find((p) => p.name === denial.payer_name) ?? null;
          const filingDays = timelyFilingDaysFor(payer);
          const deadline = filingDeadline(denial.denial_date, filingDays);
          const daysLeft = deadline
            ? Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY)
            : null;
          const urgent = daysLeft !== null && daysLeft >= 0 && daysLeft <= WINDOW_DAYS;
          const wasUrgent = denial.deadline_risk === "URGENT_DEADLINE_RISK";

          // The operative deadline is the timely filing window, so the record and
          // the flag never disagree about which date is at risk.
          const patch = {};
          if (deadline && denial.appeal_deadline !== deadline) patch.appeal_deadline = deadline;
          if (urgent && !wasUrgent) patch.deadline_risk = "URGENT_DEADLINE_RISK";
          if (!urgent && wasUrgent) patch.deadline_risk = "NONE";
          if (Object.keys(patch).length) await base44.entities.Denial.update(denial.id, patch);

          if (urgent) {
            const row = {
              denial_id: denial.id,
              claim_number: denial.claim_number,
              payer_name: denial.payer_name,
              carc_code: denial.carc_code ?? denial.denial_code,
              deadline,
              days_left: daysLeft,
              at_risk_amount: roundMoney(denial.at_risk_amount ?? denial.denied_amount),
            };
            flagged.push(row);

            if (!wasUrgent) {
              await base44.entities.ActivityLog.create({
                entity_type: "denial",
                entity_id: denial.id,
                action: "ESCALATED_DEADLINE_RISK",
                payload: { ...row, run_id, window_days: WINDOW_DAYS, filing_days: filingDays, rule: "URGENT_DEADLINE_RISK" },
                performed_at: now,
                occurred_at: now,
                actor: "system",
                actor_name: "Appeal Deadline Management",
                detail: `${denial.claim_number} · ${denial.carc_code ?? denial.denial_code} · ${daysLeft} day(s) left on a ${filingDays}-day timely filing window · $${row.at_risk_amount} at risk`,
                claim_id: denial.claim_id,
                denial_id: denial.id,
              });
            }
          } else if (wasUrgent) {
            cleared.push(denial.id);
          }
        }

        return Response.json({
          run_id,
          scanned_open_denials: denials.filter((d) =>
            OPEN_STATUSES.includes(String(d.denial_status ?? "").toUpperCase()),
          ).length,
          window_days: WINDOW_DAYS,
          flagged: flagged.length,
          cleared: cleared.length,
          flagged_denials: flagged,
        });
      },
    },
  },
});