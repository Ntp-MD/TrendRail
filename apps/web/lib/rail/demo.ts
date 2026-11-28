import { resolveStaticInquiry } from "@/lib/rail/cache";
import {
  detectMessageLanguage,
  type RailChatEvent,
  type RailHandoffPayload,
} from "@/lib/rail/contracts";
import { MOCK_RAIL_CHAT, type RailPreviewFixture } from "@/lib/rail/preview";
import { productKnowledgeReply } from "@/lib/rail/product-knowledge";
import {
  isRailNavigationQuestion,
  type RailDestination,
  railBreadcrumb,
  railHref,
  railMatchDestination,
} from "@/lib/rail/product-map";

export type DemoScenario =
  | "normal"
  | "slow"
  | "search_error"
  | "outage"
  | "expired"
  | "escalation";
export type DemoMode = "guest" | "member";
export type DemoWorkspace = "a" | "b";

export type DemoStep = { delayMs: number; event: RailChatEvent };

function pick(lang: "th" | "en", th: string, en: string): string {
  return lang === "th" ? th : en;
}

function sourceCards(offers: RailPreviewFixture["offers"]) {
  return offers.map((offer) => ({
    title: `${offer.shop} — ${offer.price}`,
    url: offer.source.url,
    domain: offer.source.domain,
    published: offer.source.publishedAt,
    checkedAt: offer.source.checkedAt,
  }));
}

function navText(dest: RailDestination, lang: "th" | "en"): string {
  const trail = railBreadcrumb(dest.id, lang).join(" → ");
  return lang === "th"
    ? `เปิด${trail}ได้ที่ ${railHref(dest)} — หน้านี้เป็นแบบอ่านรายการ ไม่มีการบันทึกข้อมูล`
    : `Open ${trail} at ${railHref(dest)}. The page opens without changing any data.`;
}

function navAction(dest: RailDestination): RailChatEvent {
  return {
    type: "actions",
    actions: [
      {
        kind: "link",
        labelTh: `เปิด ${dest.labelTh}`,
        labelEn: `Open ${dest.labelEn}`,
        href: railHref(dest),
      },
    ],
  };
}

const PRIVATE_RECORDS =
  /(\b(my|our|we|i|me)\b[\s\S]*\b(records?|data|items?|sources?|profile|competitors?)\b)|(\b(saved|collected)\b)|ของเรา|ที่บันทึก|ข้อมูลดิบ|รายการที่เก็บ|โปรไฟล์|คู่แข่ง/i;
const GOAL_PREDICTION =
  /\b(goals?|targets?|predict|prediction|forecast|projected|will .{0,40}(grow|rise|fall|drop|increase|decrease)|met|achieve|reach)\b|เป้าหมาย|คาดการณ์|พยากรณ์|คาดว่า|จะ(ขึ้น|ลง|โต|เพิ่ม|ลด)|บรรลุ/i;
