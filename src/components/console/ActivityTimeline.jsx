import { Sparkles, UserRound, Settings2 } from "lucide-react";
import { dateTimeShort } from "@/lib/format";

const ICONS = { ai: Sparkles, human: UserRound, system: Settings2 };
const TONES = {
  ai: "border-indigo-600/25 bg-indigo-500/10 text-indigo-700",
  human: "border-sky-600/25 bg-sky-500/10 text-sky-700",
  system: "border-border bg-muted text-muted-foreground",
};

export default function ActivityTimeline({ logs = [], title = "Activity trail" }) {
  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="border-b border-border px-4 py-2.5">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
          {title} · {logs.length}
        </div>
      </div>
      <ol className="max-h-[520px] overflow-y-auto p-4">
        {logs.length === 0 && (
          <li className="text-[12px] text-muted-foreground">No activity recorded yet.</li>
        )}
        {logs.map((entry, index) => {
          const Icon = ICONS[entry.actor] ?? Settings2;
          return (
            <li key={entry.id} className="relative flex gap-3 pb-4 last:pb-0">
              {index < logs.length - 1 && (
                <span className="absolute left-[11px] top-6 h-full w-px bg-border" aria-hidden="true" />
              )}
              <span
                className={`relative z-10 mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border ${
                  TONES[entry.actor] ?? TONES.system
                }`}
              >
                <Icon className="h-3 w-3" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[12px] font-medium text-foreground">{entry.action}</span>
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.06em] text-muted-foreground">
                    {dateTimeShort(entry.performed_at || entry.created_date)}
                  </span>
                </div>
                {entry.detail && (
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{entry.detail}</p>
                )}
                {entry.actor !== "system" && entry.actor_name && (
                  <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground/80">
                    {entry.actor === "ai" ? "model" : "user"} · {entry.actor_name}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}