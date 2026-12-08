import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, ClipboardList, ShieldCheck } from "lucide-react";
import { queries } from "@/hooks/use-api";
import { useSession } from "@/hooks/use-session";
import { dateLabel } from "@/lib/workflow-rules";
import type { AuditRecord, Draft, Run } from "@/types";
import { DataBoundary, Permission, Status } from "./shared";
import { friendlyLabel, friendlyValue, isVisibleField } from "@/lib/readable-data";
import { DraftDetail, RunById } from "./workflow-detail";
import { WorkflowTimeline } from "./workflow-timeline";

export function WorkflowExperience({ id, view }: { id: string; view: "draft" | "run" }) {
  return (
    <Permission name="workflows.view">
      <DataBoundary resetKey={`${view}:${id}`}>
        {view === "run" ? <RunExperience id={id} /> : <DraftExperience id={id} />}
      </DataBoundary>
    </Permission>
  );
}

function ExperienceHeader({ draft, run }: { draft: Draft; run?: Run }) {
  return (
    <header className="workflow-experience-header">
      <Link to="/workflows" search={{}} className="workflow-back">
        <ArrowLeft size={15} /> All workflows
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">WORKFLOW / {run ? "EXECUTION" : "REVIEW"}</p>
          <h1>{draft.workflow_name}</h1>
          <p className="workflow-instruction">{draft.original_prompt || "Structured workflow"}</p>
        </div>
        <Status
          value={
            run?.status ||
            (draft.status === "rejected"
              ? "rejected"
              : draft.requires_confirmation && !draft.approved
                ? "awaiting_approval"
                : "ready")
          }
        />
      </div>
      <div className="workflow-header-facts">
        <span>Created {dateLabel(draft.created_at)}</span>
        {run && <span>Started {dateLabel(run.started_at)}</span>}
      </div>
    </header>
  );
}

function UnderstandingPanel({ draft }: { draft: Draft }) {
  const intent = draft.intent_json;
  if (!intent || !intent["intent_name"]) return null;
  const filters =
    intent["filters"] && typeof intent["filters"] === "object"
      ? Object.entries(intent["filters"] as Record<string, unknown>).filter(
          ([key, value]) => value != null && value !== "" && key !== "page" && key !== "page_size",
        )
      : [];
  return (
    <section className="workflow-surface">
      <div className="workflow-section-heading">
        <div>
          <p className="eyebrow">UNDERSTOOD INSTRUCTION</p>
          <h2>What the AI understood</h2>
        </div>
      </div>
      <div className="workflow-understanding">
        <div>
          <span>Goal</span>
          <strong>{String(intent["intent_name"]).replaceAll("_", " ")}</strong>
        </div>
        <div>
          <span>Domain</span>
          <strong>{String(intent["entity_type"] || "Application")}</strong>
        </div>
        <div>
          <span>Expected result</span>
          <strong>
            {String(intent["expected_output"] || "Workflow result").replaceAll("_", " ")}
          </strong>
        </div>
      </div>
      {filters.length > 0 && (
        <p className="mt-4 text-xs text-muted-foreground">
          Filters:{" "}
          {filters
            .map(([key, value]) => `${friendlyLabel(key)}: ${friendlyValue(value, key)}`)
            .join(" · ")}
        </p>
      )}
    </section>
  );
}

