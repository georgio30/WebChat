import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Conversation, Member } from "../../api/chat";
import { conversationTitle, formatDay, formatShortDate, otherMember, sameDay } from "./utils";

function member(id: number, username: string): Member {
  return { id, username, avatarUrl: null, lastReadMessageId: null, online: false };
}

function conversation(overrides: Partial<Conversation>): Conversation {
  return {
    id: 1,
    type: "private",
    name: null,
    createdAt: "2026-10-30T08:00:00",
    unreadCount: 0,
    lastMessage: null,
    members: [member(1, "me"), member(2, "sam")],
    ...overrides,
  };
}

describe("conversation titles", () => {
  it("uses the other person's name for a private chat", () => {
    expect(conversationTitle(conversation({}), 1)).toBe("sam");
    expect(otherMember(conversation({}), 1).id).toBe(2);
  });

  it("uses the group name for a group", () => {
    expect(conversationTitle(conversation({ type: "group", name: "Team" }), 1)).toBe("Team");
  });
});

describe("dates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // A Friday afternoon, local time
    vi.setSystemTime(new Date(2026, 9, 30, 15, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("labels today and yesterday by name", () => {
    expect(formatDay(new Date(2026, 9, 30, 9, 0).toISOString())).toBe("Today");
    expect(formatDay(new Date(2026, 9, 29, 23, 0).toISOString())).toBe("Yesterday");
  });

  it("shows a time for today and 'Yesterday' for yesterday in the sidebar", () => {
    expect(formatShortDate(new Date(2026, 9, 30, 9, 5).toISOString())).toMatch(/9|09/);
    expect(formatShortDate(new Date(2026, 9, 29, 9, 5).toISOString())).toBe("Yesterday");
  });

  it("compares calendar days, not 24-hour windows", () => {
    const lateNight = new Date(2026, 9, 29, 23, 59).toISOString();
    const earlyMorning = new Date(2026, 9, 30, 0, 1).toISOString();

    expect(sameDay(lateNight, earlyMorning)).toBe(false);
  });
});
