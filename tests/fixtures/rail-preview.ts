/**
 * Fixed Rail fixture data for offline behavior tests: one fictional restaurant, two dated
 * promotions, a collected-records snapshot, and explicit failure states. No network, no Supabase.
 */

import type { RailHandoffPayload } from "@/lib/rail/contracts";

export type RailPreviewSource = {
  domain: string;
  url: string;
  publishedAt: string;
  checkedAt: string;
};

export type RailPreviewOffer = {
  id: string;
  shop: string;
  branch?: string;
  price: string;
  termsTh: string;
  termsEn: string;
  validFrom: string;
  validUntil: string;
  source: RailPreviewSource;
};

export type RailPreviewChip = {
  id: string;
  textTh: string;
  textEn: string;
  promptTh: string;
  promptEn: string;
};

export type RailPreviewFixture = {
  today: string;
  workspace: {
    name: string;
    businessName: string;
    profileHref: string;
    itemsHref: string;
    recordsSourceTh: string;
    recordsSourceEn: string;
  };
  records: {
    items: number;
    archive: number;
    ads: number;
    sources: number;
    latest: Array<{
      titleTh: string;
      titleEn: string;
      source: string;
      collectedAt: string;
      url: string;
    }>;
  };
  secondWorkspace: {
    name: string;
    records: { items: number; sources: number };
  };
  knowledge: {
    promptTh: string;
    promptEn: string;
    answerTh: string;
    answerEn: string;
    lookupAnswerTh: string;
    lookupAnswerEn: string;
    memoryTh: string;
    memoryEn: string;
    abstainTh: string;
    abstainEn: string;
    fallbackTh: string;
    fallbackEn: string;
    partialPromptTh: string;
    partialPromptEn: string;
    partialAnswerTh: string;
    partialAnswerEn: string;
    partialApprovedTh: string;
    partialApprovedEn: string;
    partialDeclinedTh: string;
    partialDeclinedEn: string;
    partialEvidence: {
      id: string;
      sourceId: string;
      titleTh: string;
      titleEn: string;
      collectedAt: string;
      url: string;
    };
  };
  focus: {
    permissionTh: string;
    permissionEn: string;
    publicTerms: string;
    approvalTicket: string;
    declineTh: string;
    declineEn: string;
  };
  offers: RailPreviewOffer[];
  correctionOffer: RailPreviewOffer;
  expiredOffer: RailPreviewOffer;
  webSample: {
    query: string;
    sources: Array<{
      titleTh: string;
      titleEn: string;
      domain: string;
      url: string;
      publishedAt: string;
      checkedAt: string;
    }>;
    answerTh: string;
    answerEn: string;
  };
  caption: { th: string; en: string };
  shortCaption: { th: string; en: string };
  searchFailure: { detailTh: string; detailEn: string };
  outage: { detailTh: string; detailEn: string };
  starterChips: RailPreviewChip[];
  actions: Array<{ labelTh: string; labelEn: string; href: string }>;
  handoffSample: { th: RailHandoffPayload; en: RailHandoffPayload };
};

