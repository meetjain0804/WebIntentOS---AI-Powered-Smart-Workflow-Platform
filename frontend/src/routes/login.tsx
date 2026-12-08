import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/workintent/auth";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/login")({
  head: () =>
    pageHead(
      "Sign In",
      "Sign in to your WebIntentOS workspace to plan and execute permission-aware workflows.",
    ),
  component: Login,
});
function Login() {
  return <AuthPage />;
}
