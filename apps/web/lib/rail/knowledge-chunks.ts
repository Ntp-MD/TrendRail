export type RailChunk = {
  index: number;
  text: string;
  metadata: { title?: string };
};

function splitLongSegment(segment: string, maxChars: number): string[] {
  if (segment.length <= maxChars) return [segment];
  const words = [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(segment)]
    .map((entry) => entry.segment)
    .filter(Boolean);
  const parts: string[] = [];
  let current = "";
  for (const word of words) {
    if (current && current.length + word.length > maxChars) {
      parts.push(current.trim());
      current = "";
    }
    if (word.length > maxChars) {
      if (current) {
        parts.push(current.trim());
        current = "";
      }
      for (let offset = 0; offset < word.length; offset += maxChars) {
        parts.push(word.slice(offset, offset + maxChars));
      }
      continue;
    }
    current += word;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function chunkRailText(input: {
  text: string;
  title?: string;
  targetChars?: number;
  maxChars?: number;
  overlapChars?: number;
}): RailChunk[] {
  const text = input.text.replace(/\s+/gu, " ").trim();
  if (!text) return [];
  const targetChars = Math.max(1, input.targetChars ?? 900);
  const maxChars = Math.max(targetChars, input.maxChars ?? 1400);
  const overlapChars = Math.max(0, Math.min(input.overlapChars ?? 180, maxChars - 1));
  const sentences = [...new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text)]
    .flatMap((entry) => splitLongSegment(entry.segment.trim(), maxChars))
    .filter(Boolean);

  const chunks: RailChunk[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length + 1 > targetChars) {
      chunks.push({ index: chunks.length, text: current.trim(), metadata: { title: input.title } });
      current = overlapChars ? current.trim().slice(-overlapChars).trim() : "";
    }
    if (current && current.length + sentence.length + 1 > maxChars) current = "";
    current = current ? `${current} ${sentence}` : sentence;
  }
  if (current.trim()) {
    chunks.push({ index: chunks.length, text: current.trim(), metadata: { title: input.title } });
  }
  return chunks;
}
