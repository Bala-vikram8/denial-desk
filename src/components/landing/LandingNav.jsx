import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "#problem", label: "Problem" },
  { href: "#market", label: "Market" },
  { href: "#workflow", label: "Workflow" },
  { href: "#customer", label: "Who it's for" },
];

export default function LandingNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-[5px] bg-primary font-display text-[15px] font-semibold leading-none text-primary-foreground">
            D
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">DenialDesk</span>
          <span className="hidden rounded-full border border-border px-2 py-[2px] font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground sm:inline">
            Case study
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-[13.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <Link
            to="/connect"
            className="hidden text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:block"
          >
            Connect AI
          </Link>
          <Button asChild size="sm" className="h-9 rounded-md px-3.5 text-[13px] font-medium">
            <Link to="/dashboard">
              Open console
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}