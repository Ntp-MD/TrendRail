# AI, Streaming, and Chat Surface Craft

Reference for [SKILL.md](../SKILL.md). Conversational assistants, agent sidebars, and streaming AI panels fail differently from static pages: they stay busy for seconds, mutate mid-read, call external tools, and often launch nested modals or popovers. Apply these guardrails whenever building or auditing AI chat drawers, inline copilots, or streaming workspaces.

## 1. Honest Execution and Tool Transparency

- **Immediate pending feedback (< 400ms):** The moment a user sends a prompt or clicks a proactive action trigger, echo the user's message immediately and display an explicit pending state so the surface never appears frozen.
- **Separate thinking, tool execution, and streaming:** Distinguish clearly between waiting/reasoning, calling live tools (naming the active action in plain language such as checking live feeds or saving memory), and streaming the final response.
- **Prevent silent hangs:** Surface a visible **Stop** control while a turn is running so users can abort slow generations, and handle network drops, timeouts, or rate limits with a clear explanation plus a one-click **Retry** action rather than an eternal spinner.
- **Live dashboard synchronization:** When an AI tool mutates application state (saving a memory, creating a playbook, updating a filter, adding a record), synchronize visible counters, badges, and lists immediately without forcing a manual page reload.

## 2. Streaming Scroll and Reading Calm

- **Smart sticky-bottom scroll:** Auto-scroll to follow incoming streamed tokens only while the user is anchored near the bottom of the transcript.
- **Never fight manual scrolling:** The moment the user scrolls upward to read earlier messages, pause auto-scroll immediately and surface a compact `Jump to latest` button instead of yanking the viewport back down.
- **Zero layout jitter during streaming:** Keep message bubbles, avatars, and action toolbars stable as lines wrap in. Avoid resizing the composer container unexpectedly or shifting surrounding page columns while text streams.

## 3. Rich Output, Markdown, and Overflow Safety

- **Clean formatted rendering everywhere:** Render Markdown consistently (paragraphs, lists, bold emphasis, inline code, fenced code blocks, clickable links) in both live chat threads and secondary review surfaces (such as feedback logs, history drawers, or memory previews) so raw `**bold**` or broken tokens never leak to the user.
- **Safe links and long unbroken tokens:** Constrain message containers with `min-width: 0` and `overflow-wrap: anywhere` so long URLs, JSON payloads, or hashes never create horizontal overflow on `390px` mobile screens. Keep code blocks horizontally scrollable inside their own box with a clear one-click `Copy` control.
- **Honest uncertainty and citations:** Keep source links, timestamps, and tool receipts readable and compact behind clean inline disclosures (`<details>` or expandable chips) so verification is one tap away without burying the main answer.

## 4. Composer, Feedback, and Overlay Coordination

- **Predictable composer shortcuts:** Support `Enter` to send and `Shift+Enter` for a newline (or clearly label the active shortcut on multi-line editors), disable empty/whitespace submissions cleanly, keep the send trigger reachable on touch (`>= 44px–48px`), and restore unsent draft text if a request fails so the user never loses a typed prompt.
- **Tactile message actions:** Place copy, retry, and feedback (`Thumbs up` / `Thumbs down`) controls cleanly beside assistant replies with clear pressed/saved states (`aria-pressed="true"`, localized confirmation label) and inline correction forms that respect keyboard focus and `Escape` dismissal.
- **Header resilience on narrow mobile (`390px`):** Keep the assistant title, memory/playbook counters, help triggers, and close button balanced on narrow viewports so the assistant name never fractures mid-word and every tap target stays `>= 44px–48px`.
- **Top Layer and nested modal safety:** When a chat surface runs inside a native `popover` or `<dialog>` Top Layer and launches an inner modal (such as a brain/settings dialog or delete confirmation), coordinate layers cleanly so the inner modal is never trapped behind the chat panel, single `Escape` closes only the topmost layer, and closing the modal restores focus cleanly.
- **Read-only and security guardrails:** Respect viewer/read-only permissions by hiding or clearly gating write actions (memory saves, playbook edits, feedback mutations), and return specific `400` validation copy when sensitive input (such as API keys or passwords) is intentionally blocked rather than a generic `500` error.
