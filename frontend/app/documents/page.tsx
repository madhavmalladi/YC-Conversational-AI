"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { relTime } from "@/lib/format";
import type { DocumentRecord } from "@/lib/types";
import { Button, Eyebrow } from "@/components/ui";

interface Chunk { text: string; page: number; section: string }
const STEPS = ["Uploaded", "Extracted", "Indexed"] as const;

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [step, setStep] = useState(-1);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [activeName, setActiveName] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setDocs(await api.documents());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function ingest(runner: () => Promise<{ chunks: Chunk[]; chunk_count: number; name: string }>, name: string) {
    setActiveName(name);
    setChunks([]);
    // Animate the stepper while the (fast) backend call runs.
    setStep(0);
    await new Promise((r) => setTimeout(r, 450));
    setStep(1);
    const res = await runner();
    await new Promise((r) => setTimeout(r, 450));
    setStep(2);
    setChunks(res.chunks ?? []);
    await refresh();
  }

  return (
    <div>
      <div className="mb-6">
        <Eyebrow>Unsiloed → Moss ingestion</Eyebrow>
        <h1 className="mt-2 font-display text-3xl text-ivory">Policy Documents</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Agreements are extracted into structured chunks and indexed into Moss,
          becoming retrievable policy context for every agent action.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        {/* Uploader */}
        <div className="panel rounded-xl p-6">
          <div
            onClick={() => fileRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line py-10 text-center transition-colors hover:border-brass/40"
          >
            <div className="brass-seal h-9 w-9 rounded-lg opacity-50" />
            <p className="text-sm text-ivory-dim">Drop a PDF agreement, or click to select</p>
            <p className="font-mono text-[0.62rem] text-faint">PDF · processed via Unsiloed</p>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) ingest(() => api.uploadFile(f), f.name);
              }}
            />
          </div>

          <div className="my-5 flex items-center gap-3">
            <div className="hairline flex-1" />
            <span className="font-mono text-[0.62rem] uppercase tracking-wider text-faint">or use a sample</span>
            <div className="hairline flex-1" />
          </div>

          <div className="flex flex-wrap gap-3">
            <Button onClick={() => ingest(() => api.uploadFixture("dpa_v3"), "Data Processing Agreement v3.pdf")}>
              Data Processing Agreement
            </Button>
            <Button onClick={() => ingest(() => api.uploadFixture("license_v2"), "Master Data License v2.pdf")}>
              Master Data License
            </Button>
          </div>

          {/* Stepper */}
          {step >= 0 && (
            <div className="mt-6">
              <p className="mb-3 font-mono text-[0.7rem] text-muted">{activeName}</p>
              <div className="flex items-center">
                {STEPS.map((s, i) => (
                  <div key={s} className="flex flex-1 items-center last:flex-none">
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className={`flex h-7 w-7 items-center justify-center rounded-full border text-[0.7rem] transition-all ${
                          i < step
                            ? "border-pass bg-pass text-ink-900"
                            : i === step
                              ? "border-brass bg-brass/20 text-brass"
                              : "border-line text-faint"
                        }`}
                      >
                        {i < step ? "✓" : i + 1}
                      </div>
                      <span className={`font-mono text-[0.6rem] ${i <= step ? "text-ivory-dim" : "text-faint"}`}>
                        {s}
                      </span>
                    </div>
                    {i < STEPS.length - 1 && (
                      <div className={`mx-2 h-px flex-1 ${i < step ? "bg-pass" : "bg-line"}`} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extracted chunks */}
          {chunks.length > 0 && (
            <div className="mt-6 space-y-2">
              <p className="eyebrow">Extracted chunks</p>
              {chunks.map((c, i) => (
                <div key={i} className="animate-rise rounded-lg border border-line bg-ink-800/60 p-3" style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="mb-1 flex items-center gap-2 font-mono text-[0.6rem] text-system">
                    <span className="rounded bg-system-dim px-1.5 py-0.5">p.{c.page}</span>
                    {c.section}
                  </div>
                  <p className="text-[0.8rem] leading-relaxed text-ivory-dim">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Indexed library */}
        <div className="panel rounded-xl p-6">
          <p className="eyebrow">Indexed in Moss</p>
          <ul className="mt-4 space-y-2">
            {docs.length === 0 ? (
              <p className="font-mono text-xs text-muted">No documents indexed yet.</p>
            ) : (
              docs.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between rounded-lg border border-line bg-ink-800/50 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ivory">{d.name}</p>
                    <p className="font-mono text-[0.62rem] text-muted">
                      {d.id} · {relTime(d.created_at)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-pass/40 bg-pass-dim/40 px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-wider text-pass">
                    {d.status}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
