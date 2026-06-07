import type {
  AuditChain,
  Commitment,
  DeliberationDetail,
  DeliberationSummary,
  DocumentRecord,
  HitlItem,
  Policy,
  Stats,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    http<{ status: string; real_integrations: Record<string, boolean> }>(
      "/api/health"
    ),
  stats: () => http<Stats>("/api/stats"),

  listDeliberations: () =>
    http<DeliberationSummary[]>("/api/deliberations"),
  getDeliberation: (id: string) =>
    http<DeliberationDetail>(`/api/deliberations/${id}`),
  createDeliberation: (body: Record<string, unknown> = {}) =>
    http<{ deliberation_id: string; status: string }>("/api/deliberations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  step: (id: string) =>
    http<{ events: unknown[]; status: string }>(
      `/api/deliberations/${id}/step`,
      { method: "POST" }
    ),
  run: (id: string, max_steps = 8) =>
    http<{ status: string }>(`/api/deliberations/${id}/run`, {
      method: "POST",
      body: JSON.stringify({ max_steps }),
    }),
  reset: () =>
    http<{ status: string }>("/api/deliberations/demo/reset", {
      method: "POST",
    }),

  hitlQueue: () => http<HitlItem[]>("/api/hitl/queue"),
  hitlDecision: (
    id: string,
    body: { approve: boolean; alternative?: unknown; reviewer?: string; note?: string }
  ) =>
    http<{ events: unknown[]; status: string }>(`/api/hitl/${id}/decision`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  commitment: (id: string) => http<Commitment>(`/api/commitments/${id}`),
  audit: (id: string) => http<AuditChain>(`/api/audit/${id}`),
  policies: () => http<Policy[]>("/api/policies"),
  documents: () => http<DocumentRecord[]>("/api/documents"),

  uploadFixture: async (fixture: string) => {
    const form = new FormData();
    form.append("fixture", fixture);
    const res = await fetch(`${API_BASE}/api/documents/upload`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },
  uploadFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/api/documents/upload`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },
};

export function mediaUrl(path: string): string {
  if (!path) return "";
  return path.startsWith("http") ? path : `${API_BASE}${path}`;
}
