import { createFileRoute } from "@tanstack/react-router";
import LandingNav from "@/components/landing/LandingNav";
import Hero from "@/components/landing/Hero";
import StatBand from "@/components/landing/StatBand";
import MarketValidation from "@/components/landing/MarketValidation";
import HowItWorks from "@/components/landing/HowItWorks";
import WhoItsFor from "@/components/landing/WhoItsFor";
import Architecture from "@/components/landing/Architecture";
import AgentConnect from "@/components/landing/AgentConnect";
import SourcesFooter from "@/components/landing/SourcesFooter";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DenialDesk — AI claim denial & appeals console (case study)" },
      {
        name: "description",
        content:
          "A case study in denial management: scrub claims before submission, triage denials by expected value, draft appeals for human approval, and prove the dollars recovered. $262B denied annually in the U.S.",
      },
      { property: "og:title", content: "DenialDesk — Claim Denial & Appeals Console" },
      {
        property: "og:description",
        content:
          "AI-assisted denial management for a 10–25 provider medical group: scrub, triage, appeal, prove ROI.",
      },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <LandingNav />
      <main>
        <Hero />
        <StatBand />
        <MarketValidation />
        <HowItWorks />
        <WhoItsFor />
        <Architecture />
        <AgentConnect />
      </main>
      <SourcesFooter />
    </div>
  );
}