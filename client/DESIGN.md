# WebChat design system

Light, minimal and practical. Think Linear's restraint, Apple's clarity and Slack's layout.
The interface should feel like a real tool, not a concept.

**Source of truth:** colors, the font and the shared components live in
[`src/index.css`](src/index.css). Change a token there and every page follows. Don't write raw
hex colors in components. The only exceptions are the avatar tints in
[`Avatar.tsx`](src/components/chat/Avatar.tsx).

## Rules

- White canvas, light grey surfaces, charcoal text, **one** accent (soft blue).
- No gradients, glows, blurs, glassmorphism or background shapes.
- No decorative animation. The only motion is color transitions on hover and the typing dots.
  Both stop when the user asks the OS to reduce motion.
- Use as few icons as possible (back, check, attach, send), always paired with a text label or an `aria-label`.
- Borders are thin (1px) and soft. Cards have no shadow.
- Spacing comes from the 4px scale below. Align to it, and leave plenty of white space.

## Color tokens

Tailwind classes are generated from the token names: `bg-surface`, `text-ink-muted`,
`border-line` and so on. Contrast ratios are WCAG 2.x, measured against white unless noted.

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `canvas` | `#ffffff` | Page and conversation background | — |
| `surface` | `#f7f7f5` | Sidebar, auth background, received bubbles | — |
| `surface-hover` | `#efefec` | Hovered rows | — |
| `surface-active` | `#e8e8e4` | Selected conversation | — |
| `line` | `#e6e6e1` | Dividers, cards | decorative |
| `line-strong` | `#d3d3cd` | Secondary buttons, chips | text identifies them |
| `field` | `#8f8f8a` | Input, composer and checkbox borders | 3.3:1 |
| `ink` | `#1b1b19` | Primary text | 17.3:1 |
| `ink-muted` | `#52524d` | Secondary text, previews | 7.9:1 (6.4:1 on `surface-active`) |
| `ink-subtle` | `#63635d` | Timestamps, hints, placeholders | 6.1:1 (4.9:1 on `surface-active`) |
| `accent` | `#2563eb` | Primary buttons, focus ring, unread badge | white text on it 5.2:1 |
| `accent-hover` | `#1d4ed8` | Primary button hover | white text on it 6.7:1 |
| `accent-soft` | `#e8f0fd` | Sent bubbles, selected rows in the people picker | `ink` on it 15:1 |
| `accent-ink` | `#1d4ed8` | Links, "typing…" | 6.7:1 (5.5:1 on `surface-active`) |
| `online` | `#16a34a` | Presence dot | 3.1:1 on `surface` |
| `success` / `-soft` / `-line` | `#166534` / `#f0fdf4` / `#bbf7d0` | "Account created" | 6.8:1 |
| `danger` / `-soft` / `-line` | `#b42318` / `#fef3f2` / `#fecdca` | Errors | 6.1:1 |
| `warning` / `-soft` / `-line` | `#92400e` / `#fffbeb` / `#fde68a` | "Session expired" | 6.8:1 |

Avatars use six muted tints. Every letter is at least 5.8:1 on its tint.

## Typography

- **Font:** Inter (400, 500, 600) from Google Fonts. If it can't load, the system UI font is used.
- **Sizes:** 12px for meta text (timestamps, hints), 14px for the UI and messages,
  15px for conversation titles, 20px for auth headings, and 36–48px for the home page hero only.
- **Weights:** 400 for body text, 500 for labels and names, 600 for headings and unread titles.
- **Line height:** 24px for message text and paragraphs.

## Spacing, size and radius

Spacing uses Tailwind's 4px scale.

| Token | Value | Typical use |
|---|---|---|
| `1` | 4px | Between grouped messages |
| `2` / `3` | 8 / 12px | Gaps inside rows, chips, icon buttons |
| `4` | 16px | Sidebar and composer padding on phones, between messages from different people |
| `6` | 24px | Conversation padding on desktop, card padding |
| `8` | 32px | Auth card padding, space between page sections |
| `16` | 64px | Header height, home page section padding |

| Element | Size |
|---|---|
| Buttons and inputs | 40px tall (`h-10`); compact ones in the sidebar are 32px (`h-8`) |
| Icon buttons | 36px square |
| Sidebar | 320px wide (352px on large screens) |
| Message column | at most 768px wide; bubbles at most 70% of that |

| Radius | Use |
|---|---|
| 6px (`rounded-md`) | Chips, logo mark |
| 8px (`rounded-lg`) | Buttons, inputs, list rows, notices |
| 12px (`rounded-xl`) | Message bubbles, composer, cards |
| full | Avatars, badges, presence dots |

## Components

These are defined once in `index.css` with `@utility`:

- **`btn`** is the base button: 40px tall, 14px medium text, 8px radius. Combine it with one of these:
  - **`btn-primary`:** the accent button, one per area (New chat, Log in, Send).
  - **`btn-secondary`:** white with a border.
  - **`btn-ghost`:** no border, just a grey hover. Used for back, attach and log out.
- **`field`** is for text inputs: 40px tall, `field` border, a blue border on focus,
  and a red border when `aria-invalid`.

There are also small shared React components: `Logo`, `Notice` (with success, error and warning
tones), `FormField`, `Avatar`, and the icons in `components/icons.tsx`.

## Accessibility requirements

These are requirements, not suggestions. Check every change against them.

1. **Contrast (WCAG 2.1 AA)**
   - Text must be at least 4.5:1 against its background. Large text (24px+, or 18.7px+ bold) must be at least 3:1.
   - Borders that identify a control (inputs, checkboxes) and status graphics (the presence dot) must be at least 3:1.
   - When you add a color, measure it and add its ratio to the table above.
2. **Don't rely on color alone.**
   - Online status is a dot only when online. The header also says "Online"/"Offline", and the list row's label says it too.
   - Errors use red *and* text. Unread uses a badge with a number *and* bold text.
   - Message status is written out: "Sent" or "Seen".
3. **Keyboard**
   - Everything works without a mouse.
   - Every focusable element shows the 2px accent focus outline (`:focus-visible`). Never remove it without a replacement; the composer moves it to its outer box.
   - The tab order follows the visual order.
   - In the message box, Enter sends and Shift+Enter adds a new line. A visible hint says so.
4. **Screen readers**
   - Every input has a label, visible or `sr-only`. Field errors are linked with `aria-describedby`.
   - Icon-only buttons have an `aria-label`.
   - Form errors use `role="alert"`; success and warning notices use `role="status"`.
   - The message list is `role="log"`, so new messages are announced. The typing indicator is `role="status"`.
   - Each conversation row has one clear label, e.g. "chattest_b, online, 2 unread, Ping again". The selected row has `aria-current="page"`.
   - The people picker uses `role="checkbox"` with `aria-checked`.
   - Decorative things (avatars, the home page's chat preview, separator lines) are `aria-hidden`.
5. **Motion:** honor `prefers-reduced-motion`. Animations and transitions stop, and new messages jump into view instead of scrolling smoothly.
6. **Touch and zoom**
   - Interactive targets are at least 32px, and 40px for main actions.
   - The layout works at 320px wide and at 200% zoom with no sideways scrolling.
   - Pages use `dvh`, so mobile browser toolbars don't hide the message box.
7. **Language and structure**
   - `<html lang="en">`.
   - Each screen has one `<h1>`.
   - Use landmarks: `header`, `nav`, `main`, and `aside` (the conversation sidebar).
   - Times are marked up with `<time dateTime>`.
