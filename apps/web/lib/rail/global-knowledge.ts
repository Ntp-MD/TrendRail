import "server-only";

import { createHash } from "node:crypto";

import { RAIL_PRODUCT_FACTS } from "./product-knowledge";

export const RAIL_KNOWLEDGE_INDEXER_VERSION = 1;

export type GlobalKnowledgeArtifact = {
  sourceId: string;
  evidenceKind: "product";
  sourceType: "product";
  title: string;
  content: string;
  url: string;
  approved: boolean;
  contentHash: string;
  indexerVersion: number;
  metadata: Record<string, unknown>;
};

export function prepareGlobalKnowledgeArtifacts(): GlobalKnowledgeArtifact[] {
  return RAIL_PRODUCT_FACTS.map((fact) => {
    const content = `${fact.labelEn}: ${fact.textEn}\n${fact.labelTh}: ${fact.textTh}`;
    return {
      sourceId: fact.id,
      evidenceKind: "product",
      sourceType: "product",
      title: fact.labelEn,
      content,
      url: fact.href,
      approved: true,
      contentHash: createHash("sha256").update(`${fact.id}|${content}`).digest("hex"),
      indexerVersion: RAIL_KNOWLEDGE_INDEXER_VERSION,
      metadata: { href: fact.href, aliases: fact.aliases },
    };
  });
}
