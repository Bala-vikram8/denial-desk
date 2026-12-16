import { ScanLine, CheckCircle2, TriangleAlert } from "lucide-react";

// Static illustration of the real synthetic DD-007 conflict.
export default function QueuePreview() {
  return (
    <figure className="overflow-hidden rounded-xl border bg-card shadow-xl shadow-slate-900/5">
      <figcaption className="flex items-center justify-between border-b bg-muted/50 p-4 text-sm font-semibold">
        <span className="flex items-center gap-2">
          <ScanLine size={17} />
          DD-007.pdf
        </span>
        <span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">Needs review</span>
      </figcaption>
      <div className="p-5">
        <div className="mb-4 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          Synthetic notice · Page 1
        </div>
        {[
          ["Claim reference", "SYN-7307"],
          ["Payer", "Quartz Fern Assurance"],
          ["Billed amount", "$405.75"],
        ].map(([name, value]) => (
          <div className="flex items-center justify-between gap-2 border-b py-3 text-[13px]" key={name}>
            <span className="text-muted-foreground">{name}</span>
            <span className="flex items-center gap-2 font-medium">
              {value}
              <CheckCircle2 className="text-accent" size={14} />
            </span>
          </div>
        ))}
        <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-center gap-2 font-medium">
            <TriangleAlert size={16} />
            Two denied amounts
          </div>
          <p className="mt-2">
            The notice lists both $330.75 and $343.75. Verify the decision before updating the claim.
          </p>
        </div>
      </div>
    </figure>
  );
}
