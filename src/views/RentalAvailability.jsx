import React, { useEffect, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { parseCivilDate, rentalDisplay, seoulToday } from "../lib/rentalDates";

const labelMonth = (value) => value.slice(0, 4) + "년 " + Number(value.slice(5, 7)) + "월";
const dateLabel = (date) => Number(date.slice(5, 7)) + "월 " + Number(date.slice(8, 10)) + "일";
const onMonth = (value) => value.slice(0, 7);
const offsetMonth = (month, offset) => {
  const d = new Date(parseCivilDate(month + "-01"));
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
};

export default function RentalAvailability({ onContinue }) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [month, setMonth] = useState(() => onMonth(seoulToday()));
  const [startDate, setStartDate] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/.netlify/functions/rental-availability", { signal: ctl.signal, cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Availability is temporarily unavailable");
        return r.json();
      })
      .then((result) => {
        if (!Array.isArray(result?.weeks)) throw new Error("Unexpected availability response");
        setData(result);
        setError(false);
      })
      .catch(() => { if (!ctl.signal.aborted) setError(true); });
    return () => ctl.abort();
  }, [attempt]);
  const weeks = (data?.weeks || []).filter((week) => onMonth(week.start) === month);
  const selection = weeks.find((week) => week.start === startDate && week.available);
  const currentMonth = onMonth(data?.today || seoulToday());
  const maxMonth = onMonth(data?.horizon || seoulToday());
  const move = (delta) => {
    setStartDate("");
    setMonth(offsetMonth(month, delta));
  };

  return (
    <section id="availability" className="ch-field on-paper" aria-labelledby="availability-title">
      <div className="ch-intro">
        <h2 id="availability-title" className="ch-title">전시 가능 일정</h2>
        <p>전시는 목요일부터 다음 수요일까지 7일 단위로 문의할 수 있어요. 날짜를 고르더라도 일정은 확정되지 않습니다.</p>
      </div>
      <div className="mx-auto max-w-3xl rounded-2xl border border-zinc-300 bg-white p-4 sm:p-6">
        {error ? (
          <div role="status" className="space-y-2">
            <p>일정을 확인할 수 없습니다. 다시 불러오거나 기간을 직접 적어 문의해 주세요.</p>
            <button type="button" className="underline" onClick={() => { setError(false); setData(null); setAttempt((n) => n + 1); }}>다시 불러오기</button>
          </div>
        ) : !data ? <p role="status">가능한 일정을 불러오는 중입니다.</p> : (
          <>
            <div className="flex items-center justify-between gap-2">
              <button type="button" className="rounded-lg border p-2 disabled:opacity-35" onClick={() => move(-1)} aria-label="이전 달" disabled={month <= currentMonth}><ChevronLeft size={20} /></button>
              <h3 aria-live="polite" className="text-lg font-bold">{labelMonth(month)}</h3>
              <button type="button" className="rounded-lg border p-2 disabled:opacity-35" onClick={() => move(1)} aria-label="다음 달" disabled={month >= maxMonth}><ChevronRight size={20} /></button>
            </div>
            <fieldset className="my-4 grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">전시 기간 선택</legend>
              {weeks.length === 0 && <p>이달에 시작하는 전시 기간이 없습니다.</p>}
              {weeks.map((week) => (
                <label key={week.start} className={"flex items-center gap-2 rounded-lg border px-3 py-3 text-sm " + (week.available ? "cursor-pointer border-zinc-300 has-checked:border-[#004aad] has-checked:bg-blue-50" : "border-zinc-200 text-zinc-600")}>
                  <input type="radio" name="rental-week" value={week.start} disabled={!week.available} checked={week.start === startDate} onChange={() => setStartDate(week.start)} />
                  <span>{dateLabel(week.start)} (목) ~ {dateLabel(week.end)} (수)<br /><strong>{week.available ? "문의 가능" : "일정 있음"}</strong></span>
                </label>
              ))}
            </fieldset>
            <button type="button" className="ch-btn ch-btn--blue disabled:opacity-50" disabled={!selection}
              onClick={() => onContinue({ date: selection.start, endDate: selection.end, durationMode: "week", purpose: "전시", hours: "7일" })}>
              {selection ? rentalDisplay(selection.start, selection.end) + " 문의" : "기간을 선택해 주세요"} <ArrowRight size={16} />
            </button>
          </>
        )}
        <button type="button" className="mt-4 block text-sm font-semibold text-[#004aad] underline underline-offset-4"
          onClick={() => onContinue({ durationMode: "flexible" })}>팝업·촬영 또는 기간이 미정이라면 개별 문의</button>
      </div>
    </section>
  );
}
