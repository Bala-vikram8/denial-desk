import { ArrowUpRight, TrendingUp } from "lucide-react";
import SourceChip from "@/components/landing/SourceChip";
import { SOURCES } from "@/lib/sources";

const GAPS = [
  {
    value: "63% / 15%",
    label: "63% of providers have put AI into the revenue cycle. Only 15% report a positive ROI.",
    source: SOURCES.hfma,
  },
  {
    value: "42%",
    label: "name “difficulty demonstrating ROI” as a top barrier to adopting automation in RCM.",
    source: SOURCES.hfma,
  },
  {
    value: "89%",
    label: "of operations leaders can point to at least one reason their tech hasn't delivered as expected.",
    source: SOURCES.pwc,
  },
];

export default function MarketValidation() {
  return (
    <section id="market" className="scroll-mt-20 border-b border-border">
      <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
          Market validation
        </div>
        <h2 className="mt-3 max-w-3xl font-display text-2xl font-semibold tracking-[-0.01em] text-foreground text-balance sm:text-[2rem]">
          A funded category with an unfunded proof problem.
        </h2>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {/* Funded */}
          <div className="relative overflow-hidden rounded-lg border border-border bg-primary p-7 text-primary-foreground">
            <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-accent/20 blur-3xl" />
            <div className="relative">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-primary-foreground/60">
                <TrendingUp className="h-3.5 w-3.5" /> April 2026 · Series A
              </div>
              <p className="mt-5 font-display text-[2.1rem] font-semibold leading-none tracking-[-0.02em]">
                $16M
              </p>
              <p className="mt-3 text-[14px] leading-relaxed text-primary-foreground/80">
                Amperos Health raised a Series A led by Bessemer Venture Partners, with Uncork Capital and
                Neo, for AI-native denial management — reporting roughly{" "}
                <span className="font-medium text-primary-foreground">$700M of outstanding claims recovered
                per year</span> across its customers.
              </p>
              <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2">
                <a
                  href={SOURCES.bessemer.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-primary-foreground underline decoration-primary-foreground/30 underline-offset-4 hover:decoration-primary-foreground"
                >
                  Bessemer's thesis <ArrowUpRight className="h-3 w-3" />
                </a>
                <a
                  href={SOURCES.amperos.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-primary-foreground/80 underline decoration-primary-foreground/20 underline-offset-4 hover:text-primary-foreground"
                >
                  Funding announcement <ArrowUpRight className="h-3 w-3" />
                </a>
                <a
                  href={SOURCES.fierce.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-primary-foreground/80 underline decoration-primary-foreground/20 underline-offset-4 hover:text-primary-foreground"
                >
                  Fierce Healthcare <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>

          {/* Gap */}
          <div className="rounded-lg border border-border bg-card p-7">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Where deployments stall
            </div>
            <ul className="mt-5 divide-y divide-border">
              {GAPS.map((g) => (
                <li key={g.value} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                  <span className="nums w-24 shrink-0 font-display text-xl font-semibold leading-none tracking-[-0.01em] text-foreground">
                    {g.value}
                  </span>
                  <div>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">{g.label}</p>
                    <SourceChip source={g.source} className="mt-1.5" />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="mt-8 border-l-2 border-accent pl-5 font-display text-[1.15rem] leading-relaxed text-foreground text-pretty lg:text-[1.3rem]">
          The wedge isn't another model. It's an auditable workflow that ends in dollars recovered per denial
          and hours returned per specialist.
        </p>
      </div>
    </section>
  );
}