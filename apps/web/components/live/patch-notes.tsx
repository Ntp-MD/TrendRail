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
                  <div className="loading-sub">TrendRail 1.1 · 15 พ.ย. 2026</div>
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
                    <b>1.1</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                    <span className="pill pill-green">current</span>
                  </div>
                  <p className="tl-note">Phase 6: จัดเมนูตามงาน demo ตรงความจริง และ accessibility</p>
                  <ul className="tl-list">
                    <li>
                      เมนูใหม่: ภาพรวม → รายการ → คำยอดนิยม → ไอเดีย → โฆษณา → คลังเก็บ → แหล่งข่าว → ตั้งค่า
                    </li>
                    <li>โหมด live มีลิงก์ “หน้าสรุปสำหรับลูกค้า” ท้ายเมนู (ไม่แตะเมนูล็อก)</li>
                    <li>Mockup ติดป้าย Planned เฉพาะ CRM/Competitors/Tasks/Goal Tracker</li>
                    <li>เพิ่ม aria-current, alt text ของกราฟ, focus ring ของเมนู และ reduce-motion</li>
                    <li>
                      เริ่มเก็บตัวเลขการใช้งานแบบไม่ระบุตัวตนใน log: collect/refresh/export/client summary
                    </li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>1.0</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">Phase 5: เห็นสถานะงานเก็บข้อมูลได้ทุกหน้า</p>
                  <ul className="tl-list">
                    <li>แถบสถานะงานบน topbar แสดงรอคิว/กำลังเก็บ/ความคืบหน้า ทุกหน้าในโหมด prod</li>
                    <li>ยกเลิกงาน collect ได้จากแถบสถานะโดยตรง (ไม่ต้องไป Settings)</li>
                    <li>เมื่อจบงานมี toast สรุปผลพร้อมลิงก์กลับไปยังขอบเขตที่เก็บ</li>
                    <li>หน้า Settings ยังเป็นประวัติการทำงานเหมือนเดิม</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.9</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">Phase 4: หน้าสรุปสำหรับลูกค้าแบบ read-only</p>
                  <ul className="tl-list">
                    <li>เพิ่ม /live/summary แยกจาก shell ของเจ้าของ ไม่มีเมนูหรือปุ่มแก้ไข</li>
                    <li>จำกัดขอบเขตด้วย LIVE_CLIENT_KEYWORDS (ไม่มี schema ใหม่) และตั้งชื่อ/ช่วงวันได้</li>
                    <li>มีไฮไลต์, คำที่พูดถึง, ไอเดียต่อยอด, ปุ่มพิมพ์/PDF และคัดลอกลิงก์</li>
                    <li>ถ้ายังไม่ตั้งค่า whitelist หน้าจะแจ้งเตือนแทนการแสดงข้อมูลทั้งหมด</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.8</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">Phase 3: ขอบเขตการค้นหาไหลตามทุกหน้า พร้อมเทรนด์คำและไอเดีย</p>
                  <ul className="tl-list">
                    <li>Terms เทียบช่วงก่อนหน้าและติดป้ายคำ “ใหม่” / “กำลังมา”</li>
                    <li>Ideas แนบรูปแบบคอนเทนต์ (คลิปสั้น/โพสต์ SEO/FAQ) และลิงก์ไปยังต้นฉบับ</li>
                    <li>Items กรองด้วยคีย์เวิร์ดแบบตรงตัว พร้อมส่งออกตามขอบเขตเดียวกัน</li>
                    <li>เมนูด้านข้างคง keyword/ช่วงเวลา/โปรไฟล์ไว้เมื่อเปลี่ยนหน้า</li>
                    <li>Ads ซ่อนตารางเก่าไว้หลังปุ่มกาง เมื่อข้อมูลเกิน 48 ชม.</li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.7</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">
                    Phase 2: หน้าแรกกลายเป็น Research snapshot พร้อม context bar
                  </p>
                  <ul className="tl-list">
                    <li>Context bar: โปรไฟล์/ลูกค้า, คีย์เวิร์ด, ช่วงเวลา และป้ายอัปเดต ใช้ร่วมกันใน URL</li>
                    <li>หน้าแรกมี “ใหม่ตั้งแต่ครั้งก่อน” พร้อมปุ่มอัปเดตว่าอ่านแล้ว (เก็บในเบราว์เซอร์)</li>
                    <li>รายการเด่น, คำยอดนิยม, ไอเดียจากรายการจริง, แหล่งข่าว และปุ่มส่งออกอยู่หน้าเดียว</li>
                    <li>
                      ลิงก์ช่วงข้อมูลส่งต่อไปยังรายการ/คำยอดนิยม/ไอเดียได้ (Items/Terms/Ideas รองรับ days)
                    </li>
                  </ul>
                </li>
                <li className="tl-item">
                  <div className="tl-top">
                    <b>0.6</b>
                    <span className="tl-date">15 พ.ย. 2026</span>
                  </div>
                  <p className="tl-note">
                    Phase 1 ของแผน UX: ตัวเลขซื่อตรง ความสดของข้อมูล และภาษาไทยสม่ำเสมอ
                  </p>
                  <ul className="tl-list">
                    <li>
                      ตัวเลขเปลี่ยนเป็น Reach ตามหน่วยจริง, ไม่รวมหน่วยต่างกัน, donut เป็นสัดส่วนจำนวนรายการ
                    </li>
                    <li>เพิ่มป้าย “อัปเดต X ที่แล้ว” ทุกหน้า และเตือนเมื่อข้อมูลเก่าเกิน 48 ชม.</li>
                    <li>หน้าต่างัก Thai-first: เมนู หัวข้อ ปุ่ม และตัวกรองใช้ภาษาไทยร่วมกัน</li>
                    <li>ส่งออก CSV / สำหรับ AI เห็นได้จากหน้าแรกและหน้ารายการ</li>
                    <li>Sources: ลูกค้าเห็นข้อความง่ายๆ ส่วนเจ้าของยังเห็นรายละเอียดเทคนิค</li>
                    <li>เพิ่ม skeleton ตอนโหลด และ empty state ที่บอกขั้นตอนถัดไป</li>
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
