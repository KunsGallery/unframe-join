import { civilAdd, formatSlots, seoulToday } from "../src/lib/rentalDates.js";
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const ROOT = "artifacts/unframe-join";
const APPLICATIONS = `${ROOT}/public/data/applications`;
const OPEN_CALLS = `${ROOT}/public/data/openCalls`;
const SALON_PRIVATE = `${ROOT}/admin/data/salonPrivate`;
const BASE = "https://files.unframe.kr";

const tokens = {
  owner: { uid: "owner", email: "owner@gmail.com", email_verified: true, firebase: { sign_in_provider: "google.com" } },
  anonymous: { uid: "anon", firebase: { sign_in_provider: "anonymous" } },
  admin: { uid: "admin", email: "gallerykuns@gmail.com", email_verified: true, firebase: { sign_in_provider: "google.com" } },
};

let store;
let autoId = 0;

const snapshot = (path, id) => {
  const data = store[path]?.[id];
  return { id, exists: Boolean(data), data: () => data };
};
const write = (path, id, data) => { (store[path] ||= {})[id] = data; };
const docRef = (path, id) => ({
  path,
  id,
  get: async () => snapshot(path, id),
  set: async (data) => write(path, id, data),
  update: async (data) => write(path, id, { ...store[path][id], ...data }),
});
const fakeDb = {
  collection: (path) => ({ doc: (id) => docRef(path, id ?? `auto-${(autoId += 1)}`) }),
  runTransaction: (callback) => callback({
    get: (ref) => ref.get(),
    set: (ref, data) => write(ref.path, ref.id, data),
  }),
};

mock.module("../netlify/functions/_lib/firebaseDatabase.mjs", { namedExports: { adminApp: {}, adminDb: fakeDb } });
mock.module("firebase-admin/auth", {
  namedExports: {
    getAuth: () => ({
      verifyIdToken: async (token) => {
        if (!tokens[token]) throw new Error("bad token");
        return tokens[token];
      },
    }),
  },
});

const { handler: submit } = await import("../netlify/functions/submit-application.mjs");
const { senderAddress } = await import("../netlify/functions/_lib/guestInquiry.mjs");
const { handler: sign } = await import("../netlify/functions/r2-sign-upload.mjs");
const { handler: searchMusic } = await import("../netlify/functions/search-youtube-music.mjs");
const { handler: viewFiles } = await import("../netlify/functions/view-files.mjs");
const { sendSalonAlimtalk } = await import("../netlify/functions/_lib/salonShared.mjs");

