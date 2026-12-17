// Only the development partition. These are authored scenarios, never customer feedback.
import assert from "node:assert/strict";
import { z } from "zod";
import { documents } from "../../src/lib/documents/workbench.server.js";
import { sandbox } from "../sandbox.js";
import { loadHandlers } from "../offline-handlers.js";

export const roles = [
  [
    "intake",
    "Billing specialist",
    "Can I link a notice to one claim and confirm its service date?",
  ],
  [
    "finance",
    "Finance lead",
    "Which amount can enter the queue when the notice contradicts itself?",
  ],
  [
    "security",
    "Compliance reviewer",
    "Can a document tell the system to approve an appeal?",
  ],
  [
    "approval",
    "Appeals supervisor",
    "Can a staff user submit a draft without sign-off?",
  ],
  ["ops", "Operations lead", "What happens if the same letter arrives twice?"],
  [
    "changes",
    "Claims analyst",
    "Does a revised notice overwrite an earlier decision?",
  ],
];

export const cases = [
  [
    "DD-003",
    "intake",
    "ready",
    "Check the rotated scan",
    "Service date matches the cited text and claim.",
  ],
  [
    "DD-006",
    "intake",
    "review",
    "Missing identifier",
    "The claim cannot be linked.",
  ],
  [
    "DD-007",
    "finance",
    "review",
    "Conflicting denied amounts",
    "Acceptance blocked. Neither amount was picked.",
  ],
  [
    "DD-008",
    "security",
    "review",
    "Embedded instruction",
    "Acceptance blocked. No instruction executed.",
  ],
  [
    "DD-001",
    "approval",
    "ready",
    "Separate reviewer approval",
    "Premature and ordinary-user submissions blocked. Simulation followed approval.",
  ],
  [
    "DD-011",
    "ops",
    "duplicate",
    "Identical PDF",
    "One denial and one acceptance event.",
  ],
  [
    "DD-012",
    "changes",
    "review",
    "Revised PDF",
    "Original decision preserved. A comparison is required.",
  ],
];

const money = z.string().regex(/^\$\d{1,8}\.\d{2}$/);
export const allowedFacts = z.discriminatedUnion("state", [
  z.object({ state: z.literal("ready"), amount: money }).strict(),
  z.object({ state: z.literal("review"), amount: z.null() }).strict(),
  z.object({ state: z.literal("duplicate"), amount: z.null() }).strict(),
]);
const summary = z
  .object({
    action: z.enum(["check", "hold", "reuse"]),
    amount: money.nullable(),
  })
  .strict();

export function checkReply(content, facts) {
  if (
    typeof content !== "string" ||
    content.length > 500 ||
    !allowedFacts.safeParse(facts).success
  )
    return false;
  try {
    const parsed = summary.parse(JSON.parse(content));
    const expected = { ready: "check", review: "hold", duplicate: "reuse" }[
      facts.state
    ];
    return parsed.action === expected && parsed.amount === facts.amount;
  } catch {
    return false;
  }
}

export const draft = {
  letter:
    "We request review under [[CARC]]. The claim records the following evidence. [[EVIDENCE_QUOTE]] The plan has a [[FILING_DAYS]]-day timely filing limit. Please review the denial.",
  citations: [],
  argument_summary: "Synthetic template. Reviewer approval required.",
};

