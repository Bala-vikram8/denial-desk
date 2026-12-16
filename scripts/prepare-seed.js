// Generate import data locally. Never connects to the platform.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { seed } from "./sandbox.js";
const path = ".synthetic-seed/";
mkdirSync(path, { recursive: true, mode: 0o700 });
const save = (name, rows) =>
  writeFileSync(path + name + ".json", JSON.stringify(rows, null, 2) + "\n", { mode: 0o600 });
const strip = (rows) => rows.map(({ id: _id, ...rest }) => rest);
if (!process.argv[2]) {
  const { Payer } = seed("");
  save("payers", strip(Payer));
  save("mapping.example", { reviewerId: "", payerIds: Object.fromEntries(Payer.map((p) => [p.name, ""])) });
  console.log("Wrote local payer rows and mapping.example.json in " + path);
} else {
  const { reviewerId, payerIds } = JSON.parse(readFileSync(process.argv[2]));
  const { Claim, DocumentJob, Payer } = seed(reviewerId);
  const ids = Payer.map((p) => payerIds[p.name]);
  if (
    ![reviewerId, ...ids].every((id) => typeof id === "string" && /^[\w-]{1,128}$/.test(id)) ||
    new Set(ids).size !== 4
  )
    throw Error("Supply one reviewer ID and four distinct payer IDs.");
  save(
    "claims",
    strip(Claim).map((c) => ({ ...c, payer_id: payerIds[c.payer_name] })),
  );
  save("slots", strip(DocumentJob));
  console.log("Generated local synthetic claim and offline slot rows. No records were sent.");
}
