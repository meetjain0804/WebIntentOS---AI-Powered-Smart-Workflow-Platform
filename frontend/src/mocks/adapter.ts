import { ApiError } from "@/api/client";
import { validPassword } from "@/lib/workflow-rules";
import type {
  Role,
  User,
  Product,
  Payment,
  Draft,
  Run,
  Report,
  Filters,
  PlanInput,
  Plan,
  List,
  AuditRecord,
} from "@/types";
import {
  demoUser,
  fixtureProducts,
  fixturePayments,
  fixtureActions,
  fixtureHistory,
  uuid,
} from "./fixtures";
interface State {
  user: User;
  products: Product[];
  payments: Payment[];
  drafts: Draft[];
  runs: Run[];
  reports: Report[];
  audit: AuditRecord[];
  counter: number;
  failedDrafts: Set<string>;
  registered: Map<string, User>;
  reportRanges: Map<string, { start_date: string; end_date: string }>;
}
let state: State | undefined;
function store(): State {
  if (!state) {
    const history = fixtureHistory();
    state = {
      user: demoUser(),
      products: fixtureProducts(),
      payments: fixturePayments(),
      ...history,
      reports: [],
      audit: history.runs.map((r, i) => ({
        id: uuid(700 + i),
        action_name: r.steps[0]?.action_name || "",
        status: r.status,
        resource_type: "workflow_run",
        resource_id: r.id,
        user_id: r.user_id,
        workflow_run_id: r.id,
        created_at: r.started_at,
        details: { draft_id: r.draft_id, simulated: true },
        before_state: null,
        after_state: { status: r.status },
      })),
      counter: 1000,
      failedDrafts: new Set(),
      registered: new Map(),
      reportRanges: new Map(),
    };
  }
  return state!;
}
export function resetDemo() {
  state = undefined;
}
export function switchDemoRole(role: Role) {
  store().user = demoUser(role);
  return store().user;
}
function requirePermission(permission: string) {
  if (!store().user.permissions.includes(permission))
    throw new ApiError(403, "http_403", `Missing permission: ${permission}`);
}
function list<T>(items: T[], query: Filters = {}): List<T> {
  const page = Math.max(1, Number(query["page"] || 1));
  const page_size = Math.max(1, Number(query["page_size"] || 20));
  return {
    items: items.slice((page - 1) * page_size, page * page_size),
    total: items.length,
    page,
    page_size,
  };
}
function unavailable(): never {
  throw new ApiError(404, "http_404", "This resource is no longer available.");
}
function now(): string {
  return new Date(Date.UTC(2026, 10, 29, 11, 20, store().counter % 60)).toISOString();
}
function sort<T extends object>(items: T[], query: Filters): T[] {
  const key = String(query["sort_by"] || "created_at");
  const dir = query["sort_order"] === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const x = (a as Record<string, unknown>)[key];
    const y = (b as Record<string, unknown>)[key];
    return (
      dir *
      (["amount", "price", "rating", "stock_quantity"].includes(key)
        ? Number(x) - Number(y)
        : String(x).localeCompare(String(y)))
    );
  });
}
function summary(query: Filters) {
  const payments = store().payments.filter(
    (p) =>
      p.created_at.slice(0, 10) >= String(query["start_date"]) &&
      p.created_at.slice(0, 10) <= String(query["end_date"]),
  );
  const success = payments.filter((p) => p.status === "successful");
  const cents = success.reduce((sum, p) => sum + Math.round(Number(p.amount) * 100), 0);
  return {
    total_revenue: (cents / 100).toFixed(2),
    total_orders: payments.length,
    successful_payments: success.length,
    failed_payments: payments.filter((p) => p.status === "failed").length,
    average_order_value: (success.length ? cents / 100 / success.length : 0).toFixed(2),
  };
}
function createReport(body: { start_date: string; end_date: string }): Report {
  const report = {
    id: uuid(store().counter++),
    user_id: store().user.id,
    report_name: `Sales ${body.start_date} to ${body.end_date}`,
    report_type: "sales_excel",
    created_at: now(),
    start_date: body.start_date,
    end_date: body.end_date,
  };
  store().reports.unshift(report);
  store().reportRanges.set(report.id, body);
  return report;
}
export async function mockRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; query?: Filters; blob?: boolean } = {},
): Promise<T> {
  await new Promise((resolve) =>
    setTimeout(resolve, path === "/intent/plan" ? 850 : path.endsWith("/execute") ? 1000 : 180),
  );
  return handle(path, options) as Promise<T>;
}
async function handle(
  path: string,
  options: { method?: string; body?: unknown; query?: Filters; blob?: boolean },
): Promise<unknown> {
  const s = store();
  const q = options.query || {};
  const method = options.method || "GET";
  const body = (options.body || {}) as Record<string, unknown>;
  const parts = path.split("/").filter(Boolean);
  const id = parts[1];
  if (path === "/auth/login") {
    const email = String(body["email"] || "").toLowerCase();
    const role: Role = email.startsWith("support")
      ? "Support"
      : email.startsWith("manager")
        ? "Manager"
        : "Admin";
    s.user = s.registered.get(email) || demoUser(role);
    return {
      access_token: `simulated-${role.toLowerCase()}-session`,
      token_type: "bearer",
      expires_in: 1800,
      expires_at: "2099-01-01T00:00:00Z",
    };
  }
  if (path === "/auth/register") {
    if (!validPassword(String(body["password"])))
      throw new ApiError(
        422,
        "http_422",
        "Password must contain 12–128 characters, letters and digits.",
      );
    s.user = { ...demoUser("Support"), name: String(body["name"]), email: String(body["email"]) };
    s.registered.set(s.user.email.toLowerCase(), s.user);
    return s.user;
  }
  if (path === "/auth/me") return s.user;
  if (path === "/dashboard/summary") {
    const can = (permission: string) => s.user.permissions.includes(permission);
    const ownRuns = s.user.roles.includes("Admin")
      ? s.runs
      : s.runs.filter((run) => run.user_id === s.user.id);
    const ownDrafts = s.user.roles.includes("Admin")
      ? s.drafts
      : s.drafts.filter((draft) => draft.user_id === undefined || draft.user_id === s.user.id);
    const pending = ownDrafts.filter(
      (draft) =>
        draft.requires_confirmation &&
        !draft.approved &&
        draft.status !== "rejected" &&
        !ownRuns.some((run) => run.draft_id === draft.draft_id),
    );
    const active = s.products.filter((product) => product.is_active);
    const success = s.payments.filter((payment) => payment.status === "successful");
    const ownReports = s.user.roles.includes("Admin")
      ? s.reports
      : s.reports.filter((report) => report.user_id === s.user.id);
    return {
      products: can("products.view")
        ? {
            total: s.products.length,
            active: active.length,
            inactive: s.products.length - active.length,
            in_stock: active.filter((product) => product.stock_quantity > 0).length,
            out_of_stock: active.filter((product) => product.stock_quantity === 0).length,
          }
        : null,
      payments: can("payments.view")
        ? {
            total: s.payments.length,
            successful: success.length,
            failed: s.payments.filter((payment) => payment.status === "failed").length,
            pending: s.payments.filter((payment) => payment.status === "pending").length,
            refunded: s.payments.filter((payment) => payment.status === "refunded").length,
            total_amount: s.payments
              .reduce((sum, payment) => sum + Number(payment.amount), 0)
              .toFixed(2),
            successful_amount: success
              .reduce((sum, payment) => sum + Number(payment.amount), 0)
              .toFixed(2),
          }
        : null,
      workflows: can("workflows.view")
        ? {
            total_runs: ownRuns.length,
            failed_runs: ownRuns.filter((run) => run.status === "failed").length,
            completed_runs: ownRuns.filter((run) => run.status === "completed").length,
            running_runs: ownRuns.filter((run) => run.status === "running").length,
            pending_approvals: pending.length,
          }
        : null,
      recent_payment_failures: can("payments.view")
        ? s.payments
            .filter((payment) => payment.status === "failed")
            .slice(0, 5)
            .map((payment) => ({
              id: payment.id,
              payment_reference: payment.payment_reference,
              amount: payment.amount,
              created_at: payment.created_at,
            }))
        : [],
      recent_runs: can("workflows.view")
        ? ownRuns.slice(0, 5).map((run) => ({
            id: run.id,
            draft_id: run.draft_id,
            workflow_name: run.workflow_name || "Workflow",
            status: run.status,
            started_at: run.started_at,
          }))
        : [],
      recent_reports: can("reports.view")
        ? ownReports.slice(0, 5).map((report) => ({
            id: report.id,
            report_name: report.report_name,
            created_at: report.created_at,
            created_by: s.user.name,
          }))
        : [],
      pending_drafts: can("workflows.view")
        ? pending.slice(0, 5).map((draft) => ({
            id: draft.draft_id,
            workflow_name: draft.workflow_name,
            created_at: draft.created_at,
          }))
        : [],
    };
  }
  if (path === "/actions")
    return fixtureActions().filter((a) => s.user.permissions.includes(a.required_permission));
  if (parts[0] === "products") {
    requirePermission(
      method === "POST"
        ? "products.create"
        : method === "PATCH"
          ? "products.update"
          : method === "DELETE"
            ? "products.delete"
            : "products.view",
    );
    if (path === "/products/categories")
      return [
        ...new Set(
          s.products.map((product) => product.category).filter((category) => category.trim()),
        ),
      ].sort();
    if (method === "POST") {
      const product = {
        ...body,
        id: uuid(s.counter++),
        created_at: now(),
        updated_at: now(),
      } as unknown as Product;
      s.products.unshift(product);
      return product;
    }
    if (id) {
      const product = s.products.find((p) => p.id === id);
      if (!product) return unavailable();
      if (method === "PATCH") Object.assign(product, body, { updated_at: now() });
      if (method === "DELETE") {
        product.is_active = false;
        product.updated_at = now();
        return undefined;
      }
      return product;
    }
    let items = s.products.filter(
      (p) =>
        (!q["search"] || p.name.toLowerCase().includes(String(q["search"]).toLowerCase())) &&
        (!q["category"] || p.category === q["category"]) &&
        (q["min_price"] === undefined || Number(p.price) >= Number(q["min_price"])) &&
        (q["max_price"] === undefined || Number(p.price) <= Number(q["max_price"])) &&
        (q["in_stock"] === undefined ||
          p.stock_quantity > 0 === (String(q["in_stock"]) === "true")) &&
        (q["is_active"] === undefined || p.is_active === (String(q["is_active"]) === "true")),
    );
    items = sort(items, q);
    return list(items, q);
  }
  if (parts[0] === "payments") {
    requirePermission(parts[2] === "failure-context" ? "payments.investigate" : "payments.view");
    if (id) {
      const p = s.payments.find((p) => p.id === id);
      if (!p) return unavailable();
      if (parts[2] === "events")
        return [
          {
            id: uuid(800),
            payment_id: id,
            event_type: "payment_created",
            event_code: "CREATED",
            message: "Payment initiated by customer.",
            created_at: p.created_at,
          },
          {
            id: uuid(801),
            payment_id: id,
            event_type: "provider_response",
            event_code: p.status === "failed" ? "CARD_DECLINED" : "PROVIDER_ACCEPTED",
            message: p.failure_reason || "Payment provider accepted the transaction.",
            created_at: p.updated_at,
          },
        ];
      if (parts[2] === "failure-context")
        return {
          payment_reference: p.payment_reference,
          failure_reason: p.failure_reason,
          provider_code: p.failure_reason ? "CARD_DECLINED" : null,
          recommendation: p.failure_reason
            ? "Ask the customer to contact their issuing bank or use another payment method."
            : "No failure was recorded for this payment.",
        };
      return p;
    }
    const items = s.payments.filter(
      (p) =>
        (!q["search"] ||
          p.payment_reference.toLowerCase().includes(String(q["search"]).toLowerCase())) &&
        (!q["status"] || p.status === q["status"]) &&
        (!q["start_date"] || p.created_at.slice(0, 10) >= String(q["start_date"])) &&
        (!q["end_date"] || p.created_at.slice(0, 10) <= String(q["end_date"])) &&
        (q["min_amount"] === undefined || Number(p.amount) >= Number(q["min_amount"])) &&
        (q["max_amount"] === undefined || Number(p.amount) <= Number(q["max_amount"])),
    );
    return list(sort(items, q), q);
  }
  if (parts[0] === "reports") {
    requirePermission(method === "POST" ? "reports.generate" : "reports.view");
    if (path === "/reports/sales/summary") return summary(q);
    if (path === "/reports/trends") {
      const dates = [
        ...new Set(
          s.payments
            .filter(
              (payment) =>
                payment.created_at.slice(0, 10) >= String(q["start_date"]) &&
                payment.created_at.slice(0, 10) <= String(q["end_date"]),
            )
            .map((payment) => payment.created_at.slice(0, 10)),
        ),
      ].sort();
      return dates.map((date) => {
        const rows = s.payments.filter((payment) => payment.created_at.slice(0, 10) === date);
        const successful = rows.filter((payment) => payment.status === "successful");
        return {
          date,
          revenue: successful.reduce((sum, payment) => sum + Number(payment.amount), 0).toFixed(2),
          orders: rows.length,
          successful_payments: successful.length,
          failed_payments: rows.filter((payment) => payment.status === "failed").length,
        };
      });
    }
    if (path === "/reports/history")
      return list(
        s.reports
          .filter((report) => s.user.roles.includes("Admin") || report.user_id === s.user.id)
          .map((report) => ({
            ...report,
            created_by: report.user_id === s.user.id ? s.user.name : "Demo user",
          })),
        q,
      );
    if (path === "/reports/sales/export")
      return createReport(body as unknown as { start_date: string; end_date: string });
    if (parts[2] === "download") {
      const report = s.reports.find((r) => r.id === id);
      if (!report) return unavailable();
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      const range = s.reportRanges.get(report.id);
      const rows = s.payments
        .filter(
          (p) =>
            !range ||
            (p.created_at.slice(0, 10) >= range.start_date &&
              p.created_at.slice(0, 10) <= range.end_date),
        )
        .map((p) => ({
          Reference: p.payment_reference,
          Amount: p.amount,
          Status: p.status,
          Date: p.created_at,
        }));
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "Demo sales");
      const bytes: ArrayBuffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
      return new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    }
  }
  if (path === "/intent/plan") {
    const input = body as unknown as PlanInput;
    const text = input.message.toLowerCase();
    if (text.includes("provider unavailable"))
      throw new ApiError(
        503,
        "http_503",
        "The simulated provider is temporarily unavailable. Try again manually.",
      );
    if (text.includes("permission denied"))
      throw new ApiError(403, "http_403", "Simulated permission denied: reports.generate");
    const updatingProduct =
      /\b(update|change|mark|set)\b/.test(text) &&
      /\b(product|price|rating|stock|category|description)\b/.test(text);
    if (updatingProduct) {
      requirePermission("products.update");
      const named = s.products.filter((product) => text.includes(product.name.toLowerCase()));
      const selected = s.products.filter((product) =>
        input.context.selected_product_ids?.includes(product.id),
      );
      const target = named.length === 1 ? named[0] : selected.length === 1 ? selected[0] : null;
      if (!target)
        return {
          status: "needs_clarification",
          question: "Which product should be updated? Select one or provide its exact name.",
        } satisfies Plan;
      const changes: Record<string, unknown> = {};
      const price = text.match(/\bprice\b.*?\bto\s*([\d,.]+)/);
      const rating = text.match(/\brating\b.*?\bto\s*([\d.]+)/);
      if (price) changes["price"] = price[1]?.replaceAll(",", "").replace(/\.$/, "");
      if (rating) changes["rating"] = rating[1];
      if (/out of stock/.test(text)) changes["stock_quantity"] = 0;
      if (!Object.keys(changes).length)
        return {
          status: "needs_clarification",
          question: "Which field and new value should I use?",
        } satisfies Plan;
      const draft: Draft = {
        draft_id: uuid(s.counter++),
        workflow_name: "Update Product",
        requires_confirmation: true,
        approved: false,
        created_at: now(),
        steps: [
          {
            key: "step_1",
            action_name: "products.update",
            inputs: { product_id: target.id, changes, expected_updated_at: target.updated_at },
            depends_on: [],
          },
        ],
      };
      s.drafts.unshift(draft);
      return {
        status: "ready",
        intent: { intent_name: "update_product" },
        workflow: draft,
        message: "Review the proposed product changes before approval.",
        date_semantics: null,
      } satisfies Plan;
    }
    const cheapestComparison =
      text.includes("compare") &&
      /\b(two|2)\b/.test(text) &&
      /\b(cheapest|lowest.priced|least expensive)\b/.test(text) &&
      /\b(find|search)\b/.test(text);
    if (cheapestComparison) {
      requirePermission("products.view");
      const maxPrice = text.match(/\b(?:under|below)(?:\s+price)?\s+(\d+(?:\.\d+)?)/)?.[1];
      if (!maxPrice)
        return {
          status: "needs_clarification",
          question: "What maximum product price should I use?",
        } satisfies Plan;
      const category = text.includes("electronics") ? "Electronics" : undefined;
      const draft: Draft = {
        draft_id: uuid(s.counter++),
        workflow_name: "Compare Cheapest Products",
        requires_confirmation: false,
        approved: false,
        created_at: now(),
        steps: [
          {
            key: "search_products",
            action_name: "products.search",
            inputs: {
              category,
              max_price: maxPrice,
              sort_by: "price",
              sort_order: "asc",
              page: 1,
              page_size: 2,
            },
            depends_on: [],
          },
          {
            key: "select_cheapest",
            action_name: "products.select_cheapest",
            inputs: {},
            input_refs: {
              product_ids: { source_step: "search_products", field: "cheapest_product_ids" },
            },
            depends_on: ["search_products"],
          },
          {
            key: "compare_products",
            action_name: "products.compare",
            inputs: {},
            input_refs: {
              product_ids: { source_step: "select_cheapest", field: "selected_product_ids" },
            },
            depends_on: ["select_cheapest"],
          },
        ],
      };
      s.drafts.unshift(draft);
      return {
        status: "ready",
        intent: { intent_name: "compare_products" },
        workflow: draft,
        message: "Your simulated workflow is ready for review.",
        date_semantics: null,
      } satisfies Plan;
    }
    if (
      text.includes("compare") &&
      !input.context.selected_product_ids?.length &&
      !text.includes("headphones") &&
      !text.includes("keyboard")
    )
      return {
        status: "needs_clarification",
        question:
          "Which products would you like to compare? Select products from the Products table, or name them in your instruction.",
      } satisfies Plan;
    const report = text.includes("report") || text.includes("excel");
    const compare = text.includes("compare");
    const search = text.includes("five") || text.includes("find");
    const permission = report
      ? "reports.generate"
      : compare
        ? "products.view"
        : search
          ? "payments.view"
          : "payments.investigate";
    requirePermission(permission);
    const draft: Draft = {
      draft_id: uuid(s.counter++),
      workflow_name: report
        ? "Generate Sales Report"
        : compare
          ? "Compare Selected Products"
          : search
            ? "Find Highest-value Failed Payments"
            : "Investigate Payment Failure",
      requires_confirmation: report,
      approved: false,
      created_at: now(),
      steps: [],
    };
    const dates = { start_date: "2026-10-01", end_date: "2026-10-31" };
    draft.steps = report
      ? [
          { key: "step_1", action_name: "reports.get_sales_data", inputs: dates, depends_on: [] },
          {
            key: "step_2",
            action_name: "reports.calculate_revenue",
            inputs: {},
            depends_on: ["step_1"],
          },
          {
            key: "step_3",
            action_name: "reports.generate_excel",
            inputs: dates,
            depends_on: ["step_1", "step_2"],
          },
        ]
      : compare
        ? [
            {
              key: "step_1",
              action_name: "products.compare",
              inputs: { product_ids: input.context.selected_product_ids || [uuid(100), uuid(101)] },
              depends_on: [],
            },
          ]
        : search
          ? [
              {
                key: "step_1",
                action_name: "payments.search",
                inputs: {
                  status: "failed",
                  start_date: "2026-11-28",
                  end_date: "2026-11-28",
                  page_size: 5,
                  sort_by: "amount",
                  sort_order: "desc",
                },
                depends_on: [],
              },
            ]
          : [
              {
                key: "step_1",
                action_name: "payments.get_details",
                inputs: {
                  payment_reference:
                    input.context.selected_payment_reference ||
                    input.message.match(/PAY-\d+/i)?.[0]?.toUpperCase() ||
                    "PAY-1024",
                },
                depends_on: [],
              },
              {
                key: "step_2",
                action_name: "payments.get_failure_context",
                inputs: {
                  payment_reference:
                    input.context.selected_payment_reference ||
                    input.message.match(/PAY-\d+/i)?.[0]?.toUpperCase() ||
                    "PAY-1024",
                },
                depends_on: ["step_1"],
              },
            ];
    draft.date_semantics =
      report || search
        ? {
            timezone: input.context.timezone,
            interpretation: report ? "last calendar month" : "yesterday",
            start_date: report ? dates.start_date : "2026-11-28",
            end_date: report ? dates.end_date : "2026-11-28",
            reporting_filter: "inclusive UTC calendar dates",
          }
        : null;
    if (text.includes("failed workflow")) s.failedDrafts.add(draft.draft_id);
    s.drafts.unshift(draft);
    return {
      status: "ready",
      intent: {
        intent_name: report
          ? "generate_sales_report"
          : compare
            ? "compare_products"
            : search
              ? "search_payments"
              : "investigate_payment_failure",
      },
      workflow: draft,
      message: "Your simulated workflow is ready for review.",
      date_semantics: draft.date_semantics,
    } satisfies Plan;
  }
  if (parts[0] === "workflows") {
    const draftId = parts[2];
    const operation = parts[3];
    requirePermission(
      operation === "approve" || operation === "reject"
        ? "workflows.approve"
        : operation === "execute" || operation === "resume"
          ? "workflows.execute"
          : "workflows.view",
    );
    if (parts[1] === "runs") {
      const runs = s.user.roles.includes("Admin")
        ? s.runs
        : s.runs.filter((r) => r.user_id === s.user.id);
      if (draftId) {
        const run = runs.find((r) => r.id === draftId);
        if (!run) return unavailable();
        if (operation === "recovery")
          return { eligible: false, reason: "This simulated run requires manual review." };
        if (operation === "resume")
          throw new ApiError(409, "http_409", "This simulated run requires manual review.");
        return run;
      }
      return list(runs, q);
    }
    if (!draftId) return list(s.drafts, q);
    const draft = s.drafts.find((d) => d.draft_id === draftId);
    if (!draft) return unavailable();
    if (operation === "reject") {
      if (draft.status === "rejected" || s.runs.some((run) => run.draft_id === draftId))
        throw new ApiError(409, "http_409", "This draft cannot be rejected.");
      const reason = String(body["reason"] || "").trim();
      if (reason.length < 3) throw new ApiError(422, "http_422", "Provide a rejection reason.");
      draft.status = "rejected";
      draft.rejection_reason = reason;
      draft.rejected_at = now();
      draft.rejected_by = s.user.id;
      draft.approved = false;
      return draft;
    }
    if (operation === "approve") {
      if (draft.status === "rejected") throw new ApiError(409, "http_409", "Rejected workflow.");
      if (body["approved"] !== true)
        throw new ApiError(422, "http_422", "Explicit approval is required.");
      draft.approved = true;
      return draft;
    }
    if (operation === "execute") {
      if (draft.status === "rejected") throw new ApiError(409, "http_409", "Rejected workflow.");
      const existing = s.runs.find((r) => r.draft_id === draftId);
      if (existing) return existing;
      if (draft.requires_confirmation && !draft.approved)
        throw new ApiError(409, "http_409", "This draft must be approved before execution.");
      draft.steps.forEach((step) => {
        const action = fixtureActions().find((a) => a.name === step.action_name);
        if (action) requirePermission(action.required_permission);
      });
      const dynamicProducts =
        draft.steps.map((step) => step.action_name).join(",") ===
        "products.search,products.select_cheapest,products.compare";
      const searchInputs = draft.steps[0]?.inputs || {};
      const matchingProducts = dynamicProducts
        ? sort(
            s.products.filter(
              (product) =>
                product.is_active &&
                (!searchInputs["category"] || product.category === searchInputs["category"]) &&
                Number(product.price) <= Number(searchInputs["max_price"]),
            ),
            { sort_by: "price", sort_order: "asc" },
          ).slice(0, 2)
        : [];
      const insufficientProducts = dynamicProducts && matchingProducts.length < 2;
      const simulatedFailure = s.failedDrafts.has(draftId);
      const failed = simulatedFailure || insufficientProducts;
      const report =
        draft.steps.some((step) => step.action_name === "reports.generate_excel") && !failed
          ? createReport({ start_date: "2026-10-01", end_date: "2026-10-31" })
          : null;
      const updateStep = draft.steps.find((step) => step.action_name === "products.update");
      let updatedProduct: Product | null = null;
      if (updateStep && !failed) {
        const product = s.products.find((item) => item.id === updateStep.inputs["product_id"]);
        if (!product) return unavailable();
        if (product.updated_at !== updateStep.inputs["expected_updated_at"])
          throw new ApiError(409, "http_409", "Product changed after the workflow was planned.");
        Object.assign(product, updateStep.inputs["changes"], { updated_at: now() });
        updatedProduct = { ...product };
      }
      const run: Run = {
        id: uuid(s.counter++),
        draft_id: draftId,
        user_id: s.user.id,
        status: failed ? "failed" : "completed",
        started_at: now(),
        completed_at: now(),
        error_message: failed
          ? insufficientProducts
            ? "Fewer than two matching products were found. Change the filters or price limit and try again."
            : "The simulated data provider did not respond. Subsequent steps were skipped."
          : null,
        steps: dynamicProducts
          ? draft.steps.map((step, i): Run["steps"][number] => {
              const status = simulatedFailure
                ? i === 0
                  ? "failed"
                  : "skipped"
                : insufficientProducts
                  ? i === 0
                    ? "completed"
                    : i === 1
                      ? "failed"
                      : "skipped"
                  : "completed";
              const ids = matchingProducts.map((product) => product.id);
              return {
                action_name: step.action_name,
                input_json: i === 0 ? step.inputs : { product_ids: ids },
                output_json:
                  status !== "completed"
                    ? null
                    : {
                        action_name: step.action_name,
                        status: "completed",
                        data:
                          i === 0
                            ? {
                                items: matchingProducts,
                                total: matchingProducts.length,
                                page: 1,
                                page_size: 2,
                              }
                            : i === 1
                              ? { product_ids: ids }
                              : { products: matchingProducts },
                      },
                status,
                error_message:
                  status === "failed"
                    ? insufficientProducts
                      ? "Fewer than two matching products were found. Change the filters or price limit and try again."
                      : "Provider request failed (simulated)."
                    : status === "skipped"
                      ? "Dependency failed; this action was not executed."
                      : null,
                started_at: status === "skipped" ? null : now(),
                completed_at: status === "skipped" ? null : now(),
                verification_status: status === "completed" && i > 0 ? "verified" : "unavailable",
              };
            })
          : draft.steps.map((step, i) => ({
              action_name: step.action_name,
              input_json: step.inputs,
              output_json: failed
                ? null
                : step.action_name === "products.update"
                  ? { action_name: "products.update", status: "completed", data: updatedProduct }
                  : step.action_name === "reports.generate_excel"
                    ? report
                    : step.action_name.startsWith("reports.")
                      ? summary({ start_date: "2026-10-01", end_date: "2026-10-31" })
                      : step.action_name === "products.compare"
                        ? {
                            products: s.products.filter((p) =>
                              (step.inputs["product_ids"] as string[]).includes(p.id),
                            ),
                          }
                        : step.action_name === "payments.search"
                          ? {
                              items: sort(
                                s.payments.filter(
                                  (p) =>
                                    p.status === "failed" &&
                                    p.created_at.slice(0, 10) === "2026-11-28",
                                ),
                                { sort_by: "amount", sort_order: "desc" },
                              ).slice(0, 5),
                            }
                          : step.action_name === "payments.get_details"
                            ? s.payments.find(
                                (p) => p.payment_reference === step.inputs["payment_reference"],
                              ) || null
                            : (() => {
                                const payment = s.payments.find(
                                  (p) => p.payment_reference === step.inputs["payment_reference"],
                                );
                                return {
                                  payment_id: payment?.id,
                                  payment_reference: step.inputs["payment_reference"],
                                  status: payment?.status || "failed",
                                  failure_reason: payment?.failure_reason || null,
                                  events: [],
                                };
                              })(),
              status: failed ? (i === 0 ? "failed" : "skipped") : "completed",
              error_message: failed
                ? i === 0
                  ? "Provider request failed (simulated)."
                  : "Dependency failed; this action was not executed."
                : null,
              started_at: failed && i > 0 ? null : now(),
              completed_at: failed && i > 0 ? null : now(),
            })),
      };
      s.runs.unshift(run);
      s.audit.unshift({
        id: uuid(s.counter++),
        action_name: "workflows.execute",
        status: run.status,
        resource_type: "workflow_run",
        resource_id: run.id,
        user_id: s.user.id,
        workflow_run_id: run.id,
        created_at: now(),
        details: { simulated: true, draft_id: draftId },
        before_state: { approved: draft.approved },
        after_state: { status: run.status },
      });
      return run;
    }
    return draft;
  }
  if (path === "/audit") {
    requirePermission("audit.view");
    let records = s.user.roles.includes("Admin")
      ? s.audit
      : s.audit.filter((a) => a.user_id === s.user.id);
    ["action_name", "status", "resource_type", "user_id", "workflow_run_id"].forEach((key) => {
      if (q[key])
        records = records.filter((a) =>
          String((a as unknown as Record<string, unknown>)[key]).includes(String(q[key])),
        );
    });
    records = records.filter(
      (a) =>
        (!q["start_date"] || a.created_at.slice(0, 10) >= String(q["start_date"])) &&
        (!q["end_date"] || a.created_at.slice(0, 10) <= String(q["end_date"])),
    );
    return list(records, q);
  }
  return unavailable();
}
