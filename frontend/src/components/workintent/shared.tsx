import { Component, Suspense, type ReactNode } from "react";
import { useQueryClient, useQueryErrorResetBoundary } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  AlertCircle,
  Inbox,
  Workflow,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";
import { friendlyLabel } from "@/lib/readable-data";
export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Workflow strokeWidth={2.4} />
      </span>
      <span>
        WebIntent<span className="text-primary">OS</span>
      </span>
    </div>
  );
}
export function Heading({
  title,
  description,
  eyebrow,
  children,
}: {
  title: string;
  description: string;
  eyebrow?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && (
          <div className="eyebrow">
            <Workflow size={13} />
            {eyebrow}
          </div>
        )}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </div>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <span className={`status-badge status-${value.replaceAll("_", "-")}`}>
      <span className="h-1 w-1 rounded-full bg-current" />
      {value.replaceAll("_", " ")}
    </span>
  );
}
export function Empty({
  title = "No results found",
  description = "Try adjusting your filters.",
  children,
}: {
  title?: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Inbox size={28} />
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Permission({ name, children }: { name: string; children: ReactNode }) {
  const { can } = useSession();
  return can(name) ? (
    children
  ) : (
    <Empty
      title="Permission denied"
      description={`Your account cannot ${friendlyLabel(name).toLowerCase()}. Contact an administrator if you need access.`}
    />
  );
}
export function SearchField({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-field">
      <Search />
      <input
        className="field"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function SelectField({
  label,
  value,
  onChange,
  options,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      className={`field ${className}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
export function Pagination({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const max = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="table-footer">
      <span>
        {total === 0
          ? "0 results"
          : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} results`}
      </span>
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <span>
          Page {page} of {max}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next page"
          disabled={page >= max}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
class Boundary extends Component<
  { children: ReactNode; retry: () => void },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (this.state.error)
      return (
        <div className="notice error">
          <AlertCircle size={18} />
          <div>
            <p>{this.state.error.message}</p>
            <Button
              className="mt-3"
              variant="outline"
              size="sm"
              onClick={() => {
                this.props.retry();
                this.setState({ error: null });
              }}
            >
              <RotateCcw />
              Try again
            </Button>
          </div>
        </div>
      );
    return this.props.children;
  }
}
export function DataBoundary({
  children,
  resetKey = "",
}: {
  children: ReactNode;
  resetKey?: string;
}) {
  const client = useQueryClient();
  const { reset } = useQueryErrorResetBoundary();
  return (
    <Boundary
      key={resetKey}
      retry={() => {
        reset();
        void client.invalidateQueries();
      }}
    >
      <Suspense
        fallback={
          <div className="grid gap-4 py-3" aria-label="Loading">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        }
      >
        {children}
      </Suspense>
    </Boundary>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children}</div>
    </div>
  );
}
