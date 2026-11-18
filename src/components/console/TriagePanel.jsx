import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Sparkles, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { money, pct, dateLong } from "@/lib/format";
import { triageDenial } from "@/lib/server-fns";

export default function TriagePanel({ denial, onChanged }) {
  const [busy, setBusy] = useState(false);
  const runTriage = useServerFn(triageDenial);
  const triaged = Boolean(denial.ai_category);

  const triage = async () => {
    setBusy(true);
    try {
      await runTriage({ data: { denialId: denial.id } });
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
            AI triage
          </div>
          <div className="mt-0.5 text-[13px] font-semibold text-foreground">
            {triaged ? denial.ai_category : "Not classified yet"}
          </div>
        </div>
        {triaged ? (
          <div className="flex items-center gap-1.5">
            <span className="rounded border border-indigo-600/20 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-indigo-700">
              {denial.ai_difficulty} to win
            </span>
            <span className="nums rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
              {pct(denial.ai_confidence)} conf
            </span>
          </div>
        ) : (
          <button
            onClick={triage}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-[11.5px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
            Classify denial
          </button>
        )}
      </header>

      {triaged ? (
        <div className="p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-border bg-background p-3">
              <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
                Denied
              </div>
              <div className="nums mt-1 text-[15px] font-semibold text-foreground">
                {money(denial.denied_amount)}
              </div>
            </div>
            <div className="rounded-md border border-border bg-background p-3">
              <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
                Win probability
              </div>
              <div className="nums mt-1 text-[15px] font-semibold text-foreground">
                {pct(denial.ai_win_probability)}
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${Math.min(100, denial.ai_win_probability || 0)}%` }}
                />
              </div>
            </div>
            <div className="rounded-md border border-accent/25 bg-accent/5 p-3">
              <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-accent">
                Expected value
              </div>
              <div className="nums mt-1 text-[15px] font-semibold text-accent">
                {money(denial.ai_expected_value)}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
                <AlertCircle className="h-3 w-3" /> What the AI sees
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-foreground">{denial.ai_analysis}</p>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
                <CheckCircle2 className="h-3 w-3" /> Recommended next step
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-foreground">
                {denial.ai_recommended_action}
              </p>
            </div>
          </div>

          {denial.ai_triaged_at && (
            <p className="mt-3 font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground">
              Triaged {dateLong(denial.ai_triaged_at)} · confidence {pct(denial.ai_confidence)} · advisory only
            </p>
          )}
        </div>
      ) : (
        <p className="p-4 text-[12.5px] leading-relaxed text-muted-foreground">
          The original payer reason is free text and often contradicts the claim data. Classification maps it
          to a CARC category and scores how winnable an appeal is.{" "}
          <Link to="/denials" className="text-accent hover:underline">
            Back to queue <ArrowUpRight className="inline h-3 w-3" />
          </Link>
        </p>
      )}
    </section>
  );
}