function AuditTrail({ runId, live = false }: { runId?: string; live?: boolean }) {
  const { can } = useSession();
  const { data, isLoading, error } = useQuery({
    ...queries.audit({ workflow_run_id: runId, page_size: 20 }),
    enabled: Boolean(runId && can("audit.view")),
    refetchInterval: live ? 1500 : false,
  });
  if (!runId)
    return (
      <p className="text-sm text-muted-foreground">Audit events will appear after execution.</p>
    );
  if (!can("audit.view"))
    return <p className="text-sm text-muted-foreground">Your account cannot view audit history.</p>;
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading audit history…</p>;
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  return (
    <>
      {data?.items.length ? (
        <ol className="workflow-audit-list">
          {data.items.map((item: AuditRecord) => (
            <li key={item.id}>
              <div>
                <strong>{friendlyLabel(item.action_name)}</strong>
                <Status value={item.status} />
              </div>
              <p>
                {dateLabel(item.created_at)} ·{" "}
                {item.user_name || (item.user_id ? "Account user" : "System")}
              </p>
              <p>{friendlyLabel(item.resource_type)}</p>
              {item.action_name === "products.update" && <AuditStateChange record={item} />}
              {item.details != null &&
              typeof item.details === "object" &&
              typeof (item.details as Record<string, unknown>)["verification_status"] ===
                "string" ? (
                <p className="mt-2">
                  Result check:{" "}
                  <Status
                    value={String((item.details as Record<string, unknown>)["verification_status"])}
                  />
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          No audit entries are available for this run yet.
        </p>
      )}
      <Link to="/audit" search={{ workflow_run_id: runId }} className="workflow-back mt-4">
        Open full audit history <ArrowUpRight size={14} />
      </Link>
    </>
  );
}

function AuditStateChange({ record }: { record: AuditRecord }) {
  if (
    !record.before_state ||
    !record.after_state ||
    typeof record.before_state !== "object" ||
    typeof record.after_state !== "object"
  )
    return null;
  const before = record.before_state as Record<string, unknown>;
  const after = record.after_state as Record<string, unknown>;
  const changed = Object.keys(after).filter(
    (key) => isVisibleField(key) && JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  if (!changed.length) return null;
  return (
    <div className="workflow-audit-change">
      <p className="font-semibold">Changed fields</p>
      {changed.map((key) => (
        <p key={key}>
          {friendlyLabel(key)}: {friendlyValue(before[key], key)} → {friendlyValue(after[key], key)}
        </p>
      ))}
    </div>
  );
}

function DraftExperience({ id }: { id: string }) {
  const { data: draft } = useSuspenseQuery(queries.draft(id));
  const { data: actions = [] } = useQuery(queries.actions());
  const navigate = useNavigate();
  return (
    <div className="workflow-experience">
      <ExperienceHeader draft={draft} />
      <div className="workflow-experience-grid">
        <main>
          <UnderstandingPanel draft={draft} />
          <section className="workflow-surface">
            <div className="workflow-section-heading">
              <div>
                <p className="eyebrow">THE PLAN</p>
                <h2>How this workflow runs</h2>
              </div>
              <span>{draft.steps.length} actions</span>
            </div>
            <WorkflowTimeline draft={draft} actions={actions} />
          </section>
          <section className="workflow-surface">
            <div className="workflow-section-heading">
              <div>
                <p className="eyebrow">DECISION</p>
                <h2>Review and continue</h2>
              </div>
            </div>
            <DraftDetail
              draft={draft}
              compactPlan
              onExecuted={(run) =>
                void navigate({
                  to: "/workflow/$workflowId",
                  params: { workflowId: run.id },
                  search: { view: "run" },
                })
              }
            />
          </section>
        </main>
        <aside className="workflow-experience-aside">
          <section className="workflow-surface">
            <ShieldCheck size={19} className="text-primary" />
            <h2>Before execution</h2>
            <p>
              Access and inputs are checked again at execution time. Approval only records consent;
              execution is a separate action.
            </p>
            {draft.requires_confirmation && (
              <p className="workflow-approval-note">This workflow requires explicit approval.</p>
            )}
          </section>
          <section className="workflow-surface">
            <ClipboardList size={19} className="text-primary" />
            <h2>Audit trail</h2>
            <AuditTrail />
          </section>
        </aside>
      </div>
    </div>
  );
}

function RunExperience({ id }: { id: string }) {
  const { data: run, error } = useQuery({
    ...queries.run(id),
    refetchInterval: (query) =>
      query.state.data?.status === "running" || query.state.data?.status === "pending"
        ? 1500
        : false,
  });
  if (error)
    return (
      <div className="notice error" role="alert">
        {error.message}
      </div>
    );
  if (!run) return <p className="p-6 text-sm text-muted-foreground">Loading workflow run…</p>;
  return <RunExperienceLoaded run={run} />;
}

function RunExperienceLoaded({ run }: { run: Run }) {
  const { data: draft } = useSuspenseQuery(queries.draft(run.draft_id));
  const { data: actions = [] } = useQuery(queries.actions());
  const completed = run.steps.filter((step) => step.status === "completed").length;
  return (
    <div className="workflow-experience">
      <ExperienceHeader draft={draft} run={run} />
      <div className="workflow-experience-grid">
        <main>
          <section className="workflow-surface">
            <div className="workflow-section-heading">
              <div>
                <p className="eyebrow">ACTUAL DATA</p>
                <h2>Results and verification</h2>
              </div>
            </div>
            <div className="workflow-progress-track">
              <span
                style={{
                  width: `${draft.steps.length ? (completed / draft.steps.length) * 100 : 0}%`,
                }}
              />
            </div>
            <RunById id={run.id} />
          </section>
          <details className="workflow-surface workflow-detail-disclosure">
            <summary>Plan and step dependencies</summary>
            <UnderstandingPanel draft={draft} />
            <WorkflowTimeline draft={draft} run={run} actions={actions} />
          </details>
        </main>
        <aside className="workflow-experience-aside">
          <section className="workflow-surface">
            <ClipboardList size={19} className="text-primary" />
            <h2>Execution history</h2>
            <p>Started {dateLabel(run.started_at)}</p>
            {run.completed_at && <p>Finished {dateLabel(run.completed_at)}</p>}
            <Link to="/workflows" search={{ tab: "runs" }} className="workflow-back mt-4">
              View all runs <ArrowUpRight size={14} />
            </Link>
          </section>
          <section className="workflow-surface">
            <ShieldCheck size={19} className="text-primary" />
            <h2>Audit trail</h2>
            <AuditTrail
              runId={run.id}
              live={run.status === "running" || run.status === "pending"}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}
