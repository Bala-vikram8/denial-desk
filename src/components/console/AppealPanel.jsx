import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { draftAppeal, updateAppeal, confirmDenialDate } from "@/lib/server-fns";
import { editRatio, wordDiff } from "@/lib/diff";
import { money, dateLong, pct } from "@/lib/format";

import DiffView from "@/components/console/DiffView";
import StatusPill from "@/components/console/StatusPill";
import GroundingPanel from "@/components/console/GroundingPanel";
import { verifyAppealGrounding } from "@/lib/module3";
import { Button } from "@/components/ui/button";
import {
  Sparkles,
  Loader2,
  Check,
  X,
  GitCompareArrows,
  Send,
  Scale,
  FileText,
  RotateCcw,
} from "lucide-react";

export default function AppealPanel({ denial, appeal, payer, onChanged }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(null);
  const [showDiff, setShowDiff] = useState(false);
  const [outcome, setOutcome] = useState("overturned");
  const [amount, setAmount] = useState("");
  const [blocked, setBlocked] = useState(null);
  const [decisionDate, setDecisionDate] = useState("");
  const confirmDate = useServerFn(confirmDenialDate);
  const needsDate = denial.event_key && denial.confirmed_denial_date !== denial.denial_date;
  const saveDate = async () => {
    setBusy("date");
    setBlocked(null);
    try {
      await confirmDate({ data: { denialId: denial.id, version: denial.updated_date, decisionDate } });
      setDecisionDate("");
      await onChanged();
    } catch (error) {
      setBlocked(error?.message ?? "Could not confirm decision date.");
    } finally {
      setBusy(null);
    }
  };
  const runDraft = useServerFn(draftAppeal);
  const runUpdate = useServerFn(updateAppeal);

  useEffect(() => {
    setDecisionDate("");
  }, [denial.id]);

  useEffect(() => {
    setText(appeal?.final_text || appeal?.ai_draft || "");
    setAmount(appeal?.recovered_amount || denial.denied_amount || "");
  }, [appeal?.id, appeal?.final_text, appeal?.ai_draft, denial.denied_amount]);

  const segments = useMemo(
    () => (appeal?.final_text ? wordDiff(appeal.ai_draft || "", appeal.final_text) : []),
    [appeal?.ai_draft, appeal?.final_text],
  );
  const changed = appeal?.final_text ? editRatio(appeal.ai_draft || "", appeal.final_text) : 0;

  // Module 3: the verifier runs on the text as it stands, so an edit that drops
  // the verbatim quote turns the badge red before anyone can approve it.
  const grounding = useMemo(
    () =>
      appeal
        ? verifyAppealGrounding({
            draftText: text,
            clinicalEvidenceQuote: appeal.clinical_evidence_quote,
            payerContractTerms: payer?.contract_terms ?? { timely_filing_days: payer?.timely_filing_days },
            carcCode: denial.carc_code ?? denial.denial_code,
          })
        : null,
    [appeal, text, payer, denial],
  );
  const approvalBlocked = needsDate || grounding?.status === "FAILED_UNGROUNDED_ASSERTION";

  const generate = async () => {
    setBusy("generate");
    setBlocked(null);
    try {
      await runDraft({ data: { denialId: denial.id } });
      await onChanged();
    } catch (error) {
      setBlocked(error?.message ?? "The appeal draft could not be created.");
    } finally {
      setBusy(null);
    }
  };

  const review = async (payload, busyKey) => {
    setBusy(busyKey);
    setBlocked(null);
    try {
      await runUpdate({ data: { appealId: appeal.id, version: appeal.updated_date, ...payload } });
      await onChanged();
    } catch (error) {
      setBlocked(error?.message ?? "The appeal could not be updated.");
    } finally {
      setBusy(null);
    }
  };

  const approve = () => review({ command: "approve", text }, "approve");
  const reject = () => review({ command: "reject" }, "reject");
  const recordOutcome = () =>
    review(
      { command: "resolve", outcome, recovered: outcome === "overturned" ? Number(amount) : 0 },
      "outcome",
    );

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
            Appeal package
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[13px] font-semibold text-foreground">
            {appeal ? (
              <>
                <StatusPill value={appeal.status} />
                {appeal.final_text && (
                  <span className="nums font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">
                    {pct(changed)} of draft edited
                  </span>
                )}
              </>
            ) : (
              "No draft yet"
            )}
          </div>
        </div>
        {appeal?.final_text && (
          <button
            onClick={() => setShowDiff((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground hover:text-foreground"
          >
            <GitCompareArrows className="h-3 w-3" />
            {showDiff ? "hide diff" : "compare AI vs final"}
          </button>
        )}
      </header>

      {blocked && (
        <div className="border-b border-red-600/25 bg-red-500/10 px-4 py-2.5">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-red-800">
            Guardrail · appeal blocked
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-red-900">{blocked}</p>
        </div>
      )}

      {needsDate && (
        <div className="space-y-2 border-b p-3 text-sm">
          <p>
            The remittance gives a receipt date. Check the synthetic payer decision before confirming the
            appeal window.
          </p>
          <label>
            Decision date{" "}
            <input type="date" value={decisionDate} onChange={(e) => setDecisionDate(e.target.value)} />
          </label>
          <Button className="ml-2" disabled={Boolean(busy) || !decisionDate} onClick={saveDate}>
            Confirm decision date
          </Button>
        </div>
      )}

      {/* No draft yet */}
      {!appeal && (
        <div className="p-4">
          <div className="rounded-md border border-dashed border-border bg-muted/30 p-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-accent" strokeWidth={1.75} />
              <span className="text-[12.5px] font-medium text-foreground">
                Draft a first-level appeal citing {denial.denial_code}
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
              The model writes 250–400 words against the payer's own policy language and the claim data. You
              edit and approve it — nothing is sent automatically, and both versions are kept.
            </p>
            <Button
              onClick={generate}
              disabled={Boolean(busy) || Boolean(needsDate)}
              size="sm"
              className="mt-3 h-8 rounded-md px-3 text-[12px]"
            >
              {busy === "generate" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              )}
              Generate appeal draft
            </Button>
          </div>
        </div>
      )}

      {/* Draft awaiting human decision */}
      {appeal && appeal.status === "draft" && (
        <div className="p-4">
          {appeal.citations?.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {appeal.citations.map((c, i) => (
                <span
                  key={i}
                  className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.05em] text-muted-foreground"
                >
                  {c}
                </span>
              ))}
            </div>
          )}
          <div className="mb-3">
            <GroundingPanel
              grounding={grounding}
              text={text}
              requiredQuote={appeal.clinical_evidence_quote}
            />
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={16}
            className="w-full resize-y rounded-md border border-border bg-background p-3 font-body text-[12.5px] leading-relaxed text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              onClick={approve}
              disabled={Boolean(busy) || !text.trim() || approvalBlocked}
              size="sm"
              className="h-8 rounded-md px-3 text-[12px]"
            >
              {busy === "approve" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="mr-1.5 h-3.5 w-3.5" />
              )}
              Approve letter
            </Button>
            <Button
              onClick={reject}
              disabled={Boolean(busy)}
              variant="outline"
              size="sm"
              className="h-8 rounded-md px-3 text-[12px]"
            >
              <X className="mr-1.5 h-3.5 w-3.5" /> Reject draft
            </Button>
            <span className="ml-auto flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
              {text.trim().split(/\s+/).filter(Boolean).length} words ·{" "}
              {needsDate
                ? "confirm decision date first"
                : approvalBlocked
                  ? "grounding failed — approval blocked"
                  : "human approval required"}
            </span>
          </div>
        </div>
      )}

      {/* Submitted or decided */}
      {appeal && appeal.status !== "draft" && appeal.status !== "rejected" && (
        <div className="p-4">
          {showDiff && appeal.final_text ? (
            <DiffView segments={segments} />
          ) : (
            <div className="whitespace-pre-wrap rounded-md border border-border bg-background p-4 text-[12.5px] leading-relaxed text-foreground">
              {appeal.final_text || appeal.ai_draft}
            </div>
          )}

          {appeal.status === "approved" && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted-foreground">
                Submission rechecks the current evidence, payer rules and reviewer assignment. A changed context requires a fresh approval.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={Boolean(busy)} onClick={() => review({ command: "simulate" }, "simulate")}>
                  Simulate submission
                </Button>
                <Button variant="outline" disabled={Boolean(busy)} onClick={() => review({ command: "reopen" }, "reopen")}>
                  Return to review
                </Button>
              </div>
            </div>
          )}
          {appeal.status === "submitted" && (
            <div className="mt-4 rounded-md border border-accent/25 bg-accent/5 p-3">
              <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-accent">
                <Scale className="h-3 w-3" /> Record the payer's decision
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                Simulated submission {dateLong(appeal.submitted_at)}. Logging the outcome closes the loop and
                moves the dashboard.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="h-8 rounded-md border border-border bg-background px-2 text-[12px]"
                >
                  <option value="overturned">Overturned — recover</option>
                  <option value="upheld">Upheld — no recovery</option>
                </select>
                {outcome === "overturned" && (
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="nums h-8 w-28 rounded-md border border-border bg-background px-2 text-[12px]"
                    aria-label="Recovered amount"
                  />
                )}
                <Button
                  onClick={recordOutcome}
                  disabled={busy === "outcome"}
                  size="sm"
                  className="h-8 rounded-md px-3 text-[12px]"
                >
                  {busy === "outcome" ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Save outcome
                </Button>
              </div>
            </div>
          )}

          {appeal.status === "overturned" && (
            <div className="mt-3 flex items-center justify-between rounded-md border border-emerald-600/25 bg-emerald-500/10 px-3 py-2">
              <span className="text-[12px] font-medium text-emerald-800">
                Overturned · {money(appeal.recovered_amount || denial.denied_amount)} recovered
              </span>
              <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-emerald-800/80">
                {dateLong(appeal.resolved_date)}
              </span>
            </div>
          )}
          {appeal.status === "upheld" && (
            <div className="mt-3 rounded-md border border-red-600/25 bg-red-500/10 px-3 py-2 text-[12px] font-medium text-red-800">
              Upheld by payer · {money(denial.denied_amount)} not recovered
            </div>
          )}
        </div>
      )}

      {/* Rejected */}
      {appeal && appeal.status === "rejected" && (
        <div className="p-4">
          <div className="rounded-md border border-border bg-muted/40 p-3">
            <p className="text-[12px] text-muted-foreground">
              This draft was rejected by the reviewer and kept for the audit trail. The denial is back in
              triage.
            </p>
            <Button
              onClick={generate}
              disabled={Boolean(busy) || Boolean(needsDate)}
              variant="outline"
              size="sm"
              className="mt-2.5 h-8 rounded-md px-3 text-[12px]"
            >
              {busy === "generate" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              )}
              Draft again
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
