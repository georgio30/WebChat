import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useCurrentUser } from "../api/auth";

// Wrap private routes with this. Logged-out users get sent to /login.
export default function ProtectedRoute() {
  const location = useLocation();
  const { data: user, isPending, isError } = useCurrentUser();

  if (isPending) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-ink-subtle">
        Loading...
      </main>
    );
  }

  if (isError || !user) {
    // Remember where they were going so login can send them back
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
