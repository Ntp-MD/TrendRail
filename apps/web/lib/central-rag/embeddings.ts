/**
 * Embedding helpers for the central consensus RAG (Phase 1.2).
 *
 * `embedTextLocal` is a deterministic, offline 768-d hashed embedding: word
 * tokens plus character 3-grams (the trigrams carry Thai text, which has no
 * spaces between words) are hashed into a signed vector and L2-normalized.
 * Identical texts embed identically, and near-identical texts land within a
 * fraction of cosine distance of each other. `embedTexts` optionally prefers
 * the remote Gemini `text-embedding-004` model (also 768-d) when
 * `GEMINI_API_KEY` is set and `preferRemote` is true, with a clean fallback
 * to the local embedder on any failure or shape mismatch.
 */

export const EMBEDDING_DIM = 768;
export const GEMINI_EMBEDDING_MODEL = "text-embedding-004";

export type EmbeddingFetch = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok?: boolean; status: number; json: () => Promise<unknown> }>;

export type EmbedTextsOptions = {
  /** Only when true (and a key is available) is Gemini called. */
  preferRemote?: boolean;
  apiKey?: string;
  model?: string;
  fetchImpl?: EmbeddingFetch;
};

/** FNV-1a over code points with a final avalanche mix (deterministic). */
function hashFeature(feature: string): number {
  let hash = 2166136261;
  for (const char of feature) {
    const code = char.codePointAt(0) ?? 0;
    hash ^= code;
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822519);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489917);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

function normalizeVector(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm);
  if (norm === 0 || !Number.isFinite(norm)) return vector.slice();
  return vector.map((value) => value / norm);
}

/**
 * Deterministic local embedding: L2-normalized 768-d signed hash vector over
 * word tokens (weight 1) and character 3-grams (weight 0.4). Empty or
 * whitespace-only text yields the zero vector.
 */
export function embedTextLocal(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIM).fill(0);
  const addFeature = (feature: string, weight: number) => {
    const hash = hashFeature(feature);
    const index = hash % EMBEDDING_DIM;
    const sign = (hash >>> 8) % 2 === 0 ? 1 : -1;
    vector[index] = (vector[index] ?? 0) + sign * weight;
  };

  const normalized = String(text ?? "").toLowerCase();
  const words = normalized.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  for (const word of words) addFeature(`w:${word}`, 1);

  // Character 3-grams over the cleaned text carry Thai runs (no word spaces).
  const cleaned = normalized.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  for (let index = 0; index + 3 <= cleaned.length; index += 1) {
    addFeature(`g:${cleaned.slice(index, index + 3)}`, 0.4);
  }

  return normalizeVector(vector);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < length; index += 1) {
    const valueA = a[index] ?? 0;
    const valueB = b[index] ?? 0;
    dot += valueA * valueB;
    normA += valueA * valueA;
    normB += valueB * valueB;
  }
  if (normA === 0 || normB === 0) return 0;
  const similarity = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  if (!Number.isFinite(similarity)) return 0;
  return Math.max(-1, Math.min(1, similarity));
}

/** Format a vector as a pgvector literal, e.g. `[0.1,-0.2]` (768 values). */
export function toPgVectorLiteral(vec: readonly number[]): string {
  const parts = vec.map((value) => {
    const number = typeof value === "number" && Number.isFinite(value) ? value : 0;
    return String(Number(number.toFixed(6)));
  });
  return `[${parts.join(",")}]`;
}

function isValidRemoteEmbeddings(payload: unknown, expected: number): number[][] | null {
  if (!payload || typeof payload !== "object") return null;
  const embeddings = (payload as { embeddings?: unknown }).embeddings;
  if (!Array.isArray(embeddings) || embeddings.length !== expected) return null;
  const vectors: number[][] = [];
  for (const entry of embeddings) {
    if (!entry || typeof entry !== "object") return null;
    const values = (entry as { values?: unknown }).values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIM) return null;
    if (!values.every((value) => typeof value === "number" && Number.isFinite(value))) return null;
    vectors.push(normalizeVector(values as number[]));
  }
  return vectors;
}

/**
 * Embed texts locally, or via Gemini `text-embedding-004` when
 * `preferRemote` is true and `GEMINI_API_KEY` (or `options.apiKey`) is set.
 * Any remote failure or unexpected shape falls back to `embedTextLocal`
 * for the whole batch (never a partial mix of dimensions).
 */
export async function embedTexts(
  texts: readonly string[],
  options: EmbedTextsOptions = {},
): Promise<number[][]> {
  const local = () => texts.map((text) => embedTextLocal(text));
  if (!options.preferRemote || texts.length === 0) return local();

  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) return local();

  const model = (options.model ?? GEMINI_EMBEDDING_MODEL).trim() || GEMINI_EMBEDDING_MODEL;
  const fetchImpl: EmbeddingFetch = options.fetchImpl ?? (fetch as unknown as EmbeddingFetch);

  try {
    const response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          requests: texts.map((text) => ({
            model: `models/${model}`,
            content: { parts: [{ text: String(text ?? "") }] },
          })),
        }),
      },
    );
    if (response.ok === false || response.status < 200 || response.status >= 300) {
      return local();
    }
    const payload = await response.json();
    return isValidRemoteEmbeddings(payload, texts.length) ?? local();
  } catch {
    return local();
  }
}
