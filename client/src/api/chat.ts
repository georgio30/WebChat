import { useEffect, useRef, useState } from "react";
import type { InfiniteData } from "@tanstack/react-query";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import api from "./axios";
import { connectSocket, disconnectSocket, socket } from "./socket";
import { ME_QUERY_KEY, onSessionEnd } from "./session";
import { queryClient } from "../queryClient";
import type { User } from "./auth";

export const CONVERSATIONS_KEY = ["conversations"];
export const messagesKey = (conversationId: number) => ["messages", conversationId];

// How long a "typing" signal lasts without a refresh from the sender
const TYPING_TIMEOUT_MS = 4000;

export interface Member {
  id: number;
  username: string;
  avatarUrl: string | null;
  lastReadMessageId: number | null;
  online: boolean;
}

export interface Message {
  id: number;
  conversationId: number;
  senderId: number;
  senderUsername: string;
  content: string;
  createdAt: string;
}

export interface Conversation {
  id: number;
  type: "private" | "group";
  name: string | null;
  createdAt: string;
  unreadCount: number;
  lastMessage: Pick<Message, "id" | "content" | "senderId" | "createdAt"> | null;
  members: Member[];
}

export interface SearchUser {
  id: number;
  username: string;
  avatarUrl: string | null;
}

interface MessagesPage {
  messages: Message[];
  hasMore: boolean;
}

// Pages are newest first: pages[0] holds the latest messages
type MessagesData = InfiniteData<MessagesPage, number | null>;

// Who is typing, per conversation: { [conversationId]: { [userId]: username } }
export type TypingState = Record<number, Record<number, string>>;

function currentUserId() {
  return queryClient.getQueryData<User | null>(ME_QUERY_KEY)?.id;
}

function updateConversations(update: (list: Conversation[]) => Conversation[]) {
  queryClient.setQueryData<Conversation[]>(CONVERSATIONS_KEY, (list) =>
    list ? update(list) : list
  );
}

// ---- Queries and mutations ----

export function useConversations() {
  return useQuery({
    queryKey: CONVERSATIONS_KEY,
    queryFn: async () => {
      const { data } = await api.get<{ conversations: Conversation[] }>("/conversations");
      return data.conversations;
    },
    // Kept fresh by socket events; refetched after a reconnect
    staleTime: Infinity,
  });
}

export function useMessages(conversationId: number | null) {
  return useInfiniteQuery({
    queryKey: messagesKey(conversationId ?? 0),
    queryFn: async ({ pageParam }) => {
      const { data } = await api.get<MessagesPage>(
        `/conversations/${conversationId}/messages`,
        { params: pageParam ? { before: pageParam } : {} }
      );
      return data;
    },
    initialPageParam: null as number | null,
    // Older pages are fetched with the id of the oldest message we have
    getNextPageParam: (page) => (page.hasMore ? page.messages[0]?.id : undefined),
    enabled: conversationId !== null,
    staleTime: Infinity,
    retry: false,
  });
}

export function useSearchUsers(search: string) {
  const q = search.trim();

  return useQuery({
    queryKey: ["userSearch", q],
    queryFn: async () => {
      const { data } = await api.get<{ users: SearchUser[] }>("/users/search", {
        params: { q },
      });
      return data.users;
    },
    enabled: q.length > 0,
    staleTime: 30_000,
  });
}

export function useCreateConversation() {
  return useMutation({
    mutationFn: async (input: { userIds: number[]; name?: string }) => {
      const { data } = await api.post<{ conversation: Conversation }>(
        "/conversations",
        input
      );
      return data.conversation;
    },
    onSuccess: (conversation) => {
      updateConversations((list) => [
        conversation,
        ...list.filter((c) => c.id !== conversation.id),
      ]);
    },
  });
}

// ---- Socket actions ----

export async function sendMessage(conversationId: number, content: string) {
  const response = await socket
    .timeout(10_000)
    .emitWithAck("message:send", { conversationId, content });

  if (!response.ok) {
    throw new Error(response.error);
  }

  addMessage(response.message as Message);
}

export function sendTyping(conversationId: number, isTyping: boolean) {
  socket.emit("typing", { conversationId, isTyping });
}

// Last message id we reported as read, per conversation, to avoid repeats
const reportedRead = new Map<number, number>();
onSessionEnd(() => reportedRead.clear());

export function markRead(conversationId: number, messageId: number) {
  updateConversations((list) =>
    list.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
  );

  if ((reportedRead.get(conversationId) ?? 0) >= messageId) {
    return;
  }

  reportedRead.set(conversationId, messageId);
  socket.emit("conversation:read", { conversationId, messageId });
}

// ---- Cache updates from socket events ----

