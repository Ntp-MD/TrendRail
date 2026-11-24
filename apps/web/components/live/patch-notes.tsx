"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/components/i18n/language-provider";
import { RELEASE_DATE, RELEASE_VERSION } from "@/lib/release";

type Copy = { th: string; en: string };
type Note = { version: string; date: string; title: Copy; items: Copy[] };

const LABELS = {
  button: { th: "บันทึกการอัปเดต", en: "Patch notes" },
  title: { th: "บันทึกการอัปเดต", en: "Patch notes" },
  close: { th: "ปิด patch notes", en: "Close patch notes" },
  current: { th: "ปัจจุบัน", en: "current" },
};

const NOTES: Note[] = [
  {
    version: RELEASE_VERSION,
    date: RELEASE_DATE,
    title: { th: "ติดตามกระแสไทยและดูคิวงานรายวัน", en: "Thai trend rankings and daily job numbers" },
    items: [
      {
        th: "ใน Settings → Profiles ใช้คำค้นเพื่อกรองชื่อจาก Google Trends ไทยและอันดับบทความ Wikipedia ภาษาไทย หรือใช้ * เพื่อเก็บทั้งสองอันดับตามจำนวนที่กำหนด",
        en: "In Settings → Profiles, filter Thailand’s trending searches and Thai Wikipedia’s most-read articles by title, or enter * to collect both rankings up to the job limit.",
      },
      {
        th: "เก็บข่าวจาก GDELT ด้วยคำค้นได้ ผู้ให้บริการอาจจำกัดการเรียกและตอบ 429",
        en: "Collect GDELT news by keyword. The provider may rate-limit requests with a 429 response.",
      },
      {
        th: "Search Now แสดงแหล่งข้อมูลที่เลือกไว้ และหมายเลขคิวเริ่มนับใหม่ทุกวัน",
        en: "Search Now shows your selected sources. Job numbers restart each day.",
      },
      {
        th: "หน้า Analysis ให้จับคู่คอลัมน์และดูตัวอย่างข้อมูลจากสเปรดชีตก่อนนำเข้า",
        en: "In Analysis, map spreadsheet columns and preview rows before importing.",
      },
      {
        th: "เมื่อเปิดใช้การเก็บข้อมูลบนอุปกรณ์ คุณจับคู่อุปกรณ์ใน Settings แล้วเลือกใช้ใน Search Now ได้",
        en: "When device collection is enabled, pair a device in Settings and select it in Search Now.",
      },
    ],
  },
  {
    version: "0.7",
    date: "2026-11-15",
    title: { th: "ใช้งานกับทีมและลูกค้าได้จริง", en: "Built for teams and clients" },
    items: [
      {
        th: "เปิดบัญชีแบบได้รับเชิญจากเจ้าของเท่านั้น พร้อมยืนยันอีเมลก่อนตั้งรหัสผ่าน",
        en: "Invite-only accounts: the owner sends a link, the first email is verified, then you set a password.",
      },
      {
        th: "สร้าง/สลับ workspace ได้จากเมนูด้านบน และเชิญสมาชิกพร้อมกำหนดสิทธิ์",
        en: "Create and switch workspaces from the topbar, and invite members with custom roles.",
      },
      {
        th: "แชร์ลิงก์ให้ลูกค้าดูแบบอ่านอย่างเดียว กำหนดขอบเขต/วันหมดอายุ และยกเลิกได้",
        en: "Share read-only client links with keyword scope, expiry and instant revoke.",
      },
      {
        th: "สลับภาษาไทย–อังกฤษได้ และมีแจ้งเตือนผลการทำงานทุกครั้ง",
        en: "English/Thai switch, plus a status toast after every action.",
      },
      {
        th: "เลือกโหมดสว่าง/มืดได้ตั้งแต่หน้า login และมี onboarding แนะนำ workspace",
        en: "Light/dark mode from the login page and a first-login workspace onboarding.",
      },
    ],
  },
  {
    version: "0.6",
    date: "2026-11-15",
    title: { th: "แยกพื้นที่ทำงานของแต่ละทีม", en: "Separate workspaces per team" },
    items: [
      {
        th: "แยก workspace ของแต่ละทีม/ลูกค้า ไม่ปะปนกัน",
        en: "Workspace-scoped data: each team or client has its own bucket.",
      },
      {
        th: "เชิญสมาชิกเข้าร่วมทีม กำหนดสิทธิ์ และจำกัดจำนวนการใช้งาน",
        en: "Invite members, assign roles, and enforce account workspace limits.",
      },
      {
        th: "ดึงข้อมูลข่าวจากแหล่งออนไลน์ได้จริง พร้อมบอกสถานะแหล่งข่าว",
        en: "Live news collection with source health status.",
      },
      {
        th: "ปิดโหมด Live แบบเดิม เหลือการอ่านอย่างเดียวผ่านลิงก์แชร์",
        en: "Retired the old public live view; clients now read through share links.",
      },
    ],
  },
  {
    version: "0.5",
    date: "2026-11-15",
    title: { th: "ตัวเลขเชื่อถือได้ อ่านง่ายขึ้น", en: "Clearer, more honest numbers" },
    items: [
      {
        th: "ตัวเลข Reach ตรงตามหน่วยจริง และบอกความสดของข้อมูลทุกหน้า",
        en: "Reach keeps its real unit and every page shows data freshness.",
      },
      {
        th: "โหมดมืดอ่านสบายขึ้น ใช้ได้ทั้งคอมพิวเตอร์และมือถือ",
        en: "Improved dark mode on desktop and mobile.",
      },
      {
        th: "กราฟมีป้ายกำกับชัดเจน และสรุปคำที่กำลังมาแรงเป็นภาษาไทย",
        en: "Labeled charts and Thai term extraction.",
      },
      {
        th: "ข้อมูลโฆษณาบอกเวลาอัปเดตล่าสุด และเตือนเมื่อข้อมูลเก่า",
        en: "Ads show their last-saved time and warn when stale.",
      },
    ],
  },
  {
    version: "0.4",
    date: "2026-11-14",
    title: { th: "ใช้งานบนมือถือลื่นขึ้น", en: "Better on mobile" },
    items: [
      {
        th: "เมนูบอกหน้าที่กำลังดู และเลื่อนดูเมนูบนมือถือได้",
        en: "Navigation shows the current page and scrolls on phones.",
      },
      {
        th: "ปุ่ม ตาราง และตัวเลขบนมือถือจัดใหม่ให้กดง่ายขึ้น",
        en: "Buttons, tables and metrics reflow for touch.",
      },
      {
        th: "หน้าแหล่งข่าวบอกสถานะและเวลาอัปเดตล่าสุด",
        en: "Sources show status and last-run time.",
      },
      {
        th: "เก็บข้อมูลเฉพาะเมื่อสั่งเท่านั้น ไม่ดึงเองอัตโนมัติ",
        en: "Manual-only collection; nothing runs on a timer.",
      },
    ],
  },
  {
    version: "0.3",
    date: "2026-11-13",
    title: { th: "หน้าตาครบ พร้อมนำเสนอ", en: "Complete presentation" },
    items: [
      {
        th: "หน้าตัวอย่าง (mockup) ครบทุกเมนู พร้อมป้ายข้อมูลจำลอง",
        en: "Full mockup with every menu and sample-data labels.",
      },
      {
        th: "หน้าเข้าสู่ระบบใหม่ พร้อมหน้าแจ้ง Privacy/PDPA และประกาศคุกกี้",
        en: "New login page with Privacy/PDPA and cookie notice.",
      },
      {
        th: "มีปุ่มดูเดโม และโหมดอ่านอย่างเดียวสำหรับลูกค้า",
        en: "Demo entry and a read-only client mode.",
      },
      {
        th: "แจ้งเตือนทันทีเมื่อแหล่งข่าวมีปัญหา",
        en: "Source failures are surfaced immediately.",
      },
    ],
  },
  {
    version: "0.2",
    date: "2026-11-11",
    title: { th: "ใช้งานผ่านเว็บได้ทุกที่", en: "Use it anywhere on the web" },
    items: [
      {
        th: "เปิดเว็บใช้งานได้ทุกที่ ไม่ต้องอยู่หน้าเครื่อง",
        en: "Web access without being tied to one machine.",
      },
      {
        th: "เพิ่ม แก้ ย้าย และลบรายการได้หลายรายการพร้อมกัน",
        en: "Bulk add, edit, move and delete.",
      },
      {
        th: "นำเข้าและส่งออกข้อมูลเป็นไฟล์ได้",
        en: "File import and export.",
      },
      {
        th: "กดค้นหาแล้วระบบทำงานเบื้องหลังโดยไม่ต้องรอหน้าจอค้าง",
        en: "Searches run in the background without blocking the UI.",
      },
    ],
  },
  {
    version: "0.1",
    date: "2026-11-10",
    title: { th: "เริ่มต้นใช้งาน", en: "First release" },
    items: [
      {
        th: "ค้นเทรนด์ 5 ช่องทาง: YouTube, Google News, TikTok, Facebook Ads, TikTok Ads",
        en: "Five channels: YouTube, Google News, TikTok, Facebook Ads, TikTok Ads.",
      },
      {
        th: "บันทึกโปรไฟล์คำค้นและช่วงเวลาไว้ใช้ซ้ำ",
        en: "Saved keyword profiles and date ranges.",
      },
      {
        th: "เก็บและกู้คืนรายการใน Archive พร้อมนำเข้า–ส่งออกข้อมูล",
        en: "Archive/restore plus import/export.",
      },
      {
        th: "หน้าแรกสรุปภาพรวมและรายการยอดนิยม",
        en: "Overview and top-items home page.",
      },
    ],
  },
];

