import type { Conversation } from "../../api/chat";

// The person on the other side of a private chat
export function otherMember(conversation: Conversation, meId: number) {
  return conversation.members.find((m) => m.id !== meId) ?? conversation.members[0];
}

export function conversationTitle(conversation: Conversation, meId: number) {
  if (conversation.type === "group") {
    return conversation.name ?? "Group";
  }
  return otherMember(conversation, meId)?.username ?? "Unknown";
}

function isSameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

// "14:05"
export function formatTime(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Sidebar timestamps: time today, "Yesterday", weekday this week, else a date
export function formatShortDate(value: string) {
  const date = new Date(value);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date, now)) return formatTime(value);
  if (isSameDay(date, yesterday)) return "Yesterday";
  if (now.getTime() - date.getTime() < 6 * 24 * 60 * 60 * 1000) {
    return date.toLocaleDateString([], { weekday: "short" });
  }
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

// Separators between days in the message list
export function formatDay(value: string) {
  const date = new Date(value);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date, now)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function sameDay(a: string, b: string) {
  return isSameDay(new Date(a), new Date(b));
}
