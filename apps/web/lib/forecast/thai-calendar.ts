/**
 * Thai marketing week: Monday to Sunday in Bangkok for a given instant.
 * Labels overlap by design. Fixed labels apply every year; public holidays
 * come only from thai-holidays.ts (2026), so other years have
 * holidayCoverage false and no guessed holidays.
 */

import {
  getThaiPublicHoliday,
  isThaiPublicHolidayCovered,
  THAI_PUBLIC_HOLIDAY_SOURCES_2026,
} from "./thai-holidays";

export type ThaiCalendarLabelKind =
  | "payday"
  | "mid_month"
  | "double_day"
  | "public_holiday"
  | "festival";

export interface ThaiCalendarLabel {
  kind: ThaiCalendarLabelKind;
  labelTh: string;
  labelEn: string;
}

export interface ThaiMarketingDay {
  /** Bangkok civil date, YYYY-MM-DD. */
  date: string;
  /** True when the date's year has a fully sourced holiday list. */
  holidayCoverage: boolean;
  labels: ThaiCalendarLabel[];
}

export interface ThaiMarketingWeek {
  weekStartDate: string;
  weekEndDate: string;
  days: ThaiMarketingDay[];
  /** Provenance URLs when a day falls in a covered year, else empty. */
  sources: string[];
}

const BANGKOK_DATE_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/**
 * Bangkok civil fields of `now`, held in a UTC-midnight Date so week
 * arithmetic uses UTC setters/getters only (never host-local ones).
 */
function bangkokCivilDate(now: Date): Date {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new RangeError("Expected a valid Date instant");
  }
  const parts = Object.fromEntries(
    BANGKOK_DATE_PARTS.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  const civil = new Date(0);
  civil.setUTCFullYear(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  civil.setUTCHours(0, 0, 0, 0);
  return civil;
}

function formatCivilDate(date: Date): string {
  const pad = (value: number, width: number) => String(value).padStart(width, "0");
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(
    date.getUTCDate(),
    2,
  )}`;
}

/** Monday of the Bangkok week containing `now`, as a UTC-midnight Date. */
function weekStart(now: Date): Date {
  const civil = bangkokCivilDate(now);
  // getUTCDay() is Sunday=0; remap so Monday is index 0.
  const mondayIndex = (civil.getUTCDay() + 6) % 7;
  civil.setUTCDate(civil.getUTCDate() - mondayIndex);
  return civil;
}

/** Monday (YYYY-MM-DD, Bangkok) of the week containing the instant `now`. */
export function thaiWeekStart(now: Date): string {
  return formatCivilDate(weekStart(now));
}

function labelsFor(civil: Date, date: string): ThaiCalendarLabel[] {
  const month = civil.getUTCMonth() + 1;
  const day = civil.getUTCDate();
  const labels: ThaiCalendarLabel[] = [];
  if (day >= 25 || day <= 5) {
    labels.push({ kind: "payday", labelTh: "ช่วงเงินเดือนออก", labelEn: "Payday window" });
  }
  if (day === 15 || day === 16) {
    labels.push({ kind: "mid_month", labelTh: "ช่วงกลางเดือน", labelEn: "Mid-month" });
  }
  if (month === day) {
    labels.push({
      kind: "double_day",
      labelTh: `Double Day (${month}.${day})`,
      labelEn: `Double Day (${month}.${day})`,
    });
  }
  const holiday = getThaiPublicHoliday(date);
  if (holiday) {
    labels.push({
      kind: "public_holiday",
      labelTh: holiday.labelTh,
      labelEn: holiday.labelEn,
    });
  }
  if (month === 4 && day >= 13 && day <= 15) {
    labels.push({ kind: "festival", labelTh: "เทศกาลสงกรานต์", labelEn: "Songkran Festival" });
  }
  return labels;
}

/** Seven Bangkok civil days, Monday to Sunday, for the week containing `now`. */
export function thaiMarketingWeek(now: Date): ThaiMarketingWeek {
  const start = weekStart(now);
  const days: ThaiMarketingDay[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const civil = new Date(start);
    civil.setUTCDate(start.getUTCDate() + offset);
    const date = formatCivilDate(civil);
    days.push({
      date,
      holidayCoverage: isThaiPublicHolidayCovered(date),
      labels: labelsFor(civil, date),
    });
  }
  return {
    weekStartDate: days[0].date,
    weekEndDate: days[6].date,
    days,
    sources: days.some((d) => d.holidayCoverage) ? [...THAI_PUBLIC_HOLIDAY_SOURCES_2026] : [],
  };
}
