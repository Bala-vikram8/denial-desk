import { Sparkles } from "lucide-react";

// Static product preview: mirrors the real triage queue, no data needed.
const ROWS = [
  { code: "CO-16", payer: "UnitedHealth", amount: "$4,280", win: "78%", ev: "$3,338", tone: "amber" },
  { code: "CO-97", payer: "Aetna", amount: "$1,940", win: "91%", ev: "$1,766", tone: "amber" },
  { code: "PR-27", payer: "BCBS", amount: "$12,600", win: "22%", ev: "$2,772", tone: "red" },
  { code: "CO-29", payer: "Cigna", amount: "$680", win: "64%", ev: "$435", tone: "amber" },
];

const TONE = {
  amber: "border-amber-500/25 bg-amber-500/10 text-amber-700",
  red: "border-red-500/25 bg-red-500/10 text-red-700",
};

export default function QueuePreview() {
  return (
    <div className="relative">
      <div className="absolute -left-3 -top-3 hidden h-full w-full rounded-xl border border-border/70 bg-card/40 sm:block" />
      <div className="relative overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(16,32,48,0.04),0_18px_50px_-24px_rgba(16,32,48,0.28)]">
        <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-3">
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
              Triage queue
            </div>
            <div className="mt-0.5 text-[13px] font-semibold text-foreground">Sorted by expected value</div>
          </div>
          <span className="flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent/10 px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-accent">
            <Sparkles className="h-3 w-3" /> AI triaged
          </span>
        </div>

        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border/70 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              <th className="px-4 py-2 font-normal">Code</th>
              <th className="px-2 py-2 font-normal">Payer</th>
              <th className="px-2 py-2 text-right font-normal">At risk</th>
              <th className="px-2 py-2 text-right font-normal">Win</th>
              <th className="px-4 py-2 text-right font-normal">EV</th>
            </tr>
          </thead>
          <tbody className="nums">
            {ROWS.map((r) => (
              <tr key={r.code + r.amount} className="border-b border-border/50 last:border-0">
                <td className="px-4 py-2.5">
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${TONE[r.tone]}`}>
                    {r.code}
                  </span>
                </td>
                <td className="px-2 py-2.5 text-[12.5px] text-foreground">{r.payer}</td>
                <td className="px-2 py-2.5 text-right text-[12.5px] text-foreground">{r.amount}</td>
                <td className="px-2 py-2.5 text-right text-[12.5px] text-muted-foreground">{r.win}</td>
                <td className="px-4 py-2.5 text-right text-[12.5px] font-semibold text-foreground">{r.ev}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex items-center justify-between border-t border-border bg-muted/40 px-4 py-2.5">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
            26 denials · 4 payers
          </span>
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-accent">
            classified in 41s
          </span>
        </div>
      </div>

      <div className="absolute -bottom-5 -right-3 hidden items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 shadow-lg sm:flex">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        <span className="nums text-[11.5px] text-foreground">
          <span className="font-semibold">$41,860</span> recoverable this cycle
        </span>
      </div>
    </div>
  );
}