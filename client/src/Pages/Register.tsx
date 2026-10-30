import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import FormField from "../components/FormField";
import Notice from "../components/Notice";
import { parseApiError, useRegister } from "../api/auth";

export default function Register() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const register = useRegister();

  const { message, fieldErrors } = register.isError
    ? parseApiError(register.error)
    : { message: "", fieldErrors: {} as Record<string, string> };

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();

    register.mutate(form, {
      onSuccess: () => navigate("/login", { state: { registered: true } }),
    });
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start chatting in less than a minute."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-accent-ink hover:underline">
            Log in
          </Link>
        </>
      }
    >
      {message && <Notice tone="error">{message}</Notice>}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormField
          label="Username"
          name="username"
          autoComplete="username"
          placeholder="yourname"
          value={form.username}
          onChange={handleChange}
          error={fieldErrors.username}
        />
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
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={form.password}
          onChange={handleChange}
          error={fieldErrors.password}
        />
        <FormField
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat your password"
          value={form.confirmPassword}
          onChange={handleChange}
          error={fieldErrors.confirmPassword}
        />

        <button
          type="submit"
          disabled={register.isPending}
          className="btn btn-primary mt-2 w-full"
        >
          {register.isPending ? "Creating account..." : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
