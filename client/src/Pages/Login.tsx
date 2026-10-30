import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import FormField from "../components/FormField";
import Notice from "../components/Notice";
import { parseApiError, useLogin } from "../api/auth";
import { clearAuthNotice, readAuthNotice } from "../api/session";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const justRegistered = location.state?.registered === true;
  // Set by ProtectedRoute when it bounced the user here
  const redirectTo: string = location.state?.from ?? "/chat";

  const [form, setForm] = useState({ email: "", password: "" });
  const login = useLogin();

  // Set by endSession when the token expired; show it once
  const [sessionExpired] = useState(() => readAuthNotice() === "expired");
  useEffect(() => clearAuthNotice(), []);

  const { message, fieldErrors } = login.isError
    ? parseApiError(login.error)
    : { message: "", fieldErrors: {} as Record<string, string> };

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();

    login.mutate(form, {
      onSuccess: () => navigate(redirectTo, { replace: true }),
    });
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to continue your conversations."
      footer={
        <>
          Don't have an account?{" "}
          <Link to="/register" className="font-medium text-accent-ink hover:underline">
            Sign up
          </Link>
        </>
      }
    >
      {justRegistered && !login.isError && (
        <Notice tone="success">Account created. You can log in now.</Notice>
      )}

      {sessionExpired && !login.isError && (
        <Notice tone="warning">Your session expired. Please log in again.</Notice>
      )}

      {message && <Notice tone="error">{message}</Notice>}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={handleChange}
          error={fieldErrors.email}
        />
        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={form.password}
          onChange={handleChange}
          error={fieldErrors.password}
        />

        <button
          type="submit"
          disabled={login.isPending}
          className="btn btn-primary mt-2 w-full"
        >
          {login.isPending ? "Logging in..." : "Log in"}
        </button>
      </form>
    </AuthLayout>
  );
}
