import { useState } from "react";
import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useCurrentUser, useLogout } from "../api/auth";
import { useChatSocket, useConversations } from "../api/chat";
import Logo from "../components/Logo";
import Avatar from "../components/chat/Avatar";
import ConversationList from "../components/chat/ConversationList";
import ConversationView from "../components/chat/ConversationView";
import NewChatPanel from "../components/chat/NewChatPanel";

export default function Chat() {
  // ProtectedRoute only renders this page once the user is loaded
  const { data: user } = useCurrentUser();
  const me = user!;
  const logout = useLogout();

  const params = useParams();
  const activeId = params.conversationId ? Number(params.conversationId) : null;

  const typing = useChatSocket(activeId);
  const conversations = useConversations();
  const [showNewChat, setShowNewChat] = useState(false);
  const [filter, setFilter] = useState("");

  const active = conversations.data?.find((c) => c.id === activeId);
  const typers = active
    ? Object.entries(typing[active.id] ?? {})
        .filter(([userId]) => Number(userId) !== me.id)
        .map(([, username]) => username)
    : [];

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      {/* Sidebar: full width on phones, hidden there while a conversation is open */}
      <aside
        aria-label="Conversations"
        className={`w-full shrink-0 flex-col border-r border-line bg-surface md:flex md:w-80 lg:w-[22rem] ${
          activeId ? "hidden" : "flex"
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Logo to="/chat" />
          {!showNewChat && (
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              className="btn btn-primary h-8 px-3"
            >
              New chat
            </button>
          )}
        </div>

        {showNewChat ? (
          <NewChatPanel onClose={() => setShowNewChat(false)} />
        ) : (
          <>
            <div className="px-4 pb-3">
              <label htmlFor="conversation-search" className="sr-only">
                Search conversations
              </label>
              <input
                id="conversation-search"
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search conversations"
                className="field h-9"
              />
            </div>

            <nav aria-label="Recent conversations" className="min-h-0 flex-1 overflow-y-auto">
              {conversations.isPending ? (
                <p className="px-5 py-8 text-center text-sm text-ink-subtle">Loading…</p>
              ) : conversations.isError ? (
                <p role="alert" className="px-5 py-8 text-center text-sm text-danger">
                  Couldn't load conversations.
                </p>
              ) : (
                <ConversationList
                  conversations={conversations.data}
                  activeId={activeId}
                  meId={me.id}
                  typing={typing}
                  filter={filter}
                />
              )}
            </nav>
          </>
        )}

        <div className="flex items-center gap-3 border-t border-line px-4 py-3">
          <Avatar name={me.username} seed={me.id} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{me.username}</p>
            <p className="truncate text-xs text-ink-subtle">{me.email}</p>
          </div>
          <button type="button" onClick={logout} className="btn btn-ghost h-8 px-2.5 text-xs">
            Log out
          </button>
        </div>
      </aside>

      {/* Conversation */}
      <main className={`min-w-0 flex-1 flex-col md:flex ${activeId ? "flex" : "hidden"}`}>
        {active ? (
          <ConversationView key={active.id} conversation={active} meId={me.id} typers={typers} />
        ) : activeId && !conversations.isPending ? (
          <EmptyState
            title="Conversation not found"
            text="It may not exist, or you're not a member."
          />
        ) : activeId ? null : (
          <EmptyState
            title="No conversation selected"
            text="Choose a conversation from the list, or start a new one."
            action={
              <button
                type="button"
                onClick={() => setShowNewChat(true)}
                className="btn btn-secondary mt-5"
              >
                New chat
              </button>
            }
          />
        )}
      </main>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  text: string;
  action?: ReactNode;
}

function EmptyState({ title, text, action }: EmptyStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="mt-1.5 max-w-xs text-sm text-ink-muted">{text}</p>
      {action}
    </div>
  );
}
