// Module 2A — deterministic X12 835 remittance parser.
// Pure string surgery over the EDI envelope: no model, no heuristics, no I/O.
// Same payload in, same claims out, every time.

const CARC_DESCRIPTION = {
  "16": "Claim/service lacks information or has submission/billing error(s), including a missing prior authorization pointer.",
  "27": "Expenses incurred after coverage terminated — the member was not eligible on the date of service.",
  "29": "The time limit for filing has expired.",
  "45": "Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement.",
  "50": "Non-covered: the payer deems the service not a medical necessity.",
  "97": "The benefit for this service is included in the payment/allowance for another service already adjudicated (NCCI bundling edit).",
  "11": "The diagnosis is inconsistent with the procedure performed.",
  "23": "Payment adjusted because the payer deems the information submitted does not support this many services.",
};

const ADJUSTMENT_GROUPS = ["CO", "PR", "OA", "PI", "CR"];

const num = (value) => {
  const n = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

const isoDate = (ccyymmdd) => {
  const digits = String(ccyymmdd ?? "").replace(/\D/g, "");
  if (digits.length !== 8) return "";
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
};

const personName = (parts) =>
  [parts[4], parts[3]]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();

export function parseX12Remittance(rawEdiText) {
  const raw = String(rawEdiText ?? "").replace(/\r/g, "").trim();
  if (!raw) throw new Error("The remittance payload is empty.");

  const elementSeparator = raw.startsWith("ISA") ? raw[3] : "*";
  const segmentTerminator = raw.includes("~") ? "~" : "\n";
  const segments = raw
    .split(segmentTerminator)
    .map((s) => s.replace(/\n/g, "").trim())
    .filter(Boolean)
    .map((s) => s.split(elementSeparator));

  if (!segments.some((s) => s[0] === "ST" && s[1] === "835")) {
    throw new Error("This payload is not an X12 835 remittance — no ST*835 transaction set was found.");
  }

  const claims = [];
  let current = null;
  let payerName = "";
  let payerId = "";
  let patientName = "";
  let receivedDate = "";

  for (const parts of segments) {
    const tag = parts[0];

    if (tag === "N1" && parts[1] === "PR") {
      payerName = String(parts[2] ?? "").trim();
      continue;
    }
    if (tag === "N1" && parts[1] === "PE") continue;

    if (tag === "NM1" && parts[1] === "PR") {
      payerName = payerName || String(parts[3] ?? "").trim();
      continue;
    }
    if (tag === "NM1" && parts[1] === "QC") {
      patientName = personName(parts);
      if (current) current.patientName = current.patientName || patientName;
      continue;
    }

    if (tag === "DTM") {
      const qualifier = String(parts[1] ?? "");
      const value = isoDate(parts[2]);
      if (qualifier === "050") receivedDate = value || receivedDate;
      if (current && qualifier === "232" && !current.serviceDate) current.serviceDate = value;
      if (current && qualifier === "050" && !current.receivedDate) current.receivedDate = value;
      continue;
    }

    if (tag === "CLP") {
      current = {
        claimId: String(parts[1] ?? "").trim(),
        statusCode: String(parts[2] ?? "").trim(),
        chargedAmount: num(parts[3]),
        paidAmount: num(parts[4]),
        patientResponsibility: num(parts[5]),
        payerName: payerName,
        payerId,
        patientName,
        serviceDate: "",
        receivedDate: "",
        adjustments: [],
        clpSegment: parts.join(elementSeparator),
      };
      claims.push(current);
      continue;
    }

    if (tag === "CAS" && current) {
      let i = 1;
      while (i + 2 <= parts.length - 1) {
        const groupCode = String(parts[i] ?? "").trim().toUpperCase();
        if (!ADJUSTMENT_GROUPS.includes(groupCode)) break;
        const reasonCode = String(parts[i + 1] ?? "").trim();
        const amount = num(parts[i + 2]);
        current.adjustments.push({
          groupCode,
          reasonCode,
          carc: `${groupCode}-${reasonCode}`,
          amount,
          description: CARC_DESCRIPTION[reasonCode] ?? "Payer adjustment reported on this remittance.",
        });
        const nextQuantity = String(parts[i + 3] ?? "").trim();
        const afterQuantity = String(parts[i + 4] ?? "").trim().toUpperCase();
        i += nextQuantity && !ADJUSTMENT_GROUPS.includes(afterQuantity) ? 4 : 3;
      }
    }
  }

  if (!claims.length) throw new Error("The payload contains no CLP claim payment segments.");

  const shaped = claims.map((c) => {
    const contractual = c.adjustments
      .filter((a) => a.groupCode === "CO")
      .reduce((sum, a) => sum + a.amount, 0);
    return {
      ...c,
      payerName: c.payerName || payerName,
      patientName: c.patientName || patientName,
      receivedDate: c.receivedDate || receivedDate,
      contractualAdjustment: Math.round(contractual * 100) / 100,
      allowedAmount: Math.round((c.chargedAmount - contractual) * 100) / 100,
      carcCodes: Array.from(new Set(c.adjustments.map((a) => a.carc))),
    };
  });

  return {
    elementSeparator,
    segmentTerminator,
    segmentCount: segments.length,
    claims: shaped,
    totalCharged: Math.round(shaped.reduce((s, c) => s + c.chargedAmount, 0) * 100) / 100,
    totalPaid: Math.round(shaped.reduce((s, c) => s + c.paidAmount, 0) * 100) / 100,
    totalAdjusted: Math.round(
      shaped.reduce((s, c) => s + c.adjustments.reduce((t, a) => t + a.amount, 0), 0) * 100,
    ) / 100,
  };
}