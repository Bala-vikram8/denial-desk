import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ArrowUpRight } from "lucide-react";

const CLIENTS = [
  { id: "claude", label: "Claude" },
  { id: "chatgpt", label: "ChatGPT" },
  { id: "cursor", label: "Cursor" },
  { id: "others", label: "Others" },
];

function Steps({ items }) {
  return (
    <ol className="space-y-2.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-full border border-border font-mono text-[10px] text-muted-foreground">
            {i + 1}
          </span>
          <div className="text-[13px] leading-relaxed text-muted-foreground">{item}</div>
        </li>
      ))}
    </ol>
  );
}

const Code = ({ children }) => (
  <code className="rounded border border-border bg-muted px-1.5 py-[1px] font-mono text-[11.5px] text-foreground">
    {children}
  </code>
);

export default function ClientTabs({ url }) {
  const claudeLink = url
    ? `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(
        "DenialDesk",
      )}&connectorUrl=${encodeURIComponent(url)}`
    : null;

  return (
    <Tabs defaultValue="claude">
      <TabsList className="h-9 w-full justify-start gap-1 rounded-lg bg-muted p-1">
        {CLIENTS.map((c) => (
          <TabsTrigger
            key={c.id}
            value={c.id}
            className="h-7 flex-1 rounded-md px-2 text-[12.5px] data-[state=active]:bg-card data-[state=active]:shadow-sm"
          >
            {c.label}
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="claude" className="mt-4 rounded-lg border border-border bg-card p-4">
        <Steps
          items={[
            <>
              Open the Add connector form in Claude
              {claudeLink && (
                <>
                  {" — "}
                  <a
                    href={claudeLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-accent underline decoration-accent/30 underline-offset-2"
                  >
                    open it pre-filled <ArrowUpRight className="h-3 w-3" />
                  </a>
                </>
              )}
              . The name is <Code>DenialDesk</Code>; paste the server URL if the field is empty.
            </>,
            <>Click <strong className="font-medium text-foreground">Add</strong> to save the connector.</>,
            <>Approve access on the DenialDesk consent page when Claude opens it.</>,
          ]}
        />
      </TabsContent>

      <TabsContent value="chatgpt" className="mt-4 rounded-lg border border-border bg-card p-4">
        <Steps
          items={[
            <>In the ChatGPT desktop app, open <strong className="font-medium text-foreground">Settings</strong> and choose <strong className="font-medium text-foreground">Plugins</strong>, then the <strong className="font-medium text-foreground">MCPs</strong> tab.</>,
            <>Click <strong className="font-medium text-foreground">Add server</strong>, name it <Code>DenialDesk</Code>, set Type to <Code>Streamable HTTP</Code> and paste the server URL.</>,
            <>Save, then <strong className="font-medium text-foreground">restart</strong> ChatGPT and enable the server in that list.</>,
            <>Approve access when the DenialDesk consent page opens. On the web, custom MCP servers go through ChatGPT&apos;s Developer mode instead.</>,
          ]}
        />
      </TabsContent>

      <TabsContent value="cursor" className="mt-4 rounded-lg border border-border bg-card p-4">
        <Steps
          items={[
            <>Go to <strong className="font-medium text-foreground">Customize → MCPs</strong> and click <strong className="font-medium text-foreground">New MCP Server</strong> — Cursor opens <Code>mcp.json</Code>.</>,
            <>
              Add an entry whose <Code>url</Code> is the server URL:
              <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-muted p-3 font-mono text-[11.5px] leading-relaxed text-foreground">
{`{
  "mcpServers": {
    "denialdesk": { "url": "${url || "<server url>"}" }
  }
}`}
              </pre>
            </>,
            <>Save the file, then toggle the server on in the MCPs list and approve access when prompted.</>,
          ]}
        />
      </TabsContent>

      <TabsContent value="others" className="mt-4 rounded-lg border border-border bg-card p-4">
        <Steps
          items={[
            <>Copy the server URL above.</>,
            <>Add it as a <Code>streamable HTTP</Code> MCP server in your client — name plus URL is all most clients need.</>,
            <>Reload the client, then approve access on the DenialDesk consent page.</>,
          ]}
        />
      </TabsContent>
    </Tabs>
  );
}