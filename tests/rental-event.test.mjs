import assert from "node:assert/strict";
import test from "node:test";
import { discountTarget, PROGRAMS, programFromScope, programScope } from "../src/constants/programs.js";
import { discounted, eventFaq, eventOutcome, eventRecord, eventSummary, eventTier, priceText, RENTAL_EVENT, tierTerms } from "../src/lib/rentalEvent.js";
import { seoulToday } from "../src/lib/rentalDates.js";

const week = (appliedOn, supportScope = "전시 프로그램: UN-FRAME") => eventRecord({ appliedOn, ...discountTarget({ durationMode: "week", supportScope }) });

test("신청한 날에 맞는 할인 하나만 고르고, 행사가 끝나면 없다", () => {
  assert.deepEqual([eventTier("2026-12-26"), eventTier("2027-01-31"), eventTier("2027-02-01"), eventTier("2027-04-30")].map((t) => t.percent), [20, 20, 10, 10]);
  assert.equal(eventTier("2027-05-01"), null);
  assert.equal(week("2027-05-01"), null);
  assert.deepEqual(eventFaq("2027-05-01"), []);
  // The change of day is Korea's midnight, not the server's.
  assert.equal(eventTier(seoulToday(new Date("2027-01-31T14:59:59Z"))).percent, 20);
  assert.equal(eventTier(seoulToday(new Date("2027-01-31T15:00:00Z"))).percent, 10);
});

test("가격은 올라가기만 한다", () => {
  const percents = RENTAL_EVENT.tiers.map((tier) => tier.percent);
  assert.deepEqual(percents, [...percents].sort((a, b) => b - a));
  const ends = RENTAL_EVENT.tiers.map((tier) => tier.applyBy);
  assert.deepEqual(ends, [...ends].sort());
  assert.deepEqual(RENTAL_EVENT.tiers.map((tier) => tierTerms(tier)), ["1월 31일까지 신청, 2~4월 시작", "2~4월 시작"]);
});

test("4월 30일까지 시작하면 할인, 5월부터는 1월에 신청해도 정가", () => {
  const record = week("2027-01-10");
  assert.equal(eventOutcome(record, "2027-02-04"), "applied");
  assert.equal(eventOutcome(record, "2027-04-29"), "applied", "5월 5일에 끝나도 시작일로 본다");
  assert.equal(eventOutcome(record, "2027-04-30"), "applied");
  assert.equal(eventOutcome(record, "2027-05-01"), "full_price");
  assert.equal(eventOutcome(record, ""), "pending");
  assert.equal(eventOutcome(record, "봄쯤"), "pending");
});

test("할인하는 세 프로그램의 할인가", () => {
  const open = PROGRAMS.filter((program) => !program.specialPrice);
  assert.deepEqual(open.map(({ price }) => [discounted(price, 20), discounted(price, 10)]), [[152, 171], [200, 225], [248, 279]]);
  assert.equal(priceText(discounted(130, 15)), "110.5만원");
  assert.ok(PROGRAMS.every((program) => programFromScope(programScope(program)) === program));
  assert.equal(programFromScope("공간 이용"), null);
});

test("한 줄 요약은 정한 날짜를 따르고, 신청한 날의 비율은 그대로 둔다", () => {
  const early = week("2027-01-31");
  assert.equal(eventSummary(early, "2027-03-04"), "초기 신청 20% 할인 · UN-FRAME 250만원 → 200만원");
  assert.equal(eventSummary(early, "2027-04-01"), "초기 신청 20% 할인 · UN-FRAME 250만원 → 200만원");
  assert.equal(eventSummary(early, "2027-05-06"), "정가 · 할인 기간 밖에 시작하는 일정 · UN-FRAME 250만원");
  assert.match(eventSummary(early, ""), /초기 신청 20% 대상 · 시작일이 4월 30일 안으로/);
  assert.equal(eventSummary(week("2027-02-01"), "2027-03-04"), "첫 시즌 10% 할인 · UN-FRAME 250만원 → 225만원");
});

test("견적으로 정하는 대관에는 프로그램 금액을 붙이지 않는다", () => {
  const scope = "전시 프로그램: UN-FRAME";
  assert.equal(discountTarget({ durationMode: "four_day", supportScope: scope }).offer, null);
  assert.equal(discountTarget({ durationMode: "day", supportScope: scope }).offer, null);
  assert.equal(discountTarget({ durationMode: "flexible", supportScope: scope }).offer.price, 250);
  assert.equal(eventSummary(week("2027-01-10", "공간 이용"), "2027-03-04"), "초기 신청 20% 할인 · 견적 금액에서 할인");
});

test("학위청구전 특별가인 FOR-CONTEXT는 언제, 어떤 기간으로 신청해도 할인하지 않는다", () => {
  assert.deepEqual(PROGRAMS.filter((program) => program.specialPrice).map(({ name, price, insteadId }) => [name, price, insteadId]), [["FOR-CONTEXT", 130, "on-stage"]]);
  for (const durationMode of ["week", "four_day", "day", "flexible", undefined]) {
    for (const appliedOn of ["2027-01-10", "2027-03-10"]) {
      assert.equal(eventRecord({ appliedOn, ...discountTarget({ durationMode, supportScope: "전시 프로그램: FOR-CONTEXT" }) }), null);
    }
  }
  assert.match(eventFaq("2027-01-10")[0].answer, /FOR-CONTEXT/);
  assert.ok(eventFaq("2027-01-10")[0].answer.endsWith(RENTAL_EVENT.without));
});

test("프로그램 카드에서 온 문의와 달력에서 온 문의가 같은 할인을 받는다", () => {
  const of = (durationMode) => eventRecord({ appliedOn: "2027-01-10", ...discountTarget({ durationMode, supportScope: "전시 프로그램: ON-STAGE" }) });
  assert.deepEqual(of("flexible"), of("week"));
});

test("다른 공간의 가격과 행사 설정으로도 쓸 수 있고, 저장한 기록은 설정이 바뀌어도 그대로 읽힌다", () => {
  const other = { id: "other", name: "다른 행사", firstStart: "2028-03-01", lastStart: "2028-03-31", tiers: [{ id: "a", label: "첫 달", percent: 30, applyBy: "2028-02-15" }] };
  assert.equal(eventTier("2028-02-16", other), null);
  const record = eventRecord({ appliedOn: "2028-02-01", offer: { name: "두 주", price: 100 } }, other);
  assert.equal(eventOutcome(record, "2028-03-31"), "applied");
  assert.equal(eventOutcome(record, "2028-04-01"), "full_price");
  assert.equal(eventSummary(record, "2028-03-02"), "첫 달 30% 할인 · 두 주 100만원 → 70만원");
  assert.match(eventFaq("2028-02-01", other)[0].answer, / 3월에 시작하는 일정/);
  assert.doesNotMatch(eventFaq("2028-02-01", { ...other, without: undefined })[0].answer, /undefined/);
});
