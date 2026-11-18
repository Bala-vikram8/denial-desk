export function GroundingBadge({ status, className = "" }) {
  if (!status) return null;
  const verified = status === "VERIFIED_EXACT_MATCH";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] ${
        verified
          ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800"
          : "border-red-600/25 bg-red-500/10 text-red-800"
      } ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${verified ? "bg-emerald-500" : "bg-red-500"}`} />
      {verified ? "VERIFIED_EXACT_MATCH" : "FAILED_UNGROUNDED_ASSERTION"}
    </span>
  );
}

const CHECK_LABEL = {
  quote: "Clinical evidence quote (verbatim)",
  carc: "CARC code cited",
  filing: "Timely filing rule cited",
};

// Renders the draft with every verified span highlighted by character index.
function MarkedText({ text, spans }) {
  if (!spans.length) return null;
  const parts = [];
  let cursor = 0;
  spans.forEach((span, i) => {
    if (span.start < cursor) return;
    if (span.start > cursor) parts.push({ text: text.slice(cursor, span.start), mark: false, key: `t${i}` });
    parts.push({ text: text.slice(span.start, span.end), mark: true, key: `m${i}` });
    cursor = span.end;
  });
  if (cursor < text.length) parts.push({ text: text.slice(cursor), mark: false, key: "tail" });

  return (
    <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background px-3 py-2 font-mono text-[10.5px] leading-relaxed text-foreground">
      {parts.map((p) =>
        p.mark ? (
          <mark key={p.key} className="rounded bg-emerald-500/20 px-0.5 text-emerald-900">
            {p.text}
          </mark>
        ) : (
          <span key={p.key}>{p.text}</span>
        ),
      )}
    </pre>
  );
}

export default function GroundingPanel({ grounding, text, requiredQuote }) {
  if (!grounding) return null;
  const verified = grounding.status === "VERIFIED_EXACT_MATCH";
  const checks = grounding.checks ?? {};
  const spans = ["quote", "carc", "filing"]
    .map((key) => ({ key, ...checks[key] }))
    .filter((c) => c.passed && c.start >= 0)
    .map((c) => ({ start: c.start, end: c.end }))
    .sort((a, b) => a.start - b.start);

  return (
    <div
      className={`rounded-md border p-3 ${
        verified ? "border-emerald-600/25 bg-emerald-500/[0.05]" : "border-red-600/25 bg-red-500/[0.05]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <GroundingBadge status={grounding.status} />
        <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
          Module 3 · {grounding.text_length ?? 0} chars verified
        </span>
      </div>

      <ul className="mt-2.5 space-y-1">
        {["quote", "carc", "filing"].map((key) => {
          const check = checks[key];
          if (!check) return null;
          return (
            <li key={key} className="flex items-start gap-2 text-[11.5px] leading-relaxed">
              <span
                className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${
                  check.passed ? "bg-emerald-500" : "bg-red-500"
                }`}
              />
              <span className="text-foreground">
                {CHECK_LABEL[key]}
                <span className="ml-1.5 font-mono text-[9.5px] text-muted-foreground">
                  {check.passed ? `chars ${check.start}–${check.end}` : "not found"}
                </span>
              </span>
            </li>
          );
        })}
      </ul>

      {!verified && grounding.failures?.length > 0 && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-red-900">
          Approval is blocked: {grounding.failures[0]}
        </p>
      )}

      {!verified && requiredQuote ? (
        <div className="mt-2 rounded border border-border bg-background px-2.5 py-2">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground">
            Quote that must appear verbatim
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-foreground">{requiredQuote}</p>
        </div>
      ) : null}

      {verified && text ? (
        <div className="mt-2.5">
          <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
            Verified spans
          </div>
          <MarkedText text={text} spans={spans} />
        </div>
      ) : null}
    </div>
  );
}