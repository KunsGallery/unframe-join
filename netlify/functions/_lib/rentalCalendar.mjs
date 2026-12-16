import { civilAdd, civilDaysBetween, isThursday, parseCivilDate, rentalHorizon, rentalWeeks, seoulToday } from "../../../src/lib/rentalDates.js";
import { applicationsPath, ROOT_PATH } from "./salonShared.mjs";

export const reservationsPath = ROOT_PATH + "/reservations";
const mutexPath = "artifacts/unframe-join/admin/data/rentalCalendar/version";
const blockStatuses = new Set(["planned", "preparing", "confirmed", "payment_pending"]);
const manualStatuses = new Set(["planned", "preparing", "confirmed"]);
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
export const overlaps = (a, b) => a.start <= b.end && b.start <= a.end;
export const blockingRanges = (docs, excludedId) => docs.flatMap(({ id, data }) => {
  if (id === excludedId || !blockStatuses.has(data.status)) return [];
  const range = rangeOf(data, id);
  // Historical rows with the literal 'undecided' key never represented a calendar day.
  // Other malformed active rows must be reconciled instead of treated as free.
  if (!range && id !== "미정") throw fail(503, "일부 일정에 날짜 확인이 필요합니다. 운영팀에 문의해 주세요.");
  return range ? [range] : [];
});
export const publicAvailability = (docs, now = new Date()) => {
  const today = seoulToday(now);
  const horizon = rentalHorizon(today);
  const blocks = blockingRanges(docs).map(({ start, end }) => ({
    start: start < today ? today : start,
    end: end > civilAdd(horizon, 6) ? civilAdd(horizon, 6) : end,
  })).filter(({ start, end }) => start <= end);
  return {
    today,
    horizon,
    weeks: rentalWeeks(today, horizon).map((week) => ({
      ...week, available: !blocks.some((block) => overlaps(week, block)),
    })),
  };
};
const docsFrom = (snap) => snap.docs.map((entry) => ({ id: entry.id, data: entry.data() }));
export const readAvailability = async (db, now) =>
  publicAvailability(docsFrom(await db.collection(reservationsPath).get()), now);

const validRange = (input, now, checkPast = true) => {
  const start = input.startDate;
  const end = input.endDate;
  if (parseCivilDate(start) === null || parseCivilDate(end) === null || end < start ||
      civilDaysBetween(start, end) > 366 || (checkPast && start < seoulToday(now))) {
    throw fail(400, "실제 시작일과 종료일을 확인해 주세요.");
  }
  return { start, end };
};
const assertAvailable = (docs, range, excludedId) => {
  if (blockingRanges(docs, excludedId).some((block) => overlaps(range, block))) {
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
  if (!manual && !["hold", "confirm", "release"].includes(input.action)) throw fail(400, "지원하지 않는 일정 작업입니다.");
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
        assertAvailable(docs, range, id);
        const title = clean(input.title);
        if (!title || !manualStatuses.has(input.status)) throw fail(400, "일정 제목과 상태를 확인해 주세요.");
        tx.set(reservationRef, {
          ...saveRange(range), status: input.status, manualEntry: true, blockTitle: title,
          blockOwner: clean(input.owner) || "UNFRAME", partnerType: clean(input.partnerType), selectedProgram: null,
          confirmedTitle: title, confirmedArtist: clean(input.owner) || "UNFRAME",
          programId: clean(input.programId, 80), updatedAt: now, calendarVersion: versionOf(current) + 1,
        }, { merge: true });
      }
    } else {
      if (!isRental(app)) throw fail(404, "대관 문의를 찾을 수 없습니다.");
      checkVersion(input.version, app);
      const appUpdate = { calendarVersion: versionOf(app) + 1, updatedAt: now };
      if (input.action === "hold") {
        if (["confirmed", "cancelled", "rejected"].includes(app.status)) throw fail(409, "이 문의는 새로 보류할 수 없습니다.");
        if (current || app.status === "payment_pending") throw fail(409, "이미 결제 대기 중입니다. 날짜를 바꾸려면 먼저 기존 요청을 정리해 주세요.");
        const range = validRange(input, now);
        assertAvailable(docs, range, reservationRef.id);
        tx.set(reservationRef, {
          ...saveRange(range), status: "payment_pending", applicationId: id, updatedAt: now,
          blockTitle: clean(app.title || app.exhibitionTitle), blockOwner: clean(app.name || app.stageName),
        });
        Object.assign(appUpdate, saveApplicantRange(range), { status: "payment_pending" });
      } else {
        const range = current && rangeOf(current, reservationRef.id);
        if (current?.applicationId !== id || !range) throw fail(409, "관리 중인 일정이 없습니다. 기존 확정 건에는 별도 확인이 필요합니다.");
        if (input.action === "confirm") {
          if (app.status !== "payment_pending" || current.status !== "payment_pending") throw fail(409, "결제 대기 중인 문의만 확정할 수 있습니다.");
          if (app.rentalStartDate !== range.start || app.rentalEndDate !== range.end) throw fail(409, "문의의 일정이 변경되었습니다. 다시 확인해 주세요.");
          if (recordedPayment && recordedPayment.applicationId !== id) throw fail(409, "다른 문의에서 이미 사용한 결제 확인 번호입니다.");
          assertAvailable(docs, range, reservationRef.id);
          tx.set(payRef, { applicationId: id, recordedAt: now });
          tx.update(reservationRef, { status: "confirmed", updatedAt: now });
          Object.assign(appUpdate, { status: "confirmed", approvedAt: now });
        } else {
          mustRelease(input);
          if (!["payment_pending", "confirmed"].includes(app.status)) throw fail(409, "이미 해제된 일정입니다.");
          tx.delete(reservationRef);
          Object.assign(appUpdate, {
            status: "review", rentalStartDate: null, rentalEndDate: null, rentalReleasedAt: now,
          });
        }
      }
      tx.update(appRef, appUpdate);
    }
    tx.set(mutex, { version: Number(lock.data()?.version || 0) + 1, updatedAt: now });
    return { ok: true };
  });
};

export const validateWeekRequest = (start, end, now = new Date()) =>
  isThursday(start) && parseCivilDate(end) !== null && end === civilAdd(start, 6) &&
  start >= seoulToday(now) && start <= rentalHorizon(seoulToday(now));