function copy(value: Copy, lang: "th" | "en"): string {
  return value[lang];
}

export function PatchNotes() {
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        className="btn btn-ghost ver-btn"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {copy(LABELS.button, lang)}
      </button>
      {open &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-close; the dialog has its own close button
          <div className="loading-overlay" role="presentation" onClick={() => setOpen(false)}>
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: only stops backdrop click bubbling; not an action */}
            <div
              className="loading-card notes-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="notesTitle"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="notes-head">
                <div>
                  <div className="loading-title" id="notesTitle">
                    {copy(LABELS.title, lang)}
                  </div>
                  <div className="loading-sub">
                    TrendRail {NOTES[0].version} · {NOTES[0].date}
                  </div>
                </div>
                <button
                  className="btn btn-ghost notes-close"
                  type="button"
                  aria-label={copy(LABELS.close, lang)}
                  ref={closeRef}
                  onClick={() => setOpen(false)}
                >
                  ✕
                </button>
              </div>
              <ol className="timeline">
                {NOTES.map((note, index) => (
                  <li className={index === 0 ? "tl-item current" : "tl-item"} key={note.version}>
                    <div className="tl-top">
                      <b>{note.version}</b>
                      <span className="tl-date">
                        {new Date(note.date).toLocaleDateString(lang === "en" ? "en-US" : "th-TH", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                      {index === 0 ? (
                        <span className="pill pill-green">{copy(LABELS.current, lang)}</span>
                      ) : null}
                    </div>
                    <p className="tl-note">{copy(note.title, lang)}</p>
                    <ul className="tl-list">
                      {note.items.map((item) => (
                        <li key={item.en}>{copy(item, lang)}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
