import assert from "node:assert/strict";
import test from "node:test";
import { calendarMonth, civilAdd, formatHorizon, formatSlots, parseCivilDate, rentalHorizon, rentalWeeks, scheduleText, seoulToday, validateFormatRequest } from "../src/lib/rentalDates.js";
import { publicAvailability, overlaps, blockingRanges, occupation, occupationOverlaps, validateWeekRequest } from "../netlify/functions/_lib/rentalCalendar.mjs";

test("한국 기준 자정, 윤일, 연말과 달 말일을 처리한다", () => {
  assert.equal(seoulToday(new Date("2027-01-06T14:59:59Z")), "2027-01-06");
  assert.equal(seoulToday(new Date("2027-01-06T15:00:00Z")), "2027-01-07");
  assert.equal(civilAdd("2026-12-31", 6), "2027-01-06");
  assert.equal(parseCivilDate("2027-02-29"), null);
  assert.equal(civilAdd("2028-02-29", 1), "2028-03-01");
  assert.equal(rentalHorizon("2027-05-31"), "2028-02-29");
});

test("목요일부터 수요일, 인접 주는 겹치지 않고 같은 날은 겹친다", () => {
  const [a, b] = rentalWeeks("2027-01-06", "2027-01-14");
  assert.deepEqual(a, { start: "2027-01-07", end: "2027-01-13" });
  assert.equal(overlaps(a, b), false);
  assert.equal(overlaps(a, { ...b, start: a.end }), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2027-01-06T14:59Z")), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2027-01-06T15:00Z")), false, "설치하는 수요일이 지나면 받지 않는다");
  assert.equal(validateWeekRequest("2027-01-08", "2027-01-14", new Date("2027-01-06T15:00Z")), false);
  assert.equal(validateWeekRequest("2026-12-31", "2027-01-06", new Date("2027-01-06T15:00Z")), false);
});

test("공개 응답은 기간과 가능 여부만 표시하고 오래된 미결제 일정도 차단한다", () => {
  const data = publicAvailability([
    { id: "2027-01-09", data: { status: "confirmed", confirmedArtist: "PRIVATE_ARTIST", confirmedTitle: "PRIVATE_TITLE" } },
    { id: "rental_private", data: { status: "payment_pending", startDate: "2027-01-21", endDate: "2027-01-27", updatedAt: new Date("2026-01-01"), applicationId: "PRIVATE_APP" } },
    { id: "미정", data: { status: "confirmed" } },
  ], new Date("2027-01-05T15:00Z"));
  assert.deepEqual(data.weeks.slice(0, 4).map((x) => x.available), [false, false, false, true]);
  assert.equal(JSON.stringify(data).includes("PRIVATE"), false);
  assert.deepEqual(Object.keys(data.weeks[0]), ["start", "end", "available"]);
  assert.throws(() => blockingRanges([{ id: "bad", data: { status: "confirmed" } }]), /날짜 확인/);
});

