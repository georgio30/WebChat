import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { markRead, useMessages } from "../../api/chat";
import type { Conversation, Message } from "../../api/chat";
import Avatar from "./Avatar";
import Composer from "./Composer";
import { BackIcon } from "../icons";
import { conversationTitle, formatDay, formatTime, otherMember, sameDay } from "./utils";

// Messages from the same person this close together share one header
const GROUP_GAP_MS = 5 * 60 * 1000;
// "Near the bottom" means within this many pixels
const STICK_TO_BOTTOM_PX = 120;

// Jump instead of animating when the user asked the OS for less motion
function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

// Render with key={conversation.id} so scroll state resets between conversations
interface ConversationViewProps {
  conversation: Conversation;
  meId: number;
  // Usernames of people typing here right now
  typers: string[];
}

export default function ConversationView({ conversation, meId, typers }: ConversationViewProps) {
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useMessages(conversation.id);

  const messages = useMemo(
    () => (data ? [...data.pages].reverse().flatMap((page) => page.messages) : []),
    [data]
  );

  const title = conversationTitle(conversation, meId);
  const other = conversation.type === "private" ? otherMember(conversation, meId) : null;
  const onlineCount = conversation.members.filter((m) => m.id !== meId && m.online).length;
  const lastMessage = messages.at(-1);

  // ---- Scrolling ----

  const scrollRef = useRef<HTMLDivElement>(null);
  const prevFirstId = useRef<number | undefined>(undefined);
  const prevLastId = useRef<number | undefined>(undefined);
  const prevScrollHeight = useRef(0);
  const wasNearBottom = useRef(true);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;

    wasNearBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < STICK_TO_BOTTOM_PX;

    // Near the top: load older messages
    if (el.scrollTop < 80 && hasNextPage && !isFetchingNextPage) {
      prevScrollHeight.current = el.scrollHeight;
      fetchNextPage();
    }
  }

  // Runs before paint, so the jumps below are never visible
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || messages.length === 0) return;

    const firstId = messages[0].id;
    const lastId = messages[messages.length - 1].id;

    if (prevLastId.current === undefined) {
      // First load of this conversation: start at the bottom
      el.scrollTop = el.scrollHeight;
    } else if (lastId !== prevLastId.current) {
      // New message: follow it if we were at the bottom or it's ours
      if (wasNearBottom.current || messages[messages.length - 1].senderId === meId) {
        el.scrollTo({ top: el.scrollHeight, behavior: scrollBehavior() });
      }
    } else if (firstId !== prevFirstId.current && prevScrollHeight.current) {
      // Older page added above: keep the same messages in view
      el.scrollTop += el.scrollHeight - prevScrollHeight.current;
      prevScrollHeight.current = 0;
    }

    prevFirstId.current = firstId;
    prevLastId.current = lastId;
  }, [messages, meId]);

  // Keep the typing indicator in view when it appears at the bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (el && typers.length > 0 && wasNearBottom.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: scrollBehavior() });
    }
  }, [typers.length]);

  // ---- Read receipts ----

  // Mark everything read while this conversation is on screen
  useEffect(() => {
    if (!lastMessage) return;

    function markIfVisible() {
      if (document.visibilityState === "visible") {
        markRead(conversation.id, lastMessage!.id);
      }
    }

    markIfVisible();
    document.addEventListener("visibilitychange", markIfVisible);
    return () => document.removeEventListener("visibilitychange", markIfVisible);
  }, [conversation.id, lastMessage]);

  // "Seen" under my newest message
  const myLast = [...messages].reverse().find((m) => m.senderId === meId);
  let receipt = "";
  if (myLast) {
    const readers = conversation.members.filter(
      (m) => m.id !== meId && (m.lastReadMessageId ?? 0) >= myLast.id
    );

    if (readers.length === 0) {
      receipt = "Sent";
    } else if (conversation.type === "private") {
      receipt = "Seen";
    } else if (readers.length === conversation.members.length - 1) {
      receipt = "Seen by everyone";
    } else {
      receipt = `Seen by ${readers.map((r) => r.username).join(", ")}`;
    }
  }

  const status = other
    ? other.online
      ? "Online"
      : "Offline"
    : `${conversation.members.length} members${onlineCount ? ` · ${onlineCount} online` : ""}`;

  return (
    <section aria-label={`Conversation with ${title}`} className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-3 sm:px-6">
        <Link
          to="/chat"
          aria-label="Back to conversations"
          className="btn btn-ghost h-9 w-9 px-0 md:hidden"
        >
          <BackIcon />
        </Link>
        <Avatar name={title} seed={other?.id ?? conversation.id} online={other?.online} />
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold">{title}</h1>
          <p className="truncate text-xs text-ink-subtle">{status}</p>
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6"
      >
        <div className="mx-auto max-w-3xl">
          {isPending ? (
            <p className="py-10 text-center text-sm text-ink-subtle">Loading messages…</p>
          ) : isError ? (
            <p role="alert" className="py-10 text-center text-sm text-danger">
              Couldn't load messages. Try reloading the page.
            </p>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <Avatar name={title} seed={other?.id ?? conversation.id} />
              <p className="mt-3 text-sm font-semibold">{title}</p>
              <p className="mt-1 text-sm text-ink-subtle">No messages yet. Say hello.</p>
            </div>
          ) : (
            <>
              {isFetchingNextPage && (
                <p className="pb-4 text-center text-xs text-ink-subtle">Loading earlier messages…</p>
              )}
              {!hasNextPage && (
                <p className="pb-2 text-center text-xs text-ink-subtle">
                  This is the beginning of your conversation.
                </p>
              )}

              {/* role="log" makes screen readers announce new messages as they arrive */}
              <ol role="log" aria-label="Messages">
                {messages.map((message, index) => (
                  <MessageRow
                    key={message.id}
                    message={message}
                    previous={messages[index - 1]}
                    isMine={message.senderId === meId}
                    showSender={conversation.type === "group"}
                    receipt={message.id === myLast?.id ? receipt : ""}
                  />
                ))}
              </ol>
            </>
          )}

          {typers.length > 0 && (
            <div
              className="mt-3 flex items-center gap-2 text-xs text-ink-subtle"
              role="status"
            >
              <span className="flex gap-0.5" aria-hidden="true">
                <span className="h-1 w-1 rounded-full bg-ink-subtle motion-safe:animate-pulse" />
                <span className="h-1 w-1 rounded-full bg-ink-subtle motion-safe:animate-pulse [animation-delay:150ms]" />
                <span className="h-1 w-1 rounded-full bg-ink-subtle motion-safe:animate-pulse [animation-delay:300ms]" />
              </span>
              {typers.length === 1
                ? `${typers[0]} is typing…`
                : `${typers.slice(0, 2).join(" and ")} are typing…`}
            </div>
          )}
        </div>
      </div>

      <Composer conversationId={conversation.id} />
    </section>
  );
}