export const MOCK_RAIL_CHAT: RailPreviewFixture = {
  today: "2026-11-28",
  workspace: {
    name: "Sakura House (ตัวอย่าง)",
    businessName: "Sakura House",
    profileHref: "/live/settings?section=business#business-profile",
    itemsHref: "/live/items",
    recordsSourceTh: "รายการที่เก็บ · Sakura House",
    recordsSourceEn: "Collected records · Sakura House",
  },
  records: {
    items: 24,
    archive: 6,
    ads: 3,
    sources: 3,
    latest: [
      {
        titleTh: "Siam Kitchen เปิดเซตมื้อกลางวัน 179 บาท",
        titleEn: "Siam Kitchen launches a 179 baht weekday lunch set",
        source: "Google News",
        collectedAt: "2026-11-27",
        url: "https://news.example/siam-kitchen-lunch-promo",
      },
      {
        titleTh: "Bangkok Bites โปรบุฟเฟต์มื้อกลางวัน 219 บาท",
        titleEn: "Bangkok Bites lists a 219 baht lunch buffet",
        source: "Facebook Ads",
        collectedAt: "2026-11-26",
        url: "https://bangkokbites.example/lunch",
      },
    ],
  },
  secondWorkspace: {
    name: "Sakura House สาขา 2 (ตัวอย่าง)",
    records: { items: 8, sources: 2 },
  },
  knowledge: {
    promptTh: "เปรียบเทียบราคามื้อกลางวันของ Siam Kitchen กับ Bangkok Bites",
    promptEn: "Compare Siam Kitchen and Bangkok Bites lunch prices",
    answerTh:
      "จากรายการที่เก็บไว้ Siam Kitchen ราคา 179 บาท และ Bangkok Bites ราคา 219 บาท ต่างกัน 40 บาท [W:item:siam-kitchen-lunch-promo] [W:item:lunch] เงื่อนไขและวันที่ใช้งานต่างกัน ควรตรวจสอบรายละเอียดก่อนตัดสินใจ",
    answerEn:
      "From the collected records, Siam Kitchen is THB 179 and Bangkok Bites is THB 219, a THB 40 difference [W:item:siam-kitchen-lunch-promo] [W:item:lunch]. Their terms and validity dates differ, so check the details before deciding.",
    lookupAnswerTh: "พบรายการ Siam Kitchen ชุดมื้อกลางวัน 179 บาท [W:item:siam-kitchen-lunch-promo]",
    lookupAnswerEn:
      "Found the Siam Kitchen weekday lunch set at THB 179 [W:item:siam-kitchen-lunch-promo].",
    memoryTh: "จดจำแล้วว่าคุณต้องการคำตอบสั้นและตรงประเด็น",
    memoryEn: "Saved your preference for short, direct answers.",
    abstainTh: "ฉันยังยืนยันคำตอบนี้จากหลักฐานไม่ครบ จึงไม่จะเดา — ลองเพิ่มรายการที่ต้องการเปรียบเทียบ",
    abstainEn:
      "I could not verify this answer completely, so I will not guess. Add the records you want compared and try again.",
    fallbackTh: "ระบบค้นหาสมาร์ตไม่พร้อมใช้งานชั่วคราว ฉันยังตอบข้อมูลพื้นฐานและนำทางได้ตามปกติ",
    fallbackEn:
      "Smart retrieval is temporarily unavailable. Basic product help and navigation still work.",
    partialPromptTh: "ร้านไหนขายมื้อกลางวันถูกกว่าของเรา?",
    partialPromptEn: "Which nearby lunch offer costs less than ours?",
    partialAnswerTh:
      "ในพื้นที่ทำงานมีเฉพาะข้อมูลชุดมื้อกลางวันของ Sakura House ราคา 199 บาท [W:item:sakura-lunch-set] แต่ยังไม่มีราคาของคู่แข่ง — ยืนยันคำค้นเพื่อค้นหาข้อเสนอสาธารณะหรือเพิ่มรายการคู่แข่ง",
    partialAnswerEn:
      "Only Sakura House's weekday lunch set at THB 199 is recorded in this workspace [W:item:sakura-lunch-set]; no competitor price is saved yet. Approve public search terms or add a competitor record.",
    partialApprovedTh:
      "เทียบกับข้อมูลสาธารณะล่าสุด: Siam Kitchen เสนอเซตมื้อกลางวัน 179 บาท (ถูกกว่าชุด 199 บาทของ Sakura House อยู่ 20 บาท) ใช้ได้จันทร์–ศุกร์ ก่อน 13:00 น. ตามประกาศเมื่อ 2026-11-19",
    partialApprovedEn:
      "Compared with public listings: Siam Kitchen lists a THB 179 weekday lunch set (THB 20 less than Sakura House's THB 199 set), valid Monday–Friday before 13:00 as published on 2026-11-19.",
    partialDeclinedTh:
      "คงเฉพาะข้อมูลของ Sakura House ราคา 199 บาทไว้ตามเดิม โดยยังไม่ค้นหาหรือเดาราคาของคู่แข่งเพิ่ม",
    partialDeclinedEn:
      "Keeping only Sakura House's recorded THB 199 set without searching or guessing competitor prices.",
    partialEvidence: {
      id: "W:item:sakura-lunch-set",
      sourceId: "sakura-lunch-set",
      titleTh: "Sakura House ชุดมื้อกลางวัน 199 บาท",
      titleEn: "Sakura House weekday lunch set THB 199",
      collectedAt: "2026-11-27",
      url: "/live/items",
    },
  },
  focus: {
    permissionTh: "ในพื้นที่ทำงานยังไม่มีรายการที่ใช้ยืนยันคำตอบนี้ ต้องการให้ค้นหาข้อมูลจากภายนอกไหมครับ",
    permissionEn:
      "I could not find a collected record in this workspace to answer this. Would you like me to search external sources?",
    publicTerms: "Siam Kitchen weekday lunch set price",
    approvalTicket: "demo.mock",
    declineTh:
      "ขออภัยค่ะ ฉันยังไม่มีรายการในพื้นที่ทำงานที่ใช้ตอบคำถามนี้ จึงจะไม่เดาเอาเอง — ให้ค้นหาข้อมูลจากภายนอก หรือปรับคำถามให้เฉพาะเจาะจงขึ้นได้ค่ะ",
    declineEn:
      "I'm sorry, I don't have a collected record in this workspace that answers this, so I won't guess. Let me search external sources or make the question more specific.",
  },
  offers: [
    {
      id: "siam-kitchen-weekday",
      shop: "Siam Kitchen",
      price: "THB 179",
      termsTh: "เซตมื้อกลางวัน จันทร์–ศุกร์ ก่อน 13:00 น. ไม่รวมวันหยุดนักขัตฤกษ์",
      termsEn: "Weekday lunch set, Monday–Friday before 13:00, public holidays excluded",
      validFrom: "2026-11-24",
      validUntil: "2026-11-30",
      source: {
        domain: "news.example",
        url: "https://news.example/siam-kitchen-lunch-promo",
        publishedAt: "2026-11-19",
        checkedAt: "2026-11-28",
      },
    },
    {
      id: "bangkok-bites-buffet",
      shop: "Bangkok Bites",
      price: "THB 219",
      termsTh: "บุฟเฟต์มื้อกลางวัน ห้ามใช้ร่วมกับโปรโมชันอื่น",
      termsEn: "Buffet-style lunch; cannot be combined with other promotions",
      validFrom: "2026-11-20",
      validUntil: "2026-12-05",
      source: {
        domain: "bangkokbites.example",
        url: "https://bangkokbites.example/lunch",
        publishedAt: "2026-11-21",
        checkedAt: "2026-11-28",
      },
    },
  ],
  correctionOffer: {
    id: "siam-kitchen-asok-next-week",
    shop: "Siam Kitchen",
    branch: "Asok",
    price: "THB 189",
    termsTh: "สาขาอโศก เซตมื้อกลางวัน จันทร์–ศุกร์ 1–7 ธ.ค. 2026",
    termsEn: "Asok branch weekday lunch set, Monday–Friday, 1–7 Dec 2026",
    validFrom: "2026-12-01",
    validUntil: "2026-12-07",
    source: {
      domain: "news.example",
      url: "https://news.example/siam-kitchen-asok-weekday",
      publishedAt: "2026-11-26",
      checkedAt: "2026-11-28",
    },
  },
  expiredOffer: {
    id: "siam-kitchen-expired",
    shop: "Siam Kitchen",
    price: "THB 149",
    termsTh: "โปรเปิดร้าน จำกัดถึง 22 พ.ย. 2026",
    termsEn: "Opening promotion, ended 22 Nov 2026",
    validFrom: "2026-11-10",
    validUntil: "2026-11-22",
    source: {
      domain: "news.example",
      url: "https://news.example/siam-kitchen-opening",
      publishedAt: "2026-11-09",
      checkedAt: "2026-11-28",
    },
  },
  webSample: {
    query: "Bangkok weekday lunch trends this week",
    sources: [
      {
        titleTh: "รายงานเทรนด์มื้อกลางวันในออฟฟิศกรุงเทพฯ",
        titleEn: "Bangkok office lunch trend report",
        domain: "bangkokpost.example",
        url: "https://bangkokpost.example/lunch-trends",
        publishedAt: "2026-11-26",
        checkedAt: "2026-11-28",
      },
      {
        titleTh: "สำรวจเมนูมื้อกลางวันยอดนิยมของคนทำงาน",
        titleEn: "Popular weekday lunch menus for office workers",
        domain: "fooddesk.example",
        url: "https://fooddesk.example/office-lunch",
        publishedAt: "2026-11-25",
        checkedAt: "2026-11-28",
      },
    ],
    answerTh:
      "จากแหล่งสาธารณะที่ค้นได้: รายงานกล่าวถึงเมนูชุดมื้อกลางวันราคา 150–250 บาทที่คนทำงานเลือกบ่อย และร้านใกล้สำนักงานที่เปิดก่อนเที่ยง — ตรวจวันและเงื่อนไขในแต่ละแหล่งก่อนใช้",
    answerEn:
      "From the public sources found: the reports describe weekday lunch sets around THB 150–250 that office workers order often, plus nearby shops open before noon. Check each source for dates and terms before using it.",
  },
  caption: {
    th: "มื้อกลางวันครบชุดที่ Sakura House — ข้าว 1 จาน เมนูหลัก 1 อย่าง และชาเย็น ในราคา 199 บาท พร้อมเสิร์ฟก่อนเที่ยง วันจันทร์ถึงศุกร์เท่านั้น",
    en: "A complete lunch at Sakura House — rice, one main, and iced tea for THB 199, ready before noon, Monday to Friday only.",
  },
  shortCaption: {
    th: "มื้อกลางวัน Sakura House 199 บาท พร้อมก่อนเที่ยง จันทร์–ศุกร์",
    en: "Sakura House lunch for THB 199, ready by noon, Monday–Friday.",
  },
  searchFailure: {
    detailTh: "ค้นเว็บไม่สำเร็จในรอบนี้ — รายการที่เก็บไว้ยังอ่านได้ครบ",
    detailEn: "The web search failed this time — collected records are still available.",
  },
  outage: {
    detailTh: "ผู้ให้บริการ AI ไม่พร้อมใช้งานชั่วคราว — คำถามของคุณยังอยู่ กดลองใหม่ได้",
    detailEn: "The AI provider is temporarily unavailable — your question is kept, retry anytime.",
  },
  starterChips: [
    {
      id: "data",
      textTh: "ตอนนี้เก็บข้อมูลดิบอะไรไว้บ้าง",
      textEn: "What raw data have we collected?",
      promptTh: "ตอนนี้เก็บข้อมูลดิบอะไรไว้บ้าง",
      promptEn: "What raw data have we collected?",
    },
    {
      id: "promo",
      textTh: "มีโปรกลางวันไหนน่าสนใจสัปดาห์นี้",
      textEn: "Any lunch promotion worth matching this week?",
      promptTh: "มีโปรกลางวันไหนน่าสนใจสัปดาห์นี้",
      promptEn: "Any lunch promotion worth matching this week?",
    },
    {
      id: "caption",
      textTh: "ร่างแคปชันโปรกลางวันให้หน่อย",
      textEn: "Draft a lunch promotion caption",
      promptTh: "ร่างแคปชันโปรกลางวันให้หน่อย",
      promptEn: "Draft a lunch promotion caption",
    },
    {
      id: "knowledge",
      textTh: "เปรียบเทียบราคามื้อกลางวันจากรายการที่เก็บไว้",
      textEn: "Compare collected lunch prices",
      promptTh: "เปรียบเทียบราคามื้อกลางวันของ Siam Kitchen กับ Bangkok Bites",
      promptEn: "Compare Siam Kitchen and Bangkok Bites lunch prices",
    },
  ],
  actions: [
    {
      labelTh: "เปิดรายการที่เก็บไว้",
      labelEn: "Open collected records",
      href: "/live/items",
    },
    {
      labelTh: "เปิดข้อมูลธุรกิจ",
      labelEn: "Open business profile",
      href: "/live/settings?section=business#business-profile",
    },
  ],
  handoffSample: {
    th: {
      reason: "explicit_agent_request",
      summaryLines: [
        "1) ประเด็นล่าสุด: ผู้ใช้งานขอส่งต่อเจ้าหน้าที่เพื่อช่วยตรวจสอบสิทธิ์และพื้นที่ทำงาน",
        "2) สาเหตุส่งต่อ: ผู้ใช้งานขอติดต่อเจ้าหน้าที่โดยตรง",
        "3) แนวทางถัดไป: คัดลอกสรุปนี้ส่งให้ทีมงานทางช่องทางติดต่อเพื่อช่วยตรวจสอบสิทธิ์และพื้นที่ทำงาน",
      ],
      supportLabelTh: "เปิดตั้งค่าพื้นที่ทำงาน",
      supportLabelEn: "Open workspace settings",
      supportUrl: "/live/settings",
    },
    en: {
      reason: "explicit_agent_request",
      summaryLines: [
        "1) User inquiry: Requested priority specialist help for workspace and source setup",
        "2) Escalation trigger: Direct human specialist request",
        "3) Next action: Copy and share this summary with support to review your workspace access",
      ],
      supportLabelTh: "เปิดตั้งค่าพื้นที่ทำงาน",
      supportLabelEn: "Open workspace settings",
      supportUrl: "/live/settings",
    },
  },
};
