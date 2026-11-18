import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { money } from "@/lib/format";

const Row = ({ label, value, strong }) => (
  <div className="flex items-baseline justify-between gap-3">
    <span className={`text-[11px] ${strong ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
      {label}
    </span>
    <span className={`nums font-mono text-[11px] ${strong ? "font-semibold text-foreground" : "text-foreground"}`}>
      {value}
    </span>
  </div>
);

export default function CalibrationBreakdown({ calibration, value, className = "" }) {
  const pct2 = (n) => `${(Number(n) || 0).toFixed(2)}%`;

  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`cursor-help underline decoration-dotted decoration-border underline-offset-4 ${className}`}>
            {value}
          </span>
        </TooltipTrigger>
        <TooltipContent side="left" align="center" className="w-[300px] bg-card p-3 text-foreground shadow-lg">
          {!calibration ? (
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              Not calibrated yet — run triage to compute the deterministic probability.
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                Module 2B · calibrated probability
              </div>
              <Row
                label={`Base rate${
                  calibration.base_source === "carc_baseline"
                    ? " (CARC baseline)"
                    : calibration.base_source === "global_prior"
                      ? " (global prior)"
                      : calibration.has_history === false
                        ? " (prior)"
                        : ""
                }`}
                value={`${pct2(calibration.base_rate)} · ${calibration.overturns ?? 0}/${calibration.sample_size ?? 0}`}
              />
              {calibration.base_source !== "observed_bucket" && (
                <p className="font-mono text-[9px] leading-relaxed text-muted-foreground">
                  {calibration.sample_size
                    ? `${calibration.overturns}/${calibration.sample_size} observed (${pct2(calibration.bucket_rate)}) is under the ${calibration.min_bucket_sample}-result minimum, so the ${calibration.base_source === "carc_baseline" ? "CARC baseline" : "global prior"} is used`
                    : `No resolved history for this payer and code, so the ${calibration.base_source === "carc_baseline" ? "CARC baseline" : "global prior"} is used`}
                </p>
              )}
              <Row
                label="Evidence quote"
                value={calibration.evidence_modifier ? `+${pct2(calibration.evidence_modifier)}` : "+0.00%"}
              />
              <Row
                label="Prior auth on file"
                value={calibration.auth_modifier ? `+${pct2(calibration.auth_modifier)}` : "+0.00%"}
              />
              {calibration.filing_expired && (
                <Row label="Timely filing expired" value="forced 0.00%" />
              )}
              <div className="border-t border-border pt-1.5">
                <Row label="Final probability" value={pct2(calibration.final_probability)} strong />
                <Row label="Expected value" value={money(calibration.expected_value, { cents: true })} strong />
              </div>
              <p className="border-t border-border pt-1.5 font-mono text-[9.5px] leading-relaxed text-muted-foreground">
                {calibration.formula}
              </p>
              {calibration.llm_win_guess !== null && calibration.llm_win_guess !== undefined && (
                <p className="font-mono text-[9px] text-muted-foreground">
                  model guess was {pct2(calibration.llm_win_guess)} — discarded
                </p>
              )}
            </div>
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}