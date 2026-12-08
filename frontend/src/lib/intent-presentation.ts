export type IntentField = { label: string; value: string };

function display(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value).replaceAll("_", " ");
}

export function interpretationFields(intent: Record<string, unknown>): IntentField[] {
  const fields: IntentField[] = [];
  const add = (label: string, value: unknown) => {
    if (value !== null && value !== undefined && value !== "")
      fields.push({ label, value: display(value) });
  };
  add("Operation", intent["intent_name"]);
  const entities = intent["entities"];
  if (entities && typeof entities === "object") {
    Object.entries(entities as Record<string, unknown>).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        if (value.length) {
          const names = value.filter(
            (item) => typeof item === "string" && !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(item),
          );
          add(
            key === "product_references" ? "Products mentioned" : key.replaceAll("_", " "),
            names.length ? names.join(", ") : `${value.length} selected products`,
          );
        }
      } else if (key !== "use_selection") add(key.replaceAll("_", " "), value);
    });
  }
  for (const group of ["filters", "sorting", "dates", "product_updates"] as const) {
    const value = intent[group];
    if (value && typeof value === "object") {
      Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
        if (
          item !== null &&
          item !== undefined &&
          item !== "" &&
          !["page", "page_size", "basis"].includes(key)
        )
          add(key.replaceAll("_", " "), item);
      });
    }
  }
  return fields;
}

export function clarifiedInstruction(original: string, answer: string): string {
  return `${original.trim()}\nAdditional details: ${answer.trim()}`;
}
