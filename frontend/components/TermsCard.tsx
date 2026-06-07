import { prettyField, termsToRows } from "@/lib/format";
import type { Terms } from "@/lib/types";

export function TermsTable({
  terms,
  highlight,
}: {
  terms?: Terms;
  highlight?: string[];
}) {
  const rows = termsToRows(terms);
  if (rows.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 font-mono text-[0.78rem]">
      {rows.map((r) => (
        <div key={r.label} className="contents">
          <dt className="text-muted">{r.label}</dt>
          <dd className="text-ivory">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Renders requested fields as chips, flagging any that are forbidden. */
export function FieldChips({
  fields,
  forbidden = [],
}: {
  fields?: string[];
  forbidden?: string[];
}) {
  if (!fields?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {fields.map((f) => {
        const bad = forbidden.includes(f);
        return (
          <span
            key={f}
            className={`rounded border px-1.5 py-0.5 font-mono text-[0.66rem] ${
              bad
                ? "border-block/50 bg-block-dim/50 text-block"
                : "border-line bg-ink-700 text-ivory-dim"
            }`}
          >
            {bad && "⚠ "}
            {prettyField(f)}
          </span>
        );
      })}
    </div>
  );
}
