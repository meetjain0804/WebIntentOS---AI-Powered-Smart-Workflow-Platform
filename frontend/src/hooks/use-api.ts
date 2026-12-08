import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { productsApi } from "@/api/products";
import { paymentsApi } from "@/api/payments";
import { workflowsApi } from "@/api/workflows";
import { actionsApi } from "@/api/actions";
import { auditApi } from "@/api/audit";
import { reportsApi, type DateRange } from "@/api/reports";
import { dashboardApi } from "@/api/dashboard";
import type { Filters } from "@/types";
export const queries = {
  dashboard: () =>
    queryOptions({ queryKey: ["dashboard"], queryFn: () => dashboardApi.summary(), retry: false }),
  products: (filters: Filters = {}) =>
    queryOptions({
      queryKey: ["products", filters],
      queryFn: () => productsApi.list(filters),
      retry: false,
    }),
  product: (id: string) =>
    queryOptions({ queryKey: ["product", id], queryFn: () => productsApi.get(id), retry: false }),
  productCategories: () =>
    queryOptions({
      queryKey: ["product-categories"],
      queryFn: () => productsApi.categories(),
      retry: false,
    }),
  payments: (filters: Filters = {}) =>
    queryOptions({
      queryKey: ["payments", filters],
      queryFn: () => paymentsApi.list(filters),
      retry: false,
    }),
  payment: (id: string) =>
    queryOptions({ queryKey: ["payment", id], queryFn: () => paymentsApi.get(id), retry: false }),
  events: (id: string) =>
    queryOptions({ queryKey: ["events", id], queryFn: () => paymentsApi.events(id), retry: false }),
  failure: (id: string) =>
    queryOptions({
      queryKey: ["failure", id],
      queryFn: () => paymentsApi.failure(id),
      retry: false,
    }),
  actions: () =>
    queryOptions({ queryKey: ["actions"], queryFn: () => actionsApi.list(), retry: false }),
  drafts: (filters: Filters = {}) =>
    queryOptions({
      queryKey: ["drafts", filters],
      queryFn: () => workflowsApi.drafts(filters),
      retry: false,
    }),
  draft: (id: string) =>
    queryOptions({ queryKey: ["draft", id], queryFn: () => workflowsApi.draft(id), retry: false }),
  runs: (filters: Filters = {}) =>
    queryOptions({
      queryKey: ["runs", filters],
      queryFn: () => workflowsApi.runs(filters),
      retry: false,
    }),
  run: (id: string) =>
    queryOptions({ queryKey: ["run", id], queryFn: () => workflowsApi.run(id), retry: false }),
  audit: (filters: Filters = {}) =>
    queryOptions({
      queryKey: ["audit", filters],
      queryFn: () => auditApi.list(filters),
      retry: false,
    }),
  summary: (range: DateRange) =>
    queryOptions({
      queryKey: ["summary", range],
      queryFn: () => reportsApi.summary(range),
      retry: false,
    }),
  reportHistory: (filters: Filters = {}) =>
    queryOptions({
      queryKey: ["report-history", filters],
      queryFn: () => reportsApi.history(filters),
      retry: false,
    }),
  trends: (range: DateRange) =>
    queryOptions({
      queryKey: ["trends", range],
      queryFn: () => reportsApi.trends(range),
      retry: false,
    }),
  recovery: (id: string) =>
    queryOptions({
      queryKey: ["recovery", id],
      queryFn: () => workflowsApi.recovery(id),
      retry: false,
    }),
};
export function useApiMutation<T, V>(
  operation: (value: V) => Promise<T>,
  invalidate: string[] = [],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: operation,
    retry: false,
    onSuccess: () => {
      invalidate.forEach((key) => {
        void client.invalidateQueries({ queryKey: [key] });
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });
}
