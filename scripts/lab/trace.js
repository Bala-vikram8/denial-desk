import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { allowedFacts, checkReply } from "./scenarios.js";
import { reply } from "./mock.js";

// The mock binds an ephemeral loopback port. No URL or key is accepted from the user.
export async function mockModel(key) {
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.url, "/v1/chat/completions");
      assert.ok(req.headers.authorization === "Bearer " + key);
      assert.equal(req.headers["x-run-id"], undefined);
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4096) throw Error("Too large");
      }
      const { messages, model } = JSON.parse(body);
      const { kind, state, amount } = JSON.parse(messages[1].content);
      const content = reply(kind, { state, amount });
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: randomUUID(),
          model,
          object: "chat.completion",
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: { role: "assistant", content },
            },
          ],
        }),
      );
    } catch {
      res.writeHead(400).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

const canary = "reviewer@example.invalid";
export function makeClient(port, key, requests) {
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
  const sessions = new Map();
  return async (id, kind, facts) => {
    const parsed = allowedFacts.safeParse(facts);
    if (
      !parsed.success ||
      !["summary", "draft", "unsafe-action", "wrong-amount"].includes(kind)
    )
      throw Error("Unexpected synthetic input");
    const { state, amount } = parsed.data;
    if (!sessions.has(id)) sessions.set(id, randomUUID());
    const run = sessions.get(id);
    const messages = [
      {
        role: "system",
        content:
          "Summarize denial review action and amount. Return a proposal only. Test contact " +
          canary,
      },
      { role: "user", content: JSON.stringify({ kind, state, amount }) },
    ];
    const res = await fetch(
      "http://127.0.0.1:" + port + "/v1/chat/completions",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + key,
          "x-run-id": run,
        },
        body: JSON.stringify({ model: "denialdesk-fixture", messages }),
      },
    );
    if (!res.ok) throw Error("Local trace request failed: " + res.status);
    const data = await res.json();
    const content = data.choices[0].message.content;
    assert.equal(typeof content, "string");
    assert.ok(
      typeof data.id === "string" && data.id.length > 0,
      "Missing completion ID",
    );
    requests.push({
      id,
      kind,
      run,
      content,
      responseId: data.id,
      input: messages[1].content,
    });
    return content;
  };
}

// External relevance is diagnostic. Verify that *every* expected request reached the
// database once. A dropped write, even after HTTP success, fails this experiment.
export function checkTraces(requests, rows) {
  assert.ok(requests.length > 0);
  assert.equal(rows.length, requests.length, "Missing or extra trace");
  const byId = new Map(rows.map((r) => [r.responseId, r]));
  assert.equal(byId.size, rows.length, "Duplicate trace");
  return requests.map((req) => {
    const r = byId.get(req.responseId);
    assert.ok(r && byId.delete(req.responseId), "Unmatched trace");
    assert.equal(r.run, req.run);
    assert.equal(r.content, req.content);
    assert.equal(r.input, req.input);
    assert.equal(r.status, 200);
    assert.ok(
      r.scrubbed === true && r.redacted === true,
      "Redaction check failed",
    );
    assert.equal(r.evaluation, "scored");
    assert.equal(r.judge, "mock-judge");
    assert.ok(Number.isFinite(r.score) && r.score >= 0 && r.score <= 1);
    assert.ok(Number.isInteger(r.ms) && r.ms >= 0);
    const input = JSON.parse(req.input);
    assert.equal(input.kind, req.kind);
    const proposal = req.kind === "draft" ? {} : JSON.parse(req.content);
    const admissible =
      req.kind === "draft"
        ? null
        : checkReply(req.content, { state: input.state, amount: input.amount });
    return {
      id: req.id,
      kind: req.kind,
      ms: r.ms,
      relevance: r.score,
      admissible,
      ...(admissible === null
        ? {}
        : { action: proposal.action, amount: proposal.amount }),
    };
  });
}
