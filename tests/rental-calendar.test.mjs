import assert from "node:assert/strict";
import test from "node:test";
import { calendarMonth, civilAdd, emptyWindowNote, formatHorizon, formatSlots, openingNote, parseCivilDate, RENTAL_OPENS_ON, rentalHorizon, rentalWeeks, scheduleText, seoulToday, validateFormatRequest } from "../src/lib/rentalDates.js";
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
  const [a, b] = rentalWeeks("2028-01-05", "2028-01-13");
  assert.deepEqual(a, { start: "2028-01-06", end: "2028-01-12" });
  assert.equal(overlaps(a, b), false);
  assert.equal(overlaps(a, { ...b, start: a.end }), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2028-01-05T14:59Z")), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2028-01-05T15:00Z")), false, "설치하는 수요일이 지나면 받지 않는다");
  assert.equal(validateWeekRequest("2028-01-07", "2028-01-13", new Date("2028-01-05T15:00Z")), false);
  assert.equal(validateWeekRequest("2027-12-30", "2028-01-05", new Date("2028-01-05T15:00Z")), false);
});

test("공개 응답은 기간과 가능 여부만 표시하고 오래된 미결제 일정도 차단한다", () => {
  const data = publicAvailability([
    { id: "2028-01-08", data: { status: "confirmed", confirmedArtist: "PRIVATE_ARTIST", confirmedTitle: "PRIVATE_TITLE" } },
    { id: "rental_private", data: { status: "payment_pending", startDate: "2028-01-20", endDate: "2028-01-26", updatedAt: new Date("2026-12-31"), applicationId: "PRIVATE_APP" } },
    { id: "미정", data: { status: "confirmed" } },
  ], new Date("2028-01-04T15:00Z"));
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
  const standard = { trackType: "rental", durationMode: "week", date: "2027-12-30", endDate: "2028-01-05", name: "PRIVATE NAME" };
  const now = new Date("2027-12-15T12:00Z");
  const { weeks } = publicAvailability([], now, [
    { ...standard, status: "review" }, { ...standard, status: "payment_pending" },
    { ...standard, status: "confirmed" }, { ...standard, status: "rejected" },
    { ...standard, status: "review", durationMode: "flexible" },
    { ...standard, status: "review", trackType: "open-call" },
    { ...standard, status: "review", endDate: "2028-01-04" },
    { ...standard, status: "review", date: "2028-01-06", endDate: "2028-01-12" },
  ]);
  assert.deepEqual(weeks.find(w => w.start === standard.date), {
    start: "2027-12-30", end: "2028-01-05", available: true, submittedCount: 4, reviewCount: 1,
  });
  assert.equal(weeks.find(w => w.start === "2028-01-06").submittedCount, 1);
  assert.doesNotMatch(JSON.stringify(weeks), /PRIVATE/);
});

test("대관 유형별 KST 시작일과 공개 범위를 적용한다", () => {
  const now = new Date("2027-12-15T15:00:00Z");
  const today = seoulToday(now);
  assert.equal(today, "2027-12-16");
  assert.equal(formatHorizon("week", today), "2028-09-16");
  assert.equal(formatHorizon("four_day", today), "2028-02-10");
  assert.equal(formatHorizon("day", today), "2028-01-13");
  assert.deepEqual(formatSlots("four_day", today)[0], { start: "2027-12-23", end: "2027-12-26" }, "설치하는 수요일이 지난 주는 열지 않는다");
  assert.deepEqual(formatSlots("four_day", "2027-12-15")[0], { start: "2027-12-16", end: "2027-12-19" });
  assert.equal(validateFormatRequest("four_day", "2027-12-16", "2027-12-19", now), false);
  assert.deepEqual(formatSlots("day", today).slice(0, 3).map((s) => s.start), ["2027-12-20", "2027-12-21", "2027-12-27"], "하루 대관은 월·화요일만 연다");
  assert.equal(validateFormatRequest("four_day", "2028-02-10", "2028-02-13", now), true);
  assert.equal(validateFormatRequest("four_day", "2028-02-17", "2028-02-20", now), false);
  assert.equal(validateFormatRequest("day", "2028-01-11", "2028-01-11", now), true);
  assert.equal(validateFormatRequest("day", "2028-01-12", "2028-01-12", now), false, "수요일");
  assert.equal(validateFormatRequest("day", "2028-01-17", "2028-01-17", now), false);
  assert.equal(validateFormatRequest("day", "2027-12-20", "2027-12-21", now), false);
  assert.equal(validateFormatRequest("four_day", "2027-12-17", "2027-12-20", now), false);
});

