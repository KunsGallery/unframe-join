import assert from "node:assert/strict";
import { after, test } from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { applyCalendarChange, readAvailability, reservationsPath } from "../netlify/functions/_lib/rentalCalendar.mjs";
import { applicationsPath } from "../netlify/functions/_lib/salonShared.mjs";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("This test must only run against the Firestore Emulator");
const firebase = initializeApp({ projectId: "demo-unframe-rental-calendar" }, "rental-integration");
const db = getFirestore(firebase);
const now = new Date("2028-01-04T15:00Z");
after(async () => deleteApp(firebase));
const app = (id) => db.collection(applicationsPath).doc(id);
const slot = (id) => db.collection(reservationsPath).doc(id);
const change = (action, input = {}, date = now) => applyCalendarChange(db, { action, ...input }, date);

test("일정 확정 UI가 사용하는 서버: 중첩 경합과 오래된 결제 대기, 인접 주, 승인·취소, 공개 정보", async () => {
  await Promise.all([
    app("inquiryA").set({ trackType: "rental", status: "review", name: "PRIVATE NAME", title: "PRIVATE TITLE", date: "2028-01-06", endDate: "2028-01-12", durationMode: "week" }),
    app("inquiryB").set({ trackType: "rental", status: "review", date: "2028-01-13", endDate: "2028-01-19", durationMode: "week" }),
    app("flexible").set({ trackType: "rental", status: "review", date: "2028-01-06", durationMode: "flexible" }),
    app("historic").set({ trackType: "rental", status: "confirmed", selectedDate: "2028-01-27" }),
    slot("2028-01-27").set({ status: "confirmed", confirmedArtist: "PRIVATE LEGACY NAME" }),
  ]);
  assert.equal((await readAvailability(db, now)).weeks[0].reviewCount, 1);
  await assert.rejects(change("hold", { applicationId: "inquiryA", version: 0, startDate: "", endDate: "" }), { statusCode: 400 });
  await assert.rejects(change("create_block", { id: "manual_legacy", title: "legacy", status: "planned", startDate: "2028-01-31", endDate: "2028-02-04" }), { statusCode: 409 });
  const [a, b] = await Promise.allSettled([
    change("hold", { applicationId: "inquiryA", version: 0, startDate: "2028-01-06", endDate: "2028-01-12" }),
    change("create_block", { id: "manual_race", title: "race", status: "planned", startDate: "2028-01-08", endDate: "2028-01-09" }),
  ]);
  assert.equal([a.status, b.status].filter(x => x === "fulfilled").length, 1);
  assert.equal([a, b].find(x => x.status === "rejected").reason.statusCode, 409);
  if (b.status === "fulfilled") {
    assert.equal((await app("inquiryA").get()).get("status"), "review");
    await change("delete_block", { id: "manual_race", version: 1 });
    await change("hold", { applicationId: "inquiryA", version: 0, startDate: "2028-01-06", endDate: "2028-01-12" });
  }
  assert.equal((await app("inquiryA").get()).get("status"), "payment_pending");
  assert.equal((await slot("rental_inquiryA").get()).get("status"), "payment_pending");
  const weeks = (await readAvailability(db, new Date("2028-01-07T00:00:00Z"))).weeks;
  assert.equal(weeks.find(x => x.start === "2028-01-27").available, false);
  const held = (await readAvailability(db, now)).weeks[0];
  assert.equal(held.available, false);
  assert.equal("reviewCount" in held, false);
  assert.equal("submittedCount" in held, false);
  const laterChange = { applicationId: "inquiryB", version: 0, startDate: "2028-01-07", endDate: "2028-01-12" };
  await assert.rejects(change("hold", { ...laterChange, format: "flexible" }, new Date("2028-01-07T00:00:00Z")), { statusCode: 409 });
  await change("hold", { ...laterChange, startDate: "2028-01-13", endDate: "2028-01-19" });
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
  const manual = { id: "manual_change", title: "test event", status: "planned", startDate: "2028-02-10", endDate: "2028-02-12" };
  await change("create_block", manual);
  await assert.rejects(change("edit_block", { ...manual, version: 1, startDate: "2028-01-17", endDate: "2028-01-19" }), { statusCode: 409 });
  assert.equal((await slot(manual.id).get()).get("startDate"), manual.startDate);
  await change("edit_block", { ...manual, version: 1, endDate: "2028-02-13" });
  await assert.rejects(change("delete_block", { id: manual.id, version: 1 }), { statusCode: 409 });
  assert.equal((await slot(manual.id).get()).get("endDate"), "2028-02-13");
  await change("delete_block", { id: manual.id, version: 2 });
  const publicData = await readAvailability(db, now);
  assert.equal(publicData.weeks[0].available, true);
  assert.equal(publicData.weeks[0].reviewCount, 1);
  assert.equal(publicData.weeks[0].submittedCount, 1);
  assert.equal("reviewCount" in publicData.weeks[1], false);
  assert.equal("submittedCount" in publicData.weeks[1], false);
  assert.equal(publicData.weeks[1].available, false);
  assert.doesNotMatch(JSON.stringify(publicData), /PRIVATE|inquiryB/);
  assert.equal((await app("historic").get()).get("status"), "confirmed");
});

