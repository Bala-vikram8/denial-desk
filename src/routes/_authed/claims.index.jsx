import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search, ArrowUpRight } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import StatusPill from "@/components/console/StatusPill";
import { base44 } from "@/api/base44Client";
import { asArray } from "@/lib/sdk";
import { money, dateShort, claimStage } from "@/lib/format";

export const Route = createFileRoute("/_authed/claims/")({
  component: ClaimsPage,
});

const STATUSES = ["", "intake", "needs_fix", "ready", "SUBMITTED", "DENIED", "PAID", "WRITTEN_OFF"];

export default function ClaimsPage() {
  const [claims, setClaims] = useState(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [payer, setPayer] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const rows = asArray(
        await base44.entities.Claim.filter({}, { sort: "-service_date", limit: 200 }),
      );
      if (alive) setClaims(rows);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const payers = useMemo(
    () => Array.from(new Set((claims ?? []).map((c) => c.payer_name))).sort(),
    [claims],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (claims ?? []).filter(
      (c) =>
        (!status || claimStage(c) === status) &&
        (!payer || c.payer_name === payer) &&
        (!q ||
          c.claim_number?.toLowerCase().includes(q) ||
          c.patient_name?.toLowerCase().includes(q) ||
          c.provider_name?.toLowerCase().includes(q)),
    );
  }, [claims, query, status, payer]);

  const billed = rows.reduce((sum, c) => sum + (Number(c.total_charged) || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Claims"
        title="Every claim in the group"
        description="A working sample of 100 claims from the last six months for a 14-provider group across four payers. Status reflects where each claim sits in the pipeline."
      />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Claim, patient or provider"
            className="h-8 w-56 rounded-md border border-border bg-background pl-7 pr-2 text-[12px] text-foreground placeholder:text-muted-foreground/70 focus:border-accent focus:outline-none"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-8 rounded-md border border-border bg-background px-2 text-[12px]"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s ? s.replace(/_/g, " ") : "All statuses"}
            </option>
          ))}
        </select>
        <select
          value={payer}
          onChange={(e) => setPayer(e.target.value)}
          className="h-8 rounded-md border border-border bg-background px-2 text-[12px]"
        >
          <option value="">All payers</option>
          {payers.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <div className="nums ml-auto text-[11.5px] text-muted-foreground">
          {rows.length} claims · {money(billed)} billed
        </div>
      </div>

      {!claims ? (
        <div className="h-[420px] animate-pulse rounded-lg border border-border bg-card" />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                  <th className="px-3 py-2 font-normal">Claim</th>
                  <th className="px-3 py-2 font-normal">Patient</th>
                  <th className="px-3 py-2 font-normal">Payer</th>
                  <th className="px-3 py-2 font-normal">Provider</th>
                  <th className="px-3 py-2 font-normal">Service</th>
                  <th className="px-3 py-2 text-right font-normal">Billed</th>
                  <th className="px-3 py-2 text-right font-normal">Risk</th>
                  <th className="px-3 py-2 font-normal">Status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-[10.5px] text-foreground">{c.claim_number}</td>
                    <td className="px-3 py-2 text-[12px] text-foreground">{c.patient_name}</td>
                    <td className="px-3 py-2 text-[12px] text-muted-foreground">{c.payer_name}</td>
                    <td className="px-3 py-2 text-[12px] text-muted-foreground">{c.provider_name}</td>
                    <td className="px-3 py-2 nums font-mono text-[10px] text-muted-foreground">
                      {dateShort(c.service_date)}
                    </td>
                    <td className="px-3 py-2 text-right nums text-[12px] text-foreground">
                      {money(c.total_charged)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {c.scrubbed_at ? (
                        <span
                          className={`nums font-mono text-[10px] ${
                            c.risk_level === "high"
                              ? "text-red-700"
                              : c.risk_level === "medium"
                                ? "text-amber-700"
                                : "text-emerald-700"
                          }`}
                        >
                          {c.risk_score}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-muted-foreground/60">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <StatusPill value={claimStage(c)} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        to="/claims/$claimId"
                        params={{ claimId: c.id }}
                        className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.06em] text-muted-foreground hover:text-accent"
                      >
                        open <ArrowUpRight className="h-2.5 w-2.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">
                      No claims match this search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}