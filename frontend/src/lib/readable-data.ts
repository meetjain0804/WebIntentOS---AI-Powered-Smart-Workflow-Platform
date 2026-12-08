const actionNames: Record<string, string> = {
  "products.search": "Search products",
  "products.view": "View products",
  "products.select_cheapest": "Select the lowest-priced products",
  "products.get_details": "View product details",
  "products.compare": "Compare products",
  "products.check_availability": "Check product availability",
  "products.create": "Create product",
  "products.update": "Update product",
  "products.delete": "Archive product",
  "payments.search": "Search payments",
  "payments.view": "View payments",
  "payments.investigate": "Investigate payments",
  "payments.get_details": "View payment details",
  "payments.get_timeline": "View transaction history",
  "payments.get_failure_context": "Investigate failed payment",
  "reports.get_sales_data": "Review sales data",
  "reports.view": "View reports",
  "reports.generate": "Generate reports",
  "reports.calculate_revenue": "Calculate revenue",
  "reports.generate_excel": "Create Excel report",
  "intent.plan": "Plan a workflow",
  "workflows.approve": "Approve workflow",
  "workflows.execute": "Execute workflow",
  "workflows.view": "View workflows",
  "audit.view": "View audit history",
  workflow_draft: "Workflow",
  workflow_run: "Workflow execution",
};

const hiddenFields = new Set([
  "id",
  "user_id",
  "draft_id",
  "run_id",
  "workflow_run_id",
  "correlation_id",
  "order_id",
  "product_id",
  "payment_id",
  "step_key",
  "step_number",
  "action_name",
  "intent_json",
  "plan_json",
  "input_json",
  "output_json",
  "input_refs",
  "resource_id",
  "expected_updated_at",
  "file_path",
  "simulated",
  "duration_ms",
  "metadata",
  "password_hash",
  "password",
  "access_token",
  "jwt_secret_key",
  "api_key",
  "event_code",
  "product_ids",
]);

export function isVisibleField(key: string): boolean {
  return !hiddenFields.has(key);
}

export function friendlyLabel(value: string): string {
  if (actionNames[value]) return actionNames[value];
  const words = value.replaceAll("_", " ").replaceAll(".", " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Details";
}

export function friendlyValue(value: unknown, key = ""): string {
  if (/password|secret|token|api_key/i.test(key)) return "Hidden";
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return new Intl.NumberFormat().format(value);
  if (typeof value !== "string") return "Details available";
  if (actionNames[value]) return actionNames[value];
  if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value)) return "Record available";
  if (
    (key.endsWith("_date") || key.endsWith("_at") || key === "timestamp") &&
    /^\d{4}-\d\d-\d\d/.test(value)
  ) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime()))
      return key.endsWith("_at") || key === "timestamp"
        ? date.toLocaleString()
        : date.toLocaleDateString();
  }
  if (key === "price" || key === "amount" || key.includes("revenue")) {
    const amount = Number(value);
    if (Number.isFinite(amount))
      return amount.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  }
  return value.replaceAll("_", " ");
}
