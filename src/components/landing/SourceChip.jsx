import { ArrowUpRight } from "lucide-react";

export default function SourceChip({ source, className = "" }) {
  if (!source) return null;
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      className={`group inline-flex items-start gap-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-accent ${className}`}
    >
      <span className="underline decoration-border decoration-dotted underline-offset-4 group-hover:decoration-accent">
        {source.publisher} · {source.date}
      </span>
      <ArrowUpRight className="mt-[1px] h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
    </a>
  );
}