import type { ReactNode } from "react";

/**
 * Safe, dependency-free rendering for model answers (Raily chat bubbles,
 * shared answer reports). Builds React elements only, never HTML strings,
 * so model output can never inject markup. Supports the subset models
 * actually emit: headings, bullet and numbered lists, paragraphs, bold,
 * italic, inline code, HTTPS links, and `[n]` citation markers.
 */

type Block =
  | { id: string; kind: "heading"; text: string }
  | { id: string; kind: "paragraph"; lines: Array<{ id: string; text: string }> }
  | { id: string; kind: "bullets"; items: Array<{ id: string; text: string }> }
  | { id: string; kind: "numbers"; items: Array<{ id: string; marker: string; text: string }> };

const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
const BULLET = /^\s*[-*•]\s+(.+)$/;
const NUMBERED = /^\s*(\d{1,2})[.)]\s+(.+)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const BOLD_LINE = /^\s*\*\*([^*]+)\*\*:?\s*$/;

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  let seq = 0;
  const nextId = (prefix: string) => {
    seq += 1;
    return `${prefix}-${seq}`;
  };
  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const rawLine of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    if (!line.trim() || RULE.test(line)) {
      flush();
      continue;
    }
    const heading = line.match(HEADING) ?? line.match(BOLD_LINE);
    if (heading) {
      flush();
      blocks.push({ id: nextId("h"), kind: "heading", text: heading[1].trim() });
      continue;
    }
    const bullet = line.match(BULLET);
    if (bullet) {
      if (current?.kind !== "bullets") {
        flush();
        current = { id: nextId("ul"), kind: "bullets", items: [] };
      }
      current.items.push({ id: nextId("li"), text: bullet[1].trim() });
      continue;
    }
    const numbered = line.match(NUMBERED);
    if (numbered) {
      if (current?.kind !== "numbers") {
        flush();
        current = { id: nextId("ol"), kind: "numbers", items: [] };
      }
      current.items.push({
        id: nextId("nli"),
        marker: `${numbered[1]}.`,
        text: numbered[2].trim(),
      });
      continue;
    }
    if (current?.kind === "bullets" || current?.kind === "numbers") {
      // A wrapped continuation line belongs to the previous list item.
      if (/^\s{2,}\S/.test(rawLine)) {
        const items = current.items;
        const last = items[items.length - 1];
        if (last) last.text = `${last.text} ${line.trim()}`;
        continue;
      }
      flush();
    }
    if (current?.kind !== "paragraph") {
      flush();
      current = { id: nextId("p"), kind: "paragraph", lines: [] };
    }
    current.lines.push({ id: nextId("ln"), text: line.trim() });
  }
  flush();
  return blocks;
}

const INLINE =
  /(\*\*([^*\n]+)\*\*)|(`([^`\n]+)`)|(\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\))|(\[(\d{1,2})\])|((?<![\w*])\*([^*\n]+)\*(?![\w*]))|((?<![\w_])_([^_\n]+)_(?![\w_]))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    const key = `${keyPrefix}-${index}`;
    if (match[1]) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {match[2]}
        </strong>,
      );
    } else if (match[3]) {
      nodes.push(
        <code key={key} className="rounded-sm bg-muted px-1 font-mono text-[0.9em]">
          {match[4]}
        </code>,
      );
    } else if (match[5]) {
      nodes.push(
        <a
          key={key}
          href={match[7]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
        >
          {match[6]}
        </a>,
      );
    } else if (match[8]) {
      nodes.push(
        <span
          key={key}
          className="align-super text-[0.7em] font-medium text-muted-foreground tabular-nums"
        >
          [{match[9]}]
        </span>,
      );
    } else if (match[10]) {
      nodes.push(<em key={key}>{match[11]}</em>);
    } else if (match[12]) {
      nodes.push(<em key={key}>{match[13]}</em>);
    }
    last = start + match[0].length;
    index += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function AnswerMarkdown({ text, className }: { text: string; className?: string }) {
  const blocks = parseBlocks(text);
  return (
    <div
      className={[
        "flex min-w-0 flex-col gap-3 text-sm leading-relaxed text-card-foreground [overflow-wrap:anywhere]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {blocks.map((block) => {
        if (block.kind === "heading") {
          return (
            <p key={block.id} className="text-base leading-snug font-semibold text-foreground">
              {renderInline(block.text, block.id)}
            </p>
          );
        }
        if (block.kind === "bullets") {
          return (
            <ul key={block.id} className="flex list-none flex-col gap-2">
              {block.items.map((item) => (
                <li key={item.id} className="flex min-w-0 gap-2">
                  <span aria-hidden="true" className="shrink-0 text-muted-foreground">
                    •
                  </span>
                  <span className="min-w-0">{renderInline(item.text, item.id)}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === "numbers") {
          return (
            <ol key={block.id} className="flex list-none flex-col gap-2">
              {block.items.map((item) => (
                <li key={item.id} className="flex min-w-0 gap-2">
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-medium text-muted-foreground tabular-nums"
                  >
                    {item.marker}
                  </span>
                  <span className="min-w-0">{renderInline(item.text, item.id)}</span>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={block.id}>
            {block.lines.map((line, lineIndex) => (
              <span key={line.id}>
                {lineIndex > 0 ? <br /> : null}
                {renderInline(line.text, line.id)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/** Human answer time: `43778` -> `43.8 วิ`, `1300` -> `1.3 วิ`. */
export function formatAnswerSeconds(ms: number, lang: "th" | "en" = "th"): string {
  const seconds = Math.max(0, ms) / 1000;
  const value = seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1);
  return lang === "th" ? `${value} วิ` : `${value}s`;
}

const NO_EVIDENCE_PATTERNS = [
  /ไม่มีข้อมูลที่ยืนยันได้/,
  /ไม่มีข้อมูลที่เพียงพอ/,
  /ยังไม่มีข้อมูล/,
  /ไม่พบข้อมูล/,
  /ไม่สามารถ(?:สรุป|ตอบ|วิเคราะห์|ยืนยัน)[^.\n]{0,40}ได้/,
  /no verified (data|information|evidence)/i,
  /not enough (verified )?evidence/i,
];

/**
 * True when reply prose explicitly states that verified data is missing or
 * insufficient (even if background sources were attached), so consensus badges
 * do not contradict an honest refusal.
 */
export function isAbstentionProse(reply: string): boolean {
  const text = reply.trim();
  if (!text) return false;
  return text.length < 700 && NO_EVIDENCE_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * True when an answer is an honest "no verified data" reply with no market
 * receipt, so follow-up actions (task, Brief, share) would only spread an
 * empty answer.
 */
export function isNoEvidenceAnswer(reply: string, verifiedSourceCount: number): boolean {
  if (verifiedSourceCount > 0) return false;
  const text = reply.trim();
  if (!text) return true;
  return text.length < 600 && NO_EVIDENCE_PATTERNS.some((pattern) => pattern.test(text));
}
