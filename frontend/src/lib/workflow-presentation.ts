import type { WorkflowStep } from "@/types";
import { friendlyLabel, friendlyValue } from "@/lib/readable-data";

const inputLabels: Record<string, string> = {
  search: "Search",
  category: "Category",
  min_price: "Minimum price",
  max_price: "Maximum price",
  in_stock: "Availability",
  is_active: "Status",
  status: "Payment status",
  min_amount: "Minimum amount",
  max_amount: "Maximum amount",
  start_date: "From",
  end_date: "To",
  sort_by: "Sort by",
  sort_order: "Order",
  payment_reference: "Payment",
  count: "Products to select",
};

export function visibleStepInputs(step: WorkflowStep): { label: string; value: string }[] {
  return Object.entries(step.inputs)
    .filter(
      ([key, value]) => key in inputLabels && value !== null && value !== undefined && value !== "",
    )
    .map(([key, value]) => ({
      label: inputLabels[key]!,
      value:
        key === "in_stock"
          ? value
            ? "In stock"
            : "Out of stock"
          : ["min_price", "max_price", "min_amount", "max_amount"].includes(key) &&
              Number.isFinite(Number(value))
            ? Number(value).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : key === "is_active"
              ? value
                ? "Active"
                : "Inactive"
              : key === "sort_order"
                ? value === "asc"
                  ? "Ascending"
                  : "Descending"
                : friendlyValue(value, key),
    }));
}

export function stepTitle(step: WorkflowStep): string {
  const category = typeof step.inputs["category"] === "string" ? step.inputs["category"] : null;
  const payment =
    typeof step.inputs["payment_reference"] === "string" ? step.inputs["payment_reference"] : null;
  const titles: Record<string, string> = {
    "products.search": category ? `Find matching ${category} products` : "Find matching products",
    "products.select_cheapest": "Select the lowest-priced products",
    "products.compare": "Compare selected products",
    "products.get_details": "View product details",
    "products.check_availability": "Check product availability",
    "products.update": "Update product fields",
    "payments.search": "Find matching payments",
    "payments.get_details": payment ? `View payment ${payment}` : "View payment details",
    "payments.get_timeline": payment ? `Trace payment ${payment}` : "View transaction history",
    "payments.get_failure_context": payment
      ? `Investigate payment ${payment}`
      : "Investigate payment failure",
    "reports.get_sales_data": "Retrieve sales data",
    "reports.calculate_revenue": "Calculate revenue",
    "reports.generate_excel": "Create Excel sales report",
  };
  return titles[step.action_name] || friendlyLabel(step.action_name);
}

export function stepSummary(step: WorkflowStep): string {
  const values = visibleStepInputs(step);
  const relevant = values.filter(({ label }) => label !== "Order");
  if (relevant.length) return relevant.map(({ label, value }) => `${label}: ${value}`).join(" · ");
  if (step.action_name === "products.update") {
    const changes = step.inputs["changes"];
    if (changes && typeof changes === "object")
      return `Change ${Object.keys(changes).map(friendlyLabel).join(", ")}`;
  }
  if (step.input_refs && Object.keys(step.input_refs).length)
    return "Uses the verified results of an earlier step";
  const ids = step.inputs["product_ids"];
  if (Array.isArray(ids)) return `${ids.length} selected products`;
  return "Ready for review";
}
