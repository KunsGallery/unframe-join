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
export const isThursday = (value) => parseCivilDate(value) !== null && new Date(parseCivilDate(value)).getUTCDay() === 4;
export const seoulToday = (now = new Date()) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
export const rentalHorizon = (today) => {
  const date = new Date(parseCivilDate(today));
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 9, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return target.toISOString().slice(0, 10);
};
// Rentals begin on this date, set-up day included. The gallery's own schedule is not bound by it.
export const RENTAL_OPENS_ON = "2027-02-01";
// The earliest a rental may start. 7-day and 4-day rentals are set up the day before they open.
export const earliestStart = (format, today) => {
  const firstDay = today > RENTAL_OPENS_ON ? today : RENTAL_OPENS_ON;
  return format === "day" ? firstDay : civilAdd(firstDay, 1);
};
export const rentalWeeks = (today, horizon = rentalHorizon(today)) => {
  const weeks = [];
  for (let start = earliestStart("week", today); start <= horizon; start = civilAdd(start, 1)) {
    if (isThursday(start)) weeks.push({ start, end: civilAdd(start, 6) });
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

// Stored dates never include the set-up day. 7 days: Thursday to the Wednesday it is cleared.
// 4 days: Thursday to Sunday, cleared that Sunday evening. Both are set up on the Wednesday before.
export const RENTAL_FORMATS = Object.freeze({
  week: Object.freeze({ label: "7일 전시", days: 7, startDays: [4], notice: "목~수 · 9개월 앞까지" }),
  four_day: Object.freeze({ label: "4일 대관", days: 4, startDays: [4], notice: "목~일 · 8주 앞까지" }),
  day: Object.freeze({ label: "하루 대관", days: 1, startDays: [1, 2], notice: "월·화 · 4주 앞까지" }),
});
export const isStructuredRental = (format) => typeof format === "string" && Object.hasOwn(RENTAL_FORMATS, format);
const SHORT_WINDOW_DAYS = Object.freeze({ four_day: 56, day: 28 });
export const formatHorizon = (format, today) =>
  format === "week" ? rentalHorizon(today) : civilAdd(today, SHORT_WINDOW_DAYS[format]);
export const formatSlots = (format, today, horizon = formatHorizon(format, today)) => {
  const rules = RENTAL_FORMATS[format];
  if (!isStructuredRental(format)) return [];
  if (format === "week") return rentalWeeks(today, horizon);
  const slots = [];
  for (let start = earliestStart(format, today); start <= horizon; start = civilAdd(start, 1)) {
    if (rules.startDays.includes(civilWeekday(start))) slots.push({ start, end: civilAdd(start, rules.days - 1) });
  }
  return slots;
};
export const formatMatchesDates = (format, start, end) =>
  isStructuredRental(format) &&
  parseCivilDate(start) !== null && parseCivilDate(end) !== null &&
  RENTAL_FORMATS[format].startDays.includes(civilWeekday(start)) &&
  end === civilAdd(start, RENTAL_FORMATS[format].days - 1);
export const validateFormatRequest = (format, start, end, now = new Date()) => {
  if (!formatMatchesDates(format, start, end)) return false;
  const today = seoulToday(now);
  return start >= earliestStart(format, today) && start <= formatHorizon(format, today);
};
// Before the opening date: the first start of a short format, and the day its window reaches that start.
export const openingOf = (format) => {
  let start = earliestStart(format, RENTAL_OPENS_ON);
  while (!RENTAL_FORMATS[format].startDays.includes(civilWeekday(start))) start = civilAdd(start, 1);
  return { start, selectableFrom: civilAdd(start, -SHORT_WINDOW_DAYS[format]) };
};
const koreanDate = (value) => `${Number(value.slice(0, 4))}년 ${Number(value.slice(5, 7))}월 ${Number(value.slice(8, 10))}일`;
const shortDate = (value) => koreanDate(value).replace(/^\d+년 /, "");
export const openingNote = (today) => today < RENTAL_OPENS_ON ? `대관은 ${koreanDate(RENTAL_OPENS_ON)}부터 시작합니다. 문의는 지금 보내실 수 있습니다.` : "";
export const emptyWindowNote = (format, today) => {
  if (format === "week" || formatSlots(format, today).length > 0) return "";
  const { start, selectableFrom } = openingOf(format);
  return `${RENTAL_FORMATS[format].label}은 ${shortDate(start)}부터 이용할 수 있고, 날짜는 ${shortDate(selectableFrom)}부터 고를 수 있습니다. 그전에는 개별 문의로 보내 주세요.`;
};
// Set-up, closing and removal times (24-hour clock). Everything that shows or reserves them reads this.
export const RENTAL_HOURS = Object.freeze({
  week: Object.freeze({ setup: 14, removal: 12 }),
  four_day: Object.freeze({ setup: 14, lastClose: 17, removal: 20 }),
});
export const setupSchedule = (format, start, end) => Object.hasOwn(RENTAL_HOURS, format ?? "") ? {
  ...RENTAL_HOURS[format],
  setupDay: civilAdd(start, -1),
  lastOpenDay: format === "week" ? civilAdd(end, -1) : end,
  removalDay: end,
} : null;
const hourText = (hour) => hour === 12 ? "낮 12시" : "오후 " + (hour - 12) + "시";
// Narrow screens break lines between the three parts, never inside one.
const joinSchedule = (...parts) => parts.map((part) => part.replaceAll(" ", "\u00a0").replaceAll("-", "-\u2060")).join(" · ");
const { week: weekHours, four_day: fourDayHours } = RENTAL_HOURS;
export const SCHEDULE_NOTES = Object.freeze({
  week: joinSchedule(`설치 수요일 ${hourText(weekHours.setup)}부터`, "전시 목요일부터 화요일까지 6일", `철수 다음 수요일 ${hourText(weekHours.removal)}까지`),
  four_day: joinSchedule(`설치 수요일 ${hourText(fourDayHours.setup)}부터`, `이용 목요일부터 일요일 ${hourText(fourDayHours.lastClose)}까지`, `철수 일요일 ${hourText(fourDayHours.removal)}까지`),
});
export const scheduleText = (format, start, end) => {
  const plan = start && end ? setupSchedule(format, start, end) : null;
  if (!plan) return null;
  const open = format === "week" ? `전시 ${start} ~ ${plan.lastOpenDay}` : `이용 ${start} ~ ${plan.lastOpenDay} ${hourText(plan.lastClose)}`;
  return joinSchedule(`설치 ${plan.setupDay} ${hourText(plan.setup)}부터`, open, `철수 ${plan.removalDay} ${hourText(plan.removal)}까지`);
};
