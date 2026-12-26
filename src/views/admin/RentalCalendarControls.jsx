import React, { useState } from "react";
import { callSalonFunction } from "../../lib/salonApi";
import { isStructuredRental, parseCivilDate, RENTAL_FORMATS, rentalDisplay, SCHEDULE_NOTES, scheduleText, seoulToday } from "../../lib/rentalDates";
import { discountTarget, programFromScope } from "../../constants/programs";
import { eventRecord, eventSummary } from "../../lib/rentalEvent";

const fieldClass = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";
const actionClass = "rounded-lg bg-[#004aad] px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
// Inquiries sent before the event was announced carry no record. They count from the day they were sent.
const discountOf = (app) => {
  if (app.openingDiscount || app.inquiryType !== "space-rental") return app.openingDiscount ?? null;
  const sentAt = app.submittedAt?.toDate?.();
  return sentAt ? eventRecord({ appliedOn: seoulToday(sentAt), ...discountTarget(app) }) : null;
};
export default function RentalCalendarControls({ app }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [paymentReference, setPaymentReference] = useState("");
  const [releaseVerified, setReleaseVerified] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [format, setFormat] = useState(() => isStructuredRental(app.durationMode) ? app.durationMode : "flexible");
  const hasBlock = Boolean(app.rentalStartDate && app.rentalEndDate);
  const schedule = scheduleText(app.rentalFormat, app.rentalStartDate, app.rentalEndDate);
  const discount = discountOf(app);
  const program = programFromScope(app.supportScope);
  const pending = app.status === "payment_pending";
  const confirmed = app.status === "confirmed";
  const apply = async (action, fields) => {
    setBusy(true);
    setError("");
    try {
      await callSalonFunction("manage-rental-calendar", {
        applicationId: app.id, version: app.calendarVersion || 0, action, ...fields,
      });
      setPaymentVerified(false);
      setPaymentReference("");
      setReleaseVerified(false);
    } catch (e) { setError(e.message || "예약 업데이트에 실패했습니다."); }
    finally { setBusy(false); }
  };

  if (["rejected", "cancelled"].includes(app.status)) return null;
  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm" aria-label="대관 일정 관리">
      <h5 className="font-bold">대관 일정 및 결제 확인</h5>
      {confirmed && !hasBlock ? <p>이전 방식으로 확정된 문의입니다. 기존 운영 일정과 먼저 대조해 주세요.</p> : null}
      {hasBlock ? <div>
        <p className="font-semibold">{rentalDisplay(app.rentalStartDate, app.rentalEndDate)} · {confirmed ? "예약 확정" : "결제 대기"}</p>
        {schedule ? <p>{schedule}</p> : null}
      </div> : null}
      {program?.specialPrice ? <p className="rounded-lg bg-[#004aad]/10 px-3 py-2 text-[#004aad]"><b>{program.name} {program.price}만원</b> {program.specialPrice}, 할인 없음 · {[app.school, app.degreeCourse].filter(Boolean).join(" · ") || "학교와 학위 과정 확인 필요"}</p> : null}
      {discount ? <p className="rounded-lg bg-[#004aad]/10 px-3 py-2 text-[#004aad]"><b>오픈 기념</b> {eventSummary(discount, app.rentalStartDate || startDate || app.date)}</p> : null}
      {!pending && !confirmed ? (
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void apply("hold", { startDate, endDate, format }); }}>
          <p>희망: {rentalDisplay(app.date, app.endDate) || app.date || "미정"}{app.hours ? " · " + app.hours : ""}. 운영팀이 합의한 날짜를 입력해 주세요.</p>
          <label className="block">일정 유형<select className={fieldClass} value={format} onChange={(e) => setFormat(e.target.value)}>
            {Object.entries(RENTAL_FORMATS).map(([id, plan]) => <option key={id} value={id}>{plan.label}</option>)}
            <option value="flexible">개별 일정</option>
          </select></label>
          {SCHEDULE_NOTES[format] ? <p>시작일은 목요일, 종료일은 {format === "week" ? "다음 수요일" : "일요일"}로 넣어 주세요. {SCHEDULE_NOTES[format]}. 이 시간 전체를 확보합니다.</p> : <p>선택한 시작일부터 종료일까지 날짜 단위로 공간을 확보합니다.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <label>확정할 시작일<input type="date" className={fieldClass} required min={seoulToday()} value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
            <label>확정할 종료일<input type="date" className={fieldClass} required min={startDate || seoulToday()} value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
          </div>
          <button className={actionClass} disabled={busy || parseCivilDate(startDate) === null || parseCivilDate(endDate) === null}>일정 확보 · 결제 대기로 전환</button>
        </form>
      ) : null}
      {pending && hasBlock ? (
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void apply("confirm", { paymentVerified, paymentReference }); }}>
          <p>아임웹에서 주문별 결제를 요청한 뒤 실제 입금/결제와 계약을 확인해 주세요. 일정은 자동으로 해제되지 않습니다.</p>
          <label className="block">아임웹 주문번호 또는 내부 확인 번호<input className={fieldClass} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} required pattern="[A-Za-z0-9_\-]{2,120}" /></label>
          <label className="flex items-start gap-2"><input type="checkbox" checked={paymentVerified} onChange={(e) => setPaymentVerified(e.target.checked)} />실제 결제와 계약을 확인했습니다.</label>
          <button className={actionClass} disabled={busy || !paymentVerified || !paymentReference.trim()}>결제 확인 · 일정 확정</button>
        </form>
      ) : null}
      {hasBlock && (pending || confirmed) ? (
        <div className="space-y-2 border-t border-zinc-200 pt-3">
          <label className="flex items-start gap-2"><input type="checkbox" checked={releaseVerified} onChange={(e) => setReleaseVerified(e.target.checked)} />결제 요청이 없거나 취소·환불이 완료되었습니다.</label>
          <button type="button" disabled={busy || !releaseVerified} className="rounded-lg border border-zinc-300 bg-white px-3 py-2 font-semibold disabled:opacity-50"
            onClick={() => { if (window.confirm("확보한 일정을 해제하고 문의 검토 상태로 돌릴까요?")) void apply("release", { releaseVerified }); }}>일정 해제</button>
        </div>
      ) : null}
      {error ? <p className="font-semibold text-red-800" role="alert">{error}</p> : null}
    </section>
  );
}
