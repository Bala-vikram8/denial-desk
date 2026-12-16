import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  ScanLine,
  ScanText,
  ListFilter,
  Gavel,
  FileText,
  Bot,
  LogOut,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";

const NAV = [
  { to: "/dashboard", label: "Payer intelligence", icon: BarChart3 },
  { to: "/scrub", label: "Pre-submission scrub", icon: ScanLine },
  { to: "/documents", label: "Document review", icon: ScanText },
  { to: "/denials", label: "Denial queue", icon: ListFilter },
  { to: "/appeals", label: "Appeals", icon: Gavel },
  { to: "/claims", label: "Claims", icon: FileText },
  { to: "/copilot", label: "Audit copilot", icon: Bot },
];

export default function ConsoleShell({ children }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, logout } = useAuth();

  const isActive = (to) => pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="min-h-screen bg-muted/40">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border bg-background lg:flex">
        <Link to="/dashboard" className="flex h-14 items-center gap-2.5 border-b border-border px-5">
          <span className="grid h-7 w-7 place-items-center rounded-[5px] bg-primary font-display text-[15px] font-semibold leading-none text-primary-foreground">
            D
          </span>
          <div className="leading-none">
            <div className="text-[13.5px] font-semibold tracking-[-0.01em] text-foreground">DenialDesk</div>
            <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.16em] text-muted-foreground">
              Console
            </div>
          </div>
        </Link>

        <nav className="flex-1 space-y-0.5 p-2.5">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[12.5px] font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-2.5">
          <div className="flex items-center gap-2 rounded-md bg-muted/70 px-2.5 py-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.9} />
            <div className="min-w-0">
              <div className="truncate text-[11.5px] font-medium text-foreground">
                {user?.full_name || "Billing specialist"}
              </div>
              <div className="truncate font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                Northpoint Medical Group
              </div>
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between px-1">
            <Link
              to="/"
              className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
            >
              Case study <ExternalLink className="h-2.5 w-2.5" />
            </Link>
            <button
              onClick={() => logout()}
              className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
            >
              Sign out <LogOut className="h-2.5 w-2.5" />
            </button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-2">
            <Link to="/dashboard" className="lg:hidden">
              <span className="grid h-6 w-6 place-items-center rounded bg-primary font-display text-[13px] font-semibold text-primary-foreground">
                D
              </span>
            </Link>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
              Northpoint Medical Group · Revenue cycle
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> synthetic data
            </span>
            <button
              onClick={() => logout()}
              className="rounded border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground lg:hidden"
            >
              Sign out
            </button>
          </div>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-border bg-background px-3 py-2 lg:hidden">
          {NAV.map((item) => {
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-[11.5px] font-medium ${
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="mx-auto max-w-[1240px] px-4 py-6 lg:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}