// Thai marketing calendar: Bangkok Monday-Sunday weeks, fixed labels, and
// the sourced 2026 public-holiday list. No production calls; all instants
// are constructed here and passed as Date objects to the pure APIs.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const { thaiWeekStart, thaiMarketingWeek } = loadTsModule(
  path.join(ROOT, "apps/web/lib/forecast/thai-calendar.ts"),
);
const holidays = loadTsModule(path.join(ROOT, "apps/web/lib/forecast/thai-holidays.ts"));

const SOURCES_2026 = [
  "https://www.banhwa.go.th/index/add_file/25691118_DFS9zGu.pdf",
  "https://www.thaigov.go.th/th/news/171082",
];

/** Instant at noon in Bangkok on the given civil date (05:00 UTC = 12:00 +07). */
function bangkokNoon(date) {
  return new Date(`${date}T05:00:00.000Z`);
}

function weekContaining(date) {
  return thaiMarketingWeek(bangkokNoon(date));
}

function dayAt(week, date) {
  const day = week.days.find((d) => d.date === date);
  assert.ok(day, `week ${week.weekStartDate}..${week.weekEndDate} should contain ${date}`);
  return day;
}

function dayContaining(date) {
  return dayAt(weekContaining(date), date);
}

function kinds(day) {
  return day.labels.map((label) => label.kind);
}

function label(day, kind) {
  return day.labels.find((l) => l.kind === kind);
}

test("Bangkok Monday while UTC is still Sunday starts the new week", () => {
  // 2026-04-06 00:30 in Bangkok is 2026-04-05 17:30 UTC (a Sunday in UTC).
  const instant = new Date("2026-04-05T17:30:00.000Z");
  assert.equal(instant.getUTCDay(), 0, "instant is a Sunday in UTC");
  assert.equal(thaiWeekStart(instant), "2026-04-06");

  const week = thaiMarketingWeek(instant);
  assert.equal(week.weekStartDate, "2026-04-06");
  assert.equal(week.weekEndDate, "2026-04-12");
  assert.deepEqual(
    week.days.map((d) => d.date),
    [
      "2026-04-06",
      "2026-04-07",
      "2026-04-08",
      "2026-04-09",
      "2026-04-10",
      "2026-04-11",
      "2026-04-12",
    ],
  );
  // Monday 2026-04-06 is Chakri Memorial Day.
  assert.equal(label(week.days[0], "public_holiday")?.labelEn, "Chakri Memorial Day");
  assert.deepEqual(week.sources, SOURCES_2026);

  // The preceding Bangkok Sunday belongs to the previous week, and the
  // next Bangkok Monday (00:30) starts the Songkran week.
  assert.equal(thaiWeekStart(new Date("2026-04-12T16:00:00.000Z")), "2026-04-06"); // Sun 23:00 Bangkok
  assert.equal(thaiWeekStart(new Date("2026-04-12T17:30:00.000Z")), "2026-04-13"); // Mon 00:30 Bangkok
});

test("payday window 25th-5th is inclusive across the month boundary", () => {
  // Inclusive start: 24th is outside, 25th is payday.
  assert.ok(!kinds(dayContaining("2026-01-24")).includes("payday"));
  const start = dayContaining("2026-01-25");
  assert.ok(kinds(start).includes("payday"));
  assert.match(label(start, "payday").labelEn, /payday/i);
  assert.ok(label(start, "payday").labelTh.length > 0);

  // Inclusive end in the next month cycle: 5th is payday, 6th is not.
  assert.ok(kinds(dayContaining("2026-02-05")).includes("payday"));
  assert.ok(!kinds(dayContaining("2026-02-06")).includes("payday"));

  // The window spans months within a single week (Thu 2026-01-29 to
  // Wed 2026-02-04): every day is payday, including Feb 1.
  const week = weekContaining("2026-02-01");
  assert.equal(week.weekStartDate, "2026-01-26");
  assert.equal(week.weekEndDate, "2026-02-01");
  for (const day of week.days) assert.ok(kinds(day).includes("payday"), day.date);
});

