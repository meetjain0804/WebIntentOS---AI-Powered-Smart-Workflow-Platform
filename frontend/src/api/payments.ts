import { request } from "./client";
import type { Payment, PaymentEvent, List, Filters } from "@/types";
export const paymentsApi = {
  list: (query: Filters = {}) => request<List<Payment>>("/payments", { query }),
  get: (id: string) => request<Payment>(`/payments/${id}`),
  events: (id: string) => request<PaymentEvent[]>(`/payments/${id}/events`),
  failure: (id: string) => request<Record<string, unknown>>(`/payments/${id}/failure-context`),
};