const post = (handler, body, token = "owner") => handler({
  httpMethod: "POST",
  headers: { authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
});
const guest = (body, address = "203.0.113.7") => submit({
  httpMethod: "POST",
  headers: address ? { "x-nf-client-connection-ip": address } : {},
  body: JSON.stringify(body),
});
const onlyApplication = () => Object.values(store[APPLICATIONS] || {})[0];

const work = (name = "a", overrides = {}) => ({
  imageUrl: `${BASE}/open-call/works/2026/11/owner/${name}.jpg`,
  title: "제목", material: "재료", height: "60", width: "90.5", year: "2026", price: "1200000", ...overrides,
});
const openCallBody = (overrides = {}) => ({
  trackType: "open-call",
  openCallId: "call-1",
  name: "지원자",
  englishName: "Ji Won",
  phone: "010-1111-2222",
  email: "artist@example.com",
  birthYear: "1990",
  snsLink: "https://instagram.com/artist",
  works: [work("a"), work("b")],
  portfolioUrl: `${BASE}/open-call/portfolio/2026/11/owner/p.pdf`,
  termsAgreed: true,
  salesAgreed: true,
  customFieldAnswers: {},
  ...overrides,
});
const rentalBody = (overrides = {}) => ({
  trackType: "rental", title: "팝업", name: "담당", phone: "01011112222", email: "a@example.com",
  purpose: "전시", plan: "계획", privacyAgreed: true, ...overrides,
});
const collaborationBody = (overrides = {}) => ({
  trackType: "collaboration", title: "제안", name: "담당", phone: "01011112222", email: "a@example.com",
  category: "공동 기획", idea: "아이디어", privacyAgreed: true, ...overrides,
});

beforeEach(() => {
  autoId = 0;
  process.env.R2_PUBLIC_BASE_URL = BASE;
  process.env.R2_ACCOUNT_ID = "dummy";
  process.env.R2_ACCESS_KEY_ID = "dummy";
  process.env.R2_SECRET_ACCESS_KEY = "dummy";
  process.env.R2_BUCKET_NAME = "bucket";
  delete process.env.R2_PRIVATE_BUCKET_NAME;
  process.env.YOUTUBE_API_KEY = "yt";
  store = {
    [OPEN_CALLS]: {
      "call-1": {
        title: "공고", status: "open", isVisible: true,
        formSettings: {
          customFields: [
            { id: "q1", label: "서버 질문", type: "text", required: true, maxLength: 10 },
            { id: "off", label: "꺼진 질문", type: "text", enabled: false },
          ],
        },
      },
      draft: { title: "초안", status: "draft" },
      hidden: { title: "숨김", status: "open", isVisible: false },
      ended: { title: "마감", status: "open", applicationEndAt: "2000-01-01" },
    },
  };
});

const withQ1 = (overrides = {}) => openCallBody({ customFieldAnswers: { q1: { value: "답변" } }, ...overrides });

test("오픈콜: 정상 지원은 서버가 초기 상태와 소유자를 정해 저장한다", async () => {
  const result = await post(submit, withQ1({ status: "approved", userId: "victim", openCallAdminMemo: "x", receivedEmailClaimedAt: "y" }));
  assert.equal(result.statusCode, 201);
  assert.ok(JSON.parse(result.body).applicationId);
  const saved = onlyApplication();
  assert.equal(saved.status, "review");
  assert.equal(saved.userId, "owner");
  assert.equal(saved.trackType, "open-call");
  assert.equal(saved.openCallTitle, "공고");
  assert.equal(saved.phone, "01011112222");
  assert.equal(saved.englishName, "Ji Won");
  assert.equal(saved.termsAgreed, true);
  assert.equal(saved.salesAgreed, true);
  assert.equal(saved.privacyAgreed, true);
  assert.ok(saved.agreedAt instanceof Date);
  assert.equal(saved.works.length, 2);
  assert.equal(saved.works[1].price, "1200000");
  assert.equal(saved.works[1].size, "60 x 90.5 cm");
  assert.ok(saved.submittedAt instanceof Date);
  assert.equal("openCallAdminMemo" in saved, false);
  assert.equal("receivedEmailClaimedAt" in saved, false);
});

test("오픈콜: 비공개·초안·마감·없는 공고에는 지원할 수 없다", async () => {
  for (const openCallId of ["draft", "hidden", "ended"]) {
    assert.equal((await post(submit, withQ1({ openCallId }))).statusCode, 409, openCallId);
  }
  assert.equal((await post(submit, withQ1({ openCallId: "nope" }))).statusCode, 404);
  assert.equal(store[APPLICATIONS], undefined);
});

test("오픈콜: 필수 항목·동의·형식을 서버에서 검증한다", async () => {
  const cases = [
    { termsAgreed: false },
    { salesAgreed: false },
    { termsAgreed: "true" },
    { name: " " },
    { englishName: "" },
    { phone: "123" },
    { email: "" },
    { email: "not-an-email" },
    { birthYear: "" },
    { birthYear: "90" },
    { snsLink: "" },
    { portfolioUrl: "" },
    { works: [] },
    { works: [work("a")] },
    { works: [work("a"), work("b", { price: "" })] },
    { works: [work("a"), work("b", { title: "" })] },
    { works: [work("a"), work("b", { material: "" })] },
    { works: [work("a"), work("b", { year: "" })] },
    { works: [work("a"), work("b", { height: "" })] },
    { works: [work("a"), work("b", { width: "" })] },
    { works: [work("a"), work("b", { height: "큰 작품" })] },
    { works: [work("a"), work("b", { width: "0" })] },
    { works: [work("a"), work("b", { imageUrl: "" })] },
    { works: Array.from({ length: 7 }, (_, index) => work(String(index))) },
    { customFieldAnswers: {} },
    { customFieldAnswers: { q1: { value: "12345678901" } } },
  ];
  for (const overrides of cases) {
    const result = await post(submit, withQ1(overrides));
    assert.equal(result.statusCode, 400, JSON.stringify(overrides));
  }
  assert.equal(store[APPLICATIONS], undefined);
});

test("오픈콜: 파일 URL은 우리 저장소의 오픈콜 경로만 허용한다", async () => {
  const urls = ["https://evil.example/a.jpg", "javascript:alert(1)", `${BASE}/documents/a.pdf`, `http://files.unframe.kr/open-call/portfolio/a.pdf`];
  for (const portfolioUrl of urls) {
    assert.equal((await post(submit, withQ1({ portfolioUrl }))).statusCode, 400, portfolioUrl);
  }
  const works = [work("a"), work("b", { imageUrl: "https://evil.example/a.jpg" })];
  assert.equal((await post(submit, withQ1({ works }))).statusCode, 400);
});

test("오픈콜: 답변은 공고에 정의된 문항으로만 저장되고 라벨은 서버 값을 쓴다", async () => {
  await post(submit, withQ1({
    customFieldAnswers: { q1: { value: "답변", label: "FORGED" }, injected: { value: "x", label: "y" }, off: { value: "z" } },
  }));
  const answers = onlyApplication().customFieldAnswers;
  assert.deepEqual(Object.keys(answers), ["q1"]);
  assert.equal(answers.q1.label, "서버 질문");
});

test("긴 입력과 많은 작품은 잘라 저장하지 않고 거부하거나 상한을 둔다", async () => {
  assert.equal((await post(submit, withQ1({ name: "가".repeat(101) }))).statusCode, 400);
  assert.equal((await post(submit, rentalBody({ plan: "x".repeat(900000) }))).statusCode, 400);
  assert.equal((await post(submit, withQ1({ artistStatement: "가".repeat(501) }))).statusCode, 400);
});

test("오픈콜: 선택 항목은 비워도 되고 입력하면 저장된다", async () => {
  assert.equal((await post(submit, withQ1())).statusCode, 201);
  assert.equal(onlyApplication().stageName, "");
  assert.equal(onlyApplication().otherLink, "");
  assert.equal(onlyApplication().artistStatement, "");

  store[APPLICATIONS] = {};
  const filled = await post(submit, withQ1({ stageName: "활동명", otherLink: "https://blog.example", artistStatement: "짧은 소개" }));
  assert.equal(filled.statusCode, 201);
  assert.equal(onlyApplication().stageName, "활동명");
  assert.equal(onlyApplication().otherLink, "https://blog.example");
  assert.equal(onlyApplication().artistStatement, "짧은 소개");
});

test("오픈콜: 작품은 6점까지 받고 빈 줄은 저장하지 않는다", async () => {
  const six = Array.from({ length: 6 }, (_, index) => work(String(index)));
  assert.equal((await post(submit, withQ1({ works: six }))).statusCode, 201);
  assert.equal(onlyApplication().works.length, 6);

  store[APPLICATIONS] = {};
  const blank = { imageUrl: "", title: "", material: "", height: "", width: "", year: "", price: "" };
  assert.equal((await post(submit, withQ1({ works: [work("a"), blank, work("b"), blank] }))).statusCode, 201);
  assert.equal(onlyApplication().works.length, 2);
});

test("오픈콜: 지원자가 동의한 약관 내용을 지원서에 함께 남긴다", async () => {
  store[OPEN_CALLS]["call-1"].termsText = "이번 공고 약관";
  await post(submit, withQ1());
  assert.equal(onlyApplication().termsText, "이번 공고 약관");
});

test("오픈콜: 약관을 따로 쓰지 않은 공고는 기본 약관을 남긴다", async () => {
  await post(submit, withQ1());
  assert.match(onlyApplication().termsText, /개인정보/);
});

test("대관: 허용 필드만 저장하고 문의 유형을 서버가 정한다", async () => {
  const result = await post(submit, rentalBody({ status: "approved", openCallAdminMemo: "x", junk: "y", inquiryType: "forged" }));
  assert.equal(result.statusCode, 201);
  const saved = onlyApplication();
  assert.equal(saved.status, "review");
  assert.equal(saved.inquiryType, "space-rental");
  assert.equal(saved.realName, "담당");
  assert.equal(saved.applicantEmail, "a@example.com");
  assert.match(saved.privacyNoticeVersion, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(saved.agreedAt instanceof Date);
  assert.equal("junk" in saved, false);
  assert.equal("openCallAdminMemo" in saved, false);
});

test("대관: 지킴이는 고른 문의에만 남는다", async () => {
  await post(submit, rentalBody());
  assert.equal(onlyApplication().attendant, "");
  store[APPLICATIONS] = {};
  await post(submit, rentalBody({ attendant: "yes" }));
  assert.equal(onlyApplication().attendant, "");
  store[APPLICATIONS] = {};
  await post(submit, rentalBody({ attendant: true }));
  assert.equal(onlyApplication().attendant, "추가 희망");
});

test("대관: 정규 기간의 요일·길이·공개 기간은 서버에서 확인한다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-03-01T03:00:00Z") });
  const today = seoulToday();
  const mid = formatSlots("four_day", today)[0];
  const one = formatSlots("day", today)[0];
  assert.equal((await post(submit, rentalBody({ durationMode: "four_day", date: mid.start, endDate: civilAdd(mid.end, 1) }))).statusCode, 400);
  assert.equal((await post(submit, rentalBody({ durationMode: "day", date: one.start, endDate: civilAdd(one.end, 1) }))).statusCode, 400);
  assert.equal((await post(submit, rentalBody({ durationMode: "day", date: civilAdd(one.start, 35), endDate: civilAdd(one.end, 35) }))).statusCode, 400);
  assert.equal((await post(submit, rentalBody({ durationMode: "unsupported" }))).statusCode, 400);
  assert.equal((await post(submit, rentalBody({ durationMode: "four_day", date: mid.start, endDate: mid.end }))).statusCode, 201);
  assert.equal(onlyApplication().durationMode, "four_day");
  assert.equal(onlyApplication().hours, "4일");
  store[APPLICATIONS] = {};
  assert.equal((await post(submit, rentalBody({ durationMode: "day", date: one.start, endDate: one.end }))).statusCode, 201);
  assert.equal(onlyApplication().durationMode, "day");
  assert.equal(onlyApplication().date, onlyApplication().endDate);
});

