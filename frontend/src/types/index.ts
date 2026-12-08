export type Decimal = string;
export type Role = "Admin" | "Manager" | "Support";
export interface User {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
  roles: Role[];
  permissions: string[];
}
export interface Token {
  access_token: string;
  token_type: string;
  expires_in: number;
  expires_at: string;
}
export interface List<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
export type Filters = Record<string, string | number | boolean | undefined>;
export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  price: Decimal;
  rating: number;
  stock_quantity: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export type ProductInput = Pick<
  Product,
  "name" | "description" | "category" | "price" | "rating" | "stock_quantity" | "is_active"
>;
export interface Payment {
  id: string;
  payment_reference: string;
  order_id: string;
  amount: Decimal;
  status: "pending" | "successful" | "failed" | "refunded";
  payment_method: string;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}
export interface PaymentEvent {
  id: string;
  payment_id: string;
  event_type: string;
  event_code: string;
  message: string;
  created_at: string;
}
export interface SalesSummary {
  total_revenue: Decimal;
  total_orders: number;
  successful_payments: number;
  failed_payments: number;
  average_order_value: Decimal;
}
export interface SalesTrendPoint {
  date: string;
  revenue: Decimal;
  orders: number;
  successful_payments: number;
  failed_payments: number;
}
export interface DashboardSummary {
  products: {
    total: number;
    active: number;
    inactive: number;
    in_stock: number;
    out_of_stock: number;
  } | null;
  payments: {
    total: number;
    successful: number;
    failed: number;
    pending: number;
    refunded: number;
    total_amount: Decimal;
    successful_amount: Decimal;
  } | null;
  workflows: {
    total_runs: number;
    failed_runs: number;
    completed_runs: number;
    running_runs: number;
    pending_approvals: number;
  } | null;
  recent_payment_failures: {
    id: string;
    payment_reference: string;
    amount: Decimal;
    created_at: string;
  }[];
  recent_runs: {
    id: string;
    draft_id: string;
    workflow_name: string;
    status: string;
    started_at: string;
  }[];
  recent_reports: { id: string; report_name: string; created_at: string; created_by: string }[];
  pending_drafts: { id: string; workflow_name: string; created_at: string }[];
}
export interface Report {
  id: string;
  user_id: string;
  report_name: string;
  report_type: string;
  created_at: string;
  start_date?: string | null;
  end_date?: string | null;
}
export interface ReportHistory extends Report {
  created_by: string;
}
export interface Action {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  required_permission: string;
  risk: string;
  requires_confirmation: boolean;
  idempotent: boolean;
}
export interface HistoryEntry {
  role: "user" | "assistant";
  content: string;
}
export interface IntentContext {
  current_route: "/products" | "/payments" | "/reports" | "/dashboard" | "/workflows";
  selected_product_ids?: string[];
  selected_payment_id?: string;
  selected_payment_reference?: string;
  active_filters?: Filters;
  current_sorting?: { sort_by: string; sort_order: string };
  timezone: string;
  conversation_history?: HistoryEntry[];
}
export interface PlanInput {
  message: string;
  context: IntentContext;
}
export interface WorkflowStep {
  key: string;
  action_name: string;
  inputs: Record<string, unknown>;
  input_refs?: Record<string, { source_step: string; field: string }>;
  depends_on: string[];
}
export interface Draft {
  id?: string;
  draft_id: string;
  workflow_name: string;
  original_prompt?: string | null;
  intent_json?: Record<string, unknown>;
  user_id?: string;
  requires_confirmation: boolean;
  approved?: boolean;
  approved_at?: string | null;
  status?: string;
  rejected_at?: string | null;
  rejected_by?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
  steps: WorkflowStep[];
  date_semantics?: unknown;
}
export type Plan =
  | { status: "needs_clarification"; question: string }
  | {
      status: "ready";
      intent: { intent_name: string; [key: string]: unknown };
      workflow: Draft;
      message: string;
      date_semantics: unknown;
    };
export type StepStatus = "pending" | "running" | "completed" | "failed" | "skipped";
export interface RunStep {
  id?: string;
  step_number?: number;
  step_key?: string;
  action_name: string;
  input_json: Record<string, unknown>;
  output_json: unknown;
  status: StepStatus;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  verification_status?: "pending" | "verified" | "failed" | "unavailable";
  verification_details?: Record<string, unknown>;
}
export interface Run {
  id: string;
  draft_id: string;
  workflow_name?: string;
  user_id: string;
  status: StepStatus;
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
  steps: RunStep[];
}
export interface AuditRecord {
  id: string;
  action_name: string;
  status: string;
  resource_type: string;
  user_id: string | null;
  resource_id: string | null;
  workflow_run_id: string | null;
  correlation_id?: string | null;
  user_name?: string | null;
  created_at: string;
  details: unknown;
  before_state: unknown;
  after_state: unknown;
}
