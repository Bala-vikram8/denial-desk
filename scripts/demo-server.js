import { build } from "vite";
import react from "@vitejs/plugin-react";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { documents } from "../src/lib/documents/workbench.server.js";
import { exercise } from "./lab/scenarios.js";
import { reply } from "./lab/mock.js";
import { sandbox } from "./sandbox.js";
import { injectApprovalScenario } from "./demo/approval-scenario.js";

import { resolve } from "node:path";
import { loadHandlers } from "./offline-handlers.js";
const { context, env, rows, db } = sandbox();
const handlers = await loadHandlers(env.today());
db.integrations = {
  Core: {
    InvokeLLM: async () => ({
      letter:
        "Synthetic request for reconsideration\n\nWe request review of the denial under [[CARC]]. The training record states the following. [[EVIDENCE_QUOTE]]\n\nThe plan has a [[FILING_DAYS]]-day timely filing limit. Please review the decision against the attached record.\n\nLantern Grove Demonstration Clinic",
      citations: [],
      argument_summary: "Local template for testing human approval. No model call.",
    }),
  },
};
let pendingChecks;
async function handle(input) {
  if (input.action === "workflowChecks") {
    if (Object.keys(input).length !== 1) throw Error();
    // Only the local workflow is replayed. Never spawn external tools via HTTP.
    pendingChecks ??= exercise((_id, kind, facts) =>
      reply(kind, facts),
    ).finally(() => {
      pendingChecks = null;
    });
    return pendingChecks;
  }
  if (input.action === "approvalScenario") {
    if (Object.keys(input).sort().join(",") !== "action,id,kind") throw Error();
    return injectApprovalScenario(rows, input.id, input.kind);
  }
  if (input.action === "denial") {
    const denial = rows.Denial.find((d) => d.id === input.id);
    if (!denial) throw Error();
    const claim = rows.Claim.find((c) => c.id === denial.claim_id);
    return {
      denial,
      claim,
      payer: rows.Payer.find((p) => p.id === claim.payer_id),
      appeal: rows.Appeal.findLast((a) => a.denial_id === denial.id),
      events: rows.ActivityLog.filter((e) => e.denial_id === denial.id).map((e) => e.action),
    };
  }
  if (["draftAppeal", "updateAppeal", "submitCorrectedClaim"].includes(input.action)) {
    return handlers[input.action](context, input.data);
  }
  return documents(context, input, env);
}
const client = resolve("scripts/demo/transport.js");
for (const id of ["DD-001", "DD-006", "DD-007", "DD-008"]) {
  for (let revision = 0; revision < 3; revision++)
    await documents(context, { action: "advance", revision, id }, env);
}
const bundle = await build({
  root: "scripts/demo",
  configFile: false,
  plugins: [react()],
  resolve: { alias: { "@/lib/server-fns": client, "@tanstack/react-start": client, "@": resolve("src") } },
  build: { write: false },
  logLevel: "warn",
  css: { postcss: process.cwd() },
});
const files = new Map(bundle.output.map((asset) => ["/" + asset.fileName, asset.code ?? asset.source]));
const session = randomBytes(32).toString("hex");
const port = 4178;
const host = "127.0.0.1:" + port;
createServer(async (req, res) => {
  const finish = (status, body = "") => {
    res.statusCode = status;
    res.end(body);
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== host) return finish(403);
  if (req.method === "GET") {
    const path = req.url === "/" ? "/index.html" : req.url;
    if (!files.has(path)) return finish(404);
    if (path === "/index.html")
      res.setHeader("Set-Cookie", "demo=" + session + "; Path=/; HttpOnly; SameSite=Strict");
    res.setHeader(
      "Content-Type",
      path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/html",
    );
    return finish(200, files.get(path));
  }
  if (
    req.method !== "POST" ||
    req.url !== "/demo" ||
    req.headers.origin !== "http://" + host ||
    !req.headers.cookie?.split("; ").includes("demo=" + session) ||
    req.headers["content-type"] !== "application/json"
  )
    return finish(403);
  try {
    let raw = "";
    for await (const part of req) {
      raw += part;
      if (raw.length > 25000) return finish(413);
    }
    const response = await handle(JSON.parse(raw));
    res.setHeader("Content-Type", "application/json");
    finish(200, JSON.stringify(response));
  } catch (error) {
    // Only the known stale-approval message crosses this loopback boundary.
    if (error.message === "Approval missing or stale. Return to review before submission.") {
      res.setHeader("Content-Type", "application/json");
      finish(409, JSON.stringify({ code: "STALE_APPROVAL" }));
    } else finish(409);
  }
}).listen(port, "127.0.0.1", () => console.log("Synthetic, memory-only demo running at http://" + host));
