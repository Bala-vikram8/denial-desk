import { Database, Cpu, ShieldCheck, GitCompareArrows } from "lucide-react";
import Module1Spec from "@/components/landing/Module1Spec";
import Module2Spec from "@/components/landing/Module2Spec";
import Module3Spec from "@/components/landing/Module3Spec";
import SelfTestSuite from "@/components/landing/SelfTestSuite";

const NOTES = [
  {
    icon: Database,
    title: "Data",
    body: "Five entities — payers, claims, denials, appeals, activity log. ~100 synthetic claims, 26 denials across six CARC codes, and pre-resolved appeals so the dashboard has history on day one.",
  },
  {
    icon: Cpu,
    title: "AI touchpoints",
    body: "Three server-side calls: claim scrub, denial classification, appeal drafting. Outputs are persisted with confidence and reasoning — the draft is never overwritten by the human edit.",
  },
  {
    icon: ShieldCheck,
    title: "Guardrails",
    body: "No PHI: patients, payers and amounts are synthetic. No auto-send: an appeal requires an explicit human approval step. Risk scores are advisory and always show their flags.",
  },
  {
    icon: GitCompareArrows,
    title: "Auditability",
    body: "Every AI recommendation, human decision, edit and status change writes an immutable log row. Claim-level timelines and AI-vs-final diffs read from the same source.",
  },
];

const LAYERS = [
  { n: "01", name: "Intake", desc: "Claims, denials, payer rules · synthetic dataset" },
  { n: "02", name: "Model layer", desc: "Scrub · classify · draft — server functions, logged" },
  { n: "03", name: "Human gate", desc: "Accept fix · approve appeal · edit with diff" },
  { n: "04", name: "Ledger", desc: "Recovered $, overturn rate, hours saved, audit trail" },
];

export default function Architecture() {
  return (
    <section className="border-b border-border bg-card/60">
      <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
          Architecture notes
        </div>
        <h2 className="mt-3 max-w-2xl font-display text-2xl font-semibold tracking-[-0.01em] text-foreground text-balance sm:text-[2rem]">
          Boring where it should be. Clever where it pays.
        </h2>

        <div className="mt-10 grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="rounded-lg border border-border bg-background p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
                Request path
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </div>
            <ol className="space-y-2">
              {LAYERS.map((l, i) => (
                <li key={l.n}>
                  <div className="rounded-md border border-border bg-card px-3.5 py-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[13px] font-semibold text-foreground">{l.name}</span>
                      <span className="font-mono text-[9.5px] text-muted-foreground">{l.n}</span>
                    </div>
                    <p className="mt-1 font-mono text-[10px] leading-relaxed text-muted-foreground">{l.desc}</p>
                  </div>
                  {i < LAYERS.length - 1 && (
                    <div className="mx-auto h-2 w-px bg-border" aria-hidden="true" />
                  )}
                </li>
              ))}
            </ol>
            <p className="mt-4 border-t border-border pt-3 font-mono text-[9.5px] uppercase leading-relaxed tracking-[0.08em] text-muted-foreground">
              TanStack Start · React 19 · Tailwind<br />
              Server functions on Cloudflare Workers
            </p>
          </div>

          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {NOTES.map((n) => {
              const Icon = n.icon;
              return (
                <div key={n.title}>
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-accent" strokeWidth={1.75} />
                    <h3 className="text-[13.5px] font-semibold text-foreground">{n.title}</h3>
                  </div>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{n.body}</p>
                </div>
              );
            })}
          </div>
        </div>

        <SelfTestSuite />
        <Module1Spec />
        <Module2Spec />
        <Module3Spec />

        <div className="mt-4 flex flex-col gap-2 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">Synthetic data disclosure.</span> No protected
            health information is used. Patients, provider names and payer responses are fabricated in the
            style of Synthea-style records; every financial figure is modeled from the public sources below.
          </p>
          <span className="shrink-0 rounded border border-border bg-muted px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
            Portfolio demo
          </span>
        </div>
      </div>
    </section>
  );
}