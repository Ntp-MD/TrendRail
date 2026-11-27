"use client";

import { useMemo, useState } from "react";

import type { DiscoveryFeature, TreeNode } from "./report-data";

const STATUS_LABEL: Record<string, string> = {
  working: "status-working",
  partial: "status-partial",
  blocked: "status-blocked",
  disabled: "status-disabled",
};

function statusClass(status: string): string {
  return STATUS_LABEL[status.toLowerCase()] ?? "status-planned";
}

function formatSize(size?: number): string {
  if (!size || size < 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function countFiles(node: TreeNode): number {
  if (node.type === "file") return 1;
  return (node.children ?? []).reduce((sum, child) => sum + countFiles(child), 0);
}

function filterTree(node: TreeNode, query: string): TreeNode | null {
  if (!query) return node;
  if (node.type === "file") {
    return node.name.toLowerCase().includes(query) ? node : null;
  }
  const nameMatches = node.name.toLowerCase().includes(query);
  const children = (node.children ?? [])
    .map((child) => filterTree(child, query))
    .filter((child): child is TreeNode => child !== null);
  if (!nameMatches && children.length === 0) return null;
  return { ...node, children: nameMatches ? node.children : children };
}

function TreeBranch({
  node,
  base,
  depth,
  query,
}: {
  node: TreeNode;
  base: string;
  depth: number;
  query: string;
}) {
  if (node.type === "file") {
    const path = base ? `${base}/${node.name}` : node.name;
    return (
      <div className="discovery-file" title={path}>
        <span className="discovery-file-name">{node.name}</span>
        <span className="discovery-file-size">{formatSize(node.size)}</span>
      </div>
    );
  }

  const path = base ? `${base}/${node.name}` : node.name;
  const children = node.children ?? [];
  return (
    <details className="discovery-dir" open={query ? true : depth < 1}>
      <summary>
        <span className="discovery-dir-name">{node.name}</span>
        <span className="discovery-dir-count">{countFiles(node)}</span>
      </summary>
      <div className="discovery-children">
        {children.map((child, index) => (
          <TreeBranch
            key={`${child.name}-${index}`}
            node={child}
            base={path}
            depth={depth + 1}
            query={query}
          />
        ))}
      </div>
    </details>
  );
}

export function FeatureExplorer({ features }: { features: DiscoveryFeature[] }) {
  const [query, setQuery] = useState("");
  const [module, setModule] = useState("All");

  const modules = useMemo(
    () => ["All", ...Array.from(new Set(features.map((feature) => feature.module)))],
    [features],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return features.filter((feature) => {
      const inModule = module === "All" || feature.module === module;
      if (!inModule) return false;
      if (!needle) return true;
      return `${feature.id} ${feature.name} ${feature.note} ${feature.evidence}`
        .toLowerCase()
        .includes(needle);
    });
  }, [features, module, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, DiscoveryFeature[]>();
    for (const feature of filtered) {
      const bucket = map.get(feature.module) ?? [];
      bucket.push(feature);
      map.set(feature.module, bucket);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="discovery-explorer">
      <div className="discovery-explorer-toolbar">
        <label className="discovery-search">
          <span className="visually-hidden">ค้นหาฟีเจอร์</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ค้นหา F-ID, ชื่อ, หลักฐาน…"
          />
        </label>
        <div className="discovery-chips" role="group" aria-label="Module filter">
          {modules.map((item) => (
            <button
              key={item}
              type="button"
              className={`discovery-chip ${module === item ? "is-active" : ""}`}
              onClick={() => setModule(item)}
              aria-pressed={module === item}
            >
              {item}
            </button>
          ))}
        </div>
        <span className="discovery-count">
          {filtered.length}/{features.length} features
        </span>
      </div>

      {grouped.map(([moduleName, items], index) => {
        const headingId = `feature-module-${index}`;
        return (
          <section className="discovery-feature-group" key={moduleName} aria-labelledby={headingId}>
            <div className="discovery-group-head">
              <h3 id={headingId}>{moduleName}</h3>
              <span>{items.length}</span>
            </div>
            <div className="discovery-feature-grid">
              {items.map((feature) => (
                <article className="discovery-feature" key={feature.id}>
                  <div className="discovery-feature-top">
                    <span className="discovery-fid">{feature.id}</span>
                    <span className={`discovery-status ${statusClass(feature.status)}`}>
                      {feature.status}
                    </span>
                  </div>
                  <h4>{feature.name}</h4>
                  <p>{feature.note}</p>
                  <p className="discovery-evidence">{feature.evidence}</p>
                  <span className="discovery-value">Value {feature.value}/5</span>
                </article>
              ))}
            </div>
          </section>
        );
      })}

      {grouped.length === 0 ? (
        <p className="discovery-empty">ไม่พบฟีเจอร์ที่ตรงกับคำค้น</p>
      ) : null}
    </div>
  );
}

export function TreeExplorer({ tree }: { tree: TreeNode }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => filterTree(tree, needle), [tree, needle]);
  const total = filtered ? countFiles(filtered) : 0;

  return (
    <div className="discovery-tree">
      <div className="discovery-tree-toolbar">
        <label className="discovery-search">
          <span className="visually-hidden">ค้นหาไฟล์หรือโฟลเดอร์</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ค้นหาไฟล์หรือโฟลเดอร์…"
          />
        </label>
        <span className="discovery-count">
          {total} files{needle ? " matched" : ""}
        </span>
      </div>
      <div className="discovery-tree-body" aria-label="Project tree">
        {filtered ? (
          <TreeBranch node={filtered} base="" depth={0} query={needle} />
        ) : (
          <p className="discovery-empty">ไม่พบไฟล์ที่ตรงกับคำค้น</p>
        )}
      </div>
    </div>
  );
}