test("월간 달력은 일–토 열을 유지하며 다음 해까지 선택 주를 온전히 표시한다", () => {
  const dec = calendarMonth("2026-12");
  const jan = calendarMonth("2027-01");
  assert.ok(dec.concat(jan).every(row => row.length === 7));
  assert.deepEqual(dec.at(-1), ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(jan[1].slice(0, 4), ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"]);
  assert.deepEqual(calendarMonth("2027-02").at(-1), ["2027-02-28", "2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06"]);
});

test("실제 정규 주간 신청만, 심사 현황을 전체 제출과 구분해 개인 정보 없이 집계한다", () => {
  const standard = { trackType: "rental", durationMode: "week", date: "2026-12-31", endDate: "2027-01-06", name: "PRIVATE NAME" };
  const now = new Date("2026-12-16T12:00Z");
  const { weeks } = publicAvailability([], now, [
    { ...standard, status: "review" }, { ...standard, status: "payment_pending" },
    { ...standard, status: "confirmed" }, { ...standard, status: "rejected" },
    { ...standard, status: "review", durationMode: "flexible" },
    { ...standard, status: "review", trackType: "open-call" },
    { ...standard, status: "review", endDate: "2027-01-05" },
    { ...standard, status: "review", date: "2027-01-07", endDate: "2027-01-13" },
  ]);
  assert.deepEqual(weeks.find(w => w.start === standard.date), {
    start: "2026-12-31", end: "2027-01-06", available: true, submittedCount: 4, reviewCount: 1,
  });
  assert.equal(weeks.find(w => w.start === "2027-01-07").submittedCount, 1);
  assert.doesNotMatch(JSON.stringify(weeks), /PRIVATE/);
});

test("대관 유형별 KST 시작일과 공개 범위를 적용한다", () => {
  const now = new Date("2026-12-16T15:00:00Z");
  const today = seoulToday(now);
  assert.equal(today, "2026-12-17");
  assert.equal(formatHorizon("week", today), "2027-09-17");
  assert.equal(formatHorizon("four_day", today), "2027-02-11");
  assert.equal(formatHorizon("day", today), "2027-01-14");
  assert.deepEqual(formatSlots("four_day", today)[0], { start: "2026-12-24", end: "2026-12-27" }, "설치하는 수요일이 지난 주는 열지 않는다");
  assert.deepEqual(formatSlots("four_day", "2026-12-16")[0], { start: "2026-12-17", end: "2026-12-20" });
  assert.equal(validateFormatRequest("four_day", "2026-12-17", "2026-12-20", now), false);
  assert.deepEqual(formatSlots("day", today)[0], { start: "2026-12-21", end: "2026-12-21" });
  assert.equal(validateFormatRequest("four_day", "2027-02-11", "2027-02-14", now), true);
  assert.equal(validateFormatRequest("four_day", "2027-02-18", "2027-02-21", now), false);
  assert.equal(validateFormatRequest("day", "2027-01-13", "2027-01-13", now), true);
  assert.equal(validateFormatRequest("day", "2027-01-18", "2027-01-18", now), false);
  assert.equal(validateFormatRequest("day", "2026-12-17", "2026-12-17", now), false);
  assert.equal(validateFormatRequest("day", "2026-12-21", "2026-12-22", now), false);
  assert.equal(validateFormatRequest("four_day", "2026-12-18", "2026-12-21", now), false);
});

test("수요일 설치·철수와 하루 대관이 겹치며 인접한 두 주간 전시는 겹치지 않는다", () => {
  const wk = occupation({ start: "2027-01-07", end: "2027-01-13" }, "week");
  assert.equal(wk.start - parseCivilDate("2027-01-06"), 14 * 3600000);
  assert.equal(wk.end - parseCivilDate("2027-01-13"), 12 * 3600000);
  const day = (date) => occupation({ start: date, end: date }, "day");
  assert.equal(occupationOverlaps(wk, day("2027-01-06")), true);
  assert.equal(occupationOverlaps(wk, day("2027-01-13")), true);
  assert.equal(occupationOverlaps(wk, day("2027-01-05")), false);
  assert.equal(occupationOverlaps(wk, occupation({ start: "2027-01-14", end: "2027-01-20" }, "week")), false);
  assert.equal(occupationOverlaps(wk, occupation({ start: "2026-12-31", end: "2027-01-06" }, "week")), false);
});

test("4일 대관은 수요일 오후 2시부터 월요일 낮 12시까지 쓰고, 수요일과 월요일 하루 대관을 닫고 화요일은 비워 둔다", () => {
  const four = occupation({ start: "2027-01-14", end: "2027-01-17" }, "four_day");
  assert.equal(four.start - parseCivilDate("2027-01-13"), 14 * 3600000);
  assert.equal(four.end - parseCivilDate("2027-01-18"), 12 * 3600000);
  const now = new Date("2027-01-02T00:00Z");
  const saved = (start, end, format) => ({ id: "rental_" + start, data: { startDate: start, endDate: end, format, status: "confirmed" } });
  const { formats } = publicAvailability([saved("2027-01-14", "2027-01-17", "four_day")], now);
  const closed = (mode) => formats[mode].slots.filter((s) => !s.available).map((s) => s.start);
  assert.deepEqual(closed("day"), ["2027-01-13", "2027-01-18"]);
  assert.deepEqual(closed("week"), ["2027-01-14"], "앞뒤 주 7일 전시는 수요일을 나눠 쓴다");
  assert.deepEqual(closed("four_day"), ["2027-01-14"]);
  const week = (start, end) => occupation({ start, end }, "week");
  assert.equal(occupationOverlaps(four, week("2027-01-07", "2027-01-13")), false);
  assert.equal(occupationOverlaps(four, week("2027-01-21", "2027-01-27")), false);
  assert.equal(occupationOverlaps(four, week("2027-01-14", "2027-01-20")), true);
});

test("하루 대관을 먼저 확정하면 그날 설치하거나 철수하는 대관을 닫는다", () => {
  const now = new Date("2027-01-02T00:00Z");
  const closed = (date) => {
    const { formats } = publicAvailability([{ id: "rental_day", data: { startDate: date, endDate: date, format: "day", status: "confirmed" } }], now);
    return ["week", "four_day"].map((mode) => formats[mode].slots.filter((s) => !s.available).map((s) => s.start));
  };
  assert.deepEqual(closed("2027-01-13"), [["2027-01-07", "2027-01-14"], ["2027-01-14"]]);
  assert.deepEqual(closed("2027-01-18"), [["2027-01-14"], ["2027-01-14"]]);
  assert.deepEqual(closed("2027-01-19"), [["2027-01-14"], []]);
});

test("설치·이용·철수 날짜를 유형에 맞게 적고, 설치일이 따로 없는 유형에는 적지 않는다", () => {
  const text = (...args) => scheduleText(...args)?.replaceAll("\u00a0", " ") ?? null;
  assert.equal(text("week", "2026-12-31", "2027-01-06"), "설치 2026-12-30 오후 2시부터 · 전시 2026-12-31 ~ 2027-01-05 · 철수 2027-01-06 낮 12시까지");
  assert.equal(text("four_day", "2026-12-31", "2027-01-03"), "설치 2026-12-30 오후 2시부터 · 이용 2026-12-31 ~ 2027-01-03 · 철수 2027-01-04 낮 12시까지");
  assert.equal(text("day", "2026-12-28", "2026-12-28"), null);
  assert.equal(text("flexible", "2026-12-28", "2026-12-28"), null);
  assert.equal(text(undefined, null, null), null);
});

test("한 공간의 겹치는 유형을 닫고 마감한 날짜의 카운트는 응답에서도 숨긴다", () => {
  const now = new Date("2027-01-04T02:00Z");
  const records = [
    { id: "private_hold", data: { startDate: "2027-01-07", endDate: "2027-01-13", format: "week", status: "payment_pending", blockTitle: "PRIVATE" } },
    { id: "2027-01-19", data: { endDate: "2027-01-19", status: "planned", manualEntry: true } },
  ];
  const submission = (durationMode, date, endDate) => ({ trackType: "rental", durationMode, date, endDate, status: "review" });
  const data = publicAvailability(records, now, [
    submission("week", "2027-01-07", "2027-01-13"),
    submission("four_day", "2027-01-07", "2027-01-10"),
    submission("day", "2027-01-06", "2027-01-06"),
    submission("week", "2027-01-21", "2027-01-27"),
    submission("four_day", "2027-01-21", "2027-01-24"),
  ]);
  const get = (mode, start) => data.formats[mode].slots.find(s => s.start === start);
  for (const [mode, date] of [["week","2027-01-07"],["four_day","2027-01-07"],["day","2027-01-06"],["day","2027-01-13"],["day","2027-01-19"]]) {
    assert.equal(get(mode,date).available, false);
    assert.equal("submittedCount" in get(mode,date), false);
    assert.equal("reviewCount" in get(mode,date), false);
  }
  assert.equal(get("week","2027-01-14").available, false); // the manual 19th is inside this week
  assert.equal(get("four_day","2027-01-14").available, true);
  assert.equal(get("week","2027-01-21").submittedCount, 1);
  assert.equal(get("four_day","2027-01-21").submittedCount, 1);
  assert.equal(get("four_day","2027-01-21").reviewCount, 1);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|private_hold/);
});
