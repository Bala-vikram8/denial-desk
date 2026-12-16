import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, GitCompareArrows } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import StatusPill from "@/components/console/StatusPill";
import GroundingBadge from "@/components/console/GroundingBadge";
import KpiTile from "@/components/console/KpiTile";
import { base44 } from "@/api/base44Client";
import { asArray } from "@/lib/sdk";
import { money, pct, dateShort } from "@/lib/format";
import { CircleDollarSign, Percent, GitBranch, FileSignature } from "lucide-react";

export const Route = createFileRoute("/_authed/appeals")({
  component: AppealsPage,
});

const FILTERS = ["", "draft", "approved", "submitted", "overturned", "upheld", "rejected"];

export default function AppealsPage() {
  const [appeals, setAppeals] = useState(null);
  const [denials, setDenials] = useState([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const [appealRows, denialRows] = await Promise.all([
        base44.entities.Appeal.filter({}, { sort: "-created_date", limit: 200 }).then(asArray),
        base44.entities.Denial.list().then(asArray),
      ]);
      if (!alive) return;
      setAppeals(appealRows);
      setDenials(denialRows);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const denialById = useMemo(
    () => Object.fromEntries((denials ?? []).map((d) => [d.id, d])),
    [denials],
  );

  const rows = useMemo(
    () => (appeals ?? []).filter((a) => !status || a.status === status),
    [appeals, status],
  );

  const submitted = (appeals ?? []).filter((a) => ["submitted", "overturned", "upheld"].includes(a.status));
  const decided = (appeals ?? []).filter((a) => ["overturned", "upheld"].includes(a.status));
  const overturned = (appeals ?? []).filter((a) => a.status === "overturned");
  const recovered = decided.reduce((sum, a) => sum + (Number(a.recovered_amount) || 0), 0);
  const avgEdit = decided.length
    ? Math.round(decided.reduce((sum, a) => sum + (Number(a.edit_ratio) || 0), 0) / decided.length)
    : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Appeals"
        title="Drafts, approvals and outcomes"
        description="Every appeal keeps two artifacts: what the model wrote and what the specialist approved. The gap between them is the honest measure of how much the AI actually did."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          label="Simulated filings"
          value={submitted.length}
          hint={`${(appeals ?? []).length} packages generated`}
          icon={FileSignature}
        />
        <KpiTile
          label="Overturn rate"
          value={decided.length ? pct(Math.round((overturned.length / decided.length) * 100)) : "—"}
          hint={`${overturned.length} of ${decided.length} decided`}
          icon={Percent}
        />
        <KpiTile
          label="Recovered via appeal"
          value={money(recovered)}
          tone="success"
          hint="Closed appeals only"
          icon={CircleDollarSign}
        />
        <KpiTile
          label="Avg human edit"
          value={decided.length ? pct(avgEdit) : "—"}
          hint="Share of the AI draft the reviewer changed"
          icon={GitBranch}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card px-4 py-3">
        {FILTERS.map((f) => (
          <button
            key={f || "all"}
            onClick={() => setStatus(f)}
            className={`rounded px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-colors ${
              status === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {f || "all"}
          </button>
        ))}
      </div>

      {!appeals ? (
        <div className="h-[320px] animate-pulse rounded-lg border border-border bg-card" />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                  <th className="px-3 py-2 font-normal">Claim</th>
                  <th className="px-3 py-2 font-normal">Payer</th>
                  <th className="px-3 py-2 font-normal">CARC</th>
                  <th className="px-3 py-2 font-normal">Grounding · Module 3</th>
                  <th className="px-3 py-2 font-normal">Status</th>
                  <th className="px-3 py-2 text-right font-normal">Human edit</th>
                  <th className="px-3 py-2 text-right font-normal">Recovered</th>
                  <th className="px-3 py-2 font-normal">Submitted</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const denial = denialById[a.denial_id];
                  return (
                    <tr key={a.id} className="border-b border-border/60 last:border-0 hover:bg-muted/30">
                      <td className="px-3 py-2 font-mono text-[10.5px] text-foreground">{a.claim_number}</td>
                      <td className="px-3 py-2 text-[12px] text-muted-foreground">{a.payer_name}</td>
                      <td className="px-3 py-2">
                        <span className="rounded border border-border bg-muted px-1 py-[1px] font-mono text-[9.5px] text-muted-foreground">
                          {a.denial_code}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <GroundingBadge grounding={a.grounding} status={a.grounding_status} />
                      </td>
                      <td className="px-3 py-2">
                        <StatusPill value={a.status} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        {typeof a.edit_ratio === "number" ? (
                          <span className="nums inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                            <GitCompareArrows className="h-2.5 w-2.5" />
                            {pct(a.edit_ratio)}
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] text-muted-foreground/60">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right nums text-[12px] font-medium text-emerald-700">
                        {a.recovered_amount ? money(a.recovered_amount) : "—"}
                      </td>
                      <td className="px-3 py-2 nums font-mono text-[10px] text-muted-foreground">
                        {a.submitted_at ? dateShort(a.submitted_at) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {denial ? (
                          <Link
                            to="/denials/$denialId"
                            params={{ denialId: denial.id }}
                            className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.06em] text-muted-foreground hover:text-accent"
                          >
                            open <ArrowUpRight className="h-2.5 w-2.5" />
                          </Link>
                        ) : (
                          <span className="font-mono text-[9px] text-muted-foreground/50">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">
                      No appeals with this status.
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