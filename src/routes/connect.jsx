import { useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import LandingNav from "@/components/landing/LandingNav";
import ServerUrlCard from "@/components/connect/ServerUrlCard";
import ClientTabs from "@/components/connect/ClientTabs";
import { Plug, ShieldCheck, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/connect")({
  head: () => ({
    meta: [
      { title: "Connect an AI assistant — DenialDesk MCP server" },
      {
        name: "description",
        content:
          "Point Claude, ChatGPT, Cursor or any MCP client at the DenialDesk MCP server so your assistant can read and work on claims, denials and appeals.",
      },
    ],
  }),
  component: ConnectPage,
});

function ConnectPage() {
  const [url, setUrl] = useState("");

  useEffect(() => {
    setUrl(new URL("/api/mcp", window.location.origin).toString());
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <LandingNav />
      <main className="mx-auto max-w-3xl px-6 pb-24 pt-14">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">MCP server</div>
        <h1 className="mt-2 max-w-xl font-display text-[34px] font-semibold leading-[1.12] tracking-[-0.02em] text-foreground text-balance sm:text-[42px]">
          Connect your AI assistant to DenialDesk
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground text-pretty">
          DenialDesk publishes an MCP server, so an assistant you already use can query claims, triage
          denials and draft appeals directly — inside your own app permissions.
        </p>

        <ServerUrlCard url={url} />

        <section className="mt-12">
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.01em] text-foreground">
            Add it to your client
          </h2>
          <p className="mt-1.5 text-[13.5px] text-muted-foreground">
            Four paths — pick the assistant you use. Name plus URL is all most clients need.
          </p>
          <div className="mt-5">
            <ClientTabs url={url} />
          </div>
        </section>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <Note
            icon={ShieldCheck}
            title="You approve access"
            body="This server requires sign-in. Each client opens DenialDesk's consent page once, where you sign in with your own app account and approve — the assistant only ever acts as you."
          />
          <Note
            icon={RefreshCw}
            title="Refresh after changes"
            body="Assistants cache the tool list. When the app ships new data or tools, remove and re-add the connector in that client so it picks them up."
          />
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-border pt-6">
          <Plug className="h-4 w-4 text-accent" />
          <p className="text-[13px] text-muted-foreground">
            The server only answers on the published app.
          </p>
          <Link
            to="/dashboard"
            className="text-[13px] font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
          >
            Open the console
          </Link>
        </div>
      </main>
    </div>
  );
}

function Note({ icon: Icon, title, body }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-3.5 w-3.5 text-accent" />
        <div className="text-[13px] font-semibold text-foreground">{title}</div>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}