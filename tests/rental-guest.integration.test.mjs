import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { deleteApp, getApps } from "firebase-admin/app";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("This test must only run against the Firestore Emulator");
process.env.FIREBASE_PROJECT_ID = "demo-unframe-rental-guest";
Object.assign(process.env, { RESEND_API_KEY: "test", MAIL_FROM: "from@example.com", MAIL_TO_ADMIN: "admin@example.com" });

const { adminDb: db } = await import("../netlify/functions/_lib/firebaseDatabase.mjs");
const { handler } = await import("../netlify/functions/submit-application.mjs");
const { deleteExpiredCounters } = await import("../netlify/functions/_lib/rateLimit.mjs");
after(async () => Promise.all(getApps().map((app) => deleteApp(app))));

const applications = db.collection("artifacts/unframe-join/public/data/applications");
const counters = db.collection("artifacts/unframe-join/admin/data/rateLimits");
const HOUR_MS = 60 * 60 * 1000;
const send = (index) => handler({
  httpMethod: "POST",
  headers: { "x-nf-client-connection-ip": "203.0.113.7" },
  body: JSON.stringify({
    trackType: "rental", title: "봄 전시", name: "김작가", phone: `0101111${String(index).padStart(4, "0")}`, email: `a${index}@example.com`,
    purpose: "전시", plan: "회화 20점", privacyAgreed: true,
  }),
});

let mails;
beforeEach(async () => {
  mails = [];
  globalThis.fetch = async (_url, options) => { mails.push(JSON.parse(options.body)); return new Response("{}", { status: 200 }); };
  await db.recursiveDelete(db.collection("artifacts"));
});

test("비회원 문의가 실제 Firestore에 관리자 화면이 읽는 모양으로 저장되고 메일 두 통이 간다", async () => {
  assert.equal((await send(1)).statusCode, 201);
  // The admin screen lists every application and shows a rental inquiry by these fields.
  const [saved] = (await applications.get()).docs.map((doc) => doc.data());
  assert.deepEqual([saved.trackType, saved.inquiryType, saved.status, saved.guest, saved.userId], ["rental", "space-rental", "review", true, null]);
  assert.ok(saved.submittedAt.toDate() && saved.adminNotifiedAt.toDate() && saved.guestReceiptSentAt.toDate());
  assert.deepEqual(mails.map((mail) => mail.to[0]).sort(), ["a1@example.com", "admin@example.com"]);
});

test("한꺼번에 몰려도 같은 곳에서는 5건까지만 저장한다", async () => {
  const results = await Promise.all(Array.from({ length: 8 }, (_, index) => send(index)));
  assert.equal(results.filter((result) => result.statusCode === 201).length, 5);
  assert.equal((await applications.get()).size, 5);
});

test("횟수 기록은 기간이 지난 것만 지운다", async () => {
  await send(1);
  assert.equal((await counters.get()).size, 5);
  assert.equal(await deleteExpiredCounters(db, new Date(Date.now() + 2 * HOUR_MS)), 1);
  assert.equal(await deleteExpiredCounters(db, new Date(Date.now() + 25 * HOUR_MS)), 4);
  assert.equal((await counters.get()).size, 0);
});
