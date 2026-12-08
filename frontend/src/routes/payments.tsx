import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PaymentsPage } from "@/components/workintent/payments";
import { pageHead, validateListSearch } from "@/lib/page-head";
export const Route = createFileRoute("/payments")({
  validateSearch: validateListSearch,
  head: () =>
    pageHead(
      "Payments",
      "Investigate payment failures and inspect transaction timelines with WebIntentOS.",
    ),
  component: Payments,
});
function Payments() {
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/payments" });
  return (
    <PaymentsPage
      filters={filters}
      update={(patch) => {
        void navigate({ search: (previous) => ({ ...previous, ...patch }) });
      }}
    />
  );
}