const DATA = /data|records?|collected|items?|sources?|ข้อมูลดิบ|รายการที่เก็บ|เก็บอะไร|แหล่งข่าว/i;
const UNKNOWN = /unknown|missing|evidence|ไม่ทราบ|ขาด|หลักฐาน/i;
const SIGN_IN = /sign in|log in|login|เข้าสู่ระบบ/i;
const CORRECTION = /asok|อโศก|next week|สัปดาห์หน้า|สาขา|branch/i;
const ESCALATION_RE =
  /\b(locked out|account suspended|cannot log in|can't sign in|billing dispute|furious|worst|terrible|human agent|live agent|real person|speak to (a )?(human|agent|manager|specialist)|talk to (a )?(human|specialist)|transfer me)\b|เข้าบัญชีไม่ได้|สิทธิ์หาย|แย่มาก|คุยกับคน|คุยกับเจ้าหน้าที่|ติดต่อเจ้าหน้าที่|ส่งต่อ/i;
const HESITATION_RE =
  /\b(let me think|think about it|maybe later|not sure yet|decide later)\b|ขอคิดดูก่อน|ยังไม่แน่ใจ|ดูอีกที/i;
const PROMO =
  /promotion|promo|offer|deal|lunch|price|this week|competitor|โปร|ราคา|มื้อกลางวัน|สัปดาห์นี้|คู่แข่ง/i;
const WRITING =
  /caption|copy|post|draft|write|shorter|translate|แคปชัน|เขียน|ร่าง|โพสต์|ข้อความ|ย่อ|แปล/i;
const GREETING = /^(hi|hello|hey|สวัสดี|ดีครับ|ดีค่ะ|หวัดดี)\b/i;

function buildDemoHandoff(
  data: RailPreviewFixture,
  lang: "th" | "en",
  message: string,
): RailHandoffPayload {
  const sample = lang === "th" ? data.handoffSample.th : data.handoffSample.en;
  const line1 =
    lang === "th"
      ? `1) ประเด็นล่าสุด: ${message.slice(0, 120)}`
      : `1) User inquiry: ${message.slice(0, 120)}`;
  return {
    ...sample,
    summaryLines: [line1, sample.summaryLines[1], sample.summaryLines[2]],
  };
}

/**
 * Deterministic fixture conversation: the same events the production stream emits,
 * so the panel's rendering, retry, stop, cache, handoff, and draft states are
 * reviewable offline without Supabase or LLM calls.
 */
export function demoReply(input: {
  message: string;
  mode: DemoMode;
  scenario: DemoScenario;
  workspace: DemoWorkspace;
  pathname: string;
  uiLang: "th" | "en";
  web?: boolean;
  data?: RailPreviewFixture;
}): DemoStep[] {
  const data = input.data ?? MOCK_RAIL_CHAT;
  const lang = detectMessageLanguage(input.message) ?? input.uiLang;
  const records =
    input.workspace === "b"
      ? {
          name: data.secondWorkspace.name,
          items: data.secondWorkspace.records.items,
          archive: 0,
          ads: 0,
          sources: data.secondWorkspace.records.sources,
          latest: [],
          sourceTh: `รายการที่เก็บ · ${data.secondWorkspace.name}`,
          sourceEn: `Collected records · ${data.secondWorkspace.name}`,
        }
      : {
          name: data.workspace.name,
          items: data.records.items,
          archive: data.records.archive,
          ads: data.records.ads,
          sources: data.records.sources,
          latest: data.records.latest,
          sourceTh: data.workspace.recordsSourceTh,
          sourceEn: data.workspace.recordsSourceEn,
        };

  const dataCard = (): RailChatEvent => ({
    type: "workspace_card",
    card: {
      kind: "items",
      titleTh: "ข้อมูลดิบที่เก็บไว้",
      titleEn: "Collected raw data",
      bodyTh: `${records.items} รายการใช้งาน · คลัง ${records.archive} · โฆษณา ${records.ads} · แหล่งข่าว ${records.sources}${
        records.latest[0] ? ` — ล่าสุด: ${records.latest[0].titleTh}` : ""
      }`,
      bodyEn: `Collected raw data: ${records.items} active records · ${records.archive} archived · ${records.ads} ads · ${records.sources} sources${
        records.latest[0] ? ` — latest: ${records.latest[0].titleEn}` : ""
      }`,
      href: data.workspace.itemsHref,
      sourceTh: records.sourceTh,
      sourceEn: records.sourceEn,
    },
  });
  const dataActions = (): RailChatEvent => ({
    type: "actions",
    actions: [
      {
        kind: "link",
        labelTh: "เปิดรายการที่เก็บไว้",
        labelEn: "Open collected records",
        href: data.workspace.itemsHref,
      },
      {
        kind: "follow_up",
        labelTh: "มีแหล่งข่าวอะไรบ้าง",
        labelEn: "Which sources are connected?",
        promptTh: "ตอนนี้มีแหล่งข่าวอะไรเชื่อมต่ออยู่บ้าง",
        promptEn: "Which sources are connected right now?",
      },
    ],
  });
  const guestActions = (): RailChatEvent => ({
    type: "actions",
    actions: [
      {
        kind: "sign_in",
        labelTh: "เข้าสู่ระบบเพื่อดูรายการที่เก็บไว้",
        labelEn: "Sign in to inspect collected records",
        href: data.workspace.itemsHref,
      },
    ],
  });
  const boundaryReply = (): DemoStep[] => [
    {
      delayMs: 200,
      event: {
        type: "delta",
        text: pick(
          lang,
          `ฉันตอบจากข้อมูลดิบที่เก็บไว้เท่านั้น — ไม่มีการตั้งเป้าหมาย วิเคราะห์ผล หรือพยากรณ์แนวโน้ม ดูรายการที่เก็บไว้ได้ที่ ${data.workspace.itemsHref}`,
          `I answer only from collected raw data — no goals, outcome analysis, or trend predictions. You can inspect the collected records at ${data.workspace.itemsHref}`,
        ),
      },
    },
    {
      delayMs: 100,
      event:
        input.mode === "member"
          ? {
              type: "actions",
              actions: [
                {
                  kind: "link",
                  labelTh: "เปิดรายการที่เก็บไว้",
                  labelEn: "Open collected records",
                  href: data.workspace.itemsHref,
                },
              ],
            }
          : guestActions(),
    },
    { delayMs: 50, event: { type: "done" } },
  ];

  if (SIGN_IN.test(input.message)) {
    if (input.mode === "guest") {
      return [
        {
          delayMs: 200,
          event: {
            type: "delta",
            text: pick(
              lang,
              "เข้าสู่ระบบได้จากปุ่มด้านขวาบนของหน้า หรือใช้ลิงก์นี้เพื่อกลับมาที่เดิมหลังเข้าสู่ระบบ",
              "Use the sign-in control at the top right, or this link to return here after signing in.",
            ),
          },
        },
        {
          delayMs: 100,
          event: {
            type: "actions",
            actions: [
              {
                kind: "sign_in",
                labelTh: "เข้าสู่ระบบ (ตัวอย่าง)",
                labelEn: "Sign in (demo)",
                href: data.workspace.itemsHref,
              },
            ],
          },
        },
        { delayMs: 50, event: { type: "done" } },
      ];
    }
    return [
      {
        delayMs: 150,
        event: {
          type: "delta",
          text: pick(
            lang,
            "คุณเข้าสู่ระบบอยู่แล้ว — ฉันจึงอ่านรายการที่เก็บไว้ในพื้นที่ทำงานได้",
            "You are already signed in, so I can read collected records from your workspace.",
          ),
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (GOAL_PREDICTION.test(input.message)) return boundaryReply();

  if (input.scenario === "escalation" || ESCALATION_RE.test(input.message)) {
    const handoff = buildDemoHandoff(data, lang, input.message);
    return [
      {
        delayMs: 160,
        event: {
          type: "status",
          phase: "escalating",
          textTh: "กำลังสรุปเคสและส่งต่อเจ้าหน้าที่",
          textEn: "Preparing 3-line specialist handoff",
        },
      },
      { delayMs: 220, event: { type: "handoff", handoff } },
      {
        delayMs: 180,
        event: {
          type: "delta",
          text: pick(
            lang,
            `ฉันเข้าใจความกังวลของคุณและส่งต่อเรื่องนี้พร้อมสรุป 3 บรรทัดให้เจ้าหน้าที่แล้วค่ะ (#${handoff.ticketId}) 🙏\n• ทีมงานจะตรวจสอบและติดต่อกลับภายใน 15 นาทีในเวลาทำการ (จันทร์–เสาร์ 09:00–19:00 น.)\n• ข้อมูลสำคัญทั้งหมดแนบไว้ด้านล่างแล้ว ไม่ต้องอธิบายซ้ำ\nระหว่างรอ ต้องการเปิดตั้งค่าพื้นที่ทำงาน หรือดูเวลาทำการเจ้าหน้าที่ไหมคะ?`,
            `I understand how frustrating this is, and I've handed your case to a specialist with a 3-line summary (#${handoff.ticketId}). 🙏\n• Our team will respond with a concrete fix within 15 minutes during support hours (Mon–Sat, 09:00–19:00 ICT).\n• Everything is attached below so you won't need to repeat yourself.\nWould you like to open workspace settings or check support hours while they review?`,
          ),
        },
      },
      {
        delayMs: 80,
        event: {
          type: "actions",
          actions: [
            {
              kind: "follow_up",
              labelTh: "ดูเวลาทำการเจ้าหน้าที่",
              labelEn: "Check support hours",
              promptTh: "เวลาทำการเจ้าหน้าที่เปิดกี่โมง",
              promptEn: "What are your support hours?",
            },
            {
              kind: "link",
              labelTh: "เปิดตั้งค่าพื้นที่ทำงาน",
              labelEn: "Open workspace settings",
              href: "/live/settings",
            },
          ],
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (HESITATION_RE.test(input.message)) {
    return [
      {
        delayMs: 150,
        event: {
          type: "delta",
          text: pick(
            lang,
            "เข้าใจเลยค่ะ ใช้เวลาพิจารณาได้เต็มที่เลยนะคะ 😊\n• หากมีข้อสงสัยเรื่องการเชื่อมต่อแหล่งข่าว วิธีส่งออก CSV หรือการแชร์ลิงก์ให้ลูกค้า ถามเพิ่มได้ทันทีค่ะ\n• คุณยังสามารถลองถามจากตัวอย่างข้อมูลดิบก่อนตัดสินใจใช้งานจริงได้ด้วย\nตอนนี้มีจุดไหนเกี่ยวกับช่องทางข้อมูลหรือการแชร์ที่อยากให้ช่วยอธิบายเพิ่มไหมคะ?",
            "Understood! Take all the time you need. 😊\n• If anything feels unclear around source setup, CSV exports, or client share links, I can clarify it in seconds.\n• We can also walk through a sample workflow before you set anything up.\nIs there any detail on data sources or sharing I can clarify right now?",
          ),
        },
      },
      {
        delayMs: 80,
        event: {
          type: "actions",
          actions: [
            {
              kind: "follow_up",
              labelTh: "ดูช่องทางที่รองรับ",
              labelEn: "Check supported sources",
              promptTh: "TrendRail รองรับช่องทางและแหล่งข่าวไหนบ้าง",
              promptEn: "Which platforms and sources does TrendRail support?",
            },
            {
              kind: "follow_up",
              labelTh: "ดูวิธีแชร์และส่งออก",
              labelEn: "Check sharing & exports",
              promptTh: "วิธีแชร์ให้ลูกค้าและส่งออก CSV ทำอย่างไร",
              promptEn: "How do I share links or export CSV?",
            },
          ],
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (!WRITING.test(input.message)) {
    const staticHit = resolveStaticInquiry(input.message, lang);
    if (staticHit) {
      return [
        {
          delayMs: 40,
          event: { type: "cache_hit", key: staticHit.cacheKey, category: staticHit.category },
        },
        { delayMs: 60, event: { type: "delta", text: staticHit.text } },
        { delayMs: 60, event: { type: "actions", actions: staticHit.actions } },
        { delayMs: 30, event: { type: "done" } },
      ];
    }
  }

  const product = productKnowledgeReply(input.message, lang);
  if (product && !WRITING.test(input.message)) {
    return [
      { delayMs: 150, event: { type: "delta", text: product.text } },
      {
        delayMs: 100,
        event: {
          type: "actions",
          actions: [
            {
              kind: "link",
              labelTh: "เปิดหน้าที่เกี่ยวข้อง",
              labelEn: "Open the related page",
              href: product.href,
            },
          ],
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (
    input.mode === "guest" &&
    (PRIVATE_RECORDS.test(input.message) || DATA.test(input.message) || UNKNOWN.test(input.message))
  ) {
    return [
      {
        delayMs: 200,
        event: {
          type: "delta",
          text: pick(
            lang,
            `เข้าสู่ระบบเพื่อดูข้อมูลดิบที่เก็บไว้ — หลังเข้าสู่ระบบ ฉันจะเปิดรายการที่เก็บไว้ที่ ${data.workspace.itemsHref}`,
            `Sign in to see collected raw data. After sign-in I will open your collected records at ${data.workspace.itemsHref}.`,
          ),
        },
      },
      { delayMs: 100, event: guestActions() },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (UNKNOWN.test(input.message)) {
    return [
      {
        delayMs: 200,
        event: {
          type: "status",
          phase: "reading_workspace",
          textTh: "กำลังอ่านข้อมูลที่เก็บไว้",
          textEn: "Reading collected records",
        },
      },
      { delayMs: 250, event: dataCard() },
      {
        delayMs: 250,
        event: {
          type: "delta",
          text: pick(
            lang,
            "จากข้อมูลดิบที่มีอยู่: พบเฉพาะประกาศและรายการที่เก็บไว้ ไม่มียอดขายจริงหรือช่วงเวลาวัดผล จึงตอบได้เท่าที่ข้อมูลปรากฏและระบุส่วนที่ยังไม่มี",
            "From the stored raw data: only collected items and announcements are available. There is no measured sales data or period, so I can report only what the records show and name what is missing.",
          ),
        },
      },
      { delayMs: 100, event: dataActions() },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (DATA.test(input.message)) {
    return [
      {
        delayMs: 200,
        event: {
          type: "status",
          phase: "reading_workspace",
          textTh: "กำลังอ่านข้อมูลที่เก็บไว้",
          textEn: "Reading collected records",
        },
      },
      { delayMs: 250, event: dataCard() },
      {
        delayMs: 250,
        event: {
          type: "delta",
          text: pick(
            lang,
            `ข้อมูลดิบล่าสุด: ${records.latest
              .map((item) => `${item.titleTh} (${item.source}, ${item.collectedAt})`)
              .join("; ")} — ทั้งหมดนี้อ่านต่อได้ที่รายการที่เก็บไว้`,
            `Latest raw records: ${records.latest
              .map((item) => `${item.titleEn} (${item.source}, ${item.collectedAt})`)
              .join("; ")}. Open the collected records to read the rest.`,
          ),
        },
      },
      { delayMs: 100, event: dataActions() },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  const nav = railMatchDestination(input.message);
  if (nav && isRailNavigationQuestion(input.message) && !WRITING.test(input.message)) {
    return [
      { delayMs: 120, event: { type: "delta", text: navText(nav, lang) } },
      { delayMs: 100, event: navAction(nav) },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (WRITING.test(input.message)) {
    const caption = lang === "th" ? data.caption.th : data.caption.en;
    return [
      {
        delayMs: 250,
        event: {
          type: "status",
          phase: "writing",
          textTh: "กำลังร่างข้อความ",
          textEn: "Drafting the copy",
        },
      },
      {
        delayMs: 450,
        event: {
          type: "delta",
          text: pick(
            lang,
            "นี่คือแคปชันมื้อกลางวันที่พร้อมใช้ — ตรวจราคาและเงื่อนไขก่อนเผยแพร่:",
            "Here is a ready-to-use lunch caption — check the price and terms before publishing:",
          ),
        },
      },
      {
        delayMs: 250,
        event: {
          type: "draft",
          text: caption,
          titleTh: "ข้อความที่ร่างให้",
          titleEn: "Drafted copy",
        },
      },
      {
        delayMs: 100,
        event: {
          type: "actions",
          actions: [
            {
              kind: "follow_up",
              labelTh: "ทำโทนกันเองกว่านี้",
              labelEn: "Make it more casual",
              promptTh: "เขียนแคปชันนี้อีกครั้งแบบกันเองกว่านี้",
              promptEn: "Rewrite this caption in a more casual tone",
            },
            {
              kind: "follow_up",
              labelTh: "เพิ่มวันและเงื่อนไข",
              labelEn: "Add dates and terms",
              promptTh: "เพิ่มวันและเงื่อนไขการใช้โปรในแคปชันนี้",
              promptEn: "Add the validity days and terms to this caption",
            },
          ],
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (CORRECTION.test(input.message)) {
    if (input.mode === "guest") {
      return [
        {
          delayMs: 200,
          event: {
            type: "delta",
            text: pick(
              lang,
              "เข้าสู่ระบบเพื่อดูรายการที่เก็บไว้ซึ่งตรงสาขาและสัปดาห์ที่แก้ไข",
              "Sign in to inspect collected records matching the corrected branch and week.",
            ),
          },
        },
        { delayMs: 100, event: guestActions() },
        { delayMs: 50, event: { type: "done" } },
      ];
    }
    const offer = data.correctionOffer;
    return [
      {
        delayMs: 300,
        event: { type: "web_sources", sources: sourceCards([offer]) },
      },
      {
        delayMs: 250,
        event: {
          type: "delta",
          text: pick(
            lang,
            `ปรับเป็นสาขา${offer.branch} สัปดาห์หน้าแล้ว: ${offer.shop} ${offer.price} (${offer.termsTh}) ใช้ได้ถึง ${offer.validUntil} และอ้างอิงประกาศเมื่อ ${offer.source.publishedAt} — มีเพียงข้อเสนอนี้ที่ตรงทั้งสาขาและช่วงเวลา`,
            `Updated to the ${offer.branch} branch next week: ${offer.shop} ${offer.price} (${offer.termsEn}), valid to ${offer.validUntil} and published on ${offer.source.publishedAt}. This is the only offer matching both the branch and the period.`,
          ),
        },
      },
      { delayMs: 100, event: dataActions() },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (PROMO.test(input.message)) {
    const member = input.mode === "member";
    const steps: DemoStep[] = member
      ? [
          {
            delayMs: 200,
            event: {
              type: "status",
              phase: "reading_workspace",
              textTh: "กำลังอ่านรายการที่เก็บไว้",
              textEn: "Reading collected records",
            },
          },
          { delayMs: 250, event: dataCard() },
        ]
      : [];
    steps.push({
      delayMs: 100,
      event: {
        type: "status",
        phase: "searching_web",
        textTh: "กำลังค้นหาเว็บ",
        textEn: "Searching the web",
      },
    });

    if (input.scenario === "outage") {
      steps.push({
        delayMs: 900,
        event: {
          type: "error",
          code: "provider_outage",
          detailTh: data.outage.detailTh,
          detailEn: data.outage.detailEn,
        },
      });
      steps.push({ delayMs: 50, event: { type: "done" } });
      return steps;
    }

    if (input.scenario === "search_error") {
      steps.push({ delayMs: 650, event: { type: "web_sources", sources: [], failed: true } });
      steps.push({
        delayMs: 250,
        event: {
          type: "delta",
          text: pick(
            lang,
            member
              ? `ค้นเว็บไม่สำเร็จในรอบนี้ — แต่รายการที่เก็บไว้ยังอ่านได้ ${records.items} รายการ และกดลองใหม่ได้โดยไม่ต้องพิมพ์คำถามซ้ำ`
              : "ค้นเว็บไม่สำเร็จในรอบนี้ — กดลองใหม่ได้โดยไม่ต้องพิมพ์คำถามซ้ำ",
            member
              ? `The web search failed this time, but ${records.items} collected records are still available. Retry without retyping.`
              : "The web search failed this time. Retry without retyping.",
          ),
        },
      });
      steps.push({ delayMs: 100, event: member ? dataActions() : guestActions() });
      steps.push({
        delayMs: 50,
        event: {
          type: "error",
          code: "search_failed",
          detailTh: data.searchFailure.detailTh,
          detailEn: data.searchFailure.detailEn,
        },
      });
      steps.push({ delayMs: 50, event: { type: "done" } });
      return steps;
    }

    const slow = input.scenario === "slow";
    steps.push({
      delayMs: slow ? 6500 : 700,
      event:
        input.scenario === "expired"
          ? { type: "web_sources", sources: sourceCards([data.expiredOffer]) }
          : { type: "web_sources", sources: sourceCards(data.offers) },
    });

    if (input.scenario === "expired") {
      steps.push({
        delayMs: 250,
        event: {
          type: "delta",
          text: pick(
            lang,
            `โปร ${data.expiredOffer.shop} ${data.expiredOffer.price} ที่เจอหมดอายุแล้วเมื่อ ${data.expiredOffer.validUntil} จึงยืนยันไม่ได้ว่ายังใช้ได้ในสัปดาห์นี้ — ต้องตรวจหน้าโปรล่าสุดของร้านอีกครั้ง`,
            `The ${data.expiredOffer.shop} ${data.expiredOffer.price} offer ended on ${data.expiredOffer.validUntil}, so I cannot confirm it is still available this week. Check the shop's current promotion page.`,
          ),
        },
      });
    } else {
      const first = data.offers[0];
      steps.push({
        delayMs: 250,
        event: {
          type: "delta",
          text: pick(
            lang,
            member
              ? `ข้อมูลสาธารณะล่าสุด: ${first.shop} ${first.price} (${first.termsTh}) ใช้ได้ถึง ${first.validUntil} ตามประกาศเมื่อ ${first.source.publishedAt} — รายการที่เก็บไว้ของเรายังไม่มียอดขายจริง จึงรายงานได้เฉพาะข้อเสนอที่ประกาศไว้`
              : `ข้อเสนอสาธารณะที่ชัดที่สุดคือ ${first.shop} ${first.price} (${first.termsTh}) ใช้ได้ถึง ${first.validUntil} ตามประกาศเมื่อ ${first.source.publishedAt} — เข้าสู่ระบบเพื่อดูรายการที่เก็บไว้`,
            member
              ? `Latest public data: ${first.shop} at ${first.price} (${first.termsEn}), valid to ${first.validUntil} as published on ${first.source.publishedAt}. Our collected records contain no measured sales data, so I report only the announced offer.`
              : `The clearest public offer is ${first.shop} at ${first.price} (${first.termsEn}), valid to ${first.validUntil} as published on ${first.source.publishedAt}. Sign in to inspect collected records.`,
          ),
        },
      });
    }
    steps.push({ delayMs: 100, event: member ? dataActions() : guestActions() });
    steps.push({ delayMs: 50, event: { type: "done" } });
    return steps;
  }

  if (GREETING.test(input.message)) {
    return [
      {
        delayMs: 200,
        event: {
          type: "delta",
          text: pick(
            lang,
            "สวัสดีค่ะ ฉันคือ Raily ผู้ช่วย AI ของ TrendRail — ตอบจากข้อมูลที่เก็บไว้และแหล่งเว็บที่อ้างอิงได้ ไม่พยากรณ์ผลลัพธ์",
            "Hi, I'm Raily, TrendRail's AI assistant. I answer from collected records and cited public sources, without predicting outcomes.",
          ),
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (input.scenario === "outage") {
    return [
      {
        delayMs: 200,
        event: {
          type: "status",
          phase: "thinking",
          textTh: "กำลังเรียบเรียงคำตอบ",
          textEn: "Composing the answer",
        },
      },
      {
        delayMs: 700,
        event: {
          type: "error",
          code: "provider_outage",
          detailTh: data.outage.detailTh,
          detailEn: data.outage.detailEn,
        },
      },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  if (input.web) {
    const sample = data.webSample;
    return [
      {
        delayMs: 200,
        event: {
          type: "status",
          phase: "searching_web",
          textTh: "กำลังค้นหาเว็บ",
          textEn: "Searching the web",
        },
      },
      {
        delayMs: 700,
        event: {
          type: "web_sources",
          sources: sample.sources.map((source) => ({
            title: lang === "th" ? source.titleTh : source.titleEn,
            url: source.url,
            domain: source.domain,
            published: source.publishedAt,
            checkedAt: source.checkedAt,
          })),
        },
      },
      {
        delayMs: 250,
        event: {
          type: "delta",
          text: lang === "th" ? sample.answerTh : sample.answerEn,
        },
      },
      { delayMs: 100, event: input.mode === "member" ? dataActions() : guestActions() },
      { delayMs: 50, event: { type: "done" } },
    ];
  }

  return [
    {
      delayMs: 250,
      event: {
        type: "status",
        phase: "thinking",
        textTh: "กำลังเรียบเรียงคำตอบ",
        textEn: "Composing the answer",
      },
    },
    {
      delayMs: 500,
      event: {
        type: "delta",
        text: pick(
          lang,
          "TrendRail รวม YouTube, Google News, TikTok, Facebook Ads และ TikTok Ads ไว้ในคอนโซลเดียว ใช้ดูเทรนด์ ร่างคอนเทนต์ วางแผนรายสัปดาห์ และติดตามข้อมูลคู่แข่ง — ฉันรายงานเฉพาะข้อมูลดิบและแหล่งอ้างอิง ไม่พยากรณ์ผลลัพธ์",
          "TrendRail brings YouTube, Google News, TikTok, Facebook Ads, and TikTok Ads into one console for trends, content drafts, weekly planning, and competitor records. I report only stored data and cited sources, never predictions.",
        ),
      },
    },
    { delayMs: 50, event: input.mode === "member" ? dataActions() : guestActions() },
    { delayMs: 50, event: { type: "done" } },
  ];
}
