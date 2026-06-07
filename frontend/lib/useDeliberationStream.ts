"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE } from "./api";
import type { MesaEvent } from "./types";

/**
 * Subscribe to a deliberation's SSE feed. The backend replays existing events
 * on connect, so we de-dupe by event id and stay in sync even on reconnect.
 */
export function useDeliberationStream(deliberationId: string | null) {
  const [events, setEvents] = useState<MesaEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const seen = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!deliberationId) return;
    seen.current = new Set();
    setEvents([]);

    const es = new EventSource(
      `${API_BASE}/api/deliberations/${deliberationId}/stream`
    );

    es.onopen = () => setConnected(true);
    es.onmessage = (e) => {
      try {
        const ev = JSON.parse(e.data) as MesaEvent;
        if (!ev?.id || seen.current.has(ev.id)) return;
        seen.current.add(ev.id);
        setEvents((prev) =>
          [...prev, ev].sort((a, b) => a.seq - b.seq)
        );
      } catch {
        /* keep-alive comment frames arrive as non-JSON; ignore */
      }
    };
    es.onerror = () => setConnected(false);

    return () => es.close();
  }, [deliberationId]);

  return { events, connected };
}
