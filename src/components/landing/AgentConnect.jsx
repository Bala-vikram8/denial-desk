import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import ServerUrlCard from "@/components/connect/ServerUrlCard";
import { ArrowRight, Plug, ShieldCheck } from "lucide-react";

const STEPS = [
  {
    title: "Copy the server URL",
    body: "One endpoint, streamable HTTP. It is the MCP server this app publishes.",
  },
  {
    title: "Add it to your client",
    body: "In Claude, ChatGPT or Cursor, add a custom MCP server named DenialDesk and paste the URL.",
  },
  {
    title: "Approve access",
    body: "The client opens the DenialDesk consent page once. Sign in with your app account and approve.",
  },
];

export default function AgentConnect() {
  const [url, setUrl] = useState("");

  useEffect(() => {
    setUrl(new URL("/api/mcp", window.location.origin).toString());
  }, []);

  return (
    <section id="agents" className="border-b border-border">
      <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
          Agent connection · MCP
        </div>
        <h2 className="mt-3 max-w-2xl font-display text-2xl font-semibold tracking-[-0.01em] text-foreground text-balance sm:text-[2rem]">
          Bring your own agent. It works as you.
        </h2>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground text-pretty">
          DenialDesk publishes an MCP server, so an assistant you already use can read this app directly:
          payers and their contract terms, claims, the denial queue, appeal drafts, and the append-only
          activity log. Ask it which CO-50 denials are still open and what they are worth, without opening
          the console.
        </p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
          <div>
            <ServerUrlCard url={url} />
            <div className="mt-3 flex items-start gap-2">
              <ShieldCheck className="mt-[2px] h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.75} />
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                Access is OAuth-gated: the assistant acts as the account that approved it, under the same
                role rules and Module 1 guardrails as the console. It cannot send an appeal.
              </p>
            </div>
          </div>

          <ol className="space-y-2.5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-lg border border-border bg-card px-4 py-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-[13px] font-semibold text-foreground">{s.title}</span>
                </div>
                <p className="mt-1 pl-6 text-[12px] leading-relaxed text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-border pt-5">
          <Plug className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
          <span className="text-[12.5px] text-muted-foreground">
            Per-client setup steps for Claude, ChatGPT, Cursor and everything else:
          </span>
          <Link
            to="/connect"
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
          >
            full connection guide
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </section>
  );
}