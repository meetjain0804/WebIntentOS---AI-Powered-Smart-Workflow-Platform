import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Sparkles,
  Package,
  CreditCard,
  FileSpreadsheet,
  Workflow,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/use-session";
import { queries } from "@/hooks/use-api";
import { Heading, DataBoundary, Status } from "@/components/workintent/shared";
import { SalesMetrics } from "@/components/workintent/reports";
import { dateLabel, money } from "@/lib/workflow-rules";
import { pageHead, validateListSearch } from "@/lib/page-head";
export const Route = createFileRoute("/dashboard")({
  validateSearch: validateListSearch,
  head: () =>
    pageHead(
      "Overview",
      "Your accessible workflow activity, capabilities, and explicitly scoped sales summaries.",
    ),
  component: Overview,
});
function Overview() {
  const { user, can, context, setContext } = useSession();
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/dashboard" });
  const range = {
    start_date: String(filters["start_date"] || ""),
    end_date: String(filters["end_date"] || ""),
  };
  return (
    <>
      <Heading
        title={`Good to see you, ${user?.name.split(" ")[0] || "there"}.`}
        eyebrow="WORKSPACE OVERVIEW"
        description="Your operations, connected through intent."
      />
      <section className="dashboard-intent-hero" aria-label="Plan with AI">
        <div>
          <p className="eyebrow">
            <Sparkles size={14} /> INTENT COMMAND CENTER
          </p>
          <h2>Describe your goal. Review the actions.</h2>
          <p>
            WebIntentOS plans a permission-aware workflow for you to inspect before anything runs.
          </p>
        </div>
        <Button asChild onClick={() => setContext({ ...context, current_route: "/dashboard" })}>
          <Link to="/" search={{}}>
            Describe your goal <ArrowRight size={16} />
          </Link>
        </Button>
      </section>
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            to: "/products" as const,
            permission: "products.view",
            icon: Package,
            title: "Products",
            tone: "success",
            detail: "Explore and compare your catalog",
          },
          {
            to: "/payments" as const,
            permission: "payments.view",
            icon: CreditCard,
            title: "Payments",
            tone: "warning",
            detail: "Inspect transactions and failures",
          },
          {
            to: "/reports" as const,
            permission: "reports.view",
            icon: FileSpreadsheet,
            title: "Reports",
            tone: "primary",
            detail: "Review sales and export results",
          },
        ]
          .filter((item) => can(item.permission))
          .map((item) => (
            <Button
              key={item.to}
              asChild
              variant="outline"
              className="h-auto justify-start gap-3 whitespace-normal py-5"
            >
              <Link to={item.to} search={{}}>
                <span className={`icon-tile tone-${item.tone}`}>
                  <item.icon />
                </span>
                <span className="text-left">
                  <span className="block text-xs font-semibold">{item.title}</span>
                  <span className="mt-1 block text-[10px] text-muted-foreground">
                    {item.detail}
                  </span>
                </span>
                <ArrowUpRight className="ml-auto shrink-0 text-muted-foreground" />
              </Link>
            </Button>
          ))}
      </div>
      <section className="activity-section">
        <h2 className="section-title mb-4">Operational snapshot</h2>
        <DataBoundary>
          <DashboardActivity />
        </DataBoundary>
      </section>
      <section className="activity-section">
        <details>
          <summary className="section-title cursor-pointer">Available capabilities</summary>
          <DataBoundary>
            <Capabilities />
          </DataBoundary>
        </details>
      </section>
      {can("reports.view") && (
        <section className="activity-section">
          <h2 className="section-title mb-4">Sales summary</h2>
          <div className="filters">
            <label className="text-xs">
              From{" "}
              <input
                type="date"
                className="field ml-2"
                aria-label="Overview start date"
                value={range.start_date}
                onChange={(e) => {
                  void navigate({
                    search: (previous) => ({ ...previous, start_date: e.target.value }),
                  });
                }}
              />
            </label>
            <label className="text-xs">
              To{" "}
              <input
                type="date"
                className="field ml-2"
                aria-label="Overview end date"
                value={range.end_date}
                onChange={(e) => {
                  void navigate({
                    search: (previous) => ({ ...previous, end_date: e.target.value }),
                  });
                }}
              />
            </label>
          </div>
          {range.start_date && range.end_date && range.start_date <= range.end_date ? (
            <DataBoundary resetKey={JSON.stringify(range)}>
              <SalesMetrics range={range} />
            </DataBoundary>
          ) : (
            <p className="text-xs text-muted-foreground">
              Choose an explicit, valid date range to view the sales summary.
            </p>
          )}
        </section>
      )}
      <div className="footer-note">
        <ShieldCheck size={12} />
        Only activity and capabilities accessible to your account are shown.
      </div>
    </>
  );
}
function DashboardActivity() {
  const { data } = useSuspenseQuery(queries.dashboard());
  const metrics = [
    data.products && ["Total products", data.products.total],
    data.products && ["Active products", data.products.active],
    data.payments && ["Total payments", data.payments.total],
    data.payments && ["Successful payments", data.payments.successful],
    data.payments && ["Failed payments", data.payments.failed],
    data.workflows && ["Workflow executions", data.workflows.total_runs],
    data.workflows && ["Failed executions", data.workflows.failed_runs],
    data.workflows && ["Pending approvals", data.workflows.pending_approvals],
  ].filter(Boolean) as [string, number][];
  return (
    <>
      {data.workflows && data.workflows.pending_approvals > 0 && (
        <div className="dashboard-alerts">
          <Link to="/workflows" search={{ tab: "drafts" }} className="dashboard-alert">
            <ShieldCheck size={17} />
            <span>
              <strong>{data.workflows.pending_approvals} pending approvals</strong>
              <small>Review proposed actions before execution</small>
            </span>
            <ArrowUpRight size={15} />
          </Link>
        </div>
      )}
      <div className="metric-grid">
        {metrics.map(([label, value]) => (
          <div className="metric" key={label}>
            <p>{label}</p>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {data.workflows && (
          <section className="context-panel dashboard-visual-panel dashboard-workflow-panel p-4">
            <h3 className="section-title mb-3">Workflow status</h3>
            <StatusBars
              values={[
                ["Completed", data.workflows.completed_runs],
                ["Failed", data.workflows.failed_runs],
                ["Running", data.workflows.running_runs],
              ]}
            />
          </section>
        )}
        {data.payments && (
          <section className="context-panel dashboard-visual-panel dashboard-payment-panel p-4">
            <h3 className="section-title mb-3">Payment outcomes</h3>
            <StatusBars
              values={[
                ["Successful", data.payments.successful],
                ["Failed", data.payments.failed],
                ["Pending", data.payments.pending],
                ["Refunded", data.payments.refunded],
              ]}
            />
            <p className="mt-3 text-[11px] text-muted-foreground">
              Successful amount: {money(data.payments.successful_amount)}
            </p>
          </section>
        )}
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <ActivityList
          title="Recent workflow executions"
          items={data.recent_runs.map((run) => ({
            label: run.workflow_name,
            detail: dateLabel(run.started_at),
            status: run.status,
            target: { kind: "run" as const, id: run.id },
          }))}
        />
        <ActivityList
          title="Pending approvals"
          items={data.pending_drafts.map((draft) => ({
            label: draft.workflow_name,
            detail: dateLabel(draft.created_at),
            status: "awaiting_approval",
            target: { kind: "draft" as const, id: draft.id },
          }))}
        />
        <ActivityList
          title="Recent payment failures"
          items={data.recent_payment_failures.map((payment) => ({
            label: payment.payment_reference,
            detail: money(payment.amount),
            status: "failed",
            target: { kind: "payment" as const, id: payment.id },
          }))}
        />
        <ActivityList
          title="Recent reports"
          items={data.recent_reports.map((report) => ({
            label: report.report_name,
            detail: report.created_by + " · " + dateLabel(report.created_at),
            status: "completed",
            target: { kind: "report" as const, id: report.id },
          }))}
        />
      </div>
    </>
  );
}
function StatusBars({ values }: { values: [string, number][] }) {
  const total = values.reduce((sum, [, count]) => sum + count, 0);
  return (
    <div className="grid gap-2">
      {values.map(([label, count]) => (
        <div key={label} className="text-[11px]">
          <div className="mb-1 flex justify-between">
            <span>{label}</span>
            <strong>{count}</strong>
          </div>
          <div className="h-2 overflow-hidden rounded bg-secondary">
            <div
              className={`h-2 rounded ${label === "Failed" ? "bg-destructive" : label === "Completed" || label === "Successful" ? "bg-success" : "bg-primary"}`}
              style={{ width: `${total ? (count / total) * 100 : 0}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
function ActivityList({
  title,
  items,
}: {
  title: string;
  items: {
    label: string;
    detail: string;
    status: string;
    target: { kind: "run" | "draft" | "payment" | "report"; id: string };
  }[];
}) {
  return (
    <section className="context-panel p-4">
      <h3 className="section-title mb-3">{title}</h3>
      {items.length ? (
        items.map((item) => (
          <div key={`${item.target.kind}-${item.target.id}`} className="dashboard-activity-row">
            <div>
              {item.target.kind === "run" || item.target.kind === "draft" ? (
                <Link
                  to="/workflow/$workflowId"
                  params={{ workflowId: item.target.id }}
                  search={{ view: item.target.kind }}
                  className="dashboard-activity-link"
                >
                  {item.label}
                </Link>
              ) : item.target.kind === "payment" ? (
                <Link
                  to="/payments"
                  search={{ payment_id: item.target.id }}
                  className="dashboard-activity-link"
                >
                  {item.label}
                </Link>
              ) : (
                <Link to="/reports" search={{}} className="dashboard-activity-link">
                  {item.label}
                </Link>
              )}
              <p>{item.detail}</p>
            </div>
            <Status value={item.status} />
          </div>
        ))
      ) : (
        <p className="text-[11px] text-muted-foreground">No recent activity</p>
      )}
    </section>
  );
}
function Capabilities() {
  const { data } = useSuspenseQuery(queries.actions());
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.map((a) => (
        <div key={a.name} className="flex gap-3 border-b border-border pb-4">
          <Workflow className="mt-1 shrink-0 text-primary" size={15} />
          <div>
            <p className="text-xs font-medium">{a.description}</p>
            {a.requires_confirmation && (
              <span className="status-badge status-pending mt-2">Confirmation required</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
