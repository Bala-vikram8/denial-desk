import { secrets } from "base44:runtime";
import { offlineClient } from "./offline.server.js";
import { pulseClient } from "./pulse.server.js";

// Server bundle only. No public storage URL and no user-selected bytes reach a provider.
const pdfs = import.meta.glob("../../../fixtures/v1/pdf/*.pdf", {
  query: "?inline",
  import: "default",
  eager: true,
});
const previews = import.meta.glob("../../../fixtures/v1/preview/*.jpg", {
  query: "?inline",
  import: "default",
  eager: true,
});
const scans = import.meta.glob("../../../fixtures/v1/ocr/*.json", { import: "default", eager: true });

// Requires a reviewed code change after explicit live authorization. Budget at standard
// effort is 2 credits per unique one-page document. No client switch or env-only opt-in.
const approvedHashes = new Set();
const approvedCredits = 0;
export const environment = {
  mode: approvedHashes.size ? "live" : "offline",
  load(meta) {
    const pdf = pdfs["../../../fixtures/v1/pdf/" + meta.id + ".pdf"];
    const preview = previews["../../../fixtures/v1/preview/" + meta.id + ".jpg"];
    const ocr = scans["../../../fixtures/v1/ocr/" + meta.id + ".json"];
    return { pdf, preview, ocr, bytes: Uint8Array.from(atob(pdf.split(",")[1]), (c) => c.charCodeAt(0)) };
  },
  provider(meta, assets) {
    if (!approvedHashes.size) return offlineClient(assets.ocr);
    if (!approvedHashes.has(meta.sha256) || approvedHashes.size * 2 > approvedCredits)
      throw Error("Live budget disabled");
    return pulseClient({ apiKey: secrets.get("PULSE_API_KEY") });
  },
};
