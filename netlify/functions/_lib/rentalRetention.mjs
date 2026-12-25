// Deletes rental inquiries one year after the last thing recorded on them, as the notice on the inquiry form says.
// Only documents made by that form are touched. Anything that reached a contract or a payment request, and anything
// this file does not recognise, stays where it is.
import { sendAdminMail } from "./inquiryNotifications.mjs";
import { ROOT_PATH, applicationsPath, asDate } from "./salonShared.mjs";

const ADMIN_PATH = "artifacts/unframe-join/admin/data";
const notesPath = `${ADMIN_PATH}/applicationNotes`;
const paymentRefsPath = `${ADMIN_PATH}/rentalPaymentRefs`;
const reservationsPath = `${ROOT_PATH}/reservations`;
const statePath = `${ADMIN_PATH}/rentalRetention`;
const MAX_PER_RUN = 100;

// An inquiry has no "finished" button, so it counts as finished on the latest of these days.
const ACTIVITY_FIELDS = ["submittedAt", "updatedAt", "requestUpdatedAt", "rejectedAt"];
const DELETABLE_STATUSES = new Set(["review", "additional_requested", "rejected"]);
const CONTRACT_FIELDS = [
  "approvedAt", "approvedMailSentAt", "approvedKakaoSentAt", "rentalReleasedAt", "rentalStartDate", "rentalEndDate",
];

const yearBefore = (now) => {
  const date = new Date(now);
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  return date;
};

export const lastActivity = (inquiry) => {
  if (!asDate(inquiry.submittedAt)) return null;
  return new Date(Math.max(...ACTIVITY_FIELDS.map((field) => asDate(inquiry[field])?.getTime() || 0)));
};

export const isPastRetention = (inquiry, now) => {
  if (inquiry?.trackType !== "rental" || inquiry.inquiryType !== "space-rental") return false;
  if (!DELETABLE_STATUSES.has(inquiry.status) || CONTRACT_FIELDS.some((field) => inquiry[field])) return false;
  const last = lastActivity(inquiry);
  return Boolean(last && last < yearBefore(now));
};

// Read again inside the transaction, so an inquiry an admin is working on at that moment is left alone.
const examine = async (db, transaction, id, now) => {
  const ref = db.collection(applicationsPath).doc(id);
  const [inquiry, reservation, payments] = await Promise.all([
    transaction.get(ref),
    transaction.get(db.collection(reservationsPath).doc(`rental_${id}`)),
    transaction.get(db.collection(paymentRefsPath).where("applicationId", "==", id)),
  ]);
  return { ref, due: inquiry.exists && !reservation.exists && payments.empty && isPastRetention(inquiry.data(), now) };
};

const holdMail = (count) => ({
  subject: `[UNFRAME] 1년 지난 대관 문의 ${count}건, 아직 지우지 않았습니다`,
  html: `<p>1년이 지난 대관 문의 ${count}건이 있어 자동 삭제를 시작하지 않고 멈췄습니다.</p>
<p>관리자 화면에서 지울 문의는 삭제하고, 계약한 문의는 승인해 주세요. 남은 것이 없으면 다음 날부터 자동 삭제가 시작됩니다.</p>`,
});

export const purgeRentalInquiries = async (db, now = new Date()) => {
  const found = await db.collection(applicationsPath).where("inquiryType", "==", "space-rental").get();
  const candidates = found.docs.filter((doc) => isPastRetention(doc.data(), now)).map((doc) => doc.id);
  const due = [];
  for (const id of candidates) {
    if ((await db.runTransaction((transaction) => examine(db, transaction, id, now))).due) due.push(id);
  }

  // The first run never deletes. It starts the daily job only when nothing is due yet; otherwise the
  // gallery is told how many there are and decides first.
  const stateRef = db.collection(statePath).doc("state");
  const state = (await stateRef.get()).data() || {};
  if (!state.startedAt) {
    if (due.length === 0) {
      await stateRef.set({ startedAt: now, lastRunAt: now, waiting: 0 }, { merge: true });
      return { started: true, waiting: 0, deleted: 0 };
    }
    if (!state.toldAt) await sendAdminMail(holdMail(due.length), {});
    await stateRef.set({ toldAt: state.toldAt || now, lastRunAt: now, waiting: due.length }, { merge: true });
    return { started: false, waiting: due.length, deleted: 0 };
  }

  let deleted = 0;
  let failed = 0;
  for (const id of due.slice(0, MAX_PER_RUN)) {
    try {
      deleted += await db.runTransaction(async (transaction) => {
        const { ref, due: stillDue } = await examine(db, transaction, id, now);
        if (!stillDue) return 0;
        transaction.delete(ref);
        transaction.delete(db.collection(notesPath).doc(id));
        return 1;
      });
    } catch {
      failed += 1;
    }
  }
  // Counts only: the record must not keep what was just deleted.
  await stateRef.set({ lastRunAt: now, lastDeleted: deleted, lastFailed: failed, waiting: due.length - deleted }, { merge: true });
  if (failed) throw new Error(`rental retention: ${failed} not deleted`);
  return { started: true, waiting: due.length - deleted, deleted };
};