test("정규 7일, 4일, 하루와 수동 일정이 동일한 잠금과 실제 점유 시간에 따름", async () => {
  const earliest = new Date("2028-02-28T00:00:00Z");
  await Promise.all(["setWeek", "adjacentWeek", "setupDay", "teardownDay", "sameFour", "laterFour"].map((id) => app(id).set({ trackType: "rental", status: "review" })));
  const hold = (applicationId, format, startDate, endDate) => change("hold", { applicationId, version: 0, format, startDate, endDate }, earliest);
  await hold("setWeek", "week", "2028-03-02", "2028-03-08");
  await assert.rejects(hold("setupDay", "flexible", "2028-03-01", "2028-03-01"), { statusCode: 409 });
  await assert.rejects(hold("teardownDay", "flexible", "2028-03-08", "2028-03-08"), { statusCode: 409 });
  await assert.rejects(hold("sameFour", "four_day", "2028-03-02", "2028-03-05"), { statusCode: 409 });
  await assert.rejects(change("create_block", { id: "manual_setup", title: "test setup", status: "planned", startDate: "2028-03-01", endDate: "2028-03-01" }, earliest), { statusCode: 409 });
  await hold("adjacentWeek", "week", "2028-03-09", "2028-03-15");
  await assert.rejects(hold("laterFour", "four_day", "2028-03-16", "2028-03-20"), { statusCode: 400 });
  await hold("laterFour", "four_day", "2028-03-16", "2028-03-19");
  assert.equal((await app("laterFour").get()).get("rentalFormat"), "four_day");
  await Promise.all(["fourSetup", "fourMonday", "fourTuesday", "weekAfterFour"].map((id) => app(id).set({ trackType: "rental", status: "review" })));
  await assert.rejects(hold("fourSetup", "flexible", "2028-03-15", "2028-03-15"), { statusCode: 409 });
  await hold("fourMonday", "day", "2028-03-20", "2028-03-20");
  await hold("fourTuesday", "day", "2028-03-21", "2028-03-21");
  await assert.rejects(hold("weekAfterFour", "day", "2028-03-22", "2028-03-22"), { statusCode: 400 });
  await hold("weekAfterFour", "week", "2028-03-23", "2028-03-29");
});

test("운영자가 7일 전시나 4일 대관으로 등록하면 설치·철수 시간까지 잡고 앞뒤 주는 열려 있다", async () => {
  const block = { id: "manual_setup_kinds", title: "own show", status: "confirmed", startDate: "2028-07-06", endDate: "2028-07-12" };
  const july = async () => (await readAvailability(db, now)).formats.week.slots.filter((s) => s.start >= "2028-06-29" && s.start <= "2028-07-13").map((s) => s.available);
  await change("create_block", { ...block, format: "week" });
  assert.equal((await slot(block.id).get()).get("format"), "week");
  assert.deepEqual(await july(), [true, false, true]);
  await change("edit_block", { ...block, version: 1, format: "flexible" });
  assert.deepEqual(await july(), [true, false, false]);
  await assert.rejects(change("edit_block", { ...block, version: 2, format: "four_day" }), { statusCode: 400 });
  await change("edit_block", { ...block, version: 2, endDate: "2028-07-09", format: "four_day" });
  assert.deepEqual(await july(), [true, false, true]);
  await assert.rejects(change("create_block", { id: "manual_on_setup", title: "x", status: "planned", startDate: "2028-07-05", endDate: "2028-07-05" }), { statusCode: 409 });
  await change("delete_block", { id: block.id, version: 3 });
});

test("대관을 여는 날 전에도 갤러리 일정은 등록하고, 공개 달력은 2월부터 보인다", async () => {
  const december = new Date("2026-12-26T00:00:00Z");
  await change("create_block", { id: "manual_january", title: "own show", status: "confirmed", startDate: "2027-01-14", endDate: "2027-01-20", format: "week" }, december);
  await change("create_block", { id: "manual_january_day", title: "own day", status: "confirmed", startDate: "2027-01-27", endDate: "2027-01-27" }, december);
  const { formats } = await readAvailability(db, december);
  assert.deepEqual(formats.week.slots[0].start, "2027-02-04");
  assert.equal(formats.week.slots[0].available, true);
  assert.equal(Object.values(formats).flatMap(({ slots }) => slots).some((s) => s.start < "2027-02-01"), false);
  await change("delete_block", { id: "manual_january", version: 1 }, december);
  await change("delete_block", { id: "manual_january_day", version: 1 }, december);
});

test("운영 일정을 다시 저장해도 약속한 프로그램 내용과 가격이 남는다", async () => {
  const agreed = { id: "un-frame", name: "UN-FRAME", price: 280, details: ["디렉터 상주 및 전시 운영 지원"] };
  await slot("2028-05-04").set({ status: "confirmed", endDate: "2028-05-10", manualEntry: true, blockTitle: "old", selectedProgram: agreed });
  const edit = { id: "2028-05-04", title: "old", status: "confirmed", startDate: "2028-05-04", endDate: "2028-05-10" };
  await change("edit_block", { ...edit, version: 0, programId: "un-frame" });
  assert.deepEqual((await slot("2028-05-04").get()).get("selectedProgram"), agreed);
  await change("edit_block", { ...edit, version: 1, programId: "beyond-view" });
  assert.equal((await slot("2028-05-04").get()).get("selectedProgram").price, 310);
  await change("edit_block", { ...edit, version: 2, programId: "" });
  assert.equal((await slot("2028-05-04").get()).get("selectedProgram"), null);
});

