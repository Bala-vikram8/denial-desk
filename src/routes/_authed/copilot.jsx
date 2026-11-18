import { createFileRoute } from "@tanstack/react-router";
import PageHeader from "@/components/console/PageHeader";
import CopilotChat from "@/components/console/CopilotChat";

export const Route = createFileRoute("/_authed/copilot")({
  component: CopilotPage,
  head: () => ({ meta: [{ title: "RCM Audit & Policy Copilot — DenialDesk" }] }),
});

function CopilotPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Agent"
        title="RCM Audit & Policy Copilot"
        description="A read-only agent over payers, claims, denials, appeals and the activity log. It explains stored calibration arithmetic, the CARC routing decision, and the character indices behind a grounding verdict. It cannot create, update or delete anything — those writes live in the guardrailed server code."
      />
      <CopilotChat />
    </div>
  );
}