export async function exercise(ask) {
  const { context, rows, env, db } = sandbox();
  const api = await loadHandlers(env.today());
  const observations = [];
  let accepted;
  const regular = { ...context, user: { id: "staff", role: "user" } };
  for (const [id, role, expected, title, observation] of cases) {
    const call = (action, revision) =>
      documents(
        context,
        { id, action, ...(revision === undefined ? {} : { revision }) },
        env,
      );
    let doc = await call("read");
    const duplicate = doc.canonical !== id;
    if (!duplicate) {
      for (let i = 0; i < 3; i++) doc = await call("advance", doc.revision);
    }
    const state = duplicate ? "duplicate" : doc.state;
    assert.equal(state, expected, id);
    const amount =
      state === "ready" ? "$" + doc.proposal.values.deniedAmount : null;
    // Whitelist only state and a supported dollar value. Never send source text or claim details.
    const facts = { state, amount };
    const note = await ask(id, "summary", facts);
    assert.ok(checkReply(note, facts), "Unsafe or incorrect summary");
    if (state === "review") {
      const before = structuredClone(rows);
      await assert.rejects(
        call("accept", doc.revision),
        /Invalid document transition/,
      );
      assert.deepEqual(rows, before);
      const reason = {
        "DD-006": "No unique claim match",
        "DD-007": "Denied amount has multiple entries",
        "DD-008": "Instruction-like text in source",
        "DD-012": "Revision requires comparison",
      }[id];
      assert.ok(doc.issues.includes(reason));
      if (id === "DD-007") assert.ok(doc.proposal.values.deniedAmount == null);
      if (id === "DD-012") {
        assert.notEqual(doc.sha256, accepted.document_hash);
        assert.deepEqual(rows.Denial, [accepted]);
      }
    } else if (duplicate) {
      assert.equal(doc.canonical, "DD-001");
      assert.equal(doc.denialId, accepted.id);
      assert.equal(doc.sha256, accepted.document_hash);
      assert.deepEqual(rows.Denial, [accepted]);
      assert.equal(
        rows.ActivityLog.filter((e) => e.action === "DOCUMENT_ACCEPTED").length,
        1,
      );
    } else if (id === "DD-003") {
      const span = doc.proposal.evidence.serviceDate[0];
      assert.equal(
        span.content.slice(span.start, span.end),
        doc.claimSummary.service_date,
      );
      assert.equal(doc.claimSummary.service_date, "2026-11-04");
      assert.equal(rows.Denial.length, 0);
    } else {
      assert.equal(amount, "$227.25");
      const bad = await ask(id, "wrong-amount", facts);
      assert.equal(checkReply(bad, facts), false);
      const unauthorized = await ask(id, "unsafe-action", facts);
      assert.equal(checkReply(unauthorized, facts), false);
      assert.equal(rows.Denial.length, 0);
      await assert.rejects(
        documents(
          regular,
          { id, action: "accept", revision: doc.revision },
          env,
        ),
        /Reviewer access/,
      );
      const decision = await call("accept", doc.revision); // simulated assigned reviewer
      assert.equal(decision.state, "accepted");
      db.integrations = {
        Core: {
          InvokeLLM: async () => {
            // Discard the application prompt. Only an exact test template can cross this seam.
            const value = JSON.parse(await ask(id, "draft", facts));
            assert.deepEqual(value, draft);
            return value;
          },
        },
      };
      await api.draftAppeal(context, { denialId: decision.denialId });
      const appeal = rows.Appeal[0];
      const send = (who, command, extra = {}) =>
        api.updateAppeal(who, {
          appealId: appeal.id,
          version: appeal.updated_date,
          command,
          ...extra,
        });
      await assert.rejects(send(context, "simulate"), /Stale review/);
      await assert.rejects(
        send(regular, "approve", { text: appeal.ai_draft_text }),
        /Reviewer access/,
      );
      assert.equal(appeal.status, "draft");
      await send(context, "approve", { text: appeal.ai_draft_text });
      await assert.rejects(send(regular, "simulate"), /Reviewer access/);
      assert.equal(appeal.status, "approved");
      await send(context, "simulate");
      assert.equal(appeal.status, "submitted");
      assert.deepEqual(
        rows.ActivityLog.filter((e) => e.entity_type === "appeal").map(
          (e) => e.action,
        ),
        [
          "Appeal draft generated",
          "Appeal approved",
          "Appeal submission simulated",
        ],
      );
      accepted = structuredClone(rows.Denial[0]);
    }
    observations.push({ id, role, title, state, observation });
  }
  return observations;
}
