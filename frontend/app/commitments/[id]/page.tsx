"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, API_BASE } from "@/lib/api";
import { shortHash } from "@/lib/format";
import type { AuditChain, Commitment } from "@/lib/types";
import { TermsTable } from "@/components/TermsCard";
import { Eyebrow } from "@/components/ui";

export default function CommitmentViewer() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [rec, setRec] = useState<Commitment | null>(null);
  const [audit, setAudit] = useState<AuditChain | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.commitment(id).then(setRec).catch(() => setError("Commitment not found."));
  }, [id]);

  useEffect(() => {
    if (rec?.deliberation_id) api.audit(rec.deliberation_id).then(setAudit).catch(() => {});
  }, [rec?.deliberation_id]);

  if (error) {
    return <p className="font-mono text-sm text-block">{error}</p>;
  }
  if (!rec) {
    return <div className="h-64 rounded-xl border border-line bg-ink-800/40 shimmer" />;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/deliberations/${rec.deliberation_id}`} className="font-mono text-[0.66rem] text-muted hover:text-ivory-dim">
        ← Back to deliberation
      </Link>

      {/* Header with verified seal */}
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <Eyebrow>Verifiable commitment record</Eyebrow>
          <h1 className="mt-2 font-display text-3xl text-ivory">Agreement Committed</h1>
          <p className="mt-1 font-mono text-[0.66rem] text-muted">{rec.id}</p>
        </div>
        <VerifiedBadge verified={!!rec.verified} />
      </div>

      {/* Parties + terms */}
      <div className="panel mt-6 rounded-xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <Party label="Requester" org={rec.requester_org_id} />
          <span className="brass-seal flex h-8 w-8 items-center justify-center rounded-full text-ink-900">✓</span>
          <Party label="Provider" org={rec.provider_org_id} align="right" />
        </div>
        <div className="hairline" />
        <div className="mt-5">
          <p className="eyebrow mb-3">Final agreed terms</p>
          <TermsTable terms={rec.terms} />
        </div>
      </div>

      {/* Cryptographic proof */}
      <div className="panel mt-4 rounded-xl p-6">
        <p className="eyebrow">Proof</p>
        <dl className="mt-3 space-y-3 font-mono text-[0.72rem]">
          <Row label="Signature" value={rec.signature} accent="brass" />
          <Row label="Audit head hash" value={rec.event_hash} />
          <Row label="Storage" value={rec.s3_uri} />
        </dl>
        <div className="mt-4 flex gap-3">
          <a
            href={`${API_BASE}/api/commitments/${rec.id}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md border border-brass/50 px-3.5 py-2 text-sm font-medium text-brass transition-colors hover:bg-brass/10"
          >
            Download record (JSON)
          </a>
        </div>
      </div>

      {/* Audit chain */}
      {audit && (
        <div className="panel mt-4 rounded-xl p-6">
          <div className="flex items-center justify-between">
            <p className="eyebrow">Hash-chained audit trail</p>
            <span className={`font-mono text-[0.66rem] ${audit.verified ? "text-pass" : "text-block"}`}>
              {audit.verified ? "chain intact" : "TAMPERED"}
            </span>
          </div>
          <ol className="mt-4 space-y-1.5">
            {audit.chain.map((link) => (
              <li key={link.seq} className="flex items-center gap-3 rounded-md border border-line bg-ink-800/50 px-3 py-2">
                <span className="font-mono text-[0.62rem] text-faint">#{String(link.seq).padStart(2, "0")}</span>
                <span className="font-mono text-[0.62rem] text-muted">{shortHash(link.prev_hash)}</span>
                <span className="text-faint">→</span>
                <span className="font-mono text-[0.62rem] text-pass">{shortHash(link.hash)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function VerifiedBadge({ verified }: { verified: boolean }) {
  if (!verified)
    return (
      <span className="rounded-full border border-block/50 bg-block-dim/40 px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-block">
        Unverified
      </span>
    );
  return (
    <div className="flex items-center gap-2 rounded-full border border-brass/50 bg-brass-dim/40 px-3.5 py-1.5">
      <span className="brass-seal h-4 w-4 rounded-full" />
      <span className="font-mono text-xs uppercase tracking-[0.15em] text-brass">Verified</span>
    </div>
  );
}

function Party({ label, org, align = "left" }: { label: string; org: string; align?: "left" | "right" }) {
  return (
    <div className={align === "right" ? "text-right" : ""}>
      <p className="font-mono text-[0.6rem] uppercase tracking-wider text-faint">{label}</p>
      <p className="mt-0.5 font-display text-lg text-ivory">{org}</p>
    </div>
  );
}

function Row({ label, value, accent }: { label: string; value: string; accent?: "brass" }) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-start gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={`break-all ${accent === "brass" ? "text-brass" : "text-ivory-dim"}`}>{value}</dd>
    </div>
  );
}
