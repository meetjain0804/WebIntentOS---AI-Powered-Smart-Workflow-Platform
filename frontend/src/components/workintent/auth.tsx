import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authApi } from "@/api/auth";
import { DEMO_MODE } from "@/api/client";
import { useSession } from "@/hooks/use-session";
import { useApiMutation } from "@/hooks/use-api";
import { validPassword } from "@/lib/workflow-rules";
import { AuthLayout } from "./auth-layout";

export function AuthPage({ register = false }: { register?: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const { login } = useSession();
  const navigate = useNavigate();
  const signingIn = useApiMutation(({ email, password }: { email: string; password: string }) =>
    login(email, password),
  );
  const registering = useApiMutation((input: { name: string; email: string; password: string }) =>
    authApi.register(input),
  );
  const pending = signingIn.isPending || registering.isPending;
  const clearFeedback = () => {
    setError("");
    signingIn.reset();
    registering.reset();
  };
  const enter = (input: { email: string; password: string }) =>
    signingIn.mutate(input, {
      onSuccess: () => {
        void navigate({ to: "/" });
      },
    });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (register && !validPassword(password)) {
      setError("Password must be 12–128 characters and include letters and digits.");
      return;
    }
    if (register) {
      registering.mutate(
        { name: name.trim(), email: email.trim(), password },
        {
          onSuccess: () => {
            toast.success("Support account created. Sign in to continue.");
            void navigate({ to: "/login" });
          },
        },
      );
    } else {
      enter({ email: email.trim(), password });
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card">
        <div className="auth-card-icon">
          <LockKeyhole size={20} aria-hidden="true" />
        </div>
        <p className="auth-card-eyebrow">SECURE WORKSPACE ACCESS</p>
        <h2>{register ? "Create your account" : "Welcome back"}</h2>
        <p className="auth-card-description">
          {register
            ? "Create a Support account to start planning workflows."
            : "Sign in to continue to your WebIntentOS workspace."}
        </p>
        {DEMO_MODE && <p className="auth-demo-banner">Demo mode · Authentication is simulated</p>}

        <form className="auth-form" onSubmit={submit} aria-busy={pending}>
          {register && (
            <div className="auth-control">
              <label htmlFor="auth-name">Full name</label>
              <div className="auth-input-wrap">
                <UserRound size={17} aria-hidden="true" />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  disabled={pending}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    clearFeedback();
                  }}
                  placeholder="Your full name"
                />
              </div>
            </div>
          )}
          <div className="auth-control">
            <label htmlFor="auth-email">Email address</label>
            <div className="auth-input-wrap">
              <Mail size={17} aria-hidden="true" />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                disabled={pending}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  clearFeedback();
                }}
                placeholder="you@company.com"
              />
            </div>
          </div>
          <div className="auth-control">
            <label htmlFor="auth-password">Password</label>
            <div className="auth-input-wrap auth-password-wrap">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={register ? "new-password" : "current-password"}
                required
                minLength={register ? 12 : 1}
                maxLength={register ? 128 : undefined}
                disabled={pending}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  clearFeedback();
                }}
                placeholder={
                  register ? "12+ characters, letters and digits" : "Enter your password"
                }
              />
              <button
                className="auth-password-toggle"
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
            {register && (
              <p className="auth-hint">Use 12–128 characters with letters and numbers.</p>
            )}
          </div>
          {(error || signingIn.error || registering.error) && (
            <div className="auth-error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{error || signingIn.error?.message || registering.error?.message}</span>
            </div>
          )}
          <Button type="submit" className="auth-submit" disabled={pending}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            <span>
              {pending
                ? register
                  ? "Creating account…"
                  : "Signing in…"
                : register
                  ? "Create Support account"
                  : "Sign in"}
            </span>
            {!pending && <ArrowRight size={17} aria-hidden="true" />}
          </Button>
        </form>

        <p className="auth-switch">
          {register ? "Already have an account?" : "New to WebIntentOS?"}{" "}
          <Link to={register ? "/login" : "/register"}>
            {register ? "Sign in" : "Create an account"}
          </Link>
        </p>
        {DEMO_MODE && !register && (
          <div className="auth-demo">
            <p>Explore with a demonstration account</p>
            <div className="auth-demo-roles">
              {(["Admin", "Manager", "Support"] as const).map((role) => (
                <Button
                  key={role}
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    enter({
                      email: `${role.toLowerCase()}@demo.webintentos.test`,
                      password: "simulated-session-only",
                    })
                  }
                >
                  {role}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
      <p className="auth-form-footnote">
        <ShieldCheck size={14} aria-hidden="true" /> Human-approved workflows. Scoped permissions.
      </p>
    </AuthLayout>
  );
}
