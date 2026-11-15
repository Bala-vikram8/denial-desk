import { money, claimStage } from "@/lib/format";
import StatusPill from "@/components/console/StatusPill";

export default function ScrubClaimList({ claims = [], selectedId, onSelect }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="border-b border-border px-3 py-2 font-mono text-[9px] uppercase tracking-[0.13em] text-muted-foreground">
        Batch · {claims.length} claims
      </div>
      <ul className="max-h-[620px] divide-y divide-border overflow-y-auto">
        {claims.map((claim) => {
          const active = claim.id === selectedId;
          return (
            <li key={claim.id}>
              <button
                onClick={() => onSelect(claim.id)}
                className={`flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                  active ? "bg-accent/5" : "hover:bg-muted/40"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono text-[10.5px] ${active ? "text-accent" : "text-foreground"}`}
                    >
                      {claim.claim_number}
                    </span>
                    {typeof claim.risk_score === "number" && claim.scrubbed_at && (
                      <span className="nums font-mono text-[9px] text-muted-foreground">
                        {claim.risk_score}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {claim.payer_name} · {claim.provider_specialty}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="nums text-[11.5px] text-foreground">{money(claim.total_charged)}</div>
                  <div className="mt-1">
                    <StatusPill value={claimStage(claim)} />
                  </div>
                </div>
              </button>
            </li>
          );
        })}
        {claims.length === 0 && (
          <li className="px-3 py-8 text-center text-[12px] text-muted-foreground">
            Nothing in this bucket — switch tabs.
          </li>
        )}
      </ul>
    </div>
  );
}