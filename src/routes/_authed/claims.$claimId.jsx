import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import StatusPill from "@/components/console/StatusPill";
import ScrubResult from "@/components/console/ScrubResult";
import ActivityTimeline from "@/components/console/ActivityTimeline";
import ClaimContextCard from "@/components/console/ClaimContextCard";
import { base44 } from "@/api/base44Client";
import { asArray } from "@/lib/sdk";
import { money, dateLong } from "@/lib/format";

export const Route = createFileRoute("/_authed/claims/$claimId")({
  component: ClaimDetailPage,
});

function ClaimDetailPage() {
  const { claimId } = Route.useParams();
  const [state, setState] = useState({ loading: true });

  const load = async () => {
    const claim = await base44.entities.Claim.get(claimId);
    const [payers, denials, logs] = await Promise.all([
      base44.entities.Payer.list().then(asArray),
      base44.entities.Denial.filter({ claim_id: claimId }, { limit: 20 }).then(asArray),
      base44.entities.ActivityLog.filter({ claim_id: claimId }, { sort: "-occurred_at", limit: 40 }).then(
        asArray,
      ),
    ]);
    setState({
      loading: false,
      claim,
      payer: payers.find((p) => p.name === claim.payer_name),
      denials,
      logs,
    });
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      const claim = await base44.entities.Claim.get(claimId);
      const [payers, denials, logs] = await Promise.all([
        base44.entities.Payer.list().then(asArray),
        base44.entities.Denial.filter({ claim_id: claimId }, { limit: 20 }).then(asArray),
        base44.entities.ActivityLog.filter({ claim_id: claimId }, { sort: "-occurred_at", limit: 40 }).then(
          asArray,
        ),
      ]);
      if (alive)
        setState({
          loading: false,
          claim,
          payer: payers.find((p) => p.name === claim.payer_name),
          denials,
          logs,
        });
    })();
    return () => {
      alive = false;
    };
  }, [claimId]);

  if (state.loading) {
    return <div className="h-[420px] animate-pulse rounded-lg border border-border bg-card" />;
  }
  if (!state.claim) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-[13px] text-muted-foreground">
        Claim not found.{" "}
        <Link to="/claims" className="text-accent hover:underline">
          Back to claims
        </Link>
      </div>
    );
  }

  const { claim, payer, denials, logs } = state;

  return (
    <div className="space-y-5">
      <Link
        to="/claims"
        className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> all claims
      </Link>

      <PageHeader
        eyebrow={`${claim.payer_name} · ${claim.claim_type}`}
        title={`Claim ${claim.claim_number}`}
        description={`${claim.patient_name} · ${claim.provider_name} · service date ${dateLong(claim.service_date)} · billed ${money(claim.billed_amount)}`}
        actions={<StatusPill value={claim.status} />}
      />

      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="space-y-4">
          <ScrubResult claim={claim} payer={payer} onChanged={load} />

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-2.5 font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
              Related denials · {denials.length}
            </header>
            {denials.length === 0 ? (
              <p className="px-4 py-4 text-[12.5px] text-muted-foreground">
                No denials on this claim. That is the point of scrubbing.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {denials.map((d) => (
                  <li key={d.id}>
                    <Link
                      to="/denials/$denialId"
                      params={{ denialId: d.id }}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/30"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded border border-border bg-muted px-1 py-[1px] font-mono text-[9.5px] text-muted-foreground">
                            {d.denial_code}
                          </span>
                          <span className="truncate text-[12px] font-medium text-foreground">
                            {d.ai_category ?? "Untriaged"}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-muted-foreground">{d.denial_reason}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="nums text-[12px] text-foreground">{money(d.denied_amount)}</span>
                        <StatusPill value={d.status} />
                        <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ClaimContextCard claim={claim} denial={denials[0]} />
        </div>

        <div>
          <ActivityTimeline logs={logs} title="Claim trail" />
        </div>
      </div>
    </div>
  );
}