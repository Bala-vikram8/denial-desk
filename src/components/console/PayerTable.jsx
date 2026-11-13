import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { money, pct } from "@/lib/format";

export default function PayerTable({ payers = [] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
            Payer scorecard
          </div>
          <div className="mt-0.5 text-[13px] font-semibold text-foreground">
            Recovery performance · click a payer to open its queue
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
              <th className="px-4 py-2 font-normal">Payer</th>
              <th className="px-3 py-2 text-right font-normal">Denials</th>
              <th className="px-3 py-2 text-right font-normal">Denied $</th>
              <th className="px-3 py-2 text-right font-normal">At risk</th>
              <th className="px-3 py-2 text-right font-normal">Recovered</th>
              <th className="px-3 py-2 text-right font-normal">Overturn</th>
              <th className="px-4 py-2 text-right font-normal">Avg days</th>
            </tr>
          </thead>
          <tbody className="nums">
            {payers.map((p) => (
              <tr key={p.payer} className="border-b border-border/60 last:border-0 hover:bg-muted/30">
                <td className="px-4 py-2.5">
                  <Link
                    to="/denials"
                    search={{ payer: p.payer }}
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-foreground hover:text-accent"
                  >
                    {p.payer}
                    <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                  </Link>
                </td>
                <td className="px-3 py-2.5 text-right text-[12.5px] text-muted-foreground">{p.count}</td>
                <td className="px-3 py-2.5 text-right text-[12.5px] text-foreground">{money(p.denied)}</td>
                <td className="px-3 py-2.5 text-right text-[12.5px] text-amber-800">{money(p.atRisk)}</td>
                <td className="px-3 py-2.5 text-right text-[12.5px] font-medium text-emerald-700">
                  {money(p.recovered)}
                </td>
                <td className="px-3 py-2.5 text-right text-[12.5px] text-foreground">
                  {p.resolved ? pct(p.overturnRate) : "—"}
                </td>
                <td className="px-4 py-2.5 text-right text-[12.5px] text-muted-foreground">
                  {p.avgDays ? `${p.avgDays}d` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}