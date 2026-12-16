import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import catalog from "../fixtures/v1/catalog.json" with { type: "json" };
import truth from "../fixtures/v1/truth.json" with { type: "json" };
import { sandbox } from "./sandbox.js";
import { documents } from "../src/lib/documents/workbench.server.js";

// Recompute OCR with the same frozen script in a scratch directory, one PDF
// per process. Verify byte equality to the saved OCR before using that replay.
const temp = mkdtempSync(join(tmpdir(), "dd-benchmark-"));
const { context, env } = sandbox(),
  results = [],
  seen = new Set();
try {
  for (const dir of ["scripts", "fixtures/v1/pdf", "fixtures/v1/ocr", "fixtures/v1/preview"])
    mkdirSync(join(temp, dir), { recursive: true });
  copyFileSync("scripts/read-scans.js", join(temp, "scripts/read-scans.mjs"));
  for (const meta of catalog) {
    if (seen.has(meta.sha256)) continue;
    seen.add(meta.sha256);
    const path = "fixtures/v1/pdf/" + meta.id + ".pdf";
    copyFileSync(path, join(temp, path));
    writeFileSync(join(temp, "fixtures/v1/catalog.json"), JSON.stringify([meta]));
    const start = performance.now();
    execFileSync(process.execPath, ["scripts/read-scans.mjs"], { cwd: temp, stdio: "pipe" });
    const ocr = "fixtures/v1/ocr/" + meta.id + ".json";
    assert.ok(readFileSync(ocr).equals(readFileSync(join(temp, ocr))), "OCR drift " + meta.id);
    let state;
    for (let revision = 0; revision < 3; revision++)
      state = (await documents(context, { id: meta.id, action: "advance", revision }, env)).state;
    const ms = Math.round(performance.now() - start);
    results.push({ id: meta.id, ms, state, split: truth.documents.find((d) => d.id === meta.id).split });
  }
  const summary = {};
  for (const split of ["development", "evaluation"]) {
    const ms = results
      .filter((r) => r.split === split)
      .map((r) => r.ms)
      .sort((a, b) => a - b);
    summary[split] = {
      n: ms.length,
      p50: ms[Math.ceil(ms.length * 0.5) - 1],
      p95: ms[Math.ceil(ms.length * 0.95) - 1],
    };
  }
  console.log(summary);
  if (process.argv.includes("--save"))
    writeFileSync("docs/ocr-timing.json", JSON.stringify({ summary, results }, null, 2) + "\n");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