test("대관은 여는 날부터만 받고, 설치일도 그날 이후여야 한다", () => {
  assert.equal(RENTAL_OPENS_ON, "2027-02-01");
  const now = new Date("2026-12-26T00:00:00Z");
  const today = seoulToday(now);
  assert.deepEqual(formatSlots("week", today)[0], { start: "2027-02-04", end: "2027-02-10" });
  assert.deepEqual(formatSlots("four_day", today).map((s) => s.start), ["2027-02-04", "2027-02-11", "2027-02-18"]);
  assert.deepEqual(formatSlots("day", today), []);
  assert.deepEqual(formatSlots("day", "2027-01-03"), []);
  assert.deepEqual(formatSlots("day", "2027-01-04").map((s) => s.start), ["2027-02-01"]);
  assert.deepEqual(formatSlots("day", "2027-01-05").map((s) => s.start), ["2027-02-01", "2027-02-02"]);
  assert.equal(validateFormatRequest("week", "2027-01-28", "2027-02-03", now), false, "설치일이 1월 27일");
  assert.equal(validateFormatRequest("week", "2027-02-04", "2027-02-10", now), true);
  assert.equal(validateFormatRequest("four_day", "2027-01-28", "2027-01-31", now), false);
  assert.equal(validateFormatRequest("day", "2027-01-26", "2027-01-26", new Date("2027-01-10T00:00:00Z")), false);
  assert.equal(validateFormatRequest("day", "2027-02-01", "2027-02-01", new Date("2027-01-10T00:00:00Z")), true);
  assert.deepEqual(formatSlots("week", "2027-02-03")[0], { start: "2027-02-04", end: "2027-02-10" });
  assert.deepEqual(formatSlots("week", "2027-02-04")[0], { start: "2027-02-11", end: "2027-02-17" }, "연 뒤에는 오늘을 기준으로 한다");
});

test("여는 날 전에만 안내를 보이고, 고를 날짜가 없으면 언제부터인지 적는다", () => {
  assert.match(openingNote("2026-12-26"), /2027년 2월 1일부터/);
  assert.equal(openingNote("2027-01-31") !== "", true);
  assert.equal(openingNote("2027-02-01"), "");
  assert.match(emptyWindowNote("day", "2026-12-26"), /2월 1일부터 .*1월 4일부터/);
  assert.equal(emptyWindowNote("day", "2027-01-04"), "");
  assert.equal(emptyWindowNote("four_day", "2026-12-26"), "");
  assert.equal(emptyWindowNote("week", "2026-12-26"), "");
});

test("수요일 설치·철수와 하루 대관이 겹치며 인접한 두 주간 전시는 겹치지 않는다", () => {
  const wk = occupation({ start: "2028-01-06", end: "2028-01-12" }, "week");
  assert.equal(wk.start - parseCivilDate("2028-01-05"), 14 * 3600000);
  assert.equal(wk.end - parseCivilDate("2028-01-12"), 12 * 3600000);
  const day = (date) => occupation({ start: date, end: date }, "day");
  assert.equal(occupationOverlaps(wk, day("2028-01-05")), true);
  assert.equal(occupationOverlaps(wk, day("2028-01-12")), true);
  assert.equal(occupationOverlaps(wk, day("2028-01-04")), false);
  assert.equal(occupationOverlaps(wk, occupation({ start: "2028-01-13", end: "2028-01-19" }, "week")), false);
  assert.equal(occupationOverlaps(wk, occupation({ start: "2027-12-30", end: "2028-01-05" }, "week")), false);
});

