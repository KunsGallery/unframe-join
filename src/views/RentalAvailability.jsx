import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { calendarMonth, civilAdd, RENTAL_FORMATS, rentalDisplay, seoulToday, shiftMonth } from "../lib/rentalDates";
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
const countText = ({ submitted, review }) => "신청 " + submitted + "건, 심사중 " + review + "건";

function MonthCell({ date, month, today, lastDay, weeks, selection, onPick }) {
  const starts = weeks.get(date);
  const active = starts?.available === true;
  const count = countsOf(starts);
  const covering = [...weeks.values()].find((slot) => date >= slot.start && date <= slot.end);
  const outside = onMonth(date) !== month;
  const chosen = Boolean(selection && date >= selection.start && date <= selection.end);
  const closed = Boolean(covering && !covering.available);
  const openRange = date >= today && date <= lastDay;
  const cellLabel = dateLabel(date) + (chosen ? ", 선택한 기간" : closed ? ", 일정 있음" : "");
  const className = [
    "rental-month__cell", outside && "is-edge", !openRange && "is-out",
    closed && "is-closed", chosen && "is-selected", date === today && "is-today",
  ].filter(Boolean).join(" ");
  return (
    <td className={className} data-date={date} data-selected={chosen || undefined}>
      {starts ? (
        <button type="button" className="rental-month__day rental-month__start" disabled={!active}
          aria-label={dateLabel(date) + (active ? ", 문의 가능, " + countText(count) : ", 일정 있음")}
          aria-pressed={active ? selection?.start === date : undefined}
          onClick={() => onPick(selection?.start === date ? "" : date)}>
          <b className="rental-month__number">{Number(date.slice(8))}</b>
          <span className={"rental-month__badge " + (active ? "is-open" : "is-unavailable")}>{active ? "가능" : "일정 있음"}</span>
          {active ? <span className="rental-month__counts"><span data-long={count.submitted > 99 || undefined}>신청 {visibleCount(count.submitted)}</span><span data-long={count.review > 99 || undefined}>심사 {visibleCount(count.review)}</span></span> : null}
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
        if (!Array.isArray(result?.weeks) || !result.today || !result.horizon) throw new Error("Unexpected availability response");
        setData(result);
        setError(false);
      })
      .catch(() => { if (!ctl.signal.aborted) setError(true); });
    return () => ctl.abort();
  }, [attempt]);
  const plan = RENTAL_FORMATS[format];
  const calendar = data?.formats?.[format] || (format === "week" && data ? { horizon: data.horizon, slots: data.weeks } : null);
  const slots = calendar?.slots;
  const weeks = useMemo(() => new Map((slots || []).map((slot) => [slot.start, slot])), [slots]);
  const selection = weeks.get(startDate)?.available ? weeks.get(startDate) : null;
  const today = data?.today || seoulToday();
  const currentMonth = onMonth(today);
  const lastDay = slots?.at(-1)?.end || calendar?.horizon || today;
  const endMonth = [onMonth(calendar?.horizon || today), onMonth(lastDay)].sort().at(-1);
  const month = visitedMonth >= currentMonth && visitedMonth <= endMonth ? visitedMonth : currentMonth;
  const monthRows = useMemo(() => calendarMonth(month), [month]);
  const selectedOutsideMonth = selection && (onMonth(selection.start) !== month || onMonth(selection.end) !== month);

  return (
    <section id="availability" className="ch-field on-paper" aria-labelledby="availability-title">
      <div className="ch-intro">
        <h2 id="availability-title" className="ch-title">전시 가능 일정</h2>
        <p>대관 유형을 고르면 가능한 날짜가 표시돼요. 세 유형은 같은 공간을 사용하며, 문의를 보내도 일정은 바로 확정되지 않습니다.</p>
      </div>
      <div className="rental-month">
        {error ? (
          <div role="status" className="space-y-2">
            <p>일정을 확인할 수 없습니다. 다시 불러오거나 기간을 직접 적어 문의해 주세요.</p>
            <button type="button" className="underline" onClick={() => { setError(false); setData(null); setAttempt((n) => n + 1); }}>다시 불러오기</button>
          </div>
        ) : !data ? <p role="status">가능한 일정을 불러오는 중입니다.</p> : (
          <>
            <div className="rental-month__formats" role="group" aria-label="대관 유형">
              {Object.entries(RENTAL_FORMATS).map(([id, item]) => (
                <button type="button" key={id} aria-pressed={format === id}
                  disabled={!data.formats?.[id] && id !== "week"}
                  onClick={() => { setFormat(id); setStartDate(""); }}>
                  <strong>{item.label}</strong><small>{item.notice}</small>
                </button>
              ))}
            </div>
            {format === "week" ? <p className="rental-month__schedule-note">설치: 전시 시작 전 수요일 오후 2시부터 · 철수: 마지막 수요일 낮 12시까지</p> : null}
            <div className="rental-month__nav">
              <button type="button" onClick={() => setVisitedMonth(shiftMonth(month, -1))} aria-label="이전 달" disabled={month <= currentMonth}><ChevronLeft size={20} /></button>
              <h3 aria-live="polite">{labelMonth(month)}</h3>
              <button type="button" onClick={() => setVisitedMonth(shiftMonth(month, 1))} aria-label="다음 달" disabled={month >= endMonth}><ChevronRight size={20} /></button>
            </div>
            <table className="rental-month__table" aria-label={labelMonth(month) + " " + plan.label + " 달력"}>
              <thead><tr>{weekdays.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
              <tbody>{monthRows.map((row) => <tr key={row[0]}>{row.map((date) =>
                <MonthCell key={date} date={date} month={month} today={today} lastDay={lastDay}
                  weeks={weeks} selection={selection} onPick={setStartDate} />
              )}</tr>)}</tbody>
            </table>
            <p className="rental-month__legend">신청: 선택 유형·기간에 접수된 건수 · 심사: 그중 검토 중인 건수. 문의 가능한 날짜에만 표시해요.</p>
            <div className="rental-month__selection" aria-live="polite">
              <div>
                {selection ? <><strong>{rentalDisplay(selection.start, selection.end)}</strong><p>{plan.label} · {countText(countsOf(selection))}</p>
                {format === "week" ? <p>설치 {civilAdd(selection.start, -1)} 오후 2시 · 철수 {selection.end} 낮 12시</p> : null}</> :
                  <p>문의할 수 있는 날짜를 선택해 주세요.</p>}
                {selectedOutsideMonth ? <p>선택 기간은 달을 넘겨도 유지됩니다.</p> : null}
              </div>
              <button type="button" className="ch-btn ch-btn--blue disabled:opacity-50" disabled={!selection}
                onClick={() => onContinue({ date: selection.start, endDate: selection.end, durationMode: format, ...(format === "week" ? { purpose: "전시" } : {}), hours: plan.days + "일" })}>
                이 기간 문의하기 <ArrowRight size={16} />
              </button>
            </div>
          </>
        )}
        <button type="button" className="mt-4 block text-sm font-semibold text-[#004aad] underline underline-offset-4"
          onClick={() => onContinue({ durationMode: "flexible" })}>팝업·촬영 또는 기간이 미정이라면 개별 문의</button>
      </div>
    </section>
  );
}
