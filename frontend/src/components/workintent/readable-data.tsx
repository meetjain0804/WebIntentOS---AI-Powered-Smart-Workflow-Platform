import type { ReactNode } from "react";

import { friendlyLabel, friendlyValue, isVisibleField } from "@/lib/readable-data";

export function ReadableData({
  value,
  empty = "No results to show yet.",
  depth = 0,
}: {
  value: unknown;
  empty?: string;
  depth?: number;
}): ReactNode {
  if (value == null || value === "")
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  if (Array.isArray(value)) {
    if (!value.length) return <p className="text-sm text-muted-foreground">No matching records.</p>;
    return (
      <div className="grid gap-2">
        {value.slice(0, 20).map((item, index) => (
          <div key={index} className="rounded-lg border border-border p-3 text-sm">
            {typeof item === "object" && item !== null && (
              <p className="mb-2 font-medium">
                {friendlyValue(
                  (item as Record<string, unknown>)["name"] ??
                    (item as Record<string, unknown>)["payment_reference"] ??
                    `Record ${index + 1}`,
                )}
              </p>
            )}
            <ReadableData value={item} depth={depth + 1} />
          </div>
        ))}
        {value.length > 20 && (
          <p className="text-xs text-muted-foreground">
            Showing the first 20 of {value.length} records.
          </p>
        )}
      </div>
    );
  }
  if (typeof value !== "object") return <p className="text-sm">{friendlyValue(value)}</p>;
  if (depth > 3)
    return (
      <p className="text-sm text-muted-foreground">
        Additional details are available in the related record.
      </p>
    );
  const entries = Object.entries(value as Record<string, unknown>).filter(([key]) =>
    isVisibleField(key),
  );
  if (!entries.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
      {entries.map(([key, item]) => (
        <div key={key} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{friendlyLabel(key)}</dt>
          <dd className="mt-1 break-words text-foreground">
            {item !== null && typeof item === "object" ? (
              <ReadableData value={item} depth={depth + 1} />
            ) : (
              friendlyValue(item, key)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
