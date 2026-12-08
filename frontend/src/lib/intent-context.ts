import type { Filters } from "@/types";

const productFilterKeys = [
  "search",
  "category",
  "min_price",
  "max_price",
  "in_stock",
  "is_active",
  "page",
  "page_size",
] as const;
const paymentFilterKeys = [
  "search",
  "status",
  "start_date",
  "end_date",
  "min_amount",
  "max_amount",
  "page",
  "page_size",
] as const;

export function productContextFilters(filters: Filters): Filters {
  return Object.fromEntries(
    productFilterKeys
      .filter((key) => filters[key] !== undefined && filters[key] !== "")
      .map((key) => [key, filters[key]]),
  ) as Filters;
}

export function productContextSorting(filters: Filters): { sort_by: string; sort_order: string } {
  return {
    sort_by: String(filters["sort_by"] || "name"),
    sort_order: String(filters["sort_order"] || "asc"),
  };
}

export function paymentContextFilters(filters: Filters): Filters {
  return Object.fromEntries(
    paymentFilterKeys
      .filter((key) => filters[key] !== undefined && filters[key] !== "")
      .map((key) => [key, filters[key]]),
  ) as Filters;
}

export function paymentContextSorting(filters: Filters): { sort_by: string; sort_order: string } {
  return {
    sort_by: String(filters["sort_by"] || "created_at"),
    sort_order: String(filters["sort_order"] || "desc"),
  };
}
