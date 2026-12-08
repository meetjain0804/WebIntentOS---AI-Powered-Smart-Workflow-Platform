import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/workintent/auth";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/register")({
  head: () =>
    pageHead(
      "Create Account",
      "Create a Support account for the WebIntentOS smart workflow platform.",
    ),
  component: Register,
});
function Register() {
  return <AuthPage register />;
}
