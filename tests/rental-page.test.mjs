import test from "node:test";
import assert from "node:assert/strict";
import { PROGRAMS, SHARED_PROGRAM_DETAILS, resolveScheduleProgram } from "../src/constants/programs.js";
import { ATTENDANT_OPTION, INCLUDED_ITEMS, RENTAL_FAQ, RENTAL_SECTIONS } from "../src/constants/rental.js";
import { cubicBezier, planQuestionTop, restingTop } from "../src/views/rental/faqFlow.js";

test("program prices are the ones shown to visitors", () => {
  assert.deepEqual(PROGRAMS.map(({ name, price }) => [name, price]), [
    ["FOR-CONTEXT", 130],
    ["ON-STAGE", 190],
    ["UN-FRAME", 250],
    ["BEYOND-VIEW", 310],
  ]);
});

test("re-saving a schedule keeps the program price agreed at the time", () => {
  const agreed = { id: "un-frame", name: "UN-FRAME", price: 280 };
  assert.equal(resolveScheduleProgram(agreed, "un-frame"), agreed);
  assert.equal(resolveScheduleProgram(agreed, "beyond-view").price, 310);
  assert.equal(resolveScheduleProgram(null, "un-frame").price, 250);
  assert.equal(resolveScheduleProgram(agreed, ""), null);
});

test("rental content is complete", () => {
  assert.equal(RENTAL_FAQ.length, 10);
  assert.ok(RENTAL_FAQ.every((item) => item.question && item.answer));
  assert.equal(new Set(RENTAL_SECTIONS.map((section) => section.href)).size, RENTAL_SECTIONS.length);
});

test("an attendant is offered as an extra, never as something every program includes", () => {
  const included = JSON.stringify([PROGRAMS, SHARED_PROGRAM_DETAILS, INCLUDED_ITEMS]);
  assert.doesNotMatch(included, /상주|지킴이/);
  assert.doesNotMatch(JSON.stringify(RENTAL_FAQ), /상주/);
  assert.match(ATTENDANT_OPTION.fee, /하루 5만원.*직원 일정이 되는 날만/);
  assert.match(RENTAL_FAQ.find((item) => item.question.includes("추가 비용")).answer, /지킴이/);
});

test("the easing curve starts, ends and only moves forward", () => {
  const ease = cubicBezier(0.2, 0.7, 0.2, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  let previous = 0;
  for (let i = 1; i <= 50; i += 1) {
    const value = ease(i / 50);
    assert.ok(value >= previous);
    previous = value;
  }
  assert.ok(Math.abs(cubicBezier(0.25, 0.25, 0.75, 0.75)(0.4) - 0.4) < 1e-4);
});

test("a question rests centred under the fixed bar, or just below it when too tall", () => {
  assert.equal(restingTop({ blockHeight: 140, inset: 60, viewportHeight: 900 }), 410);
  assert.equal(restingTop({ blockHeight: 800, inset: 60, viewportHeight: 844 }), 76);
});

test("the pressed question's target accounts for answers that close and the ends of the page", () => {
  const base = {
    questionTop: 500, questionHeight: 60, answerHeight: 80, openAnswerHeight: 0,
    closingAbove: 80, closingTotal: 80, scrollY: 3000, documentHeight: 8000, viewportHeight: 900, inset: 60,
  };
  assert.equal(planQuestionTop(base), 410);
  // Nothing left to scroll below: the page stops at its end.
  assert.equal(planQuestionTop({ ...base, documentHeight: 3900 }), 420);
  // Nothing left to scroll above.
  assert.equal(planQuestionTop({ ...base, scrollY: 0, questionTop: 200, closingAbove: 0, closingTotal: 0 }), 200);
});