function addMessage(message: Message) {
  queryClient.setQueryData<MessagesData>(messagesKey(message.conversationId), (data) => {
    if (!data || data.pages.length === 0) {
      return data;
    }

    // The sender gets both the ack and the broadcast: keep one copy
    const exists = data.pages.some((page) =>
      page.messages.some((m) => m.id === message.id)
    );

    if (exists) {
      return data;
    }

    const [newest, ...older] = data.pages;
    return {
      ...data,
      pages: [{ ...newest, messages: [...newest.messages, message] }, ...older],
    };
  });
}

function onNewMessage(message: Message, activeConversationId: number | null) {
  addMessage(message);

  const list = queryClient.getQueryData<Conversation[]>(CONVERSATIONS_KEY);

  if (list && !list.some((c) => c.id === message.conversationId)) {
    queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    return;
  }

  // Counts as unread unless the user is looking at this conversation right now
  const seenNow =
    message.conversationId === activeConversationId &&
    document.visibilityState === "visible";
  const isMine = message.senderId === currentUserId();

  updateConversations((list) => {
    const conversation = list.find((c) => c.id === message.conversationId)!;
    const lastMessageId = conversation.lastMessage?.id ?? 0;

    // Already applied (from the ack)
    if (lastMessageId >= message.id) {
      return list;
    }

    const updated: Conversation = {
      ...conversation,
      lastMessage: {
        id: message.id,
        content: message.content,
        senderId: message.senderId,
        createdAt: message.createdAt,
      },
      unreadCount:
        isMine || seenNow ? conversation.unreadCount : conversation.unreadCount + 1,
    };

    // Most recent activity goes to the top
    return [updated, ...list.filter((c) => c.id !== conversation.id)];
  });
}

function onRead(event: { conversationId: number; userId: number; messageId: number }) {
  const meId = currentUserId();

  updateConversations((list) =>
    list.map((c) => {
      if (c.id !== event.conversationId) {
        return c;
      }

      return {
        ...c,
        // Read in another of my tabs
        unreadCount: event.userId === meId ? 0 : c.unreadCount,
        members: c.members.map((m) =>
          m.id === event.userId
            ? { ...m, lastReadMessageId: Math.max(m.lastReadMessageId ?? 0, event.messageId) }
            : m
        ),
      };
    })
  );
}

function onPresence(event: { userId: number; online: boolean }) {
  updateConversations((list) =>
    list.map((c) => ({
      ...c,
      members: c.members.map((m) =>
        m.id === event.userId ? { ...m, online: event.online } : m
      ),
    }))
  );
}

// Opens the socket while the chat page is mounted and keeps the cache in sync.
// Returns who is typing in each conversation.
export function useChatSocket(activeConversationId: number | null) {
  const [typing, setTyping] = useState<TypingState>({});

  // Read inside socket handlers without re-subscribing on every change
  const activeRef = useRef(activeConversationId);
  useEffect(() => {
    activeRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    function setUserTyping(conversationId: number, userId: number, username: string | null) {
      const key = `${conversationId}:${userId}`;
      clearTimeout(typingTimers.get(key));

      setTyping((prev) => {
        const users = { ...prev[conversationId] };
        if (username) {
          users[userId] = username;
        } else {
          delete users[userId];
        }
        return { ...prev, [conversationId]: users };
      });

      if (username) {
        typingTimers.set(
          key,
          setTimeout(() => setUserTyping(conversationId, userId, null), TYPING_TIMEOUT_MS)
        );
      }
    }

    function handleMessage(message: Message) {
      // A new message means they've stopped typing
      setUserTyping(message.conversationId, message.senderId, null);
      onNewMessage(message, activeRef.current);
    }

    function handleTyping(event: {
      conversationId: number;
      userId: number;
      username: string;
      isTyping: boolean;
    }) {
      setUserTyping(event.conversationId, event.userId, event.isTyping ? event.username : null);
    }

    // On every (re)connect, refetch anything we may have missed while offline
    function handleConnect() {
      queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
      queryClient.invalidateQueries({ queryKey: ["messages"] });
    }

    function handleNewConversation() {
      queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    }

    socket.on("connect", handleConnect);
    socket.on("message:new", handleMessage);
    socket.on("conversation:new", handleNewConversation);
    socket.on("conversation:read", onRead);
    socket.on("presence:update", onPresence);
    socket.on("typing", handleTyping);
    connectSocket();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("message:new", handleMessage);
      socket.off("conversation:new", handleNewConversation);
      socket.off("conversation:read", onRead);
      socket.off("presence:update", onPresence);
      socket.off("typing", handleTyping);
      disconnectSocket();
      typingTimers.forEach(clearTimeout);
    };
  }, []);

  return typing;
}
