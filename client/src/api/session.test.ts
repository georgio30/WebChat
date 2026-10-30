import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fake the refresh endpoint: each call returns the next queued outcome
const outcomes: Array<"ok" | 401 | "network"> = [];
const post = vi.fn(async () => {
  const next = outcomes.shift();
  if (next === "ok") {
    return { data: { accessExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), user: { id: 1 } } };
  }
  throw Object.assign(new Error("request failed"), {
    isAxiosError: true,
    response: next === 401 ? { status: 401 } : undefined,
  });
});

vi.mock("axios", () => ({
  default: {
    create: () => ({ post }),
    isAxiosError: (e: { isAxiosError?: boolean }) => Boolean(e?.isAxiosError),
  },
}));

// Minimal browser storage for Node
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
vi.stubGlobal("localStorage", memoryStorage());
vi.stubGlobal("sessionStorage", memoryStorage());

const session = await import("./session");

describe("automatic token refresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    outcomes.length = 0;
    post.mockClear();
    session.startSession(new Date(Date.now() + 15 * 60_000).toISOString());
  });

  afterEach(() => {
    session.endSession();
    vi.useRealTimers();
  });

  it("refreshes one minute before the access token expires", async () => {
    outcomes.push("ok");

    await vi.advanceTimersByTimeAsync(13 * 60_000);
    expect(post).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(post).toHaveBeenCalledTimes(1);
    expect(session.hasSession()).toBe(true);
  });

  it("logs out with a notice when the session has ended", async () => {
    outcomes.push(401);

    await vi.advanceTimersByTimeAsync(14 * 60_000);

    expect(session.hasSession()).toBe(false);
    expect(session.readAuthNotice()).toBe("expired");
  });

  it("keeps retrying while the server is unreachable, then logs out if the session ended", async () => {
    outcomes.push("network", "network", 401);

    await vi.advanceTimersByTimeAsync(14 * 60_000);
    expect(session.hasSession()).toBe(true);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.hasSession()).toBe(true);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(post).toHaveBeenCalledTimes(3);
    expect(session.hasSession()).toBe(false);
  });
});
