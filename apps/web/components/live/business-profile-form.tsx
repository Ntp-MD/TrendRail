import { T } from "@/components/i18n/language-provider";
import { SubmitButton } from "@/components/submit-button";
import type { BusinessProfile } from "@/lib/ai/contracts";
import { tr } from "@/lib/i18n";

/**
 * Shared Business Profile (Persona) form loaded from `/live/settings`
 * (`?section=business`) and reused in the Brand Brain Hub persona tab on
 * `/live/knowledge`. The save action is passed in by the server page so the
 * same form posts to `saveBusinessProfileAction` from both routes.
 */
export function BusinessProfileForm({
  lang,
  profile,
  canManage,
  action,
  updatedLabel,
  headingLevel = 2,
}: {
  lang: "th" | "en";
  profile: BusinessProfile | null;
  canManage: boolean;
  action: (formData: FormData) => Promise<void>;
  updatedLabel?: string | null;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const titleId = headingLevel === 3 ? "knowledge-persona-title" : "settings-business-title";
  const businessProfile = profile;
  const businessFilled = [
    businessProfile?.business_name,
    businessProfile?.products,
    businessProfile?.audience,
    businessProfile?.market,
    businessProfile?.goals,
    businessProfile?.competitors,
  ].filter(Boolean).length;

  return (
    <section className="card settings-panel" id="business-profile" aria-labelledby={titleId}>
      <div className="card-head">
        <Heading id={titleId}>
          <T th="ข้อมูลธุรกิจ" />
        </Heading>
        <span className="chart-note">
          {businessProfile ? (
            updatedLabel ? (
              `${tr(lang, "อัปเดตล่าสุด")} ${updatedLabel}`
            ) : (
              <T th="บันทึกแล้ว" />
            )
          ) : (
            <T th="ยังไม่บันทึก" />
          )}
        </span>
      </div>
      <div className="settings-business-progress">
        <label className="chart-note" htmlFor="settings-business-progress">
          <T th="กรอกแล้ว" /> {businessFilled}/6
        </label>
        <progress id="settings-business-progress" max={6} value={businessFilled} />
      </div>
      {!businessProfile ? (
        <p className="account-note">
          <T th="AI จะเก่งขึ้นมากถ้าบอกมันว่าคุณขายอะไร — กรอกข้อมูลธุรกิจไว้ตรงนี้ สักข้อก็พอ" />
        </p>
      ) : null}
      {!canManage ? (
        businessProfile ? (
          <div className="account-grid">
            <div>
              <span className="account-label">
                <T th="ชื่อธุรกิจ" />
              </span>
              <div className="account-value">{businessProfile.business_name || "—"}</div>
            </div>
            <div>
              <span className="account-label">
                <T th="สินค้า/บริการ" />
              </span>
              <div className="account-value">{businessProfile.products || "—"}</div>
            </div>
            <div>
              <span className="account-label">
                <T th="กลุ่มเป้าหมาย" />
              </span>
              <div className="account-value">{businessProfile.audience || "—"}</div>
            </div>
            <div>
              <span className="account-label">
                <T th="ตลาด/พื้นที่ให้บริการ" />
              </span>
              <div className="account-value">{businessProfile.market || "—"}</div>
            </div>
            <div>
              <span className="account-label">
                <T th="เป้าหมาย" />
              </span>
              <div className="account-value">{businessProfile.goals || "—"}</div>
            </div>
          </div>
        ) : (
          <p className="account-note">
            <T th="สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะแก้ไขข้อมูลธุรกิจได้" />
          </p>
        )
      ) : null}
      <form
        action={action}
        className="workspace-form settings-business-form"
        hidden={!canManage}
        aria-describedby="settings-business-policy"
      >
        <label>
          <T th="ชื่อธุรกิจ" />
          <input
            name="business_name"
            maxLength={200}
            placeholder={tr(lang, "เช่น ร้านกาแฟสเปเชียลตี้")}
            defaultValue={businessProfile?.business_name ?? ""}
          />
        </label>
        <label>
          <T th="สินค้า/บริการ" />
          <textarea
            name="products"
            rows={2}
            maxLength={500}
            placeholder={tr(lang, "เช่น ร้านกาแฟสเปเชียลตี้ใจกลางเมือง")}
            defaultValue={businessProfile?.products ?? ""}
          />
        </label>
        <label>
          <T th="กลุ่มเป้าหมาย" />
          <textarea
            name="audience"
            rows={2}
            maxLength={500}
            placeholder={tr(lang, "เช่น ผู้หญิงวัยทำงาน อายุ 25-35 ปี ที่อาศัยในกรุงเทพฯ")}
            defaultValue={businessProfile?.audience ?? ""}
          />
        </label>
        <label>
          <T th="ตลาด/พื้นที่ให้บริการ" />
          <input
            name="market"
            maxLength={200}
            placeholder={tr(lang, "เช่น ประเทศไทย หรือ กรุงเทพฯ และปริมณฑล")}
            defaultValue={businessProfile?.market ?? ""}
          />
        </label>
        <label>
          <T th="เป้าหมาย" />
          <textarea
            name="goals"
            rows={2}
            maxLength={500}
            placeholder={tr(lang, "เช่น เพิ่มลูกค้าประจำและยอดขายช่วงเช้า")}
            defaultValue={businessProfile?.goals ?? ""}
          />
        </label>
        <label>
          <T th="คู่แข่ง (ไม่บังคับ)" />
          <textarea
            name="competitors"
            rows={2}
            maxLength={500}
            placeholder={tr(lang, "เช่น ร้านกาแฟเจ้าดังในย่าน")}
            defaultValue={businessProfile?.competitors ?? ""}
          />
        </label>
        <label>
          <T th="โทนเสียง" />
          <select name="tone" defaultValue={businessProfile?.tone ?? "casual"}>
            <option value="formal">{tr(lang, "ทางการ (Formal)")}</option>
            <option value="casual">{tr(lang, "กันเอง (Casual)")}</option>
            <option value="sales">{tr(lang, "ชวนซื้อ (Sales)")}</option>
            <option value="storytelling">{tr(lang, "เล่าเรื่อง (Storytelling)")}</option>
          </select>
        </label>
        <div className="settings-exclusions">
          <label>
            <T th="หัวข้อที่ยกเว้น (ไม่บังคับ)" />
            <textarea
              name="excluded_topics"
              rows={2}
              maxLength={500}
              aria-describedby="settings-exclusions-help"
              defaultValue={(businessProfile?.excluded_topics ?? []).join(", ")}
            />
          </label>
          <small className="chart-note" id="settings-exclusions-help">
            {tr(
              lang,
              "คั่นด้วยเครื่องหมายจุลภาค เช่น casino, gambling, enterprise software — สัญญาณที่ตรงคำเหล่านี้จะไม่ขึ้น Live Brief",
            )}
          </small>
        </div>
        <SubmitButton pendingTh="กำลังบันทึก…">
          <T th="บันทึกข้อมูลธุรกิจ" />
        </SubmitButton>
      </form>
      <p className="src-detail src-note settings-prose" id="settings-business-policy">
        <T th="ข้อมูลนี้ใช้ประกอบการตอบของ AI และจะถูกส่งไปประมวลผลกับผู้ให้บริการ AI ภายนอก (SenseNova / Google Gemini) เมื่อสร้างสรุป คอนเทนต์ แผน หรือ SWOT" />{" "}
        <T th="กรอกสินค้า/บริการ กลุ่มเป้าหมาย หรือเป้าหมายอย่างน้อยหนึ่งข้อ" />
      </p>
    </section>
  );
}
