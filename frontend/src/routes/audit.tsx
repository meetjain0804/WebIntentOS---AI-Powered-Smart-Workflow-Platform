import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AuditPage } from "@/components/workintent/audit";
import { pageHead, validateListSearch } from "@/lib/page-head";
export const Route = createFileRoute("/audit")({
  validateSearch: validateListSearch,
  head: () =>
    pageHead(
      "Audit History",
      "Inspect permission-scoped action history and before-and-after states with WebIntentOS.",
    ),
  component: Audit,
});
function Audit() {
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/audit" });
  return (
    <AuditPage
      filters={filters}
      update={(patch) => {
        void navigate({ search: (previous) => ({ ...previous, ...patch }) });
      }}
    />
  );
}
