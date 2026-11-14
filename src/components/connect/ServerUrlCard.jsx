import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ServerUrlCard({ url }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mt-8 rounded-lg border border-border bg-card p-4">
      <div className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-muted-foreground">
        Server URL · streamable HTTP
      </div>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted px-3 py-2 font-mono text-[12.5px] text-foreground">
          {url || "Resolving this app's address…"}
        </code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={copy}
          disabled={!url}
          className="h-9 shrink-0 gap-1.5 text-[12.5px]"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy URL"}
        </Button>
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
        This address only works once the app is published.
      </p>
    </div>
  );
}