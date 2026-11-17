import { enqueueFetch } from "@/app/live/actions";
import { T } from "@/components/i18n/language-provider";
import { SearchPendingOverlay } from "@/components/live/search-pending-overlay";
import { FETCH_SOURCES } from "@/lib/data/sources";
import type { Profile } from "@/lib/types";

import { SourceIcon } from "./source-icon";

export function FetchStrip({
  profiles = [],
  enabled = true,
  preview = false,
}: {
  profiles?: Profile[];
  enabled?: boolean;
  preview?: boolean;
}) {
  if (!enabled && !preview) {
    return (
      <div className="status">
        <T th="โหมดอ่านอย่างเดียว — ปุ่มค้นหาและแก้ไขถูกปิดไว้" />
      </div>
    );
  }

  return (
    <div className="fetch-strip">
      <div className="fetch-heading">
        <h3>
          <T th="เก็บข้อมูล" />
        </h3>
        <span>
          <T th="เริ่มค้นหาด้วยตนเอง" />
        </span>
      </div>
      <form className="fetch-main" action={enqueueFetch}>
        <SearchPendingOverlay />
        <div className="field">
          <label htmlFor="profileSel">
            <T th="โปรไฟล์" />
          </label>
          <select id="profileSel" name="profile" defaultValue="">
            <option value="">
              <T th="Keyword ใหม่" />
            </option>
            {profiles.map((profile) => (
              <option key={profile.id ?? profile.name} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="q">Keyword</label>
          <input type="text" id="q" name="q" placeholder="Keyword…" />
        </div>
        <div className="field">
          <span className="field-label">Sources</span>
          <details className="src-pop">
            <summary>
              <span style={{ whiteSpace: "nowrap" }}>
                <T th="เลือกช่องทาง" />
              </span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </summary>
            {/* biome-ignore lint/a11y/useSemanticElements: styled grouping div; fieldset would change layout */}
            <div className="src-picker" role="group" aria-label="fetch sources">
              {FETCH_SOURCES.map((source) => (
                <label className="src-option" key={source.key}>
                  <input
                    type="checkbox"
                    name="src"
                    value={source.key}
                    defaultChecked={source.defaultChecked}
                  />
                  <SourceIcon source={source.key} />
                  <span className="src-main">
                    <span className="src-name">{source.label}</span>
                    <span className="src-detail">{source.detail}</span>
                  </span>
                </label>
              ))}
              <p className="src-note">
                <T th="Search Now ใช้ 5 ช่องทาง fetch; GDELT/GNews collectors รันจาก Settings → Collect" />
              </p>
            </div>
          </details>
        </div>
        <div className="field">
          <label htmlFor="fetchMode">Mode</label>
          <select id="fetchMode" name="mode" defaultValue="public">
            <option value="public">Public</option>
            <option value="session">Login session</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="freshDays">Fresh</label>
          <select id="freshDays" name="fresh" defaultValue="30">
            <option value="1">
              <T th="1 วัน" />
            </option>
            <option value="3">
              <T th="3 วัน" />
            </option>
            <option value="7">
              <T th="7 วัน" />
            </option>
            <option value="15">
              <T th="15 วัน" />
            </option>
            <option value="30">
              <T th="30 วัน" />
            </option>
            <option value="0">
              <T th="ทั้งหมด" />
            </option>
          </select>
        </div>
        <button className="btn btn-primary fetch-btn" type="submit" disabled={!enabled}>
          Search Now
        </button>
      </form>
      <div className="status" role="status" aria-live="polite">
        {preview ? (
          "Sample data · search is unavailable in the mockup"
        ) : (
          <T th="ค้นหาเพื่อเก็บข้อมูลตามคีย์เวิร์ดและช่องทางที่เลือก" />
        )}
      </div>
    </div>
  );
}
