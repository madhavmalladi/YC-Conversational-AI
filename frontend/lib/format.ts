import type { Terms } from "./types";

export function fmtPrice(usd?: number): string {
  if (usd == null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(usd);
}

export function prettyField(f: string): string {
  return f
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function termsToRows(terms?: Terms): { label: string; value: string }[] {
  if (!terms) return [];
  const rows: { label: string; value: string }[] = [];
  if (terms.data_scope)
    rows.push({ label: "Data scope", value: prettyField(terms.data_scope) });
  if (terms.fields_requested)
    rows.push({
      label: "Fields",
      value: terms.fields_requested.map(prettyField).join(", "),
    });
  if (terms.duration_months != null)
    rows.push({ label: "Duration", value: `${terms.duration_months} months` });
  if (terms.price_usd != null)
    rows.push({ label: "Price", value: fmtPrice(terms.price_usd) });
  return rows;
}

export function relTime(iso: string): string {
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  const s = Math.round(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function shortHash(h: string, len = 10): string {
  if (!h) return "";
  const clean = h.replace(/^sha256:/, "");
  return clean.length > len ? `${clean.slice(0, len)}…${clean.slice(-4)}` : clean;
}
