import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Play, Loader2, Check, X, ShieldAlert } from "lucide-react";
import { runGuardrailSelfTest } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";

export default function SelfTestSuite() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const runTest = useServerFn(runGuardrailSelfTest);
  const { user, isAuthenticated, isLoadingAuth, navigateToLogin } = useAuth();
  const isAdmin = user?.role === "admin";

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await runTest());
    } catch (e) {
      setError(e?.message ?? "The self test could not run.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8 overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-[2px] h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
          <div>
            <div className="text-[13px] font-semibold text-foreground">
              Assertion self test
            </div>
            <p className="mt-1 max-w-xl text-[11.5px] leading-relaxed text-muted-foreground">
              Five assertions against the live guardrails: the write-off block and its audit row, the
              CO-45 zero, coding-denial routing, the 95.00% ceiling, and a grounding failure triggered by
              one altered word.
            </p>
          </div>
        </div>
        {isAuthenticated && !isAdmin ? (
          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
            Admins only
          </span>
        ) : isAuthenticated ? (
          <button
            type="button"
            onClick={run}
            disabled={busy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 py-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            Run deterministic guardrail self test (5 assertions)
          </button>
        ) : (
          <button
            type="button"
            onClick={navigateToLogin}
            disabled={isLoadingAuth}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            <Play className="h-3 w-3" />
            Sign in to run the self test
          </button>
        )}
      </div>

      {error && (
        <div className="border-t border-red-600/25 bg-red-500/10 px-4 py-2.5 text-[12px] text-red-900">
          {error}
        </div>
      )}

      {result && (
        <div className="border-t border-border">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-4 py-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {result.passed}/{result.total} assertions passed
            </span>
            <span
              className={`font-mono text-[9px] uppercase tracking-[0.12em] ${
                result.passed === result.total ? "text-emerald-700" : "text-red-700"
              }`}
            >
              {result.passed === result.total ? "deterministic guarantees hold" : "guardrail regression"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground">
                  <th className="px-3 py-2 font-normal">#</th>
                  <th className="px-3 py-2 font-normal">Assertion</th>
                  <th className="px-3 py-2 font-normal">Expected</th>
                  <th className="px-3 py-2 font-normal">Observed</th>
                  <th className="px-3 py-2 text-right font-normal">Result</th>
                </tr>
              </thead>
              <tbody>
                {result.assertions.map((a) => (
                  <tr key={a.id} className="border-b border-border/60 align-top last:border-0">
                    <td className="px-3 py-2 font-mono text-[10px] text-muted-foreground">{a.id}</td>
                    <td className="px-3 py-2 text-[11.5px] font-medium text-foreground">{a.title}</td>
                    <td className="px-3 py-2 font-mono text-[10px] leading-relaxed text-muted-foreground">
                      {a.expected}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] leading-relaxed text-foreground">
                      {a.observed}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-[1px] font-mono text-[8.5px] uppercase tracking-[0.08em] ${
                          a.passed
                            ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-800"
                            : "border-red-600/30 bg-red-500/10 text-red-800"
                        }`}
                      >
                        {a.passed ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
                        {a.passed ? "pass" : "fail"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}