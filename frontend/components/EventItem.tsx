"use client";

import Link from "next/link";
import { useState } from "react";
import type { MesaEvent } from "@/lib/types";
import { prettyField, relTime } from "@/lib/format";
import { AudioPlayer } from "./AudioPlayer";
import { FieldChips, TermsTable } from "./TermsCard";
import { VerdictChip } from "./ui";

interface Props {
  event: MesaEvent;
  requesterName: string;
  providerName: string;
  blocked?: boolean; // action event was rejected by the policy engine
}

const ACTION_LABEL: Record<string, string> = {
  OFFER_MADE: "Offer",
  COUNTEROFFER_MADE: "Counter-offer",
  OFFER_ACCEPTED: "Accepted",
};

export function EventItem({ event, requesterName, providerName, blocked }: Props) {
  const t = event.type;

  if (t === "NEGOTIATION_STARTED") {
    return (
      <CenterMarker>
        <span className="text-brass">●</span> Negotiation opened —{" "}
        <span className="text-ivory">{event.payload.subject}</span>
        <div className="mt-1 text-muted">
          {event.payload.requester} ⇄ {event.payload.provider}
        </div>
      </CenterMarker>
    );
  }

  if (t === "CONTEXT_RETRIEVED") return <ContextLine event={event} />;

  if (t === "POLICY_BLOCKED") return <BlockedCard event={event} />;

  if (t === "HITL_TRIGGERED") return <HitlTriggeredCard event={event} />;

  if (t === "HITL_APPROVED" || t === "HITL_REJECTED") {
    const approved = t === "HITL_APPROVED";
    return (
      <CenterMarker tone={approved ? "pass" : "block"}>
        <span className="font-semibold">
          {approved ? "Human approved alternative" : "Human rejected — terminated"}
        </span>
        <div className="mt-1 text-muted">
          {event.payload.reviewer}
          {event.payload.note ? ` — “${event.payload.note}”` : ""}
          {event.payload.reason ? ` — ${event.payload.reason}` : ""}
        </div>
      </CenterMarker>
    );
  }

  if (t === "COMMITMENT_CREATED") return <CommitmentCard event={event} />;

  // Action events: OFFER / COUNTEROFFER / ACCEPT — party aligned.
  const isRequester = event.actor === "requester";
  const side = isRequester ? "items-start" : "items-end";
  const who = isRequester ? requesterName : providerName;
  return (
    <div className={`flex flex-col ${side}`}>
      <div className="max-w-[78%]">
        <div className={`mb-1 flex items-center gap-2 ${isRequester ? "" : "flex-row-reverse"}`}>
          <span className="font-mono text-[0.66rem] uppercase tracking-wider text-muted">{who}</span>
          <span className="text-faint">·</span>
          <span className="font-mono text-[0.62rem] text-faint">{relTime(event.created_at)}</span>
        </div>
        <div
          className={`rounded-xl border bg-ink-800/70 p-4 ${
            blocked ? "border-block/40" : "border-line"
          } ${isRequester ? "rounded-tl-sm" : "rounded-tr-sm"}`}
        >
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <span className="font-display text-base text-ivory">
              {ACTION_LABEL[t] ?? t}
            </span>
            <VerdictChip pass={!blocked} />
          </div>
          <TermsTable terms={event.payload.terms} />
          {event.payload.terms?.fields_requested && (
            <div className="mt-3">
              <FieldChips
                fields={event.payload.terms.fields_requested}
                forbidden={blocked ? ["diagnosis_code", "ssn", "mrn", "patient_name"] : []}
              />
            </div>
          )}
          {event.payload.reasoning && (
            <p className="mt-3 border-t border-line-soft pt-2.5 text-[0.8rem] italic leading-relaxed text-muted">
              “{event.payload.reasoning}”
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CenterMarker({
  children,
  tone = "system",
}: {
  children: React.ReactNode;
  tone?: "system" | "pass" | "block";
}) {
  const color =
    tone === "pass" ? "text-pass" : tone === "block" ? "text-block" : "text-muted";
  return (
    <div className="flex justify-center py-1">
      <div className={`max-w-lg text-center font-mono text-[0.72rem] leading-relaxed ${color}`}>
        {children}
      </div>
    </div>
  );
}

function ContextLine({ event }: { event: MesaEvent }) {
  const [open, setOpen] = useState(false);
  const p = event.payload;
  const counts = {
    policies: p.policies?.length ?? 0,
    terms: p.terms?.length ?? 0,
    precedents: p.precedents?.length ?? 0,
  };
  return (
    <div className="flex justify-center py-0.5">
      <button
        onClick={() => setOpen((o) => !o)}
        className="group w-full max-w-xl rounded-lg border border-system/25 bg-system-dim/20 px-3 py-2 text-left transition-colors hover:border-system/40"
      >
        <div className="flex items-center gap-2 font-mono text-[0.66rem] text-system">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="shrink-0">
            <circle cx="5" cy="5" r="3.4" stroke="currentColor" strokeWidth="1.3" />
            <line x1="7.6" y1="7.6" x2="10.5" y2="10.5" stroke="currentColor" strokeWidth="1.3" />
          </svg>
          Moss retrieved {counts.policies} policies · {counts.terms} terms ·{" "}
          {counts.precedents} precedents
          <span className="ml-auto text-faint transition-transform group-hover:text-system">
            {open ? "−" : "+"}
          </span>
        </div>
        {open && (
          <div className="mt-2.5 space-y-2 border-t border-system/20 pt-2.5">
            {p.policies?.map((it: { id: string; title?: string; code?: string; text?: string }) => (
              <RetrievedRow key={it.id} kind="policy" title={it.title ?? it.code ?? it.id} text={it.text} provenance={it.id} />
            ))}
            {p.precedents?.map((it: { id: string; text?: string }) => (
              <RetrievedRow key={it.id} kind="precedent" title="Precedent" text={it.text} provenance={it.id} />
            ))}
          </div>
        )}
      </button>
    </div>
  );
}

function RetrievedRow({
  kind,
  title,
  text,
  provenance,
}: {
  kind: string;
  title: string;
  text?: string;
  provenance: string;
}) {
  return (
    <div className="rounded bg-ink-800/60 px-2.5 py-1.5">
      <div className="flex items-center gap-2">
        <span className="rounded bg-system-dim px-1.5 py-0.5 font-mono text-[0.58rem] uppercase tracking-wider text-system">
          {kind}
        </span>
        <span className="text-[0.74rem] text-ivory-dim">{title}</span>
      </div>
      {text && <p className="mt-1 text-[0.72rem] leading-snug text-muted">{text}</p>}
      <p className="mt-1 font-mono text-[0.58rem] text-faint">{provenance}</p>
    </div>
  );
}

function BlockedCard({ event }: { event: MesaEvent }) {
  const p = event.payload;
  return (
    <div className="my-1 rounded-xl border border-block/50 bg-block-dim/30 p-5 pulse-block">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-block/20 text-block">
          ✕
        </span>
        <div>
          <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-block">
            Policy enforcement · blocked
          </p>
          <p className="font-display text-lg text-ivory">Action blocked by TrueFoundry</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ivory-dim">{p.reason}</p>
      <div className="mt-3 space-y-2">
        {p.triggered_policies?.map((pol: { code: string; title: string }) => (
          <div key={pol.code} className="rounded-lg border border-block/30 bg-ink-800/60 px-3 py-2">
            <p className="font-mono text-xs text-block">{pol.code}</p>
            <p className="text-[0.8rem] text-ivory-dim">{pol.title}</p>
          </div>
        ))}
      </div>
      {p.moss_provenance?.length > 0 && (
        <p className="mt-3 font-mono text-[0.62rem] text-faint">
          Source via Moss: {p.moss_provenance.join(", ")}
        </p>
      )}
    </div>
  );
}

function HitlTriggeredCard({ event }: { event: MesaEvent }) {
  const p = event.payload;
  return (
    <div className="my-1 rounded-xl border border-hitl/40 bg-hitl-dim/25 p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-hitl/20 text-hitl">
          ⚑
        </span>
        <div>
          <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-hitl">
            Human-in-the-loop · escalated
          </p>
          <p className="font-display text-lg text-ivory">Awaiting human decision</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ivory-dim">{p.summary}</p>
      {p.audio_url && (
        <div className="mt-3">
          <AudioPlayer src={p.audio_url} />
        </div>
      )}
      {p.alternative?.fields_requested && (
        <div className="mt-3">
          <p className="mb-1.5 font-mono text-[0.62rem] uppercase tracking-wider text-hitl">
            Suggested compliant alternative
          </p>
          <FieldChips fields={p.alternative.fields_requested} />
        </div>
      )}
      <Link
        href="/hitl"
        className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-hitl px-3.5 py-2 text-sm font-medium text-ink-900 transition-colors hover:bg-hitl/90"
      >
        Open in Approval Center →
      </Link>
    </div>
  );
}

function CommitmentCard({ event }: { event: MesaEvent }) {
  const p = event.payload;
  return (
    <div className="my-1 overflow-hidden rounded-xl border border-brass/40 bg-gradient-to-br from-brass-dim/30 to-ink-800/60 p-5">
      <div className="flex items-center gap-3">
        <div className="brass-seal flex h-9 w-9 items-center justify-center rounded-full text-ink-900">
          ✓
        </div>
        <div>
          <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-brass">
            Verifiable commitment
          </p>
          <p className="font-display text-lg text-ivory">Agreement committed &amp; signed</p>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <TermsTable terms={p.final_terms} />
        <div className="space-y-1.5 font-mono text-[0.66rem]">
          <p className="text-muted">
            Signature
            <span className="ml-2 break-all text-brass">{p.signature}</span>
          </p>
          <p className="text-muted">
            Stored at <span className="ml-1 text-ivory-dim">{p.s3_uri}</span>
          </p>
        </div>
      </div>
      <Link
        href={`/commitments/${p.commitment_id}`}
        className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-brass/50 px-3.5 py-2 text-sm font-medium text-brass transition-colors hover:bg-brass/10"
      >
        View commitment record →
      </Link>
    </div>
  );
}
