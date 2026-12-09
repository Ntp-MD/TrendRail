import type { RailRetrievalScope, RailToolName } from "./knowledge-types";
import { routeRailTurn } from "./retrieval";

export type RailRetrievalPlan = {
  subqueries: string[];
  tools: RailToolName[];
  risk: "low" | "high";
};

function subqueries(message: string): string[] {
  return message
    .split(/\s+(?:and|plus|also|และ|กับ)\s+/iu)
    .map((part) => part.replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/g, "").trim())
    .filter(Boolean)
    .slice(0, 3);
}

export function planRailRetrieval(input: {
  message: string;
  scope: RailRetrievalScope;
  history?: readonly { role: string; content: string }[];
}): RailRetrievalPlan {
  const route = routeRailTurn({ message: input.message, history: input.history ?? [] });
  const queries = subqueries(input.message);
  if (route.kind === "conversation") {
    return { subqueries: queries, tools: [], risk: "low" };
  }
  const effectiveMessage = route.priorUserMessage
    ? `${route.priorUserMessage} ${input.message}`
    : input.message;
  const message = effectiveMessage.toLowerCase();
  const tools = new Set<RailToolName>();
  const privateAllowed =
    input.scope.mode === "member" &&
    Boolean(input.scope.workspaceId) &&
    input.scope.role !== "viewer";

  if (
    privateAllowed &&
    /\b(how many|count|total|sum|average|mean|min|max)\b|มี.{0,24}กี่|กี่(?:รายการ|ชิ้น|อัน|โพสต์|ข่าว|โฆษณา|แหล่ง)|ทั้งหมด|จำนวน|รวม|เฉลี่ย/i.test(
      message,
    )
  ) {
    tools.add("aggregate_workspace_records");
  }
  if (privateAllowed && /\b(compare|versus|vs|difference|differ)\b|เปรียบเทียบ|ต่าง/i.test(message)) {
    tools.add("compare_workspace_records");
  }
  if (
    privateAllowed &&
    /\b(open|read|show)\b.*\b(item|record)\b|เปิดรายการ|อ่านรายการ/i.test(message)
  ) {
    tools.add("get_workspace_record");
  }
  if (
    privateAllowed &&
    /\b(my|our|saved|workspace|records?|items?|data|promotions?|promos?|offers?|deals?|campaigns?|collected|yesterday|this week|last week)\b|ของเรา|ที่บันทึก|รายการ|ข้อมูล|โปรโมชัน|โปรโมชั่น|ข้อเสนอ|ดีล|เมื่อวาน|สัปดาห์นี้|สัปดาห์ที่แล้ว/i.test(
      message,
    )
  ) {
    tools.add("search_workspace_records");
  }
  if (
    privateAllowed &&
    /\b(profile|competitors?|plan|jobs?|queue|analysis|sources?)\b|โปรไฟล์|คู่แข่ง|แผน|คิว|วิเคราะห์|แหล่งข่าว/i.test(
      message,
    )
  ) {
    tools.add("get_workspace_context");
  }
  if (
    /\b(news|latest|current|markets?|prices?|pricing|reviews?|compare|best|recommend)\b|ข่าว|ล่าสุด|ราคา|รีวิว|แนะนำ|ตลาด/i.test(
      message,
    )
  ) {
    tools.add("search_public_web");
  }
  if (/\b(trendrail|feature|how does|what is|explain)\b|trendrail|ฟีเจอร์|อธิบาย/i.test(message)) {
    tools.add("get_product_knowledge");
  }

  const highRisk =
    tools.has("aggregate_workspace_records") ||
    tools.has("compare_workspace_records") ||
    /\b(why|trend|insight|meaning|interpret|recommend|forecast|predict)\b|ทำไม|แนวโน้ม|ตีความ|แนะนำ|พยากรณ์/i.test(
      message,
    );
  return {
    subqueries: queries,
    tools: [...tools].slice(0, 3),
    risk: highRisk ? "high" : "low",
  };
}
