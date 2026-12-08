import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/workintent/workspace";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/")({
  validateSearch: (raw: Record<string, unknown>): { prompt?: string } =>
    typeof raw["prompt"] === "string" ? { prompt: raw["prompt"].slice(0, 4000) } : {},
  head: () =>
    pageHead(
      "WebIntentOS – Intent-Based Web Navigation",
      "Turn intent into action with reviewed, permission-aware workflows.",
    ),
  component: Index,
});
function Index() {
  const { prompt } = Route.useSearch();
  return <Workspace {...(prompt ? { prompt } : {})} />;
}
