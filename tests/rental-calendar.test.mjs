import assert from "node:assert/strict";
import test from "node:test";
import { calendarMonth, civilAdd, parseCivilDate, rentalHorizon, rentalWeeks, seoulToday } from "../src/lib/rentalDates.js";
import { publicAvailability, overlaps, blockingRanges, validateWeekRequest } from "../netlify/functions/_lib/rentalCalendar.mjs";

test("한국 기준 자정, 윤일, 연말과 달 말일을 처리한다", () => {
  assert.equal(seoulToday(new Date("2027-01-06T14:59:59Z")), "2027-01-06");
  assert.equal(seoulToday(new Date("2027-01-06T15:00:00Z")), "2027-01-07");
  assert.equal(civilAdd("2026-12-31", 6), "2027-01-06");
  assert.equal(parseCivilDate("2027-02-29"), null);
  assert.equal(civilAdd("2028-02-29", 1), "2028-03-01");
  assert.equal(rentalHorizon("2027-05-31"), "2028-02-29");
});

test("목요일부터 수요일, 인접 주는 겹치지 않고 같은 날은 겹친다", () => {
  const [a, b] = rentalWeeks("2027-01-07", "2027-01-14");
  assert.deepEqual(a, { start: "2027-01-07", end: "2027-01-13" });
  assert.equal(overlaps(a, b), false);
  assert.equal(overlaps(a, { ...b, start: a.end }), true);
  assert.equal(validateWeekRequest(a.start, a.end, new Date("2027-01-06T15:00Z")), true);
  assert.equal(validateWeekRequest("2027-01-08", "2027-01-14", new Date("2027-01-06T15:00Z")), false);
  assert.equal(validateWeekRequest("2026-12-31", "2027-01-06", new Date("2027-01-06T15:00Z")), false);
});

test("공개 응답은 기간과 가능 여부만 표시하고 오래된 미결제 일정도 차단한다", () => {
  const data = publicAvailability([
    { id: "2027-01-09", data: { status: "confirmed", confirmedArtist: "PRIVATE_ARTIST", confirmedTitle: "PRIVATE_TITLE" } },
    { id: "rental_private", data: { status: "payment_pending", startDate: "2027-01-21", endDate: "2027-01-27", updatedAt: new Date("2026-01-01"), applicationId: "PRIVATE_APP" } },
    { id: "미정", data: { status: "confirmed" } },
  ], new Date("2027-01-06T15:00Z"));
  assert.deepEqual(data.weeks.slice(0, 4).map((x) => x.available), [false, false, false, true]);
  assert.equal(JSON.stringify(data).includes("PRIVATE"), false);
  assert.deepEqual(Object.keys(data.weeks[0]), ["start", "end", "available", "submittedCount", "reviewCount"]);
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
