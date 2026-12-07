import type { Metadata } from "next";
import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { getLang } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: "Privacy & Cookies · TrendRail",
    description:
      lang === "th"
        ? "ประกาศความเป็นส่วนตัวและการใช้คุกกี้ของ TrendRail"
        : "TrendRail privacy and cookie notice.",
  };
}

export default async function PrivacyPage() {
  const lang = await getLang();
  const t = (th: string, en: string) => (lang === "th" ? th : en);

  return (
    <main className="legal-shell policy-document" lang={lang}>
      <div className="legal-wrap">
        <header className="legal-top">
          <Link className="legal-brand" href="/" aria-label="TrendRail home">
            <BrandLogo />
          </Link>
          <Link className="legal-back" href="/">
            {t("กลับหน้าแรก", "Back to home")}
          </Link>
        </header>

        <header className="policy-heading">
          <h1 id="policy-title">{t("ประกาศความเป็นส่วนตัวและการใช้คุกกี้", "Privacy & Cookie Notice")}</h1>
          <p className="legal-meta">
            {t("มีผลตั้งแต่ 13 พฤศจิกายน 2026", "Effective 13 November 2026")}
          </p>
        </header>
        <nav className="legal-index" aria-label={t("สารบัญ", "Contents")}>
          <a href="#privacy-1">{t("ผู้ควบคุมข้อมูลส่วนบุคคล", "Data controller")}</a>
          <a href="#privacy-2">{t("ข้อมูลที่เราเก็บ", "Data we collect")}</a>
          <a href="#privacy-3">{t("วัตถุประสงค์และฐานทางกฎหมาย", "Purposes and legal bases")}</a>
          <a href="#privacy-4">{t("การเปิดเผยข้อมูลและผู้ให้บริการ", "Disclosures and processors")}</a>
          <a href="#privacy-5">{t("ระยะเวลาการเก็บรักษา", "Retention")}</a>
          <a href="#privacy-6">{t("คุกกี้และการจัดเก็บในอุปกรณ์", "Cookies and device storage")}</a>
          <a href="#privacy-7">{t("สิทธิของเจ้าของข้อมูล", "Your rights")}</a>
          <a href="#privacy-8">{t("ความปลอดภัย", "Security")}</a>
          <a href="#privacy-9">{t("การเปลี่ยนแปลงประกาศ", "Changes to this notice")}</a>
        </nav>
        <article className="legal-card" aria-labelledby="policy-title">
          <p>
            {t(
              "TrendRail (“เรา”) ให้ความสำคัญกับข้อมูลส่วนบุคคลและปฏิบัติตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) ประกาศนี้อธิบายข้อมูลที่เราเก็บ วัตถุประสงค์ ระยะเวลาเก็บ และสิทธิของเจ้าของข้อมูล",
              "TrendRail (“we”) takes personal data seriously and complies with Thailand’s Personal Data Protection Act B.E. 2562 (PDPA). This notice explains what data we collect, why we collect it, how long we keep it, and your rights as a data subject.",
            )}
          </p>

          <h2 id="privacy-1">{t("1. ผู้ควบคุมข้อมูลส่วนบุคคล", "1. Data controller")}</h2>
          <p>
            {t("TrendRail — เจ้าของและผู้ดูแลระบบ", "TrendRail — owner and system operator")}
            <br />
            {t("อีเมลติดต่อ:", "Contact email:")}{" "}
            <a href="mailto:ntpsrm.md@gmail.com">ntpsrm.md@gmail.com</a>
          </p>

          <h2 id="privacy-2">{t("2. ข้อมูลที่เราเก็บ", "2. Data we collect")}</h2>
          <ul>
            <li>
              {t(
                "อีเมลของเจ้าของบัญชี สำหรับส่ง magic link และยืนยันตัวตน",
                "The account owner’s email address, used to send magic links and verify identity",
              )}
            </li>
            <li>
              {t(
                "อีเมลของผู้ใช้ที่ได้รับเชิญ เมื่อเปิดโหมด invite-only",
                "Email addresses of invited users when invite-only mode is enabled",
              )}
            </li>
            <li>
              {t(
                "ข้อมูลเซสชันการเข้าสู่ระบบและคุกกี้ที่จำเป็นต่อความปลอดภัย",
                "Sign-in session data and cookies required for security",
              )}
            </li>
            <li>
              {t(
                "ข้อมูลทางเทคนิค เช่น IP address, เวลาเข้าใช้งาน และ log ของผู้ให้บริการโฮสติ้ง",
                "Technical data such as IP address, access time, and hosting provider logs",
              )}
            </li>
            <li>
              {t(
                "เนื้อหาที่เก็บในแดชบอร์ด เช่น keyword, URL, ชื่อเรื่อง, ชื่อผู้เผยแพร่ และตัวเลข engagement จากแหล่งข้อมูลสาธารณะ",
                "Dashboard content such as keywords, URLs, titles, publisher names, and engagement figures from public sources",
              )}
            </li>
            <li>
              {t(
                "ข้อความที่คุณส่งมาขอความช่วยเหลือหรือใช้สิทธิเกี่ยวกับข้อมูลส่วนบุคคล",
                "Messages you send to request support or exercise your personal data rights",
              )}
            </li>
          </ul>

          <h2 id="privacy-3">{t("3. วัตถุประสงค์และฐานทางกฎหมาย", "3. Purposes and legal bases")}</h2>
          <ul>
            <li>
              {t(
                "ให้บริการและยืนยันตัวตนเจ้าของบัญชี — ฐานสัญญาหรือคำขอ (มาตรา 24(3))",
                "Providing the service and verifying account owners — contract or request basis (Section 24(3))",
              )}
            </li>
            <li>
              {t(
                "รักษาความปลอดภัย ป้องกันการเข้าถึงผิดปกติ และดูแลระบบ — ประโยชน์โดยชอบด้วยกฎหมาย (มาตรา 24(5))",
                "Security, prevention of unauthorized access, and system administration — legitimate interests (Section 24(5))",
              )}
            </li>
            <li>
              {t(
                "ปฏิบัติตามกฎหมายหรือคำสั่งของหน่วยงานที่มีอำนาจ — หน้าที่ตามกฎหมาย",
                "Complying with laws or orders from competent authorities — legal obligation",
              )}
            </li>
            <li>
              {t(
                "กิจกรรมที่ต้องได้รับความยินยอม (ถ้ามี) — ความยินยอม (มาตรา 19) ซึ่งถอนได้ทุกเมื่อ",
                "Activities that require consent (if any) — consent (Section 19), which you may withdraw at any time",
              )}
            </li>
          </ul>

          <h2 id="privacy-4">
            {t("4. การเปิดเผยข้อมูลและผู้ให้บริการ", "4. Disclosures and processors")}
          </h2>
          <p>
            {t(
              "เราไม่ขายข้อมูลส่วนบุคคล ข้อมูลอาจถูกประมวลผลโดยผู้ให้บริการที่จำเป็นต่อระบบ เช่น Supabase (ฐานข้อมูลและการยืนยันตัวตน), Vercel (โฮสติ้ง) และผู้ให้บริการอีเมล ผู้ให้บริการเหล่านี้อาจเก็บข้อมูลนอกประเทศไทย โดยเราจะเลือกใช้บริการที่มีมาตรการคุ้มครองข้อมูลตามสัญญาและนโยบายของผู้ให้บริการ",
              "We do not sell personal data. Data may be processed by service providers that are necessary to run the system, such as Supabase (database and authentication), Vercel (hosting), and email providers. These providers may store data outside Thailand; we choose providers whose contracts and policies include data protection safeguards.",
            )}
          </p>

          <h2 id="privacy-5">{t("5. ระยะเวลาการเก็บรักษา", "5. Retention")}</h2>
          <ul>
            <li>
              {t(
                "บัญชีและอีเมลเจ้าของ: ตลอดระยะเวลาที่ใช้งาน และลบเมื่อปิดบัญชีหรือเมื่อได้รับคำขอลบ",
                "Owner account and email: for as long as the account is in use, deleted when the account is closed or on request",
              )}
            </li>
            <li>
              {t(
                "รายการในถังขยะ: ลบอัตโนมัติภายใน 7 วัน",
                "Trash items: deleted automatically within 7 days",
              )}
            </li>
            <li>
              {t(
                "log และข้อมูลสำรอง: ตามระยะเวลาของผู้ให้บริการแต่ละราย",
                "Logs and backups: for each provider’s retention period",
              )}
            </li>
          </ul>

          <h2 id="privacy-6">{t("6. คุกกี้และการจัดเก็บในอุปกรณ์", "6. Cookies and device storage")}</h2>
          <div>
            <p>
              {t(
                "เราใช้เฉพาะคุกกี้ที่จำเป็น (“strictly necessary”) สำหรับการเข้าสู่ระบบ ความปลอดภัย และการจดจำการตั้งค่าของคุณ ได้แก่ คุกกี้บันทึกการรับทราบประกาศ ภาษา ธีม และพื้นที่ทำงาน ไม่มีคุกกี้เพื่อการวิเคราะห์ โฆษณา หรือติดตามพฤติกรรมข้ามเว็บไซต์",
                "We use only strictly necessary cookies for sign-in, security, and remembering your preferences: the notice acknowledgment, language, theme, and workspace cookies listed below. We do not use cookies for analytics, advertising, or cross-site behavior tracking.",
              )}
            </p>
            <section
              className="legal-table-wrap"
              aria-labelledby="privacy-6"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: Lets keyboard users scroll the cookie table at high zoom.
              tabIndex={0}
            >
              <table>
                <caption className="visually-hidden">
                  {t("รายการคุกกี้ที่ใช้งาน", "Cookies in use")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("ชื่อ / รูปแบบ", "Name / format")}</th>
                    <th scope="col">{t("วัตถุประสงค์", "Purpose")}</th>
                    <th scope="col">{t("ประเภท", "Type")}</th>
                    <th scope="col">{t("อายุ", "Lifetime")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <code>sb-&lt;project&gt;-auth-token</code>
                    </td>
                    <td>
                      {t("เก็บเซสชันการเข้าสู่ระบบของเจ้าของ", "Stores the owner’s sign-in session")}
                    </td>
                    <td>{t("จำเป็น", "Essential")}</td>
                    <td>{t("จนกว่าจะออกจากระบบหรือหมดอายุ", "Until sign-out or expiry")}</td>
                  </tr>
                  <tr>
                    <td>
                      <code>sb-&lt;project&gt;-auth-token-code-verifier</code>
                    </td>
                    <td>
                      {t(
                        "ตรวจสอบ magic link / PKCE ระหว่างเข้าสู่ระบบ",
                        "Verifies the magic link / PKCE during sign-in",
                      )}
                    </td>
                    <td>{t("จำเป็น", "Essential")}</td>
                    <td>{t("อายุสั้น ระหว่างขั้นตอนเข้าสู่ระบบ", "Short-lived, only during sign-in")}</td>
                  </tr>
                  <tr>
                    <td>
                      <code>trendrail-cookie-notice-v1</code>
                    </td>
                    <td>
                      {t(
                        "บันทึกว่าคุณรับทราบประกาศคุกกี้แล้ว",
                        "Records that you acknowledged this cookie notice",
                      )}
                    </td>
                    <td>{t("จำเป็น", "Essential")}</td>
                    <td>{t("จนกว่าจะหมดอายุหรือถูกล้าง", "Until expiry or deletion")}</td>
                  </tr>
                  <tr>
                    <td>
                      <code>trendrail-lang</code>
                    </td>
                    <td>
                      {t("จดจำภาษาที่คุณเลือก", "Remembers your selected language")}
                    </td>
                    <td>{t("จำเป็น", "Essential")}</td>
                    <td>{t("จนกว่าจะเปลี่ยนภาษาหรือถูกล้าง", "Until changed or deleted")}</td>
                  </tr>
                  <tr>
                    <td>
                      <code>trendrail-theme</code>
                    </td>
                    <td>
                      {t("จดจำธีมที่คุณเลือก", "Remembers your selected theme")}
                    </td>
                    <td>{t("จำเป็น", "Essential")}</td>
                    <td>{t("จนกว่าจะเปลี่ยนธีมหรือถูกล้าง", "Until changed or deleted")}</td>
                  </tr>
                  <tr>
                    <td>
                      <code>trendrail-workspace</code>
                    </td>
                    <td>
                      {t("จดจำพื้นที่ทำงานที่คุณเลือก", "Remembers your selected workspace")}
                    </td>
                    <td>{t("จำเป็น", "Essential")}</td>
                    <td>{t("จนกว่าจะเปลี่ยนพื้นที่ทำงานหรือถูกล้าง", "Until changed or deleted")}</td>
                  </tr>
                </tbody>
              </table>
            </section>
            <p>
              {t(
                "เราเก็บการรับทราบประกาศคุกกี้และการตั้งค่าของคุณไว้ในคุกกี้ที่ระบุข้างต้น แอปอาจใช้ ",
                "We store your cookie notice acknowledgment and preferences in the cookies listed above. The app may use the browser’s ",
              )}
              <code>localStorage</code>
              {t(
                " ของเบราว์เซอร์เป็นแหล่งสำรองเมื่อคุกกี้ไม่พร้อมใช้งาน ข้อมูลใน localStorage ไม่ใช่คุกกี้และไม่ถูกส่งไปพร้อมคำขอ HTTP โดยอัตโนมัติ",
                " as a fallback when cookies are unavailable. Data in localStorage is not a cookie and is not automatically sent with HTTP requests.",
              )}
            </p>
          </div>

          <h2 id="privacy-7">{t("7. สิทธิของเจ้าของข้อมูล", "7. Your rights")}</h2>
          <p>{t("ภายใต้ PDPA คุณมีสิทธิ:", "Under the PDPA, you have the right to:")}</p>
          <ul>
            <li>
              {t("ขอเข้าถึงและขอสำเนาข้อมูลส่วนบุคคล", "Access your personal data and request a copy")}
            </li>
            <li>{t("ขอแก้ไขข้อมูลให้ถูกต้อง", "Correct inaccurate data")}</li>
            <li>{t("ขอลบหรือทำให้ข้อมูลไม่สามารถระบุตัวตนได้", "Delete data or make it anonymous")}</li>
            <li>{t("ขอจำกัดหรือคัดค้านการประมวลผล", "Restrict or object to processing")}</li>
            <li>
              {t(
                "ขอรับข้อมูลในรูปแบบที่อ่านได้ด้วยเครื่อง และขอโอนข้อมูล",
                "Receive your data in a machine-readable format and request its transfer",
              )}
            </li>
            <li>
              {t(
                "ถอนความยินยอมเมื่อใดก็ได้ โดยไม่กระทบการประมวลผลก่อนหน้า",
                "Withdraw consent at any time without affecting prior processing",
              )}
            </li>
            <li>
              {t(
                "ร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (PDPC)",
                "Complain to Thailand’s Personal Data Protection Committee (PDPC)",
              )}
            </li>
          </ul>
          <p>
            {t("ส่งคำขอได้ที่ ", "Send requests to ")}
            <a href="mailto:ntpsrm.md@gmail.com">ntpsrm.md@gmail.com</a>
            {t(
              " เราจะดำเนินการภายใน 30 วันตามที่กฎหมายกำหนด",
              " We will respond within 30 days as required by law.",
            )}
          </p>

          <h2 id="privacy-8">{t("8. ความปลอดภัย", "8. Security")}</h2>
          <p>
            {t(
              "เราใช้ HTTPS, การควบคุมสิทธิ์ระดับฐานข้อมูล (RLS), การแยก service role key ไว้ฝั่งเซิร์ฟเวอร์ และจำกัดการเข้าถึงแดชบอร์ดเฉพาะเจ้าของบัญชี",
              "We use HTTPS, database-level row access control (RLS), keep the service role key server-side, and limit dashboard access to account owners.",
            )}
          </p>

          <h2 id="privacy-9">{t("9. การเปลี่ยนแปลงประกาศ", "9. Changes to this notice")}</h2>
          <p>
            {t(
              "เราอาจปรับปรุงประกาศนี้เมื่อมีการเปลี่ยนแปลงที่สำคัญ และจะแสดงวันที่มีผลบนหน้านี้ การใช้งานต่อหลังการเปลี่ยนแปลงถือว่าคุณรับทราบประกาศฉบับล่าสุด",
              "We may update this notice when material changes occur and will show the effective date on this page. Continuing to use the service after a change means you acknowledge the latest notice.",
            )}
          </p>

          <p className="legal-note">
            {t(
              "ประกาศนี้เป็นข้อมูลเบื้องต้นเกี่ยวกับการประมวลผลข้อมูลของ TrendRail ไม่ใช่คำแนะนำทางกฎหมาย หากต้องการใช้เชิงพาณิชย์หรือมีเจ้าของข้อมูลจำนวนมาก ควรให้ที่ปรึกษากฎหมายตรวจทานอีกครั้ง",
              "This notice is a summary of how TrendRail processes data; it is not legal advice. If you use the service commercially or handle personal data at scale, have a legal adviser review it.",
            )}
          </p>
        </article>
      </div>
    </main>
  );
}
