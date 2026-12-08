import { useState, useEffect } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Play,
  ShieldCheck,
  Check,
  LoaderCircle,
  AlertCircle,
  Download,
  ArrowRight,
  Workflow,
  FileCheck2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { queries, useApiMutation } from "@/hooks/use-api";
import { workflowsApi } from "@/api/workflows";
import { downloadReport } from "@/api/reports";
import { DEMO_MODE } from "@/api/client";
import { useSession } from "@/hooks/use-session";
import { canExecute, dateLabel, money } from "@/lib/workflow-rules";
import { refreshProductsAfterRun } from "@/lib/product-update";
import type { Action, Draft, Filters, Run, Report, Product, Payment, PaymentEvent } from "@/types";
import { DataBoundary, Status, Field } from "./shared";
import { ReadableData } from "./readable-data";
import { friendlyLabel } from "@/lib/readable-data";
import { WorkflowTimeline } from "./workflow-timeline";
import { stepTitle } from "@/lib/workflow-presentation";

const productFieldLabels: Record<string, string> = {
  name: "Name",
  description: "Description",
  category: "Category",
  price: "Price",
  rating: "Rating",
  stock_quantity: "Stock quantity",
  is_active: "Active status",
};

function productFieldValue(field: string, value: unknown): string {
  if (field === "price") return money(String(value));
  if (field === "is_active") return value ? "Active" : "Inactive";
  return String(value ?? "—");
}

