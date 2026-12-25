import assert from "node:assert/strict";
import test from "node:test";
import { calendarMonth, civilAdd, formatHorizon, formatSlots, parseCivilDate, rentalHorizon, rentalWeeks, savedFormatMatches, seoulToday, validateFormatRequest, weekScheduleText } from "../src/lib/rentalDates.js";
import { publicAvailability, overlaps, blockingRanges, occupation, occupationOverlaps, validateWeekRequest } from "../netlify/functions/_lib/rentalCalendar.mjs";

test("한국 기준 자정, 윤일, 연말과 달 말일을 처리한다", () => {
  assert.equal(seoulToday(new Date("2027-01-06T14:59:59Z")), "2027-01-06");
  assert.equal(seoulToday(new Date("2027-01-06T15:00:00Z")), "2027-01-07");
  assert.equal(civilAdd("2026-12-31", 6), "2027-01-06");
  assert.equal(parseCivilDate("2027-02-29"), null);
  assert.equal(civilAdd("2028-02-29", 1), "2028-03-01");
  assert.equal(rentalHorizon("2027-05-31"), "2028-02-29");
});

test("수요일부터 화요일, 인접 주는 겹치지 않고 같은 날은 겹친다", () => {
  const [a, b] = rentalWeeks("2027-01-05", "2027-01-13");
  assert.deepEqual(a, { start: "2027-01-06", end: "2027-01-12" });
  assert.equal(overlaps(a, b), false);
  assert.equal(overlaps(a, { ...b, start: a.end }), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2027-01-05T14:59Z")), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2027-01-05T15:00Z")), false, "설치하는 화요일이 지나면 받지 않는다");
  assert.equal(rentalWeeks("2027-01-06")[0].start, "2027-01-13");
  assert.equal(validateWeekRequest("2027-01-07", "2027-01-13", new Date("2027-01-04T15:00Z")), false, "예전 요일은 새로 받지 않는다");
  assert.equal(validateWeekRequest("2026-12-30", "2027-01-05", new Date("2027-01-04T15:00Z")), false);
  assert.equal(weekScheduleText(a.start, a.end).replaceAll("\u00a0", " "), "설치 2027-01-05 오후 2시부터 · 전시 2027-01-06 ~ 2027-01-11 · 철수 2027-01-12 낮 12시까지");
});

test("공개 응답은 기간과 가능 여부만 표시하고 오래된 미결제 일정도 차단한다", () => {
  const data = publicAvailability([
    { id: "2027-01-09", data: { status: "confirmed", confirmedArtist: "PRIVATE_ARTIST", confirmedTitle: "PRIVATE_TITLE" } },
    { id: "rental_private", data: { status: "payment_pending", startDate: "2027-01-21", endDate: "2027-01-27", updatedAt: new Date("2026-01-01"), applicationId: "PRIVATE_APP" } },
    { id: "미정", data: { status: "confirmed" } },
  ], new Date("2027-01-06T15:00Z"));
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
  const standard = { trackType: "rental", durationMode: "week", date: "2026-12-30", endDate: "2027-01-05", name: "PRIVATE NAME" };
  const now = new Date("2026-12-16T12:00Z");
  const { weeks } = publicAvailability([], now, [
    { ...standard, status: "review" }, { ...standard, status: "payment_pending" },
    { ...standard, status: "confirmed" }, { ...standard, status: "rejected" },
    { ...standard, status: "review", durationMode: "flexible" },
    { ...standard, status: "review", trackType: "open-call" },
    { ...standard, status: "review", endDate: "2027-01-04" },
    { ...standard, status: "review", date: "2027-01-06", endDate: "2027-01-12" },
    { ...standard, status: "review", date: "2026-12-31", endDate: "2027-01-06" },
  ]);
  assert.deepEqual(weeks.find(w => w.start === standard.date), {
    start: "2026-12-30", end: "2027-01-05", available: true, submittedCount: 4, reviewCount: 1,
  });
  assert.equal(weeks.find(w => w.start === "2027-01-06").submittedCount, 1);
  assert.doesNotMatch(JSON.stringify(weeks), /PRIVATE/);
});

test("대관 유형별 KST 시작일과 공개 범위를 적용한다", () => {
  const now = new Date("2026-12-16T15:00:00Z");
  const today = seoulToday(now);
  assert.equal(today, "2026-12-17");
  assert.equal(formatHorizon("week", today), "2027-09-17");
  assert.equal(formatHorizon("four_day", today), "2027-02-11");
  assert.equal(formatHorizon("day", today), "2027-01-14");
  assert.deepEqual(formatSlots("four_day", today)[0], { start: "2026-12-17", end: "2026-12-20" });
  assert.deepEqual(formatSlots("day", today)[0], { start: "2026-12-21", end: "2026-12-21" });
  assert.equal(validateFormatRequest("four_day", "2027-02-11", "2027-02-14", now), true);
  assert.equal(validateFormatRequest("four_day", "2027-02-18", "2027-02-21", now), false);
  assert.equal(validateFormatRequest("day", "2027-01-13", "2027-01-13", now), true);
  assert.equal(validateFormatRequest("day", "2027-01-18", "2027-01-18", now), false);
  assert.equal(validateFormatRequest("day", "2026-12-17", "2026-12-17", now), false);
  assert.equal(validateFormatRequest("day", "2026-12-21", "2026-12-22", now), false);
  assert.equal(validateFormatRequest("four_day", "2026-12-18", "2026-12-21", now), false);
});

