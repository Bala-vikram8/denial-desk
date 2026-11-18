import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Upload, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { parseX12Remittance } from "@/lib/x12";
import { classifyAdjustment, ROUTING_LABEL } from "@/lib/module2";
import { X12_SAMPLES } from "@/lib/x12Samples";
import { ingestX12Remittance } from "@/lib/server-fns";
import { money } from "@/lib/format";

const ROUTE_TONE = {
  CONTRACTUAL_WRITE_OFF: "border-red-600/25 bg-red-500/10 text-red-800",
  ADMINISTRATIVE_CODING_ERROR: "border-amber-600/25 bg-amber-500/10 text-amber-800",
  CLINICAL_NECESSITY_DENIAL: "border-indigo-600/20 bg-indigo-500/10 text-indigo-800",
  MANUAL_REVIEW: "border-border bg-muted text-muted-foreground",
};

export default function IngestRemittancePanel({ onIngested }) {
  const [open, setOpen] = useState(false);
  const [sampleId, setSampleId] = useState(X12_SAMPLES[0].id);
  const [raw, setRaw] = useState(X12_SAMPLES[0].raw);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const run = useServerFn(ingestX12Remittance);

  const preview = useMemo(() => {
    try {
      return { parsed: parseX12Remittance(raw), error: "" };
    } catch (e) {
      return { parsed: null, error: e?.message ?? "This payload could not be parsed." };
    }
  }, [raw]);

  const loadSample = (id) => {
    const sample = X12_SAMPLES.find((s) => s.id === id) ?? X12_SAMPLES[0];
    setSampleId(sample.id);
    setRaw(sample.raw);
    setResult(null);
    setError("");
  };

  const ingest = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await run({ data: { rawEdi: raw } });
      setResult(response);
      await onIngested?.();
    } catch (e) {
      setError(e?.message ?? "The remittance could not be ingested.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 rounded-md px-3.5 text-[12.5px] font-medium">
          <Upload className="mr-1.5 h-3.5 w-3.5" />
          Ingest X12 835
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Ingest an X12 835 remittance</DialogTitle>
          <DialogDescription className="text-[12px]">
            The parser reads CLP, CAS, NM1 and DTM segments deterministically. The CAS group/CARC pair
            decides the route before any model is called, so the same payload always produces the same
            queue.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-1 flex flex-wrap gap-1.5">
          {X12_SAMPLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => loadSample(s.id)}
              className={`rounded border px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors ${
                sampleId === s.id
                  ? "border-accent/40 bg-accent/10 text-accent"
                  : "border-border bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <textarea
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setResult(null);
          }}
          rows={9}
          spellCheck={false}
          className="mt-2 w-full resize-y rounded-md border border-border bg-background p-2.5 font-mono text-[10.5px] leading-relaxed text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30"
        />

        {preview.error ? (
          <div className="mt-2 flex items-start gap-2 rounded-md border border-red-600/25 bg-red-500/10 px-3 py-2">
            <AlertCircle className="mt-[2px] h-3.5 w-3.5 shrink-0 text-red-700" />
            <p className="text-[11.5px] leading-relaxed text-red-900">{preview.error}</p>
          </div>
        ) : (
          <div className="mt-2 overflow-hidden rounded-md border border-border">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-muted/40 font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground">
                  <th className="px-2.5 py-1.5 font-normal">Claim</th>
                  <th className="px-2.5 py-1.5 font-normal">CARC</th>
                  <th className="px-2.5 py-1.5 text-right font-normal">Charged</th>
                  <th className="px-2.5 py-1.5 text-right font-normal">Paid</th>
                  <th className="px-2.5 py-1.5 text-right font-normal">Adjustment</th>
                  <th className="px-2.5 py-1.5 font-normal">Deterministic route</th>
                </tr>
              </thead>
              <tbody>
                {preview.parsed?.claims.map((c) =>
                  c.adjustments.length ? (
                    c.adjustments.map((a, i) => {
                      const route = classifyAdjustment(a.carc);
                      return (
                        <tr key={`${c.claimId}-${i}`} className="border-b border-border/60 last:border-0">
                          <td className="px-2.5 py-1.5 font-mono text-[10px] text-foreground">{c.claimId}</td>
                          <td className="px-2.5 py-1.5 font-mono text-[10px] text-foreground">{a.carc}</td>
                          <td className="nums px-2.5 py-1.5 text-right text-[11px] text-muted-foreground">
                            {money(c.chargedAmount, { cents: true })}
                          </td>
                          <td className="nums px-2.5 py-1.5 text-right text-[11px] text-muted-foreground">
                            {money(c.paidAmount, { cents: true })}
                          </td>
                          <td className="nums px-2.5 py-1.5 text-right text-[11px] font-medium text-foreground">
                            {money(a.amount, { cents: true })}
                          </td>
                          <td className="px-2.5 py-1.5">
                            <span
                              className={`inline-block rounded border px-1.5 py-[1px] font-mono text-[8.5px] uppercase tracking-[0.06em] ${ROUTE_TONE[route.routingClass]}`}
                            >
                              {ROUTING_LABEL[route.routingClass]}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr key={c.claimId} className="border-b border-border/60 last:border-0">
                      <td className="px-2.5 py-1.5 font-mono text-[10px] text-foreground">{c.claimId}</td>
                      <td className="px-2.5 py-1.5 text-[11px] text-muted-foreground" colSpan={5}>
                        Paid in full — no adjustment segment.
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}

        {error && (
          <p className="mt-2 rounded-md border border-red-600/25 bg-red-500/10 px-3 py-2 text-[11.5px] leading-relaxed text-red-900">
            {error}
          </p>
        )}

        {result && (
          <div className="mt-3 rounded-md border border-emerald-600/25 bg-emerald-500/[0.06] p-3">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              <span className="text-[12px] font-medium text-foreground">
                {result.ingested} denial{result.ingested === 1 ? "" : "s"} created from{" "}
                {result.parsed.claims} claim{result.parsed.claims === 1 ? "" : "s"}
              </span>
            </div>
            <ul className="mt-1.5 space-y-1">
              {result.results.map((r, i) => (
                <li key={i} className="font-mono text-[10px] leading-relaxed text-muted-foreground">
                  {r.claimId} · {r.carc ?? "—"} · {r.outcome}
                  {r.routingClass ? ` · ${ROUTING_LABEL[r.routingClass]}` : ""}
                  {r.outcome === "ALREADY_ON_FILE" ? " · idempotent skip" : ""}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
          <p className="max-w-md text-[11px] leading-relaxed text-muted-foreground">
            CO-45 books a write-off at 0.00% and blocks appeal creation. CO-16 and CO-97 route to correct
            &amp; resubmit. CO-50 routes to the clinical appeal generator.
          </p>
          <Button
            onClick={ingest}
            disabled={busy || Boolean(preview.error)}
            size="sm"
            className="h-9 shrink-0 rounded-md px-3.5 text-[12.5px]"
          >
            {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1.5 h-3.5 w-3.5" />}
            Ingest remittance
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}