interface MessageRowProps {
  message: Message;
  previous: Message | undefined;
  isMine: boolean;
  showSender: boolean;
  receipt: string;
}

function MessageRow({ message, previous, isMine, showSender, receipt }: MessageRowProps) {
  const newDay = !previous || !sameDay(previous.createdAt, message.createdAt);
  const startsGroup =
    newDay ||
    previous!.senderId !== message.senderId ||
    new Date(message.createdAt).getTime() - new Date(previous!.createdAt).getTime() >
      GROUP_GAP_MS;

  const sender = isMine ? "You" : showSender ? message.senderUsername : "";

  return (
    <li>
      {newDay && (
        <div className="my-5 flex items-center gap-3" role="separator" aria-label={formatDay(message.createdAt)}>
          <span className="h-px flex-1 bg-line" />
          <span className="text-xs font-medium text-ink-subtle">{formatDay(message.createdAt)}</span>
          <span className="h-px flex-1 bg-line" />
        </div>
      )}

      <div
        className={`flex flex-col ${isMine ? "items-end" : "items-start"} ${
          startsGroup ? "mt-4" : "mt-1"
        }`}
      >
        {startsGroup && (
          <p className="mb-1 px-1 text-xs text-ink-subtle">
            {sender && <span className="font-medium text-ink-muted">{sender}</span>}
            {sender && <span aria-hidden="true"> · </span>}
            <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
          </p>
        )}

        <div
          className={`max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-2 text-sm leading-6 text-ink sm:max-w-[70%] ${
            isMine ? "bg-accent-soft" : "bg-surface"
          }`}
        >
          {message.content}
        </div>

        {receipt && <span className="mt-1 px-1 text-xs text-ink-subtle">{receipt}</span>}
      </div>
    </li>
  );
}