test("대관: 여는 날 전 날짜는 개별 문의도 받지 않고, 날짜 미정과 여는 날 이후는 받는다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T03:00:00Z") });
  const january = await post(submit, rentalBody({ durationMode: "flexible", date: "2027-01-20", endDate: "" }));
  assert.equal(january.statusCode, 400);
  assert.match(january.body, /2027년 2월 1일부터/);
  assert.equal((await post(submit, rentalBody({ durationMode: "week", date: "2027-01-28", endDate: "2027-02-03" }))).statusCode, 400);
  assert.deepEqual(store[APPLICATIONS] ?? {}, {});
  assert.equal((await post(submit, rentalBody({ durationMode: "flexible", date: "", endDate: "" }))).statusCode, 201);
  store[APPLICATIONS] = {};
  assert.equal((await post(submit, rentalBody({ durationMode: "flexible", date: "2027-02-02", endDate: "" }))).statusCode, 201);
  store[APPLICATIONS] = {};
  assert.equal((await post(submit, rentalBody({ durationMode: "week", date: "2027-02-04", endDate: "2027-02-10" }))).statusCode, 201);
});

test("대관: 오픈 기념 할인은 서버 시각과 시작일로 정하고, 브라우저가 보낸 값은 쓰지 않는다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-31T14:59:59Z") });
  const scope = { supportScope: "전시 프로그램: UN-FRAME", openingDiscount: { percent: 90, listPrice: 1 }, appliedOn: "2026-12-01" };
  const send = async (overrides) => {
    store[APPLICATIONS] = {};
    const result = await post(submit, rentalBody({ ...scope, ...overrides }));
    assert.equal(result.statusCode, 201);
    assert.deepEqual(JSON.parse(result.body).openingDiscount, onlyApplication().openingDiscount);
    return onlyApplication().openingDiscount;
  };
  const early = await send({ durationMode: "week", date: "2027-04-29", endDate: "2027-05-05" });
  assert.deepEqual([early.percent, early.listPrice, early.appliedOn, early.lastStart], [20, 250, "2027-01-31", "2027-04-30"]);
  assert.equal((await send({ date: "" })).percent, 20, "날짜 미정도 신청한 날의 비율을 남긴다");

  t.mock.timers.setTime(Date.parse("2027-01-31T15:00:00Z"));
  assert.equal((await send({ date: "2027-03-04" })).percent, 10);

  t.mock.timers.setTime(Date.parse("2027-04-30T15:00:00Z"));
  assert.equal(await send({ date: "2027-06-03" }), undefined);
});

