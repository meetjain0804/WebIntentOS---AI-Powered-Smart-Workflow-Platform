import {
  AlertCircle,
  Check,
  Circle,
  Clock3,
  LoaderCircle,
  ShieldAlert,
  SkipForward,
} from "lucide-react";
import { useSession } from "@/hooks/use-session";
import type { Action, Draft, Run, RunStep, WorkflowStep } from "@/types";
import { Status } from "./shared";
import { friendlyLabel } from "@/lib/readable-data";
import { stepSummary, stepTitle } from "@/lib/workflow-presentation";

type VisualState =
  | "pending"
  | "ready"
  | "waiting for approval"
  | "running"
  | "completed"
  | "failed"
  | "skipped"
  | "blocked";

export function stepVisualState(step: WorkflowStep, draft: Draft, run?: Run): VisualState {
  const result = run?.steps.find(
    (item) =>
      item.step_key === step.key ||
      (item.action_name === step.action_name && item.step_number === draft.steps.indexOf(step) + 1),
  );
  if (result) return result.status;
  if (run?.status === "failed") return "blocked";
  if (draft.status === "rejected") return "blocked";
  if (draft.requires_confirmation && !draft.approved) return "waiting for approval";
  if (run) return "pending";
  return step.depends_on.length ? "pending" : "ready";
}

function StepIcon({ state }: { state: VisualState }) {
  if (state === "running") return <LoaderCircle size={18} className="animate-spin" />;
  if (state === "completed") return <Check size={18} />;
  if (state === "failed" || state === "blocked") return <AlertCircle size={18} />;
  if (state === "waiting for approval") return <ShieldAlert size={18} />;
  if (state === "skipped") return <SkipForward size={18} />;
  if (state === "ready") return <Circle size={18} />;
  return <Clock3 size={18} />;
}

function duration(step?: RunStep): string | null {
  if (!step?.started_at || !step.completed_at) return null;
  const seconds = Math.max(
    0,
    Math.round((Date.parse(step.completed_at) - Date.parse(step.started_at)) / 1000),
  );
  return Number.isFinite(seconds) ? `${seconds}s` : null;
}

export function WorkflowTimeline({
  draft,
  run,
  actions,
}: {
  draft: Draft;
  run?: Run;
  actions: Action[];
}) {
  const { can } = useSession();
  return (
    <ol className="workflow-timeline" aria-label="Workflow execution plan">
      {draft.steps.map((step, index) => {
        const result = run?.steps.find(
          (item) => item.step_key === step.key || item.step_number === index + 1,
        );
        const metadata = actions.find((action) => action.name === step.action_name);
        const state = stepVisualState(step, draft, run);
        return (
          <li
            className={`workflow-timeline-item workflow-state-${state.replaceAll(" ", "-")}`}
            key={step.key}
          >
            <span className="workflow-timeline-rail" aria-hidden="true">
              <StepIcon state={state} />
            </span>
            <article className="workflow-step-panel">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="workflow-step-kicker">STEP {String(index + 1).padStart(2, "0")}</p>
                  <h3 className="workflow-step-title">{stepTitle(step)}</h3>
                </div>
                <Status value={state.replaceAll(" ", "_")} />
              </div>
              <p className="workflow-step-summary">
                {stepSummary(result?.input_json ? { ...step, inputs: result.input_json } : step)}
              </p>
              <div className="workflow-step-meta">
                <span>
                  {metadata ? friendlyLabel(metadata.required_permission) : "Checking access"}
                  {metadata && (
                    <strong
                      className={
                        can(metadata.required_permission) ? "text-success" : "text-destructive"
                      }
                    >
                      {" "}
                      · {can(metadata.required_permission) ? "Allowed" : "Denied"}
                    </strong>
                  )}
                </span>
                {metadata && <span>{friendlyLabel(metadata.risk)} impact</span>}
                {metadata?.requires_confirmation && (
                  <span className="text-warning">Approval required</span>
                )}
                {duration(result) && <span>Duration: {duration(result)}</span>}
              </div>
              {step.depends_on.length > 0 && (
                <p className="workflow-dependency">
                  After{" "}
                  {step.depends_on
                    .map((key) => {
                      const source = draft.steps.find((item) => item.key === key);
                      return source ? stepTitle(source) : "an earlier step";
                    })
                    .join(", ")}
                  {step.input_refs && Object.keys(step.input_refs).length > 0
                    ? " · Uses its results"
                    : ""}
                </p>
              )}
              {result?.error_message && (
                <div className="notice error mt-3" role="alert">
                  {result.error_message}
                </div>
              )}
              {result?.verification_status && (
                <p className="mt-3 text-xs">
                  Result verification: <Status value={result.verification_status} />
                </p>
              )}
            </article>
          </li>
        );
      })}
    </ol>
  );
}
