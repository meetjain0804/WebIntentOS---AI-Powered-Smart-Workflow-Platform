import { request } from "./client";
import type { AuditRecord, List, Filters } from "@/types";
export const auditApi = {
  list: (query: Filters = {}) => request<List<AuditRecord>>("/audit", { query }),
};
