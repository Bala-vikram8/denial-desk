export const money = (value, { cents = false } = {}) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Number(value) || 0);

export const compactMoney = (value) => {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
  if (Math.abs(n) >= 1000) return `$${Math.round(n / 1000)}k`;
  return `$${Math.round(n)}`;
};

export const pct = (value) => `${Math.round(Number(value) || 0)}%`;

export const dateShort = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

export const dateLong = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export const dateTimeShort = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} · ${d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
};

export const daysUntil = (value) => {
  if (!value) return null;
  const target = new Date(value);
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - Date.now()) / 86400000);
};

export const monthKey = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
};

export const label = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());

// Claim.status is the strict adjudication enum; pipeline_stage carries prep.
export const claimStage = (claim) => claim?.pipeline_stage || claim?.status;

export const STATUS_TONE = {
  SUBMITTED: "purple",
  DENIED: "red",
  PAID: "green",
  WRITTEN_OFF: "gray",
  AWAITING_TRIAGE: "gray",
  IN_APPEAL: "amber",
  RESOLVED: "green",
  UNAPPEALABLE: "gray",
  PENDING_REVIEW: "amber",
  APPROVED: "green",
  intake: "gray",
  scrubbing: "amber",
  needs_fix: "red",
  ready: "blue",
  submitted: "purple",
  denied: "red",
  paid: "green",
  queued: "gray",
  triaged: "blue",
  drafting: "amber",
  review: "amber",
  overturned: "green",
  upheld: "red",
  written_off: "gray",
  draft: "gray",
  rejected: "red",
  approved: "blue",
  low: "green",
  medium: "amber",
  high: "red",
  easy: "green",
  hard: "red",
};

export const TONE_CLASS = {
  gray: "border-border bg-muted text-muted-foreground",
  blue: "border-sky-600/20 bg-sky-500/10 text-sky-800",
  amber: "border-amber-600/25 bg-amber-500/12 text-amber-800",
  red: "border-red-600/25 bg-red-500/10 text-red-800",
  green: "border-emerald-600/25 bg-emerald-500/10 text-emerald-800",
  purple: "border-indigo-600/20 bg-indigo-500/10 text-indigo-800",
};