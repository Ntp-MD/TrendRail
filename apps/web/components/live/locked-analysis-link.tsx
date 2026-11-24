import { T } from "@/components/i18n/language-provider";

export function LockedAnalysisLink() {
  return (
    <button className="locked" type="button" disabled>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
      <T th="พื้นที่ทำงานวิเคราะห์" />
    </button>
  );
}
