import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { dateLong, money } from "@/lib/format";

export default function ClaimContextCard({ claim, denial }) {
  if (!claim) {
    return (
      <section className="rounded-lg border border-border bg-card p-4">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
          Claim context
        </div>
        <p className="mt-2 text-[12.5px] text-muted-foreground">
          Claim {denial?.claim_number} · {denial?.provider_name} · service date{" "}
          {dateLong(denial?.service_date)}
        </p>
      </section>
    );
  }

  const facts = [
    ["Patient", claim.patient_name],
    ["DOB", dateLong(claim.patient_dob)],
    ["Provider", `${claim.provider_name}`],
    ["Specialty", claim.provider_specialty],
    ["Service date", dateLong(claim.service_date)],
    ["Type", claim.claim_type],
    ["CPT", claim.cpt_code || "—"],
    ["ICD-10", claim.icd10_code || "—"],
    ["Modifiers", (claim.modifiers || []).join(", ") || "none"],
    ["Charged", money(claim.total_charged)],
    ["Allowed", money(claim.total_allowed)],
    ["Prior auth", claim.prior_auth_on_file ? "on file" : "not on file"],
    ["Eligibility", claim.eligibility_verified ? "verified" : "unverified"],
  ];

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
            Claim context
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-foreground">{claim.claim_number}</div>
        </div>
        <Link
          to="/claims/$claimId"
          params={{ claimId: claim.id }}
          className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground hover:text-accent"
        >
          full claim <ArrowUpRight className="h-2.5 w-2.5" />
        </Link>
      </header>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 p-4 sm:grid-cols-3">
        {facts.map(([key, value]) => (
          <div key={key}>
            <dt className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground">{key}</dt>
            <dd className="mt-0.5 text-[12px] leading-snug text-foreground">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}