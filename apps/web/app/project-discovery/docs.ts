import "server-only";

import * as fs from "node:fs";
import * as path from "node:path";

import { type DiscoveryDoc, type DiscoveryDocBlock, docId } from "./doc-model";

export type { DiscoveryDoc, DiscoveryDocBlock } from "./doc-model";
export { docId, safeDocHref } from "./doc-model";

const TECHNICAL_DETAIL =
  /\b(database|supabase|postgres(?:ql)?|schema|migrations?|row level security|rls|deploy(?:ment|ed|s|ing)?|vercel|hosting|serverless|infrastructure|docker|render blueprint|ci(?:\/cd)?|github actions|environment variables?|api keys?|secrets?|dns)\b/i;

function docsRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), "docs/marketing-intelligence"),
    path.resolve(process.cwd(), "../../docs/marketing-intelligence"),
    path.resolve(process.cwd(), "../docs/marketing-intelligence"),
  ];
  const root = candidates.find((candidate) => fs.existsSync(candidate));
  if (!root) throw new Error("Marketing intelligence documents are unavailable");
  return root;
}

function markdownFiles(dir: string, base = ""): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = base ? `${base}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(full, relative);
    return entry.name.endsWith(".md") ? [relative] : [];
  });
}

function plainText(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`]/g, "")
    .trim();
}

function isBlockStart(line: string): boolean {
  return /^(#{1,6})\s+|^[-*]\s+|^\d+[.)]\s+|^>\s?|^---\s*$/.test(line);
}

function parseBlocks(source: string): { blocks: DiscoveryDocBlock[]; omittedBlocks: number } {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: DiscoveryDocBlock[] = [];
  let omittedBlocks = 0;
  let skippedHeading = 0;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      if (skippedHeading && level <= skippedHeading) skippedHeading = 0;
      if (skippedHeading) {
        omittedBlocks += 1;
        index += 1;
        continue;
      }
      if (TECHNICAL_DETAIL.test(heading[2])) {
        skippedHeading = level;
        omittedBlocks += 1;
      } else {
        blocks.push({ type: "heading", level, text: heading[2].trim() });
      }
      index += 1;
      continue;
    }

    if (skippedHeading) {
      omittedBlocks += 1;
      index += 1;
      continue;
    }

    if (/^---\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quote.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      const text = quote.join(" ").trim();
      if (TECHNICAL_DETAIL.test(text)) omittedBlocks += 1;
      else blocks.push({ type: "quote", text });
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ""));
        index += 1;
      }
      const kept = items.filter((item) => !TECHNICAL_DETAIL.test(item));
      omittedBlocks += items.length - kept.length;
      if (kept.length) blocks.push({ type: "list", ordered: false, items: kept });
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+[.)]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+[.)]\s+/, ""));
        index += 1;
      }
      const kept = items.filter((item) => !TECHNICAL_DETAIL.test(item));
      omittedBlocks += items.length - kept.length;
      if (kept.length) blocks.push({ type: "list", ordered: true, items: kept });
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index].trim())) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    const text = paragraph.join(" ").trim();
    if (TECHNICAL_DETAIL.test(text)) omittedBlocks += 1;
    else blocks.push({ type: "paragraph", text });
  }

  return { blocks, omittedBlocks };
}

export function loadDiscoveryDocs(): DiscoveryDoc[] {
  const root = docsRoot();
  return markdownFiles(root)
    .sort((a, b) => a.localeCompare(b))
    .map((relative) => {
      const source = fs.readFileSync(path.join(root, relative), "utf8");
      const parsed = parseBlocks(source);
      const firstHeading = parsed.blocks.find(
        (block): block is Extract<DiscoveryDocBlock, { type: "heading" }> =>
          block.type === "heading",
      );
      const segments = relative.split("/");
      return {
        id: docId(relative),
        category: segments.length > 1 ? segments[0] : "Overview",
        path: relative,
        title: firstHeading
          ? plainText(firstHeading.text)
          : plainText(relative.replace(/\.md$/i, "")),
        blocks: parsed.blocks,
        omittedBlocks: parsed.omittedBlocks,
      };
    });
}

const TECHNICAL_TREE_NAME =
  /^(\.vercel|\.env(?:\..*)?|supabase|migrations?|db\.py|Dockerfile(?:\..*)?|docker-compose(?:\..*)?|render\.yaml|vercel\.json)$/i;

export function filterTechnicalTree<
  T extends { name: string; type: "file" | "dir"; children?: T[] },
>(node: T): T | null {
  if (TECHNICAL_TREE_NAME.test(node.name)) return null;
  if (node.type === "file" || !node.children) return node;
  const children = node.children
    .map((child) => filterTechnicalTree(child))
    .filter((child): child is T => child !== null);
  return { ...node, children };
}
