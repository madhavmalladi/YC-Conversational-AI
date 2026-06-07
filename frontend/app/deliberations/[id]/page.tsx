"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useDeliberationStream } from "@/lib/useDeliberationStream";
import type { Commitment, Status, Terms } from "@/lib/types";
import { EventItem } from "@/components/EventItem";
import { TermsTable } from "@/components/TermsCard";
import { Button, Eyebrow, StatusBadge } from "@/components/ui";

export default function DeliberationView() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const { events, connected } = useDeliberationStream(id);
  const [status, setStatus] = useState<Status>("NEGOTIATING");
  const [title, setTitle] = useState("Deliberation");
  const [currentTurn, setCurrentTurn] = useState<string>("requester");
  const [terms, setTerms] = useState<Terms | undefined>();
  const [commitment, setCommitment] = useState<Commitment | null>(null);
  const [busy, setBusy] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);

  const pollDetail = useCallback(async () => {
    try {
      const d = await api.getDeliberation(id);
      setStatus(d.deliberation.status);
      setTitle(d.deliberation.title);
      setCurrentTurn(d.deliberation.current_turn);
      setTerms(d.deliberation.context?.terms);
      setCommitment(d.commitment);
    } catch {
      /* ignore transient errors */
    }
  }, [id]);

  useEffect(() => {
    pollDetail();
    const t = setInterval(pollDetail, 2000);
    return () => clearInterval(t);
  }, [pollDetail]);

  // Auto-scroll the feed as events arrive.
  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [events.length]);

  // Party names from the opening event.
  const { requesterName, providerName } = useMemo(() => {
    const start = events.find((e) => e.type === "NEGOTIATION_STARTED");
    return {
      requesterName: start?.payload.requester ?? "Requester",
      providerName: start?.payload.provider ?? "Provider",
    };
  }, [events]);

  // An action is blocked if the very next event is POLICY_BLOCKED.
  const blockedSeqs = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < events.length - 1; i++) {
      if (events[i + 1].type === "POLICY_BLOCKED") set.add(events[i].seq);
    }
    return set;
  }, [events]);

  const terminal = status === "COMMITTED" || status === "TERMINATED";
  const awaiting = status === "AWAITING_HUMAN";

  async function run() {
    setBusy(true);
    try {
      await api.run(id, 8);
      await pollDetail();
    } finally {
      setBusy(false);
    }
  }
  async function step() {
    setBusy(true);
    try {
      await api.step(id);
      await pollDetail();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      {/* ── Main feed ──────────────────────────────────────────────── */}
      <div className="min-w-0">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <Link href="/" className="font-mono text-[0.66rem] text-muted hover:text-ivory-dim">
              ← Dashboard
            </Link>
            <h1 className="mt-1 truncate font-display text-3xl text-ivory">{title}</h1>
          </div>
          <StatusBadge status={status} large />
        </div>

        {/* Party headers */}
        <div className="mb-3 flex items-center justify-between px-1">
          <PartyTag name={requesterName} role="Requester" active={currentTurn === "requester" && !terminal} />
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-faint">⇄</span>
          <PartyTag name={providerName} role="Provider" align="right" active={currentTurn === "provider" && !terminal} />
        </div>

        <div
          ref={feedRef}
          className="panel max-h-[calc(100vh-260px)] min-h-[420px] space-y-3 overflow-y-auto rounded-xl p-4"
        >
          {events.length === 0 ? (
            <div className="flex h-full min-h-[380px] flex-col items-center justify-center gap-2 text-center">
              <div className="h-8 w-8 rounded-full border-2 border-line border-t-brass" style={{ animation: "spin 1s linear infinite" }} />
              <p className="font-mono text-xs text-muted">Connecting to event stream…</p>
            </div>
          ) : (
            events.map((e) => (
              <div key={e.id} className="animate-rise">
                <EventItem
                  event={e}
                  requesterName={requesterName}
                  providerName={providerName}
                  blocked={blockedSeqs.has(e.seq)}
                />
              </div>
            ))
          )}
        </div>
      </div>

      {/* ── Control rail ───────────────────────────────────────────── */}
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="panel rounded-xl p-5">
          <Eyebrow>Orchestrator</Eyebrow>
          <div className="mt-3 flex items-center gap-2">
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-pass live-dot" : "bg-muted"}`} />
            <span className="font-mono text-[0.7rem] text-muted">
              {connected ? "Live event stream connected" : "Stream offline"}
            </span>
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="primary" onClick={run} disabled={busy || terminal || awaiting} className="flex-1">
              {busy ? "Running…" : "Run ▸"}
            </Button>
            <Button onClick={step} disabled={busy || terminal || awaiting} title="Advance one agent turn">
              Step
            </Button>
          </div>
          {awaiting && (
            <Link
              href="/hitl"
              className="mt-3 block rounded-md bg-hitl px-3 py-2 text-center text-sm font-medium text-ink-900 transition-colors hover:bg-hitl/90"
            >
              Human decision required →
            </Link>
          )}
          {status === "COMMITTED" && commitment && (
            <Link
              href={`/commitments/${commitment.id}`}
              className="mt-3 block rounded-md border border-brass/50 px-3 py-2 text-center text-sm font-medium text-brass transition-colors hover:bg-brass/10"
            >
              View commitment →
            </Link>
          )}
          {status === "TERMINATED" && (
            <p className="mt-3 rounded-md border border-line bg-ink-700 px-3 py-2 text-center font-mono text-[0.7rem] text-muted">
              Negotiation terminated
            </p>
          )}
        </div>

        <div className="panel rounded-xl p-5">
          <Eyebrow>Terms on the table</Eyebrow>
          <div className="mt-3">
            {terms ? (
              <TermsTable terms={terms} />
            ) : (
              <p className="font-mono text-xs text-muted">No terms yet.</p>
            )}
          </div>
        </div>

        <div className="panel rounded-xl p-5">
          <Eyebrow>Pipeline</Eyebrow>
          <ul className="mt-3 space-y-2 font-mono text-[0.7rem] text-muted">
            <li><span className="text-system">Moss</span> retrieves context</li>
            <li><span className="text-ivory-dim">Minimax</span> proposes a typed action</li>
            <li><span className="text-pass">TrueFoundry</span> enforces policy</li>
            <li><span className="text-hitl">Qwen</span> briefs the human on block</li>
            <li><span className="text-brass">AWS</span> anchors the audit chain</li>
          </ul>
        </div>
      </aside>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function PartyTag({
  name,
  role,
  align = "left",
  active,
}: {
  name: string;
  role: string;
  align?: "left" | "right";
  active?: boolean;
}) {
  return (
    <div className={align === "right" ? "text-right" : ""}>
      <div className={`flex items-center gap-2 ${align === "right" ? "flex-row-reverse" : ""}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-brass live-dot" : "bg-line"}`} />
        <span className="font-display text-sm text-ivory">{name}</span>
      </div>
      <p className="mt-0.5 font-mono text-[0.6rem] uppercase tracking-wider text-faint">{role}</p>
    </div>
  );
}
