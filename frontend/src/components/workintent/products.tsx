import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Package,
  Plus,
  ArrowUpDown,
  Sparkles,
  Archive,
  Pencil,
  RotateCcw,
  Star,
  LoaderCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useSession } from "@/hooks/use-session";
import { queries, useApiMutation } from "@/hooks/use-api";
import { productsApi } from "@/api/products";
import { ApiError } from "@/api/client";
import { dateLabel, money } from "@/lib/workflow-rules";
import { changedProductFields, editableProduct } from "@/lib/product-edit";
import { productContextFilters, productContextSorting } from "@/lib/intent-context";
import type { Filters, Product, ProductInput } from "@/types";
import {
  Heading,
  Permission,
  SearchField,
  SelectField,
  DataBoundary,
  Status,
  Pagination,
  Field,
  Empty,
} from "./shared";
export function ProductsPage({
  filters,
  update,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
}) {
  const { context, setContext, can } = useSession();
  const categories = useQuery(queries.productCategories());
  const [detail, setDetail] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [archiving, setArchiving] = useState<Product | null>(null);
  const archiveMutation = useApiMutation(
    (id: string) => productsApi.archive(id),
    ["products", "product", "dashboard"],
  );
  const restore = useApiMutation(
    (id: string) => productsApi.update(id, { is_active: true }),
    ["products", "product", "dashboard"],
  );
  const selected = context.selected_product_ids || [];
  const updateFilters = (patch: Filters) => {
    const next = { ...filters, ...patch };
    setContext({
      ...context,
      current_route: "/products",
      active_filters: productContextFilters(next),
      current_sorting: productContextSorting(next),
    });
    update(patch);
  };
  const select = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    if (next.length > 10) {
      toast.error("Select up to 10 products.");
      return;
    }
    setContext({
      current_route: "/products",
      timezone: context.timezone,
      selected_product_ids: next,
      active_filters: productContextFilters(filters),
      current_sorting: productContextSorting(filters),
    });
  };
  return (
    <Permission name="products.view">
      <Heading
        title="Products"
        eyebrow="CATALOG"
        description="Explore your catalog, check stock, and compare products."
      >
        {can("products.create") && (
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Create product
          </Button>
        )}
      </Heading>
      <DataBoundary>
        <ProductOverview />
      </DataBoundary>
      <div className="filters">
        <SearchField
          placeholder="Search products…"
          value={String(filters["search"] || "")}
          onChange={(search) => updateFilters({ search, page: 1 })}
        />
        {categories.isPending ? (
          <div className="field flex items-center gap-2" role="status">
            <LoaderCircle size={14} className="animate-spin" /> Loading categories
          </div>
        ) : categories.error ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void categories.refetch()}
            title={categories.error.message}
          >
            Retry categories
          </Button>
        ) : (
          <SelectField
            label="Category"
            value={String(filters["category"] || "")}
            onChange={(category) => updateFilters({ category, page: 1 })}
            options={[
              { label: "All categories", value: "" },
              ...categories.data.map((category) => ({ label: category, value: category })),
              ...(filters["category"] && !categories.data.includes(String(filters["category"]))
                ? [
                    {
                      label: `${String(filters["category"])} (not in catalog)`,
                      value: String(filters["category"]),
                    },
                  ]
                : []),
            ]}
          />
        )}
        <SelectField
          label="Product status"
          value={filters["is_active"] === undefined ? "" : String(filters["is_active"])}
          onChange={(value) =>
            updateFilters({ is_active: value === "" ? undefined : value === "true", page: 1 })
          }
          options={[
            { label: "All statuses", value: "" },
            { label: "Active", value: "true" },
            { label: "Archived", value: "false" },
          ]}
        />
        <SelectField
          label="Sort products by"
          value={String(filters["sort_by"] || "name")}
          onChange={(sort_by) => updateFilters({ sort_by, page: 1 })}
          options={[
            { value: "name", label: "Name" },
            { value: "price", label: "Price" },
            { value: "rating", label: "Rating" },
            { value: "stock_quantity", label: "Stock" },
            { value: "created_at", label: "Created" },
          ]}
        />
        <Button
          variant="outline"
          size="icon"
          title="Reverse sort order"
          aria-label="Reverse sort order"
          onClick={() =>
            updateFilters({ sort_order: filters["sort_order"] === "desc" ? "asc" : "desc" })
          }
        >
          <ArrowUpDown />
        </Button>
      </div>
      <details className="mb-5 text-xs">
        <summary className="cursor-pointer text-muted-foreground">More filters</summary>
        <div className="filters mt-3">
          <input
            className="field w-32"
            type="number"
            min="0"
            step="0.01"
            aria-label="Minimum price"
            placeholder="Min price"
            value={String(filters["min_price"] || "")}
            onChange={(e) => updateFilters({ min_price: e.target.value, page: 1 })}
          />
          <input
            className="field w-32"
            type="number"
            min="0"
            step="0.01"
            aria-label="Maximum price"
            placeholder="Max price"
            value={String(filters["max_price"] || "")}
            onChange={(e) => updateFilters({ max_price: e.target.value, page: 1 })}
          />
          <SelectField
            label="Stock availability"
            value={filters["in_stock"] === undefined ? "" : String(filters["in_stock"])}
            onChange={(v) =>
              updateFilters({ in_stock: v === "" ? undefined : v === "true", page: 1 })
            }
            options={[
              { value: "", label: "Any availability" },
              { value: "true", label: "In stock" },
              { value: "false", label: "Out of stock" },
            ]}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              updateFilters({
                search: "",
                category: "",
                is_active: undefined,
                in_stock: undefined,
                min_price: "",
                max_price: "",
                page: 1,
              })
            }
          >
            <RotateCcw />
            Clear filters
          </Button>
        </div>
      </details>
      {selected.length > 0 && (
        <div className="notice mb-5 items-center justify-between">
          <div className="flex items-center gap-2">
            <Package size={16} />
            {selected.length} of 10 products selected
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setContext({ current_route: "/products", timezone: context.timezone })}
            >
              Clear
            </Button>
            <Button asChild size="sm">
              <Link to="/" search={{ prompt: "Compare these selected products." }}>
                <Sparkles />
                Compare selected
              </Link>
            </Button>
          </div>
        </div>
      )}
      <DataBoundary resetKey={JSON.stringify(filters)}>
        <ProductTable
          filters={filters}
          update={update}
          selected={selected}
          select={select}
          detail={setDetail}
          edit={setEditing}
          archive={setArchiving}
          restore={(id) => restore.mutate(id)}
        />
      </DataBoundary>
      <Sheet
        open={!!detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <SheetContent className="overflow-y-auto sm:max-w-lg">
          <SheetTitle>Product details</SheetTitle>
          <SheetDescription>Current catalog and inventory information.</SheetDescription>
          {detail && (
            <DataBoundary resetKey={detail}>
              <ProductDetails id={detail} />
            </DataBoundary>
          )}
        </SheetContent>
      </Sheet>
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogTitle>{editing === "new" ? "Create product" : "Edit product"}</DialogTitle>
          <DialogDescription>
            Prices are decimal amounts without a currency symbol.
          </DialogDescription>
          {editing && (
            <ProductForm
              key={editing === "new" ? "new" : editing.id}
              product={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!archiving}
        onOpenChange={(open) => {
          if (!open) setArchiving(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Archive {archiving?.name}?</DialogTitle>
          <DialogDescription>
            Archiving sets is_active=false. The product remains in the catalog and can be restored
            later; it is not permanently deleted.
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => setArchiving(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={archiveMutation.isPending}
              onClick={() => {
                if (archiving)
                  archiveMutation.mutate(archiving.id, {
                    onSuccess: () => {
                      toast.success("Product archived");
                      setArchiving(null);
                    },
                  });
              }}
            >
              <Archive />
              Archive product
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Permission>
  );
}
function ProductOverview() {
  const { data } = useSuspenseQuery(queries.dashboard());
  if (!data.products) return null;
  return (
    <div className="metric-grid summary-metric-grid">
      {[
        ["Total products", data.products.total],
        ["Active", data.products.active],
        ["Inactive", data.products.inactive],
        ["In stock", data.products.in_stock],
        ["Out of stock", data.products.out_of_stock],
      ].map(([label, value]) => (
        <div className="metric" key={label}>
          <p>{label}</p>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
function ProductTable({
  filters,
  update,
  selected,
  select,
  detail,
  edit,
  archive,
  restore,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
  selected: string[];
  select: (id: string) => void;
  detail: (id: string) => void;
  edit: (p: Product) => void;
  archive: (p: Product) => void;
  restore: (id: string) => void;
}) {
  const { can } = useSession();
  const { data } = useSuspenseQuery(
    queries.products({ page_size: 8, sort_by: "name", sort_order: "asc", ...filters }),
  );
  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>
                <span className="sr-only">Select product</span>
              </th>
              <th>Product</th>
              <th>Category</th>
              <th>Price</th>
              <th>Rating</th>
              <th>Stock</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr
                key={p.id}
                className={selected.includes(p.id) ? "table-row-selected" : ""}
                aria-selected={selected.includes(p.id)}
              >
                <td>
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    aria-label={`Select ${p.name}`}
                    checked={selected.includes(p.id)}
                    disabled={selected.length >= 10 && !selected.includes(p.id)}
                    onChange={() => select(p.id)}
                  />
                </td>
                <td>
                  <Button
                    variant="link"
                    className="h-auto p-0 text-xs font-medium text-foreground"
                    onClick={() => detail(p.id)}
                  >
                    {p.name}
                  </Button>
                </td>
                <td className="text-muted-foreground">{p.category}</td>
                <td className="font-mono">{money(p.price)}</td>
                <td>
                  <span className="flex items-center gap-1">
                    <Star size={11} className="text-warning" />
                    {p.rating}
                  </span>
                </td>
                <td>
                  <Status value={p.stock_quantity ? "in_stock" : "out_of_stock"} />
                  <span className="ml-2 text-[10px] text-muted-foreground">{p.stock_quantity}</span>
                </td>
                <td>
                  <Status value={p.is_active ? "active" : "archived"} />
                </td>
                <td>
                  {can("products.update") && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${p.name}`}
                      title="Edit product"
                      onClick={() => edit(p)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  )}
                  {p.is_active && can("products.delete") ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Archive ${p.name}`}
                      title="Archive product"
                      onClick={() => archive(p)}
                    >
                      <Archive className="size-3.5" />
                    </Button>
                  ) : !p.is_active && can("products.update") ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Restore ${p.name}`}
                      title="Restore product"
                      onClick={() => restore(p.id)}
                    >
                      <RotateCcw className="size-3.5" />
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <Empty
            title="No products match these filters"
            description="Change the search, price, category or status to see more products."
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
function ProductDetails({ id }: { id: string }) {
  const { data: p } = useSuspenseQuery(queries.product(id));
  return (
    <div className="mt-7">
      <span className="icon-tile tone-success mb-4">
        <Package size={18} />
      </span>
      <h2 className="text-xl font-semibold">{p.name}</h2>
      <p className="my-4 text-xs leading-6 text-muted-foreground">
        {p.description || "No description provided"}
      </p>
      <div className="detail-grid">
        <Field label="Price">{money(p.price)}</Field>
        <Field label="Category">{p.category}</Field>
        <Field label="Rating">{p.rating} / 5</Field>
        <Field label="Stock">{p.stock_quantity}</Field>
        <Field label="Status">
          <Status value={p.is_active ? "active" : "archived"} />
        </Field>
        <Field label="Last updated">{dateLabel(p.updated_at)}</Field>
      </div>
    </div>
  );
}
export function ProductForm({ product, onDone }: { product: Product | null; onDone: () => void }) {
  const [input, setInput] = useState<ProductInput>(
    product
      ? editableProduct(product)
      : {
          name: "",
          description: "",
          category: "Electronics",
          price: "",
          rating: 0,
          stock_quantity: 0,
          is_active: true,
        },
  );
  const [error, setError] = useState("");
  const save = useApiMutation(
    (value: ProductInput) =>
      product
        ? productsApi.update(product.id, changedProductFields(product, value))
        : productsApi.create(value),
    ["products", "product", "product-categories", "dashboard"],
  );
  return (
    <form
      className="form-grid"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          !input.name.trim() ||
          !input.category.trim() ||
          !/^\d+(\.\d{1,2})?$/.test(input.price) ||
          !Number.isFinite(input.rating) ||
          input.rating < 0 ||
          input.rating > 5 ||
          Math.abs(input.rating * 100 - Math.round(input.rating * 100)) > 1e-7 ||
          input.stock_quantity < 0 ||
          !Number.isInteger(input.stock_quantity) ||
          input.stock_quantity > 2147483647
        ) {
          setError(
            "Enter a name and category, non-negative decimal price, rating 0–5 with up to two decimals, and whole-number stock.",
          );
          return;
        }
        if (product && Object.keys(changedProductFields(product, input)).length === 0) {
          setError("Change at least one product field before saving.");
          return;
        }
        setError("");
        save.mutate(input, {
          onSuccess: () => {
            toast.success(product ? "Product updated" : "Product created");
            onDone();
          },
        });
      }}
    >
      <label>
        <span className="form-label">Name</span>
        <input
          className="field w-full"
          required
          maxLength={200}
          value={input.name}
          onChange={(e) => setInput({ ...input, name: e.target.value })}
        />
      </label>
      <label>
        <span className="form-label">Description</span>
        <textarea
          className="field h-20 w-full py-2"
          maxLength={10000}
          value={input.description}
          onChange={(e) => setInput({ ...input, description: e.target.value })}
        />
      </label>
      <label>
        <span className="form-label">Category</span>
        <input
          className="field w-full"
          required
          maxLength={100}
          value={input.category}
          onChange={(e) => setInput({ ...input, category: e.target.value })}
        />
      </label>
      <div className="detail-grid">
        <label>
          <span className="form-label">Price</span>
          <input
            className="field w-full"
            required
            type="number"
            min="0"
            step="0.01"
            value={input.price}
            onChange={(e) => setInput({ ...input, price: e.target.value })}
          />
        </label>
        <label>
          <span className="form-label">Rating</span>
          <input
            className="field w-full"
            type="number"
            min="0"
            max="5"
            step="0.01"
            value={input.rating}
            onChange={(e) => setInput({ ...input, rating: Number(e.target.value) })}
          />
        </label>
        <label>
          <span className="form-label">Stock quantity</span>
          <input
            className="field w-full"
            type="number"
            min="0"
            step="1"
            value={input.stock_quantity}
            onChange={(e) => setInput({ ...input, stock_quantity: Number(e.target.value) })}
          />
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-primary"
            checked={input.is_active}
            onChange={(e) => setInput({ ...input, is_active: e.target.checked })}
          />
          Active product
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {save.error && (
        <p className="form-error" role="alert">
          {save.error instanceof ApiError && save.error.status === 422 && save.error.details.length
            ? save.error.details
                .map((detail) => {
                  const issue = detail as { location?: (string | number)[]; message?: string };
                  const field =
                    issue.location?.filter((part) => part !== "body").join(".") || "Field";
                  return `${field}: ${issue.message || "Invalid value"}`;
                })
                .join("; ")
            : save.error.message}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <LoaderCircle className="animate-spin" />}Save product
        </Button>
      </DialogFooter>
    </form>
  );
}
