import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowUpDown,
  ArrowUpRight,
  CreditCard,
  Sparkles,
  Clock,
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { queries } from "@/hooks/use-api";
import { useSession } from "@/hooks/use-session";
import type { Filters } from "@/types";
import { money, dateLabel } from "@/lib/workflow-rules";
import { paymentContextFilters, paymentContextSorting } from "@/lib/intent-context";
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
export function PaymentsPage({
  filters,
  update,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
}) {
  const { context, setContext } = useSession();
  const updateFilters = (patch: Filters) => {
    const next = { ...filters, ...patch };
    setContext({
      ...context,
      current_route: "/payments",
      active_filters: paymentContextFilters(next),
      current_sorting: paymentContextSorting(next),
    });
    update(patch);
  };
  const paymentId = typeof filters["payment_id"] === "string" ? filters["payment_id"] : null;
  const [detail, setDetail] = useState<string | null>(paymentId);
  useEffect(() => {
    if (paymentId) setDetail(paymentId);
  }, [paymentId]);
  return (
    <Permission name="payments.view">
      <Heading
        title="Payments"
        eyebrow="TRANSACTIONS"
        description="Find transactions and understand the story behind every payment."
      />
      <DataBoundary>
        <PaymentOverview />
      </DataBoundary>
      <div className="filters">
        <SearchField
          placeholder="Search payment reference…"
          value={String(filters["search"] || "")}
          onChange={(search) => updateFilters({ search, page: 1 })}
        />
        <SelectField
          label="Payment status"
          value={String(filters["status"] || "")}
          onChange={(status) => updateFilters({ status, page: 1 })}
          options={["All statuses", "pending", "successful", "failed", "refunded"].map(
            (label, i) => ({ label, value: i === 0 ? "" : label }),
          )}
        />
        <SelectField
          label="Sort payments by"
          value={String(filters["sort_by"] || "created_at")}
          onChange={(sort_by) => updateFilters({ sort_by, page: 1 })}
          options={[
            { value: "created_at", label: "Created date" },
            { value: "amount", label: "Amount" },
            { value: "payment_reference", label: "Reference" },
            { value: "status", label: "Status" },
          ]}
        />
        <Button
          variant="outline"
          size="icon"
          title="Reverse sort order"
          aria-label="Reverse sort order"
          onClick={() =>
            updateFilters({ sort_order: filters["sort_order"] === "asc" ? "desc" : "asc" })
          }
        >
          <ArrowUpDown />
        </Button>
      </div>
      <details className="mb-5 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Date & amount filters</summary>
        <div className="filters mt-3">
          <label className="text-[10px] text-muted-foreground">
            From
            <input
              className="field ml-2"
              type="date"
              aria-label="Payment start date"
              value={String(filters["start_date"] || "")}
              onChange={(e) => updateFilters({ start_date: e.target.value, page: 1 })}
            />
          </label>
          <label className="text-[10px] text-muted-foreground">
            To
            <input
              className="field ml-2"
              type="date"
              aria-label="Payment end date"
              value={String(filters["end_date"] || "")}
              onChange={(e) => updateFilters({ end_date: e.target.value, page: 1 })}
            />
          </label>
          <input
            className="field w-28"
            type="number"
            min="0"
            step="0.01"
            aria-label="Minimum amount"
            placeholder="Min amount"
            value={String(filters["min_amount"] || "")}
            onChange={(e) => updateFilters({ min_amount: e.target.value, page: 1 })}
          />
          <input
            className="field w-28"
            type="number"
            min="0"
            step="0.01"
            aria-label="Maximum amount"
            placeholder="Max amount"
            value={String(filters["max_amount"] || "")}
            onChange={(e) => updateFilters({ max_amount: e.target.value, page: 1 })}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              updateFilters({
                search: "",
                status: "",
                start_date: "",
                end_date: "",
                min_amount: "",
                max_amount: "",
                page: 1,
              })
            }
          >
            <RotateCcw />
            Clear filters
          </Button>
        </div>
      </details>
      <DataBoundary resetKey={JSON.stringify(filters)}>
        <PaymentTable filters={filters} update={update} detail={setDetail} />
      </DataBoundary>
      <Sheet
        open={!!detail}
        onOpenChange={(open) => {
          if (!open) {
            setDetail(null);
            if (filters["payment_id"]) update({ payment_id: undefined });
          }
        }}
      >
        <SheetContent className="overflow-y-auto sm:max-w-xl">
          <SheetTitle>Payment investigation</SheetTitle>
          <SheetDescription>Payment details, event history and failure context.</SheetDescription>
          {detail && (
            <DataBoundary resetKey={detail}>
              <PaymentDetails id={detail} />
            </DataBoundary>
          )}
        </SheetContent>
      </Sheet>
    </Permission>
  );
}
function PaymentOverview() {
  const { data } = useSuspenseQuery(queries.dashboard());
  if (!data.payments) return null;
  return (
    <div className="metric-grid">
      {[
        ["Total payments", data.payments.total],
        ["Successful", data.payments.successful],
        ["Failed", data.payments.failed],
        ["Pending", data.payments.pending],
        ["Refunded", data.payments.refunded],
      ].map(([label, value]) => (
        <div className="metric" key={label}>
          <p>{label}</p>
          <strong>{value}</strong>
        </div>
      ))}
      <div className="metric">
        <p>Successful amount</p>
        <strong>{money(data.payments.successful_amount)}</strong>
      </div>
    </div>
  );
}
function PaymentTable({
  filters,
  update,
  detail,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
  detail: (id: string) => void;
}) {
  const { data } = useSuspenseQuery(
    queries.payments({ page_size: 10, sort_by: "created_at", sort_order: "desc", ...filters }),
  );
  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Payment reference</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Method</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="flex items-center gap-3">
                    <span
                      className={`icon-tile ${p.status === "failed" ? "tone-warning" : "tone-info"}`}
                    >
                      <CreditCard size={14} />
                    </span>
                    <Button
                      variant="link"
                      className="h-auto p-0 font-mono text-xs text-foreground"
                      onClick={() => detail(p.id)}
                    >
                      {p.payment_reference}
                    </Button>
                  </div>
                </td>
                <td className="font-mono">{money(p.amount)}</td>
                <td>
                  <Status value={p.status} />
                </td>
                <td className="text-muted-foreground">{p.payment_method}</td>
                <td className="text-muted-foreground">{dateLabel(p.created_at)}</td>
                <td>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="View payment"
                    aria-label={`Inspect ${p.payment_reference}`}
                    onClick={() => detail(p.id)}
                  >
                    <ArrowUpRight />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <Empty
            title="No payments match these filters"
            description="Try another reference, date range, amount or status."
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
function PaymentDetails({ id }: { id: string }) {
  const { data: p } = useSuspenseQuery(queries.payment(id));
  const { context, setContext, can } = useSession();
  return (
    <div className="mt-7">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-mono text-xl font-semibold">{p.payment_reference}</h2>
        <Status value={p.status} />
      </div>
      <div className="detail-grid">
        <Field label="Amount">{money(p.amount)}</Field>
        <Field label="Payment method">{p.payment_method}</Field>
        <Field label="Created">{dateLabel(p.created_at)}</Field>
        <Field label="Updated">{dateLabel(p.updated_at)}</Field>
      </div>
      {can("payments.investigate") && (
        <Button
          asChild
          className="my-6 w-full"
          onClick={() =>
            setContext({
              ...context,
              current_route: "/payments",
              timezone: context.timezone,
              selected_payment_id: p.id,
              selected_payment_reference: p.payment_reference,
            })
          }
        >
          <Link
            to="/"
            search={{ prompt: `Investigate why payment ${p.payment_reference} failed.` }}
          >
            <Sparkles />
            Investigate with AI
          </Link>
        </Button>
      )}
      <h3 className="section-title mb-5 mt-6 flex items-center gap-2">
        <Clock size={15} />
        Event timeline
      </h3>
      <DataBoundary>
        <PaymentTimeline id={id} />
      </DataBoundary>
      {p.status === "failed" && can("payments.investigate") && (
        <>
          <h3 className="section-title mb-4 mt-7">Failure context</h3>
          <DataBoundary>
            <FailureContext id={id} />
          </DataBoundary>
        </>
      )}
    </div>
  );
}
function PaymentTimeline({ id }: { id: string }) {
  const { data } = useSuspenseQuery(queries.events(id));
  return data.length ? (
    <div className="timeline">
      {[...data]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((e) => (
          <div className="timeline-item" key={e.id}>
            <p className="text-xs font-medium">{e.event_type.replaceAll("_", " ")}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{dateLabel(e.created_at)}</p>
            <p className="mt-2 text-xs leading-5">{e.message || "No event description recorded"}</p>
            <span className="chip mt-2 font-mono text-[9px]">{e.event_code}</span>
          </div>
        ))}
    </div>
  ) : (
    <Empty title="No payment events" description="No events have been recorded for this payment." />
  );
}
function FailureContext({ id }: { id: string }) {
  const { data } = useSuspenseQuery(queries.failure(id));
  return (
    <div>
      <div className="notice warning">
        <AlertCircle size={18} className="shrink-0" />
        <div>
          <p className="font-medium">
            {String(data["failure_reason"] || data["cause"] || "Failure details available")}
          </p>
          {data["recommendation"] ? <p className="mt-2">{String(data["recommendation"])}</p> : null}
        </div>
      </div>
    </div>
  );
}
