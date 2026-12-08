import { request } from "./client";
import type { Draft, Run, List, Filters } from "@/types";
type BackendDraft = Omit<Draft, "draft_id" | "steps" | "approved"> & {
  id: string;
  plan_json: { steps: Draft["steps"] };
  approved_at: string | null;
};
export function toDraft(raw: BackendDraft | Draft): Draft {
  if (!("plan_json" in raw)) return raw;
  return {
    ...raw,
    draft_id: raw.id,
    steps: raw.plan_json.steps,
    approved: Boolean(raw.approved_at),
  };
}
export const workflowsApi = {
  drafts: async (query: Filters = {}) => {
    const response = await request<List<BackendDraft>>("/workflows/drafts", { query });
    return { ...response, items: response.items.map(toDraft) };
  },
  draft: async (id: string) => toDraft(await request<BackendDraft>(`/workflows/drafts/${id}`)),
  runs: (query: Filters = {}) => request<List<Run>>("/workflows/runs", { query }),
  run: (id: string) => request<Run>(`/workflows/runs/${id}`),
  approve: async (id: string) =>
    toDraft(
      await request<BackendDraft>(`/workflows/drafts/${id}/approve`, {
        method: "POST",
        body: { approved: true },
      }),
    ),
  reject: async (id: string, reason: string) =>
    toDraft(
      await request<BackendDraft>(`/workflows/drafts/${id}/reject`, {
        method: "POST",
        body: { reason },
      }),
    ),
  execute: (id: string) => request<Run>(`/workflows/drafts/${id}/execute`, { method: "POST" }),
  recovery: (id: string) =>
    request<{ eligible: boolean; reason: string }>(`/workflows/runs/${id}/recovery`),
  resume: (id: string) => request<Run>(`/workflows/runs/${id}/resume`, { method: "POST" }),
};