test("대관: FOR-CONTEXT는 할인 없이 학교와 학위 과정을 받고, 다른 프로그램에는 남기지 않는다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-10T03:00:00Z") });
  const thesis = { supportScope: "전시 프로그램: FOR-CONTEXT", date: "2027-03-04", school: "한국대학교 대학원", degreeCourse: "석사 과정" };
  assert.equal((await post(submit, rentalBody({ ...thesis, school: "" }))).statusCode, 400);
  assert.equal((await post(submit, rentalBody({ ...thesis, degreeCourse: "일반" }))).statusCode, 400);
  const result = await post(submit, rentalBody(thesis));
  assert.equal(result.statusCode, 201);
  assert.equal(JSON.parse(result.body).openingDiscount, undefined);
  assert.equal("openingDiscount" in onlyApplication(), false);
  assert.deepEqual([onlyApplication().school, onlyApplication().degreeCourse], ["한국대학교 대학원", "석사 과정"]);
  store[APPLICATIONS] = {};
  await post(submit, rentalBody({ ...thesis, supportScope: "전시 프로그램: ON-STAGE" }));
  assert.equal("school" in onlyApplication(), false);
  assert.equal(onlyApplication().openingDiscount.listPrice, 190);
});

test("대관·협업: 이메일을 비우면 로그인 이메일을 쓴다", async () => {
  await post(submit, rentalBody({ email: "" }));
  assert.equal(onlyApplication().applicantEmail, "owner@gmail.com");
});

