import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { WorkflowsPage } from "@/components/workintent/workflows";
import { pageHead, validateListSearch } from "@/lib/page-head";
export const Route = createFileRoute("/workflows")({
  validateSearch: validateListSearch,
  head: () =>
    pageHead(
      "Workflows",
      "Review workflow drafts, record approvals, and inspect execution history with WebIntentOS.",
    ),
  component: Workflows,
});
function Workflows() {
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/workflows" });
  return (
    <WorkflowsPage
      filters={filters}
      update={(patch) => {
        void navigate({ search: (previous) => ({ ...previous, ...patch }) });
      }}
    />
  );
}
