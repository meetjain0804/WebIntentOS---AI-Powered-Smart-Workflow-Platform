import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ProductsPage } from "@/components/workintent/products";
import { pageHead, validateListSearch } from "@/lib/page-head";
export const Route = createFileRoute("/products")({
  validateSearch: validateListSearch,
  head: () =>
    pageHead("Products", "Search, compare, and manage your product catalog with WebIntentOS."),
  component: Products,
});
function Products() {
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/products" });
  return (
    <ProductsPage
      filters={filters}
      update={(patch) => {
        void navigate({ search: (previous) => ({ ...previous, ...patch }) });
      }}
    />
  );
}
