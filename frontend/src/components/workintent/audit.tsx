import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ShieldCheck, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queries } from "@/hooks/use-api";
import { dateLabel } from "@/lib/workflow-rules";
import type { AuditRecord, Filters } from "@/types";
import { friendlyLabel, friendlyValue, isVisibleField } from "@/lib/readable-data";
import {
  Heading,
  Permission,
  SearchField,
  SelectField,
  DataBoundary,
  Status,
  Pagination,
  Empty,
} from "./shared";
export function AuditPage({
  filters,
  update,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
}) {
  return (
    <Permission name="audit.view">
      <Heading
        title="Audit history"
        eyebrow="TRACEABILITY"
        description="An inspectable record of actions, outcomes, and state changes."
      />
      <div className="filters">
        <SearchField
          placeholder="Filter action name…"
          value={String(filters["action_name"] || "")}
          onChange={(action_name) => update({ action_name, page: 1 })}
        />
        <SelectField
          label="Audit status"
          value={String(filters["status"] || "")}
          onChange={(status) => update({ status, page: 1 })}
          options={["All statuses", "completed", "failed", "pending", "running", "skipped"].map(
            (label, i) => ({ label, value: i === 0 ? "" : label }),
          )}
        />
        <input
          className="field"
          aria-label="Resource type"
          placeholder="Resource type"
          value={String(filters["resource_type"] || "")}
          onChange={(e) => update({ resource_type: e.target.value, page: 1 })}
        />
        {Object.entries(filters).some(
          ([key, value]) => key !== "page" && value !== undefined && value !== "",
        ) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              update({
                action_name: "",
                status: "",
                resource_type: "",
                user_id: "",
                workflow_run_id: "",
                correlation_id: "",
                start_date: "",
                end_date: "",
                page: 1,
              })
            }
          >
            <RotateCcw size={14} /> Clear filters
          </Button>
        )}
      </div>
      <details className="mb-6 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Scope & date filters</summary>
        <div className="filters mt-3">
          <input
            className="field"
            type="date"
            aria-label="Audit start date"
            value={String(filters["start_date"] || "")}
            onChange={(e) => update({ start_date: e.target.value, page: 1 })}
          />
          <input
            className="field"
            type="date"
            aria-label="Audit end date"
            value={String(filters["end_date"] || "")}
            onChange={(e) => update({ end_date: e.target.value, page: 1 })}
          />
        </div>
      </details>
      <DataBoundary resetKey={JSON.stringify(filters)}>
        <AuditTable filters={filters} update={update} />
      </DataBoundary>
      <p className="mt-5 flex items-center gap-2 text-[11px] text-muted-foreground">
        <ShieldCheck size={14} />
        The server controls ownership scope. This list contains only records accessible to your
        account.
      </p>
    </Permission>
  );
}
function AuditTable({ filters, update }: { filters: Filters; update: (patch: Filters) => void }) {
  const { data } = useSuspenseQuery(queries.audit({ page_size: 10, ...filters }));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = data.items.find((item) => item.id === selectedId);
  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="data-table audit-table">
          <thead>
            <tr>
              <th>Action</th>
              <th>Status</th>
              <th>Resource</th>
              <th>Actor</th>
              <th>When</th>
              <th>
                <span className="sr-only">View details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((item) => (
              <tr key={item.id}>
                <td className="font-medium">{friendlyLabel(item.action_name)}</td>
                <td>
                  <Status value={item.status} />
                </td>
                <td>{friendlyLabel(item.resource_type)}</td>
                <td>{item.user_name || (item.user_id ? "Account user" : "System")}</td>
                <td>
                  <time dateTime={item.created_at}>{dateLabel(item.created_at)}</time>
                </td>
                <td>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={selectedId === item.id}
                    onClick={() => setSelectedId(selectedId === item.id ? null : item.id)}
                  >
                    {selectedId === item.id ? "Close" : "View"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <Empty
            title="No accessible audit records"
            description="Actions within your account scope will appear here."
          />
        )}
      </div>
      {selected && <AuditDetail record={selected} />}
      <Pagination
        page={data.page}
        total={data.total}
        pageSize={data.page_size}
        onPage={(page) => {
          setSelectedId(null);
          update({ page });
        }}
      />
    </div>
  );
}

function AuditDetail({ record }: { record: AuditRecord }) {
  const details =
    record.details && typeof record.details === "object"
      ? (record.details as Record<string, unknown>)
      : {};
  const message = details["message"] ?? details["reason"] ?? details["error_message"];
  return (
    <section className="audit-detail-panel" aria-label="Selected audit event">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{friendlyLabel(record.action_name)}</h3>
        <Status value={record.status} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {dateLabel(record.created_at)} ·{" "}
        {record.user_name || (record.user_id ? "Account user" : "System")}
      </p>
      {message != null && <p className="mt-3 text-sm">{friendlyValue(message)}</p>}
      {typeof details["verification_status"] === "string" && (
        <p className="mt-3 text-sm">
          Result check: <Status value={String(details["verification_status"])} />
        </p>
      )}
      <StateComparison before={record.before_state} after={record.after_state} />
      {record.workflow_run_id && (
        <Link
          to="/workflow/$workflowId"
          params={{ workflowId: record.workflow_run_id }}
          search={{ view: "run" }}
          className="mt-4 inline-flex text-sm text-primary hover:underline"
        >
          View related workflow
        </Link>
      )}
    </section>
  );
}
function StateComparison({ before, after }: { before: unknown; after: unknown }) {
  if (!before && !after) return null;
  const oldValue = before && typeof before === "object" ? (before as Record<string, unknown>) : {};
  const newValue = after && typeof after === "object" ? (after as Record<string, unknown>) : {};
  const fields = [...new Set([...Object.keys(oldValue), ...Object.keys(newValue)])].filter(
    (field) =>
      isVisibleField(field) &&
      !["updated_at", "created_at"].includes(field) &&
      JSON.stringify(oldValue[field]) !== JSON.stringify(newValue[field]),
  );
  if (!fields.length)
    return <p className="mt-2 text-muted-foreground">No field changes recorded.</p>;
  return (
    <div className="table-scroll mt-3">
      <table className="data-table">
        <thead>
          <tr>
            <th>Field</th>
            <th>Previous</th>
            <th>Updated</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field}>
              <td>{friendlyLabel(field)}</td>
              <td className="break-words whitespace-normal">
                {friendlyValue(oldValue[field], field)}
              </td>
              <td className="break-words whitespace-normal">
                {friendlyValue(newValue[field], field)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
import { useState } from "react";