test("화요일 설치·철수와 하루 대관이 겹치며 인접한 두 주간 전시는 겹치지 않는다", () => {
  const wk = occupation({ start: "2027-01-06", end: "2027-01-12" }, "week");
  assert.equal(wk.start - parseCivilDate("2027-01-05"), 14 * 3600000);
  assert.equal(wk.end - parseCivilDate("2027-01-12"), 12 * 3600000);
  const day = (date) => occupation({ start: date, end: date }, "day");
  assert.equal(occupationOverlaps(wk, day("2027-01-05")), true);
  assert.equal(occupationOverlaps(wk, day("2027-01-12")), true);
  assert.equal(occupationOverlaps(wk, day("2027-01-13")), false);
  assert.equal(occupationOverlaps(wk, day("2027-01-04")), false);
  assert.equal(occupationOverlaps(wk, occupation({ start: "2027-01-13", end: "2027-01-19" }, "week")), false);
  assert.equal(occupationOverlaps(wk, occupation({ start: "2026-12-30", end: "2027-01-05" }, "week")), false);
});

test("전시가 없는 한 주에는 수요일 하루, 목–일 4일, 월요일 하루가 모두 들어가고 앞뒤 전시와 겹치지 않는다", () => {
  const now = new Date("2027-01-02T00:00Z");
  const week = (start, end) => ({ id: "rental_" + start, data: { startDate: start, endDate: end, format: "week", status: "confirmed" } });
  const { formats } = publicAvailability([week("2027-01-06", "2027-01-12"), week("2027-01-20", "2027-01-26")], now);
  const open = (mode, start) => formats[mode].slots.find((s) => s.start === start).available;
  assert.equal(open("week", "2027-01-13"), true);
  assert.equal(open("four_day", "2027-01-14"), true);
  assert.deepEqual(["2027-01-12", "2027-01-13", "2027-01-18", "2027-01-19"].map((d) => open("day", d)), [false, true, true, false]);
  const tuesday = { id: "rental_day", data: { startDate: "2027-01-19", endDate: "2027-01-19", format: "day", status: "confirmed" } };
  const closed = publicAvailability([tuesday], now).formats.week.slots.filter((s) => !s.available).map((s) => s.start);
  assert.deepEqual(closed, ["2027-01-13", "2027-01-20"], "화요일 하루 대관은 앞뒤 두 주의 전시를 닫는다");
});

test("수요일에 교체하던 때 저장된 목–수 전시는 원래 요일과 시간 그대로 자리를 지킨다", () => {
  const now = new Date("2027-01-02T00:00Z");
  assert.equal(savedFormatMatches("week", "2027-01-14", "2027-01-20"), true);
  assert.equal(savedFormatMatches("week", "2027-01-15", "2027-01-21"), false);
  assert.equal(savedFormatMatches("four_day", "2027-01-13", "2027-01-16"), false);
  for (const format of ["week", undefined]) {
    const saved = { id: "rental_old", data: { startDate: "2027-01-14", endDate: "2027-01-20", status: "payment_pending", ...(format ? { format } : {}) } };
    assert.deepEqual(blockingRanges([saved]), [{ start: "2027-01-14", end: "2027-01-20", format: "week" }]);
    const { formats } = publicAvailability([saved], now);
    assert.deepEqual(formats.week.slots.filter((s) => !s.available).map((s) => s.start), ["2027-01-13", "2027-01-20"]);
    assert.equal(formats.day.slots.find((s) => s.start === "2027-01-12").available, true);
  }
});

test("한 공간의 겹치는 유형을 닫고 마감한 날짜의 카운트는 응답에서도 숨긴다", () => {
  const now = new Date("2027-01-04T02:00Z");
  const records = [
    { id: "private_hold", data: { startDate: "2027-01-06", endDate: "2027-01-12", format: "week", status: "payment_pending", blockTitle: "PRIVATE" } },
    { id: "2027-01-18", data: { endDate: "2027-01-18", status: "planned", manualEntry: true } },
  ];
  const submission = (durationMode, date, endDate) => ({ trackType: "rental", durationMode, date, endDate, status: "review" });
  const data = publicAvailability(records, now, [
    submission("week", "2027-01-06", "2027-01-12"),
    submission("four_day", "2027-01-07", "2027-01-10"),
    submission("day", "2027-01-05", "2027-01-05"),
    submission("week", "2027-01-20", "2027-01-26"),
    submission("four_day", "2027-01-21", "2027-01-24"),
  ]);
  const get = (mode, start) => data.formats[mode].slots.find(s => s.start === start);
  for (const [mode, date] of [["week","2027-01-06"],["four_day","2027-01-07"],["day","2027-01-05"],["day","2027-01-12"],["day","2027-01-18"]]) {
    assert.equal(get(mode,date).available, false);
    assert.equal("submittedCount" in get(mode,date), false);
    assert.equal("reviewCount" in get(mode,date), false);
  }
  assert.equal(get("week","2027-01-13").available, false); // the manual 18th is inside this week
  assert.equal(get("four_day","2027-01-14").available, true);
  assert.equal(get("week","2027-01-20").submittedCount, 1);
  assert.equal(get("four_day","2027-01-21").submittedCount, 1);
  assert.equal(get("four_day","2027-01-21").reviewCount, 1);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|private_hold/);
});
