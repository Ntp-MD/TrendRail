"use client";

import Form from "next/form";
import Link from "next/link";

import { useLang, useT } from "@/components/i18n/language-provider";
import type { Scope } from "@/lib/data/scope";
import { trTemplate } from "@/lib/i18n";

const RANGES: [number, string][] = [
  [7, "7 วัน"],
  [30, "30 วัน"],
  [0, "ทั้งหมด"],
];

/** URL-persisted profile/keyword/range picker shared by the research pages. */
export function ContextBar({
  action,
  scope,
  keywordOptions,
  total,
  hidden = {},
  termFilter,
}: {
  action: string;
  scope: Scope;
  keywordOptions: string[];
  total?: number;
  hidden?: Record<string, string>;
  termFilter?: { value: string; placeholder: string; label: string };
}) {
  const t = useT();
  const lang = useLang();
  const rangeLabel = t(scope.rangeLabel);

  return (
    // next/form: string-action GET submits as a client navigation (URL + history preserved)
    // after hydration, and still issues a native GET when JavaScript is disabled.
    <Form
      key={`${scope.profile?.id ?? scope.profile?.name ?? ""}|${scope.keyword}|${scope.days}|${termFilter?.value ?? ""}`}
      className="context-bar"
      action={action}
    >
      {Object.entries(hidden).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      {scope.profiles.length ? (
        <label>
          {t("ลูกค้า / โปรไฟล์")}
          <select
            name="profile"
            defaultValue={scope.profile ? String(scope.profile.id ?? scope.profile.name) : ""}
          >
            <option value="">{t("ทุกโปรไฟล์")}</option>
            {scope.profiles.map((row) => (
              <option key={row.id ?? row.name} value={row.id ?? row.name}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label>
        {t("คีย์เวิร์ด")}
        <span className="context-keyword-input">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            focusable="false"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            name="keyword"
            list="scope-keywords"
            defaultValue={scope.keyword}
            placeholder={t("ทุกคีย์เวิร์ด")}
          />
        </span>
      </label>
      <datalist id="scope-keywords">
        {keywordOptions.map((keyword) => (
          <option key={keyword} value={keyword} />
        ))}
      </datalist>
      {termFilter ? (
        <label>
          {termFilter.label}
          <input
            type="search"
            name="term"
            defaultValue={termFilter.value}
            placeholder={termFilter.placeholder}
          />
        </label>
      ) : null}
      <label>
        {t("ช่วงเวลา")}
        <select name="days" defaultValue={String(scope.days)}>
          {RANGES.map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn btn-primary" type="submit">
        {t("ใช้ตัวกรอง")}
      </button>
      <Link
        className="btn btn-ghost"
        href={action}
        onClick={(event) => event.currentTarget.closest("form")?.reset()}
      >
        {t("ล้าง")}
      </Link>
      <span className="context-scope">
        {t("กำลังดู")} <b>{t(scope.label)}</b> · {rangeLabel}
        {typeof total === "number"
          ? ` · ${trTemplate(lang, "{count} รายการ", { count: total.toLocaleString("en-US") })}`
          : ""}
      </span>
    </Form>
  );
}
