"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { relTime } from "@/lib/format";
import type { DeliberationSummary, Stats } from "@/lib/types";
import { Button, EmptyState, Eyebrow, StatusBadge } from "@/components/ui";

export default function Dashboard() {
  const router = useRouter();
  const [items, setItems] = useState<DeliberationSummary[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, s] = await Promise.all([api.listDeliberations(), api.stats()]);
      setItems(list);
      setStats(s);
      setError(null);
    } catch {
      setError("Cannot reach the Mesa backend. Is it running on :8000?");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  async function startDemo() {
    setStarting(true);
    try {
      const { deliberation_id } = await api.createDeliberation({});
      router.push(`/deliberations/${deliberation_id}`);
    } catch {
      setError("Failed to start a deliberation.");
      setStarting(false);
    }
  }

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-ink-800/60 px-8 py-12">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brass/5 blur-3xl" />
        <div className="relative max-w-3xl">
          <Eyebrow>Neutral deliberation layer for AI agents</Eyebrow>
          <h1 className="mt-4 font-display text-5xl leading-[1.05] tracking-tight text-ivory">
            When two agents negotiate,
            <br />
            <span className="text-brass">every move is on the record.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-ivory-dim">
            Mesa turns agent-to-agent negotiation into typed events that flow
            through real-time policy enforcement, human escalation with voice
            briefings, and a tamper-evident, signed audit trail.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={startDemo} disabled={starting}>
              {starting ? "Starting…" : "Start Demo Negotiation →"}
            </Button>
            <Link
              href="/documents"
              className="rounded-md border border-line px-4 py-2 text-sm text-ivory-dim transition-colors hover:border-ivory-dim/50 hover:text-ivory"
            >
              Ingest a policy document
            </Link>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-4">
        <StatCard label="Deliberations" value={stats?.deliberations} />
        <StatCard label="Typed events" value={stats?.events} />
        <StatCard label="Policy blocks" value={stats?.blocks} accent="block" />
        <StatCard label="Commitments" value={stats?.commitments} accent="pass" />
      </section>

      {error && (
        <div className="rounded-lg border border-block/40 bg-block-dim/30 px-4 py-3 font-mono text-sm text-block">
          {error}
        </div>
      )}

      {/* Deliberation list */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl text-ivory">Deliberations</h2>
          <span className="font-mono text-xs text-muted">
            {items.length} total
          </span>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 rounded-xl border border-line bg-ink-800/40 shimmer" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No deliberations yet"
            subtitle="Kick off a scripted negotiation to watch two agents deliberate under live policy enforcement."
          />
        ) : (
          <ul className="space-y-3">
            {items.map((d, i) => (
              <li key={d.id} className="animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
                <Link
                  href={`/deliberations/${d.id}`}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-line bg-ink-800/50 px-5 py-4 transition-all hover:border-brass/40 hover:bg-ink-700/50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg text-ivory">{d.title}</p>
                    <p className="mt-0.5 font-mono text-[0.7rem] text-muted">
                      {d.id} · updated {relTime(d.updated_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <StatusBadge status={d.status} />
                    <span className="text-muted transition-transform group-hover:translate-x-0.5">→</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value?: number;
  accent?: "pass" | "block";
}) {
  const color =
    accent === "pass" ? "text-pass" : accent === "block" ? "text-block" : "text-ivory";
  return (
    <div className="bg-ink-800 px-5 py-6">
      <p className="eyebrow">{label}</p>
      <p className={`mt-2 font-display text-4xl tabular-nums ${color}`}>
        {value ?? "—"}
      </p>
    </div>
  );
}
