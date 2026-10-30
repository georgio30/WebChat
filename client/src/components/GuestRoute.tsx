import { useEffect, useRef } from "react";
import {
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import { useCurrentUser } from "../api/auth";

// Wrap public-only routes with this. Logged-in users get sent to /chat.
export default function GuestRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const { data: user, isPending } = useCurrentUser();

  // Logged-in user pressed the browser's back button onto a guest page.
  // A fresh page load is also "POP", but its key is "default".
  const cameBack =
    Boolean(user) && navigationType === "POP" && location.key !== "default";

  // StrictMode runs effects twice in dev; only step forward once per visit
  const steppedForKey = useRef<string | null>(null);

  useEffect(() => {
    if (!cameBack) return;

    // Step forward again so the history entry they left is reused, instead of
    // stacking a duplicate /chat entry that makes back/forward look like reloads
    if (steppedForKey.current !== location.key) {
      steppedForKey.current = location.key;
      navigate(1);
    }

    // Nothing to step forward to (e.g. a reload of this page): fall back to /chat
    const fallback = setTimeout(
      () => navigate("/chat", { replace: true }),
      100
    );
    return () => clearTimeout(fallback);
  }, [cameBack, location.key, navigate]);

  if (isPending) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-ink-subtle">
        Loading...
      </main>
    );
  }

  if (cameBack) {
    return null;
  }

  if (user) {
    // Honour the page ProtectedRoute bounced them from, if any
    const redirectTo: string = location.state?.from ?? "/chat";
    return <Navigate to={redirectTo} replace />;
  }

  return <Outlet />;
}
