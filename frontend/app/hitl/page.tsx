"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { relTime } from "@/lib/format";
import type { HitlItem } from "@/lib/types";
import { AudioPlayer } from "@/components/AudioPlayer";
import { TermsTable } from "@/components/TermsCard";
import { Button, EmptyState, Eyebrow } from "@/components/ui";

export default function HitlCenter() {
  const router = useRouter();
  const [queue, setQueue] = useState<HitlItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const q = await api.hitlQueue();
      setQueue(q);
      setSelected((cur) => cur ?? q[0]?.deliberation_id ?? null);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  const item = queue.find((q) => q.deliberation_id === selected) ?? null;

  async function decide(approve: boolean) {
    if (!item) return;
    setBusy(true);
    try {
      await api.hitlDecision(item.deliberation_id, {
        approve,
        alternative: approve ? item.alternative : null,
        note,
      });
      const target = item.deliberation_id;
      setNote("");
      setSelected(null);
      await refresh();
      router.push(`/deliberations/${target}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <Eyebrow>Human-in-the-loop</Eyebrow>
        <h1 className="mt-2 font-display text-3xl text-ivory">Approval Center</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          When the policy engine blocks an action, the reviewer gets a voice
          briefing and a compliant alternative — not a wall of JSON.
        </p>
      </div>

      {loading ? (
        <div className="h-64 rounded-xl border border-line bg-ink-800/40 shimmer" />
      ) : queue.length === 0 ? (
        <EmptyState
          title="No pending escalations"
          subtitle="When a negotiation hits a policy block, it will queue here for human review."
          action={{ href: "/", label: "Back to dashboard" }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          {/* Queue */}
          <ul className="space-y-2">
            {queue.map((q) => {
              const active = q.deliberation_id === selected;
              return (
                <li key={q.deliberation_id}>
                  <button
                    onClick={() => setSelected(q.deliberation_id)}
                    className={`w-full rounded-lg border px-4 py-3 text-left transition-all ${
                      active
                        ? "border-hitl/50 bg-hitl-dim/30"
                        : "border-line bg-ink-800/50 hover:border-ivory-dim/30"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-hitl live-dot" />
                      <span className="truncate font-display text-sm text-ivory">{q.title}</span>
                    </div>
                    <p className="mt-1 font-mono text-[0.62rem] text-muted">
                      {relTime(q.created_at)}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Detail */}
          {item && (
            <div className="panel animate-rise rounded-xl p-6" key={item.deliberation_id}>
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-hitl/20 text-hitl">⚑</span>
                <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-hitl">
                  Escalation · awaiting your decision
                </p>
              </div>

              <p className="mt-4 text-[15px] leading-relaxed text-ivory-dim">{item.summary}</p>

              {item.audio_url && (
                <div className="mt-4">
                  <AudioPlayer src={item.audio_url} label="Qwen voice briefing" />
                </div>
              )}

              {/* Diff: blocked vs. alternative */}
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <DiffCol tone="block" label="Blocked request" terms={item.blocked_terms} />
                <DiffCol tone="pass" label="Suggested alternative" terms={item.alternative} />
              </div>

              <div className="mt-6">
                <label className="eyebrow">Reviewer note (optional)</label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Approved with category-level aggregation only…"
                  className="mt-2 w-full resize-none rounded-lg border border-line bg-ink-900/60 px-3 py-2 font-mono text-sm text-ivory placeholder:text-faint focus:border-hitl/50 focus:outline-none"
                />
              </div>

              <div className="mt-4 flex gap-3">
                <Button variant="approve" onClick={() => decide(true)} disabled={busy} className="flex-1">
                  {busy ? "Submitting…" : "✓ Approve alternative"}
                </Button>
                <Button variant="danger" onClick={() => decide(false)} disabled={busy}>
                  ✕ Reject &amp; terminate
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DiffCol({
  tone,
  label,
  terms,
}: {
  tone: "block" | "pass";
  label: string;
  terms: HitlItem["alternative"];
}) {
  const border = tone === "block" ? "border-block/40" : "border-pass/40";
  const text = tone === "block" ? "text-block" : "text-pass";
  return (
    <div className={`rounded-lg border ${border} bg-ink-800/50 p-4`}>
      <p className={`mb-3 font-mono text-[0.62rem] uppercase tracking-wider ${text}`}>{label}</p>
      <TermsTable terms={terms} />
    </div>
  );
}
