import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { deleteApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("This test must only run against the Firestore Emulator");
process.env.FIREBASE_PROJECT_ID = "demo-unframe-rental-retention";
Object.assign(process.env, { RESEND_API_KEY: "test", MAIL_FROM: "from@example.com", MAIL_TO_ADMIN: "admin@example.com" });

const { isPastRetention, purgeRentalInquiries } = await import("../netlify/functions/_lib/rentalRetention.mjs");
const firebase = initializeApp({ projectId: "demo-unframe-rental-retention" }, "retention");
const db = getFirestore(firebase);
after(async () => Promise.all(getApps().map((app) => deleteApp(app))));

const ROOT = "artifacts/unframe-join";
const applications = db.collection(`${ROOT}/public/data/applications`);
const reservations = db.collection(`${ROOT}/public/data/reservations`);
const notes = db.collection(`${ROOT}/admin/data/applicationNotes`);
const payments = db.collection(`${ROOT}/admin/data/rentalPaymentRefs`);
const state = db.doc(`${ROOT}/admin/data/rentalRetention/state`);

const NOW = new Date("2028-03-01T19:00:00Z");
const OLD = new Date("2027-02-20T00:00:00Z");
const RECENT = new Date("2027-03-10T00:00:00Z");
const inquiry = (overrides = {}) => ({
  trackType: "rental", inquiryType: "space-rental", status: "review", userId: "u", name: "가짜 이름", phone: "01000000000",
  submittedAt: OLD, ...overrides,
});
const ids = async (collection) => (await collection.get()).docs.map((doc) => doc.id).sort();

let mails;
beforeEach(async () => {
  mails = [];
  globalThis.fetch = async (url, options) => {
    mails.push({ url, body: JSON.parse(options.body) });
    return new Response("{}", { status: 200 });
  };
  await db.recursiveDelete(db.collection("artifacts"));
});

test("보관 기간: 마지막 기록이 남은 날부터 꼭 1년이 지나야 지울 수 있다", () => {
  const at = (submittedAt, extra = {}) => isPastRetention(inquiry({ submittedAt: new Date(submittedAt), ...extra }), NOW);
  assert.equal(at("2027-03-01T18:59:59Z"), true);
  assert.equal(at("2027-03-01T19:00:00Z"), false);
  assert.equal(at("2026-01-01T00:00:00Z", { updatedAt: RECENT }), false);
  assert.equal(at("2026-01-01T00:00:00Z", { requestUpdatedAt: RECENT }), false);
  assert.equal(isPastRetention(inquiry({ submittedAt: undefined, updatedAt: OLD }), NOW), false, "접수일을 모르면 지우지 않는다");
});

test("첫 실행: 지울 문의가 있으면 한 건도 지우지 않고 몇 건인지만 한 번 알린다", async () => {
  await Promise.all([applications.doc("a").set(inquiry()), applications.doc("b").set(inquiry()), applications.doc("new").set(inquiry({ submittedAt: RECENT }))]);
  assert.deepEqual(await purgeRentalInquiries(db, NOW), { started: false, waiting: 2, deleted: 0 });
  assert.deepEqual(await purgeRentalInquiries(db, NOW), { started: false, waiting: 2, deleted: 0 });
  assert.deepEqual(await ids(applications), ["a", "b", "new"]);
  assert.equal(mails.length, 1);
  assert.match(mails[0].body.subject, /2건/);
  assert.doesNotMatch(JSON.stringify(mails[0].body), /가짜 이름|0100000/);

  // The gallery clears one by hand and approves the other: the daily job may start now.
  await applications.doc("a").delete();
  await applications.doc("b").update({ status: "confirmed", approvedAt: NOW });
  assert.deepEqual(await purgeRentalInquiries(db, NOW), { started: true, waiting: 0, deleted: 0 });
});

test("매일 실행: 1년 지난 대관 문의와 메모만 지우고, 계약·결제 흔적이 있거나 애매한 것은 모두 남긴다", async () => {
  assert.equal((await purgeRentalInquiries(db, NOW)).started, true);
  const kept = {
    "keep-recent": inquiry({ updatedAt: RECENT }),
    "keep-confirmed": inquiry({ status: "confirmed" }),
    "keep-pending": inquiry({ status: "payment_pending" }),
    "keep-approved-then-rejected": inquiry({ status: "rejected", approvedAt: OLD }),
    "keep-released": inquiry({ rentalReleasedAt: OLD }),
    "keep-reservation": inquiry(),
    "keep-payment": inquiry(),
    "keep-unknown-status": inquiry({ status: "something" }),
    "keep-old-form": inquiry({ inquiryType: undefined, portfolioUrl: "https://files.example.com/a.pdf" }),
    "keep-no-date": inquiry({ submittedAt: null }),
    "keep-open-call": { trackType: "open-call", status: "review", submittedAt: OLD },
    "keep-collaboration": { trackType: "collaboration", status: "review", submittedAt: OLD },
    "keep-salon": { trackType: "salon", status: "approved", submittedAt: OLD },
  };
  const gone = { "gone-review": inquiry(), "gone-rejected": inquiry({ status: "rejected", rejectedAt: OLD }), "gone-asked": inquiry({ status: "additional_requested" }) };
  const clean = (data) => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
  await Promise.all(Object.entries({ ...kept, ...gone }).flatMap(([id, data]) => [applications.doc(id).set(clean(data)), notes.doc(id).set({ memo: "m" })]));
  await reservations.doc("rental_keep-reservation").set({ status: "payment_pending", applicationId: "keep-reservation" });
  await payments.doc("ORDER_1").set({ applicationId: "keep-payment" });

  assert.deepEqual(await purgeRentalInquiries(db, NOW), { started: true, waiting: 0, deleted: 3 });
  assert.deepEqual(await ids(applications), Object.keys(kept).sort());
  assert.deepEqual(await ids(notes), Object.keys(kept).sort());
  assert.equal(mails.length, 0);
  const record = (await state.get()).data();
  assert.equal(record.lastDeleted, 3);
  assert.doesNotMatch(JSON.stringify(record), /gone|가짜/);
  assert.equal((await purgeRentalInquiries(db, NOW)).deleted, 0);
});
