import Link from "next/link";
import type { Status } from "@/lib/types";

const STATUS_STYLE: Record<Status, { label: string; cls: string; dot: string }> = {
  NEGOTIATING: { label: "Negotiating", cls: "text-system border-system/40 bg-system-dim/40", dot: "bg-system" },
  BLOCKED: { label: "Blocked", cls: "text-block border-block/40 bg-block-dim/40", dot: "bg-block" },
  AWAITING_HUMAN: { label: "Awaiting Human", cls: "text-hitl border-hitl/40 bg-hitl-dim/40", dot: "bg-hitl" },
  COMMITTED: { label: "Committed", cls: "text-pass border-pass/40 bg-pass-dim/40", dot: "bg-pass" },
  TERMINATED: { label: "Terminated", cls: "text-muted border-line bg-ink-700", dot: "bg-muted" },
};

export function StatusBadge({ status, large = false }: { status: Status; large?: boolean }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.NEGOTIATING;
  const animate = status === "NEGOTIATING" || status === "AWAITING_HUMAN";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border font-mono uppercase tracking-wider ${s.cls} ${
        large ? "px-3.5 py-1.5 text-xs" : "px-2.5 py-1 text-[0.62rem]"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${animate ? "live-dot" : ""}`} />
      {s.label}
    </span>
  );
}

export function VerdictChip({ pass }: { pass: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[0.62rem] uppercase tracking-wider ${
        pass
          ? "border-pass/40 bg-pass-dim/40 text-pass"
          : "border-block/40 bg-block-dim/40 text-block"
      }`}
    >
      {pass ? "✓ Pass" : "✕ Fail"}
    </span>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "approve";
};

export function Button({ variant = "ghost", className = "", ...props }: BtnProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]";
  const variants = {
    primary: "bg-brass text-ink-900 hover:bg-brass/90 shadow-[0_0_0_1px_var(--brass-dim)]",
    approve: "bg-pass text-ink-900 hover:bg-pass/90",
    danger: "border border-block/50 text-block hover:bg-block-dim/40",
    ghost: "border border-line text-ivory-dim hover:border-ivory-dim/50 hover:text-ivory",
  } as const;
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function Eyebrow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

export function EmptyState({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="panel flex flex-col items-center gap-3 rounded-xl px-8 py-16 text-center">
      <div className="brass-seal h-10 w-10 rounded-full opacity-40" />
      <h3 className="font-display text-xl text-ivory">{title}</h3>
      {subtitle && <p className="max-w-sm text-sm text-muted">{subtitle}</p>}
      {action && (
        <Link
          href={action.href}
          className="mt-2 rounded-md bg-brass px-4 py-2 text-sm font-medium text-ink-900 transition-colors hover:bg-brass/90"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
