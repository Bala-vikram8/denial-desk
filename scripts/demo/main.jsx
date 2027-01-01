import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import DocumentReview from "../../src/components/documents/DocumentReview.jsx";
import AppealPanel from "../../src/components/console/AppealPanel.jsx";
import CorrectAndResubmit from "../../src/components/console/CorrectAndResubmit.jsx";
import { send } from "./transport.js";
import "./local.css";
import Evaluation from "./Evaluation.jsx";

function App() {
  const [lab, setLab] = useState(false);
  const [detail, setDetail] = useState(null);
  const [scenarioMessage, setScenarioMessage] = useState("");
  const [scenarioBusy, setScenarioBusy] = useState(false);
  const open = async (id) => {
    setDetail(await send({ action: "denial", id }));
    window.scrollTo(0, 0);
  };
  const scenario = async (kind) => {
    setScenarioBusy(true);
    try {
      await send({ action: "approvalScenario", id: detail.denial.id, kind });
      await open(detail.denial.id);
      setScenarioMessage(kind === "policy" ? "Synthetic payer policy changed. Try simulated submission now." : "Only a display note changed. Try simulated submission now.");
    } catch (error) {
      setScenarioMessage(error.message);
    } finally {
      setScenarioBusy(false);
    }
  };
  const panel = detail?.denial.routing_class === "ADMINISTRATIVE_CODING_ERROR";
  return (
    <>
      <header className="sandbox-top">
        <div>
          <b>D</b> DenialDesk
          <nav aria-label="Demo views">
            <button aria-pressed={!lab} onClick={() => setLab(false)}>
              Workspace
            </button>
            <button aria-pressed={lab} onClick={() => setLab(true)}>
              Evaluation
            </button>
          </nav>
          <small>LOCAL DEMO &nbsp; / &nbsp; 14 DEC 2026</small>
        </div>
      </header>
      <main className="sandbox-body">
        <div hidden={!lab}>
          <Evaluation />
        </div>
        <div hidden={lab || !!detail}>
          <DocumentReview local send={send} onDenial={open} />
        </div>
        {detail && (
          <div hidden={lab} className="mx-auto max-w-3xl space-y-4">
            <button className="dd-btn" onClick={() => setDetail(null)}>
              ← Document review
            </button>
            <h1 className="font-display text-3xl">
              {detail.claim.claim_number} · {detail.denial.carc_code}
            </h1>
            <p>
              {detail.claim.payer_name} · $
              {detail.denial.denied_amount.toFixed(2)} · {detail.denial.status}
            </p>
            <p className="dd-note">
              Synthetic workflow · Local draft template · No external submission
            </p>
            {panel ? (
              detail.denial.status !== "submitted" && (
                <CorrectAndResubmit
                  {...detail}
                  onChanged={() => open(detail.denial.id)}
                />
              )
            ) : (
              <AppealPanel
                {...detail}
                onChanged={() => open(detail.denial.id)}
              />
            )}
            {detail.appeal?.status === "approved" && (
              <section className="space-y-2 rounded-lg border p-4">
                <h2 className="font-semibold">Decision context experiment (DD-001 only)</h2>
                <p className="text-sm">Local fixture injection, not a production mutation API. Change the policy after approval or change only a display note, then attempt submission.</p>
                <p className="text-sm">Current payer policy: {detail.payer?.policy_summary || "Synthetic baseline policy"}</p>
                <div className="flex flex-wrap gap-2">
                  <button className="dd-btn" disabled={scenarioBusy} onClick={() => scenario("policy")}>Change synthetic policy</button>
                  <button className="dd-btn" disabled={scenarioBusy} onClick={() => scenario("note")}>Change display note</button>
                  <button className="dd-btn" disabled={scenarioBusy} onClick={() => open(detail.denial.id)}>Refresh events</button>
                </div>
                <p role="status">{scenarioMessage}</p>
              </section>
            )}
            <h2 className="font-semibold">Recorded events</h2>
            {detail.events.map((event, index) => (
              <p key={index}>{event}</p>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