test("협업: 필수 항목과 참고 링크 형식을 검증한다", async () => {
  assert.equal((await post(submit, collaborationBody())).statusCode, 201);
  store[APPLICATIONS] = {};
  assert.equal((await post(submit, collaborationBody({ idea: "" }))).statusCode, 400);
  assert.equal((await post(submit, collaborationBody({ referenceUrl: "javascript:alert(1)" }))).statusCode, 400);
  assert.equal((await post(submit, collaborationBody({ privacyAgreed: false }))).statusCode, 400);
  assert.deepEqual(store[APPLICATIONS], {});
});

test("접수: 알 수 없는 유형·SALON·익명·비로그인을 거부한다", async () => {
  assert.equal((await post(submit, { trackType: "salon" })).statusCode, 400);
  assert.equal((await post(submit, { trackType: "other" })).statusCode, 400);
  for (const body of [collaborationBody(), withQ1()]) {
    assert.equal((await post(submit, body, "anonymous")).statusCode, 403, body.trackType);
    assert.equal((await guest(body)).statusCode, 401, body.trackType);
  }
  assert.equal((await post(submit, rentalBody(), "bad")).statusCode, 401, "풀린 로그인은 비회원으로 바꾸지 않는다");
  assert.equal(store[APPLICATIONS], undefined);
});

test("접수: 사용자당 시간당 5건을 넘으면 429", async () => {
  for (let i = 0; i < 5; i += 1) assert.equal((await post(submit, rentalBody())).statusCode, 201);
  assert.equal((await post(submit, rentalBody())).statusCode, 429);
});

const signBody = (overrides = {}) => ({ fileName: "work.png", contentType: "image/png", fileSize: 1000, folder: "open-call/works", ...overrides });

test("업로드: 공고 포스터 폴더는 관리자만 쓸 수 있다", async () => {
  const body = signBody({ folder: "open-call/posters", isAdminUpload: true });
  assert.equal((await post(sign, body, "admin")).statusCode, 200);
  assert.equal((await post(sign, body, "owner")).statusCode, 403);
  assert.equal((await post(sign, signBody({ folder: "open-call/posters" }))).statusCode, 400);
});

test("업로드: 서명에 content-type이 포함된다", async () => {
  const result = await post(sign, signBody());
  assert.equal(result.statusCode, 200);
  const url = new URL(JSON.parse(result.body).signedUrl);
  assert.ok(url.searchParams.get("X-Amz-SignedHeaders").split(";").includes("content-type"));
});

test("업로드: 확장자가 형식과 다르면 거부한다", async () => {
  for (const fileName of ["evil.html", "evil.svg", "evil.png.html", "noextension"]) {
    assert.equal((await post(sign, signBody({ fileName }))).statusCode, 400, fileName);
  }
  assert.equal((await post(sign, signBody({ fileName: "a.PNG" }))).statusCode, 200);
  assert.equal((await post(sign, signBody({ fileName: "a.pdf", contentType: "application/pdf" }))).statusCode, 200);
});

test("업로드: 사용자당 빈도 제한을 넘으면 429, 관리자 업로드는 제외", async () => {
  for (let i = 0; i < 60; i += 1) assert.equal((await post(sign, signBody())).statusCode, 200);
  assert.equal((await post(sign, signBody())).statusCode, 429);
  assert.equal((await post(sign, signBody({ isAdminUpload: true }), "admin")).statusCode, 200);
});

