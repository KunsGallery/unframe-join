import assert from "node:assert/strict";
import { after, test } from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { applyCalendarChange, readAvailability, reservationsPath } from "../netlify/functions/_lib/rentalCalendar.mjs";
import { applicationsPath } from "../netlify/functions/_lib/salonShared.mjs";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("This test must only run against the Firestore Emulator");
const firebase = initializeApp({ projectId: "demo-unframe-rental-calendar" }, "rental-integration");
const db = getFirestore(firebase);
const now = new Date("2027-01-06T15:00Z");
after(async () => deleteApp(firebase));
const app = (id) => db.collection(applicationsPath).doc(id);
const slot = (id) => db.collection(reservationsPath).doc(id);
const change = (action, input = {}, date = now) => applyCalendarChange(db, { action, ...input }, date);

test("일정 확정 UI가 사용하는 서버: 중첩 경합과 오래된 결제 대기, 인접 주, 승인·취소, 공개 정보", async () => {
  await Promise.all([
    app("inquiryA").set({ trackType: "rental", status: "review", name: "PRIVATE NAME", title: "PRIVATE TITLE", date: "2027-01-07", endDate: "2027-01-13", durationMode: "week" }),
    app("inquiryB").set({ trackType: "rental", status: "review", date: "2027-01-14", endDate: "2027-01-20", durationMode: "week" }),
    app("flexible").set({ trackType: "rental", status: "review", date: "2027-01-07", durationMode: "flexible" }),
    app("historic").set({ trackType: "rental", status: "confirmed", selectedDate: "2027-01-28" }),
    slot("2027-01-28").set({ status: "confirmed", confirmedArtist: "PRIVATE LEGACY NAME" }),
  ]);
  assert.equal((await readAvailability(db, now)).weeks[0].reviewCount, 1);
  await assert.rejects(change("hold", { applicationId: "inquiryA", version: 0, startDate: "", endDate: "" }), { statusCode: 400 });
  await assert.rejects(change("create_block", { id: "manual_legacy", title: "legacy", status: "planned", startDate: "2027-02-01", endDate: "2027-02-05" }), { statusCode: 409 });
  const [a, b] = await Promise.allSettled([
    change("hold", { applicationId: "inquiryA", version: 0, startDate: "2027-01-07", endDate: "2027-01-13" }),
    change("create_block", { id: "manual_race", title: "race", status: "planned", startDate: "2027-01-09", endDate: "2027-01-10" }),
  ]);
  assert.equal([a.status, b.status].filter(x => x === "fulfilled").length, 1);
  assert.equal([a, b].find(x => x.status === "rejected").reason.statusCode, 409);
  if (b.status === "fulfilled") {
    assert.equal((await app("inquiryA").get()).get("status"), "review");
    await change("delete_block", { id: "manual_race", version: 1 });
    await change("hold", { applicationId: "inquiryA", version: 0, startDate: "2027-01-07", endDate: "2027-01-13" });
  }
  assert.equal((await app("inquiryA").get()).get("status"), "payment_pending");
  assert.equal((await slot("rental_inquiryA").get()).get("status"), "payment_pending");
  const weeks = (await readAvailability(db, new Date("2027-01-08T00:00:00Z"))).weeks;
  assert.equal(weeks.find(x => x.start === "2027-01-28").available, false);
  const held = (await readAvailability(db, now)).weeks[0];
  assert.equal(held.available, false);
  assert.equal(held.reviewCount, 0);
  assert.equal(held.submittedCount, 1);
  const laterChange = { applicationId: "inquiryB", version: 0, startDate: "2027-01-08", endDate: "2027-01-13" };
  await assert.rejects(change("hold", laterChange, new Date("2027-01-08T00:00:00Z")), { statusCode: 409 });
  await change("hold", { ...laterChange, startDate: "2027-01-14", endDate: "2027-01-20" });
  const confirm = { applicationId: "inquiryA", version: 1, paymentVerified: true, paymentReference: "ORDER_123" };
  await assert.rejects(change("confirm", { ...confirm, paymentVerified: false }), { statusCode: 400 });
  await assert.rejects(change("confirm", { ...confirm, version: 0 }), { statusCode: 409 });
  await change("confirm", confirm);
  await assert.rejects(change("confirm", { ...confirm, applicationId: "inquiryB" }), { statusCode: 409 });
  assert.equal((await app("inquiryA").get()).get("status"), "confirmed");
  assert.equal((await slot("rental_inquiryA").get()).get("status"), "confirmed");
  await assert.rejects(change("release", { applicationId: "inquiryA", version: 2 }), { statusCode: 400 });
  await change("release", { applicationId: "inquiryA", version: 2, releaseVerified: true });
  assert.equal((await app("inquiryA").get()).get("status"), "review");
  assert.equal((await slot("rental_inquiryA").get()).exists, false);
  const manual = { id: "manual_change", title: "test event", status: "planned", startDate: "2027-02-11", endDate: "2027-02-13" };
  await change("create_block", manual);
  await assert.rejects(change("edit_block", { ...manual, version: 1, startDate: "2027-01-18", endDate: "2027-01-20" }), { statusCode: 409 });
  assert.equal((await slot(manual.id).get()).get("startDate"), manual.startDate);
  await change("edit_block", { ...manual, version: 1, endDate: "2027-02-14" });
  await assert.rejects(change("delete_block", { id: manual.id, version: 1 }), { statusCode: 409 });
  assert.equal((await slot(manual.id).get()).get("endDate"), "2027-02-14");
  await change("delete_block", { id: manual.id, version: 2 });
  const publicData = await readAvailability(db, now);
  assert.equal(publicData.weeks[0].available, true);
  assert.equal(publicData.weeks[0].reviewCount, 1);
  assert.equal(publicData.weeks[0].submittedCount, 1);
  assert.equal(publicData.weeks[1].reviewCount, 0);
  assert.equal(publicData.weeks[1].submittedCount, 1);
  assert.equal(publicData.weeks[1].available, false);
  assert.doesNotMatch(JSON.stringify(publicData), /PRIVATE|inquiryB/);
  assert.equal((await app("historic").get()).get("status"), "confirmed");
});
