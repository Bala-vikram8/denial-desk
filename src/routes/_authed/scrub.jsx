import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, ScanLine } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import ScrubClaimList from "@/components/console/ScrubClaimList";
import ScrubResult from "@/components/console/ScrubResult";
import { base44 } from "@/api/base44Client";
import { asArray } from "@/lib/sdk";
import { money } from "@/lib/format";
import { useServerFn } from "@tanstack/react-start";
import { scrubClaim } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/scrub")({
  component: ScrubPage,
});

const TABS = [
  { value: "review", label: "Needs review" },
  { value: "ready", label: "Ready to submit" },
  { value: "all", label: "All claims" },
];

const REVIEW_STATUSES = ["intake", "scrubbing", "needs_fix"];

export default function ScrubPage() {
  const [claims, setClaims] = useState(null);
  const [payers, setPayers] = useState([]);
  const [tab, setTab] = useState("review");
  const [selectedId, setSelectedId] = useState(null);
  const [batch, setBatch] = useState(null);
  const runScrub = useServerFn(scrubClaim);

  const load = async () => {
    const [rows, payerRows] = await Promise.all([
      base44.entities.Claim.filter({}, { sort: "-service_date", limit: 200 }).then(asArray),
      base44.entities.Payer.list().then(asArray),
    ]);
    setClaims(rows);
    setPayers(payerRows);
    return rows;
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      const [rows, payerRows] = await Promise.all([
        base44.entities.Claim.filter({}, { sort: "-service_date", limit: 200 }).then(asArray),
        base44.entities.Payer.list().then(asArray),
      ]);
      if (!alive) return;
      setClaims(rows);
      setPayers(payerRows);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const buckets = useMemo(() => {
    const all = claims ?? [];
    return {
      review: all.filter((c) => REVIEW_STATUSES.includes(c.pipeline_stage)),
      ready: all.filter((c) => c.pipeline_stage === "ready"),
      all,
    };
  }, [claims]);

  const list = buckets[tab] ?? [];
  const selected = (claims ?? []).find((c) => c.id === selectedId) ?? list[0] ?? null;
  const payer = payers.find((p) => p.name === selected?.payer_name);
  const unscubbed = buckets.review.filter((c) => !c.scrubbed_at);
  const atRisk = (claims ?? [])
    .filter((c) => REVIEW_STATUSES.includes(c.pipeline_stage))
    .reduce((sum, c) => sum + (Number(c.total_charged) || 0), 0);

  const runBatch = async () => {
    const queue = unscubbed.slice(0, 3);
    setBatch({ done: 0, total: queue.length });
    for (const claim of queue) {
      await runScrub({ data: { claimId: claim.id } });
      setBatch((b) => ({ ...b, done: b.done + 1 }));
    }
    await load();
    setBatch(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Pre-submission scrub"
        title="Catch the denial before it's a denial"
        description="Each claim is checked against its payer's rules and scored for denial risk. Fixes are suggestions — a specialist accepts them before anything is marked ready."
        actions={
          unscubbed.length > 0 ? (
            <button
              onClick={runBatch}
              disabled={Boolean(batch)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {batch ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ScanLine className="h-3.5 w-3.5" />
              )}
              {batch ? `Scrubbing ${batch.done}/${batch.total}…` : `Scrub ${Math.min(3, unscubbed.length)} claims`}
            </button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              onClick={() => {
                setTab(t.value);
                setSelectedId(null);
              }}
              className={`rounded px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-colors ${
                tab === t.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {t.label} · {buckets[t.value].length}
            </button>
          ))}
        </div>
        <div className="nums text-[11.5px] text-muted-foreground">
          {money(atRisk)} of billed charges awaiting review
        </div>
      </div>

      {!claims ? (
        <div className="h-[420px] animate-pulse rounded-lg border border-border bg-card" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr] lg:items-start">
          <ScrubClaimList claims={list} selectedId={selected?.id} onSelect={setSelectedId} />
          {selected ? (
            <ScrubResult claim={selected} payer={payer} onChanged={load} />
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-[12.5px] text-muted-foreground">
              Nothing in this bucket. Switch tabs to find claims.
            </div>
          )}
        </div>
      )}
    </div>
  );
}