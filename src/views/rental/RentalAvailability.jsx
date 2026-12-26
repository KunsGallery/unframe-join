import React, { useEffect, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { calendarMonth, emptyWindowNote, openingNote, RENTAL_FORMATS, RENTAL_OPENS_ON, rentalDisplay, SCHEDULE_NOTES, scheduleText, seoulToday, shiftMonth } from "../../lib/rentalDates";
import { eventOutcome, eventRecord, monthDay } from "../../lib/rentalEvent";
import { SelectionDiscount } from "./OpeningEvent";
import "./rentalAvailability.css";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const onMonth = (value) => value.slice(0, 7);
const labelMonth = (value) => value.slice(0, 4) + "년 " + Number(value.slice(5, 7)) + "월";
const dateLabel = (date) => labelMonth(onMonth(date)) + " " + Number(date.slice(8, 10)) + "일";
const visibleCount = (value) => value > 99 ? "99+" : value;
const countsOf = (week) => ({
  submitted: Number.isSafeInteger(week?.submittedCount) && week.submittedCount > 0 ? week.submittedCount : 0,
  review: Number.isSafeInteger(week?.reviewCount) && week.reviewCount > 0 ? week.reviewCount : 0,
});
// Dates nobody has asked about yet show no numbers.
const countText = ({ submitted, review }) => submitted > 0 ? "신청 " + submitted + "건, 심사중 " + review + "건" : "";

function MonthCell({ date, month, today, firstDay, lastDay, weeks, selection, discount, onPick }) {
  const starts = weeks.get(date);
  const active = starts?.available === true;
  const count = countsOf(starts);
  const sale = active && discount && eventOutcome(discount, date) === "applied" ? discount.percent : 0;
  const covering = [...weeks.values()].find((slot) => date >= slot.start && date <= slot.end);
  const outside = onMonth(date) !== month;
  const chosen = Boolean(selection && date >= selection.start && date <= selection.end);
  const closed = Boolean(covering && !covering.available);
  const openRange = date >= firstDay && date <= lastDay;
  const cellLabel = dateLabel(date) + (chosen ? ", 선택한 기간" : closed ? ", 일정 있음" : "");
  const className = [
    "rental-month__cell", outside && "is-edge", !openRange && "is-out",
    closed && "is-closed", chosen && "is-selected", date === today && "is-today",
  ].filter(Boolean).join(" ");
  return (
    <td className={className} data-date={date} data-selected={chosen || undefined}>
      {starts ? (
        <button type="button" className="rental-month__day rental-month__start" disabled={!active}
          aria-label={dateLabel(date) + (active ? [", 문의 가능", sale ? sale + "% 할인" : "", countText(count)].filter(Boolean).join(", ") : ", 일정 있음")}
          aria-pressed={active ? selection?.start === date : undefined}
          onClick={() => onPick(selection?.start === date ? "" : date)}>
          <b className="rental-month__number">{Number(date.slice(8))}</b>
          <span className={"rental-month__badge " + (active ? "is-open" : "is-unavailable")}>{active ? "가능" : "일정 있음"}</span>
          {sale ? <span className="rental-month__sale">-{sale}%</span> : null}
          {active && count.submitted > 0 ? <span className="rental-month__counts"><span data-long={count.submitted > 99 || undefined}>신청 {visibleCount(count.submitted)}</span><span data-long={count.review > 99 || undefined}>심사 {visibleCount(count.review)}</span></span> : null}
        </button>
      ) : (
        <div className="rental-month__day" aria-label={cellLabel}>
          <b className="rental-month__number">{Number(date.slice(8))}</b>
        </div>
      )}
    </td>
  );
}

export default function RentalAvailability({ onContinue }) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [visitedMonth, setVisitedMonth] = useState("");
  const [format, setFormat] = useState("week");
  const [startDate, setStartDate] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/.netlify/functions/rental-availability", { signal: ctl.signal, cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Availability is temporarily unavailable");
        return r.json();
      })
      .then((result) => {
        if (!result?.today || !Object.keys(RENTAL_FORMATS).every((id) => Array.isArray(result.formats?.[id]?.slots))) throw new Error("Unexpected availability response");
        setData(result);
        setError(false);
      })
      .catch(() => { if (!ctl.signal.aborted) setError(true); });
    return () => ctl.abort();
  }, [attempt]);
  const plan = RENTAL_FORMATS[format];
  const calendar = data?.formats?.[format];
  const slots = calendar?.slots;
  const weeks = new Map((slots || []).map((slot) => [slot.start, slot]));
  const selection = weeks.get(startDate)?.available ? weeks.get(startDate) : null;
  const today = data?.today || seoulToday();
  const firstDay = today > RENTAL_OPENS_ON ? today : RENTAL_OPENS_ON;
  const firstMonth = onMonth(firstDay);
  const opening = openingNote(today);
  const discount = eventRecord({ appliedOn: today });
  const emptyNote = data ? emptyWindowNote(format, today) : "";
  const lastDay = slots?.at(-1)?.end || calendar?.horizon || today;
  const endMonth = [firstMonth, onMonth(calendar?.horizon || today), onMonth(lastDay)].sort().at(-1);
  const month = visitedMonth >= firstMonth && visitedMonth <= endMonth ? visitedMonth : firstMonth;
  const monthRows = calendarMonth(month);
  const selectedOutsideMonth = selection && (onMonth(selection.start) !== month || onMonth(selection.end) !== month);

  return (
    <section id="availability" className="rt-section rt-section--joined rt-wrap" aria-labelledby="availability-title">
      <div className="rt-head rv">
        <h2 id="availability-title">OPEN DATES<span className="rt-dot">.</span></h2>
        <p>대관 유형을 고르면 비어 있는 날짜가 보입니다. 문의를 보내도 일정이 바로 확정되지는 않습니다.</p>
        {opening ? <p><b>{opening}</b></p> : null}
      </div>
      <div className="rental-month">
        {error ? (
          <div role="status" className="rental-month__error">
            <p>일정을 확인할 수 없습니다. 다시 불러오거나 기간을 직접 적어 문의해 주세요.</p>
            <button type="button" className="rental-month__link" onClick={() => { setError(false); setData(null); setAttempt((n) => n + 1); }}>다시 불러오기</button>
          </div>
        ) : !data ? <p role="status">가능한 일정을 불러오는 중입니다.</p> : (
          <>
            <div className="rental-month__formats" role="group" aria-label="대관 유형">
              {Object.entries(RENTAL_FORMATS).map(([id, item]) => (
                <button type="button" key={id} aria-pressed={format === id}
                  onClick={() => { setFormat(id); setStartDate(""); }}>
                  <strong>{item.label}</strong><small>{item.notice}</small>
                </button>
              ))}
            </div>
            {SCHEDULE_NOTES[format] ? <p className="rental-month__schedule-note">{SCHEDULE_NOTES[format]}</p> : null}
            {emptyNote ? <p role="status" className="rental-month__schedule-note">{emptyNote}</p> : null}
            {discount ? <p className="rental-month__schedule-note"><b>-{discount.percent}%</b> 표시는 {discount.name} 할인을 받는 날짜입니다. 오늘 신청하면 {monthDay(discount.lastStart)}까지 시작하는 일정에 적용됩니다.</p> : null}
            <div className="rental-month__nav">
              <button type="button" onClick={() => setVisitedMonth(shiftMonth(month, -1))} aria-label="이전 달" disabled={month <= firstMonth}><ChevronLeft size={20} /></button>
              <h3 aria-live="polite">{labelMonth(month)}</h3>
              <button type="button" onClick={() => setVisitedMonth(shiftMonth(month, 1))} aria-label="다음 달" disabled={month >= endMonth}><ChevronRight size={20} /></button>
            </div>
            <table className="rental-month__table" aria-label={labelMonth(month) + " " + plan.label + " 달력"}>
              <thead><tr>{weekdays.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
              <tbody>{monthRows.map((row) => <tr key={row[0]}>{row.map((date) =>
                <MonthCell key={date} date={date} month={month} today={today} firstDay={firstDay} lastDay={lastDay}
                  weeks={weeks} selection={selection} discount={discount} onPick={setStartDate} />
              )}</tr>)}</tbody>
            </table>
            <p className="rental-month__legend">이미 문의가 들어온 날짜에는 신청 건수와 그중 심사 중인 건수를 함께 표시합니다.</p>
            <div className="rental-month__selection" aria-live="polite">
              <div>
                {selection ? <><strong>{rentalDisplay(selection.start, selection.end)}</strong><p>{[plan.label, countText(countsOf(selection))].filter(Boolean).join(" · ")}</p>
                {SCHEDULE_NOTES[format] ? <p>{scheduleText(format, selection.start, selection.end)}</p> : null}
                <SelectionDiscount record={discount} start={selection.start} format={format} /></> :
                  <p>{emptyNote ? "아직 고를 수 있는 날짜가 없습니다." : "문의할 수 있는 날짜를 선택해 주세요."}</p>}
                {selectedOutsideMonth ? <p>선택 기간은 달을 넘겨도 유지됩니다.</p> : null}
              </div>
              <button type="button" className="rt-btn rt-btn--blue" disabled={!selection}
                onClick={() => onContinue({ date: selection.start, endDate: selection.end, durationMode: format, ...(format === "week" ? { purpose: "전시", supportScope: "아직 미정" } : {}), hours: plan.days + "일" })}>
                이 기간 문의하기 <ArrowRight size={16} />
              </button>
            </div>
          </>
        )}
        <button type="button" className="rental-month__link"
          onClick={() => onContinue({ durationMode: "flexible" })}>팝업·촬영이거나 기간이 미정이라면 개별 문의하기</button>
      </div>
    </section>
  );
}
