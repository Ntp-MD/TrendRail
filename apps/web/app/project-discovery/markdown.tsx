import { createElement, type ReactNode } from "react";

import { type DiscoveryDoc, type DiscoveryDocBlock, safeDocHref } from "./doc-model";

const INLINE_PATTERN = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/g;

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    const key = `${index}-${match[0]}`;
    if (match[2]) {
      nodes.push(<strong key={key}>{renderInline(match[2])}</strong>);
    } else if (match[3]) {
      nodes.push(<code key={key}>{match[3]}</code>);
    } else if (match[4] && match[5]) {
      const href = safeDocHref(match[5]);
      nodes.push(
        href ? (
          <a
            key={key}
            href={href}
            target={/^https?:\/\//i.test(href) ? "_blank" : undefined}
            rel={/^https?:\/\//i.test(href) ? "noreferrer" : undefined}
          >
            {renderInline(match[4])}
          </a>
        ) : (
          <span key={key}>{renderInline(match[4])}</span>
        ),
      );
    }
    cursor = index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function renderBlock(block: DiscoveryDocBlock, index: number, doc: DiscoveryDoc): ReactNode {
  if (block.type === "heading") {
    const tag = `h${Math.min(6, block.level + 3)}`;
    return createElement(
      tag,
      { key: index, id: `${doc.id}-${slug(block.text)}` },
      renderInline(block.text),
    );
  }
  if (block.type === "paragraph") {
    return <p key={index}>{renderInline(block.text)}</p>;
  }
  if (block.type === "list") {
    const Tag = block.ordered ? "ol" : "ul";
    return (
      <Tag key={index}>
        {block.items.map((item) => (
          <li key={item}>{renderInline(item)}</li>
        ))}
      </Tag>
    );
  }
  if (block.type === "quote") {
    return (
      <blockquote key={index}>
        <p>{renderInline(block.text)}</p>
      </blockquote>
    );
  }
  return <hr key={index} className="discovery-markdown-rule" />;
}

export function MarkdownDocument({ doc }: { doc: DiscoveryDoc }) {
  const blocks = doc.blocks[0]?.type === "heading" ? doc.blocks.slice(1) : doc.blocks;
  return (
    <div className="discovery-markdown">
      {blocks.map((block, index) => renderBlock(block, index, doc))}
    </div>
  );
}
