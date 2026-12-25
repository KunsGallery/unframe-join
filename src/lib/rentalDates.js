// Civil dates are represented as YYYY-MM-DD, independent of the device time zone.
const dayMs = 86_400_000;
export const parseCivilDate = (value) => {
  if (typeof value !== "string" || !/^20\d\d-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : null;
};
export const civilAdd = (value, days) =>
  new Date(parseCivilDate(value) + days * dayMs).toISOString().slice(0, 10);
export const civilDaysBetween = (start, end) => (parseCivilDate(end) - parseCivilDate(start)) / dayMs;
export const seoulToday = (now = new Date()) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
export const rentalHorizon = (today) => {
  const date = new Date(parseCivilDate(today));
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 9, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return target.toISOString().slice(0, 10);
};
export const rentalWeeks = (today, horizon = rentalHorizon(today)) => {
  const weeks = [];
  // The room is set up the day before opening, so a week opening today can no longer be booked.
  for (let start = civilAdd(today, 1); start <= horizon; start = civilAdd(start, 1)) {
    if (RENTAL_FORMATS.week.startDays.includes(civilWeekday(start))) weeks.push({ start, end: civilAdd(start, 6) });
  }
  return weeks;
};
export const rentalDisplay = (start, end) => start && end ? (start === end ? start : start + " ~ " + end) : "";

export const civilWeekday = (value) => new Date(parseCivilDate(value)).getUTCDay();
export const shiftMonth = (month, offset) => {
  const date = new Date(parseCivilDate(month + "-01"));
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
};
export const calendarMonth = (month) => {
  const first = month + "-01";
  const last = civilAdd(shiftMonth(month, 1) + "-01", -1);
  const gridStart = civilAdd(first, -civilWeekday(first));
  return Array.from({ length: Math.ceil((civilDaysBetween(gridStart, last) + 1) / 7) }, (_, row) =>
    Array.from({ length: 7 }, (_, col) => civilAdd(gridStart, row * 7 + col))
  );
};

// A 7-day exhibition is stored from its opening day to its last day:
// set up Tuesday 14:00, open Wednesday to Monday, cleared the next Tuesday by 12:00.
export const RENTAL_FORMATS = Object.freeze({
  week: Object.freeze({ label: "7일 전시", days: 7, startDays: [3], notice: "수~화 · 9개월 앞까지" }),
  four_day: Object.freeze({ label: "4일 대관", days: 4, startDays: [4], notice: "목~일 · 8주 앞까지" }),
  day: Object.freeze({ label: "하루 대관", days: 1, startDays: [1, 2, 3], notice: "월·화·수 · 4주 앞까지" }),
});
export const isStructuredRental = (format) => typeof format === "string" && Object.hasOwn(RENTAL_FORMATS, format);
export const formatHorizon = (format, today) =>
  format === "week" ? rentalHorizon(today) : civilAdd(today, format === "four_day" ? 56 : 28);
export const formatSlots = (format, today, horizon = formatHorizon(format, today)) => {
  const rules = RENTAL_FORMATS[format];
  if (!isStructuredRental(format)) return [];
  if (format === "week") return rentalWeeks(today, horizon);
  const slots = [];
  for (let start = today; start <= horizon; start = civilAdd(start, 1)) {
    if (rules.startDays.includes(civilWeekday(start))) slots.push({ start, end: civilAdd(start, rules.days - 1) });
  }
  return slots;
};
export const formatMatchesDates = (format, start, end) =>
  isStructuredRental(format) &&
  parseCivilDate(start) !== null && parseCivilDate(end) !== null &&
  RENTAL_FORMATS[format].startDays.includes(civilWeekday(start)) &&
  end === civilAdd(start, RENTAL_FORMATS[format].days - 1);
// Until 2026-12-26 exhibitions changed over on Wednesday and were stored Thursday to Wednesday.
// Those records keep their own days; only new requests must follow RENTAL_FORMATS.
export const savedFormatMatches = (format, start, end) =>
  formatMatchesDates(format, start, end) ||
  (format === "week" && parseCivilDate(start) !== null && civilWeekday(start) === 4 && end === civilAdd(start, 6));
export const weekSchedule = (start, end) => ({ setup: civilAdd(start, -1), lastOpenDay: civilAdd(end, -1), removal: end });
// Narrow screens break lines between the three parts, never inside one.
const joinSchedule = (...parts) => parts.map((part) => part.replaceAll(" ", "\u00a0")).join(" · ");
export const WEEK_SCHEDULE_NOTE = joinSchedule("설치 화요일 오후 2시부터", "전시 수요일부터 월요일까지 6일", "철수 다음 화요일 낮 12시까지");
export const weekScheduleText = (start, end) => {
  const { setup, lastOpenDay, removal } = weekSchedule(start, end);
  return joinSchedule(`설치 ${setup} 오후 2시부터`, `전시 ${start} ~ ${lastOpenDay}`, `철수 ${removal} 낮 12시까지`);
};
export const validateFormatRequest = (format, start, end, now = new Date()) => {
  if (!formatMatchesDates(format, start, end)) return false;
  const today = seoulToday(now);
  return (format === "week" ? start > today : start >= today) && start <= formatHorizon(format, today);
};
