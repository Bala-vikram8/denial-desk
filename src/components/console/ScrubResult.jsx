import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { base44 } from "@/api/base44Client";
import { scrubClaim } from "@/lib/server-fns";
import { money, dateLong, claimStage } from "@/lib/format";
import { todayIso } from "@/lib/sdk";
import StatusPill from "@/components/console/StatusPill";
import { Button } from "@/components/ui/button";
import { ScanLine, Loader2, Check, Wrench, ShieldAlert, Send } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";

export default function ScrubResult({ claim, payer, onChanged }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(null);
  const runScrub = useServerFn(scrubClaim);
  const scrubbed = Boolean(claim.scrubbed_at);
  const tone =
    claim.risk_level === "high" ? "danger" : claim.risk_level === "medium" ? "warn" : "ok";

  const log = (body) =>
    base44.entities.ActivityLog.create({
      claim_id: claim.id,
      entity_type: "claim",
      entity_id: claim.id,
      actor: "human",
      actor_name: user?.email,
      performed_at: new Date().toISOString(),
      payload: {},
      ...body,
    });

  const scrub = async () => {
    setBusy("scrub");
    try {
      await runScrub({ data: { claimId: claim.id } });
      await onChanged();
    } finally {
      setBusy(null);
    }
  };

  const accept = async () => {
    setBusy("accept");
    try {
      await base44.entities.Claim.update(claim.id, { pipeline_stage: "ready" });
      await log({
        action: "Scrub fixes accepted",
        detail: `${(claim.scrub_fixes || []).length} correction(s) applied · claim marked ready to submit`,
        payload: { pipeline_stage: "ready" },
      });
      await onChanged();
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    setBusy("submit");
    try {
      await base44.entities.Claim.update(claim.id, {
        status: "SUBMITTED",
        pipeline_stage: "submitted",
        submitted_date: todayIso(),
      });
      await log({
        action: "Claim submitted",
        detail: `Sent to ${claim.payer_name} via ${payer?.portal ?? "payer portal"} · ${money(claim.total_charged)}`,
        payload: { status: "SUBMITTED", pipeline_stage: "submitted" },
      });
      await onChanged();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <section className="rounded-lg border border-border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
              {claim.claim_number}
            </div>
            <div className="mt-0.5 text-[13px] font-semibold text-foreground">
              {claim.provider_name} · {claim.provider_specialty}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill value={claimStage(claim)} />
            {scrubbed && claim.risk_level && (
              <span
                className={`nums rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] ${
                  tone === "danger"
                    ? "border-red-600/25 bg-red-500/10 text-red-800"
                    : tone === "warn"
                      ? "border-amber-600/25 bg-amber-500/12 text-amber-800"
                      : "border-emerald-600/25 bg-emerald-500/10 text-emerald-800"
                }`}
              >
                risk {claim.risk_score}/100
              </span>
            )}
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 py-3 sm:grid-cols-4">
          {[
            ["Payer", claim.payer_name],
            ["Service date", dateLong(claim.service_date)],
            ["CPT", claim.cpt_code || "—"],
            ["ICD-10", claim.icd10_code || "—"],
            ["Modifiers", (claim.modifiers || []).join(", ") || "none"],
            ["Charged", money(claim.total_charged)],
            ["Allowed", money(claim.total_allowed)],
            ["Prior auth", claim.prior_auth_on_file ? "on file" : "missing"],
            ["Eligibility", claim.eligibility_verified ? "verified" : "unverified"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">{k}</dt>
              <dd className="mt-0.5 text-[11.5px] leading-snug text-foreground">{v}</dd>
            </div>
          ))}
        </dl>

        {payer && (
          <div className="border-t border-border bg-muted/30 px-4 py-2.5">
            <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-muted-foreground">
              {payer.name} rules applied
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
              {payer.policy_summary}
            </p>
          </div>
        )}
      </section>

      {!scrubbed ? (
        <section className="rounded-lg border border-dashed border-border bg-card p-5">
          <ScanLine className="h-4 w-4 text-accent" strokeWidth={1.75} />
          <h3 className="mt-2 text-[13px] font-semibold text-foreground">Run the pre-submission scrub</h3>
          <p className="mt-1 max-w-lg text-[12px] leading-relaxed text-muted-foreground">
            Checks the claim against {claim.payer_name}'s rules and returns a denial-risk score, the specific
            fields likely to trigger a CARC code, and a suggested fix for each.
          </p>
          <Button
            onClick={scrub}
            disabled={busy === "scrub"}
            size="sm"
            className="mt-3 h-8 rounded-md px-3 text-[12px]"
          >
            {busy === "scrub" ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <ScanLine className="mr-1.5 h-3.5 w-3.5" />
            )}
            Scrub this claim
          </Button>
        </section>
      ) : (
        <section className="rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              <ShieldAlert className="h-3 w-3" /> Scrub findings · {claim.scrub_flags?.length ?? 0}
            </div>
            <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
              scrubbed {dateLong(claim.scrubbed_at)}
            </span>
          </header>
          <div className="p-4">
            {claim.scrub_summary && (
              <p className="mb-3 text-[12.5px] leading-relaxed text-foreground">{claim.scrub_summary}</p>
            )}

            {(claim.scrub_flags?.length ?? 0) === 0 ? (
              <div className="rounded-md border border-emerald-600/25 bg-emerald-500/10 px-3 py-2 text-[12px] font-medium text-emerald-800">
                No issues found — this claim is clean to submit.
              </div>
            ) : (
              <ol className="space-y-2">
                {claim.scrub_flags.map((flag, i) => (
                  <li key={i} className="rounded-md border border-border bg-background p-3">
                    <div className="flex gap-2">
                      <span className="mt-[1px] font-mono text-[9px] text-red-700">0{i + 1}</span>
                      <div>
                        <p className="text-[12px] font-medium text-foreground">{flag}</p>
                        {claim.scrub_fixes?.[i] && (
                          <p className="mt-1 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                            <Wrench className="mt-[2px] h-3 w-3 shrink-0 text-accent" />
                            {claim.scrub_fixes[i]}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {claim.pipeline_stage !== "ready" && claim.pipeline_stage !== "submitted" && (
                <Button
                  onClick={accept}
                  disabled={busy === "accept"}
                  size="sm"
                  className="h-8 rounded-md px-3 text-[12px]"
                >
                  {busy === "accept" ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Accept fixes & mark ready
                </Button>
              )}
              {claim.pipeline_stage === "ready" && (
                <Button
                  onClick={submit}
                  disabled={busy === "submit"}
                  size="sm"
                  className="h-8 rounded-md px-3 text-[12px]"
                >
                  {busy === "submit" ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Submit claim
                </Button>
              )}
              <Button
                onClick={scrub}
                disabled={busy === "scrub"}
                variant="outline"
                size="sm"
                className="h-8 rounded-md px-3 text-[12px]"
              >
                {busy === "scrub" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ScanLine className="mr-1.5 h-3.5 w-3.5" />
                )}
                Re-scrub
              </Button>
              <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                advisory · human accepts
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}