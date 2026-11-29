import { MOCK_MARKET_BRIEF_RESULT } from "@/lib/mock/previews";
import { MarketBriefPanel } from "./market-brief-panel";

export function MarketBriefPreview({ th }: { th: boolean }) {
  const label = (thai: string, english: string) => (th ? thai : english);
  return (
    <section className="stack">
      <h2>{label("รายงานตลาดตัวอย่าง", "Sample market briefs")}</h2>
      <MarketBriefPanel
        result={MOCK_MARKET_BRIEF_RESULT}
        plannedQuestions={MOCK_MARKET_BRIEF_RESULT.plan.questions}
        th={th}
      />
      <div className="card stack">
        <h3>{label("สถานะตัวอย่างเพิ่มเติม", "More sample states")}</h3>
        <details className="stack">
          <summary>
            {label("โรงแรมไหนกำลังหาบรรจุภัณฑ์แบบเติม?", "Which hotel is looking for refill packaging?")}
          </summary>
          <p>
            {label(
              "โรงแรมเบย์รับตัวอย่างขวดรีฟิลถึง 15 ธันวาคม ผู้ขายควรตรวจขนาดก่อนส่งตัวอย่าง",
              "Bay Hotel accepts refill bottle samples until 15 December. Check the required size before sending a sample.",
            )}
          </p>
          <details>
            <summary>
              {label(
                "ดูประกาศจัดซื้อจำลอง · 28 พ.ย. 2026",
                "Read sample procurement notice · 28 Nov 2026",
              )}
            </summary>
            <blockquote>
              {label(
                "เปิดรับตัวอย่างขวดรีฟิลขนาด 500 มล. ถึงวันที่ 15 ธันวาคม ยังไม่กำหนดจำนวนสั่งซื้อ",
                "Submit a 500 ml refill bottle sample by 15 December. Order volume has yet to be determined.",
              )}
            </blockquote>
          </details>
        </details>
        <details className="stack">
          <summary>
            {label(
              "ร้านชื่อคล้ายกันให้บริการในพื้นที่เราหรือเปล่า?",
              "Does the similarly named service cover our area?",
            )}
          </summary>
          <p>
            {label(
              "ประกาศของสาขาเชียงใหม่ระบุว่ารับนัดเฉพาะในเมือง ยังไม่มีหลักฐานว่าให้บริการที่อโศก",
              "The Chiang Mai branch takes city appointments only. Coverage in Asok is unconfirmed.",
            )}
          </p>
          <details>
            <summary>
              {label("ดูพื้นที่ให้บริการจำลอง · 27 พ.ย. 2026", "Read sample service area · 27 Nov 2026")}
            </summary>
            <blockquote>
              {label(
                "สาขาเชียงใหม่ รับนัดเฉพาะเขตอำเภอเมืองเชียงใหม่",
                "Chiang Mai branch. Appointments available in Mueang Chiang Mai district only.",
              )}
            </blockquote>
          </details>
        </details>
        <details className="stack">
          <summary>{label("ยังไม่มีข้อมูลธุรกิจ", "No business profile yet")}</summary>
          <p>
            {label(
              "ใส่สิ่งที่ขายและลูกค้าเป้าหมายสั้นๆ แล้วสร้างรายงานแรกได้ทันที",
              "Add a short description of what you sell and who buys it, then create the first brief.",
            )}
          </p>
        </details>
        <details className="stack">
          <summary>{label("แหล่งข่าวใช้งานไม่ได้", "A news source is unavailable")}</summary>
          <p>
            {label(
              "ตรวจ Google News ไม่ได้ จึงรายงานเฉพาะแหล่งที่ตรวจสำเร็จ",
              "Google News could not be checked, so the brief reports only the sources that succeeded.",
            )}
          </p>
        </details>
        <details className="stack">
          <summary>{label("กลับมาดูอีกครั้ง", "Return visit")}</summary>
          <p>
            {label(
              "ไม่พบการเปลี่ยนแปลงใหม่จากแหล่งที่ตรวจ",
              "No new change found in the sources checked.",
            )}
          </p>
        </details>
      </div>
    </section>
  );
}
