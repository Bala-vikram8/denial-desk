function Words({ segments, tone }) {
  return segments
    .filter((segment) => segment.type === tone || segment.type === "same")
    .map((segment, index) => (
      <span
        key={index}
        className={
          segment.type === "del"
            ? "bg-red-500/10 text-red-800 line-through decoration-red-500/50"
            : segment.type === "add"
              ? "bg-emerald-500/15 text-emerald-900"
              : ""
        }
      >
        {segment.text}
      </span>
    ));
}

export default function DiffView({ segments = [], mode = "side" }) {
  if (mode === "inline") {
    return (
      <div className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-foreground">
        {segments.map((segment, index) => (
          <span
            key={index}
            className={
              segment.type === "del"
                ? "bg-red-500/10 text-red-800 line-through decoration-red-500/40"
                : segment.type === "add"
                  ? "bg-emerald-500/15 text-emerald-900"
                  : ""
            }
          >
            {segment.text}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-md border border-border bg-muted/30 p-3">
        <div className="mb-2 font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
          AI draft · removed
        </div>
        <div className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">
          <Words segments={segments} tone="del" />
        </div>
      </div>
      <div className="rounded-md border border-border bg-card p-3">
        <div className="mb-2 font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
          Human final · added
        </div>
        <div className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">
          <Words segments={segments} tone="add" />
        </div>
      </div>
    </div>
  );
}