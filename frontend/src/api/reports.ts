import { request } from "./client";
import type { Filters, List, Report, ReportHistory, SalesSummary, SalesTrendPoint } from "@/types";
export interface DateRange {
  start_date: string;
  end_date: string;
}
export const reportsApi = {
  summary: (query: DateRange) =>
    request<SalesSummary>("/reports/sales/summary", { query: { ...query } }),
  trends: (query: DateRange) =>
    request<SalesTrendPoint[]>("/reports/trends", { query: { ...query } }),
  export: (body: DateRange) => request<Report>("/reports/sales/export", { method: "POST", body }),
  history: (query: Filters = {}) => request<List<ReportHistory>>("/reports/history", { query }),
  download: (id: string) => request<Blob>(`/reports/${id}/download`, { blob: true }),
};
export async function downloadReport(id: string, name: string) {
  const blob = await reportsApi.download(id);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name.endsWith(".xlsx") ? name : `${name}.xlsx`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