test("mid-month labels fall on the 15th and 16th only", () => {
  for (const date of ["2026-05-15", "2026-05-16"]) {
    const day = dayContaining(date);
    assert.ok(kinds(day).includes("mid_month"), date);
    assert.equal(label(day, "mid_month").labelEn, "Mid-month");
  }
  for (const date of ["2026-05-14", "2026-05-17"]) {
    assert.ok(!kinds(dayContaining(date)).includes("mid_month"), date);
  }
});

test("all twelve Double Days are labelled", () => {
  for (let month = 1; month <= 12; month += 1) {
    const mm = String(month).padStart(2, "0");
    const day = dayContaining(`2026-${mm}-${mm}`);
    const doubleDay = label(day, "double_day");
    assert.ok(doubleDay, `2026-${mm}-${mm} should be a Double Day`);
    assert.equal(doubleDay.labelEn, `Double Day (${month}.${month})`);
    assert.ok(doubleDay.labelTh.length > 0);
  }
  // Neighbouring non-matching dates are not Double Days.
  assert.ok(!kinds(dayContaining("2026-11-12")).includes("double_day"));
  assert.ok(!kinds(dayContaining("2026-11-10")).includes("double_day"));
  // 11 November carries no other fixed label.
  assert.deepEqual(kinds(dayContaining("2026-11-11")), ["double_day"]);
});

test("Songkran days are both public holidays and festival in 2026", () => {
  const week = weekContaining("2026-04-15");
  assert.equal(week.weekStartDate, "2026-04-13");
  assert.equal(week.weekEndDate, "2026-04-19");

  for (const date of ["2026-04-13", "2026-04-14", "2026-04-15"]) {
    const day = dayAt(week, date);
    assert.equal(day.holidayCoverage, true);
    const holiday = label(day, "public_holiday");
    const festival = label(day, "festival");
    assert.ok(holiday, `${date} should be a public holiday`);
    assert.ok(festival, `${date} should be a Songkran festival label`);
    assert.equal(holiday.labelEn, "Songkran Day");
    assert.equal(festival.labelEn, "Songkran Festival");
    assert.equal(festival.labelTh, "เทศกาลสงกรานต์");
  }

  // 16 April is mid-month only; 12 April (previous Sunday) has neither label.
  assert.deepEqual(kinds(dayAt(week, "2026-04-16")), ["mid_month"]);
  assert.ok(!kinds(dayContaining("2026-04-12")).includes("festival"));

  // Outside covered years the fixed festival label remains, with no
  // guessed public holiday and no coverage.
  const songkran2027 = dayContaining("2027-04-13");
  assert.equal(songkran2027.holidayCoverage, false);
  assert.ok(kinds(songkran2027).includes("festival"));
  assert.ok(!kinds(songkran2027).includes("public_holiday"));
});

test("2026-12-16 is a special public holiday, not a festival label", () => {
  const week = weekContaining("2026-12-16");
  assert.equal(week.weekStartDate, "2026-12-14");
  assert.equal(week.weekEndDate, "2026-12-20");

  const day = dayAt(week, "2026-12-16");
  assert.equal(day.holidayCoverage, true);
  // The 16th also carries the fixed mid-month label; the special holiday
  // itself adds only the public-holiday label (no festival/promotion).
  assert.deepEqual(kinds(day), ["mid_month", "public_holiday"]);
  const holiday = label(day, "public_holiday");
  assert.match(holiday.labelEn, /Special Holiday/);
  assert.match(holiday.labelEn, /Royal Cremation Ceremony of Queen Sirikit/);
  assert.match(holiday.labelTh, /ถวายพระเพลิงพระบรมศพสมเด็จพระนางเจ้าสิริกิติ์/);
  assert.ok(!kinds(day).includes("festival"), "special holiday is not a promotion signal");

  // Neighbours: 15th is mid-month only, 14th is unlabelled.
  assert.deepEqual(kinds(dayAt(week, "2026-12-15")), ["mid_month"]);
  assert.deepEqual(kinds(dayAt(week, "2026-12-14")), []);
});

