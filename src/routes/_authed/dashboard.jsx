import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Clock, Hourglass, CircleDollarSign, Percent, TrendingUp, Timer } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import KpiTile from "@/components/console/KpiTile";
import TrendChart from "@/components/console/TrendChart";
import ReasonMixChart from "@/components/console/ReasonMixChart";
import PayerTable from "@/components/console/PayerTable";
import { base44 } from "@/api/base44Client";
import { useEffect, useState } from "react";
import { money, pct, dateShort } from "@/lib/format";
import { computeMetrics } from "@/lib/metrics";
import { asArray } from "@/lib/sdk";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authed/dashboard")({
  component: DashboardPage,
});

function DashboardPage() {
  const navigate = useNavigate();
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [denials, appeals] = await Promise.all([
        base44.entities.Denial.list(),
        base44.entities.Appeal.list(),
      ]);
      if (alive) setMetrics(computeMetrics(asArray(denials), asArray(appeals)));
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!metrics) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Payer intelligence" title="Loading denial performance…" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-lg border border-border bg-card" />
          ))}
        </div>
        <div className="h-[300px] animate-pulse rounded-lg border border-border bg-card" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Payer intelligence"
        title="Denial performance — last six months"
        description="Recomputed from live claim, denial and appeal activity. Every figure drills into the records behind it."
        actions={
          <Button asChild size="sm" className="h-9 rounded-md px-3.5 text-[12.5px]">
            <Link to="/denials">
              Work the queue <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <KpiTile
          label="Dollars at risk"
          value={money(metrics.atRisk)}
          hint={`${metrics.openCount} open denials · ${money(metrics.expectedValue)} expected value`}
          tone="danger"
          icon={Hourglass}
        />
        <KpiTile
          label="Recovered"
          value={money(metrics.recovered)}
          hint={`${metrics.resolvedCount} resolved appeals · ${pct(metrics.overturnRate)} overturned`}
          tone="success"
          icon={CircleDollarSign}
        />
        <KpiTile
          label="Overturn rate"
          value={pct(metrics.overturnRate)}
          hint="Overturned ÷ appeals decided"
          icon={Percent}
        />
        <KpiTile
          label="Avg days to resolution"
          value={`${metrics.avgDays}d`}
          hint="Denial received → payer decision"
          icon={Clock}
        />
        <KpiTile
          label="Hours returned"
          value={`${metrics.hoursSaved}h`}
          hint="At 45 min of manual appeal work per denial"
          icon={Timer}
        />
        <KpiTile
          label="Denied, all time"
          value={money(metrics.totalDenied)}
          hint={`${metrics.denialCount} denials across 4 payers`}
          icon={TrendingUp}
        />
      </div>

      {metrics.nextUp.length > 0 && (
        <div className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
              Work these next · highest expected value
            </span>
            <Link
              to="/denials"
              className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-accent hover:underline"
            >
              full queue
            </Link>
          </div>
          <div className="divide-y divide-border sm:divide-y-0 sm:grid sm:grid-cols-3">
            {metrics.nextUp.map((d) => (
              <Link
                key={d.id}
                to="/denials/$denialId"
                params={{ denialId: d.id }}
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:border-r sm:border-border sm:last:border-r-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-border bg-muted px-1 py-[1px] font-mono text-[9.5px] text-muted-foreground">
                      {d.denial_code}
                    </span>
                    <span className="truncate text-[12px] font-medium text-foreground">{d.payer_name}</span>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-muted-foreground">
                    {d.ai_category ?? "Untriaged"} · {dateShort(d.denial_date)}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="nums text-[13px] font-semibold text-foreground">
                    {money(d.ai_expected_value)}
                  </div>
                  <div className="nums text-[10px] text-muted-foreground">
                    {pct(d.ai_win_probability)} × {money(d.denied_amount)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TrendChart months={metrics.months} />
        </div>
        <ReasonMixChart
          reasons={metrics.byReason}
          onSelect={(reason) => navigate({ to: "/denials", search: { reason } })}
        />
      </div>

      <PayerTable payers={metrics.byPayer} />

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
          Method
        </div>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
          Recovered dollars come from denied claims marked overturned. Expected value is denied amount ×
          modeled win probability, so the queue is ranked by money, not by arrival date. Hours returned assumes
          45 minutes of manual appeal preparation per denial — the figure the team tracked before the console.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {metrics.byReason.slice(0, 4).map((r) => (
            <span
              key={r.reason}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-background px-2 py-1 text-[10.5px] text-muted-foreground"
            >
              {r.reason}
              <span className="nums font-medium text-foreground">{r.count}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}