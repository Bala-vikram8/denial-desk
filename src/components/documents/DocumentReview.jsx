import { useState, useEffect, useRef } from "react";
import {
  FileText,
  ScanLine,
  CheckCircle2,
  Search,
  Download,
  RotateCw,
  Plus,
  ArrowRight,
  ShieldCheck,
  LoaderCircle,
  AlertTriangle,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { labels, fields } from "../../lib/documents/fields.js";
import "./documents.css";

const states = {
  idle: "New",
  unassigned: "Unassigned",
  parsing: "Parsing",
  extracting: "Extracting",
  ready: "Ready",
  review: "Needs review",
  accepted: "Accepted",
  dismissed: "Dismissed",
  blocked: "Blocked",
  locked: "Locked",
};
const running = (state) => ["parsing", "extracting"].includes(state);
const display = (key, v) => (!v ? "Missing" : key.endsWith("Amount") ? "$" + v : v);
function Status({ state }) {
  return <span className={"dd-status dd-" + state}>{states[state]}</span>;
}

export default function DocumentReview({ send, local = false, onDenial }) {
  const [rows, setRows] = useState([]),
    [doc, setDoc] = useState(null),
    [filter, setFilter] = useState("all");
  const [selected, select] = useState("deniedAmount"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false),
    [rotation, rotate] = useState(0),
    [notice, setNotice] = useState("");
  const file = useRef(null),
    seq = useRef(0);
  const api = useRef(send);
  api.current = send;
  const pending = running(doc?.state);
  const span = doc?.proposal?.evidence[selected]?.[0];
  const v = doc?.proposal?.values;
  const list = rows.filter((x) => filter === "all" || filter === x.state);
  async function open(id, initial = false) {
    const token = ++seq.current;
    setBusy(true);
    setConfirm(false);
    setError("");
    setNotice("");
    setDoc(null);
    try {
      const next = await api.current({ action: "list" });
      if (seq.current !== token) return;
      setRows(next);
      const row = id ? next.find((x) => x.id === id) : next.find((x) => x.state !== "unassigned");
      if (!row || row.state === "unassigned") throw Error("No assigned document slot. Check reviewer setup.");
      const result = await api.current({ action: "read", id: row.id });
      if (seq.current !== token) return;
      setDoc(result);
      select("deniedAmount");
      rotate((360 - row.rotation) % 360);
      if (!initial && row.id !== row.canonical)
        setNotice("Identical PDF to " + row.canonical + ". Both use one processing record.");
    } catch (e) {
      if (seq.current === token) setError(e.message || "Unable to read the queue.");
    } finally {
      if (seq.current === token) setBusy(false);
    }
  }
  useEffect(() => {
    open(null, true);
    return () => {
      seq.current++;
    };
  }, []);
  async function act(action) {
    if (!doc || busy) return;
    setBusy(true);
    setError("");
    setConfirm(false);
    const token = seq.current;
    try {
      const updated = await api.current({ action, id: doc.id, revision: doc.revision });
      if (token !== seq.current) return;
      setDoc({ ...doc, ...updated });
      setRows((old) =>
        old.map((r) =>
          r.sha256 === updated.sha256 ? { ...r, state: updated.state, revision: updated.revision } : r,
        ),
      );
    } catch (e) {
      setError(e.message || "Check the saved job before retrying.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!pending || busy || error) return;
    const timer = setTimeout(() => act("advance"), Math.max(350, (doc.nextPoll || 0) - Date.now()));
    return () => clearTimeout(timer);
  }, [pending, busy, error, doc]);
  async function matchFile(event) {
    const item = event.target.files?.[0];
    event.target.value = "";
    if (!item) return;
    try {
      if (item.type !== "application/pdf" || item.size > 10485760) throw Error();
      const digest = await crypto.subtle.digest("SHA-256", await item.arrayBuffer());
      const hash = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
      const found = rows.find((r) => r.sha256 === hash);
      if (!found) throw Error();
      await open(found.id);
      setFilter("all");
      setNotice("Known file matched locally. Reusing " + found.id + " without uploading bytes.");
    } catch {
      setError("Choose a DenialDesk synthetic PDF only. No file was uploaded.");
    }
  }
  return (
    <div className="dd-work">
      <div className="dd-heading">
        <div>
          <p className="dd-kicker">Intake &nbsp; / &nbsp; Synthetic letters</p>
          <h1>Document review</h1>
        </div>
        <div className="dd-options">
          <span className="dd-label">
            <ShieldCheck size={14} />
            {doc?.mode === "live" ? "Pulse V2" : "Offline OCR"}
          </span>
          <button className="dd-btn" disabled={busy || !rows.length} onClick={() => file.current.click()}>
            <Plus size={16} /> Match PDF
          </button>
          <input ref={file} type="file" accept="application/pdf" hidden onChange={matchFile} />
        </div>
      </div>
      <p className="dd-intro">
        Check the highlighted source and claim before accepting a denial. Only the 20 synthetic PDFs can be
        matched.
      </p>
      {error && (
        <p role="alert" className="dd-warning">
          {error} <button onClick={() => open(doc?.id)}>Refresh queue</button>
        </p>
      )}
      {notice && (
        <p role="status" className="dd-note">
          {notice}
        </p>
      )}
      <div className="dd-grid">
        <aside className="dd-list">
          <div className="dd-bar">
            <b>Inbox · {list.length}</b>
            <button
              title="Refresh queue"
              aria-label="Refresh queue"
              onClick={() => open(doc?.id)}
              disabled={busy}
            >
              <RefreshCw size={14} />
            </button>
          </div>
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All documents</option>
            {Object.entries(states)
              .filter(([state]) => rows.some((r) => r.state === state))
              .map(([state, label]) => (
                <option key={state} value={state}>
                  {label}
                </option>
              ))}
          </select>
          <div className="dd-scroll">
            {list.map((row) => (
              <button
                key={row.id}
                disabled={busy || row.state === "unassigned"}
                aria-current={row.id === doc?.id}
                onClick={() => open(row.id)}
                className="dd-entry"
              >
                <span>
                  {row.kind === "scan" ? <ScanLine size={16} /> : <FileText size={16} />} {row.id}
                  {row.canonical !== row.id ? " ↻" : ""}
                </span>
                <Status state={row.state} />
              </button>
            ))}
          </div>
        </aside>
        {doc ? (
          <>
            <section className="dd-source">
              <div className="dd-bar">
                <b>{doc.id}.pdf</b>
                <div className="dd-options">
                  <button
                    title="Rotate clockwise"
                    aria-label="Rotate clockwise"
                    onClick={() => rotate((rotation + 90) % 360)}
                  >
                    <RotateCw size={16} />
                  </button>
                  <a
                    title="Save synthetic PDF"
                    aria-label="Save synthetic PDF"
                    href={doc.pdf}
                    download={doc.id + ".pdf"}
                  >
                    <Download size={16} />
                  </a>
                </div>
              </div>
              <div className="dd-paper">
                <div
                  className="dd-page"
                  style={{ aspectRatio: (doc.rotation + rotation) % 180 ? "792 / 612" : "612 / 792" }}
                >
                  <div
                    style={{
                      width: rotation % 180 ? (doc.rotation % 180 ? "129.41%" : "77.27%") : "100%",
                      transform: "translate(-50%,-50%) rotate(" + rotation + "deg)",
                    }}
                    className="dd-sheet"
                  >
                    <img alt={"Source notice " + doc.id} src={doc.preview} />
                    {span && (
                      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-label="Selected field evidence">
                        <polygon
                          points={span.bbox.join(" ")}
                          stroke="#08766e"
                          strokeWidth=".0027"
                          fill="#20bc98"
                          fillOpacity=".24"
                        />
                      </svg>
                    )}
                  </div>
                </div>
              </div>
              <div className="dd-bottom">
                <span>Page 1 of 1 · {doc.kind}</span>
                <span title={doc.sha256}>SHA-256 {doc.sha256.slice(0, 10)}</span>
              </div>
            </section>
            <section className="dd-fields">
              <div className="dd-bar">
                <b>Extracted fields</b>
                <Status state={doc.state} />
              </div>
              {v ? (
                <>
                  {fields.map((key) => {
                    const supported = Boolean(doc.proposal.evidence[key]);
                    return (
                      <button
                        key={key}
                        aria-pressed={key === selected}
                        className="dd-field"
                        onClick={() => select(key)}
                      >
                        <span>{labels[key]}</span>
                        <strong>{display(key, v[key])}</strong>
                        {supported ? (
                          <CheckCircle2 aria-label="Evidence found" size={14} />
                        ) : (
                          <AlertTriangle aria-label="Check evidence" size={15} />
                        )}
                      </button>
                    );
                  })}
                  <div className="dd-excerpt">
                    <p className="dd-kicker">
                      <Search size={12} />{" "}
                      {span
                        ? "Page " + span.page + " · " + (span.cellId || span.elementId)
                        : "Evidence unavailable"}
                    </p>
                    {span ? (
                      <p>
                        {span.content.slice(0, span.start)}
                        <mark>{span.content.slice(span.start, span.end)}</mark>
                        {span.content.slice(span.end)}
                      </p>
                    ) : (
                      <p>Check the original notice. This field cannot be accepted.</p>
                    )}
                  </div>
                  {doc.issues?.length > 0 && (
                    <div className="dd-warning">
                      {doc.issues.map((x) => (
                        <p key={x}>{x}</p>
                      ))}
                    </div>
                  )}
                  <div className="dd-decision">
                    {doc.claimSummary && (
                      <details>
                        <summary>Claim on file · {doc.claimSummary.claim_number}</summary>
                        <p>
                          {doc.claimSummary.payer_name} · {doc.claimSummary.service_date}
                        </p>
                        <p>
                          Billed ${doc.claimSummary.total_charged.toFixed(2)} · Expected denial $
                          {doc.claimSummary.expected_denied_amount.toFixed(2)}
                        </p>
                      </details>
                    )}
                    {doc.state === "ready" && (
                      <>
                        <p className="dd-label">
                          <ShieldCheck size={15} /> Exact claim match · {v.claimReference}
                        </p>
                        <label>
                          <input
                            type="checkbox"
                            checked={confirm}
                            onChange={(e) => setConfirm(e.target.checked)}
                          />{" "}
                          I checked the source and claim. Mark this claim denied.
                        </label>
                        <button
                          disabled={!confirm || busy}
                          onClick={() => act("accept")}
                          className="dd-btn dd-primary"
                        >
                          Accept into denial queue <ArrowRight size={15} />
                        </button>
                      </>
                    )}
                    {["review", "ready"].includes(doc.state) && (
                      <button disabled={busy} className="dd-subtle" onClick={() => act("dismiss")}>
                        Dismiss without changes
                      </button>
                    )}
                    {doc.state === "accepted" &&
                      (local ? (
                        <>
                          <p className="dd-label">
                            Queued locally · {v.claimReference} · {v.carc}
                          </p>
                          <button className="dd-btn" onClick={() => onDenial(doc.denialId)}>
                            Open denial <ChevronRight size={15} />
                          </button>
                        </>
                      ) : (
                        <a className="dd-btn" href={"/denials/" + encodeURIComponent(doc.denialId)}>
                          Open denial <ChevronRight size={15} />
                        </a>
                      ))}
                    {doc.state === "dismissed" && <p>Closed without changing the claim.</p>}
                  </div>
                </>
              ) : (
                <div className="dd-empty">
                  <ScanLine size={32} />
                  <h2>
                    {pending
                      ? "Reading document…"
                      : doc.state === "idle"
                        ? "Ready to process"
                        : "Review required"}
                  </h2>
                  {doc.state === "idle" ? (
                    <>
                      <p>
                        {doc.mode === "live"
                          ? "Submit this synthetic notice for approved Pulse processing."
                          : "Read the saved OCR lines and check each value against the claim. No provider call."}
                      </p>
                      <button disabled={busy} className="dd-btn dd-primary" onClick={() => act("advance")}>
                        Process document <ArrowRight size={16} />
                      </button>
                    </>
                  ) : pending ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <p>{doc.failure || "Job locked"}. Check the recorded job before any retry.</p>
                  )}
                </div>
              )}
              {doc.parseId && (
                <details>
                  <summary>Processing record</summary>
                  <p>
                    {doc.model} · {doc.version}
                  </p>
                  <p>{doc.parseId}</p>
                  <p>{doc.extractId}</p>
                  <p>
                    Credits ·{" "}
                    {doc.mode === "offline" ? "0 (offline)" : (doc.proposal?.credits ?? "Unavailable")}
                  </p>
                </details>
              )}
            </section>
          </>
        ) : (
          <div className="dd-empty">{busy ? "Loading inbox…" : "Select an assigned document."}</div>
        )}
      </div>
      <p className="dd-foot">
        Independent portfolio demonstration · Synthetic data only · No insurance submissions
      </p>
    </div>
  );
}
