import { createFileRoute } from "@tanstack/react-router";
import { WorkflowExperience } from "@/components/workintent/workflow-experience";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/workflow/$workflowId")({
  validateSearch: (search: Record<string, unknown>) => ({
    view: search["view"] === "run" ? ("run" as const) : ("draft" as const),
  }),
  head: () => pageHead("Workflow detail", "Review, approve and inspect workflow execution."),
  component: WorkflowRoute,
});

function WorkflowRoute() {
  const { workflowId } = Route.useParams();
  const { view } = Route.useSearch();
  return <WorkflowExperience id={workflowId} view={view} />;
}
