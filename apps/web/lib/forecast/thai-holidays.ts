/**
 * Single source for Thai public holidays: the complete nationwide
 * public-sector list for 2026. Excludes Saturday closures, regional
 * holidays, and Labour Day (2026-05-01, private sector only).
 *
 * Provenance: https://www.banhwa.go.th/index/add_file/25691118_DFS9zGu.pdf
 * plus https://www.thaigov.go.th/th/news/171082, which adds 2026-12-16 as
 * a Cabinet special holiday for the Royal Cremation Ceremony of Queen
 * Sirikit (not a promotion signal). No nationwide official 2027 list has
 * been verified, so no holidays are guessed outside 2026.
 */

export interface ThaiPublicHoliday {
  date: string;
  labelTh: string;
  labelEn: string;
}

export const THAI_PUBLIC_HOLIDAY_SOURCES_2026: readonly string[] = [
  "https://www.banhwa.go.th/index/add_file/25691118_DFS9zGu.pdf",
  "https://www.thaigov.go.th/th/news/171082",
];

export const THAI_PUBLIC_HOLIDAYS_2026: ReadonlyArray<ThaiPublicHoliday> = [
  { date: "2026-01-01", labelTh: "วันขึ้นปีใหม่", labelEn: "New Year's Day" },
  {
    date: "2026-01-02",
    labelTh: "วันหยุดราชการเพิ่มเป็นกรณีพิเศษ (ตามมติคณะรัฐมนตรี)",
    labelEn: "New Year Special Holiday (Cabinet Resolution)",
  },
  { date: "2026-03-03", labelTh: "วันมาฆบูชา", labelEn: "Makha Bucha Day" },
  {
    date: "2026-04-06",
    labelTh: "วันพระบาทสมเด็จพระพุทธยอดฟ้าจุฬาโลกมหาราช และวันที่ระลึกมหาจักรีบรมราชวงศ์",
    labelEn: "Chakri Memorial Day",
  },
  { date: "2026-04-13", labelTh: "วันสงกรานต์", labelEn: "Songkran Day" },
  { date: "2026-04-14", labelTh: "วันสงกรานต์", labelEn: "Songkran Day" },
  { date: "2026-04-15", labelTh: "วันสงกรานต์", labelEn: "Songkran Day" },
  { date: "2026-05-04", labelTh: "วันฉัตรมงคล", labelEn: "Coronation Day" },
  {
    date: "2026-05-11",
    labelTh: "วันพระราชพิธีพืชมงคลจรดพระนังคัลแรกนาขวัญ (เฉพาะข้าราชการ)",
    labelEn: "Royal Ploughing Ceremony Day (civil servants only)",
  },
  { date: "2026-05-31", labelTh: "วันวิสาขบูชา", labelEn: "Visakha Bucha Day" },
  {
    date: "2026-06-01",
    labelTh: "วันหยุดชดเชยวันวิสาขบูชา (ตรงกับวันอาทิตย์ที่ 31 พฤษภาคม)",
    labelEn: "Substitute Holiday for Visakha Bucha Day",
  },
  {
    date: "2026-06-03",
    labelTh: "วันเฉลิมพระชนมพรรษาสมเด็จพระนางเจ้าสุทิดา พัชรสุธาพิมลลักษณ พระบรมราชินี",
    labelEn: "Birthday of Queen Suthida",
  },
  {
    date: "2026-07-28",
    labelTh: "วันเฉลิมพระชนมพรรษาพระบาทสมเด็จพระเจ้าอยู่หัว",
    labelEn: "Birthday of King Vajiralongkorn",
  },
  { date: "2026-07-29", labelTh: "วันอาสาฬหบูชา", labelEn: "Asarnha Bucha Day" },
  {
    date: "2026-07-30",
    labelTh: "วันเข้าพรรษา (เฉพาะข้าราชการ)",
    labelEn: "Buddhist Lent Day (Khao Phansa, civil servants only)",
  },
  {
    date: "2026-08-12",
    labelTh: "วันเฉลิมพระชนมพรรษาสมเด็จพระนางเจ้าสิริกิติ์ พระบรมราชินีนาถ พระบรมราชชนนีพันปีหลวง และวันแม่แห่งชาติ",
    labelEn: "Birthday of Queen Sirikit, the Queen Mother (Mother's Day)",
  },
  {
    date: "2026-10-13",
    labelTh: "วันนวมินทรมหาราช",
    labelEn: "King Rama IX Memorial Day (Navamindra Maharaj)",
  },
  {
    date: "2026-10-23",
    labelTh: "วันปิยมหาราช",
    labelEn: "King Chulalongkorn Day (Piyamaharaj)",
  },
  {
    date: "2026-12-05",
    labelTh:
      "วันคล้ายวันพระบรมราชสมภพพระบาทสมเด็จพระบรมชนกาธิเบศร มหาภูมิพลอดุลยเดชมหาราช บรมนาถบพิตร วันชาติ และวันพ่อแห่งชาติ",
    labelEn: "Birthday of King Rama IX, National Day and Father's Day",
  },
  {
    date: "2026-12-07",
    labelTh: "วันหยุดชดเชยวันคล้ายวันพระบรมราชสมภพ รัชกาลที่ 9 วันชาติ และวันพ่อแห่งชาติ",
    labelEn: "Substitute Holiday for King Rama IX's Birthday, National Day and Father's Day",
  },
  { date: "2026-12-10", labelTh: "วันรัฐธรรมนูญ", labelEn: "Constitution Day" },
  {
    date: "2026-12-16",
    labelTh:
      "วันหยุดราชการกรณีพิเศษ เนื่องในพระราชพิธีถวายพระเพลิงพระบรมศพสมเด็จพระนางเจ้าสิริกิติ์ พระบรมราชินีนาถ พระบรมราชชนนีพันปีหลวง",
    labelEn: "Special Holiday for the Royal Cremation Ceremony of Queen Sirikit",
  },
  { date: "2026-12-31", labelTh: "วันสิ้นปี", labelEn: "New Year's Eve" },
];

const HOLIDAYS_BY_DATE = new Map(THAI_PUBLIC_HOLIDAYS_2026.map((h) => [h.date, h]));

const COVERED_YEARS = new Set(THAI_PUBLIC_HOLIDAYS_2026.map((h) => Number(h.date.slice(0, 4))));

export function getThaiPublicHoliday(date: string): ThaiPublicHoliday | undefined {
  return HOLIDAYS_BY_DATE.get(date);
}

/** True when `date` (YYYY-MM-DD) is in a year with a complete sourced list. */
export function isThaiPublicHolidayCovered(date: string): boolean {
  return COVERED_YEARS.has(Number(date.slice(0, 4)));
}
