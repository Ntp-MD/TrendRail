"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function PatchNotes() {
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
        บันทึกการอัปเดต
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
                    บันทึกการอัปเดต
                  </div>
                  <div className="loading-sub">TrendRail 0.7 · 15 พ.ย. 2026</div>
                </div>
                <button
                  className="btn btn-ghost notes-close"
                  type="button"
                  aria-label="ปิด patch notes"
                  ref={closeRef}
                  onClick={() => setOpen(false)}
                >
                  ✕
                </button>
              </div>
              <ol className="timeline">
                <li className="tl-item current">
                  <div className="tl-top">
                    <b>0.7</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                    <span className="pill pill-green">current</span>
                  </div>
                  <p className="tl-note">UX plan ครบ 6 เฟส: research workspace ที่อ่านง่ายและซื่อตรงขึ้น</p>
                  <ul className="tl-list">
                    <li>
                      ตัวเลขเป็น Reach ตามหน่วยจริง + freshness ทุกหน้า + English-first พร้อมปุ่มสลับภาษา +
                      Source แบบภาษาคน
                    </li>
                    <li>Context bar (โปรไฟล์/คีย์เวิร์ด/ช่วงวัน) และหน้าแรกเป็น Research snapshot</li>
                    <li>Terms เทียบช่วงก่อน (ใหม่/กำลังมา), Ideas แนบ format, Items กรองคีย์เวิร์ดตรงตัว</li>
                    <li>
                      ลิงก์สรุปสำหรับลูกค้า /share/&lt;token&gt; แบบ read-only (กำหนดคีย์เวิร์ด/อายุ/ดาวน์โหลดได้
                      และ revoke ได้)
                    </li>
                    <li>แถบสถานะงานทุกหน้า + ยกเลิกได้ + toast สรุปผลพร้อมลิงก์กลับขอบเขต</li>
                    <li>
                      เมนูเรียงตามงาน, mockup ติดป้าย Planned, accessibility และ usage log แบบไม่ระบุตัวตน
                    </li>
                    <li>หน้า login มีปุ่มเปิด/ปิดตารหัสผ่าน พร้อม aria-label และขนาดแตะ 44px บนมือถือ</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.5</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">อ่านกราฟและภาษาไทยได้จริงขึ้น พร้อมตรวจโหมดมืด</p>
                  <ul className="tl-list">
                    <li>
                      ตรวจโหมดมืดด้วย screenshot จริง และย้ายสีกราฟเป็น design tokens (TikTok
                      มองเห็นได้ทั้งสองธีม)
                    </li>
                    <li>กราฟ Score distribution มีแกน X/Y และ label ตัวเลขแบบอ่านง่าย</li>
                    <li>Top Terms แบ่งคำภาษาไทยด้วย Intl.Segmenter + stopwords ไทย</li>
                    <li>มือถือ: ปุ่ม Edit / Archive / Delete แสดงใต้แถวรายการ (prod)</li>
                    <li>Ads Manager แจ้งว่าเก็บแบบ manual-only พร้อมเวลาบันทึกล่าสุด เตือนเมื่อข้อมูลเก่า</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.4</b>
                    <span className="tl-date">14 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">UX pass: อ่านง่ายขึ้นบนเดสก์ท็อปและมือถือ</p>
                  <ul className="tl-list">
                    <li>Topbar บอกชื่อหน้าปัจจุบัน และเมนูมือถือเลื่อนแนวนอนพร้อมไฮไลต์หน้าปัจจุบัน</li>
                    <li>เมนูล็อกเหลือ Calendar / Reports พร้อมไอคอนกุญแจและ tooltip “Coming soon”</li>
                    <li>Content Ideas ใช้รายการที่เก็บจริงแทนเทมเพลต, เพิ่มการ์ด Latest saved</li>
                    <li>Sources โชว์สถานะ/เวลาสั้นๆ และสีหัวการ์ดตามสุขภาพจริง</li>
                    <li>
                      มือถือ: KPI สองคอลัมน์, ตารางพอดีจอ, ปุ่มขั้นต่ำ 44px; cookie banner ใช้ design tokens
                    </li>
                    <li>ปิด auto collect: เก็บข้อมูลเมื่อสั่งเท่านั้น</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.3</b>
                    <span className="tl-date">13 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">Mockup เต็มรูปแบบ + login และ privacy พร้อมพรีเซนต์</p>
                  <ul className="tl-list">
                    <li>Mockup แยกจาก prod/live ชัดเจน พร้อมข้อมูลตัวอย่างครบ 14 เมนู</li>
                    <li>หน้า login ใหม่, magic link + password fallback และ URL สะอาด</li>
                    <li>ประกาศ PDPA ที่ /privacy และ cookie notice แบบจำเป็นเท่านั้น</li>
                    <li>Live read-only ด้วย anon key + views, health alert และ E2E 3 variants</li>
                    <li>ปุ่มดูเดโมเปิด mockup โดยไม่แตะข้อมูล production</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.2</b>
                    <span className="tl-date">11 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">ย้ายไป Next.js + Supabase + Vercel</p>
                  <ul className="tl-list">
                    <li>หน้า live ทั้งหมดเป็น React และอ่านข้อมูลจาก Supabase</li>
                    <li>CRUD, bulk archive/delete/move, CSV และ JSON import/export</li>
                    <li>Search Now ผ่าน job queue + worker บนเครื่อง owner</li>
                    <li>แบรนด์ใหม่ TrendRail พร้อมโลโก้และ favicon</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.1</b>
                    <span className="tl-date">10 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">Dashboard ใช้งานจริงบนเครื่อง</p>
                  <ul className="tl-list">
                    <li>ค้นเทรนด์ 5 ช่องทาง: YouTube, Google News, TikTok, FB Ads, TikTok Ads</li>
                    <li>โปรไฟล์คำค้น, ช่วงเวลา, archive/trash, export/import</li>
                  </ul>
                </li>
              </ol>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
