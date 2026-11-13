import { User, Briefcase, Clock } from "lucide-react";

const CARDS = [
  {
    icon: User,
    kicker: "The user",
    title: "Billing specialist / RCM analyst",
    body: "Sits in 3–8 queues a day across payer portals. Measured on days-in-A/R and clean-claim rate. Wants the queue to tell them what to work next, and a draft they can fix rather than write.",
    points: ["Works 30–60 denials a week", "Judges a tool in one shift", "Distrusts anything auto-sent"],
  },
  {
    icon: Briefcase,
    kicker: "The buyer",
    title: "Practice manager / RCM director",
    body: "Independent specialty group of 10–25 providers, $20–80M in net patient revenue, 2–4 payers dominating the mix, usually one EHR plus a clearinghouse and a spreadsheet for the rest.",
    points: ["Owns write-offs and headcount", "Needs ROI in a quarter", "Buys proof, not pilots"],
  },
  {
    icon: Clock,
    kicker: "Why now",
    title: "Denials rose while staffing didn't",
    body: "Initial denial rates near 12% and $26B a year spent reworking denials meet a labor market that can't absorb more claims. The alternative to software is overtime, or writing the money off.",
    points: ["High volume, thin margins", "Tribal knowledge in one person", "Retrospective tools already failed"],
  },
];

export default function WhoItsFor() {
  return (
    <section id="customer" className="scroll-mt-20 border-b border-border">
      <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
              Who it's for
            </div>
            <h2 className="mt-3 font-display text-2xl font-semibold tracking-[-0.01em] text-foreground text-balance sm:text-[2rem]">
              The customer is not a hospital.
            </h2>
            <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground text-pretty">
              Enterprise RCM suites sell to health systems with a dedicated denial unit. The underserved buyer
              is the independent group practice whose billing team is two people and a portal login — big
              enough to lose real money, too small for a six-figure implementation.
            </p>
            <dl className="mt-6 space-y-3 border-t border-border pt-5">
              {[
                ["Segment", "10–25 provider medical group"],
                ["Payer mix", "2–4 commercial + Medicare Advantage"],
                ["Denial volume", "60–150 / month"],
                ["Entry price", "Per-denial or per-seat, no implementation fee"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-4">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    {k}
                  </dt>
                  <dd className="text-right text-[12.5px] text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="grid gap-4 sm:grid-cols-1">
            {CARDS.map((c) => {
              const Icon = c.icon;
              return (
                <article key={c.kicker} className="rounded-lg border border-border bg-card p-5">
                  <div className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.16em] text-accent">
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} /> {c.kicker}
                  </div>
                  <h3 className="mt-2.5 text-[14.5px] font-semibold tracking-[-0.01em] text-foreground">
                    {c.title}
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{c.body}</p>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {c.points.map((p) => (
                      <li
                        key={p}
                        className="rounded border border-border bg-background px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.06em] text-muted-foreground"
                      >
                        {p}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}