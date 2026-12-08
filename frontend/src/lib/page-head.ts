export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · WebIntentOS` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · WebIntentOS` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
export function validateListSearch(
  raw: Record<string, unknown>,
): Record<string, string | number | boolean | undefined> {
  const result: Record<string, string | number | boolean | undefined> = {};
  const strings = [
    "search",
    "category",
    "min_price",
    "max_price",
    "status",
    "start_date",
    "end_date",
    "min_amount",
    "max_amount",
    "sort_by",
    "sort_order",
    "action_name",
    "resource_type",
    "user_id",
    "workflow_run_id",
    "payment_id",
    "correlation_id",
    "tab",
  ];
  for (const key of strings) {
    if (typeof raw[key] === "string" && raw[key] !== "") result[key] = raw[key];
  }
  for (const key of ["page", "page_size"]) {
    if (raw[key] !== undefined)
      result[key] = Math.max(
        1,
        Math.min(key === "page_size" ? 100 : 100000, Number(raw[key]) || 1),
      );
  }
  for (const key of ["in_stock", "is_active"]) {
    if (raw[key] === true || raw[key] === "true") result[key] = true;
    if (raw[key] === false || raw[key] === "false") result[key] = false;
  }
  return result;
}
