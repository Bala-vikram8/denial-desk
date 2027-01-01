// This fixture injection belongs ONLY to the local loopback demonstration.
// Never import into a hosted route or use on real records.
import catalog from "../../fixtures/v1/catalog.json" with { type: "json" };
const hash = catalog.find((x) => x.id === "DD-001").sha256;
export function injectApprovalScenario(rows, id, kind) {
  const denial = rows.Denial.find((d) => d.id === id && d.document_hash === hash && d.status === "review");
  const claim = rows.Claim.find((c) => c.id === denial?.claim_id && c.synthetic_dataset === "DD-SYN-1");
  const appeal = rows.Appeal.find((a) => a.denial_id === denial?.id && a.status === "approved");
  const payer = rows.Payer.find((p) => p.id === claim?.payer_id);
  if (!denial || !claim || !appeal || !payer || claim.workflow_busy) throw new Error("An approved DD-001 fixture is required.");
  if (kind === "policy") {
    payer.policy_summary = (payer.policy_summary || "Synthetic policy") + " [Revised synthetic policy]";
  } else if (kind === "note") {
    appeal.reviewer_note = "Nonmaterial demonstration note";
  } else throw new Error("Unknown fixture scenario.");
  return { kind };
}
