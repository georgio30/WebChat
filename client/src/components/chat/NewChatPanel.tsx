import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { parseApiError } from "../../api/auth";
import { useCreateConversation, useSearchUsers } from "../../api/chat";
import type { SearchUser } from "../../api/chat";
import Avatar from "./Avatar";
import { BackIcon, CheckIcon } from "../icons";

interface NewChatPanelProps {
  onClose: () => void;
}

// Pick one person for a private chat, or several (plus a name) for a group
export default function NewChatPanel({ onClose }: NewChatPanelProps) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selected, setSelected] = useState<SearchUser[]>([]);
  const [groupName, setGroupName] = useState("");

  // Wait for a pause in typing before hitting the server
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const results = useSearchUsers(debounced);
  const create = useCreateConversation();
  const isGroup = selected.length > 1;

  const { message, fieldErrors } = create.isError
    ? parseApiError(create.error)
    : { message: "", fieldErrors: {} as Record<string, string> };

  function toggle(user: SearchUser) {
    setSelected((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.filter((u) => u.id !== user.id)
        : [...prev, user]
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();

    create.mutate(
      {
        userIds: selected.map((u) => u.id),
        name: isGroup ? groupName.trim() : undefined,
      },
      {
        onSuccess: (conversation) => {
          onClose();
          navigate(`/chat/${conversation.id}`);
        },
      }
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-labelledby="new-chat-title"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex items-center gap-1 px-3 pb-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to conversations"
          className="btn btn-ghost h-8 w-8 px-0"
        >
          <BackIcon />
        </button>
        <h2 id="new-chat-title" className="text-sm font-semibold">
          New chat
        </h2>
      </div>

      <div className="space-y-3 px-4">
        <div>
          <label htmlFor="people-search" className="sr-only">
            Search people by username
          </label>
          <input
            id="people-search"
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people"
            className="field"
          />
        </div>

        {selected.length > 0 && (
          <ul aria-label="Selected people" className="flex flex-wrap gap-1.5">
            {selected.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => toggle(user)}
                  aria-label={`Remove ${user.username}`}
                  className="flex h-7 items-center gap-1.5 rounded-md border border-line-strong bg-canvas pl-2.5 pr-2 text-xs font-medium transition-colors hover:bg-surface-hover"
                >
                  {user.username}
                  <span aria-hidden="true" className="text-ink-subtle">
                    ×
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {isGroup && (
          <div>
            <label htmlFor="group-name" className="mb-1.5 block text-sm font-medium">
              Group name
            </label>
            <input
              id="group-name"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g. Design team"
              maxLength={100}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "group-name-error" : undefined}
              className="field"
            />
            {fieldErrors.name && (
              <p id="group-name-error" className="mt-1.5 text-xs text-danger">
                {fieldErrors.name}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-2" aria-live="polite">
        {debounced.trim() === "" ? (
          <p className="px-3 py-6 text-center text-sm text-ink-subtle">
            Type a username to find people.
          </p>
        ) : results.isPending ? (
          <p className="px-3 py-6 text-center text-sm text-ink-subtle">Searching…</p>
        ) : results.data?.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-ink-subtle">No one found.</p>
        ) : (
          <ul className="space-y-0.5">
            {results.data?.map((user) => {
              const checked = selected.some((u) => u.id === user.id);

              return (
                <li key={user.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggle(user)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                      checked ? "bg-accent-soft" : "hover:bg-surface-hover"
                    }`}
                  >
                    <Avatar name={user.username} seed={user.id} size="sm" />
                    <span className="flex-1 truncate text-sm font-medium">{user.username}</span>
                    <span
                      aria-hidden="true"
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        checked ? "border-accent bg-accent text-white" : "border-field bg-canvas"
                      }`}
                    >
                      {checked && <CheckIcon />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-line p-4">
        {message && (
          <p role="alert" className="mb-3 text-sm text-danger">
            {message}
          </p>
        )}
        <button
          type="submit"
          disabled={selected.length === 0 || (isGroup && !groupName.trim()) || create.isPending}
          className="btn btn-primary w-full"
        >
          {create.isPending
            ? "Starting…"
            : isGroup
              ? `Create group (${selected.length + 1} people)`
              : "Start chat"}
        </button>
      </div>
    </form>
  );
}