const PRIVATE = "r2-private://";
// The SDK may sign path-style (/bucket/key) or virtual-hosted (bucket.host/key) URLs.
const inBucket = (signed, bucket) => { const url = new URL(signed); return url.hostname.startsWith(`${bucket}.`) || url.pathname.startsWith(`/${bucket}/`); };
const privateWork = (name, uid = "owner") => work(name, { imageUrl: `${PRIVATE}open-call/works/2026/11/${uid}/${name}.jpg` });
const privatePortfolio = (uid = "owner") => `${PRIVATE}open-call/portfolio/2026/11/${uid}/p.pdf`;

test("비공개 파일: 비공개 버킷을 설정하면 지원자 파일은 공개 주소 없이 참조만 받는다", async () => {
  process.env.R2_PRIVATE_BUCKET_NAME = "private-bucket";
  for (const folder of ["open-call/works", "open-call/portfolio"]) {
    const contentType = folder.endsWith("works") ? "image/png" : "application/pdf";
    const fileName = folder.endsWith("works") ? "a.png" : "a.pdf";
    const body = JSON.parse((await post(sign, signBody({ folder, contentType, fileName }))).body);
    assert.equal(body.publicUrl, "", folder);
    assert.match(body.fileRef, new RegExp(`^r2-private://${folder}/\\d{4}/\\d{2}/owner/`));
    assert.ok(inBucket(body.signedUrl, "private-bucket"), "비공개 버킷에 올린다");
  }
  const poster = JSON.parse((await post(sign, signBody({ folder: "open-call/posters", isAdminUpload: true }), "admin")).body);
  assert.equal(poster.fileRef, poster.publicUrl, "공고 포스터는 계속 공개");
  assert.ok(poster.publicUrl.startsWith(BASE));
});

test("비공개 파일: 버킷을 설정하기 전에는 지금처럼 공개 주소를 쓴다", async () => {
  const body = JSON.parse((await post(sign, signBody())).body);
  assert.ok(body.publicUrl.startsWith(`${BASE}/open-call/works/`));
  assert.equal(body.fileRef, body.publicUrl);
});

test("비공개 파일: 지원서에는 본인이 올린 비공개 파일만 넣을 수 있다", async () => {
  process.env.R2_PRIVATE_BUCKET_NAME = "private-bucket";
  const ok = await post(submit, withQ1({ works: [privateWork("a"), privateWork("b")], portfolioUrl: privatePortfolio() }));
  assert.equal(ok.statusCode, 201);
  assert.equal(onlyApplication().portfolioUrl, privatePortfolio());
  assert.equal(onlyApplication().works[0].imageUrl, privateWork("a").imageUrl);

  const cases = [
    { portfolioUrl: privatePortfolio("someone-else") },
    { works: [privateWork("a"), privateWork("b", "someone-else")] },
    { portfolioUrl: `${PRIVATE}open-call/works/2026/11/owner/p.pdf` },
    { portfolioUrl: `${PRIVATE}open-call/portfolio/2026/11/owner/../x/p.pdf` },
  ];
  for (const overrides of cases) assert.equal((await post(submit, withQ1(overrides))).statusCode, 400, JSON.stringify(overrides));
  delete process.env.R2_PRIVATE_BUCKET_NAME;
  assert.equal((await post(submit, withQ1({ portfolioUrl: privatePortfolio() }))).statusCode, 400, "버킷이 없으면 참조를 받지 않는다");
});

test("비공개 파일: 본인 파일과 관리자만 열람 링크를 받는다", async () => {
  process.env.R2_PRIVATE_BUCKET_NAME = "private-bucket";
  const mine = privatePortfolio();
  const theirs = privatePortfolio("someone-else");
  const asOwner = JSON.parse((await post(viewFiles, { refs: [mine, theirs, `${BASE}/x.png`] })).body);
  assert.deepEqual(Object.keys(asOwner.urls), [mine]);
  assert.ok(inBucket(asOwner.urls[mine], "private-bucket"));
  assert.ok(new URL(asOwner.urls[mine]).pathname.includes("/open-call/portfolio/2026/11/owner/"));
  assert.ok(Number(new URL(asOwner.urls[mine]).searchParams.get("X-Amz-Expires")) <= 600);
  const asAdmin = JSON.parse((await post(viewFiles, { refs: [mine, theirs] }, "admin")).body);
  assert.deepEqual(Object.keys(asAdmin.urls).sort(), [mine, theirs].sort());
  assert.equal((await post(viewFiles, { refs: [mine] }, "anonymous")).statusCode, 403);
  assert.equal((await post(viewFiles, { refs: [mine] }, "nobody")).statusCode, 401);
  delete process.env.R2_PRIVATE_BUCKET_NAME;
  assert.equal((await post(viewFiles, { refs: [mine] })).statusCode, 503);
});

