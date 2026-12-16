import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Wrench, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { submitCorrectedClaim } from "@/lib/server-fns";

const MODIFIERS = [
  { value: "25", label: "Modifier 25", hint: "Significant, separately identifiable E/M service" },
  { value: "59", label: "Modifier 59", hint: "Distinct procedural service — breaks the NCCI edit" },
];

export default function CorrectAndResubmit({ denial, claim, onChanged }) {
  const [modifiers, setModifiers] = useState([]);
  const [auth, setAuth] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const submit = useServerFn(submitCorrectedClaim);

  const toggle = (value) =>
    setModifiers((current) =>
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );

  const resubmit = async () => {
    setBusy(true);
    setError("");
    try {
      await submit({ data: { denialId: denial.id, modifiers, priorAuthNumber: auth.trim() || undefined } });
      setDone(true);
      await onChanged?.();
    } catch (e) {
      setError(e?.message ?? "The corrected claim could not be filed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-amber-600/25 bg-amber-500/[0.05]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-600/20 px-4 py-2.5">
        <div>
          <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-amber-800">
            Module 2A · administrative / coding route
          </div>
          <div className="mt-0.5 text-[13px] font-semibold text-foreground">Simulate corrected claim</div>
        </div>
        <span className="rounded border border-amber-600/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-amber-800">
          {denial.carc_code ?? denial.denial_code} · no appeal letter
        </span>
      </header>

      <div className="p-4">
        <p className="text-[12.5px] leading-relaxed text-foreground">
          {denial.routing_detail ||
            "This denial is a coding or information problem, not a clinical disagreement. Correct the claim and file it again."}
        </p>

        {done ? (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-emerald-600/25 bg-emerald-500/10 px-3 py-2">
            <CheckCircle2 className="mt-[2px] h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <p className="text-[12px] leading-relaxed text-emerald-900">
              Simulated correction with {(claim?.modifiers ?? []).join(", ") || "no modifiers"}.
              {auth.trim() ? ` Prior auth ${auth.trim()} recorded.` : ""} The denial moved back into the
              pipeline.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {MODIFIERS.map((m) => (
                <label
                  key={m.value}
                  className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 transition-colors ${
                    modifiers.includes(m.value)
                      ? "border-accent/40 bg-accent/[0.06]"
                      : "border-border bg-card hover:border-accent/25"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={modifiers.includes(m.value)}
                    onChange={() => toggle(m.value)}
                    className="mt-[3px] h-3.5 w-3.5 accent-accent"
                  />
                  <span>
                    <span className="block text-[12px] font-medium text-foreground">{m.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{m.hint}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className="mt-3">
              <label
                htmlFor="prior-auth"
                className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground"
              >
                Prior authorization number
              </label>
              <input
                id="prior-auth"
                value={auth}
                onChange={(e) => setAuth(e.target.value)}
                placeholder="e.g. UHC-72148-4471902"
                className="mt-1 h-8 w-full rounded-md border border-border bg-background px-2 text-[12px] text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30 sm:max-w-xs"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                {claim?.prior_auth_on_file
                  ? "A prior auth is already on file for this claim."
                  : "No prior auth on file — CO-16 is usually overturned by attaching one."}
              </p>
            </div>

            {error && (
              <p className="mt-2 rounded-md border border-red-600/25 bg-red-500/10 px-3 py-2 text-[11.5px] leading-relaxed text-red-900">
                {error}
              </p>
            )}

            <Button
              onClick={resubmit}
              disabled={busy}
              size="sm"
              className="mt-3 h-8 rounded-md px-3 text-[12px]"
            >
              {busy ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wrench className="mr-1.5 h-3.5 w-3.5" />
              )}
              Simulate corrected filing
            </Button>
          </>
        )}
      </div>
    </section>
  );
}