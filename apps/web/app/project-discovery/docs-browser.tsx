"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { DiscoveryDoc, DiscoveryDocBlock } from "./doc-model";
import { MarkdownDocument } from "./markdown";

type LoadState = "idle" | "loading" | "ready" | "error";
type DocsPayload = { docs?: DiscoveryDoc[] };

function blockText(block: DiscoveryDocBlock): string {
  if (block.type === "list") return block.items.join(" ");
  return block.type === "rule" ? "" : block.text;
}

function defaultDocument(docs: DiscoveryDoc[]): DiscoveryDoc | null {
  return (
    docs.find((doc) => doc.path === "README.md") ??
    docs.find((doc) => doc.path === "00-executive-summary.md") ??
    docs[0] ??
    null
  );
}

function idFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, "");
  return hash.startsWith("doc-") ? hash.slice(4) : null;
}

export function DiscoveryDocsBrowser({
  documentCount,
  categoryCount,
  omittedBlocks,
}: {
  documentCount: number;
  categoryCount: number;
  omittedBlocks: number;
}) {
  const [docs, setDocs] = useState<DiscoveryDoc[] | null>(null);
  const [state, setState] = useState<LoadState>("idle");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const viewerRef = useRef<HTMLElement | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState("loading");
    try {
      const response = await fetch("/api/project-discovery/docs", {
        cache: "force-cache",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Document library request failed");
      const payload = (await response.json()) as DocsPayload;
      if (!Array.isArray(payload.docs)) throw new Error("Document library response is invalid");
      const loaded = payload.docs;
      setDocs(loaded);
      setState("ready");
      const hashId = idFromHash();
      const target = loaded.find((doc) => doc.id === hashId) ?? defaultDocument(loaded);
      setSelectedId(target?.id ?? null);
      if (hashId && target) {
        requestAnimationFrame(() => {
          document.getElementById(`doc-${target.id}`)?.scrollIntoView({ block: "start" });
        });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setState("error");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (window.location.hash.startsWith("#doc-")) void load();
    return () => abortRef.current?.abort();
  }, [load]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const doc of docs ?? []) counts.set(doc.category, (counts.get(doc.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [docs]);

  const searchIndex = useMemo(() => {
    const index = new Map<string, string>();
    for (const doc of docs ?? []) {
      index.set(
        doc.id,
        `${doc.title} ${doc.path} ${doc.blocks.map(blockText).join(" ")}`.toLowerCase(),
      );
    }
    return index;
  }, [docs]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (docs ?? []).filter((doc) => {
      if (category !== "all" && doc.category !== category) return false;
      return !term || searchIndex.get(doc.id)?.includes(term);
    });
  }, [category, docs, query, searchIndex]);

  const selected = filtered.find((doc) => doc.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (!selected || selected.id === selectedId) return;
    setSelectedId(selected.id);
  }, [selected, selectedId]);

  useEffect(() => {
    if (state !== "ready" || !docs) return;
    const onHashChange = () => {
      const id = idFromHash();
      if (!id || !docs.some((doc) => doc.id === id)) return;
      setQuery("");
      setCategory("all");
      setSelectedId(id);
      requestAnimationFrame(() => {
        document.getElementById(`doc-${id}`)?.scrollIntoView({ block: "start" });
      });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [docs, state]);

  function selectDocument(id: string) {
    setSelectedId(id);
    window.history.replaceState(null, "", `#doc-${id}`);
    requestAnimationFrame(() => viewerRef.current?.focus({ preventScroll: true }));
  }

  function clearFilters() {
    setQuery("");
    setCategory("all");
  }

  if (state === "idle") {
    return (
      <div className="discovery-library-launch">
        <div className="discovery-library-launch-copy">
          <h3>Open the full library</h3>
          <p>
            Search every document by title, path, or content. The full package loads only when you
            open it, so the report above stays fast.
          </p>
        </div>
        <div className="discovery-library-stats">
          <span>
            <strong>{documentCount}</strong> documents
          </span>
          <span>
            <strong>{categoryCount}</strong> categories
          </span>
          <span>
            <strong>{omittedBlocks}</strong> technical blocks omitted
          </span>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => void load()}>
          Open full library
        </button>
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="discovery-library-state" role="status" aria-live="polite">
        <p>Loading {documentCount} documents…</p>
      </div>
    );
  }

  if (state === "error" || !docs) {
    return (
      <div className="discovery-library-state" role="alert">
        <h3>The document library could not load</h3>
        <p>Your connection or the document service is unavailable. Try again.</p>
        <button className="btn btn-ghost" type="button" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="discovery-docs-browser">
      <div className="discovery-docs-toolbar">
        <label className="discovery-docs-search">
          <span>Search documents</span>
          <input
            type="search"
            value={query}
            placeholder="Title, path, or content…"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="discovery-docs-category">
          <span>Category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All categories ({docs.length})</option>
            {categories.map(([name, count]) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
        </label>
        <p className="discovery-docs-count" role="status" aria-live="polite">
          {filtered.length} / {docs.length}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="discovery-docs-empty">
          <h3>No documents match</h3>
          <p>Try another word or clear the category filter.</p>
          <button className="btn btn-ghost" type="button" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="discovery-docs-layout">
          <nav className="discovery-docs-index" aria-label="Documents">
            {filtered.map((doc) => (
              <button
                className="discovery-doc-button"
                type="button"
                key={doc.id}
                aria-current={selected?.id === doc.id ? "page" : undefined}
                onClick={() => selectDocument(doc.id)}
              >
                <strong>{doc.title}</strong>
                <small>{doc.path}</small>
                {doc.omittedBlocks > 0 ? (
                  <span className="discovery-badge">{doc.omittedBlocks} omitted</span>
                ) : null}
              </button>
            ))}
          </nav>

          {selected ? (
            <article
              className="discovery-docs-viewer"
              id={`doc-${selected.id}`}
              ref={viewerRef}
              tabIndex={-1}
              aria-labelledby={`doc-title-${selected.id}`}
            >
              <header className="discovery-docs-viewer-head">
                <span className="discovery-docs-viewer-path">{selected.path}</span>
                <h3 id={`doc-title-${selected.id}`}>{selected.title}</h3>
                {selected.omittedBlocks > 0 ? (
                  <span className="discovery-badge">
                    {selected.omittedBlocks} technical blocks omitted
                  </span>
                ) : null}
              </header>
              <MarkdownDocument doc={selected} />
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
