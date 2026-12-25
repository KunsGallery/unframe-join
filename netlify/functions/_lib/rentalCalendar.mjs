import { civilAdd, civilDaysBetween, formatHorizon, formatMatchesDates, formatSlots, isStructuredRental, parseCivilDate, RENTAL_FORMATS, rentalHorizon, seoulToday, setupSchedule, validateFormatRequest } from "../../../src/lib/rentalDates.js";
import { resolveScheduleProgram } from "../../../src/constants/programs.js";
import { applicationsPath, ROOT_PATH } from "./salonShared.mjs";

export const reservationsPath = ROOT_PATH + "/reservations";
const mutexPath = "artifacts/unframe-join/admin/data/rentalCalendar/version";
const notesPath = "artifacts/unframe-join/admin/data/applicationNotes";
const blockStatuses = new Set(["planned", "preparing", "confirmed", "payment_pending"]);
const manualStatuses = new Set(["planned", "preparing", "confirmed"]);
const reviewStatuses = new Set(["rejected", "additional_requested"]);
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const clean = (value, max = 160) => typeof value === "string" ? value.trim().slice(0, max) : "";
const key = (value) => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,130}$/.test(value)) throw fail(400, "일정 또는 문의 식별자를 확인해 주세요.");
  return value;
};
const versionOf = (value) => Number.isSafeInteger(value?.calendarVersion) ? value.calendarVersion : 0;
const checkVersion = (version, value) => {
  if (!Number.isSafeInteger(version) || version !== versionOf(value)) {
    throw fail(409, "다른 화면에서 먼저 수정했습니다. 새로고침한 뒤 다시 확인해 주세요.");
  }
};

export const isRental = (app) => app != null && (!app.trackType || app.trackType === "rental" || app.inquiryType === "space-rental");
export const rangeOf = (record, id) => {
  const start = record.startDate || id;
  if (parseCivilDate(start) === null) return null;
  const end = record.endDate || civilAdd(start, 6);
  if (parseCivilDate(end) === null || end < start) return null;
  return { start, end };
};
const HOUR_MS = 3_600_000;
// Relative timeline in KST civil hours. All intervals are half-open.
export const occupation = ({ start, end }, format = "flexible") => {
  const plan = setupSchedule(format, start, end);
  return plan ? {
    start: parseCivilDate(plan.setupDay) + plan.setup * HOUR_MS,
    end: parseCivilDate(plan.removalDay) + plan.removal * HOUR_MS,
  } : { start: parseCivilDate(start), end: parseCivilDate(civilAdd(end, 1)) };
};
export const occupationOverlaps = (a, b) => a.start < b.end && b.start < a.end;
export const overlaps = (a, b) => a.start <= b.end && b.start <= a.end;
const savedFormat = (data, range) =>
  isStructuredRental(data.format) ? data.format :
    data.format === "flexible" || data.manualEntry === true ? "flexible" :
      formatMatchesDates("week", range.start, range.end) ? "week" : "flexible";
export const blockingRanges = (docs, excludedId) => docs.flatMap(({ id, data }) => {
  if (id === excludedId || !blockStatuses.has(data.status)) return [];
  const range = rangeOf(data, id);
  // Historical rows with the literal 'undecided' key never represented a calendar day.
  // Other malformed active rows must be reconciled instead of treated as free.
  if (!range && id !== "미정") throw fail(503, "일부 일정에 날짜 확인이 필요합니다. 운영팀에 문의해 주세요.");
  if (!range) return [];
  const format = savedFormat(data, range);
  // One-day records keep blocking their day whatever weekday the rules now offer.
  const matches = format === "day" ? range.start === range.end : formatMatchesDates(format, range.start, range.end);
  if (isStructuredRental(format) && !matches) {
    throw fail(503, "일부 일정에 날짜 확인이 필요합니다. 운영팀에 문의해 주세요.");
  }
  return [{ ...range, format }];
});
export const publicAvailability = (docs, now = new Date(), submissions = []) => {
  const counts = new Map();
  for (const record of submissions) {
    const format = record.durationMode;
    // Separate counts by exact calendar mode; flexible inquiries and drafts never appear.
    if (record.trackType !== "rental" || !validateFormatRequest(format, record.date, record.endDate, now)) continue;
    const key = format + "/" + record.date;
    const count = counts.get(key) || { submittedCount: 0, reviewCount: 0 };
    count.submittedCount++;
    if (record.status === "review") count.reviewCount++;
    counts.set(key, count);
  }
  const today = seoulToday(now);
  const blocks = blockingRanges(docs).map((range) => occupation(range, range.format));
  const formats = Object.fromEntries(Object.keys(RENTAL_FORMATS).map((format) => {
    const horizon = formatHorizon(format, today);
    const slots = formatSlots(format, today, horizon).map((slot) => {
      const reserved = occupation(slot, format);
      const available = !blocks.some((block) => occupationOverlaps(reserved, block));
      if (!available) return { ...slot, available: false };
      return { ...slot, available: true, ...(counts.get(format + "/" + slot.start) || { submittedCount: 0, reviewCount: 0 }) };
    });
    return [format, { horizon, slots }];
  }));
  return { today, horizon: formats.week.horizon, weeks: formats.week.slots, formats };
};
const docsFrom = (snap) => snap.docs.map((entry) => ({ id: entry.id, data: entry.data() }));
export const readAvailability = async (db, now = new Date()) => {
  const today = seoulToday(now);
  // Same database snapshot, with field masking; no names/contact details are read for counts.
  return db.runTransaction(async (tx) => {
    const range = db.collection(applicationsPath).where("date", ">=", today)
      .where("date", "<=", rentalHorizon(today)).select("trackType", "durationMode", "date", "endDate", "status");
    const operational = db.collection(reservationsPath).select("startDate", "endDate", "status", "format", "manualEntry");
    const [blocks, forms] = await Promise.all([tx.get(operational), tx.get(range)]);
    return publicAvailability(docsFrom(blocks), now, forms.docs.map((record) => record.data()));
  }, { readOnly: true });
};

