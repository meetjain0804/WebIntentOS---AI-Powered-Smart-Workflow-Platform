import type { Draft, IntentContext, PlanInput } from "@/types";
export function canExecute(draft: Draft, permission: boolean): boolean {
  return (
    permission &&
    draft.status !== "rejected" &&
    (!draft.requires_confirmation || draft.approved === true)
  );
}
export function validPassword(value: string): boolean {
  return value.length >= 12 && value.length <= 128 && /[a-z]/i.test(value) && /\d/.test(value);
}
export function planInput(message: string, context: IntentContext): PlanInput {
  if (!message.trim() || message.length > 4000)
    throw new Error("Enter an instruction of 1–4,000 characters.");
  if ((context.selected_product_ids?.length ?? 0) > 10)
    throw new Error("Select no more than 10 products.");
  return {
    message: message.trim(),
    context: {
      current_route: context.current_route,
      timezone: context.timezone,
      ...(context.selected_product_ids?.length
        ? { selected_product_ids: context.selected_product_ids }
        : {}),
      ...(context.selected_payment_id ? { selected_payment_id: context.selected_payment_id } : {}),
      ...(context.selected_payment_reference
        ? { selected_payment_reference: context.selected_payment_reference }
        : {}),
      ...(context.active_filters ? { active_filters: context.active_filters } : {}),
      ...(context.current_sorting ? { current_sorting: context.current_sorting } : {}),
      ...(context.conversation_history?.length
        ? {
            conversation_history: context.conversation_history
              .slice(-6)
              .map((e) => ({ role: e.role, content: e.content.slice(0, 2000) })),
          }
        : {}),
    },
  };
}
export function money(value: string): string {
  const [whole = "0", fraction = "00"] = value.split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction.padEnd(2, "0").slice(0, 2)}`;
}
export function dateLabel(value: string | null | undefined): string {
  return value
    ? new Date(value).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      }) + " UTC"
    : "—";
}