test("문의 거절·자료 요청·삭제는 서버가 하고, 확보한 일정이 있으면 먼저 해제하게 한다", async () => {
  const note = db.doc("artifacts/unframe-join/admin/data/applicationNotes/toDelete");
  await Promise.all([
    app("toDelete").set({ trackType: "rental", status: "review" }),
    app("toHold").set({ trackType: "rental", status: "review" }),
    app("openCall").set({ trackType: "open-call", status: "review" }),
    note.set({ memo: "private" }),
  ]);
  await change("set_status", { applicationId: "toDelete", version: 0, status: "additional_requested" });
  assert.equal((await app("toDelete").get()).get("status"), "additional_requested");
  await assert.rejects(change("set_status", { applicationId: "toDelete", version: 0, status: "rejected" }), { statusCode: 409 });
  await assert.rejects(change("set_status", { applicationId: "toDelete", version: 1, status: "confirmed" }), { statusCode: 400 });
  await change("set_status", { applicationId: "toDelete", version: 1, status: "rejected" });
  await change("delete_application", { applicationId: "toDelete", version: 2 });
  assert.equal((await app("toDelete").get()).exists, false);
  assert.equal((await note.get()).exists, false);
  await change("hold", { applicationId: "toHold", version: 0, startDate: "2028-06-01", endDate: "2028-06-07", format: "week" });
  await assert.rejects(change("set_status", { applicationId: "toHold", version: 1, status: "rejected" }), { statusCode: 409 });
  await assert.rejects(change("delete_application", { applicationId: "toHold", version: 1 }), { statusCode: 409 });
  await assert.rejects(change("delete_application", { applicationId: "openCall", version: 0 }), { statusCode: 404 });
});

test("관리자 화면이 보내는 그대로: 일정을 추가하면 공개 달력이 닫히고, 고치면 옮겨지고, 지우면 다시 열린다", async () => {
  process.env.FIREBASE_PROJECT_ID = "demo-unframe-rental-calendar";
  const { adminAuth } = await import("../netlify/functions/_lib/firebaseAdmin.mjs");
  const { handler: manage } = await import("../netlify/functions/manage-rental-calendar.mjs");
  const { handler: availability } = await import("../netlify/functions/rental-availability.mjs");
  await db.recursiveDelete(db.collection("artifacts"));
  adminAuth.verifyIdToken = async (token) => ({
    uid: token, email: token === "admin" ? "gallerykuns@gmail.com" : "someone@example.com", email_verified: true, firebase: { sign_in_provider: "google.com" },
  });
  const send = (body, token = "admin") => manage({ httpMethod: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
  const publicWeeks = async () => {
    const response = await availability({ httpMethod: "GET" });
    assert.equal(response.statusCode, 200);
    assert.doesNotMatch(response.body, /비공개 전시|비공개 작가/);
    return JSON.parse(response.body).formats;
  };
  const everySlot = (formats) => Object.values(formats).flatMap(({ slots }) => slots);

  const empty = await publicWeeks();
  assert.deepEqual(Object.keys(empty).sort(), ["day", "four_day", "week"]);
  assert.ok(empty.week.slots.length > 0 && empty.four_day.slots.length > 0);
  assert.ok(everySlot(empty).every((slot) => slot.available), "일정이 없으면 모든 날이 열린다");

  const [first, second] = empty.week.slots.slice(2, 4);
  const id = "manual_" + crypto.randomUUID();
  const form = { id, title: "비공개 전시", owner: "비공개 작가", status: "planned", partnerType: "internal", programId: "" };
  const add = { ...form, action: "create_block", version: 0, startDate: first.start, endDate: first.end };
  assert.equal((await send(add, "")).statusCode, 401);
  assert.equal((await send(add, "stranger")).statusCode, 403);
  assert.equal((await send(add)).statusCode, 200);
  const isOpen = async (slot) => (await publicWeeks()).week.slots.find(({ start }) => start === slot.start).available;
  assert.equal(await isOpen(first), false);
  assert.equal((await send({ ...add, id: "manual_" + crypto.randomUUID() })).statusCode, 409, "같은 기간에 두 번 넣을 수 없다");

  const moved = empty.week.slots[6];
  assert.equal((await send({ ...form, action: "edit_block", version: 1, startDate: moved.start, endDate: moved.end })).statusCode, 200);
  assert.equal(await isOpen(first), true);
  assert.equal(await isOpen(second), true);
  assert.equal(await isOpen(moved), false);

  assert.equal((await send({ action: "delete_block", id, version: 2 })).statusCode, 200);
  assert.ok(everySlot(await publicWeeks()).every((slot) => slot.available));
});
