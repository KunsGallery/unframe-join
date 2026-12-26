import React from "react";
import { rentalDisplay } from "../../lib/rentalDates";
import { eventSummary } from "../../lib/rentalEvent";

export default function InquiryAnswers({ application }) {
  const app = application;
  const fields = app.trackType === "collaboration"
    ? [["제안 제목", app.title], ["팀 / 브랜드명", app.organization], ["담당자 이름", app.name], ["연락처", app.phone], ["회신 이메일", app.email || app.applicantEmail], ["협업 분야", app.category], ["아이디어와 목표", app.idea], ["희망하는 UNFRAME의 역할", app.desiredRole], ["일정 / 예산 메모", app.timelineBudget], ["소개 자료 / 참고 링크", app.referenceUrl]]
    : [["문의 제목", app.title], ["이용 목적", app.purpose], ["팀 / 브랜드명", app.organization], ["담당자 이름", app.name], ["연락처", app.phone], ["회신 이메일", app.email || app.applicantEmail], ["희망 날짜", rentalDisplay(app.date, app.endDate) || app.date || "미정"], ["이용 시간 / 기간", app.hours || "미정"], ["예상 인원", app.attendees || "미정"], ["예산 범위", app.budget || "미정"], ["공간 활용 계획", app.plan], ["반입 장비 / 설치 요청", app.equipment]];
  if (app.inquiryType === "space-rental") fields.splice(10, 0, ["필요한 지원 범위", app.supportScope || "공간 이용"]);
  if (app.school || app.degreeCourse) fields.splice(11, 0, ["학교 / 학위 과정", [app.school, app.degreeCourse].filter(Boolean).join(" · ")]);
  if (app.openingDiscount) fields.splice(11, 0, ["오픈 기념 할인", eventSummary(app.openingDiscount, app.rentalStartDate || app.date)]);
  if (app.attendant) fields.splice(11, 0, ["전시장 지킴이", app.attendant]);
  return <dl className="min-w-0 divide-y divide-zinc-200">{fields.map(([label, value]) => (
    <div key={label} className="grid min-w-0 gap-2 py-4 sm:grid-cols-[160px_minmax(0,1fr)]">
      <dt className="text-sm font-semibold text-zinc-600">{label}</dt>
      <dd className="min-w-0 whitespace-pre-wrap break-words text-sm leading-7 text-zinc-900">{value || "-"}</dd>
    </div>
  ))}</dl>;
}
