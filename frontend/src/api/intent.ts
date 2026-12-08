import { request } from "./client";
import type { Plan, PlanInput } from "@/types";
export const intentApi = {
  plan: async (body: PlanInput): Promise<Plan> => {
    const response = await request<Plan>("/intent/plan", { method: "POST", body });
    if (response.status !== "ready") return response;
    return { ...response, workflow: { ...response.workflow, approved: false } };
  },
};
