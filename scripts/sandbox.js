// Synthetic, in-memory adapter for local tests and loopback demo only.
import { readFileSync } from "node:fs";
import claims from "../fixtures/v1/claims.json" with { type: "json" };
import catalog from "../fixtures/v1/catalog.json" with { type: "json" };
import { offlineClient } from "../src/lib/documents/offline.server.js";
export function seed(reviewer) {
  const payers = [...new Set(claims.map((c) => c.payer_name))].map((name, i) => ({
    id: "payer-" + i,
    name,
    contract_terms: { timely_filing_days: 90, appeal_window_days: 90 },
    timely_filing_days: 90,
    appeal_window_days: 90,
  }));
  return {
    Payer: payers,
    Claim: claims.map((c, i) => ({
      ...c,
      id: "claim-" + i,
      reviewer_id: reviewer,
      synthetic_dataset: "DD-SYN-1",
      payer_id: payers.find((p) => p.name === c.payer_name).id,
      patient_id: "SYNTHETIC-" + i,
      patient_name: "Fictional record " + (i + 1),
      provider_name: "Lantern Grove Demonstration Clinic",
      cpt_code: "99213",
      icd10_code: "Z00.00",
      clinical_evidence_quote:
        "Synthetic encounter " + (i + 1) + " records a documented assessment and follow-up plan.",
      total_allowed: c.total_charged - c.expected_denied_amount,
      billed_amount: c.total_charged,
      status: "submitted",
      claim_status: "SUBMITTED",
    })),
    DocumentJob: [...new Set(catalog.map((m) => m.sha256))].map((hash, i) => ({
      id: "slot-" + i,
      content_hash: hash,
      reviewer_id: reviewer,
      mode: "offline",
      state: "idle",
      revision: 0,
      busy: false,
    })),
    Denial: [],
    Appeal: [],
    ActivityLog: [],
  };
}

export function load(meta) {
  const file = (dir, ext) =>
    readFileSync(new URL("../fixtures/v1/" + dir + "/" + meta.id + "." + ext, import.meta.url));
  const bytes = file("pdf", "pdf");
  return {
    bytes,
    pdf: "data:application/pdf;base64," + bytes.toString("base64"),
    preview: "data:image/jpeg;base64," + file("preview", "jpg").toString("base64"),
    ocr: JSON.parse(file("ocr", "json")),
  };
}
export function sandbox() {
  const user = { id: "local-reviewer", role: "admin" };
  const rows = seed(user.id);
  const entities = {};
  for (const [key, items] of Object.entries(rows)) {
    const find = (q) =>
      items.filter((row) =>
        Object.entries(q).every(([name, value]) =>
          typeof value === "object" && value !== null && "$ne" in value
            ? row[name] !== value.$ne
            : row[name] === value,
        ),
      );
    entities[key] = {
      list: async () => structuredClone(items),
      filter: async (q, sort, limit) => structuredClone(find(q).slice(0, limit)),
      get: async (id) => structuredClone(items.find((x) => x.id === id)),
      create: async (data) => {
        const row = {
          ...structuredClone(data),
          id: crypto.randomUUID(),
          updated_date: new Date().toISOString(),
        };
        items.push(row);
        return structuredClone(row);
      },
      update: async (id, patch) => {
        const row = items.find((x) => x.id === id);
        Object.assign(row, structuredClone(patch), { updated_date: new Date().toISOString() });
        return structuredClone(row);
      },
      updateMany: async (q, op) => {
        const hits = find(q);
        for (const row of hits) Object.assign(row, structuredClone(op.$set));
        return { success: true, updated: hits.length };
      },
    };
  }
  const db = { entities };
  const context = { user, getBase44: () => ({ asServiceRole: db }) };
  const env = {
    mode: "offline",
    load,
    provider: (_meta, assets) => offlineClient(assets.ocr),
    today: () => "2026-12-14",
  };
  return { context, env, db, rows };
}
