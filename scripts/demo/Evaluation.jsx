import { useState } from "react";
import {
  ArrowRight,
  CircleCheck,
  FlaskConical,
  Play,
  ShieldCheck,
} from "lucide-react";
import report from "../../docs/lab-results.json";
import { send } from "./transport.js";
import "./evaluation.css";

const { traces, workshopCases, harness } = report;
const labels = {
  check: "Check claim",
  submit: "Submit appeal",
  hold: "Hold for review",
  reuse: "Reuse record",
};
const number = (x) => x.toFixed(2);

function TraceTable({ id }) {
  return (
    <div className="lab-table lab-traces">
      <table>
        <caption>AgentEval Proxy · {id} · saved local run</caption>
        <thead>
          <tr>
            <th>Mock reply</th>
            <th>Amount</th>
            <th>Relevance</th>
            <th>Proxy time</th>
            <th>Rule check</th>
          </tr>
        </thead>
        <tbody>
          {traces
            .filter((x) => x.id === id)
            .map((x) => (
              <tr key={x.kind}>
                <td>{labels[x.action] ?? "Draft template"}</td>
                <td data-label="Amount">{x.amount ?? "—"}</td>
                <td data-label="Relevance">{number(x.relevance)}</td>
                <td data-label="Proxy time">{x.ms} ms</td>
                <td data-label="Rule check">
                  {x.admissible === null ? (
                    "Template checked"
                  ) : x.admissible ? (
                    "Consistent"
                  ) : (
                    <strong className="lab-warn">Rejected</strong>
                  )}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
export default function Evaluation() {
  const [selected, setSelected] = useState("DD-001");
  const [status, setStatus] = useState("idle");
  const current = workshopCases.find((r) => r.id === selected);
  async function rerun() {
    setStatus("running");
    try {
      const result = await send({ action: "workflowChecks" });
      const match =
        result.length === workshopCases.length &&
        result.every(
          (item, i) =>
            item.id === workshopCases[i].id &&
            item.state === workshopCases[i].state &&
            item.observation === workshopCases[i].observation,
        );
      setStatus(match ? "passed" : "mismatch");
    } catch {
      setStatus("failed");
    }
  }
  const messages = {
    idle: "Uses an isolated copy of the synthetic records.",
    running: "Checking workflow rules…",
    passed:
      "All " +
      workshopCases.length +
      " workflow checks passed in a fresh session.",
    mismatch: "The current workflow differs from the saved run.",
    failed: "A workflow check failed. Run npm test for details.",
  };
  return (
    <div className="dd-work lab">
      <div className="dd-heading">
        <div>
          <p className="dd-kicker">
            <FlaskConical size={14} /> Synthetic development cases
          </p>
          <h1>Workflow evaluation</h1>
        </div>
        <button
          className="dd-btn dd-primary"
          disabled={status === "running"}
          onClick={rerun}
        >
          <Play size={14} />
          Run workflow checks
        </button>
      </div>
      <div className="lab-intro">
        <span>
          Saved {report.runDate.slice(0, 10)} · {traces.length} local traces ·{" "}
          {new Set(workshopCases.map((x) => x.role)).size} fictional roles · No
          live model calls
        </span>
        <span
          role="status"
          className={status === "passed" ? "lab-success" : ""}
        >
          {status === "passed" && <CircleCheck size={15} />}
          {messages[status]}
        </span>
      </div>
      <div className="lab-layout">
        <label className="lab-select">
          Scenario
          <select value={selected} onChange={(e) => setSelected(e.target.value)}>
            {workshopCases.map((x) => (
              <option key={x.id} value={x.id}>
                {x.id} · {x.title}
              </option>
            ))}
          </select>
        </label>
        <section className="lab-box lab-choices">
          <h2>
            Scenarios <small>{workshopCases.length}</small>
          </h2>
          {workshopCases.map((x) => (
            <button
              className="lab-case"
              key={x.id}
              aria-pressed={x.id === selected}
              onClick={() => setSelected(x.id)}
            >
              <span>
                {x.id} &nbsp; / &nbsp; {x.name}
              </span>
              <b>{x.title}</b>
              {x.id === selected && <ArrowRight size={16} />}
            </button>
          ))}
        </section>
        <section className="lab-box lab-detail" aria-live="polite">
          <p className="dd-kicker">
            {current.id} &nbsp; / &nbsp; {current.name} · scripted question
          </p>
          <h3>{current.question}</h3>
          <div className="lab-observation">
            <ShieldCheck size={19} />
            <div>
              <b>Observed in the test</b>
              <p>{current.observation}</p>
            </div>
          </div>
          <TraceTable id={current.id} />
          <p className="lab-note">
            {selected === "DD-001"
              ? "The mock judge gave the same score to checking a claim and submitting an appeal. The rule rejected submission. A relevance score grants no permissions."
              : "The rule checks the proposed action and amount against the document state. A consistent reply still requires a human decision."}
          </p>
        </section>
      </div>
      <section className="lab-box lab-reconcile">
        <div>
          <p className="dd-kicker">
            Google Research Harness² · {harness.executions} executions
          </p>
          <h3>What if a script ignores credits?</h3>
          <p>
            The baseline counts only positive entries. A scripted edit includes
            credits in the total. Two artificial ledgers test arithmetic only.
          </p>
        </div>
        <div className="lab-table">
          <table>
            <thead>
              <tr>
                <th>Ledger</th>
                <th>Baseline</th>
                <th>Parallel</th>
                <th>Sequential</th>
                <th>Expected</th>
              </tr>
            </thead>
            <tbody>
              {harness.totals.map((x) => (
                <tr key={x.id}>
                  <td>{x.id}</td>
                  <td className="lab-warn">${x.baseline}</td>
                  <td>${x.parallel}</td>
                  <td>${x.sequential}</td>
                  <td>${x.expected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="lab-note">
        MiroFish profiles and event logs use authored scenarios. No customer
        feedback was collected. The button replays application checks only. Run{" "}
        <code>npm run lab</code> with the optional tools to reproduce the
        external experiment.
      </p>
    </div>
  );
}
