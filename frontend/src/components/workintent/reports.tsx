import { useSuspenseQuery } from "@tanstack/react-query";
import { FileSpreadsheet, Download, Info, LoaderCircle, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { queries, useApiMutation } from "@/hooks/use-api";
import { reportsApi, downloadReport, type DateRange } from "@/api/reports";
import { useSession } from "@/hooks/use-session";
import { money, dateLabel } from "@/lib/workflow-rules";
import type { Filters } from "@/types";
import { Heading, Permission, DataBoundary, Empty } from "./shared";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

function utcDateRange(days?: number): DateRange {
  const today = new Date();
  const end_date = today.toISOString().slice(0, 10);
  const start = days
    ? new Date(today.getTime() - (days - 1) * 86400000)
    : new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  return { start_date: start.toISOString().slice(0, 10), end_date };
}
export function SalesMetrics({ range, className = "" }: { range: DateRange; className?: string }) {
  const { data } = useSuspenseQuery(queries.summary(range));
  return (
    <div className={`metric-grid ${className}`}>
      <div className="metric">
        <p>Total revenue</p>
        <strong>{money(data.total_revenue)}</strong>
      </div>
      <div className="metric">
        <p>Total orders</p>
        <strong>{data.total_orders}</strong>
      </div>
      <div className="metric">
        <p>Successful payments</p>
        <strong>{data.successful_payments}</strong>
      </div>
      <div className="metric">
        <p>Failed payments</p>
        <strong>{data.failed_payments}</strong>
      </div>
      <div className="metric">
        <p>Average order value</p>
        <strong>{money(data.average_order_value)}</strong>
      </div>
    </div>
  );
}
export function ReportsPage({
  filters,
  update,
}: {
  filters: Filters;
  update: (patch: Filters) => void;
}) {
  const { can, addReport } = useSession();
  const defaults = utcDateRange();
  const range = {
    start_date: String(filters["start_date"] || defaults.start_date),
    end_date: String(filters["end_date"] || defaults.end_date),
  };
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(range.start_date) &&
    /^\d{4}-\d{2}-\d{2}$/.test(range.end_date) &&
    range.start_date <= range.end_date;
  const exporting = useApiMutation(
    (dates: DateRange) => reportsApi.export(dates),
    ["report-history", "summary", "dashboard"],
  );
  const download = useApiMutation(({ id, name }: { id: string; name: string }) =>
    downloadReport(id, name),
  );
  return (
    <Permission name="reports.view">
      <Heading
        title="Sales reports"
        eyebrow="REPORTING"
        description="An explicit date range. A clear view of your sales."
      >
        {can("reports.generate") && (
          <Button
            disabled={!valid || exporting.isPending}
            onClick={() =>
              exporting.mutate(range, {
                onSuccess: (report) => {
                  addReport(report);
                  toast.success("Excel report created");
                },
              })
            }
          >
            {exporting.isPending ? <LoaderCircle className="animate-spin" /> : <FileSpreadsheet />}
            {exporting.isPending ? "Creating export…" : "Export Excel"}
          </Button>
        )}
      </Heading>
      <div className="filters report-filter-panel">
        <CalendarDays size={16} className="text-muted-foreground" />
        {(
          [
            ["Last 7 days", 7],
            ["Last 30 days", 30],
            ["Current month", 0],
          ] as const
        ).map(([label, days]) => (
          <Button
            key={label}
            variant={
              range.start_date ===
                (days ? utcDateRange(days).start_date : utcDateRange().start_date) &&
              range.end_date === (days ? utcDateRange(days).end_date : utcDateRange().end_date)
                ? "secondary"
                : "outline"
            }
            size="sm"
            onClick={() => {
              const dates = days ? utcDateRange(days) : utcDateRange();
              update({ start_date: dates.start_date, end_date: dates.end_date });
            }}
          >
            {label}
          </Button>
        ))}
        <label className="flex items-center gap-2 text-xs">
          From
          <input
            className="field"
            type="date"
            aria-label="Report start date"
            value={range.start_date}
            onChange={(e) => update({ start_date: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-xs">
          To
          <input
            className="field"
            type="date"
            aria-label="Report end date"
            value={range.end_date}
            onChange={(e) => update({ end_date: e.target.value })}
          />
        </label>
        <span className="text-[10px] text-muted-foreground">Inclusive UTC calendar dates</span>
      </div>
      {!valid ? (
        <p className="form-error" role="alert">
          Choose valid dates with the end date on or after the start date.
        </p>
      ) : (
        <>
          <DataBoundary resetKey={JSON.stringify(range)}>
            <SalesMetrics range={range} className="summary-metric-grid" />
          </DataBoundary>
          <section className="activity-section report-chart-panel">
            <h2 className="section-title mb-4">Revenue and order trends</h2>
            <DataBoundary resetKey={JSON.stringify(range)}>
              <SalesTrends range={range} />
            </DataBoundary>
          </section>
        </>
      )}
      <div className="notice mt-5">
        <Info size={18} className="shrink-0" />
        <div>
          <p>Revenue sums successful payments. Refunded payments are excluded, not subtracted.</p>
          <p className="mt-1">
            Order metrics use order creation dates. Filters use inclusive UTC calendar dates.
          </p>
        </div>
      </div>
      {exporting.error && (
        <p className="form-error mt-4" role="alert">
          {exporting.error.message}
        </p>
      )}
      {exporting.isSuccess && exporting.data && (
        <div className="notice mt-4" role="status">
          <FileSpreadsheet size={18} />
          <div>
            <strong>{exporting.data.report_name} is ready.</strong>
            <p>Saved to report history from the selected date range.</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              disabled={download.isPending}
              onClick={() =>
                download.mutate({ id: exporting.data.id, name: exporting.data.report_name })
              }
            >
              <Download size={14} /> Download Excel
            </Button>
          </div>
        </div>
      )}
      {download.error && (
        <p className="form-error mt-3" role="alert">
          {download.error.message}
        </p>
      )}
      <section className="activity-section">
        <div className="section-heading">
          <h2 className="section-title">Report history</h2>
        </div>
        <DataBoundary>
          <ReportHistoryTable download={download} />
        </DataBoundary>
      </section>
    </Permission>
  );
}

function SalesTrends({ range }: { range: DateRange }) {
  const { data } = useSuspenseQuery(queries.trends(range));
  if (!data.length) return <Empty title="No activity in this range" />;
  const points = data.map((point) => ({ ...point, revenue: Number(point.revenue) }));
  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label="Revenue and order trends from database records"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points}>
          <CartesianGrid stroke="var(--border)" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              color: "var(--foreground)",
            }}
          />
          <Legend />
          <Line
            type="monotone"
            dataKey="revenue"
            name="Revenue"
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Line
            type="monotone"
            dataKey="orders"
            name="Orders"
            stroke="var(--success)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ReportHistoryTable({
  download,
}: {
  download: { isPending: boolean; mutate: (value: { id: string; name: string }) => void };
}) {
  const { data } = useSuspenseQuery(queries.reportHistory({ page_size: 50 }));
  if (!data.items.length)
    return (
      <Empty
        title="No reports yet"
        description="Create an Excel export or complete an approved report workflow."
      />
    );
  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Report</th>
              <th>Type</th>
              <th>Created by</th>
              <th>Date range</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((report) => (
              <tr key={report.id}>
                <td>
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet size={16} className="text-primary" />
                    {report.report_name}
                  </span>
                </td>
                <td>{report.report_type}</td>
                <td>{report.created_by}</td>
                <td>
                  {report.start_date && report.end_date
                    ? `${report.start_date} to ${report.end_date}`
                    : "Earlier report"}
                </td>
                <td className="text-muted-foreground">{dateLabel(report.created_at)}</td>
                <td>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={download.isPending}
                    onClick={() => download.mutate({ id: report.id, name: report.report_name })}
                  >
                    <Download /> Download
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
