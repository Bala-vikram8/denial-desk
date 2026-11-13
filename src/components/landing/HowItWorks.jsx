import { ScanLine, ListFilter, PenLine, TrendingUp } from "lucide-react";

const STEPS = [
  {
    n: "01",
    icon: ScanLine,
    title: "Scrub",
    body: "Claims hit payer-specific rules and an LLM review before submission. Each one returns a denial-risk score, flagged issues — coding mismatch, missing prior auth, eligibility — and a suggested fix.",
    output: "Output: fewer denials ever reach the payer",
  },
  {
    n: "02",
    icon: ListFilter,
    title: "Triage",
    body: "Free-text denial reasons get classified into categories, then scored for appeal difficulty and likelihood of overturn. The queue sorts by dollars at risk × win probability, not by arrival date.",
    output: "Output: the $400 easy win before the $40 long shot",
  },
  {
    n: "03",
    icon: PenLine,
    title: "Appeal",
    body: "A draft letter cites the denial code and the payer's own policy language. The specialist edits, approves or rejects it. Both the AI draft and the human final are kept, so every change is diffable.",
    output: "Output: nothing leaves without a human owner",
  },
  {
    n: "04",
    icon: TrendingUp,
    title: "Prove ROI",
    body: "Recovered dollars, overturn rate, days-to-resolution and hours saved versus manual processing, recomputed from activity data — and every chart drills into the claims behind it.",
    output: "Output: a number a CFO can defend",
  },
];

export default function HowItWorks() {
  return (
    <section id="workflow" className="scroll-mt-20 border-b border-border bg-card/60">
      <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
          The workflow
        </div>
        <h2 className="mt-3 max-w-2xl font-display text-2xl font-semibold tracking-[-0.01em] text-foreground text-balance sm:text-[2rem]">
          One console, four handoffs — and a human at every gate.
        </h2>

        <ol className="mt-10 grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <li key={s.n} className="flex flex-col bg-background p-6">
                <div className="flex items-center justify-between">
                  <span className="grid h-8 w-8 place-items-center rounded-md border border-border bg-card">
                    <Icon className="h-4 w-4 text-accent" strokeWidth={1.75} />
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground">{s.n}</span>
                </div>
                <h3 className="mt-5 text-[15px] font-semibold tracking-[-0.01em] text-foreground">
                  {s.title}
                </h3>
                <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-muted-foreground">{s.body}</p>
                <p className="mt-4 border-t border-border pt-3 font-mono text-[10px] leading-relaxed uppercase tracking-[0.08em] text-accent">
                  {s.output}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}