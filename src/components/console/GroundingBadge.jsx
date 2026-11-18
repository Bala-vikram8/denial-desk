// Module 3 badge: the grounding verdict plus the character index of the verbatim
// clinical quote inside the letter. -1 means the quote is not in the text.
export default function GroundingBadge({ grounding, status, className = "" }) {
  const resolved = status ?? grounding?.status;
  if (!resolved) {
    return (
      <span className={`font-mono text-[9.5px] uppercase tracking-[0.06em] text-muted-foreground/60 ${className}`}>
        not verified
      </span>
    );
  }

  const verified = resolved === "VERIFIED_EXACT_MATCH";
  const quoteIndex = grounding?.checks?.quote?.start;

  return (
    <span className={`inline-flex flex-col gap-[2px] ${className}`}>
      <span
        className={`inline-flex w-fit items-center rounded border px-1.5 py-[1px] font-mono text-[8.5px] uppercase tracking-[0.07em] ${
          verified
            ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-800"
            : "border-red-600/30 bg-red-500/10 text-red-800"
        }`}
      >
        {resolved}
      </span>
      {typeof quoteIndex === "number" && (
        <span className="font-mono text-[8.5px] uppercase tracking-[0.05em] text-muted-foreground">
          quote @{quoteIndex}
          {grounding?.checks?.carc?.start >= 0 ? ` · carc @${grounding.checks.carc.start}` : ""}
        </span>
      )}
    </span>
  );
}