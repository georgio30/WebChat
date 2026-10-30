import axios from "axios";
import { queryClient } from "../queryClient";
import { API_URL } from "../config";
import type { User } from "./auth";

// Cache key for the logged-in user
export const ME_QUERY_KEY = ["me"];

// The tokens live in httpOnly cookies that scripts can't read. This flag only
// remembers *that* we're logged in, so a logged-out visitor isn't sent to /me
// or shown "session expired". It holds nothing secret.
const SESSION_FLAG = "webchat:session";
const NOTICE_KEY = "authNotice";

// Refresh this long before the access token expires
const REFRESH_EARLY_MS = 60_000;
// After a network failure, try refreshing again this much later
const RETRY_MS = 30_000;

// Why the user was logged out, shown once on the login page
export type AuthNotice = "expired";

// "ended": the server says the session is over. "failed": couldn't reach it.
export type RefreshResult = "ok" | "ended" | "failed";

interface RefreshResponse {
  accessExpiresAt: string;
  user: User;
}

// For the auth routes only: no interceptors, so a failed refresh can't loop
const authClient = axios.create({ baseURL: `${API_URL}/api`, withCredentials: true });

// Tells other tabs about logins, logouts and refreshes
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("webchat-auth");

type AuthMessage =
  | { type: "login" }
  | { type: "logout" }
  | { type: "refreshed"; accessExpiresAt: string };

let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let refreshing: Promise<RefreshResult> | null = null;

// Things to tear down on logout (e.g. the socket), registered by their owners
const endListeners = new Set<() => void>();

export function onSessionEnd(listener: () => void) {
  endListeners.add(listener);
  return () => endListeners.delete(listener);
}

function broadcast(message: AuthMessage) {
  channel?.postMessage(message);
}

export function hasSession() {
  return localStorage.getItem(SESSION_FLAG) === "1";
}

// After a successful login
export function startSession(accessExpiresAt: string) {
  localStorage.setItem(SESSION_FLAG, "1");
  scheduleRefresh(accessExpiresAt);
  broadcast({ type: "login" });
}

// Refresh the access token shortly before it expires, even if the user is idle
export function scheduleRefresh(accessExpiresAt: string) {
  clearTimeout(refreshTimer);

  const delay = new Date(accessExpiresAt).getTime() - Date.now() - REFRESH_EARLY_MS;
  refreshTimer = setTimeout(refreshOnTimer, Math.max(0, delay));
}

// Success reschedules itself inside refreshSession. An ended session logs out
// right away; an unreachable server is retried until one of the other two happens.
async function refreshOnTimer() {
  const result = await refreshSession();

  if (result === "ended") {
    endSession("expired");
  } else if (result === "failed") {
    refreshTimer = setTimeout(refreshOnTimer, RETRY_MS);
  }
}

// Get a new access token using the refresh cookie.
// Concurrent callers share one request, so the token is only rotated once.
export function refreshSession(): Promise<RefreshResult> {
  refreshing ??= authClient
    .post<RefreshResponse>("/auth/refresh")
    .then(({ data }) => {
      scheduleRefresh(data.accessExpiresAt);
      queryClient.setQueryData(ME_QUERY_KEY, data.user);
      broadcast({ type: "refreshed", accessExpiresAt: data.accessExpiresAt });
      return "ok" as const;
    })
    .catch((error) =>
      axios.isAxiosError(error) && error.response?.status === 401 ? "ended" : "failed"
    )
    .finally(() => {
      refreshing = null;
    });

  return refreshing;
}

// Log out on the server too, then clear everything here
export async function logout() {
  try {
    await authClient.post("/auth/logout");
  } catch {
    // Clear locally anyway; the server session expires on its own
  }
  endSession();
}

// Log out locally. ProtectedRoute sees the null user and redirects to /login.
export function endSession(notice?: AuthNotice, { tellOtherTabs = true } = {}) {
  clearTimeout(refreshTimer);
  localStorage.removeItem(SESSION_FLAG);

  if (notice) {
    sessionStorage.setItem(NOTICE_KEY, notice);
  }

  endListeners.forEach((listener) => listener());

  // Wipe every other cached query so the next user starts clean. The "me"
  // query is kept (not removed) so mounted guards see it flip to null.
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== ME_QUERY_KEY[0],
  });
  queryClient.setQueryData(ME_QUERY_KEY, null);

  if (tellOtherTabs) {
    broadcast({ type: "logout" });
  }
}

export function readAuthNotice() {
  return sessionStorage.getItem(NOTICE_KEY) as AuthNotice | null;
}

export function clearAuthNotice() {
  sessionStorage.removeItem(NOTICE_KEY);
}

// Mirror logins, logouts and refreshes made in other tabs
export function syncSessionAcrossTabs() {
  // Tokens used to be stored here before the move to httpOnly cookies
  localStorage.removeItem("token");

  channel?.addEventListener("message", (event: MessageEvent<AuthMessage>) => {
    switch (event.data.type) {
      case "login":
        // Fetch the user from /me (the cookie is shared between tabs)
        queryClient.resetQueries({ queryKey: ME_QUERY_KEY });
        break;
      case "logout":
        endSession(undefined, { tellOtherTabs: false });
        break;
      case "refreshed":
        // Another tab already refreshed; just move our timer
        scheduleRefresh(event.data.accessExpiresAt);
        break;
    }
  });
}
