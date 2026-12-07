"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

export type OverviewTabItem = {
  value: string;
  label: string;
  count?: number;
  content: ReactNode;
};

type OverviewTabsProps = {
  ariaLabel: string;
  items: OverviewTabItem[];
  defaultValue?: string;
};

function resolveDefaultValue(
  items: OverviewTabItem[],
  defaultValue?: string
): string {
  if (defaultValue && items.some((item) => item.value === defaultValue)) {
    return defaultValue;
  }

  return items[0]?.value ?? "";
}

function resolveHashTarget(
  hash: string,
  items: OverviewTabItem[],
  hashTargetMap?: Record<string, string>
): string | undefined {
  if (!hashTargetMap || !hash) {
    return undefined;
  }

  const normalizedHash = hash.startsWith("#") ? hash.slice(1) : hash;

  if (!normalizedHash) {
    return undefined;
  }

  const candidates = [hash, `#${normalizedHash}`, normalizedHash];

  for (const candidate of candidates) {
    const target = hashTargetMap[candidate];

    if (target && items.some((item) => item.value === target)) {
      return target;
    }
  }

  return undefined;
}

function OverviewTabBadge({ count }: { count?: number }) {
  if (typeof count === "number" && count > 0) {
    return <Badge variant="secondary">{count}</Badge>;
  }

  return null;
}

export function OverviewPulseTabs({
  ariaLabel,
  items,
  defaultValue,
}: OverviewTabsProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <Tabs defaultValue={resolveDefaultValue(items, defaultValue)}>
      <TabsList
        variant="line"
        className="overview-tabs-list"
        aria-label={ariaLabel}
      >
        {items.map((item) => (
          <TabsTrigger
            key={item.value}
            value={item.value}
            className="overview-tab-trigger"
          >
            {item.label}
            <OverviewTabBadge count={item.count} />
          </TabsTrigger>
        ))}
      </TabsList>
      {items.map((item) => (
        <TabsContent
          key={item.value}
          value={item.value}
          className="overview-tab-panel"
        >
          {item.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export function OverviewDeepDiveTabs({
  ariaLabel,
  items,
  defaultValue,
  hashTargetMap,
}: OverviewTabsProps & { hashTargetMap?: Record<string, string> }) {
  const [value, setValue] = useState(() =>
    resolveDefaultValue(items, defaultValue)
  );

  useEffect(() => {
    const syncFromHash = () => {
      const target = resolveHashTarget(
        window.location.hash,
        items,
        hashTargetMap
      );

      if (target) {
        setValue((current) => (current === target ? current : target));
      }
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);

    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [hashTargetMap, items]);

  if (items.length === 0) {
    return null;
  }

  const handleValueChange = (nextValue: unknown) => {
    if (typeof nextValue !== "string") {
      return;
    }

    if (!items.some((item) => item.value === nextValue)) {
      return;
    }

    setValue(nextValue);
  };

  return (
    <Tabs value={value} onValueChange={handleValueChange}>
      <TabsList
        variant="line"
        className="overview-tabs-list"
        aria-label={ariaLabel}
      >
        {items.map((item) => (
          <TabsTrigger
            key={item.value}
            value={item.value}
            className="overview-tab-trigger"
          >
            {item.label}
            <OverviewTabBadge count={item.count} />
          </TabsTrigger>
        ))}
      </TabsList>
      {items.map((item) => (
        <TabsContent
          key={item.value}
          value={item.value}
          className="overview-tab-panel"
        >
          {item.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
