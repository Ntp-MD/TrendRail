import type { ReactNode } from "react";

/** Disabled nav row for the Analysis workbench; the lock icon holds the count-badge slot. */
export function LockedAnalysisLink({
  label,
  title,
  icon,
}: {
  label: string;
  title: string;
  icon?: ReactNode;
}) {
  return (
    <button className="locked" type="button" disabled title={title} aria-label={title}>
      {icon ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          {icon}
        </svg>
      ) : null}
      {label}
      <svg
        className="lock-ico"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
    </button>
  );
}