test("week crossing into 2027 is only partly covered", () => {
  const week = weekContaining("2026-12-31");
  assert.equal(week.weekStartDate, "2026-12-28");
  assert.equal(week.weekEndDate, "2027-01-03");
  assert.deepEqual(
    week.days.map((d) => [d.date, d.holidayCoverage]),
    [
      ["2026-12-28", true],
      ["2026-12-29", true],
      ["2026-12-30", true],
      ["2026-12-31", true],
      ["2027-01-01", false],
      ["2027-01-02", false],
      ["2027-01-03", false],
    ],
  );
  assert.deepEqual(week.sources, SOURCES_2026);

  // 31 Dec 2026 is a sourced holiday; 1 Jan 2027 is not guessed, but the
  // fixed payday and Double Day labels still apply to it.
  assert.equal(label(dayAt(week, "2026-12-31"), "public_holiday")?.labelEn, "New Year's Eve");
  const newYear2027 = dayAt(week, "2027-01-01");
  assert.ok(!kinds(newYear2027).includes("public_holiday"));
  assert.ok(kinds(newYear2027).includes("payday"));
  assert.ok(kinds(newYear2027).includes("double_day"));

  // A week wholly in 2027 has no sourced holidays and no sources.
  const week2027 = weekContaining("2027-01-15");
  assert.ok(week2027.days.every((d) => d.holidayCoverage === false));
  assert.deepEqual(week2027.sources, []);
  assert.ok(week2027.days.every((d) => !kinds(d).includes("public_holiday")));
});

test("2026 holiday data matches the official public-sector list", () => {
  const list = holidays.THAI_PUBLIC_HOLIDAYS_2026;
  assert.equal(list.length, 23);
  assert.deepEqual(holidays.THAI_PUBLIC_HOLIDAY_SOURCES_2026, SOURCES_2026);

  const dates = list.map((h) => h.date);
  assert.deepEqual(dates, [...dates].sort(), "holidays are in date order");
  assert.equal(new Set(dates).size, dates.length, "holiday dates are unique");
  assert.ok(dates.every((d) => d.startsWith("2026-")));

  // Excluded by scope: Labour Day (private sector) and Saturdays.
  assert.ok(!dates.includes("2026-05-01"), "Labour Day is out of public-sector scope");
  assert.ok(!dates.includes("2026-01-03"), "Saturday closures are not holidays");

  // Every entry is a public-holiday label in its week, with Thai/En names.
  for (const holiday of list) {
    const day = dayContaining(holiday.date);
    assert.equal(day.holidayCoverage, true, holiday.date);
    const labelEn = label(day, "public_holiday")?.labelEn;
    assert.equal(labelEn, holiday.labelEn, holiday.date);
    assert.ok(label(day, "public_holiday").labelTh.length > 0, holiday.date);
  }

  // Labour Day itself: covered year, but no public-holiday label.
  const labourDay = dayContaining("2026-05-01");
  assert.equal(labourDay.holidayCoverage, true);
  assert.ok(!kinds(labourDay).includes("public_holiday"));

  // Substitutes keep their names; Queen Suthida's title spelling is locked.
  assert.match(label(dayContaining("2026-06-01"), "public_holiday").labelEn, /Substitute.*Visakha/);
  assert.match(label(dayContaining("2026-12-07"), "public_holiday").labelEn, /Substitute.*Rama IX/);
  assert.match(
    label(dayContaining("2026-06-03"), "public_holiday").labelTh,
    /พัชรสุธาพิมลลักษณ/,
  );
});

test("invalid instants are rejected instead of parsed", () => {
  assert.throws(() => thaiWeekStart(new Date(Number.NaN)), RangeError);
  assert.throws(() => thaiMarketingWeek(new Date(Number.NaN)), RangeError);
});
