// Module 1 denial lifecycle: only these two states count as open work.
export const OPEN_STATUSES = ["AWAITING_TRIAGE", "IN_APPEAL"];

const sumBy = (rows, fn) => rows.reduce((total, row) => total + (Number(fn(row)) || 0), 0);
const avgBy = (rows, fn) => (rows.length ? sumBy(rows, fn) / rows.length : 0);
const group = (rows, keyFn) =>
  rows.reduce((acc, row) => {
    const key = keyFn(row) || "Unclassified";
    (acc[key] ||= []).push(row);
    return acc;
  }, {});

const isResolved = (d) => d.status === "RESOLVED";
const isOverturned = (d) => d.status === "RESOLVED" && d.outcome === "overturned";

export function computeMetrics(denials = [], appeals = []) {
  const open = denials.filter((d) => OPEN_STATUSES.includes(d.status));
  const resolved = denials.filter(isResolved);
  const overturned = denials.filter(isOverturned);

  const recoveredFromDenials = sumBy(denials, (d) => d.recovered_amount);
  const recovered = recoveredFromDenials || sumBy(appeals, (a) => a.recovered_amount);
  const resolvedCount = resolved.length;

  const byPayer = Object.entries(group(denials, (d) => d.payer_name))
    .map(([payer, rows]) => {
      const payerResolved = rows.filter(isResolved);
      return {
        payer,
        count: rows.length,
        denied: sumBy(rows, (r) => r.at_risk_amount),
        atRisk: sumBy(rows.filter((d) => OPEN_STATUSES.includes(d.status)), (r) => r.at_risk_amount),
        recovered: sumBy(rows, (r) => r.recovered_amount),
        overturnRate: payerResolved.length
          ? Math.round((rows.filter(isOverturned).length / payerResolved.length) * 100)
          : 0,
        avgDays: Math.round(avgBy(payerResolved, (r) => r.days_to_resolve)),
        resolved: payerResolved.length,
      };
    })
    .sort((a, b) => b.denied - a.denied);

  const byReason = Object.entries(group(denials, (d) => d.ai_category))
    .map(([reason, rows]) => ({
      reason,
      count: rows.length,
      denied: sumBy(rows, (r) => r.at_risk_amount),
      recovered: sumBy(rows, (r) => r.recovered_amount),
    }))
    .sort((a, b) => b.denied - a.denied);

  const months = [];
  const seen = {};
  denials.forEach((d) => {
    const date = new Date(d.denial_date);
    if (Number.isNaN(date.getTime())) return;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (!seen[key]) {
      seen[key] = {
        key,
        month: date.toLocaleDateString("en-US", { month: "short" }),
        denied: 0,
        recovered: 0,
        count: 0,
      };
      months.push(seen[key]);
    }
    seen[key].denied += Number(d.at_risk_amount) || 0;
    seen[key].recovered += Number(d.recovered_amount) || 0;
    seen[key].count += 1;
  });
  months.sort((a, b) => a.key.localeCompare(b.key));

  return {
    totalDenied: sumBy(denials, (d) => d.at_risk_amount),
    recovered,
    atRisk: sumBy(open, (d) => d.at_risk_amount),
    expectedValue: sumBy(open, (d) => d.ai_expected_value),
    openCount: open.length,
    overturnRate: resolvedCount ? Math.round((overturned.length / resolvedCount) * 100) : 0,
    avgDays: Math.round(avgBy(resolved, (d) => d.days_to_resolve)),
    hoursSaved: Math.round(sumBy(denials, (d) => d.hours_saved)),
    resolvedCount,
    denialCount: denials.length,
    byPayer,
    byReason,
    months,
    nextUp: [...open].sort((a, b) => (b.ai_expected_value || 0) - (a.ai_expected_value || 0)).slice(0, 3),
  };
}