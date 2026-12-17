import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { root } from "./sources.js";
import { mockModel, makeClient, checkTraces } from "./trace.js";
import { exercise } from "./scenarios.js";

const bin = resolve(
  root,
  "venv/lib/python3.12/site-packages/pgserver/pginstall/bin",
);
const python = resolve(root, "venv/bin/python");
const proxy = resolve(root, "proxy");
const local = "127.0.0.1";
const traceQuery =
  "SELECT COALESCE(json_agg(json_build_object(" +
  [
    "'run',run_id",
    "'responseId',response->>'id'",
    "'status',status_code",
    "'ms',latency_ms",
    "'input',messages->1->>'content'",
    "'content',response->'choices'->0->'message'->>'content'",
    "'redacted',redacted",
    "'scrubbed',messages::text LIKE '%[redacted email]%' AND messages::text NOT LIKE '%reviewer@example.invalid%'",
    "'evaluation',eval_status",
    "'score',relevance_score",
    "'judge',judge_model",
  ].join(",") +
  ")),'[]'::json) FROM traces";

async function waitFor(test, reason) {
  for (let i = 0; i < 150; i++) {
    const value = await test();
    if (value) return value;
    await sleep(100);
  }
  throw Error(reason);
}

export async function runStack(dir, clean) {
  const db = resolve(dir, "pg");
  const shared = {
    ...clean,
    PGHOST: dir,
    PGDATABASE: "postgres",
    PGUSER: "lab",
    DATABASE_URL:
      "dbname=postgres user=lab host='" + dir.replaceAll("'", "\\'") + "'",
    NO_PROXY: local,
  };
  const children = [];
  const launch = (cmd, args, env = shared, cwd = dir) => {
    const p = spawn(cmd, args, {
      cwd,
      env,
      stdio: ["ignore", "ignore", "pipe"],
    });
    p.stderr.resume();
    p.on("error", () => {
      p.failed = true;
    });
    children.push(p);
    return p;
  };
  const pg = (name, ...args) =>
    execFileSync(resolve(bin, name), args, {
      env: shared,
      cwd: dir,
      timeout: 20000,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  const sql = (...args) =>
    pg("psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", ...args);
  const serve = async (cwd, module, vars) => {
    const proc = launch(
      python,
      [
        "-m",
        "uvicorn",
        module + ":app",
        "--no-access-log",
        "--host",
        local,
        "--port",
        "0",
      ],
      { ...shared, ...vars },
      resolve(proxy, cwd),
    );
    let port;
    proc.stderr.on("data", (b) => {
      const found = /Uvicorn running on http:\/\/127\.0\.0\.1:(\d+)/.exec(
        b.toString(),
      );
      if (found) port = Number(found[1]);
    });
    return waitFor(() => {
      if (proc.failed || proc.exitCode !== null)
        throw Error("Local " + cwd + " failed to start");
      return port;
    }, "Local service timed out");
  };
  const key = () => randomBytes(32).toString("hex");
  const caller = key(),
    upstream = key();
  let mock;
  try {
    pg(
      "initdb",
      "-D",
      db,
      "--username=lab",
      "--auth-host=reject",
      "--auth-local=trust",
      "--encoding=UTF8",
      "--no-locale",
      "--no-sync",
    );
    launch(resolve(bin, "postgres"), ["-D", db, "-h", "", "-k", dir]);
    await waitFor(() => {
      try {
        return pg("pg_isready").includes("accepting connections");
      } catch {
        return false;
      }
    }, "Private database did not start");
    sql("-f", resolve(proxy, "sql/init.sql"));
    mock = await mockModel(upstream);
    const port = await serve("proxy", "main", {
      UPSTREAM_BASE: "http://" + local + ":" + mock.address().port,
      PROXY_API_KEY: caller,
      UPSTREAM_API_KEY: upstream,
      REDACT_TRACES: "1",
    });
    const judge = await serve("mock_upstream", "server", {});
    const worker = launch(
      python,
      ["eval_engine.py"],
      {
        ...shared,
        JUDGE_MODEL: "mock-judge",
        JUDGE_API_KEY: key(),
        JUDGE_BASE_URL: "http://" + local + ":" + judge + "/v1",
        EVAL_POLL_SECONDS: "0.1",
        REDACT_TRACES: "1",
      },
      resolve(proxy, "eval"),
    );
    const requests = [];
    const observations = await exercise(makeClient(port, caller, requests));
    const rows = await waitFor(() => {
      if (worker.exitCode !== null || worker.failed)
        throw Error("Evaluation worker stopped");
      const rows = JSON.parse(sql("-c", traceQuery));
      return (
        rows.length >= requests.length &&
        rows.every((r) => r.evaluation !== "pending") &&
        rows
      );
    }, "Incomplete proxy evaluation");
    return { observations, traces: checkTraces(requests, rows) };
  } finally {
    mock?.close();
    mock?.closeAllConnections();
    for (const p of children.reverse()) {
      if (p.exitCode !== null || p.signalCode !== null || p.failed) continue;
      const closed = once(p, "exit");
      p.kill("SIGTERM");
      const timer = setTimeout(() => p.kill("SIGKILL"), 3000);
      await closed;
      clearTimeout(timer);
    }
  }
}