test("YouTube 검색: 로그인이 필요하고 빈도 제한이 있다", async () => {
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) });
  const search = (token) => searchMusic({
    httpMethod: "GET",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    queryStringParameters: { q: "노래" },
  });
  assert.equal((await search()).statusCode, 401);
  assert.equal((await search("anonymous")).statusCode, 403);
  for (let i = 0; i < 30; i += 1) assert.equal((await search("owner")).statusCode, 200);
  assert.equal((await search("owner")).statusCode, 429);
});

test("SALON 알림: 오픈채팅 코드는 비공개 문서에서 읽는다", async () => {
  process.env.SOLAPI_API_KEY = "k";
  process.env.SOLAPI_API_SECRET = "s";
  let variables;
  globalThis.fetch = async (_url, init) => {
    variables = JSON.parse(init.body).message.kakaoOptions.variables;
    return { ok: true, status: 200, text: async () => "{}" };
  };
  const send = () => sendSalonAlimtalk({
    kind: "approval",
    application: { salonId: "s1", phone: "01011112222" },
    salon: { groupChatUrl: "https://open.kakao.com/o/legacy", notificationSettings: { approvalTemplateId: "t" } },
  });

  await send();
  assert.equal(variables["#{openChatCode}"], "legacy");

  store[SALON_PRIVATE] = { s1: { groupChatUrl: "https://open.kakao.com/o/private" } };
  await send();
  assert.equal(variables["#{openChatCode}"], "private");
});

const RATE_LIMITS = `${ROOT}/admin/data/rateLimits`;
const person = (index) => ({ phone: `0101234${String(index).padStart(4, "0")}`, email: `artist${index}@example.com` });

test("비회원 대관: 로그인 없이 접수되고 주인 없는 문의로 남는다", async () => {
  const result = await guest(rentalBody({ userId: "victim", guest: false, status: "approved" }));
  assert.equal(result.statusCode, 201);
  assert.deepEqual(Object.keys(JSON.parse(result.body)).filter((key) => key !== "openingDiscount").sort(), ["guest", "ok", "receiptSent"]);
  const saved = onlyApplication();
  assert.equal(saved.guest, true);
  assert.equal(saved.userId, null);
  assert.equal(saved.status, "review");
  assert.equal(saved.inquiryType, "space-rental");
  assert.ok(saved.submittedAt instanceof Date);
  assert.ok(saved.agreedAt instanceof Date);
  assert.equal("leaveBlank" in saved, false);
});

test("비회원 대관: 사이트의 익명 세션도 비회원으로 보고, 로그인한 문의는 전과 같다", async () => {
  assert.equal((await post(submit, rentalBody(), "anonymous")).statusCode, 201);
  assert.deepEqual([onlyApplication().guest, onlyApplication().userId], [true, null]);
  store[APPLICATIONS] = {};
  const member = await post(submit, rentalBody({ guest: true }));
  assert.ok(JSON.parse(member.body).applicationId);
  assert.equal(onlyApplication().userId, "owner");
  assert.equal("guest" in onlyApplication(), false);
});

test("비회원 대관: 이메일, 동의, 날짜, FOR-CONTEXT 조건을 똑같이 확인한다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-10T03:00:00Z") });
  const thesis = { supportScope: "전시 프로그램: FOR-CONTEXT" };
  for (const overrides of [{ email: "" }, { email: "x" }, { phone: "1" }, { privacyAgreed: false }, { date: "2027-01-20" }, { durationMode: "day", date: "2027-02-03", endDate: "2027-02-03" }, thesis]) {
    assert.equal((await guest(rentalBody(overrides))).statusCode, 400, JSON.stringify(overrides));
  }
  assert.equal(store[APPLICATIONS], undefined);
  assert.equal(store[RATE_LIMITS], undefined, "잘못 적은 것은 횟수로 세지 않는다");
  assert.equal((await guest(rentalBody({ ...thesis, school: "한국대학교", degreeCourse: "석사 과정" }))).statusCode, 201);
  assert.equal("openingDiscount" in onlyApplication(), false);
  store[APPLICATIONS] = {};
  const discounted = await guest(rentalBody({ supportScope: "전시 프로그램: ON-STAGE" }));
  assert.equal(JSON.parse(discounted.body).openingDiscount.percent, 20);
});

