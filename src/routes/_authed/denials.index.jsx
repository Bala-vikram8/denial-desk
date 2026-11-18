import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Sparkles, Loader2 } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import DenialQueueTable from "@/components/console/DenialQueueTable";
import IngestRemittancePanel from "@/components/console/IngestRemittancePanel";
import { base44 } from "@/api/base44Client";
import { asArray } from "@/lib/sdk";
import { money } from "@/lib/format";
import { useServerFn } from "@tanstack/react-start";
import { triageDenial } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/denials/")({
  validateSearch: (search) => ({
    payer: typeof search.payer === "string" ? search.payer : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
    reason: typeof search.reason === "string" ? search.reason : undefined,
  }),
  component: DenialsPage,
});

const STATUS_FILTERS = [
  { value: "", label: "All statuses" },
  { value: "queued", label: "Not triaged" },
  { value: "triaged", label: "Triaged" },
  { value: "review", label: "In review" },
  { value: "submitted", label: "Submitted" },
  { value: "overturned", label: "Overturned" },
  { value: "upheld", label: "Upheld" },
];

export default function DenialsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [denials, setDenials] = useState(null);
  const [triagingId, setTriagingId] = useState(null);
  const [bulkRunning, setBulkRunning] = useState(false);
  const runTriage = useServerFn(triageDenial);

  const load = async () => setDenials(asArray(await base44.entities.Denial.list()));

  useEffect(() => {
    let alive = true;
    (async () => {
      const rows = asArray(await base44.entities.Denial.list());
      if (alive) setDenials(rows);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    if (!denials) return [];
    const filtered = denials.filter(
      (d) =>
        (!search.payer || d.payer_name === search.payer) &&
        (!search.status || d.status === search.status) &&
        (!search.reason || d.ai_category === search.reason),
    );
    return filtered.sort((a, b) => (b.ai_expected_value || 0) - (a.ai_expected_value || 0));
  }, [denials, search.payer, search.status, search.reason]);

  const untriaged = rows.filter((d) => !d.ai_category);
  const atRisk = rows.reduce((sum, d) => sum + (Number(d.denied_amount) || 0), 0);
  const expected = rows.reduce((sum, d) => sum + (Number(d.ai_expected_value) || 0), 0);
  const payers = Array.from(new Set((denials ?? []).map((d) => d.payer_name))).sort();

  const handleTriage = async (id) => {
    setTriagingId(id);
    try {
      await runTriage({ data: { denialId: id } });
      await load();
    } finally {
      setTriagingId(null);
    }
  };

  const handleBulk = async () => {
    setBulkRunning(true);
    try {
      for (const denial of untriaged) {
        await runTriage({ data: { denialId: denial.id } });
      }
      await load();
    } finally {
      setBulkRunning(false);
    }
  };

  const setFilter = (patch) => navigate({ to: "/denials", search: { ...search, ...patch } });

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Denial triage"
        title="Queue, sorted by expected value"
        description="Dollars at risk × modeled win probability. Free-text payer reasons are classified before the specialist decides what to work."
        actions={
          <div className="flex items-center gap-2">
            <IngestRemittancePanel onIngested={load} />
            {untriaged.length > 0 && (
              <button
                onClick={handleBulk}
                disabled={bulkRunning}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {bulkRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Triage {untriaged.length} untriaged
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
            In view
          </div>
          <div className="nums text-[13px] font-semibold text-foreground">
            {rows.length} denials · {money(atRisk)} at risk · {money(expected)} expected
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select
            value={search.payer ?? ""}
            onChange={(e) => setFilter({ payer: e.target.value || undefined })}
            className="h-8 rounded-md border border-border bg-background px-2 text-[12px] text-foreground"
          >
            <option value="">All payers</option>
            {payers.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={search.status ?? ""}
            onChange={(e) => setFilter({ status: e.target.value || undefined })}
            className="h-8 rounded-md border border-border bg-background px-2 text-[12px] text-foreground"
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          {search.reason && (
            <span className="inline-flex items-center gap-1.5 rounded border border-accent/30 bg-accent/5 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.06em] text-accent">
              {search.reason}
              <button
                onClick={() => setFilter({ reason: undefined })}
                className="text-accent/70 hover:text-accent"
                aria-label="Remove category filter"
              >
                ×
              </button>
            </span>
          )}
          {(search.payer || search.status || search.reason) && (
            <button
              onClick={() => navigate({ to: "/denials", search: {} })}
              className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground hover:text-foreground"
            >
              clear
            </button>
          )}
        </div>
      </div>

      {!denials ? (
        <div className="h-[320px] animate-pulse rounded-lg border border-border bg-card" />
      ) : (
        <DenialQueueTable denials={rows} triagingId={triagingId} onTriage={handleTriage} />
      )}

      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        Expected value is at-risk amount × calibrated win probability, so a $4,280 claim at 78% outranks a
        $12,600 claim at 22%. Hover any win figure for the Module 2B breakdown — base rate plus evidence and
        prior-auth modifiers. Appeal deadlines within 14 days are flagged in red.
      </p>
    </div>
  );
}