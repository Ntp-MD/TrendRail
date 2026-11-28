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
    title: { th: "ผู้ช่วย Raily, ตัวอย่างติดตามราคา และหน้าตาใหม่ที่อ่านง่ายขึ้น", en: "Raily assistant, price watch preview and cleaner screens" },
    items: [
      {
        th: "เปิดตัวผู้ช่วยแชท AI ชื่อ Raily พร้อมตอบแบบสตรีมทันที เมนูคำถามด่วน คำตอบทันทีสำหรับคำถามพบบ่อย ค้นหาเว็บสาธารณะได้ และสรุปประเด็น 3 บรรทัดพร้อมคัดลอกส่งทีมงานเมื่อติดปัญหา",
        en: "Launched Raily AI chat with streamed answers, quick-reply starter menus, instant cached product answers, optional public web search and a copyable 3-line support summary when you need help.",
      },
      {
        th: "เพิ่มหน้าตัวอย่างติดตามราคา (/live/monitor) ในโหมดตัวอย่าง เพื่อดูการเปลี่ยนราคาสินค้าคู่แข่งและสถานะการเฝ้าติดตาม",
        en: "Added the Price Watch preview (/live/monitor) in mockup mode to inspect competitor price changes and watch states.",
      },
      {
        th: "ปรับหน้าตาการ์ด เมนูนำทาง และระยะห่างให้สะอาดอ่านง่ายขึ้น พร้อมแสดงสถานะเมนู Analysis ที่ล็อกไว้อย่างชัดเจน",
        en: "Refreshed cards, navigation and spacing for cleaner scanning, and clarified the locked Analysis menu state.",
      },
      {
        th: "เพิ่มตัวเลือกอ่านเอกสารคลัง Project Discovery แบบโหลดตามต้องการพร้อมกรองรายละเอียดเทคนิคออกโดยอัตโนมัติ",
        en: "Added an on-demand document library browser to Project Discovery with internal infrastructure details filtered out.",
      },
      {
        th: "ขยายประวัติบันทึกการอัปเดตครบตั้งแต่เวอร์ชัน 0.1.0 พร้อมรายละเอียดทั้งภาษาไทยและอังกฤษ",
        en: "Expanded the patch notes timeline back to 0.1.0 with full Thai and English coverage.",
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-11-24",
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
    version: "0.7.0",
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
    version: "0.6.0",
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
    version: "0.5.0",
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
    version: "0.4.0",
    date: "2026-11-14",
    title: { th: "หน้าตาทั้งแอปเป็นระบบเดียว", en: "One consistent interface" },
    items: [
      {
        th: "ใช้ชุดสี ระยะห่าง และรูปทรงปุ่มเดียวกันทั้งแอป",
        en: "One token set for colors, spacing and buttons across every screen.",
      },
      {
        th: "เหลือ Content Calendar และ Reports เป็นเมนูที่ล็อกไว้",
        en: "Content Calendar and Reports remain locked menus.",
      },
      {
        th: "แยกโค้ดเซิร์ฟเวอร์ออกจากตัวเก็บข้อมูล และจัดโครงสร้างโปรเจกต์ใหม่",
        en: "Split server code from collectors and reorganized the project.",
      },
    ],
  },
  {
    version: "0.3.2",
    date: "2026-11-14",
    title: { th: "ควบคุมการเก็บข้อมูลได้ทุกขั้น", en: "Control every collection" },
    items: [
      {
        th: "เพิ่มแหล่งข่าว GDELT และ Google News พร้อมตัวเก็บข้อมูลในโปรเซสเดียว",
        en: "Added GDELT and Google News collectors with an in-process collector worker.",
      },
      {
        th: "ยกเลิกงานที่กำลังเก็บได้ และเห็นสุขภาพแหล่งข่าวกับข้อผิดพลาดแยกแหล่ง",
        en: "Cancel a running collect and see per-source health and errors.",
      },
      {
        th: "ส่งออกผลวิเคราะห์ AI และสำรองข้อมูล Supabase ได้",
        en: "Export AI analysis and take a logical Supabase backup.",
      },
    ],
  },
  {
    version: "0.3.1",
    date: "2026-11-13",
    title: { th: "บัญชีที่ขยายทีมได้", en: "Accounts that scale" },
    items: [
      {
        th: "เปิดบัญชีแบบเชิญเท่านั้น โดยยืนยันอีเมลแรกและตั้งรหัสผ่านเอง",
        en: "Invite-only accounts verified by the first email, then a password is set.",
      },
      {
        th: "เพิ่มบทบาทสมาชิกและเมนูบัญชีสำหรับเจ้าของพื้นที่ทำงาน",
        en: "Member roles and an account menu for workspace owners.",
      },
      {
        th: "เปิดโหมดตัวอย่างแบบอ่านอย่างเดียวให้ลองได้ก่อนสมัคร",
        en: "A read-only demo mode to explore before signing up.",
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-11-13",
    title: { th: "เข้าสู่ระบบและความเป็นส่วนตัวชัดเจนขึ้น", en: "Clearer sign-in and privacy" },
    items: [
      {
        th: "ออกแบบหน้าเข้าสู่ระบบใหม่ และเพิ่มปุ่ม Google",
        en: "Redesigned the sign-in page and added Google sign-in.",
      },
      {
        th: "เพิ่มหน้าความเป็นส่วนตัวและแจ้งเตือนคุกกี้ตาม PDPA",
        en: "Added the PDPA privacy page and cookie notice.",
      },
      {
        th: "แยกหน้าเข้าสู่ระบบออกจากแดชบอร์ด และเก็บ URL ให้สะอาด",
        en: "Separated sign-in from the dashboard and kept URLs clean.",
      },
    ],
  },
  {
    version: "0.2.2",
    date: "2026-11-12",
    title: { th: "มองเห็นสุขภาพระบบ", en: "See system health" },
    items: [
      {
        th: "เพิ่มบันทึกสุขภาพระบบแบบมีโครงสร้างและแจ้งเตือนเฉพาะปัญหาที่เปิดอยู่",
        en: "Structured health logs and alerts limited to one open issue.",
      },
      {
        th: "แสดงเวลาสถานะแหล่งข่าวตามเวลา Bangkok",
        en: "Source status timestamps shown in Bangkok time.",
      },
      {
        th: "แก้ยอดภาพรวมและหน่วยตัวเลขให้ตรงกับข้อมูลจริง",
        en: "Corrected overview totals and metric units.",
      },
    ],
  },
  {
    version: "0.2.1",
    date: "2026-11-12",
    title: { th: "เข้าสู่ระบบและส่งงานอย่างปลอดภัย", en: "Sign in and ship safely" },
    items: [
      {
        th: "เข้าสู่ระบบด้วยลิงก์อีเมล หรือใช้รหัสผ่านสำรอง",
        en: "Sign in with an email link or the password fallback.",
      },
      {
        th: "เพิ่ม CI ตัวตรวจโค้ด และล็อกเวอร์ชัน Node/Python",
        en: "Added CI, lint/format checks and pinned Node/Python versions.",
      },
      {
        th: "เพิ่มชุดทดสอบ E2E สำหรับทุก variant",
        en: "Variant-level end-to-end smoke tests.",
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-11",
    title: { th: "เว็บแอปใหม่บน Next.js", en: "The Next.js web app" },
    items: [
      {
        th: "เพิ่ม แก้ และลบรายการ พร้อมเก็บถาวร ย้าย และลบเป็นชุด",
        en: "Item add/edit/delete with bulk archive, move and delete.",
      },
      {
        th: "ส่งออก CSV และสำรอง/นำเข้าข้อมูล JSON",
        en: "CSV export plus JSON backup and import.",
      },
      {
        th: "เปิดใช้งานบน Vercel และเปลี่ยนแบรนด์เป็น TrendRail",
        en: "Deployed to Vercel and renamed the brand to TrendRail.",
      },
    ],
  },
  {
    version: "0.1.3",
    date: "2026-11-11",
    title: { th: "จากต้นแบบสู่โครงจริง", en: "From prototype to structure" },
    items: [
      {
        th: "ตั้งโครง npm workspaces สำหรับเว็บ worker และ shared types",
        en: "Scaffolded npm workspaces for web, worker and shared types.",
      },
      {
        th: "เพิ่มชั้นอ่านข้อมูล Supabase ฝั่งเซิร์ฟเวอร์เท่านั้น",
        en: "Added a server-only Supabase read layer.",
      },
      {
        th: "เปิดหน้าอ่านอย่างเดียวชุดแรก ภาพรวม รายการ แหล่งข่าว คำยอดนิยม ไอเดีย โฆษณา คลัง และตั้งค่า",
        en: "First read-only pages: Overview, Items, Sources, Terms, Ideas, Ads, Archive and Settings.",
      },
    ],
  },
  {
    version: "0.1.2",
    date: "2026-11-10",
    title: { th: "ข้อมูลอยู่ต่อและตรวจสอบได้", en: "Data that persists" },
    items: [
      {
        th: "เก็บรายการลง Supabase เพื่อให้ข้อมูลอยู่ต่อหลังรีเฟรช",
        en: "Stored items in Supabase so records survive a refresh.",
      },
      {
        th: "เพิ่มไอคอนแพลตฟอร์ม และจัดโฟลเดอร์ CSS ให้ดูแลง่าย",
        en: "Added platform icons and organized the CSS folder.",
      },
      {
        th: "เพิ่มชุดทดสอบแรก และคำเตือนเมื่อ deploy แบบไม่มี API",
        en: "Added the first tests and a warning for static-only deploys.",
      },
    ],
  },
  {
    version: "0.1.1",
    date: "2026-11-09",
    title: { th: "เก็บข้อมูลจากหลายแพลตฟอร์ม", en: "Collect from every platform" },
    items: [
      {
        th: "เชื่อม YouTube, Google News, TikTok, Facebook Ads และ TikTok Ads",
        en: "Connected YouTube, Google News, TikTok, Facebook Ads and TikTok Ads.",
      },
      {
        th: "ดึงข้อมูลตามโปรไฟล์คีย์เวิร์ดที่บันทึกไว้",
        en: "Fetches records for saved keyword profiles.",
      },
      {
        th: "ปรับหน้าจอให้ใช้ได้บนมือถือ พร้อมข้อมูลตัวอย่างที่ตรงกับเว็บจริง",
        en: "Responsive layout plus mock data that matches the real app.",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-11-06",
    title: { th: "จุดเริ่มต้น", en: "First prototype" },
    items: [
      {
        th: "แดชบอร์ดต้นแบบสำหรับติดตามโพสต์จากโซเชียล",
        en: "A prototype dashboard for tracking social posts.",
      },
      {
        th: "ตารางรวมโพสต์พร้อมแหล่งที่มาและยอดการมองเห็น",
        en: "A combined feed with source and reach.",
      },
      {
        th: "หน้าตาแรกที่ใช้วางแผนข้อมูลและทิศทางของผลิตภัณฑ์",
        en: "The first screen that shaped the data and product direction.",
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
