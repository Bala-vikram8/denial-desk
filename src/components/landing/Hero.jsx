import { Link } from "@tanstack/react-router";
import { ArrowRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import QueuePreview from "@/components/landing/QueuePreview";

const META = ["Synthetic claims, no PHI", "Every AI draft diffable", "Full audit trail"];

export default function Hero() {
  return (
    <section className="border-b border-border">
      <div className="mx-auto grid max-w-6xl gap-14 px-6 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-24">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Revenue cycle · Denial management
          </div>

          <h1 className="mt-6 font-display text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.02em] text-foreground text-balance sm:text-6xl">
            Denials are a <em className="italic">$262 billion</em> problem hiding in a spreadsheet.
          </h1>

          <p className="mt-6 max-w-xl text-[16.5px] leading-relaxed text-muted-foreground text-pretty">
            DenialDesk is an AI-assisted console for a small billing team. It scrubs claims before they go
            out, triages denials by expected value, drafts appeals for a human to approve, and proves the
            recovery in dollars and hours — end to end.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg" className="h-11 rounded-md px-5 text-[14px]">
              <Link to="/dashboard">
                Open the live console
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-11 rounded-md border-border bg-transparent px-5 text-[14px]"
            >
              <a href="#workflow">
                <FileText className="mr-2 h-4 w-4" />
                Read the architecture
              </a>
            </Button>
          </div>

          <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2">
            {META.map((m) => (
              <li key={m} className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                <span className="h-1 w-1 rounded-full bg-border" />
                {m}
              </li>
            ))}
          </ul>
        </div>

        <QueuePreview />
      </div>
    </section>
  );
}