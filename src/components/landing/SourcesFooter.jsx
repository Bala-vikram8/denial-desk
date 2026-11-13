import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SOURCE_LIST } from "@/lib/sources";

export default function SourcesFooter() {
  return (
    <>
      <section className="border-b border-border bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-14 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-[1.9rem] font-semibold leading-tight tracking-[-0.02em] text-balance sm:text-[2.25rem]">
              The queue is seeded. Open the console.
            </h2>
            <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-primary-foreground/70">
              26 denials, four payers, six months of history, and every AI output waiting for a human
              decision.
            </p>
          </div>
          <Button asChild size="lg" className="h-11 rounded-md bg-primary-foreground px-5 text-[14px] text-primary hover:bg-primary-foreground/90">
            <Link to="/dashboard">
              Enter DenialDesk
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>

      <footer className="bg-background">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="grid gap-8 lg:grid-cols-[0.6fr_1.4fr]">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-[5px] bg-primary font-display text-[15px] font-semibold leading-none text-primary-foreground">
                  D
                </span>
                <span className="text-[15px] font-semibold tracking-[-0.01em]">DenialDesk</span>
              </div>
              <p className="mt-3 max-w-xs text-[12.5px] leading-relaxed text-muted-foreground">
                A forward-deployed-engineer case study: intake, an AI layer, human-in-the-loop decisioning,
                and measured outcomes on a real 2026 problem.
              </p>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Sources
              </div>
              <ul className="mt-4 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
                {SOURCE_LIST.map((s) => (
                  <li key={s.id}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex items-start gap-1.5 text-[12px] leading-snug text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <ArrowUpRight className="mt-[3px] h-3 w-3 shrink-0 text-border group-hover:text-accent" />
                      <span>
                        <span className="font-medium text-foreground/85 group-hover:text-foreground">
                          {s.publisher}
                        </span>
                        <span className="text-muted-foreground"> — {s.title}</span>
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em]"> · {s.date}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              Synthetic data · No PHI · Figures as published by their sources
            </p>
            <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              Case study build · 2026
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}