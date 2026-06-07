"use client";

import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "@/lib/api";

export function AudioPlayer({ src, label = "Voice briefing" }: { src: string; label?: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const onTime = () =>
      setProgress(a.duration ? (a.currentTime / a.duration) * 100 : 0);
    const onEnd = () => {
      setPlaying(false);
      setProgress(0);
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
    };
  }, []);

  function toggle() {
    const a = ref.current;
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      a.play().catch(() => {});
      setPlaying(true);
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-hitl/30 bg-hitl-dim/30 px-3 py-2.5">
      <button
        onClick={toggle}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hitl text-ink-900 transition-transform hover:scale-105"
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <rect x="2" y="1" width="3.5" height="12" rx="1" />
            <rect x="8.5" y="1" width="3.5" height="12" rx="1" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <path d="M3 1.5v11l9-5.5z" />
          </svg>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[0.62rem] uppercase tracking-wider text-hitl">
          {label}
        </p>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-700">
          <div
            className="h-full bg-hitl transition-[width] duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <audio ref={ref} src={mediaUrl(src)} preload="metadata" />
    </div>
  );
}