const validRange = (input, now, checkPast = true) => {
  const start = input.startDate;
  const end = input.endDate;
  if (parseCivilDate(start) === null || parseCivilDate(end) === null || end < start ||
      civilDaysBetween(start, end) > 366 || (checkPast && start < seoulToday(now))) {
    throw fail(400, "실제 시작일과 종료일을 확인해 주세요.");
  }
  return { start, end };
};
const assertAvailable = (docs, range, excludedId, format = "flexible") => {
  const proposed = occupation(range, format);
  if (blockingRanges(docs, excludedId).some((block) => occupationOverlaps(proposed, occupation(block, block.format)))) {
    throw fail(409, "이미 다른 일정과 겹칩니다. 캘린더를 확인해 주세요.");
  }
};
const saveRange = (range) => ({ startDate: range.start, endDate: range.end });
const saveApplicantRange = (range) => ({ rentalStartDate: range.start, rentalEndDate: range.end });
const mustRelease = (input) => {
  if (input.releaseVerified !== true) throw fail(400, "결제 요청이 없거나 취소·환불이 완료되었는지 확인해 주세요.");
};

export const applyCalendarChange = async (db, input, now = new Date()) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail(400, "일정 작업을 확인해 주세요.");
  const reservations = db.collection(reservationsPath);
  const mutex = db.doc(mutexPath);
  const manual = ["create_block", "edit_block", "delete_block"].includes(input.action);
  if (!manual && !["hold", "confirm", "release", "set_status", "delete_application"].includes(input.action)) throw fail(400, "지원하지 않는 일정 작업입니다.");
  const id = key(manual ? input.id : input.applicationId);
  let appRef = null;
  if (!manual) appRef = db.collection(applicationsPath).doc(id);
  const reservationRef = reservations.doc(manual ? id : "rental_" + id);
  const paymentReference = input.action === "confirm" && typeof input.paymentReference === "string" ? input.paymentReference.trim() : "";
  const receiptKey = paymentReference.toUpperCase();
  if (input.action === "confirm" && (input.paymentVerified !== true || !/^[A-Za-z0-9_-]{2,120}$/.test(receiptKey))) {
    throw fail(400, "결제·계약 확인에 체크하고 주문번호 또는 내부 확인 번호를 입력해 주세요.");
  }
  const payRef = receiptKey ? db.doc("artifacts/unframe-join/admin/data/rentalPaymentRefs/" + receiptKey) : null;
  return await db.runTransaction(async (tx) => {
    // Every writer participates in one lock. It also guards against concurrent inserts
    // at different starts that overlap, not just docs with identical start dates.
    const lock = await tx.get(mutex);
    const current = (await tx.get(reservationRef)).data();
    const docs = docsFrom(await tx.get(reservations));
    const app = appRef ? (await tx.get(appRef)).data() : null;
    const recordedPayment = payRef ? (await tx.get(payRef)).data() : null;
    if (manual) {
      if (input.action === "create_block") {
        if (current || !id.startsWith("manual_")) throw fail(409, "일정 식별자가 이미 있습니다.");
      } else {
        if (current?.manualEntry !== true) throw fail(404, "수동 일정을 찾을 수 없습니다.");
        checkVersion(input.version, current);
      }
      if (input.action === "delete_block") {
        tx.delete(reservationRef);
      } else {
        const range = validRange(input, now, false);
        const format = ["week", "four_day"].includes(input.format) ? input.format : "flexible";
        if (format !== "flexible" && !formatMatchesDates(format, range.start, range.end)) {
          throw fail(400, "7일 전시와 4일 대관은 여는 목요일을 시작일로 입력해 주세요.");
        }
        assertAvailable(docs, range, id, format);
        const title = clean(input.title);
        if (!title || !manualStatuses.has(input.status)) throw fail(400, "일정 제목과 상태를 확인해 주세요.");
        tx.set(reservationRef, {
          ...saveRange(range), format, status: input.status, manualEntry: true, blockTitle: title,
          blockOwner: clean(input.owner) || "UNFRAME", partnerType: clean(input.partnerType),
          selectedProgram: resolveScheduleProgram(current?.selectedProgram, clean(input.programId, 80)),
          confirmedTitle: title, confirmedArtist: clean(input.owner) || "UNFRAME",
          programId: clean(input.programId, 80), updatedAt: now, calendarVersion: versionOf(current) + 1,
        }, { merge: true });
      }
    } else {
      if (!isRental(app)) throw fail(404, "대관 문의를 찾을 수 없습니다.");
      checkVersion(input.version, app);
      const appUpdate = { calendarVersion: versionOf(app) + 1, updatedAt: now };
      if (["set_status", "delete_application"].includes(input.action) && (current || app.status === "payment_pending")) {
        throw fail(409, "확보한 일정이 있습니다. 일정을 먼저 해제해 주세요.");
      }
      if (input.action === "delete_application") {
        tx.delete(appRef);
        tx.delete(db.collection(notesPath).doc(id));
      } else if (input.action === "set_status") {
        if (!reviewStatuses.has(input.status)) throw fail(400, "지원하지 않는 문의 상태입니다.");
        appUpdate.status = input.status;
      } else if (input.action === "hold") {
        if (["confirmed", "cancelled", "rejected"].includes(app.status)) throw fail(409, "이 문의는 새로 보류할 수 없습니다.");
        if (current || app.status === "payment_pending") throw fail(409, "이미 결제 대기 중입니다. 날짜를 바꾸려면 먼저 기존 요청을 정리해 주세요.");
        const range = validRange(input, now);
        const format = input.format ?? (isStructuredRental(app.durationMode) ? app.durationMode : "flexible");
        if (format !== "flexible" && !formatMatchesDates(format, range.start, range.end)) {
          throw fail(400, "대관 유형과 실제 시작일·종료일을 맞춰 주세요. 다른 기간이면 개별 일정을 선택해 주세요.");
        }
        assertAvailable(docs, range, reservationRef.id, format);
        tx.set(reservationRef, {
          ...saveRange(range), format, status: "payment_pending", applicationId: id, updatedAt: now,
          blockTitle: clean(app.title || app.exhibitionTitle), blockOwner: clean(app.name || app.stageName),
        });
        Object.assign(appUpdate, saveApplicantRange(range), { rentalFormat: format, status: "payment_pending" });
      } else {
        const range = current && rangeOf(current, reservationRef.id);
        if (current?.applicationId !== id || !range) throw fail(409, "관리 중인 일정이 없습니다. 기존 확정 건에는 별도 확인이 필요합니다.");
        if (input.action === "confirm") {
          if (app.status !== "payment_pending" || current.status !== "payment_pending") throw fail(409, "결제 대기 중인 문의만 확정할 수 있습니다.");
          if (app.rentalStartDate !== range.start || app.rentalEndDate !== range.end) throw fail(409, "문의의 일정이 변경되었습니다. 다시 확인해 주세요.");
          if (recordedPayment && recordedPayment.applicationId !== id) throw fail(409, "다른 문의에서 이미 사용한 결제 확인 번호입니다.");
          assertAvailable(docs, range, reservationRef.id, savedFormat(current, range));
          tx.set(payRef, { applicationId: id, recordedAt: now });
          tx.update(reservationRef, { status: "confirmed", updatedAt: now });
          Object.assign(appUpdate, { status: "confirmed", approvedAt: now });
        } else {
          mustRelease(input);
          if (!["payment_pending", "confirmed"].includes(app.status)) throw fail(409, "이미 해제된 일정입니다.");
          tx.delete(reservationRef);
          Object.assign(appUpdate, {
            status: "review", rentalStartDate: null, rentalEndDate: null, rentalFormat: null, rentalReleasedAt: now,
          });
        }
      }
      if (input.action !== "delete_application") tx.update(appRef, appUpdate);
    }
    tx.set(mutex, { version: Number(lock.data()?.version || 0) + 1, updatedAt: now });
    return { ok: true };
  });
};

export const validateWeekRequest = (start, end, now = new Date()) => validateFormatRequest("week", start, end, now);
