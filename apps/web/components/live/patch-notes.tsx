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
    title: {
      th: "Raily อ่านหลักฐานได้แม่นยำและตรวจสอบคำตอบได้",
      en: "Raily reads evidence more accurately and checks its answers",
    },
    items: [
      {
        th: "Raily ค้นข้อมูลจากรายการที่เก็บไว้ เอกสารของ TrendRail และเว็บสาธารณะได้ตรงตามสิทธิ์ พร้อมแสดงหลักฐาน วันที่ และอ้างอิงคำตอบ",
        en: "Raily searches your collected records, approved TrendRail help and public web sources within the right permissions, with visible evidence, dates and citations.",
      },
      {
        th: "คำตอบที่ต้องเปรียบเทียบหรือนับข้อมูลผ่านการตรวจสอบก่อนแสดง ถ้าหลักฐานไม่พอ Raily จะบอกว่ายังยืนยันไม่ได้แทนการเดา",
        en: "Answers involving comparisons or counts are checked before display. When evidence is incomplete, Raily says it cannot confirm instead of guessing.",
      },
      {
        th: "เพิ่มเครื่องมืออ่านข้อมูลแบบไม่แก้ไข เช่น ค้นหา เปิด และเปรียบเทียบรายการ โดยยังจำกัดตามสิทธิ์ของสมาชิก",
        en: "Added read-only tools to find, open and compare records, still limited by each member's permissions.",
      },
      {
        th: "บันทึกความต้องการได้เฉพาะเมื่อยืนยัน และจัดการเปิด/ลบได้ใน Settings พร้อมวันหมดอายุที่ชัดเจน",
        en: "Preferences are saved only after confirmation and can be enabled or cleared in Settings, with clear expiry.",
      },
      {
        th: "จัดทำประวัติบันทึกการอัปเดตครบทุกขั้นตั้งแต่ 0.0.1 ถึง 0.7.9 ทั้งภาษาไทยและอังกฤษ",
        en: "Expanded the full patch notes timeline across every 0.0.1 step from 0.0.1 through 0.7.9 in Thai and English.",
      },
    ],
  },
  {
    version: "0.7.8",
    date: "2026-11-28",
    title: {
      th: "เปิดตัวผู้ช่วย Raily และหน้าตัวอย่างติดตามราคา",
      en: "Raily AI assistant launch and Price Watch preview",
    },
    items: [
      {
        th: "เปิดตัวผู้ช่วยแชท AI ชื่อ Raily พร้อมตอบแบบสตรีมทันที เมนูคำถามด่วน ค้นหาเว็บสาธารณะ และสรุปประเด็นพร้อมคัดลอกส่งทีมงาน",
        en: "Launched Raily AI chat with streamed answers, quick-reply starters, optional public web search and copyable support summaries.",
      },
      {
        th: "เพิ่มหน้าตัวอย่างติดตามราคา (/live/monitor) ในโหมดตัวอย่าง เพื่อดูการเปลี่ยนราคาสินค้าคู่แข่งและสถานะการเฝ้าติดตาม",
        en: "Added the Price Watch preview (/live/monitor) in mockup mode to inspect competitor price changes and watch states.",
      },
    ],
  },
  {
    version: "0.7.7",
    date: "2026-11-28",
    title: {
      th: "ระบบ AI Brain หลายโหมดและท่อประมวลผล SenseNova",
      en: "Multi-Mode AI Brain and SenseNova server pipeline",
    },
    items: [
      {
        th: "รองรับโหมดการทำงานของ AI Brain แบบเลือกได้ตามบทบาท พร้อมการตั้งค่าโปรไฟล์ธุรกิจและคู่แข่งใน Settings",
        en: "Introduced Multi-Mode AI Brain settings alongside workspace business profile and competitor context.",
      },
      {
        th: "เชื่อมท่อประมวลผลฝั่งเซิร์ฟเวอร์ด้วย SenseNova 6.8 Flash สำหรับ Analysis Workbench และงานสรุปผล",
        en: "Connected the server-side SenseNova 6.8 Flash pipeline for Analysis Workbench and summary tasks.",
      },
    ],
  },
  {
    version: "0.7.6",
    date: "2026-11-27",
    title: {
      th: "คลังเอกสาร Project Discovery และปรับโฉมหน้าจอหลัก",
      en: "Project Discovery docs library and refreshed live UI",
    },
    items: [
      {
        th: "เพิ่มตัวเลือกเปิดอ่านเอกสารในคลัง Project Discovery แบบโหลดตามต้องการพร้อมคัดกรองรายละเอียดเทคนิคออก",
        en: "Added an on-demand document browser to Project Discovery with internal infrastructure details filtered out.",
      },
      {
        th: "ปรับหน้าตาการ์ด เมนูนำทาง และระยะห่างให้กวาดตาอ่านง่ายขึ้นทั้งเดสก์ท็อปและมือถือ",
        en: "Refreshed cards, navigation and spacing for cleaner scanning on desktop and mobile.",
      },
    ],
  },
  {
    version: "0.7.5",
    date: "2026-11-26",
    title: {
      th: "หน้าต่างยืนยันแบบเดียวกันทั้งแอปและแหล่งข้อมูลเว็บเนทีฟ",
      en: "Unified process dialogs and web-native sources",
    },
    items: [
      {
        th: "รวมรูปแบบหน้าต่างยืนยันและแจ้งผลการทำงานให้เป็นระบบเดียวกัน พร้อมจังหวะการวางการ์ดที่กระชับขึ้น",
        en: "Unified confirmation flows and process dialogs with a consistent, compact card rhythm.",
      },
      {
        th: "เปลี่ยนการเก็บข้อมูล YouTube และแหล่งข่าวหลักเป็นตัวเก็บข้อมูลเว็บเนทีฟเพื่อความเสถียรยิ่งขึ้น",
        en: "Switched YouTube and core news collection to native web collectors for steadier runs.",
      },
    ],
  },
  {
    version: "0.7.4",
    date: "2026-11-24",
    title: {
      th: "ปลดล็อกหน้า Analysis และสรุปจำนวนการเชื่อมต่อชัดเจนขึ้น",
      en: "Unlocked Analysis access and clearer integration counts",
    },
    items: [
      {
        th: "ปรับสิทธิ์และสถานะเมนู Analysis ให้ชัดเจน พร้อมการ์ดยืนยันผลสำเร็จหลังบันทึกข้อมูล",
        en: "Clarified Analysis menu availability and added clear confirmation cards after saving changes.",
      },
      {
        th: "แสดงจำนวนแหล่งเชื่อมต่อและอัปเดตเวอร์ชันกับวันที่เผยแพร่ปัจจุบันในแถบข้าง",
        en: "Surfaced active integration counts and displayed the current release version and date in the sidebar.",
      },
    ],
  },
  {
    version: "0.7.3",
    date: "2026-11-24",
    title: {
      th: "ติดตามกระแสไทยจาก Google Trends และ Wikipedia",
      en: "Thai trend rankings from Google Trends and Wikipedia",
    },
    items: [
      {
        th: "ใน Settings → Profiles ใช้คำค้นเพื่อกรองชื่อจาก Google Trends ไทยและอันดับบทความ Wikipedia ภาษาไทย หรือใส่ * เพื่อเก็บทั้งสองอันดับ",
        en: "In Settings → Profiles, filter Thailand's trending searches and Thai Wikipedia's most-read articles by title, or enter * to collect both.",
      },
      {
        th: "ปรับขนาดปุ่มสัมผัสบนมือถือให้กดถนัดขึ้นทุกหน้า",
        en: "Polished mobile touch targets across views for easier tapping.",
      },
    ],
  },
  {
    version: "0.7.2",
    date: "2026-11-23",
    title: {
      th: "หมายเลขคิวรายวันและยืนยันแหล่งข้อมูลก่อนเริ่มเก็บ",
      en: "Daily queue numbers and selected-source confirmation",
    },
    items: [
      {
        th: "หมายเลขคิวงานเริ่มนับใหม่ทุกวันตามเวลาสร้างงาน เพื่อใช้อ้างอิงได้ง่ายขึ้น",
        en: "Queue job numbers now reset each day based on job timestamps for easier tracking.",
      },
      {
        th: "Search Now แสดงแหล่งข้อมูลที่เลือกไว้ชัดเจน พร้อมแอนิเมชันยืนยันเมื่อส่งเข้าคิว",
        en: "Search Now displays selected sources clearly with confirmation feedback when queued.",
      },
    ],
  },
  {
    version: "0.7.1",
    date: "2026-11-23",
    title: {
      th: "ลบพื้นที่ทำงานแบบถาวรอย่างปลอดภัยสำหรับเจ้าของ",
      en: "Owner-guarded permanent workspace deletion",
    },
    items: [
      {
        th: "เพิ่มปุ่มลบพื้นที่ทำงานแบบถาวรพร้อมขั้นตอนยืนยันและการล้างข้อมูลที่ผูกอยู่ครบทุกตาราง",
        en: "Added confirmed permanent workspace deletion with full workspace-scoped cascade cleanup.",
      },
      {
        th: "สร้างพื้นที่ทำงานใหม่ให้อัตโนมัติหากลบพื้นที่ทำงานสุดท้าย และป้องกันการจับคู่อุปกรณ์ข้ามร้าน",
        en: "Automatically creates a replacement workspace before deleting the last one and guards device pairing across workspace switches.",
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2026-11-22",
    title: {
      th: "ปรับความลื่นไหลของร่างงานและขอบเขตสิทธิ์ที่รัดกุมขึ้น",
      en: "Smoother drafts, job feedback and fail-closed scoping",
    },
    items: [
      {
        th: "ปรับปรุงลำดับการใช้งานแดชบอร์ด การเก็บร่างข้อความ และการแจ้งผลคิวงานให้ต่อเนื่องขึ้น",
        en: "Polished dashboard flows, draft handling and job status feedback.",
      },
      {
        th: "เข้มงวดการตรวจสิทธิ์และขอบเขตพื้นที่ทำงานแบบ fail-closed ในทุกเส้นทางการเขียนข้อมูล",
        en: "Hardened credentials, workspace scoping and worker writes to fail closed.",
      },
    ],
  },
  {
    version: "0.6.9",
    date: "2026-11-21",
    title: {
      th: "จับคู่คอลัมน์และดูตัวอย่างสเปรดชีตก่อนนำเข้า Analysis",
      en: "Spreadsheet column mapping and preview in Analysis",
    },
    items: [
      {
        th: "หน้า Analysis ให้จับคู่คอลัมน์และตรวจสอบตัวอย่างแถวข้อมูลจากสเปรดชีตก่อนนำเข้า",
        en: "Map spreadsheet columns and preview rows before importing into Analysis.",
      },
      {
        th: "แยกสไตล์ของ Analysis Workbench ออกเป็นสโคปเฉพาะหน้าเพื่อไม่ให้กระทบหน้าอื่น",
        en: "Scoped Analysis Workbench styles cleanly to prevent cross-page regressions.",
      },
    ],
  },
  {
    version: "0.6.8",
    date: "2026-11-21",
    title: {
      th: "แนะนำคีย์เวิร์ดจากข้อความอ้างอิงและคงบริบทธุรกิจ",
      en: "Cited keyword suggestions and business-context revisions",
    },
    items: [
      {
        th: "แนะนำคำค้นใหม่จากข้อความหลักฐานที่อ้างอิงได้โดยตรงจากผลวิเคราะห์",
        en: "Suggest new keywords directly from cited evidence passages in the workbench.",
      },
      {
        th: "ส่งต่อบริบทธุรกิจที่ยืนยันแล้วเข้าไปในรอบปรับแก้คำตอบแต่ละครั้ง",
        en: "Carry confirmed business context automatically across analysis revisions.",
      },
    ],
  },
  {
    version: "0.6.7",
    date: "2026-11-21",
    title: {
      th: "เปิดตัว Analysis Workbench แบบตรวจสอบหลักฐานได้",
      en: "Manual Analysis Workbench with reviewable action cards",
    },
    items: [
      {
        th: "เปิดตัว Analysis Workbench พร้อมการ์ดข้อเสนอแนะที่ตรวจทานได้และขั้นตอนแจ้งเมื่อหลักฐานยังไม่พอ",
        en: "Added the Analysis Workbench with reviewable action cards and an insufficient-evidence flow.",
      },
      {
        th: "ส่งต่อข้อค้นพบและคีย์เวิร์ดจากหน้า Analysis ไปใช้งานต่อในโปรไฟล์และไอเดียได้ทันที",
        en: "Hand off findings and keywords directly from the workbench into profiles and ideas.",
      },
    ],
  },
  {
    version: "0.6.6",
    date: "2026-11-21",
    title: {
      th: "โหลดหน้าแรกไวขึ้นและตารางแหล่งข้อมูลอ่านง่ายบนมือถือ",
      en: "Faster first paint and mobile source cards",
    },
    items: [
      {
        th: "ลดขนาดไฟล์เริ่มต้นและตัดฟิลด์ที่ไม่จำเป็นออกจากคิวโพลเพื่อให้หน้าแรกแสดงผลเร็วขึ้น",
        en: "Reduced initial branding payload and trimmed polling responses for faster first paint.",
      },
      {
        th: "ปรับตารางหน้าแหล่งข้อมูลให้แสดงเป็นการ์ดที่อ่านง่ายบนหน้าจอขนาดเล็ก",
        en: "Switched source tables to readable stacked cards below the mobile breakpoint.",
      },
    ],
  },
  {
    version: "0.6.5",
    date: "2026-11-21",
    title: {
      th: "กู้คืนเซสชันที่หมดอายุและคุมอุปกรณ์ได้จริงใน Settings",
      en: "Stale session recovery and live device controls",
    },
    items: [
      {
        th: "กู้คืนคุกกี้เซสชันที่ค้างอัตโนมัติแทนการแสดงหน้าข้อผิดพลาด 503",
        en: "Automatically recover from stale session cookies instead of returning a 503 error.",
      },
      {
        th: "สั่งพักหรือยกเลิกอุปกรณ์ที่จับคู่ไว้ได้ทันทีจาก Settings พร้อมปรับข้อความแจ้งเตือนให้เข้าใจง่าย",
        en: "Pause or revoke paired devices directly in Settings with clearer status messages.",
      },
    ],
  },
  {
    version: "0.6.4",
    date: "2026-11-20",
    title: {
      th: "จัดการอุปกรณ์ที่จับคู่ใน Settings และเลือกใช้ใน Search Now",
      en: "Paired devices in Settings and Search Now selector",
    },
    items: [
      {
        th: "แสดงรายการอุปกรณ์ที่จับคู่แล้วใน Settings พร้อมสถานะและสิทธิ์ยกเลิก",
        en: "Wired paired devices into Settings with status visibility and revoke controls.",
      },
      {
        th: "เลือกได้ว่า Search Now จะรันบนเซิร์ฟเวอร์หรือส่งไปยังอุปกรณ์ที่จับคู่ไว้",
        en: "Added a server-or-device execution choice directly inside Search Now.",
      },
    ],
  },
  {
    version: "0.6.3",
    date: "2026-11-20",
    title: {
      th: "หน้าอนุมัติการจับคู่อุปกรณ์สองภาษาและรันไทม์บนเครื่อง",
      en: "Bilingual device pairing approval and local device runtime",
    },
    items: [
      {
        th: "เพิ่มหน้าอนุมัติการจับคู่อุปกรณ์ผ่านเบราว์เซอร์ทั้งภาษาไทยและอังกฤษ พร้อมการแลกโทเคนที่ปลอดภัย",
        en: "Added a bilingual browser pairing approval page with scoped token exchange.",
      },
      {
        th: "รองรับวงจรงานของตัวเก็บข้อมูลบนเครื่องลูกค้าพร้อมการจำกัดอัตราและการส่งผลแบบไม่ซ้ำ",
        en: "Completed customer device job lifecycle handling with rate limits and idempotent completion.",
      },
    ],
  },
  {
    version: "0.6.2",
    date: "2026-11-20",
    title: {
      th: "ปรับคอนทราสต์โหมดมืด โหมดพิมพ์ และเลย์เอาต์มือถือ",
      en: "Dark-theme contrast, print palette and mobile fixes",
    },
    items: [
      {
        th: "แก้จุดคอนทราสต์ในโหมดมืด ปรับชุดสีสำหรับสั่งพิมพ์ และแก้ระยะห่างที่ล้นจอบนมือถือ",
        en: "Fixed dark-theme contrast, print palette readability and mobile layout defects.",
      },
      {
        th: "ปรับการแมปหน้าแรกไปยังแดชบอร์ดหลักและลบเส้นใต้กวนสายตาในแถบข้าง",
        en: "Aligned root routing to the live dashboard and removed distracting sidebar underline motion.",
      },
    ],
  },
  {
    version: "0.6.1",
    date: "2026-11-19",
    title: {
      th: "แอนิเมชันที่นุ่มนวลขึ้นและลดความซ้ำซ้อนบนแดชบอร์ด",
      en: "Refined motion layer and cleaner dashboard cards",
    },
    items: [
      {
        th: "เพิ่มชั้นการเคลื่อนไหวที่สม่ำเสมอให้การ์ดและหน้าจอทุกหน้า พร้อมเคารพโหมดลดการเคลื่อนไหว",
        en: "Added a shared, subtle motion layer across pages and cards.",
      },
      {
        th: "เพิ่มคอนทราสต์ข้อความ ปลดล็อกปุ่มยอมรับคุกกี้ และลดข้อความซ้ำบนหน้าภาพรวม",
        en: "Lifted text contrast, unblocked consent controls and reduced dashboard repetition.",
      },
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-19",
    title: {
      th: "ประวัติคำค้นล่าสุดและแจ้งเตือนคิวงานที่ละเอียดขึ้น",
      en: "Recent searches dropdown and richer job toasts",
    },
    items: [
      {
        th: "เพิ่มเมนูคำค้นล่าสุดที่ซิงก์อัตโนมัติและแสดงความสดของข้อมูลบนหน้ารายการ",
        en: "Added synced recent searches with localized labels and items freshness indicators.",
      },
      {
        th: "แจ้งเตือนผลคิวงานระบุข้อผิดพลาดรายแหล่งที่เกิดขึ้นในงานที่เสร็จแล้วอย่างชัดเจน",
        en: "Job completion toasts now report per-source errors carried by finished jobs.",
      },
    ],
  },
  {
    version: "0.5.9",
    date: "2026-11-19",
    title: {
      th: "เช็กลิสต์เริ่มต้นใช้งานแบบอัปเดตสถานะจริง",
      en: "Live progress inside the Get Started dialog",
    },
    items: [
      {
        th: "หน้าต่าง Get Started แสดงความคืบหน้าของแต่ละขั้นตามข้อมูลจริงในพื้นที่ทำงาน",
        en: "The Get Started dialog now tracks live setup progress from your workspace.",
      },
      {
        th: "ปิดหน้าต่างอัตโนมัติเมื่อกดลิงก์ไปยังขั้นตอนปลายทางเพื่อให้ทำงานต่อได้ทันที",
        en: "Automatically closes the dialog when following a step link so you can act right away.",
      },
    ],
  },
  {
    version: "0.5.8",
    date: "2026-11-19",
    title: {
      th: "คลี่ดูความคืบหน้าและข้อผิดพลาดรายแหล่งในหน้าคิวงาน",
      en: "Expandable per-source progress inside Queue",
    },
    items: [
      {
        th: "กดคลี่แต่ละแถวในคิวงานเพื่อดูสถานะ เวลา และจำนวนรายการที่เก็บได้แยกตามแพลตฟอร์ม",
        en: "Expand any queue row to inspect per-source fetch status, timing and item counts.",
      },
      {
        th: "บันทึกข้อผิดพลาดรายแหล่งแยกชัดเจนเมื่อแหล่งใดแหล่งหนึ่งดึงข้อมูลไม่สำเร็จ",
        en: "Record and surface per-source errors clearly when an individual collector fails.",
      },
    ],
  },
  {
    version: "0.5.7",
    date: "2026-11-19",
    title: {
      th: "หน้าตั้งค่าการเชื่อมต่อพร้อมคู่มือทีละขั้น",
      en: "Encrypted integration setup and guided how-to steps",
    },
    items: [
      {
        th: "ตั้งค่าและเปิดปิดแหล่งเชื่อมต่อได้จากหน้า Integrations พร้อมเข้ารหัสข้อมูลลับฝั่งเซิร์ฟเวอร์",
        en: "Configure and toggle integrations directly in the UI with server-side secret encryption.",
      },
      {
        th: "เพิ่มคู่มือการตั้งค่าทีละขั้นทั้งภาษาไทยและอังกฤษสำหรับแต่ละแหล่งข้อมูล",
        en: "Added bilingual step-by-step setup guides for each supported source.",
      },
    ],
  },
  {
    version: "0.5.6",
    date: "2026-11-19",
    title: {
      th: "ปรับชื่อเมนูเป็น Integrations และ Queue ให้สื่อความหมายตรงขึ้น",
      en: "Renamed Sources to Integrations and Jobs to Queue",
    },
    items: [
      {
        th: "เปลี่ยนชื่อเมนูแหล่งข้อมูลเป็น Integrations และหน้างานเก็บข้อมูลเป็น Queue ให้เข้าใจง่ายขึ้น",
        en: "Renamed Sources to Integrations and Collection jobs to Queue for clearer navigation.",
      },
      {
        th: "ปรับข้อความทดสอบเซสชันให้สื่อตรงไปตรงมาเมื่อจำเป็นต้องเข้าสู่ระบบเบราว์เซอร์ใหม่",
        en: "Made session verification labels clearer about when browser re-login is needed.",
      },
    ],
  },
  {
    version: "0.5.5",
    date: "2026-11-19",
    title: {
      th: "แสดงสถานะ worker แยกรายตัวและแถบสถานะที่ปิดได้",
      en: "Per-worker liveness and dismissible worker status",
    },
    items: [
      {
        th: "ดูสถานะออนไลน์และงานล่าสุดของตัวเก็บข้อมูลแยกรายเครื่องได้ใน Settings",
        en: "View per-worker online status and last claimed job in Settings.",
      },
      {
        th: "ย้ายบันทึกสถานะ worker เป็นแถบลอยที่กดปิดได้เมื่อไม่ต้องการดู",
        en: "Moved worker status into a dismissible floating status card.",
      },
    ],
  },
  {
    version: "0.5.4",
    date: "2026-11-18",
    title: {
      th: "ยกระดับความปลอดภัยการส่งออกและปิดการอ่านแบบไม่ระบุตัวตน",
      en: "Hardened exports and closed anonymous reads",
    },
    items: [
      {
        th: "เพิ่มการตรวจสอบสิทธิ์บนเส้นทางส่งออกข้อมูลและข้อความผิดพลาดของระบบสุขภาพ",
        en: "Hardened export endpoints and health error responses against accidental leaks.",
      },
      {
        th: "ปิดสิทธิ์การอ่านข้อมูลจากมุมมอง live แบบไม่ยืนยันตัวตน",
        en: "Closed anonymous read paths on live database views.",
      },
    ],
  },
  {
    version: "0.5.3",
    date: "2026-11-18",
    title: {
      th: "เปลี่ยนชื่อพื้นที่ทำงานได้ทันทีใน Settings",
      en: "Owner-scoped workspace rename in Settings",
    },
    items: [
      {
        th: "เจ้าของพื้นที่ทำงานสามารถเปลี่ยนชื่อร้านหรือทีมได้โดยตรงจากหน้า Settings",
        en: "Workspace owners can now rename their workspace directly in Settings.",
      },
      {
        th: "รายงานผลสำเร็จตามจริงและคงตำแหน่งหน้า Settings เดิมไว้หลังบันทึก",
        en: "Reports confirmed rename results and preserves the active Settings section.",
      },
    ],
  },
  {
    version: "0.5.2",
    date: "2026-11-18",
    title: {
      th: "แสดงสถานะแหล่งที่เชื่อมต่อแล้วในตัวเลือก Search Now",
      en: "Connected source indicators in the source picker",
    },
    items: [
      {
        th: "แสดงแหล่งข้อมูลที่เชื่อมต่อพร้อมใช้งานให้เลือกได้ทันทีในตัวเลือกแหล่งเก็บข้อมูล",
        en: "Highlighted connected sources directly inside the collection source picker.",
      },
      {
        th: "รายงานสถานะการเชื่อมต่อแยกตามพื้นที่ทำงานที่กำลังใช้งานอยู่",
        en: "Reported source connection states accurately for every active workspace.",
      },
    ],
  },
  {
    version: "0.5.1",
    date: "2026-11-18",
    title: {
      th: "เปลี่ยนหน้าลื่นไม่กระตุกด้วยสไตล์ชีตระดับราก",
      en: "Eliminated navigation layout shift with root CSS",
    },
    items: [
      {
        th: "ย้ายสไตล์ชีตหลักไปโหลดที่ระดับรากเพื่อหยุดอาการหน้าจอกระพริบและขยับตอนเปลี่ยนหน้า",
        en: "Mounted shared CSS in the root layout to eliminate client-navigation layout shifts.",
      },
      {
        th: "เพิ่มการตรวจจับการขยับของเลย์เอาต์อัตโนมัติเพื่อคงความนิ่งของหน้าจอ",
        en: "Added automated layout-shift regression checks across routes.",
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2026-11-18",
    title: {
      th: "จัดการคิวงานทุกประเภทและล้างงานค้างได้เอง",
      en: "Full queue controls and stale-job discard",
    },
    items: [
      {
        th: "รองรับการจัดการงานค้างในคิวทุกประเภทพร้อมปุ่มยกเลิกหรือทิ้งงานที่ค้างนาน",
        en: "Added queue controls for all active job kinds including a scoped discard action for stale jobs.",
      },
      {
        th: "ปรับหน้าต่างแจ้งความคืบหน้างานและหน้าเข้าสู่ระบบให้ใช้สไตล์ชีตร่วมกัน",
        en: "Polished the floating job overlay and login layout using shared styling.",
      },
    ],
  },
  {
    version: "0.4.9",
    date: "2026-11-17",
    title: {
      th: "สั่งเก็บข้อมูล Search Now ได้ทันทีบนเว็บ",
      en: "Inline Search Now collection on Vercel",
    },
    items: [
      {
        th: "รัน Search Now เพื่อดึงข้อมูลได้ทันทีโดยไม่ต้องรอเครื่อง worker ภายนอกสำหรับแหล่งที่รองรับ",
        en: "Enabled inline Search Now collection on Vercel for supported web sources.",
      },
      {
        th: "ผูกผลลัพธ์ที่เก็บได้เข้ากับเจ้าของและพื้นที่ทำงานปัจจุบันอย่างถูกต้อง",
        en: "Ensured inline Search Now writes items with the active owner and workspace scope.",
      },
    ],
  },
  {
    version: "0.4.8",
    date: "2026-11-17",
    title: {
      th: "แสดงผลลัพธ์ AI และแถบติดตามโควตาการใช้งาน",
      en: "AI outputs, usage tracking and visual polish",
    },
    items: [
      {
        th: "เพิ่มการแสดงผลลัพธ์จาก AI พร้อมแถบติดตามปริมาณการใช้งานรายเดือนของพื้นที่ทำงาน",
        en: "Added AI output views alongside workspace monthly usage tracking.",
      },
      {
        th: "ขัดเกลาระยะห่าง ตัวอักษร และสัดส่วนการ์ดบนหน้าจอหลักให้สะอาดขึ้น",
        en: "Polished spacing, typography and card hierarchy across core screens.",
      },
    ],
  },
  {
    version: "0.4.7",
    date: "2026-11-16",
    title: {
      th: "จำกัดปุ่มจัดการใน Items และ Settings ตามสิทธิ์สมาชิก",
      en: "Role-based gating on Items and Settings controls",
    },
    items: [
      {
        th: "ซ่อนหรือปิดปุ่มแก้ไข ลบ และตั้งค่าที่เกินสิทธิ์ของบทบาทสมาชิกในพื้นที่ทำงาน",
        en: "Gated Items and Settings controls according to each member's workspace capabilities.",
      },
      {
        th: "แสดงหมายเหตุสิทธิ์การแชร์เฉพาะในหัวข้อ Share เพื่อไม่ให้สับสนในหน้าอื่น",
        en: "Scoped share permission guidance directly to the Share settings section.",
      },
    ],
  },
  {
    version: "0.4.6",
    date: "2026-11-16",
    title: {
      th: "จัดกลุ่มเมนูแถบข้างและเมนูพับบนมือถือ",
      en: "Grouped sidebar navigation and mobile disclosures",
    },
    items: [
      {
        th: "จัดหมวดหมู่เมนูแถบข้างใหม่ให้หาหน้าสำคัญได้ไวขึ้น พร้อมเมนูย่อยแบบพับเปิดบนมือถือ",
        en: "Grouped sidebar items by workflow with collapsible mobile disclosure menus.",
      },
      {
        th: "เพิ่มเมนูย่อยสำหรับหมวด Collection และไฮไลต์หัวข้อที่กำลังเปิดบนมือถือ",
        en: "Added local navigation for Collection and active section highlights on mobile.",
      },
    ],
  },
  {
    version: "0.4.5",
    date: "2026-11-16",
    title: {
      th: "สลับพื้นที่ทำงานแล้วอยู่หน้า Settings เดิมไม่หลุด",
      en: "Preserve focused Settings section on workspace switch",
    },
    items: [
      {
        th: "เมื่อสลับร้านหรือทีมใน Settings ระบบจะพาไปยังหัวข้อเดิมของพื้นที่ทำงานใหม่ทันที",
        en: "Switching workspaces in Settings now keeps you on the same focused section.",
      },
      {
        th: "ปรับลิงก์แจ้งผลคิวงานและข้อความการส่งออกข้อมูลให้พาตรงไปยังส่วนที่เกี่ยวข้อง",
        en: "Pointed job feedback links and export actions directly to their focused Settings cards.",
      },
    ],
  },
  {
    version: "0.4.4",
    date: "2026-11-16",
    title: {
      th: "แยกหน้า Settings เป็นหัวข้อย่อยที่โฟกัสได้",
      en: "Focused Settings sections and section-aware titles",
    },
    items: [
      {
        th: "เปิด Settings แบบเจาะจงเฉพาะหัวข้อ เช่น บัญชี พื้นที่ทำงาน แชร์ ข้อมูล และโปรไฟล์ ได้โดยไม่ต้องเลื่อนยาว",
        en: "Split Settings into focused sections (Account, Workspace, Share, Data, Profiles and more) with clear titles.",
      },
      {
        th: "แยกการโหลดข้อมูลของหัวข้อ Workspace และ Share ออกจากกันเพื่อความเร็ว",
        en: "Split Workspace and Share data loading so each section opens faster.",
      },
    ],
  },
  {
    version: "0.4.3",
    date: "2026-11-16",
    title: {
      th: "โหมดตัวอย่างใช้หน้าจอจริงชุดเดียวกับแอปโปรดักชัน",
      en: "Fixture mockup serving real live screens",
    },
    items: [
      {
        th: "โหมดตัวอย่างเรนเดอร์หน้า /live จริงจากข้อมูลตัวอย่างแบบไม่ต่อฐานข้อมูล ทำให้หน้าตาตรงกับของจริง 100%",
        en: "Mockup mode now renders the real /live screens from fixed fixtures with zero external calls.",
      },
      {
        th: "จัดระเบียบรายการคอมโพเนนต์และลดโค้ดซ้ำซ้อนระหว่างโหมดตัวอย่างและโหมดจริง",
        en: "Removed duplicated preview pages so mockup and production share one UI.",
      },
    ],
  },
  {
    version: "0.4.2",
    date: "2026-11-15",
    title: {
      th: "ปรับเมนูบนมือถือ ตัวกรอง Items และกราฟจอเล็ก",
      en: "Mobile viewport menus, aligned filters and compact charts",
    },
    items: [
      {
        th: "ล็อกเมนูลิสต์พื้นที่ทำงานและบัญชีบนมือถือให้อยู่ภายในขอบจอไม่ล้นออกด้านข้าง",
        en: "Kept mobile workspace and account dropdown panels cleanly inside the viewport.",
      },
      {
        th: "จัดแนวตัวกรองหน้ารายการ กราฟบนมือถือ และระยะห่างการ์ดให้สม่ำเสมอทุกหน้า",
        en: "Aligned Items filters, mobile charts and narrow-screen card spacing across the shell.",
      },
    ],
  },
  {
    version: "0.4.1",
    date: "2026-11-15",
    title: {
      th: "สลับโหมดมืดที่หน้า Login และแผนที่แหล่งข้อมูลทั้งหมด",
      en: "Login theme toggle and full source roadmap",
    },
    items: [
      {
        th: "เพิ่มปุ่มสลับโหมดสว่าง/มืดตั้งแต่หน้าเข้าสู่ระบบ พร้อมปรับหัวข้อและการ์ดให้สะอาดตา",
        en: "Added a light/dark theme toggle directly on the sign-in page and polished login cards.",
      },
      {
        th: "แสดงแผนที่แหล่งข้อมูลทั้งหมดเคียงข้างสถานะแหล่งข้อมูลที่เปิดใช้งานจริง",
        en: "Displayed the full source roadmap alongside live source health.",
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-11-15",
    title: {
      th: "แจ้งเตือนผลการทำงานทุกครั้งและหน้าต่างต้อนรับครั้งแรก",
      en: "Action status toasts and first-login onboarding",
    },
    items: [
      {
        th: "แสดงแถบแจ้งเตือนผลการทำงานทันทีหลังบันทึก แก้ไข หรือสั่งรันงาน",
        en: "Added status toast feedback after every server action.",
      },
      {
        th: "เพิ่มหน้าต่าง onboarding แนะนำพื้นที่ทำงานเมื่อเข้าสู่ระบบครั้งแรก",
        en: "Added a first-login workspace onboarding dialog with accessible focus handling.",
      },
    ],
  },
  {
    version: "0.3.9",
    date: "2026-11-15",
    title: {
      th: "สลับภาษาไทย–อังกฤษได้ทั้งแอป",
      en: "Bilingual Thai and English language toggle",
    },
    items: [
      {
        th: "เพิ่มปุ่มสลับภาษาไทย–อังกฤษบนแถบด้านบน ครอบคลุมหน้า Items, Terms, Ads และบันทึกการอัปเดต",
        en: "Added an EN/TH language toggle across the shell, Items, Terms, Ads and patch notes.",
      },
      {
        th: "ปรับหัวข้อการ์ดและป้ายแหล่งข้อมูลให้ตรงกันทั้งสองภาษา",
        en: "Aligned card titles and source labels cleanly across both languages.",
      },
    ],
  },
  {
    version: "0.3.8",
    date: "2026-11-15",
    title: {
      th: "หน้าต้อนรับสมาชิกใหม่และปิดโหมด Live สาธารณะแบบเดิม",
      en: "Invite-only welcome page and retired public live view",
    },
    items: [
      {
        th: "บัญชีที่ได้รับเชิญใหม่จะเข้าสู่หน้าต้อนรับเพื่อยืนยันอีเมลและตั้งรหัสผ่านให้ครบขั้นตอน",
        en: "New invite-only accounts land on a guided welcome flow to verify email and set a password.",
      },
      {
        th: "ปิดโหมด Live สาธารณะแบบเดิมและอธิบายเส้นทางลิงก์แชร์สำหรับลูกค้าแทน",
        en: "Retired the legacy public live view and pointed visitors to revocable client share links.",
      },
    ],
  },
  {
    version: "0.3.7",
    date: "2026-11-15",
    title: {
      th: "ลิงก์แชร์ให้ลูกค้าแบบอ่านอย่างเดียวพร้อมวันหมดอายุ",
      en: "Revocable read-only client share links",
    },
    items: [
      {
        th: "สร้างลิงก์แชร์แบบอ่านอย่างเดียวให้ลูกค้า โดยกำหนดขอบเขตคำค้นและวันหมดอายุได้",
        en: "Share read-only client links with keyword scope and configurable expiry.",
      },
      {
        th: "ยกเลิกลิงก์แชร์ได้ทันทีเมื่อต้องการปิดการเข้าถึง",
        en: "Revoke any active share link immediately when access is no longer needed.",
      },
    ],
  },
  {
    version: "0.3.6",
    date: "2026-11-15",
    title: {
      th: "บทบาทสมาชิก ลิงก์เชิญ และโควตาจำนวนพื้นที่ทำงาน",
      en: "Workspace roles, invite links and account limits",
    },
    items: [
      {
        th: "เชิญสมาชิกเข้าทีมผ่านลิงก์เชิญและกำหนดบทบาทสิทธิ์การเข้าถึงได้",
        en: "Invite team members via invite links and assign workspace roles.",
      },
      {
        th: "เพิ่มหน้าจัดการพื้นที่ทำงานพร้อมขอบเขต 3 ร้านที่เป็นเจ้าของและ 2 ร้านที่ร่วมใช้งาน",
        en: "Added the workspace manager with 3-owned and 2-shared workspace limits.",
      },
    ],
  },
  {
    version: "0.3.5",
    date: "2026-11-15",
    title: {
      th: "แยกพื้นที่ทำงานของแต่ละทีมและตัวสลับบนแถบด้านบน",
      en: "Multi-tenant workspaces and topbar switcher",
    },
    items: [
      {
        th: "แยกข้อมูล โปรไฟล์ และคิวเก็บข้อมูลของแต่ละทีมหรือลูกค้าออกจากกันอย่างชัดเจน",
        en: "Isolated records, profiles and collector runs per workspace.",
      },
      {
        th: "สร้างและสลับพื้นที่ทำงานได้ทันทีจากเมนูบนแถบด้านบน",
        en: "Create and switch between workspaces directly from the topbar switcher.",
      },
    ],
  },
  {
    version: "0.3.4",
    date: "2026-11-15",
    title: {
      th: "ปุ่มแสดง/ซ่อนรหัสผ่านและการเข้าถึงที่ใช้งานง่ายขึ้น",
      en: "Password visibility toggle and accessibility polish",
    },
    items: [
      {
        th: "เพิ่มปุ่มแสดง/ซ่อนรหัสผ่านในฟอร์มเข้าสู่ระบบเพื่อลดการพิมพ์ผิด",
        en: "Added a show/hide password toggle to the login form.",
      },
      {
        th: "ปรับป้ายโหมดตัวอย่าง การนำทางด้วยคีย์บอร์ด และการบันทึกการใช้งานให้ชัดเจนขึ้น",
        en: "Improved demo labeling, keyboard accessibility and usage logging.",
      },
    ],
  },
  {
    version: "0.3.3",
    date: "2026-11-15",
    title: {
      th: "มุมมองสรุปให้ลูกค้าและแจ้งเตือนความคืบหน้างานทั้งแอป",
      en: "Client summary view and shell-wide job progress",
    },
    items: [
      {
        th: "เพิ่มมุมมองสรุปผลแบบแยกต่างหากสำหรับส่งให้ลูกค้าอ่านได้สะดวก",
        en: "Added a standalone client summary view for clean sharing.",
      },
      {
        th: "แสดงแถบความคืบหน้างานเก็บข้อมูลและข้อความแจ้งเมื่อเสร็จได้จากทุกหน้า",
        en: "Surfaced shell-wide job progress indicators and completion toasts.",
      },
    ],
  },
  {
    version: "0.3.2",
    date: "2026-11-15",
    title: {
      th: "โฟลว์วิเคราะห์ตามขอบเขตและเตือนข้อมูลโฆษณาที่เก่า",
      en: "Scoped research flows and stale-ads warning",
    },
    items: [
      {
        th: "จัดลำดับการค้นหาและเปรียบเทียบเทรนด์ตามขอบเขตที่เลือกไว้ให้ต่อเนื่องขึ้น",
        en: "Refined scoped research workflows and trend comparisons.",
      },
      {
        th: "แสดงเวลาอัปเดตล่าสุดของข้อมูลโฆษณาและเตือนเมื่อข้อมูลเริ่มเก่า",
        en: "Displayed last-saved timestamps on Ads and warned when snapshots are stale.",
      },
    ],
  },
  {
    version: "0.3.1",
    date: "2026-11-15",
    title: {
      th: "แถบบริบทและหน้าแรกแบบสรุปภาพรวมการวิจัย",
      en: "Context bar and research-snapshot Overview",
    },
    items: [
      {
        th: "เพิ่มแถบบริบทด้านบนให้เห็นช่วงเวลาและสถานะข้อมูลปัจจุบันได้ทันที",
        en: "Added a context bar showing active scope and current data status.",
      },
      {
        th: "ปรับหน้า Overview เป็นภาพรวมสรุปสัญญาณสำคัญที่เริ่มทำงานต่อได้ทันที",
        en: "Reworked Overview into a research-snapshot home screen.",
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-11-15",
    title: {
      th: "ตัวเลข Reach ตามหน่วยจริงและความสดของข้อมูลทุกหน้า",
      en: "Honest reach units, freshness labels and Thai-first shell",
    },
    items: [
      {
        th: "แสดงตัวเลข Reach ตามหน่วยจริงของแต่ละแพลตฟอร์มและบอกเวลาอัปเดตล่าสุดทุกหน้า",
        en: "Preserved true reach units per platform and showed data freshness on every page.",
      },
      {
        th: "ปรับข้อความหลักในเชลล์ให้เป็นภาษาไทยที่อ่านเป็นธรรมชาติสำหรับทีมไทย",
        en: "Introduced natural Thai-first shell copy for local teams.",
      },
    ],
  },
  {
    version: "0.2.9",
    date: "2026-11-15",
    title: {
      th: "โหมดมืดที่อ่านสบาย กราฟมีป้ายชัด และสกัดคำไทย",
      en: "Improved dark mode, chart axes and Thai term extraction",
    },
    items: [
      {
        th: "ปรับโหมดมืดให้อ่านสบายทั้งคอมพิวเตอร์และมือถือ พร้อมป้ายแกนกราฟที่ชัดเจน",
        en: "Improved dark-mode readability on desktop and mobile with clear chart axes.",
      },
      {
        th: "รองรับการสกัดคำยอดนิยมภาษาไทยและปุ่มจัดการแถวรายการบนมือถือ",
        en: "Added Thai term extraction and mobile row actions.",
      },
    ],
  },
  {
    version: "0.2.8",
    date: "2026-11-14",
    title: {
      th: "ชุดโทเคนสี ระยะห่าง และปุ่มเดียวกันทั้งแอป",
      en: "Unified token-based UI across every screen",
    },
    items: [
      {
        th: "รวมชุดสี ระยะห่าง และรูปทรงปุ่มให้เป็นมาตรฐานเดียวกันทุกหน้า",
        en: "Applied one token set for colors, spacing and buttons across the app.",
      },
      {
        th: "จัดโครงสร้างไฟล์โค้ดเซิร์ฟเวอร์และตัวเก็บข้อมูลใหม่ให้ดูแลได้ง่ายขึ้น",
        en: "Reorganized server modules and collectors for cleaner maintenance.",
      },
    ],
  },
  {
    version: "0.2.7",
    date: "2026-11-14",
    title: {
      th: "จัดระเบียบเมนูที่ล็อกไว้และยกเลิกการเก็บอัตโนมัติ",
      en: "Streamlined locked menus and on-demand collection",
    },
    items: [
      {
        th: "เหลือเฉพาะ Content Calendar และ Reports เป็นเมนูที่ล็อกไว้เพื่อให้แถบข้างกระชับ",
        en: "Kept only Content Calendar and Reports as locked upcoming menus.",
      },
      {
        th: "ปรับการเก็บข้อมูลเป็นแบบสั่งเองตามต้องการเพื่อลดการรันงานที่ไม่จำเป็น",
        en: "Removed automatic background collection in favor of owner-triggered runs.",
      },
    ],
  },
  {
    version: "0.2.6",
    date: "2026-11-14",
    title: {
      th: "เพิ่มแหล่งข่าว Google News และตัวเก็บข้อมูลในโปรเซสเดียว",
      en: "Live Google News collector and in-process worker",
    },
    items: [
      {
        th: "เพิ่มตัวเก็บข้อมูล Google News พร้อมชุดอะแดปเตอร์และแจ้งเตือนเมื่อ worker หยุดทำงาน",
        en: "Added the live Google News collector, adapter layer and stopped-worker warnings.",
      },
      {
        th: "ปรับคุณภาพการกรองข่าว GDELT และบันทึกแหล่งที่มาของรายการที่เก็บได้",
        en: "Tightened GDELT filtering quality and tracked collected item lineage.",
      },
    ],
  },
  {
    version: "0.2.5",
    date: "2026-11-14",
    title: {
      th: "ยกเลิกงานที่กำลังเก็บได้และดูสุขภาพแหล่งข่าวแยกแหล่ง",
      en: "Cancelable collect jobs and per-source health",
    },
    items: [
      {
        th: "เพิ่มปุ่มยกเลิกงานที่กำลังเก็บข้อมูลได้ระหว่างจุดพักของแต่ละแหล่ง",
        en: "Added checkpoint cancellation controls for running collect jobs.",
      },
      {
        th: "แสดงสุขภาพแหล่งข่าว ความคืบหน้า และจำนวนรายการที่ถูกคัดออกสำหรับเจ้าของ",
        en: "Surfaced per-source health, job progress and owner-only reject counts.",
      },
    ],
  },
  {
    version: "0.2.4",
    date: "2026-11-14",
    title: {
      th: "ส่งออกผลวิเคราะห์ AI และสคริปต์สำรองฐานข้อมูล",
      en: "AI analysis export and logical database backup",
    },
    items: [
      {
        th: "ส่งออกผลวิเคราะห์ AI ไปใช้งานต่อนอกระบบได้สะดวกขึ้น",
        en: "Added AI analysis export for sharing and offline review.",
      },
      {
        th: "เพิ่มเครื่องมือสำรองข้อมูล Supabase แบบมีโครงสร้าง",
        en: "Added a logical Supabase backup workflow.",
      },
    ],
  },
  {
    version: "0.2.3",
    date: "2026-11-13",
    title: {
      th: "เชื่อมต่อแหล่งข่าว GDELT และการลองซ้ำเมื่อติดจำกัดอัตรา",
      en: "GDELT news collector with throttle retry",
    },
    items: [
      {
        th: "เริ่มเก็บข่าวจาก GDELT ด้วยคำค้นพร้อมปรับคิวรีให้ได้ข่าวที่ตรงบริบทมากขึ้น",
        en: "Enabled GDELT news collection by keyword with tuned query matching.",
      },
      {
        th: "รองรับการลองซ้ำอัตโนมัติหนึ่งครั้งเมื่อผู้ให้บริการตอบกลับว่าเรียกถี่เกินไป",
        en: "Added automatic single retry handling when the provider throttles requests.",
      },
    ],
  },
  {
    version: "0.2.2",
    date: "2026-11-13",
    title: {
      th: "เมนูบัญชีผู้ใช้และหัวข้อ Account ใน Settings",
      en: "Account menu and Settings account section",
    },
    items: [
      {
        th: "เพิ่มเมนูบัญชีผู้ใช้บนแถบด้านบนและส่วนจัดการบัญชีในหน้า Settings",
        en: "Added the topbar account menu and dedicated Account section in Settings.",
      },
      {
        th: "วางโครงสร้างระบบบัญชีแบบรับเชิญสำหรับทีมงาน",
        en: "Laid the groundwork for invite-only team accounts.",
      },
    ],
  },
  {
    version: "0.2.1",
    date: "2026-11-13",
    title: {
      th: "เข้าสู่ระบบด้วย Google และโลโก้ TrendRail โฉมใหม่",
      en: "Google sign-in option and refreshed TrendRail logo",
    },
    items: [
      {
        th: "เพิ่มปุ่มเข้าสู่ระบบด้วยบัญชี Google สำหรับเจ้าของระบบ",
        en: "Added owner Google sign-in with styled button layout.",
      },
      {
        th: "อัปเดตภาพโลโก้ TrendRail ใหม่และข้อมูลเมตาของเวอร์ชัน",
        en: "Updated the TrendRail logo artwork and release metadata.",
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-13",
    title: {
      th: "รวมแถบคุกกี้เข้ากับหน้าเข้าสู่ระบบและลิงก์โหมดตัวอย่าง",
      en: "Login-panel cookie notice and cleaner demo entry",
    },
    items: [
      {
        th: "จัดวางแถบแจ้งเตือนคุกกี้ให้กลมกลืนในแผงด้านซ้ายของหน้าเข้าสู่ระบบ พร้อมคำแปลภาษาอังกฤษ",
        en: "Integrated the cookie notice cleanly into the login brand panel with English copy.",
      },
      {
        th: "ชี้ปุ่มทดลองใช้งานตรงไปยังโหมดตัวอย่างแบบอ่านอย่างเดียวอย่างปลอดภัย",
        en: "Pointed the demo action cleanly to the read-only mockup environment.",
      },
    ],
  },
  {
    version: "0.1.9",
    date: "2026-11-13",
    title: {
      th: "หน้าความเป็นส่วนตัวและแจ้งเตือนคุกกี้ตาม PDPA",
      en: "PDPA privacy page and cookie notice",
    },
    items: [
      {
        th: "เพิ่มหน้าชี้แจงความเป็นส่วนตัวและแถบยืนยันคุกกี้ให้สอดคล้องกับ PDPA",
        en: "Added the PDPA privacy page and persistent cookie acknowledgement bar.",
      },
      {
        th: "เปิดหน้าความเป็นส่วนตัวจากด้านบนสุดและจัดรูปแบบแถบคุกกี้เต็มความกว้าง",
        en: "Ensured the privacy page opens from the top with a clean full-width bottom bar.",
      },
    ],
  },
  {
    version: "0.1.8",
    date: "2026-11-13",
    title: {
      th: "ออกแบบหน้าเข้าสู่ระบบใหม่และเก็บ URL ให้สะอาด",
      en: "Redesigned sign-in screen and clean login URLs",
    },
    items: [
      {
        th: "ปรับโฉมหน้าเข้าสู่ระบบใหม่แยกฝั่งแบรนด์และฟอร์มชัดเจนพร้อมข้อความแนะนำที่กระชับ",
        en: "Redesigned the owner sign-in page with a split brand panel and concise copy.",
      },
      {
        th: "ทำความสะอาด URL หน้าเข้าสู่ระบบและเติมข้อมูลตัวอย่างในโหมดเดโมให้ครบขึ้น",
        en: "Kept login URLs clean and filled out mockup demo content across sections.",
      },
    ],
  },
  {
    version: "0.1.7",
    date: "2026-11-12",
    title: {
      th: "แก้ยอดภาพรวม หน่วยตัวเลข และข้อมูลตัวอย่างครบทุกหน้า",
      en: "Accurate overview totals and complete mockup data",
    },
    items: [
      {
        th: "แก้การคำนวณยอดรวมในหน้าภาพรวมและหน่วยตัวเลขให้ตรงกับข้อมูลจริง",
        en: "Corrected overview totals and metric units to match stored records.",
      },
      {
        th: "เติมข้อมูลตัวอย่างให้ครบทุกฟีเจอร์ในโหมด mockup และคืนไอคอนแถบข้างให้ครบ",
        en: "Populated mock data for every mockup feature and restored sidebar icons.",
      },
    ],
  },
  {
    version: "0.1.6",
    date: "2026-11-12",
    title: {
      th: "บันทึกสุขภาพระบบแบบมีโครงสร้างและชุดตรวจคุณภาพ",
      en: "Structured health logs and automated quality checks",
    },
    items: [
      {
        th: "เพิ่มบันทึกสุขภาพระบบแบบมีโครงสร้างและแจ้งเตือนเฉพาะปัญหาที่ยังเปิดอยู่",
        en: "Added structured health logs and alerts capped to one open issue.",
      },
      {
        th: "เพิ่มชุดทดสอบ E2E แยกตาม variant และการตรวจรูปแบบโค้ดอัตโนมัติ",
        en: "Added variant-level E2E smoke tests and automated lint/format checks.",
      },
    ],
  },
  {
    version: "0.1.5",
    date: "2026-11-12",
    title: {
      th: "เข้าสู่ระบบด้วยลิงก์อีเมลและรหัสผ่านสำรอง",
      en: "Magic-link sign-in and password fallback",
    },
    items: [
      {
        th: "เปิดใช้งานการเข้าสู่ระบบด้วยลิงก์ยืนยันทางอีเมลผ่าน Supabase Auth",
        en: "Added Supabase Auth magic-link sign-in for production accounts.",
      },
      {
        th: "เพิ่มทางเลือกเข้าสู่ระบบด้วยรหัสผ่านสำรองและแก้ปัญหา hydration บนหน้าล็อกอิน",
        en: "Added a password fallback for owner login and fixed hydration mismatches.",
      },
    ],
  },
  {
    version: "0.1.4",
    date: "2026-11-12",
    title: {
      th: "เวลาสถานะแหล่งข่าวตามเวลาไทยและระบบ CI เริ่มต้น",
      en: "Bangkok source timestamps and CI pipeline",
    },
    items: [
      {
        th: "แสดงเวลาอัปเดตสถานะแหล่งข่าวตามเขตเวลา Bangkok และแก้การจับคู่สถานะแหล่ง",
        en: "Displayed source status timestamps in Bangkok time and fixed status mapping.",
      },
      {
        th: "วางระบบ CI และแยกชุดทดสอบให้ทำงานได้โดยไม่ต้องพึ่งโฟลเดอร์ข้อมูลในเครื่อง",
        en: "Added CI checks and made automated tests independent of local data directories.",
      },
    ],
  },
  {
    version: "0.1.3",
    date: "2026-11-11",
    title: {
      th: "ตัวกรองวันที่ แท็บคลังเก็บ และหน้าต่างบันทึกการอัปเดต",
      en: "Date filters, archive tabs and patch notes modal",
    },
    items: [
      {
        th: "เพิ่มตัวกรองช่วงวันที่ แท็บในหน้า Archive ปุ่มรีเฟรชมุมมอง และหน้าต่าง Patch Notes",
        en: "Added date filters, archive tabs, view refresh controls and the patch notes modal.",
      },
      {
        th: "แยกสภาพแวดล้อมการทำงานออกเป็น mockup, prod และ live อย่างเป็นระบบ",
        en: "Reorganized deployment targets into separate mockup, prod and live variants.",
      },
    ],
  },
  {
    version: "0.1.2",
    date: "2026-11-11",
    title: {
      th: "เปลี่ยนแบรนด์เป็น TrendRail และเปิดใช้งานบน Vercel",
      en: "TrendRail brand identity and Vercel launch",
    },
    items: [
      {
        th: "เปลี่ยนชื่อและโลโก้ผลิตภัณฑ์เป็น TrendRail พร้อมไอคอนเว็บชุดใหม่",
        en: "Renamed the product to TrendRail with a new logo and favicon.",
      },
      {
        th: "เปิดใช้งานเว็บแอปบน Vercel และแก้การนับจำนวนรายการต่อแหล่งเฉพาะรายการที่ใช้งานอยู่",
        en: "Deployed to Vercel production and fixed source counts to track active items only.",
      },
    ],
  },
  {
    version: "0.1.1",
    date: "2026-11-11",
    title: {
      th: "โหมดตัวอย่างจากข้อมูลจำลองและสำรอง/นำเข้า JSON",
      en: "Fixture preview mode and JSON backup import",
    },
    items: [
      {
        th: "เพิ่มเส้นทางตัวอย่างที่ทำงานจากข้อมูลจำลองโดยไม่เรียกเครือข่ายภายนอก",
        en: "Added a React mock route powered by local fixtures with no network calls.",
      },
      {
        th: "เพิ่มการส่งออกและนำเข้าไฟล์สำรอง JSON พร้อมลิงก์ดาวน์โหลด CSV ใน Settings",
        en: "Added JSON backup export/import and a CSV export link in Settings.",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-11-11",
    title: {
      th: "จัดการรายการเป็นชุด ส่งออก CSV และจัดการโปรไฟล์คำค้น",
      en: "Bulk item actions, CSV export and keyword profiles",
    },
    items: [
      {
        th: "เลือกหลายรายการเพื่อเก็บถาวร ย้าย หรือลบเป็นชุดได้ในครั้งเดียว",
        en: "Added bulk archive, move and delete actions for selected items.",
      },
      {
        th: "ส่งออกข้อมูลเป็น CSV และสร้างหรือลบโปรไฟล์คำค้นได้จากหน้าเว็บ",
        en: "Added CSV export along with keyword profile creation and deletion.",
      },
    ],
  },
  {
    version: "0.0.9",
    date: "2026-11-11",
    title: {
      th: "เพิ่ม แก้ ลบรายการ และติดตามสถานะคิวเก็บข้อมูล",
      en: "Item CRUD actions and collection job status UI",
    },
    items: [
      {
        th: "เพิ่ม แก้ไข และลบรายการข้อมูลผ่าน Server Actions บนหน้าเว็บได้โดยตรง",
        en: "Added item create, edit and delete server actions directly in the web app.",
      },
      {
        th: "เพิ่มโครงสร้างตารางคิวงาน ตัวทำงานในเครื่อง และหน้าจอแสดงสถานะคิวงาน",
        en: "Introduced the jobs schema, local collector worker and live job status UI.",
      },
    ],
  },
  {
    version: "0.0.8",
    date: "2026-11-11",
    title: {
      th: "เปิดหน้าอ่านข้อมูลชุดแรกครบทุกหมวดบน Next.js",
      en: "First read-only pages on Next.js with server reads",
    },
    items: [
      {
        th: "เพิ่มชั้นอ่านข้อมูล Supabase ฝั่งเซิร์ฟเวอร์เท่านั้นเพื่อความปลอดภัยของคีย์",
        en: "Added a server-only Supabase read layer for safer data access.",
      },
      {
        th: "เปิดหน้าอ่านข้อมูลชุดแรกครบ 8 หน้า ภาพรวม รายการ แหล่งข่าว คำยอดนิยม ไอเดีย โฆษณา คลัง และตั้งค่า",
        en: "Launched the first eight read-only pages: Overview, Items, Sources, Terms, Ideas, Ads, Archive and Settings.",
      },
    ],
  },
  {
    version: "0.0.7",
    date: "2026-11-11",
    title: {
      th: "ตั้งโครงสร้างเว็บแอป Next.js และเวิร์กเกอร์แยกส่วน",
      en: "Next.js web app and worker workspace scaffold",
    },
    items: [
      {
        th: "ตั้งโครง npm workspaces แยกส่วนเว็บแอป ตัวเก็บข้อมูล และชนิดข้อมูลที่ใช้ร่วมกัน",
        en: "Scaffolded npm workspaces for the Next.js web app, worker and shared types.",
      },
      {
        th: "วางแผนระบบแจ้งเตือนเมื่อ worker ออฟไลน์และการเก็บข้อมูลลง Supabase อัตโนมัติ",
        en: "Established the worker-offline hint and automatic Supabase storage flow.",
      },
    ],
  },
  {
    version: "0.0.6",
    date: "2026-11-11",
    title: {
      th: "เตรียมพิมพ์เขียวโฮสต์ API และจุดสำรองก่อนย้ายระบบ",
      en: "Hosted API blueprint and migration baseline",
    },
    items: [
      {
        th: "เตรียมคอนฟิกสำหรับโฮสต์ API และเอกสารสถาปัตยกรรมที่สอดคล้องกับ Supabase",
        en: "Added hosted API deployment configuration and aligned architecture notes with Supabase.",
      },
      {
        th: "ทำจุดสำรองข้อมูลและสคริปต์เทียบภาพหน้าจอก่อนย้ายสู่เว็บแอป Next.js",
        en: "Created baseline backups and parity screenshot tooling before migrating to Next.js.",
      },
    ],
  },
  {
    version: "0.0.5",
    date: "2026-11-10",
    title: {
      th: "จัดระเบียบสไตล์ชีตและคำเตือนเมื่อเปิดแบบไม่มี API",
      en: "Organized CSS structure and static-deploy guard",
    },
    items: [
      {
        th: "จัดโฟลเดอร์ CSS แยกหมวดหมู่ให้ดูแลต่อได้ง่ายขึ้นและเพิ่มชุดทดสอบชุดแรก",
        en: "Organized the CSS folder structure and introduced the first automated tests.",
      },
      {
        th: "เพิ่มข้อความเตือนเมื่อเปิดหน้าเว็บแบบสแตติกที่ไม่มี API เชื่อมต่อ",
        en: "Added a static-deploy guard explaining when the hosted API is unavailable.",
      },
    ],
  },
  {
    version: "0.0.4",
    date: "2026-11-10",
    title: {
      th: "เก็บข้อมูลลง Supabase และเพิ่มไอคอนแพลตฟอร์ม",
      en: "Persistent Supabase storage and platform icons",
    },
    items: [
      {
        th: "บันทึกรายการที่เก็บได้ลง Supabase เพื่อให้ข้อมูลอยู่ต่อหลังรีเฟรชหน้าเว็บ",
        en: "Stored collected items in Supabase so records survive page refreshes.",
      },
      {
        th: "เพิ่มไอคอนประจำแต่ละแพลตฟอร์มและปรับปรุงความสะดวกในการใช้งานทั่วไป",
        en: "Added platform icons and quality-of-life improvements across the dashboard.",
      },
    ],
  },
  {
    version: "0.0.3",
    date: "2026-11-09",
    title: {
      th: "ดึงข้อมูลตามโปรไฟล์คำค้นและรองรับหน้าจอมือถือ",
      en: "Keyword profile fetching and responsive mobile UI",
    },
    items: [
      {
        th: "ดึงโพสต์และข่าวตามโปรไฟล์คีย์เวิร์ดที่บันทึกไว้ได้อัตโนมัติ",
        en: "Fetched records automatically from saved keyword profiles.",
      },
      {
        th: "ปรับเลย์เอาต์ให้ใช้งานบนมือถือได้พร้อมข้อมูลตัวอย่างที่ตรงกับหน้าจอจริง",
        en: "Added responsive mobile layouts and mock data matching the live view.",
      },
    ],
  },
  {
    version: "0.0.2",
    date: "2026-11-09",
    title: {
      th: "เชื่อมต่อตัวเก็บข้อมูลจากหลายแพลตฟอร์มโซเชียล",
      en: "Multi-platform live social collectors",
    },
    items: [
      {
        th: "เชื่อมแหล่งข้อมูล YouTube, Google News, TikTok, Facebook Ads และ TikTok Ads เข้าด้วยกัน",
        en: "Connected live collectors for YouTube, Google News, TikTok, Facebook Ads and TikTok Ads.",
      },
      {
        th: "วางระบบ CSS แบบแบ่งชั้นเพื่อคุมสไตล์ของตารางและการ์ดให้เป็นระเบียบ",
        en: "Introduced layered CSS styling for cleaner feeds and cards.",
      },
    ],
  },
  {
    version: "0.0.1",
    date: "2026-11-06",
    title: { th: "จุดเริ่มต้นแดชบอร์ดต้นแบบ", en: "First social tracker prototype" },
    items: [
      {
        th: "สร้างแดชบอร์ดต้นแบบสำหรับติดตามโพสต์จากโซเชียลในหน้าจอเดียว",
        en: "Built the initial prototype dashboard for tracking social posts in one place.",
      },
      {
        th: "แสดงตารางรวมโพสต์พร้อมแหล่งที่มาและยอดการมองเห็นเพื่อวางทิศทางผลิตภัณฑ์",
        en: "Added a combined feed with source and reach to shape the product direction.",
      },
    ],
  },
];

function copy(value: Copy, lang: "th" | "en"): string {
  return value[lang];
}

export function PatchNotes({ initialOpen = false }: { initialOpen?: boolean }) {
  const lang = useLang();
  const [open, setOpen] = useState(initialOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous && previous !== document.body && previous.isConnected) previous.focus();
      else triggerRef.current?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        className="btn btn-ghost ver-btn"
        type="button"
        ref={triggerRef}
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
              ref={dialogRef}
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
                        {new Date(note.date).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", {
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
