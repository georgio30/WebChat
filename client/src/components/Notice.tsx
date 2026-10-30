import type { ReactNode } from "react";

const TONES = {
  success: "border-success-line bg-success-soft text-success",
  error: "border-danger-line bg-danger-soft text-danger",
  warning: "border-warning-line bg-warning-soft text-warning",
};

interface NoticeProps {
  tone: keyof typeof TONES;
  children: ReactNode;
}

// Inline message above a form: success, error, or a warning like "session expired"
export default function Notice({ tone, children }: NoticeProps) {
  return (
    <p
      // Errors interrupt screen readers; the others wait their turn
      role={tone === "error" ? "alert" : "status"}
      className={`mb-5 rounded-lg border px-3.5 py-2.5 text-sm ${TONES[tone]}`}
    >
      {children}
    </p>
  );
}
