import type { User, Role, Product, Payment, Action, Run, Draft } from "@/types";
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const allPermissions = [
  "products.view",
  "products.create",
  "products.update",
  "products.delete",
  "payments.view",
  "payments.investigate",
  "reports.view",
  "reports.generate",
  "workflows.view",
  "workflows.execute",
  "workflows.approve",
  "audit.view",
];
export function demoUser(role: Role = "Admin"): User {
  return {
    id: uuid(role === "Admin" ? 1 : role === "Manager" ? 2 : 3),
    name: role === "Admin" ? "Alex Morgan" : role === "Manager" ? "Jordan Lee" : "Sam Taylor",
    email: `${role.toLowerCase()}@demo.webintentos.test`,
    is_active: true,
    roles: [role],
    permissions:
      role === "Admin"
        ? [...allPermissions]
        : role === "Manager"
          ? allPermissions.filter((p) => p !== "products.delete")
          : [
              "products.view",
              "payments.view",
              "payments.investigate",
              "workflows.view",
              "workflows.execute",
              "audit.view",
            ],
  };
}
export function fixtureProducts(): Product[] {
  const names = [
    "Studio Wireless Headphones",
    "Mechanical Keyboard Pro",
    "Portable SSD · 1 TB",
    "Everyday Canvas Backpack",
    "4K Desktop Monitor",
    "Precision Wireless Mouse",
    "USB-C Travel Hub",
    "Minimal Desk Lamp",
    "Smart Fitness Watch",
    "Noise-cancelling Earbuds",
    "Laptop Stand",
    "Compact Bluetooth Speaker",
  ];
  const prices = [
    "249.00",
    "129.00",
    "89.50",
    "64.00",
    "449.00",
    "59.00",
    "79.00",
    "45.00",
    "199.00",
    "149.00",
    "39.00",
    "89.00",
  ];
  return names.map((name, i) => ({
    id: uuid(100 + i),
    name,
    description: `Thoughtfully designed ${name.toLowerCase()} with dependable everyday performance.`,
    category: i === 3 ? "Accessories" : i === 7 || i === 10 ? "Workspace" : "Electronics",
    price: prices[i] || "0.00",
    rating: [4.8, 4.6, 4.7, 4.3][i % 4] || 4.5,
    stock_quantity: i === 4 ? 0 : 12 + i * 7,
    is_active: i !== 11,
    created_at: "2026-10-12T09:00:00Z",
    updated_at: "2026-11-28T10:00:00Z",
  }));
}
export function fixturePayments(): Payment[] {
  return Array.from({ length: 18 }, (_, i) => ({
    id: uuid(200 + i),
    payment_reference: `PAY-${1024 + i}`,
    order_id: uuid(300 + i),
    amount: ["1249.00", "449.00", "249.00", "1289.50", "79.00", "640.00"][i % 6] || "0.00",
    status:
      (["failed", "successful", "successful", "failed", "pending", "refunded"] as const)[i % 6] ||
      "pending",
    payment_method: i % 2 ? "UPI" : "Credit card",
    failure_reason:
      i % 6 === 0
        ? "Issuer declined the transaction"
        : i % 6 === 3
          ? "Payment gateway timed out"
          : null,
    created_at: `2026-11-${String(28 - Math.floor(i / 3)).padStart(2, "0")}T${String(9 + (i % 12)).padStart(2, "0")}:24:00Z`,
    updated_at: "2026-11-28T15:25:00Z",
  }));
}
export function fixtureActions(): Action[] {
  const definitions: [string, string, string][] = [
    ["products.search", "Find products by name, category, price or availability.", "products.view"],
    [
      "products.select_cheapest",
      "Select two lowest-priced products from search results.",
      "products.view",
    ],
    ["products.get_details", "Inspect a product and its current inventory.", "products.view"],
    [
      "products.compare",
      "Compare pricing, ratings and availability side by side.",
      "products.view",
    ],
    [
      "products.check_availability",
      "Check stock quantities for selected products.",
      "products.view",
    ],
    ["products.update", "Update selected product fields after approval.", "products.update"],
    ["payments.search", "Find payments by status, amount or date.", "payments.view"],
    [
      "payments.get_details",
      "Read payment details without changing the transaction.",
      "payments.view",
    ],
    ["payments.get_timeline", "Follow the chronological payment event history.", "payments.view"],
    [
      "payments.get_failure_context",
      "Investigate failure reasons and provider events.",
      "payments.investigate",
    ],
    ["reports.get_sales_data", "Read sales for an explicit UTC date range.", "reports.view"],
    ["reports.calculate_revenue", "Calculate revenue from successful payments.", "reports.view"],
    ["reports.generate_excel", "Create a downloadable sales Excel report.", "reports.generate"],
  ];
  return definitions.map(([name, description, required_permission]) => ({
    name,
    description,
    required_permission,
    risk: name === "products.update" ? "high" : name.includes("generate") ? "medium" : "low",
    requires_confirmation: name.includes("generate") || name === "products.update",
    idempotent: !name.includes("generate") && name !== "products.update",
    input_schema: {
      type: "object",
      properties: name.startsWith("reports.")
        ? {
            start_date: { type: "string", format: "date" },
            end_date: { type: "string", format: "date" },
          }
        : name === "products.update"
          ? {
              product_id: { type: "string", format: "uuid" },
              changes: { type: "object" },
              expected_updated_at: { type: "string", format: "date-time" },
            }
          : name.startsWith("payments.")
            ? { payment_reference: { type: "string" } }
            : {
                product_ids: {
                  type: "array",
                  items: { type: "string", format: "uuid" },
                  maxItems: 10,
                },
              },
    },
  }));
}
export function fixtureHistory(): { drafts: Draft[]; runs: Run[] } {
  const drafts: Draft[] = [
    {
      draft_id: uuid(500),
      workflow_name: "Investigate Payment Failure",
      requires_confirmation: false,
      approved: false,
      created_at: "2026-11-28T11:32:00Z",
      steps: [
        {
          key: "step_1",
          action_name: "payments.get_failure_context",
          inputs: { payment_reference: "PAY-1024" },
          depends_on: [],
        },
      ],
    },
    {
      draft_id: uuid(501),
      workflow_name: "Compare Selected Products",
      requires_confirmation: false,
      created_at: "2026-11-28T10:14:00Z",
      steps: [
        {
          key: "step_1",
          action_name: "products.compare",
          inputs: { product_ids: [uuid(100), uuid(101)] },
          depends_on: [],
        },
      ],
    },
    {
      draft_id: uuid(502),
      workflow_name: "Generate Sales Report",
      requires_confirmation: true,
      approved: false,
      created_at: "2026-11-28T09:05:00Z",
      steps: [
        {
          key: "step_1",
          action_name: "reports.get_sales_data",
          inputs: { start_date: "2026-10-01", end_date: "2026-10-31" },
          depends_on: [],
        },
        {
          key: "step_2",
          action_name: "reports.generate_excel",
          inputs: { start_date: "2026-10-01", end_date: "2026-10-31" },
          depends_on: ["step_1"],
        },
      ],
    },
  ];
  return {
    drafts,
    runs: drafts.slice(0, 2).map((d, i) => ({
      id: uuid(600 + i),
      draft_id: d.draft_id,
      user_id: uuid(1),
      status: "completed",
      started_at: d.created_at || "",
      completed_at: d.created_at || "",
      error_message: null,
      steps: d.steps.map((s) => ({
        action_name: s.action_name,
        input_json: s.inputs,
        output_json:
          i === 0
            ? {
                payment_reference: "PAY-1024",
                cause: "Issuer declined the transaction",
                event_code: "CARD_DECLINED",
                recommendation:
                  "Ask the customer to contact their issuing bank or use another payment method.",
              }
            : { products: fixtureProducts().slice(0, 2) },
        status: "completed",
        error_message: null,
        started_at: d.created_at || "",
        completed_at: d.created_at || "",
      })),
    })),
  };
}
