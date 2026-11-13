import SourceChip from "@/components/landing/SourceChip";
import { SOURCES } from "@/lib/sources";

const STATS = [
  {
    value: "$262B",
    unit: "/ year",
    label: "of U.S. claims are denied — and providers spend $26B a year just reworking them.",
    source: SOURCES.amperos,
  },
  {
    value: "~12%",
    unit: "of claims",
    label: "were denied on first submission in 2024, continuing a multi-year rise.",
    source: SOURCES.kodiak,
  },
  {
    value: "70%",
    unit: "recoverable",
    label: "of denied claims are eventually paid — but only if someone works them in time.",
    source: SOURCES.premier,
  },
  {
    value: "15%",
    unit: "see ROI",
    label: "of the 63% of providers already using AI in the revenue cycle report a positive return.",
    source: SOURCES.hfma,
  },
];

export default function StatBand() {
  return (
    <section id="problem" className="scroll-mt-20 border-b border-border bg-card/60">
      <div className="mx-auto max-w-6xl px-6 py-14 lg:py-16">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
              The problem, in four numbers
            </div>
            <h2 className="mt-3 max-w-2xl font-display text-2xl font-semibold tracking-[-0.01em] text-foreground text-balance sm:text-[1.75rem]">
              The money is recoverable. The labor isn't.
            </h2>
          </div>
          <p className="max-w-xs text-[12.5px] leading-relaxed text-muted-foreground">
            Each figure is quoted as published by its source. Figures inside the console are modeled from
            these ranges.
          </p>
        </div>

        <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.value} className="flex flex-col justify-between gap-4 bg-background p-6">
              <div>
                <div className="nums flex items-baseline gap-1.5">
                  <span className="font-display text-[2.4rem] font-semibold leading-none tracking-[-0.02em] text-foreground">
                    {s.value}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                    {s.unit}
                  </span>
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{s.label}</p>
              </div>
              <SourceChip source={s.source} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}