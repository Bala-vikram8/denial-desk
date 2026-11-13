export default function KpiTile({ label, value, hint, tone = "default", icon: Icon }) {
  const valueTone =
    tone === "danger" ? "text-red-700" : tone === "success" ? "text-emerald-700" : "text-foreground";
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
          {label}
        </span>
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" strokeWidth={1.75} />}
      </div>
      <div className={`mt-2 nums text-[24px] font-semibold leading-none tracking-[-0.02em] ${valueTone}`}>
        {value}
      </div>
      {hint && <div className="mt-1.5 text-[11.5px] leading-snug text-muted-foreground">{hint}</div>}
    </div>
  );
}