/**
 * Shared SSE client for chat surfaces (`/chat`, `/live/chat`, floating Raily).
 *
 * Parses `text/event-stream` frames emitted by `/api/central/chat` and
 * `/api/workspace/fusion-chat`: `meta` (retrieval receipts, right after
 * search), `delta` (`{ text }` tokens), and `done` (the final JSON payload).
 * When a caller did not ask for streaming — or the server answered with the
 * plain JSON shape instead — the JSON body is treated as the `done` payload,
 * so every chat component keeps one code path for both responses.
 */

export type ChatSseFrame = {
  /** SSE event name: `meta`, `delta`, or `done`. */
  event: string;
  /** Alias of `event`, matching the rail contracts parser shape. */
  type: string;
  /** Parsed JSON payload (or the raw string when the frame is not JSON). */
  data: unknown;
  /** Convenience accessor for delta frames: the `{ text }` token. */
  text?: string;
  /** Convenience accessor for meta frames: the retrieval payload. */
  meta?: unknown;
};

export type ChatSseHandlers = {
  onMeta?: (meta: unknown) => void;
  onDelta?: (text: string) => void;
  onDone?: (data: unknown) => void;
};

function parseFrameBlock(block: string): ChatSseFrame | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim() || event;
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
    // Comment lines (`: ...`) and unknown fields are ignored.
  }
  if (dataLines.length === 0) return null;
  const raw = dataLines.join("\n");
  let data: unknown = raw;
  try {
    data = JSON.parse(raw) as unknown;
  } catch {
    data = raw;
  }
  const frame: ChatSseFrame = { event, type: event, data };
  if (event === "delta") {
    const text =
      data && typeof data === "object" && "text" in data
        ? (data as { text?: unknown }).text
        : undefined;
    frame.text = typeof text === "string" ? text : raw;
  }
  if (event === "meta") {
    frame.meta = data;
  }
  return frame;
}

/**
 * Incremental parser: feed each decoded chunk plus the previous tail, get
 * back the complete frames and the unfinished remainder to keep buffering.
 */
export function parseChatSseBuffer(buffer: string): { frames: ChatSseFrame[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const frames: ChatSseFrame[] = [];
  for (const block of blocks) {
    const frame = parseFrameBlock(block);
    if (frame) frames.push(frame);
  }
  return { frames, rest };
}

/** Alias matching the rail contracts `parseSseChunk` return shape. */
export function parseSseChunk(buffer: string): { events: ChatSseFrame[]; rest: string } {
  const parsed = parseChatSseBuffer(buffer);
  return { events: parsed.frames, rest: parsed.rest };
}

/** Parse a complete SSE body, flushing a trailing unterminated frame. */
export function parseChatSseText(text: string): ChatSseFrame[] {
  const parsed = parseChatSseBuffer(text);
  const frames = [...parsed.frames];
  if (parsed.rest.trim()) {
    const flushed = parseChatSseBuffer(`${parsed.rest}\n\n`);
    frames.push(...flushed.frames);
  }
  return frames;
}

export function isChatSseResponse(response: Response): boolean {
  return (response.headers.get("content-type") ?? "").includes("text/event-stream");
}

function dispatchFrame(frame: ChatSseFrame, handlers: ChatSseHandlers): unknown {
  if (frame.event === "meta") {
    handlers.onMeta?.(frame.data);
    return undefined;
  }
  if (frame.event === "delta") {
    handlers.onDelta?.(frame.text ?? "");
    return undefined;
  }
  if (frame.event === "done") {
    handlers.onDone?.(frame.data);
    return frame.data;
  }
  return undefined;
}

/**
 * Consume a chat response, streaming `meta`/`delta` frames into the handlers
 * as they arrive and resolving with the `done` payload. A plain JSON
 * response (no SSE content type) is delivered through `onDone` unchanged,
 * which is the JSON fallback path. Abort errors from the caller's
 * `AbortController` propagate to the caller.
 */
export async function consumeChatSseStream<T = unknown>(
  response: Response,
  handlers: ChatSseHandlers = {},
): Promise<T | null> {
  if (!isChatSseResponse(response)) {
    const data = (await response.json().catch(() => null)) as T | null;
    if (data !== null && data !== undefined) {
      handlers.onDone?.(data);
      return data;
    }
    return null;
  }

  if (!response.body) return null;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let doneData: unknown = null;
  let sawDone = false;

  const handleFrames = (frames: ChatSseFrame[]): void => {
    for (const frame of frames) {
      const result = dispatchFrame(frame, handlers);
      if (frame.event === "done") {
        sawDone = true;
        doneData = result;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseChatSseBuffer(buffer);
    buffer = parsed.rest;
    handleFrames(parsed.frames);
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    handleFrames(parseChatSseBuffer(`${buffer}\n\n`).frames);
  }

  return sawDone ? (doneData as T) : null;
}

/** Alias for `consumeChatSseStream`. */
export const streamChatSseResponse = consumeChatSseStream;

/** Alias for `consumeChatSseStream`. */
export const readChatSseStream = consumeChatSseStream;
