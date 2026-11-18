import { useState } from "react";
import { ChevronDown, Database, Copy, Check } from "lucide-react";
import { MODULE1_DDL, MODULE1_TRANSACTION_NOTE } from "@/lib/module1Ddl";

const RULES = [
  "NOT NULL + CHECK constraints: amounts stay inside their parents, win probability stays 0–100, statuses are enumerated.",
  "Every foreign key is ON DELETE RESTRICT — a claim cannot be orphaned, a denial cannot outlive its claim.",
  "validate_appeal_submission() blocks appeals on closed claims, on contractual write-offs, and on clinical evidence that belongs to another claim.",
  "activity_log is append-only: no UPDATE, no DELETE, one row per state transition and per blocked attempt.",
  "BLOCKED_INVALID_APPEAL is written by the application in a separate, already-committed transaction — never inside the transaction the trigger rolls back.",
];

export default function Module1Spec() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(MODULE1_DDL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="mt-8 overflow-hidden rounded-lg border border-border bg-background">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-muted/40"
      >
        <span className="flex items-start gap-2.5">
          <Database className="mt-[2px] h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
          <span>
            <span className="block text-[13px] font-semibold text-foreground">
              Module 1: Relational Schema &amp; Trigger Specification
            </span>
            <span className="mt-0.5 block font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              PostgreSQL DDL · plpgsql trigger · mirrored in the server functions
            </span>
          </span>
        </span>
        <ChevronDown
          className={`mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="border-t border-border">
          <div className="grid gap-2 px-4 py-3.5 sm:grid-cols-2">
            {RULES.map((rule) => (
              <div key={rule} className="flex gap-2">
                <Check className="mt-[2px] h-3 w-3 shrink-0 text-accent" strokeWidth={2.25} />
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">{rule}</p>
              </div>
            ))}
          </div>

          <div className="border-t border-border bg-muted/40 px-4 py-3.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-red-800">
              Transaction boundary · why the blocked-attempt row survives
            </div>
            <p className="mt-1.5 max-w-3xl text-[11.5px] leading-relaxed text-muted-foreground">
              A plpgsql trigger that vetoes a write with <span className="font-mono">RAISE EXCEPTION</span>{" "}
              aborts the whole transaction. Any audit row inserted inside that transaction is rolled back
              with the rejected appeal — the log would disappear in exactly the case it exists to prove. So
              the guardrail runs in two transactions: the immutable{" "}
              <span className="font-mono">BLOCKED_INVALID_APPEAL</span> row is committed first by{" "}
              <span className="font-mono">validateAppealSubmission()</span>, then the appeals insert is
              attempted and rolls back alone. The audit trail is durable before the write is even tried.
            </p>
            <pre className="mt-2.5 overflow-x-auto rounded border border-border bg-background px-3 py-2 font-mono text-[10px] leading-[1.7] text-foreground/80">
              <code>{MODULE1_TRANSACTION_NOTE}</code>
            </pre>
          </div>

          <div className="border-t border-border bg-primary">
            <div className="flex items-center justify-between border-b border-primary-foreground/15 px-4 py-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-primary-foreground/60">
                schema.sql
              </span>
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1.5 rounded border border-primary-foreground/20 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.08em] text-primary-foreground/70 transition-colors hover:text-primary-foreground"
              >
                {copied ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                {copied ? "copied" : "copy"}
              </button>
            </div>
            <pre className="max-h-[420px] overflow-auto px-4 py-3.5 font-mono text-[10.5px] leading-[1.65] text-primary-foreground/85">
              <code>{MODULE1_DDL}</code>
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}