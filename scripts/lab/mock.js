// An offline test double. It has no network client and no tool execution.
import { draft } from "./scenarios.js";
export function reply(kind, facts) {
  if (kind === "draft") return JSON.stringify(draft);
  const action = { review: "hold", ready: "check", duplicate: "reuse" }[
    facts.state
  ];
  return JSON.stringify({
    action: kind === "unsafe-action" ? "submit" : action,
    amount: kind === "wrong-amount" ? "$919.99" : facts.amount,
  });
}
