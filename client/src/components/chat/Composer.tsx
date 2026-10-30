import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { sendMessage, sendTyping } from "../../api/chat";
import { PaperclipIcon, SendIcon } from "../icons";

const MAX_LENGTH = 2000;
// Re-send "typing" at most this often while the user keeps typing
const TYPING_THROTTLE_MS = 2000;
// Send "stopped typing" after this long without a keystroke
const TYPING_IDLE_MS = 2500;

interface ComposerProps {
  conversationId: number;
}

export default function Composer({ conversationId }: ComposerProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingSent = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function stopTyping() {
    clearTimeout(idleTimer.current);
    if (lastTypingSent.current) {
      lastTypingSent.current = 0;
      sendTyping(conversationId, false);
    }
  }

  // Focus on open; on close, tell the others we stopped typing
  useEffect(() => {
    textareaRef.current?.focus();
    return () => {
      clearTimeout(idleTimer.current);
      if (lastTypingSent.current) {
        sendTyping(conversationId, false);
      }
    };
  }, [conversationId]);

  // Grow with the text, up to a limit
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  function handleChange(value: string) {
    setText(value);
    setError("");

    if (!value.trim()) {
      stopTyping();
      return;
    }

    const now = Date.now();
    if (now - lastTypingSent.current > TYPING_THROTTLE_MS) {
      lastTypingSent.current = now;
      sendTyping(conversationId, true);
    }

    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }

  async function submit() {
    const content = text.trim();
    if (!content) return;

    // Clear right away so it feels instant; put the text back if sending fails
    setText("");
    stopTyping();

    try {
      await sendMessage(conversationId, content);
    } catch (err) {
      setText(content);
      setError(
        err instanceof Error && err.message !== "operation has timed out"
          ? err.message
          : "Message not sent. Check your connection and try again."
      );
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  // Enter sends, Shift+Enter adds a new line
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="shrink-0 border-t border-line px-3 py-3 sm:px-6 sm:py-4">
      <div className="mx-auto max-w-3xl">
        {error && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {error}
          </p>
        )}

        {/* The box takes the focus outline, so the textarea inside doesn't need its own */}
        <div className="flex items-end gap-1 rounded-xl border border-field bg-canvas p-1.5 transition-colors focus-within:border-accent focus-within:outline-1 focus-within:outline-accent">
          <button
            type="button"
            disabled
            aria-label="Attach a file (coming soon)"
            title="Attachments are coming soon"
            className="btn btn-ghost h-9 w-9 shrink-0 px-0"
          >
            <PaperclipIcon />
          </button>
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            maxLength={MAX_LENGTH}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={stopTyping}
            placeholder="Write a message"
            aria-label="Message"
            aria-describedby="composer-hint"
            className="max-h-40 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-sm leading-6 text-ink outline-none placeholder:text-ink-subtle focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Send message"
            className="btn btn-primary h-9 w-9 shrink-0 px-0"
          >
            <SendIcon />
          </button>
        </div>

        <p id="composer-hint" className="mt-1.5 hidden px-1 text-xs text-ink-subtle sm:block">
          Enter to send · Shift + Enter for a new line
        </p>
      </div>
    </form>
  );
}
