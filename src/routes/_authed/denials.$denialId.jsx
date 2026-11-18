import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, Building2 } from "lucide-react";
import PageHeader from "@/components/console/PageHeader";
import StatusPill from "@/components/console/StatusPill";
import TriagePanel from "@/components/console/TriagePanel";
import AppealPanel from "@/components/console/AppealPanel";
import CorrectAndResubmit from "@/components/console/CorrectAndResubmit";
import NotAppealableNotice from "@/components/console/NotAppealableNotice";
import ClaimContextCard from "@/components/console/ClaimContextCard";
import ActivityTimeline from "@/components/console/ActivityTimeline";
import { useDenialDetail } from "@/hooks/useDenialDetail";
import { money, dateLong, daysUntil } from "@/lib/format";

export const Route = createFileRoute("/_authed/denials/$denialId")({
  component: DenialDetailPage,
});

function DenialDetailPage() {
  const { denialId } = Route.useParams();
  const { loading, denial, claim, payer, appeals, logs, reload, error } = useDenialDetail(denialId);

  if (loading) {
    return <div className="h-[420px] animate-pulse rounded-lg border border-border bg-card" />;
  }
  if (error || !denial) {
    return (
      <div className="rounded-lg border border-border bg-card p-6">
        <p className="text-[13px] text-muted-foreground">This denial could not be loaded.</p>
        <Link to="/denials" className="mt-2 inline-block text-[12.5px] text-accent hover:underline">
          Back to the queue
        </Link>
      </div>
    );
  }

  const appeal = appeals[0] ?? null;
  const deadline = daysUntil(denial.appeal_deadline);

  return (
    <div className="space-y-5">
      <Link
        to="/denials"
        className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> denial queue
      </Link>

      <PageHeader
        eyebrow={`${denial.payer_name} · ${denial.denial_code}`}
        title={`${money(denial.denied_amount)} denied — ${denial.denial_reason.split(/[.;]/)[0]}`}
        description={`Claim ${denial.claim_number} · ${denial.provider_name} · service date ${dateLong(denial.service_date)}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusPill value={denial.status} />
            {denial.recovered_amount > 0 && (
              <span className="nums rounded border border-emerald-600/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                {money(denial.recovered_amount)} recovered
              </span>
            )}
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-lg border border-red-600/20 bg-red-500/[0.04] p-4">
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-red-800">
              <Building2 className="h-3 w-3" /> Payer's stated reason · verbatim
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-foreground">"{denial.denial_reason}"</p>
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-red-600/15 pt-3 sm:grid-cols-4">
              {[
                ["CARC", denial.denial_code],
                ["Denied", money(denial.denied_amount)],
                ["Denial date", dateLong(denial.denial_date)],
                ["Received", dateLong(denial.received_date)],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">{k}</div>
                  <div className="nums mt-0.5 text-[11.5px] text-foreground">{v}</div>
                </div>
              ))}
            </div>
          </section>

          <TriagePanel denial={denial} onChanged={reload} />
          {denial.routing_class === "ADMINISTRATIVE_CODING_ERROR" ? (
            <CorrectAndResubmit denial={denial} claim={claim} onChanged={reload} />
          ) : denial.routing_class === "CONTRACTUAL_WRITE_OFF" ? (
            <NotAppealableNotice denial={denial} />
          ) : (
            <AppealPanel denial={denial} appeal={appeal} payer={payer} onChanged={reload} />
          )}
          <ClaimContextCard claim={claim} denial={denial} />
        </div>

        <div className="space-y-4">
          <section className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              <CalendarClock className="h-3 w-3" /> Appeal deadline
            </div>
            <div className="nums mt-1.5 text-[18px] font-semibold text-foreground">
              {dateLong(denial.appeal_deadline)}
            </div>
            <p
              className={`mt-1 text-[11.5px] ${
                deadline !== null && deadline <= 14 ? "text-red-700" : "text-muted-foreground"
              }`}
            >
              {deadline === null
                ? "No deadline on file"
                : deadline < 0
                  ? `${Math.abs(deadline)} days past the filing window`
                  : `${deadline} days left to file with ${denial.payer_name}`}
            </p>
          </section>

          <ActivityTimeline logs={logs} title="Claim & denial trail" />
        </div>
      </div>
    </div>
  );
}