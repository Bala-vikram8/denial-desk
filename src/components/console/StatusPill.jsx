import { STATUS_TONE, TONE_CLASS, label } from "@/lib/format";

export default function StatusPill({ value, tone, className = "" }) {
  const resolvedTone = tone ?? STATUS_TONE[value] ?? "gray";
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-[2px] font-mono text-[9.5px] uppercase tracking-[0.07em] ${TONE_CLASS[resolvedTone]} ${className}`}
    >
      {label(value)}
    </span>
  );
}