"use client";

import { useEffect } from "react";

export function ItemReturnFocus() {
  useEffect(() => {
    if (!window.location.hash.startsWith("#item-")) return;
    const frame = requestAnimationFrame(() => {
      let id = window.location.hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        return;
      }
      const destination = document.getElementById(id) ?? document.getElementById("items-heading");
      destination?.focus();
      destination?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