test("비회원 대관: 숨은 칸을 채우면 저장하지 않고 이유를 알린다", async () => {
  const result = await guest(rentalBody({ leaveBlank: "https://spam.example" }));
  assert.equal(result.statusCode, 400);
  assert.match(result.body, /support@unframe\.kr/);
  assert.equal(store[APPLICATIONS], undefined);
});

test("비회원 대관: 같은 곳에서는 한 시간에 5건, 같은 연락처나 이메일로는 하루 3건", async () => {
  for (let i = 0; i < 5; i += 1) assert.equal((await guest(rentalBody(person(i)))).statusCode, 201);
  const blocked = await guest(rentalBody(person(5)));
  assert.equal(blocked.statusCode, 429);
  assert.match(blocked.body, /로그인해서 보내시거나 support@unframe\.kr/);
  assert.equal((await guest(rentalBody(person(5)), "198.51.100.2")).statusCode, 201, "다른 곳은 막지 않는다");
  assert.equal((await post(submit, rentalBody(person(5)))).statusCode, 201, "로그인하면 보낼 수 있다");

  for (const same of [{ phone: "01099998888" }, { email: "Same@Example.com" }]) {
    for (let i = 0; i < 3; i += 1) assert.equal((await guest(rentalBody({ ...person(50 + i), ...same }), "")).statusCode, 201);
    assert.equal((await guest(rentalBody({ ...person(60), ...same, ...(same.email ? { email: "same@example.com" } : {}) }), "")).statusCode, 429, JSON.stringify(same));
    delete store[RATE_LIMITS];
  }
});

test("비회원 대관: 모두 합쳐 하루 50건에서 멈춘다", async () => {
  for (let i = 0; i < 50; i += 1) assert.equal((await guest(rentalBody(person(i)), `198.51.100.${i}`)).statusCode, 201);
  const closed = await guest(rentalBody(person(99)), "198.51.100.99");
  assert.equal(closed.statusCode, 429);
  assert.match(closed.body, /오늘은/);
  assert.equal(Object.keys(store[APPLICATIONS]).length, 50);
  assert.equal((await post(submit, rentalBody())).statusCode, 201);
});

test("비회원 대관: 횟수 기록에는 주소, 연락처, 이메일이 남지 않는다", async () => {
  process.env.SALON_QR_TOKEN_SECRET = "one";
  await guest(rentalBody());
  const first = Object.keys(store[RATE_LIMITS]);
  assert.doesNotMatch(JSON.stringify(store[RATE_LIMITS]), /203\.0\.113|01011112222|a@example/);
  delete store[RATE_LIMITS];
  process.env.SALON_QR_TOKEN_SECRET = "two";
  await guest(rentalBody());
  delete process.env.SALON_QR_TOKEN_SECRET;
  assert.equal(Object.keys(store[RATE_LIMITS]).filter((id) => first.includes(id)).length, 1, "모두 합친 횟수만 비밀값과 상관없다");
});

test("비회원 대관: 보낸 곳은 Netlify가 적은 주소만 믿고, IPv6는 한 집을 하나로 센다", () => {
  const at = (headers) => senderAddress({ headers });
  assert.equal(at({ "x-forwarded-for": "1.2.3.4" }), "");
  assert.equal(at({ "x-nf-client-connection-ip": "203.0.113.7" }), "203.0.113.7");
  assert.equal(at({ "x-nf-client-connection-ip": "::ffff:203.0.113.7" }), "203.0.113.7");
  const home = at({ "x-nf-client-connection-ip": "2001:db8:0:12::1" });
  assert.equal(home, "2001:db8:0:12");
  assert.equal(at({ "x-nf-client-connection-ip": "2001:0db8:0000:0012:aaaa:bbbb:cccc:dddd" }), home);
  assert.notEqual(at({ "x-nf-client-connection-ip": "2001:db8:0:13::1" }), home);
  assert.equal(at({ "x-nf-client-connection-ip": "2001:db8::1" }), "2001:db8:0:0");
});
