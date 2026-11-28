export type DiscoveryDocBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string }
  | { type: "rule" };

export type DiscoveryDoc = {
  id: string;
  category: string;
  path: string;
  title: string;
  blocks: DiscoveryDocBlock[];
  omittedBlocks: number;
};

export function docId(relativePath: string): string {
  return relativePath
    .replace(/\.md$/i, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

export function safeDocHref(href: string): string | null {
  const value = href.trim();
  if (/^https?:\/\//i.test(value) || /^mailto:/i.test(value) || value.startsWith("/")) {
    return value;
  }
  if (value.startsWith("#")) return value;
  if (/^[a-zA-Z0-9_./-]+\.md(?:#[a-zA-Z0-9_-]+)?$/i.test(value)) {
    return `#doc-${docId(value.split("#")[0])}`;
  }
  return null;
}