test("4일 대관은 수요일 오후 2시부터 일요일 오후 8시까지 쓰고, 월·화요일 하루 대관은 비워 둔다", () => {
  const four = occupation({ start: "2028-01-13", end: "2028-01-16" }, "four_day");
  assert.equal(four.start - parseCivilDate("2028-01-12"), 14 * 3600000);
  assert.equal(four.end - parseCivilDate("2028-01-16"), 20 * 3600000);
  const now = new Date("2028-01-01T00:00Z");
  const saved = (start, end, format) => ({ id: "rental_" + start, data: { startDate: start, endDate: end, format, status: "confirmed" } });
  const { formats } = publicAvailability([saved("2028-01-13", "2028-01-16", "four_day")], now);
  const closed = (mode) => formats[mode].slots.filter((s) => !s.available).map((s) => s.start);
  assert.deepEqual(closed("day"), []);
  assert.equal(formats.day.slots.some((s) => s.start === "2028-01-17"), true);
  assert.deepEqual(closed("week"), ["2028-01-13"], "앞뒤 주 7일 전시는 수요일을 나눠 쓴다");
  assert.deepEqual(closed("four_day"), ["2028-01-13"]);
  const week = (start, end) => occupation({ start, end }, "week");
  assert.equal(occupationOverlaps(four, week("2028-01-06", "2028-01-12")), false);
  assert.equal(occupationOverlaps(four, week("2028-01-20", "2028-01-26")), false);
  assert.equal(occupationOverlaps(four, week("2028-01-13", "2028-01-19")), true);
});

test("하루 대관을 먼저 확정하면 그날 자리를 쓰는 대관만 닫는다", () => {
  const now = new Date("2028-01-01T00:00Z");
  const closed = (date) => {
    const { formats } = publicAvailability([{ id: "rental_day", data: { startDate: date, endDate: date, format: "day", status: "confirmed" } }], now);
    return ["week", "four_day"].map((mode) => formats[mode].slots.filter((s) => !s.available).map((s) => s.start));
  };
  // 수요일은 더 받지 않지만, 수요일로 저장된 기록이 있어도 달력은 그대로 열린다.
  assert.deepEqual(closed("2028-01-12"), [["2028-01-06", "2028-01-13"], ["2028-01-13"]]);
  assert.deepEqual(closed("2028-01-17"), [["2028-01-13"], []]);
  assert.deepEqual(closed("2028-01-18"), [["2028-01-13"], []]);
});

test("설치·이용·철수 날짜를 유형에 맞게 적고, 설치일이 따로 없는 유형에는 적지 않는다", () => {
  const text = (...args) => scheduleText(...args)?.replaceAll("\u00a0", " ").replaceAll("\u2060", "") ?? null;
  assert.equal(text("week", "2027-12-30", "2028-01-05"), "설치 2027-12-29 오후 2시부터 · 전시 2027-12-30 ~ 2028-01-04 · 철수 2028-01-05 낮 12시까지");
  assert.equal(text("four_day", "2027-12-30", "2028-01-02"), "설치 2027-12-29 오후 2시부터 · 이용 2027-12-30 ~ 2028-01-02 오후 5시 · 철수 2028-01-02 오후 8시까지");
  assert.equal(text("day", "2027-12-27", "2027-12-27"), null);
  assert.equal(text("flexible", "2027-12-27", "2027-12-27"), null);
  assert.equal(text(undefined, null, null), null);
});

test("한 공간의 겹치는 유형을 닫고 마감한 날짜의 카운트는 응답에서도 숨긴다", () => {
  const now = new Date("2028-01-03T02:00Z");
  const records = [
    { id: "private_hold", data: { startDate: "2028-01-06", endDate: "2028-01-12", format: "week", status: "payment_pending", blockTitle: "PRIVATE" } },
    { id: "2028-01-17", data: { endDate: "2028-01-17", status: "planned", manualEntry: true } },
  ];
  const submission = (durationMode, date, endDate) => ({ trackType: "rental", durationMode, date, endDate, status: "review" });
  const data = publicAvailability(records, now, [
    submission("week", "2028-01-06", "2028-01-12"),
    submission("four_day", "2028-01-06", "2028-01-09"),
    submission("day", "2028-01-17", "2028-01-17"),
    submission("week", "2028-01-20", "2028-01-26"),
    submission("four_day", "2028-01-20", "2028-01-23"),
  ]);
  const get = (mode, start) => data.formats[mode].slots.find(s => s.start === start);
  for (const [mode, date] of [["week","2028-01-06"],["four_day","2028-01-06"],["day","2028-01-17"]]) {
    assert.equal(get(mode,date).available, false);
    assert.equal("submittedCount" in get(mode,date), false);
    assert.equal("reviewCount" in get(mode,date), false);
  }
  assert.equal(get("week","2028-01-13").available, false); // the manual 18th is inside this week
  assert.equal(get("four_day","2028-01-13").available, true);
  assert.equal(get("week","2028-01-20").submittedCount, 1);
  assert.equal(get("four_day","2028-01-20").submittedCount, 1);
  assert.equal(get("four_day","2028-01-20").reviewCount, 1);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|private_hold/);
});
