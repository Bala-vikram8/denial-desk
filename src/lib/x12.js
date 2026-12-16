// Module 2A — deterministic X12 835 remittance parser.
// Pure string surgery over the EDI envelope: no model, no heuristics, no I/O.
// Same payload in, same claims out, every time.

const CARC_DESCRIPTION = {
  16: "Claim/service lacks information or has submission/billing error(s), including a missing prior authorization pointer.",
  27: "Expenses incurred after coverage terminated — the member was not eligible on the date of service.",
  29: "The time limit for filing has expired.",
  45: "Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement.",
  50: "Non-covered: the payer deems the service not a medical necessity.",
  97: "The benefit for this service is included in the payment/allowance for another service already adjudicated (NCCI bundling edit).",
  11: "The diagnosis is inconsistent with the procedure performed.",
  23: "Payment adjusted because the payer deems the information submitted does not support this many services.",
};

const ADJUSTMENT_GROUPS = ["CO", "PR", "OA", "PI", "CR"];

function ensure(ok, reason) {
  if (!ok) throw new Error("Unsupported or malformed 835: " + reason);
}

function num(value) {
  ensure(/^\d{1,11}(\.\d{1,2})?$/.test(value ?? ""), "amount");
  return Number(value);
}

function isoDate(raw) {
  ensure(/^\d{8}$/.test(raw ?? ""), "date");
  const date = raw.slice(0, 4) + "-" + raw.slice(4, 6) + "-" + raw.slice(6);
  ensure(Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), "calendar date");
  return date;
}

// Single transaction, claim-level adjustments only. Unsupported loops fail closed.
export function parseX12Remittance(rawEdiText) {
  const raw = String(rawEdiText ?? "")
    .replace(/\r/g, "")
    .trim();
  ensure(raw.startsWith("ISA") && raw.length <= 20000, "ISA or size");
  const elementSeparator = raw[3];
  const segmentTerminator = raw.includes("~") ? "~" : "\n";
  const segments = raw
    .split(segmentTerminator)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.split(elementSeparator));
  const [isa, gs, st] = segments;
  const [se, ge, iea] = segments.slice(-3);
  ensure(
    segments.length >= 9 &&
      isa.length === 17 &&
      isa[13] &&
      gs[0] === "GS" &&
      gs[1] === "HP" &&
      gs[6] &&
      st[0] === "ST" &&
      st[1] === "835" &&
      st[2] &&
      se[0] === "SE" &&
      se[1] === String(segments.length - 4) &&
      se[2] === st[2] &&
      ge[0] === "GE" &&
      ge[1] === "1" &&
      ge[2] === gs[6] &&
      iea[0] === "IEA" &&
      iea[1] === "1" &&
      iea[2] === isa[13],
    "transaction envelope or counts",
  );
  const claims = [];
  let current, payerName, trace, payment;
  for (const parts of segments.slice(3, -3)) {
    const [tag, code, value] = parts;
    switch (tag) {
      case "BPR":
        ensure(payment === undefined && !current, "payment");
        payment = num(value);
        break;
      case "TRN":
        ensure(!trace && value?.trim() && !current, "trace");
        trace = value.trim();
        break;
      case "N1":
        if (code === "PR") {
          ensure(!payerName && !current && value?.trim(), "payer");
          payerName = value.trim();
        } else ensure(code === "PE", "party");
        break;
      case "LX":
        current = null;
        break;
      case "CLP":
        ensure(
          payerName && trace && code?.trim() && ["1", "2", "3", "4", "19", "20", "21"].includes(value),
          "claim or reversal",
        );
        current = {
          claimId: code.trim(),
          statusCode: value,
          chargedAmount: num(parts[3]),
          paidAmount: num(parts[4]),
          patientResponsibility: parts[5] ? num(parts[5]) : 0,
          payerName,
          payerId: "",
          trace,
          patientName: "",
          serviceDate: "",
          receivedDate: "",
          adjustments: [],
          clpSegment: parts.join(elementSeparator),
        };
        ensure(!claims.some((c) => c.claimId === current.claimId), "repeated claim in transaction");
        claims.push(current);
        break;
      case "CAS":
        ensure(current && ADJUSTMENT_GROUPS.includes(code) && parts.length >= 4 && parts.length <= 20, "CAS");
        for (let i = 2; i < parts.length; i += 3) {
          const reasonCode = parts[i];
          ensure(
            /^[A-Z0-9]{1,5}$/.test(reasonCode) && (!parts[i + 2] || /^\d+(\.\d+)?$/.test(parts[i + 2])),
            "CAS tuple",
          );
          current.adjustments.push({
            groupCode: code,
            reasonCode,
            carc: code + "-" + reasonCode,
            amount: num(parts[i + 1]),
            description: CARC_DESCRIPTION[reasonCode] ?? "Payer adjustment",
          });
        }
        break;
      case "DTM": {
        const date = isoDate(value);
        if (code === "050" || code === "232") {
          const key = code === "050" ? "receivedDate" : "serviceDate";
          ensure(current && !current[key], "ambiguous date");
          current[key] = date;
        }
        break;
      }
      case "NM1":
        if (code === "QC") {
          ensure(current && !current.patientName, "patient loop");
          current.patientName = [parts[4], parts[3]].filter(Boolean).join(" ");
        }
        break;
      case "N3":
      case "N4":
      case "REF":
      case "PER":
      case "MIA":
      case "MOA":
      case "LQ":
        break;
      default:
        ensure(false, "segment outside supported claim-level profile");
    }
  }
  ensure(claims.length && payment !== undefined, "missing claim or payment");
  const cents = (n) => Math.round(n * 100);
  ensure(cents(payment) === claims.reduce((sum, c) => sum + cents(c.paidAmount), 0), "unbalanced payment");
  for (const c of claims) {
    ensure(
      cents(c.chargedAmount) ===
        cents(c.paidAmount) + c.adjustments.reduce((sum, a) => sum + cents(a.amount), 0),
      "unbalanced claim",
    );
  }
  const shaped = claims.map((c) => {
    const contractual = c.adjustments
      .filter((a) => a.groupCode === "CO")
      .reduce((sum, a) => sum + a.amount, 0);
    return {
      ...c,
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
    totalAdjusted:
      Math.round(shaped.reduce((s, c) => s + c.adjustments.reduce((t, a) => t + a.amount, 0), 0) * 100) / 100,
  };
}
