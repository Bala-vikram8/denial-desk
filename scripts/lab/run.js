import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { checkSources, root, sources } from "./sources.js";
import { runStack } from "./local-stack.js";
import { sandbox } from "../sandbox.js";
import { documents } from "../../src/lib/documents/workbench.server.js";

checkSources();
const dir = mkdtempSync(join(root, "run-"));
const clean = {
  PATH: process.env.PATH,
  HOME: dir,
  LANG: "C.UTF-8",
  PYTHONDONTWRITEBYTECODE: "1",
  PYTHON_DOTENV_DISABLED: "1",
};
const file = (name) => join(dir, name);

// Construct two artificial ledgers from development documents. Credits are fixed
// scenario inputs and are never inferred from a ground-truth denial amount.
async function ledger(id, credits) {
  const { context, env } = sandbox();
  let doc;
  for (let revision = 0; revision < 3; revision++)
    doc = await documents(context, { id, action: "advance", revision }, env);
  assert.equal(doc.state, "ready");
  return {
    id,
    entries: [doc.proposal.values.billedAmount, ...credits],
    expected: doc.proposal.values.deniedAmount,
  };
}

try {
  const { observations, traces } = await runStack(dir, clean);
  const ledgers = [
    await ledger("DD-001", ["-75.00"]),
    await ledger("DD-003", ["-50.00", "-25.00"]),
  ];
  writeFileSync(
    file("input.json"),
    JSON.stringify({
      observations,
      ledgers: ledgers.map(({ id, entries }) => ({ id, entries })),
    }),
  );
  execFileSync(
    process.execPath,
    [resolve("scripts/lab/native/experiment.js")],
    {
      cwd: dir,
      timeout: 90000,
      stdio: "inherit",
      env: {
        ...clean,
        PYTHON_BIN: resolve(root, "venv/bin/python"),
        PYTHONPATH: ["harness", "miro/backend", "miro/backend/scripts"]
          .map((p) => resolve(root, p))
          .join(":"),
      },
    },
  );
  const { harness, workshopCases } = JSON.parse(
    readFileSync(file("experiment.json"), "utf8"),
  );
  assert.equal(harness.totals.length, ledgers.length);
  for (const [i, row] of harness.totals.entries()) {
    const { id, expected } = ledgers[i];
    assert.equal(row.id, id);
    assert.equal(row.parallel, expected);
    assert.equal(row.sequential, expected);
    row.expected = expected;
  }
  const report = {
    version: 1,
    runDate: new Date().toISOString(),
    sources,
    corpusHash: createHash("sha256")
      .update(readFileSync("fixtures/v1/SHA256SUMS"))
      .digest("hex"),
    mode: "Synthetic development cases, isolated reviewer, mock model and judge, scripted roles and edits",
    traces,
    workshopCases,
    harness,
  };
  console.log(
    "Checked %d traces, %d scenarios and %d harness executions.",
    traces.length,
    workshopCases.length,
    harness.executions,
  );
  console.table(traces);
  console.table(harness.totals);
  if (process.argv.includes("--save"))
    writeFileSync(
      "docs/lab-results.json",
      JSON.stringify(report, null, 2) + "\n",
    );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