export function ProductUpdateReview({
  product,
  changes,
  expectedUpdatedAt,
}: {
  product: Product;
  changes: Record<string, unknown>;
  expectedUpdatedAt: string;
}) {
  const stale = Date.parse(product.updated_at) !== Date.parse(expectedUpdatedAt);
  const fields = Object.entries(changes).filter(([key]) => key in productFieldLabels);
  return (
    <div className="mt-4">
      <h4 className="text-xs font-semibold">Proposed product changes</h4>
      <p className="mt-1 text-[11px] text-muted-foreground">{product.name}</p>
      {stale && (
        <div className="notice error mt-3" role="alert">
          This product changed after the plan was created. Create a new plan before approving it.
        </div>
      )}
      <div className="table-scroll mt-3">
        <table className="data-table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Existing value</th>
              <th>Proposed value</th>
            </tr>
          </thead>
          <tbody>
            {fields.map(([key, value]) => (
              <tr key={key}>
                <td>{productFieldLabels[key]}</td>
                <td>{productFieldValue(key, product[key as keyof Product])}</td>
                <td className="font-medium">{productFieldValue(key, value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProductUpdatePreview({ id, inputs }: { id: string; inputs: Record<string, unknown> }) {
  const { data: product } = useSuspenseQuery(queries.product(id));
  const changes = inputs["changes"];
  return (
    <ProductUpdateReview
      product={product}
      changes={changes && typeof changes === "object" ? (changes as Record<string, unknown>) : {}}
      expectedUpdatedAt={String(inputs["expected_updated_at"] ?? "")}
    />
  );
}

export function ProductUpdateResult({ product }: { product: Product }) {
  return (
    <div className="detail-grid mt-3">
      <Field label="Name">{product.name}</Field>
      <Field label="Price">{money(product.price)}</Field>
      <Field label="Rating">{product.rating} / 5</Field>
      <Field label="Stock quantity">{product.stock_quantity}</Field>
      <Field label="Category">{product.category}</Field>
      <Field label="Description">{product.description || "No description provided"}</Field>
      <Field label="Status">
        <Status value={product.is_active ? "active" : "archived"} />
      </Field>
    </div>
  );
}
function WorkflowPlanSummary({ draft, actions }: { draft: Draft; actions: Action[] }) {
  const { can } = useSession();
  const required = [
    ...new Set(
      draft.steps
        .map(
          (step) => actions.find((action) => action.name === step.action_name)?.required_permission,
        )
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const ready =
    required.length > 0 &&
    draft.steps.every((step) => actions.some((action) => action.name === step.action_name)) &&
    required.every(can);
  const denied = required.filter((permission) => !can(permission));
  return (
    <div className="workflow-plan-summary">
      <h3>Workflow summary</h3>
      <dl>
        <div>
          <dt>Actions</dt>
          <dd>
            {draft.steps.length} {draft.steps.length === 1 ? "step" : "steps"}
          </dd>
        </div>
        <div>
          <dt>Permissions</dt>
          <dd className={denied.length ? "text-destructive" : ready ? "text-success" : ""}>
            {denied.length ? "Access required" : ready ? "All allowed" : "Checking access"}
          </dd>
        </div>
        <div>
          <dt>Approval</dt>
          <dd>
            {draft.requires_confirmation
              ? draft.approved
                ? "Approved"
                : "Required before execution"
              : "Not required"}
          </dd>
        </div>
        <div>
          <dt>Expected result</dt>
          <dd>{stepTitle(draft.steps[draft.steps.length - 1]!)}</dd>
        </div>
      </dl>
      {denied.length > 0 && (
        <p className="text-xs text-destructive">Your account cannot run every step in this plan.</p>
      )}
      {required.length > 0 && (
        <p className="workflow-plan-permissions">
          Access checked for {required.map(friendlyLabel).join(", ")}
        </p>
      )}
    </div>
  );
}
export function DraftDetail({
  draft: original,
  onRevise,
  dateSemantics,
  compactPlan = false,
  onExecuted,
}: {
  draft: Draft;
  onRevise?: () => void;
  dateSemantics?: unknown;
  compactPlan?: boolean;
  onExecuted?: (run: Run) => void;
}) {
  const [draft, setDraft] = useState(original);
  const [confirm, setConfirm] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [executionAttempted, setExecutionAttempted] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const { can } = useSession();
  const { data: actionMetadata = [] } = useQuery(queries.actions());
  const queryClient = useQueryClient();
  const updatesProduct = draft.steps.some((step) => step.action_name === "products.update");
  const approve = useApiMutation(
    (id: string) => workflowsApi.approve(id),
    ["drafts", "draft", "dashboard"],
  );
  const reject = useApiMutation(
    ({ id, reason }: { id: string; reason: string }) => workflowsApi.reject(id, reason),
    ["drafts", "draft", "audit", "dashboard"],
  );
  const execute = useApiMutation(
    (id: string) => workflowsApi.execute(id),
    ["runs", "drafts", "audit", "dashboard", "report-history"],
  );
  useEffect(() => {
    setDraft(original);
    setRun(null);
    setExecutionAttempted(false);
  }, [original.draft_id]);
  const doApprove = () =>
    approve.mutate(draft.draft_id, {
      onSuccess: (result) => {
        setDraft({ ...draft, ...result, approved: true });
        setConfirm(false);
      },
    });
  return (
    <section aria-label="Workflow preview" className="mt-6">
      {!compactPlan && (
        <div className="section-heading">
          <div className="flex items-center gap-2">
            <span className="icon-tile tone-primary">
              <Workflow size={16} />
            </span>
            <div>
              <h2 className="section-title">{draft.workflow_name}</h2>
              <p className="mt-1 text-[10px] text-muted-foreground">
                {draft.steps.length} ordered actions ·{" "}
                {DEMO_MODE ? "Demo plan" : "Ready for review"}
              </p>
            </div>
          </div>
          <Status
            value={
              draft.status === "rejected"
                ? "rejected"
                : draft.requires_confirmation && !draft.approved
                  ? "awaiting_approval"
                  : "ready"
            }
          />
        </div>
      )}
      {!compactPlan && (
        <Link
          to="/workflow/$workflowId"
          params={{ workflowId: draft.draft_id }}
          search={{ view: "draft" }}
          className="workflow-back mb-4"
        >
          Open full workflow review <ArrowRight size={14} />
        </Link>
      )}
      {draft.requires_confirmation && (
        <div className={`notice ${draft.approved ? "" : "warning"}`}>
          <ShieldCheck className="shrink-0" size={17} />
          <p>
            {draft.approved
              ? "Approval recorded. Execution still requires a separate explicit action."
              : updatesProduct
                ? "Confirmation required. Review the product and exact field changes before approving."
                : "Confirmation required. This workflow creates an Excel report. Review its dates and inputs before approving."}
          </p>
        </div>
      )}
      {draft.status === "rejected" && (
        <div className="notice error mt-3">
          <XCircle size={17} />
          Rejected: {draft.rejection_reason || "No reason provided"}
        </div>
      )}
      {!compactPlan && (
        <div className="workflow-plan-grid">
          <div>
            <WorkflowTimeline draft={draft} actions={actionMetadata} />
          </div>
          <aside>
            <WorkflowPlanSummary draft={draft} actions={actionMetadata} />
            {(dateSemantics ?? draft.date_semantics) != null && (
              <div className="workflow-plan-summary mt-3">
                <h3>Report period</h3>
                <ReadableData value={dateSemantics ?? draft.date_semantics} />
              </div>
            )}
            {draft.steps
              .filter(
                (step) =>
                  step.action_name === "products.update" &&
                  typeof step.inputs["product_id"] === "string",
              )
              .map((step) => (
                <DataBoundary key={step.key} resetKey={draft.draft_id}>
                  <ProductUpdatePreview
                    id={step.inputs["product_id"] as string}
                    inputs={step.inputs}
                  />
                </DataBoundary>
              ))}
          </aside>
        </div>
      )}
      {compactPlan &&
        draft.steps
          .filter(
            (step) =>
              step.action_name === "products.update" &&
              typeof step.inputs["product_id"] === "string",
          )
          .map((step) => (
            <DataBoundary key={step.key} resetKey={draft.draft_id}>
              <ProductUpdatePreview id={step.inputs["product_id"] as string} inputs={step.inputs} />
            </DataBoundary>
          ))}
      {compactPlan && draft.steps.some((step) => step.action_name === "reports.generate_excel") && (
        <div className="workflow-approval-note mt-4">
          <strong>Report generation requires approval.</strong>
          {draft.steps
            .filter((step) => step.action_name === "reports.generate_excel")
            .map((step) => (
              <div key={step.key} className="mt-3">
                <ReadableData value={step.inputs} />
              </div>
            ))}
        </div>
      )}
      {!run && (
        <div className="workflow-execution-controls mt-5 flex flex-wrap items-center gap-3">
          {onRevise && (
            <Button
              variant="outline"
              onClick={onRevise}
              disabled={execute.isPending || approve.isPending}
            >
              Revise instruction
            </Button>
          )}
          {draft.requires_confirmation &&
            !draft.approved &&
            draft.status !== "rejected" &&
            can("workflows.approve") && (
              <Button onClick={() => setConfirm(true)} disabled={approve.isPending}>
                <ShieldCheck />
                Review & approve
              </Button>
            )}
          {draft.status !== "rejected" && can("workflows.approve") && (
            <Button
              variant="outline"
              onClick={() => setRejectOpen(true)}
              disabled={reject.isPending}
            >
              <XCircle /> Reject
            </Button>
          )}
          <Button
            disabled={
              !canExecute(draft, can("workflows.execute")) ||
              executionAttempted ||
              execute.isPending ||
              approve.isPending
            }
            onClick={() => {
              setExecutionAttempted(true);
              execute.mutate(draft.draft_id, {
                onSuccess: (result) => {
                  setRun(result);
                  refreshProductsAfterRun(queryClient, result);
                  onExecuted?.(result);
                },
              });
            }}
          >
            {execute.isPending ? <LoaderCircle className="animate-spin" /> : <Play />}
            {execute.isPending ? "Executing workflow…" : "Execute workflow"}
          </Button>
          {draft.requires_confirmation && !draft.approved && !can("workflows.approve") && (
            <p className="text-xs text-warning">An authorized approver must approve this draft.</p>
          )}
          {!can("workflows.execute") && (
            <p className="text-xs text-muted-foreground">Your account cannot execute workflows.</p>
          )}
        </div>
      )}
      {execute.error && (
        <div className="notice error mt-4">
          <AlertCircle size={17} />
          <div>
            <p>{execute.error.message}</p>
            <p className="mt-2 text-xs">
              Review workflow history before creating another plan. This request will not be
              submitted again automatically.
            </p>
            <Button asChild variant="outline" className="mt-3">
              <Link to="/workflows" search={{ tab: "runs" }}>
                Check workflow history
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      )}
      {(approve.error || reject.error) && (
        <div className="notice error mt-4" role="alert">
          {approve.error?.message || reject.error?.message}
        </div>
      )}
      {run && (
        <div className="mt-7">
          <RunMonitor initial={run} />
          <Button asChild variant="outline" className="mt-5">
            <Link to="/" search={{}}>
              Create a new plan
              <ArrowRight />
            </Link>
          </Button>
        </div>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogTitle>Approve {draft.workflow_name}?</DialogTitle>
          <DialogDescription>
            {updatesProduct
              ? "This operation will update the product fields shown in the preview."
              : "This operation will create an Excel sales report for the date range shown below."}
            Approval records your confirmation only; it does not execute the workflow.
          </DialogDescription>
          {draft.steps
            .filter(
              (step) =>
                step.action_name === "products.update" &&
                typeof step.inputs["product_id"] === "string",
            )
            .map((step) => (
              <DataBoundary key={step.key} resetKey={draft.draft_id}>
                <ProductUpdatePreview
                  id={step.inputs["product_id"] as string}
                  inputs={step.inputs}
                />
              </DataBoundary>
            ))}
          <div className="max-h-64 space-y-3 overflow-auto rounded-lg border border-border p-4">
            {draft.steps.map((step, index) => (
              <div key={step.key}>
                <p className="mb-2 text-sm font-medium">
                  {index + 1}. {friendlyLabel(step.action_name)}
                </p>
                <ReadableData value={step.inputs} />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button disabled={approve.isPending} onClick={doApprove}>
              {approve.isPending ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />}
              Confirm approval
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogTitle>Reject {draft.workflow_name}?</DialogTitle>
          <DialogDescription>Rejection is final. This draft cannot be executed.</DialogDescription>
          <label className="text-xs">
            Reason
            <textarea
              className="field mt-2 w-full"
              aria-label="Rejection reason"
              maxLength={500}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
            />
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={reject.isPending || rejectReason.trim().length < 3}
              onClick={() =>
                reject.mutate(
                  { id: draft.draft_id, reason: rejectReason.trim() },
                  {
                    onSuccess: (result) => {
                      setDraft(result);
                      setRejectOpen(false);
                    },
                  },
                )
              }
            >
              Confirm rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
export function DraftById({ id }: { id: string }) {
  const { data } = useSuspenseQuery(queries.draft(id));
  return <DraftDetail draft={data} />;
}
export function RunById({ id }: { id: string }) {
  const { data } = useSuspenseQuery(queries.run(id));
  const { can } = useSession();
  return data.status === "completed" || !can("workflows.execute") ? (
    <RunResults run={data} />
  ) : (
    <RunRecovery run={data} />
  );
}
function RunRecovery({ run: original }: { run: Run }) {
  const { can } = useSession();
  const { data } = useSuspenseQuery(queries.recovery(original.id));
  const [run, setRun] = useState(original);
  const queryClient = useQueryClient();
  const resume = useApiMutation(
    (id: string) => workflowsApi.resume(id),
    ["runs", "run", "recovery", "audit", "report-history", "dashboard"],
  );
  return (
    <>
      <RunResults run={run} />
      {run.status !== "completed" && can("workflows.execute") && (
        <div className="notice mt-4">
          <ShieldCheck size={17} />
          <div>
            <p>{data.reason}</p>
            {data.eligible && (
              <Button
                className="mt-3"
                disabled={resume.isPending}
                onClick={() =>
                  resume.mutate(run.id, {
                    onSuccess: (updated) => {
                      setRun(updated);
                      refreshProductsAfterRun(queryClient, updated);
                    },
                  })
                }
              >
                Resume eligible steps
              </Button>
            )}
            {resume.error && <p className="form-error mt-2">{resume.error.message}</p>}
          </div>
        </div>
      )}
    </>
  );
}
function safeSearchFilters(action: string, inputs: Record<string, unknown>): Filters {
  const allowed =
    action === "products.search"
      ? [
          "search",
          "category",
          "min_price",
          "max_price",
          "in_stock",
          "is_active",
          "sort_by",
          "sort_order",
        ]
      : [
          "search",
          "status",
          "start_date",
          "end_date",
          "min_amount",
          "max_amount",
          "sort_by",
          "sort_order",
        ];
  return Object.fromEntries(
    allowed
      .filter((key) => ["string", "number", "boolean"].includes(typeof inputs[key]))
      .map((key) => [key, inputs[key]]),
  ) as Filters;
}
function ReadableResult({
  action,
  value,
  inputs = {},
}: {
  action: string;
  value: unknown;
  inputs?: Record<string, unknown>;
}) {
  const { addReport, can, context, setContext } = useSession();
  const download = useApiMutation(({ id, name }: { id: string; name: string }) =>
    downloadReport(id, name),
  );
  const envelope = (value || {}) as Record<string, unknown>;
  const result = (envelope["data"] ?? envelope) as Record<string, unknown>;
  useEffect(() => {
    if (
      action === "reports.generate_excel" &&
      typeof result["id"] === "string" &&
      typeof result["report_name"] === "string"
    )
      addReport(result as unknown as Report);
  }, [action, result["id"]]);
  if (!value)
    return (
      <p className="mt-3 text-xs text-muted-foreground">
        Results will appear after this step runs.
      </p>
    );
  if (action === "products.select_cheapest" && Array.isArray(result["product_ids"]))
    return (
      <p className="mt-3 text-sm">
        Selected {result["product_ids"].length} lowest-priced matching products for comparison.
      </p>
    );
  if (action === "products.update" && typeof result["id"] === "string")
    return (
      <div className="mt-4">
        <h4 className="text-xs font-semibold">Updated product details</h4>
        <ProductUpdateResult product={result as unknown as Product} />
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link to="/products" search={{ search: String(result["name"]) }}>
            View in Products <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  if (action === "reports.generate_excel" && typeof result["id"] === "string")
    return (
      <div className="notice mt-4 items-center">
        <FileCheck2 size={22} />
        <div className="flex-1">
          <strong className="text-xs">{String(result["report_name"])}</strong>
          <p className="text-[10px]">Excel report created in this session</p>
        </div>
        {can("reports.view") && (
          <Button
            variant="outline"
            size="sm"
            disabled={download.isPending}
            onClick={() =>
              download.mutate({ id: String(result["id"]), name: String(result["report_name"]) })
            }
          >
            <Download />
            Download
          </Button>
        )}
        {can("reports.view") && (
          <Button asChild variant="ghost" size="sm">
            <Link to="/reports" search={{}}>
              View reports <ArrowRight size={14} />
            </Link>
          </Button>
        )}
      </div>
    );
  if (action === "products.compare" && Array.isArray(result["products"]))
    return (
      <div className="mt-4">
        {(result["products"] as Product[]).length === 0 && (
          <p className="mb-3 text-sm text-muted-foreground">
            No products were available to compare.
          </p>
        )}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Price</th>
                <th>Rating</th>
                <th>Category</th>
                <th>Stock</th>
              </tr>
            </thead>
            <tbody>
              {(result["products"] as Product[]).map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td
                    className={
                      Number(p.price) ===
                      Math.min(
                        ...(result["products"] as Product[]).map((item) => Number(item.price)),
                      )
                        ? "font-semibold text-success"
                        : ""
                    }
                  >
                    {money(p.price)}
                  </td>
                  <td
                    className={
                      Number(p.rating) ===
                      Math.max(
                        ...(result["products"] as Product[]).map((item) => Number(item.rating)),
                      )
                        ? "font-semibold text-success"
                        : ""
                    }
                  >
                    {p.rating} / 5
                  </td>
                  <td>{p.category}</td>
                  <td>{p.stock_quantity} in stock</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          asChild
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() =>
            setContext({
              ...context,
              current_route: "/products",
              selected_product_ids: (result["products"] as Product[]).map((product) => product.id),
            })
          }
        >
          <Link to="/products" search={{}}>
            Open compared products <ArrowRight size={14} />
          </Link>
        </Button>
      </div>
    );
  if (action === "products.search" && Array.isArray(result["items"]))
    return (
      <div className="mt-4">
        <p className="text-xs">
          {String(result["total"] ?? result["items"].length)} matching products
        </p>
        {(result["items"] as Product[]).length === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">Try a different search or filter.</p>
        )}
        <div className="table-scroll mt-2">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
              </tr>
            </thead>
            <tbody>
              {(result["items"] as Product[]).map((product) => (
                <tr key={product.id}>
                  <td>{product.name}</td>
                  <td>{product.category}</td>
                  <td>{money(product.price)}</td>
                  <td>{product.stock_quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button asChild variant="outline" size="sm" className="mt-3">
          <Link to="/products" search={safeSearchFilters(action, inputs)}>
            Open Products with these filters <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  if (action === "payments.search" && Array.isArray(result["items"]))
    return (
      <div className="mt-4">
        {(result["items"] as Payment[]).length === 0 && (
          <p className="mb-3 text-sm text-muted-foreground">No matching payments were found.</p>
        )}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(result["items"] as Payment[]).map((p) => (
                <tr key={p.id}>
                  <td>{p.payment_reference}</td>
                  <td>{money(p.amount)}</td>
                  <td>
                    <Status value={p.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button asChild variant="outline" size="sm" className="mt-3">
          <Link to="/payments" search={safeSearchFilters(action, inputs)}>
            Open Payments with these filters <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  if (action === "payments.get_failure_context")
    return (
      <div className="mt-4">
        <div className="detail-grid">
          <Field label="Reference">{String(result["payment_reference"] || "—")}</Field>
          <Field label="Status">
            <Status value={String(result["status"] || "unknown")} />
          </Field>
          <Field label="Failure reason">
            {String(result["failure_reason"] || "No reason recorded")}
          </Field>
        </div>
        {Array.isArray(result["events"]) && (
          <div className="mt-4">
            <h4 className="text-xs font-semibold">Transaction timeline</h4>
            {(result["events"] as PaymentEvent[]).map((event) => (
              <div key={event.id} className="border-l border-border py-2 pl-3 text-[11px]">
                <strong>{event.event_type}</strong> · {dateLabel(event.created_at)}
                <p className="text-muted-foreground">
                  {event.message || "No event description recorded"}
                </p>
              </div>
            ))}
          </div>
        )}
        {typeof result["payment_id"] === "string" && (
          <Button asChild variant="outline" size="sm" className="mt-3">
            <Link to="/payments" search={{ payment_id: result["payment_id"] as string }}>
              Open payment details <ArrowRight />
            </Link>
          </Button>
        )}
      </div>
    );
  if (action.startsWith("reports.") && result["total_revenue"] !== undefined)
    return (
      <div className="detail-grid mt-4">
        <Field label="Revenue">{money(String(result["total_revenue"]))}</Field>
        {result["total_orders"] != null && (
          <Field label="Orders">{String(result["total_orders"])}</Field>
        )}
        {result["successful_payments"] != null && (
          <Field label="Successful payments">{String(result["successful_payments"])}</Field>
        )}
        {result["failed_payments"] != null && (
          <Field label="Failed payments">{String(result["failed_payments"])}</Field>
        )}
        {result["average_order_value"] != null && (
          <Field label="Average order value">{money(String(result["average_order_value"]))}</Field>
        )}
      </div>
    );
  return (
    <div className="mt-3">
      <ReadableData value={result} />
    </div>
  );
}
export function RunResults({ run }: { run: Run }) {
  const { can } = useSession();
  const completed = run.steps.filter((step) => step.status === "completed").length;
  const finalStep = [...run.steps]
    .reverse()
    .find((step) => step.status === "completed" && step.output_json != null);
  const finalOutput =
    finalStep?.output_json && typeof finalStep.output_json === "object"
      ? ((finalStep.output_json as Record<string, unknown>)["data"] ?? finalStep.output_json)
      : finalStep?.output_json;
  const finalData =
    finalOutput && typeof finalOutput === "object"
      ? (finalOutput as Record<string, unknown>)
      : null;
  const metrics: { label: string; value: string }[] = [];
  const search = run.steps.find(
    (step) =>
      ["products.search", "payments.search"].includes(step.action_name) &&
      step.status === "completed",
  );
  const searchEnvelope =
    search?.output_json && typeof search.output_json === "object"
      ? (search.output_json as Record<string, unknown>)
      : null;
  const searchData =
    searchEnvelope?.["data"] && typeof searchEnvelope["data"] === "object"
      ? (searchEnvelope["data"] as Record<string, unknown>)
      : searchEnvelope;
  if (typeof searchData?.["total"] === "number")
    metrics.push({ label: "Matching records", value: String(searchData["total"]) });
  if (finalStep?.action_name === "products.compare" && Array.isArray(finalData?.["products"]))
    metrics.push({ label: "Products compared", value: String(finalData["products"].length) });
  metrics.push({ label: "Completed actions", value: `${completed}/${run.steps.length}` });
  const verified =
    completed > 0 &&
    run.steps
      .filter((step) => step.status === "completed")
      .every((step) => step.verification_status === "verified");
  return (
    <section aria-label="Execution results" className="workflow-results">
      <div className="section-heading">
        <div className="flex items-center gap-2">
          {run.status === "running" || run.status === "pending" ? (
            <LoaderCircle size={18} className="animate-spin text-primary" />
          ) : run.status === "completed" ? (
            <Check size={18} className="text-success" />
          ) : (
            <AlertCircle size={18} className="text-destructive" />
          )}
          <h2 className="section-title">
            {run.status === "completed"
              ? "Workflow completed"
              : run.status === "failed"
                ? "Workflow needs attention"
                : "Workflow in progress"}
          </h2>
        </div>
        <Status value={run.status} />
      </div>
      {run.error_message && (
        <div className="notice error mb-3" role="alert">
          <AlertCircle size={17} />
          {run.error_message}
        </div>
      )}
      {finalStep && (
        <div className="workflow-final-result">
          <div className="section-heading">
            <h3>
              {stepTitle({
                key: finalStep.step_key || "result",
                action_name: finalStep.action_name,
                inputs: finalStep.input_json,
                depends_on: [],
              })}
            </h3>
            {finalStep.verification_status && <Status value={finalStep.verification_status} />}
          </div>
          <ReadableResult
            action={finalStep.action_name}
            value={finalStep.output_json}
            inputs={finalStep.input_json}
          />
        </div>
      )}
      <div className="workflow-result-metrics">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <strong>{metric.value}</strong>
            <span>{metric.label}</span>
          </div>
        ))}
      </div>
      {verified && (
        <p className="workflow-verification-note">
          <ShieldCheck size={16} /> All completed actions were verified.
        </p>
      )}
      <div className="workflow-result-links flex flex-wrap gap-3 text-xs">
        <Link
          to="/workflow/$workflowId"
          params={{ workflowId: run.id }}
          search={{ view: "run" }}
          className="text-primary hover:underline"
        >
          Open workflow run <ArrowRight size={13} className="inline" />
        </Link>
        {can("audit.view") && (
          <Link
            to="/audit"
            search={{ workflow_run_id: run.id }}
            className="text-primary hover:underline"
          >
            View audit history <ArrowRight size={13} className="inline" />
          </Link>
        )}
      </div>
      <details
        className="workflow-result-history"
        open={run.status === "failed" ? true : undefined}
      >
        <summary>
          Execution timeline · {completed} of {run.steps.length} actions complete
        </summary>
        {run.steps.map((step, i) => (
          <div className="step-card" key={`${step.action_name}-${i}`}>
            <div className="step-header">
              <div className="flex items-center gap-3">
                <span className="step-number">{i + 1}</span>
                <h3 className="text-sm font-medium">{friendlyLabel(step.action_name)}</h3>
              </div>
              <Status value={step.status} />
            </div>
            {step.error_message && (
              <p
                className={`mt-3 text-xs ${step.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}
              >
                {step.error_message}
              </p>
            )}
            {step !== finalStep && step.status === "completed" && (
              <details className="workflow-upstream-result">
                <summary>View step result</summary>
                <ReadableResult
                  action={step.action_name}
                  value={step.output_json}
                  inputs={step.input_json}
                />
              </details>
            )}
            {step.verification_status && (
              <div className="mt-3 flex items-center gap-2 text-[10px]">
                Verification <Status value={step.verification_status} />
              </div>
            )}
            <div className="mt-3 text-[10px] text-muted-foreground">
              Started: {dateLabel(step.started_at)}
              <br />
              Completed: {dateLabel(step.completed_at)}
            </div>
          </div>
        ))}
      </details>
    </section>
  );
}

function RunMonitor({ initial }: { initial: Run }) {
  const queryClient = useQueryClient();
  const { data: run, error } = useQuery({
    ...queries.run(initial.id),
    initialData: initial,
    refetchInterval: (query) =>
      query.state.data?.status === "running" || query.state.data?.status === "pending"
        ? 1500
        : false,
  });
  useEffect(() => {
    if (run.status !== "running" && run.status !== "pending") {
      refreshProductsAfterRun(queryClient, run);
      if (
        run.steps.some(
          (step) => step.action_name === "reports.generate_excel" && step.status === "completed",
        )
      ) {
        void queryClient.invalidateQueries({ queryKey: ["report-history"] });
        void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      }
    }
  }, [queryClient, run]);
  return (
    <>
      {(run.status === "running" || run.status === "pending") && (
        <div className="notice mb-4" role="status">
          <LoaderCircle size={16} className="animate-spin" /> Backend execution is in progress.
          Results update automatically.
        </div>
      )}
      {error && (
        <div className="notice error mb-4" role="alert">
          Could not refresh execution status: {error.message}. Open the workflow run to check its
          recorded state.
        </div>
      )}
      <RunResults run={run} />
    </>
  );
}
