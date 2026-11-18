import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Loader2, Send, ShieldCheck } from "lucide-react";

const AGENT = "rcm_audit_policy_copilot";

const STARTERS = [
  "Explain the calibration breakdown on the highest-value denial.",
  "Why did CO-45 route to CONTRACTUAL_WRITE_OFF?",
  "Audit the grounding character indices on the latest appeal.",
];

export default function CopilotChat() {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await base44.agents.listConversations({ agent_name: AGENT });
        const latest = Array.isArray(list) ? list[0] : list?.items?.[0];
        if (!alive || !latest?.id) return;
        const full = await base44.agents.getConversation(latest.id);
        if (!alive) return;
        setConversation(full);
        setMessages(full?.messages ?? []);
      } catch {
        if (alive) setError("The copilot conversation could not be loaded.");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!conversation?.id) return;
    const unsubscribe = base44.agents.subscribeToConversation(conversation.id, (data) => {
      setMessages(data?.messages ?? []);
    });
    return () => unsubscribe?.();
  }, [conversation?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, busy]);

  const send = async (raw) => {
    const text = String(raw ?? input).trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setInput("");
    try {
      let convo = conversation;
      if (!convo) {
        convo = await base44.agents.createConversation({
          agent_name: AGENT,
          metadata: { name: "RCM audit session", description: "Calibration, routing and grounding" },
        });
        setConversation(convo);
      }
      setMessages((prev) => [...prev, { role: "user", content: text }]);
      await base44.agents.addMessage(convo, { role: "user", content: text });
    } catch {
      setError("The copilot could not answer that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" strokeWidth={1.9} />
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
            read-only · payer · claim · denial · appeal · activity log
          </span>
        </div>
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground/70">
          no create / update / delete
        </span>
      </header>

      <div className="max-h-[54vh] min-h-[280px] space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="rounded-md border border-dashed border-border bg-muted/30 p-3.5">
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              Ask about any stored record. The copilot reads the same calibration objects, routing
              decisions and grounding indices the console does — it never recomputes a win probability
              and never writes.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => send(starter)}
                  className="rounded border border-border bg-background px-2 py-1 text-left text-[11px] text-muted-foreground hover:border-accent hover:text-accent"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => {
          const isUser = message.role === "user";
          return (
            <div key={index} className={isUser ? "flex justify-end" : "flex justify-start"}>
              <div
                className={`max-w-[85%] rounded-md px-3 py-2 text-[12.5px] leading-relaxed ${
                  isUser
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-foreground"
                }`}
              >
                {isUser ? (
                  <p className="whitespace-pre-wrap">{message.content}</p>
                ) : (
                  <div className="space-y-1.5 [&_code]:font-mono [&_code]:text-[11.5px] [&_li]:ml-4 [&_li]:list-disc [&_p]:leading-relaxed [&_strong]:font-semibold [&_table]:text-[11.5px]">
                    <ReactMarkdown>{message.content || ""}</ReactMarkdown>
                  </div>
                )}
                {message.tool_calls?.length ? (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {message.tool_calls.map((tool, i) => (
                      <span
                        key={i}
                        className="rounded border border-border bg-muted px-1.5 py-[1px] font-mono text-[8.5px] uppercase tracking-[0.06em] text-muted-foreground"
                      >
                        {tool.name} · {tool.status}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        {busy && (
          <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> reading records
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="border-t border-red-600/25 bg-red-500/10 px-4 py-2 text-[11.5px] text-red-900">
          {error}
        </div>
      )}

      <div className="flex items-end gap-2 border-t border-border px-3 py-2.5">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          placeholder="Why is this denial's win probability 0.00%?"
          className="min-h-[44px] flex-1 resize-none rounded-md border border-border bg-background px-2.5 py-2 text-[12.5px] leading-relaxed text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30"
        />
        <Button
          onClick={() => send()}
          disabled={busy || !input.trim()}
          size="sm"
          className="h-9 rounded-md px-3 text-[12px]"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </section>
  );
}