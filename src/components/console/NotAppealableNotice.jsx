import { Ban } from "lucide-react";
import { money } from "@/lib/format";

export default function NotAppealableNotice({ denial }) {
  return (
    <section className="rounded-lg border border-red-600/25 bg-red-500/[0.05]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-red-600/20 px-4 py-2.5">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-red-800">
            Module 2A · contractual write-off route
          </div>
          <div className="mt-0.5 text-[13px] font-semibold text-foreground">Not appealable</div>
        </div>
        <span className="rounded border border-red-600/30 bg-red-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-red-800">
          {denial.carc_code ?? denial.denial_code} · win 0.00%
        </span>
      </header>
      <div className="p-4">
        <p className="text-[12.5px] leading-relaxed text-foreground">
          {denial.routing_detail ||
            "This adjustment is a contracted fee schedule difference, not a disputable denial. Appeal generation is blocked at the routing layer."}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-red-600/15 pt-3 sm:grid-cols-3">
          <div>
            <div className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">
              Adjustment
            </div>
            <div className="nums mt-0.5 text-[12px] text-foreground">
              {money(denial.denied_amount, { cents: true })}
            </div>
          </div>
          <div>
            <div className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">
              Expected recovery
            </div>
            <div className="nums mt-0.5 text-[12px] text-foreground">$0.00</div>
          </div>
          <div>
            <div className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">
              Ledger action
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[12px] text-foreground">
              <Ban className="h-3 w-3 text-red-700" /> write-off
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}