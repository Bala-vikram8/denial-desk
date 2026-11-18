import { Link } from "@tanstack/react-router";
import { Sparkles, ArrowRight, Loader2 } from "lucide-react";
import StatusPill from "@/components/console/StatusPill";
import CalibrationBreakdown from "@/components/console/CalibrationBreakdown";
import { ROUTING_LABEL } from "@/lib/module2";
import { money, pct, dateShort, daysUntil } from "@/lib/format";

export default function DenialQueueTable({ denials = [], triagingId, onTriage }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[940px] border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
              <th className="px-3 py-2 font-normal">CARC</th>
              <th className="px-3 py-2 font-normal">Payer</th>
              <th className="px-3 py-2 font-normal">Claim</th>
              <th className="px-3 py-2 font-normal">AI category</th>
              <th className="px-3 py-2 text-right font-normal">At risk</th>
              <th className="px-3 py-2 text-right font-normal">Win</th>
              <th className="px-3 py-2 text-right font-normal">Expected</th>
              <th className="px-3 py-2 font-normal">Status</th>
              <th className="px-3 py-2 text-right font-normal">Deadline</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {denials.map((d) => {
              const deadline = daysUntil(d.appeal_deadline);
              const urgent = deadline !== null && deadline <= 14;
              return (
                <tr key={d.id} className="border-b border-border/60 last:border-0 hover:bg-muted/30">
                  <td className="px-3 py-2.5">
                    <Link
                      to="/denials/$denialId"
                      params={{ denialId: d.id }}
                      className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:border-accent hover:text-accent"
                    >
                      {d.denial_code}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] text-foreground">{d.payer_name}</td>
                  <td className="px-3 py-2.5 font-mono text-[10.5px] text-muted-foreground">{d.claim_number}</td>
                  <td className="px-3 py-2.5">
                    {d.ai_category ? (
                      <div className="space-y-1">
                        <span className="block text-[12px] text-foreground">{d.ai_category}</span>
                        {d.routing_class && (
                          <span className="inline-block rounded border border-border bg-muted px-1.5 py-[1px] font-mono text-[8px] uppercase tracking-[0.06em] text-muted-foreground">
                            {ROUTING_LABEL[d.routing_class] ?? d.routing_class}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-amber-700">
                        not triaged
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right nums text-[12.5px] text-foreground">
                    {money(d.denied_amount)}
                  </td>
                  <td className="px-3 py-2.5 text-right nums text-[12.5px] text-muted-foreground">
                    {d.ai_category ? (
                      <CalibrationBreakdown
                        calibration={d.calibration}
                        value={pct(d.ai_win_probability)}
                      />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right nums text-[12.5px] font-semibold text-foreground">
                    {d.ai_expected_value ? money(d.ai_expected_value) : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill value={d.status} />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      className={`nums font-mono text-[10px] ${
                        urgent ? "text-red-700" : "text-muted-foreground"
                      }`}
                    >
                      {dateShort(d.appeal_deadline)}
                      {deadline !== null && deadline >= 0 ? ` · ${deadline}d` : ""}
                    </span>
                    {d.deadline_risk === "URGENT_DEADLINE_RISK" && (
                      <span className="mt-[3px] block font-mono text-[8px] uppercase tracking-[0.06em] text-red-700">
                        urgent deadline
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {d.status === "queued" || !d.ai_category ? (
                      <button
                        onClick={() => onTriage(d.id)}
                        disabled={triagingId === d.id}
                        className="inline-flex items-center gap-1 rounded border border-accent/30 bg-accent/5 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-accent hover:bg-accent/10 disabled:opacity-50"
                      >
                        {triagingId === d.id ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-2.5 w-2.5" />
                        )}
                        triage
                      </button>
                    ) : (
                      <Link
                        to="/denials/$denialId"
                        params={{ denialId: d.id }}
                        className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.06em] text-muted-foreground hover:text-foreground"
                      >
                        open <ArrowRight className="h-2.5 w-2.5" />
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
            {denials.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">
                  No denials match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}