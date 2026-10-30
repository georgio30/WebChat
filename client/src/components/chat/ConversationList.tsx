import { Link } from "react-router-dom";
import type { Conversation, TypingState } from "../../api/chat";
import Avatar from "./Avatar";
import { conversationTitle, formatShortDate, otherMember } from "./utils";

interface ConversationListProps {
  conversations: Conversation[];
  activeId: number | null;
  meId: number;
  typing: TypingState;
  // Text from the sidebar search field
  filter: string;
}

export default function ConversationList({
  conversations,
  activeId,
  meId,
  typing,
  filter,
}: ConversationListProps) {
  const query = filter.trim().toLowerCase();

  // Match the title, or anyone in the conversation
  const visible = query
    ? conversations.filter(
        (c) =>
          conversationTitle(c, meId).toLowerCase().includes(query) ||
          c.members.some((m) => m.id !== meId && m.username.toLowerCase().includes(query))
      )
    : conversations;

  if (conversations.length === 0) {
    return (
      <p className="px-5 py-8 text-center text-sm text-ink-subtle">
        No conversations yet.
      </p>
    );
  }

  if (visible.length === 0) {
    return (
      <p className="px-5 py-8 text-center text-sm text-ink-subtle">
        No conversations match “{filter.trim()}”.
      </p>
    );
  }

  return (
    <ul className="space-y-0.5 px-2 pb-3">
      {visible.map((conversation) => {
        const title = conversationTitle(conversation, meId);
        const other = conversation.type === "private" ? otherMember(conversation, meId) : null;
        const typers = Object.values(typing[conversation.id] ?? {});
        const last = conversation.lastMessage;
        const active = conversation.id === activeId;
        const unread = conversation.unreadCount;

        let preview = "No messages yet";
        if (last) {
          const sender =
            last.senderId === meId
              ? "You: "
              : conversation.type === "group"
                ? `${conversation.members.find((m) => m.id === last.senderId)?.username ?? "Someone"}: `
                : "";
          preview = sender + last.content;
        }

        // One sentence for screen readers instead of the row's separate parts
        const label = [
          title,
          other ? (other.online ? "online" : "offline") : null,
          unread > 0 ? `${unread} unread` : null,
          typers.length > 0 ? "typing" : preview,
        ]
          .filter(Boolean)
          .join(", ");

        return (
          <li key={conversation.id}>
            <Link
              to={`/chat/${conversation.id}`}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                active ? "bg-surface-active" : "hover:bg-surface-hover"
              }`}
            >
              <Avatar
                name={title}
                seed={other?.id ?? conversation.id}
                online={other ? other.online : undefined}
                on={active ? "active" : "surface"}
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate text-sm ${unread > 0 ? "font-semibold" : "font-medium"}`}>
                    {title}
                  </p>
                  <span className="shrink-0 text-xs text-ink-subtle">
                    {formatShortDate(last?.createdAt ?? conversation.createdAt)}
                  </span>
                </div>

                <div className="mt-0.5 flex items-center justify-between gap-2">
                  {typers.length > 0 ? (
                    <p className="truncate text-sm text-accent-ink">
                      {conversation.type === "group" ? `${typers[0]} is typing…` : "typing…"}
                    </p>
                  ) : (
                    <p className={`truncate text-sm ${unread > 0 ? "text-ink" : "text-ink-muted"}`}>
                      {preview}
                    </p>
                  )}

                  {unread > 0 && (
                    <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
