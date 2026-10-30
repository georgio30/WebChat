import { Link } from "react-router-dom";
import Logo from "../components/Logo";

// Computed once, not on every render
const YEAR = new Date().getFullYear();

const features = [
  {
    title: "Real-time messaging",
    description: "Messages arrive the moment they're sent, with typing indicators and read receipts.",
  },
  {
    title: "Private and group chats",
    description: "Talk one-on-one, or start a named group with as many people as you need.",
  },
  {
    title: "Always in sync",
    description: "Your conversations and unread counts stay up to date across every open tab.",
  },
];

export default function Home() {
  return (
    <div className="min-h-dvh bg-canvas">
      {/* Navigation */}
      <header className="border-b border-line">
        <nav
          aria-label="Main"
          className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6"
        >
          <Logo />
          <div className="flex items-center gap-2">
            <Link to="/login" className="btn btn-ghost">
              Log in
            </Link>
            <Link to="/register" className="btn btn-primary">
              Get started
            </Link>
          </div>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Simple, fast conversations.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-ink-muted sm:text-lg">
              WebChat keeps your private and group conversations in one place, updated in real
              time, without the clutter.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="btn btn-primary h-11 px-5">
                Create an account
              </Link>
              <Link to="/login" className="btn btn-secondary h-11 px-5">
                Log in
              </Link>
            </div>
          </div>

          <ChatPreview />
        </section>

        {/* Features */}
        <section aria-labelledby="features-title" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="features-title" className="text-2xl font-semibold tracking-tight">
              Everything a conversation needs
            </h2>
            <p className="mt-2 text-ink-muted">The essentials, done well.</p>

            <ul className="mt-10 grid gap-4 md:grid-cols-3">
              {features.map((feature) => (
                <li key={feature.title} className="rounded-xl border border-line bg-canvas p-6">
                  <h3 className="font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-ink-muted">{feature.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-sm text-ink-subtle sm:flex-row sm:px-6">
          <p>© {YEAR} WebChat</p>
          <p>Built with React, Tailwind CSS and Socket.IO</p>
        </div>
      </footer>
    </div>
  );
}

// A static picture of the chat screen. Hidden from screen readers: it's decoration.
function ChatPreview() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-xl border border-line bg-canvas">
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e8eefb] text-sm font-semibold text-[#1e40af]">
          D
        </div>
        <div>
          <p className="text-sm font-semibold">Design team</p>
          <p className="text-xs text-ink-subtle">3 members · 2 online</p>
        </div>
      </div>

      <div className="space-y-4 px-5 py-6">
        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="text-xs font-medium text-ink-subtle">Today</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <div className="flex flex-col items-start">
          <p className="mb-1 px-1 text-xs text-ink-subtle">
            <span className="font-medium text-ink-muted">Sarah</span> · 10:42
          </p>
          <p className="max-w-[80%] rounded-xl bg-surface px-3.5 py-2 text-sm leading-6">
            I've shared the new layout. Thoughts?
          </p>
        </div>

        <div className="flex flex-col items-end">
          <p className="mb-1 px-1 text-xs text-ink-subtle">
            <span className="font-medium text-ink-muted">You</span> · 10:43
          </p>
          <p className="max-w-[80%] rounded-xl bg-accent-soft px-3.5 py-2 text-sm leading-6">
            Looks clean. Ship it.
          </p>
          <span className="mt-1 px-1 text-xs text-ink-subtle">Seen by everyone</span>
        </div>

        <p className="flex items-center gap-2 text-xs text-ink-subtle">
          <span className="flex gap-0.5">
            <span className="h-1 w-1 rounded-full bg-ink-subtle" />
            <span className="h-1 w-1 rounded-full bg-ink-subtle" />
            <span className="h-1 w-1 rounded-full bg-ink-subtle" />
          </span>
          Michael is typing…
        </p>
      </div>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2 rounded-xl border border-line-strong px-3 py-2">
          <span className="flex-1 text-sm text-ink-subtle">Write a message</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
    </div>
  );
}
