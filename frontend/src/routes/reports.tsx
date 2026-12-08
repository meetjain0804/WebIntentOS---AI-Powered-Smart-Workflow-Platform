import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ReportsPage } from "@/components/workintent/reports";
import { pageHead, validateListSearch } from "@/lib/page-head";
export const Route = createFileRoute("/reports")({
  validateSearch: validateListSearch,
  head: () =>
    pageHead(
      "Sales Reports",
      "Inspect date-range sales summaries and create authenticated Excel exports with WebIntentOS.",
    ),
  component: Reports,
});
function Reports() {
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/reports" });
  return (
    <ReportsPage
      filters={filters}
      update={(patch) => {
        void navigate({ search: (previous) => ({ ...previous, ...patch }) });
      }}
    />
  );
}
