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
export const rentalWeeks = (today, horizon = rentalHorizon(today)) => {
  const weeks = [];
  for (let start = today; start <= horizon; start = civilAdd(start, 1)) {
    if (isThursday(start)) weeks.push({ start, end: civilAdd(start, 6) });
  }
  return weeks;
};
export const rentalDisplay = (start, end) => start && end ? start + " ~ " + end : "";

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
