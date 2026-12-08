import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Workflow, ArrowUpRight, Plus, ListChecks, Play, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queries } from "@/hooks/use-api";
import { dateLabel } from "@/lib/workflow-rules";
import type { Filters } from "@/types";
import { Heading, Permission, Status, DataBoundary, Pagination, Empty } from "./shared";
export function WorkflowsPage({
  filters,
  update,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
}) {
  const tab = filters["tab"] === "runs" ? "runs" : "drafts";
  return (
    <Permission name="workflows.view">
      <Heading
        title="Workflows"
        eyebrow="ORCHESTRATION"
        description="Review immutable drafts and inspect every execution, step by step."
      >
        <Button asChild>
          <Link to="/" search={{}}>
            <Plus />
            Create a new plan
          </Link>
        </Button>
      </Heading>
      <nav className="tab-bar" aria-label="Workflow views">
        <Link
          to="/workflows"
          search={{ tab: "drafts", page: 1 }}
          className={tab === "drafts" ? "active" : ""}
        >
          <ListChecks size={14} />
          Drafts
        </Link>
        <Link
          to="/workflows"
          search={{ tab: "runs", page: 1 }}
          className={tab === "runs" ? "active" : ""}
        >
          <Play size={14} />
          Runs
        </Link>
      </nav>
      <DataBoundary resetKey={JSON.stringify(filters)}>
        {tab === "drafts" ? (
          <DraftTable filters={filters} update={update} />
        ) : (
          <RunTable filters={filters} update={update} />
        )}
      </DataBoundary>
      <p className="mt-5 flex items-center gap-2 text-[11px] text-muted-foreground">
        <ShieldCheck size={14} />
        Drafts are immutable. Repeated execution returns the existing run; create a new plan for a
        new operation.
      </p>
    </Permission>
  );
}
function DraftTable({ filters, update }: { filters: Filters; update: (patch: Filters) => void }) {
  const { data } = useSuspenseQuery(
    queries.drafts({ page: Number(filters["page"] || 1), page_size: 10 }),
  );
  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Original instruction</th>
              <th>Steps</th>
              <th>Approval state</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((d) => (
              <tr key={d.draft_id}>
                <td>
                  <div className="flex items-center gap-3">
                    <span className="icon-tile tone-primary">
                      <Workflow size={14} />
                    </span>
                    <Link
                      to="/workflow/$workflowId"
                      params={{ workflowId: d.draft_id }}
                      search={{ view: "draft" }}
                      className="text-xs text-foreground hover:text-primary"
                    >
                      {d.workflow_name}
                    </Link>
                  </div>
                </td>
                <td className="max-w-52 truncate text-muted-foreground">
                  {d.original_prompt || "Structured draft"}
                </td>
                <td>{d.steps.length}</td>
                <td>
                  <Status
                    value={
                      d.status === "rejected"
                        ? "rejected"
                        : d.requires_confirmation
                          ? d.approved
                            ? "approved"
                            : "awaiting_approval"
                          : "ready"
                    }
                  />
                </td>
                <td className="text-muted-foreground">{dateLabel(d.created_at)}</td>
                <td>
                  <Button asChild variant="ghost" size="icon">
                    <Link
                      to="/workflow/$workflowId"
                      params={{ workflowId: d.draft_id }}
                      search={{ view: "draft" }}
                      aria-label={`Review ${d.workflow_name}`}
                    >
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <Empty title="No drafts yet" description="Submit an instruction in the AI Workspace." />
        )}
      </div>
      <Pagination
        page={data.page}
        total={data.total}
        pageSize={data.page_size}
        onPage={(page) => update({ page })}
      />
    </div>
  );
}
function RunTable({ filters, update }: { filters: Filters; update: (patch: Filters) => void }) {
  const { data } = useSuspenseQuery(
    queries.runs({ page: Number(filters["page"] || 1), page_size: 10 }),
  );
  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Status</th>
              <th>Steps</th>
              <th>Duration</th>
              <th>Started</th>
              <th>Completed</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link
                    to="/workflow/$workflowId"
                    params={{ workflowId: r.id }}
                    search={{ view: "run" }}
                    className="text-xs font-medium text-foreground hover:text-primary"
                  >
                    {r.workflow_name || "Workflow execution"}
                  </Link>
                </td>
                <td>
                  <Status value={r.status} />
                </td>
                <td>
                  {r.steps.filter((step) => step.status === "completed").length} completed ·{" "}
                  {r.steps.filter((step) => step.status === "failed").length} failed ·{" "}
                  {r.steps.filter((step) => step.status === "skipped").length} skipped
                </td>
                <td>
                  {r.completed_at
                    ? `${Math.max(0, Math.round((Date.parse(r.completed_at) - Date.parse(r.started_at)) / 1000))}s`
                    : "Running"}
                </td>
                <td className="text-muted-foreground">{dateLabel(r.started_at)}</td>
                <td className="text-muted-foreground">{dateLabel(r.completed_at)}</td>
                <td>
                  <Button asChild variant="ghost" size="icon">
                    <Link
                      to="/workflow/$workflowId"
                      params={{ workflowId: r.id }}
                      search={{ view: "run" }}
                      aria-label="Inspect workflow execution"
                    >
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <Empty
            title="No executions yet"
            description="Run an approved workflow to see its results here."
          />
        )}
      </div>
      <Pagination
        page={data.page}
        total={data.total}
        pageSize={data.page_size}
        onPage={(page) => update({ page })}
      />
    </div>
  );
}
