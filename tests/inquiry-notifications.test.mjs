import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const APPLICATIONS = "artifacts/unframe-join/public/data/applications";
const tokens = {
  owner: { uid: "owner", email: "owner@gmail.com", email_verified: true, firebase: { sign_in_provider: "google.com" } },
};

let store;
let autoId = 0;
let sent;
let resendResponse;

const write = (path, id, data) => { (store[path] ||= {})[id] = data; };
const docRef = (path, id) => ({
  path,
  id,
  get: async () => ({ id, exists: Boolean(store[path]?.[id]), data: () => store[path]?.[id] }),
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

const post = (body) => submit({
  httpMethod: "POST",
  headers: { authorization: "Bearer owner" },
  body: JSON.stringify(body),
});
const saved = () => Object.values(store[APPLICATIONS] || {})[0];

const rental = (overrides = {}) => ({
  trackType: "rental",
  title: "봄 팝업 전시",
  organization: "스튜디오 봄",
  name: "김담당",
  phone: "010-1111-2222",
  email: "contact@example.com",
  purpose: "전시",
  date: "2027-03-02",
  hours: "2주",
  attendees: "하루 50명",
  budget: "300만원 내외",
  plan: "공간 활용 계획입니다",
  equipment: "프로젝터 1대",
  privacyAgreed: true,
  ...overrides,
});
const collaboration = (overrides = {}) => ({
  trackType: "collaboration",
  title: "브랜드 협업 제안",
  organization: "브랜드 팀",
  name: "이담당",
  phone: "01033334444",
  email: "brand@example.com",
  category: "공동 기획",
  idea: "협업 아이디어입니다",
  privacyAgreed: true,
  ...overrides,
});

beforeEach(() => {
  autoId = 0;
  store = {};
  sent = [];
  resendResponse = () => new Response(JSON.stringify({ id: "mail-1" }), { status: 200 });
  process.env.RESEND_API_KEY = "resend-key";
  process.env.MAIL_FROM = "UNFRAME <hello@unframe.kr>";
  process.env.MAIL_TO_ADMIN = "first@unframe.kr, second@unframe.kr";
  process.env.URL = "https://join.unframe.kr";
  globalThis.fetch = async (url, options) => {
    sent.push({ url: String(url), options, body: JSON.parse(options.body) });
    return resendResponse();
  };
});

test("대관 문의가 저장되면 관리자 전원에게 문의 내용을 담은 메일이 한 통 간다", async () => {
  const result = await post(rental());

  assert.equal(result.statusCode, 201);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.resend.com/emails");
  assert.deepEqual(sent[0].body.to, ["first@unframe.kr", "second@unframe.kr"]);
  assert.match(sent[0].body.subject, /대관 문의/);
  assert.match(sent[0].body.subject, /봄 팝업 전시/);
  for (const value of ["스튜디오 봄", "김담당", "01011112222", "contact@example.com", "2027-03-02", "공간 활용 계획입니다", "프로젝터 1대"]) {
    assert.ok(sent[0].body.html.includes(value), `메일 본문에 ${value} 없음`);
  }
  assert.ok(sent[0].body.html.includes("https://join.unframe.kr/?view=admin"));
  assert.ok(sent[0].body.reply_to === "contact@example.com");
  assert.ok(saved().adminNotifiedAt instanceof Date);
});

test("대관 메일에 오픈 기념 할인과 할인가를 적고, 행사가 끝나면 적지 않는다", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-10T03:00:00Z") });
  await post(rental({ supportScope: "전시 프로그램: ON-STAGE" }));
  assert.ok(sent[0].body.html.includes("초기 신청 20% 할인 · ON-STAGE 190만원 → 152만원"));
  await post(rental({ supportScope: "전시 프로그램: FOR-CONTEXT", school: "한국대학교", degreeCourse: "박사 과정" }));
  assert.ok(!sent[1].body.html.includes("오픈 기념 할인"));
  assert.ok(sent[1].body.html.includes("한국대학교") && sent[1].body.html.includes("박사 과정"));
  t.mock.timers.setTime(Date.parse("2027-05-02T03:00:00Z"));
  await post(rental({ date: "2027-06-03" }));
  assert.ok(!sent[2].body.html.includes("오픈 기념 할인"));
});

test("협업 제안도 같은 방식으로 알린다", async () => {
  assert.equal((await post(collaboration({ referenceUrl: "https://example.com/deck" }))).statusCode, 201);

  assert.equal(sent.length, 1);
  assert.match(sent[0].body.subject, /협업 제안/);
  for (const value of ["브랜드 팀", "공동 기획", "협업 아이디어입니다", "https://example.com/deck"]) {
    assert.ok(sent[0].body.html.includes(value), `메일 본문에 ${value} 없음`);
  }
});

test("신청자가 쓴 내용은 HTML로 해석되지 않고 제목은 한 줄이다", async () => {
  await post(rental({ title: "제목\r\nBcc: evil@example.com", plan: "<img src=x onerror=alert(1)>" }));

  assert.ok(!sent[0].body.html.includes("<img src=x"));
  assert.ok(sent[0].body.html.includes("&lt;img src=x"));
  assert.ok(!/[\r\n]/.test(sent[0].body.subject));
});

test("메일 서비스가 실패해도 접수는 성공하고 실패가 기록된다", async () => {
  resendResponse = () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 });

  const result = await post(rental());

  assert.equal(result.statusCode, 201);
  assert.equal(saved().title, "봄 팝업 전시");
  assert.equal(saved().adminNotifiedAt, undefined);
  assert.ok(saved().adminNotifyError);
});

test("메일 요청이 예외를 던져도 접수는 성공한다", async () => {
  globalThis.fetch = async () => { throw new Error("network down"); };

  assert.equal((await post(rental())).statusCode, 201);
  assert.ok(saved().adminNotifyError);
});

test("메일 설정이 없으면 보내지 않고 접수는 성공하며 실패가 기록된다", async () => {
  delete process.env.MAIL_TO_ADMIN;

  assert.equal((await post(rental())).statusCode, 201);
  assert.equal(sent.length, 0);
  assert.ok(saved().adminNotifyError);
});

test("메일 요청은 시간 제한을 둔다", async () => {
  await post(rental());
  assert.ok(sent[0].options.signal instanceof AbortSignal);
});

test("검증에 실패한 문의는 메일을 보내지 않는다", async () => {
  assert.equal((await post(rental({ plan: "" }))).statusCode, 400);
  assert.equal(sent.length, 0);
});

test("오픈콜은 기존 접수 알림 흐름을 쓰므로 여기서 보내지 않는다", async () => {
  store["artifacts/unframe-join/public/data/openCalls"] = {
    "call-1": { title: "공고", isVisible: true, status: "open", formSettings: { customFields: [] } },
  };
  process.env.R2_PUBLIC_BASE_URL = "https://files.unframe.kr";
  const result = await post({
    trackType: "open-call",
    openCallId: "call-1",
    name: "지원자",
    englishName: "Ji Won",
    phone: "01011112222",
    email: "a@example.com",
    birthYear: "1990",
    snsLink: "https://instagram.com/artist",
    works: ["a", "b"].map((name) => ({ imageUrl: `https://files.unframe.kr/open-call/works/2026/11/owner/${name}.jpg`, title: "제목", material: "재료", height: "60", width: "90", year: "2026", price: "100" })),
    portfolioUrl: "https://files.unframe.kr/open-call/portfolio/2026/11/owner/p.pdf",
    termsAgreed: true,
    salesAgreed: true,
  });

  assert.equal(result.statusCode, 201);
  assert.equal(sent.length, 0);
  assert.equal(saved().adminNotifiedAt, undefined);
  assert.equal(saved().adminNotifyError, undefined);
});

const withSolapi = () => {
  process.env.SOLAPI_API_KEY = "solapi-key";
  process.env.SOLAPI_API_SECRET = "solapi-secret";
};
const clearSolapi = () => {
  delete process.env.SOLAPI_API_KEY;
  delete process.env.SOLAPI_API_SECRET;
};
const kakaos = () => sent.filter((request) => request.url.includes("solapi")).map((request) => request.body.message);
const EXPECTED_KEYS = ["#{name}", "#{program_name}", "#{project_name}", "#{selected_date}"];

test("대관 문의자에게 접수 알림톡이 가고 값은 문의 내용으로 채워진다", async () => {
  withSolapi();
  assert.equal((await post(rental())).statusCode, 201);
  clearSolapi();

  assert.equal(kakaos().length, 1);
  const message = kakaos()[0];
  assert.equal(message.to, "01011112222");
  assert.equal(message.kakaoOptions.templateId, "KA01TP260325034339068F1cDumvabAJ");
  assert.deepEqual(Object.keys(message.kakaoOptions.variables).sort(), [...EXPECTED_KEYS].sort());
  assert.deepEqual(message.kakaoOptions.variables, {
    "#{name}": "김담당",
    "#{project_name}": "봄 팝업 전시",
    "#{selected_date}": "2027-03-02",
    "#{program_name}": "전시",
  });
  assert.ok(saved().applicantKakaoSentAt instanceof Date);
});

test("대관 희망 날짜가 없으면 협의 후 결정으로 보낸다", async () => {
  withSolapi();
  await post(rental({ date: "" }));
  clearSolapi();
  assert.equal(kakaos()[0].kakaoOptions.variables["#{selected_date}"], "협의 후 결정");
});

test("협업 제안자에게도 접수 알림톡이 간다", async () => {
  withSolapi();
  await post(collaboration());
  clearSolapi();
  assert.deepEqual(kakaos()[0].kakaoOptions.variables, {
    "#{name}": "이담당",
    "#{project_name}": "브랜드 협업 제안",
    "#{selected_date}": "협의 후 결정",
    "#{program_name}": "공동 기획",
  });
});

test("메시지에 실리는 입력값은 한 줄로 줄이고 길이를 제한한다", async () => {
  withSolapi();
  await post(rental({ title: `첫 줄\r\n둘째 줄 ${"가".repeat(150)}` }));
  clearSolapi();
  const title = kakaos()[0].kakaoOptions.variables["#{project_name}"];
  assert.ok(!/[\r\n]/.test(title));
  assert.ok(title.length <= 60);
});

test("같은 사용자의 접수 알림톡은 하루 3건까지만 보내고 접수는 계속 받는다", async () => {
  withSolapi();
  for (let index = 0; index < 4; index += 1) {
    assert.equal((await post(rental())).statusCode, 201);
  }
  clearSolapi();
  assert.equal(kakaos().length, 3);
});

test("알림톡 발송이 실패해도 접수는 성공하고 실패가 기록된다", async () => {
  withSolapi();
  const mail = resendResponse;
  resendResponse = () => new Response(JSON.stringify({ errorMessage: "fail" }), { status: 400 });
  const result = await post(rental());
  resendResponse = mail;
  clearSolapi();
  assert.equal(result.statusCode, 201);
  assert.ok(saved().applicantKakaoError);
  assert.equal(saved().applicantKakaoSentAt, undefined);
});

test("오픈콜은 기존 접수 알림 흐름을 쓰므로 이 알림톡을 보내지 않는다", async () => {
  withSolapi();
  store["artifacts/unframe-join/public/data/openCalls"] = {
    "call-1": { title: "공고", isVisible: true, status: "open", formSettings: { customFields: [] } },
  };
  process.env.R2_PUBLIC_BASE_URL = "https://files.unframe.kr";
  const result = await post({
    trackType: "open-call", openCallId: "call-1", name: "지원자", englishName: "Ji Won", phone: "01011112222",
    email: "a@example.com", birthYear: "1990", snsLink: "https://x",
    works: ["a", "b"].map((name) => ({ imageUrl: `https://files.unframe.kr/open-call/works/2026/11/owner/${name}.jpg`, title: "t", material: "m", height: "60", width: "90", year: "2026", price: "100" })),
    portfolioUrl: "https://files.unframe.kr/open-call/portfolio/2026/11/owner/p.pdf", termsAgreed: true, salesAgreed: true,
  });
  clearSolapi();
  assert.equal(result.statusCode, 201);
  assert.equal(kakaos().length, 0);
});

const postGuest = (body) => submit({ httpMethod: "POST", headers: { "x-nf-client-connection-ip": "203.0.113.7" }, body: JSON.stringify(body) });
const mails = () => sent.filter((request) => request.url.includes("resend")).map((request) => request.body);

test("비회원 문의도 갤러리에 메일이 가고, 로그인 없이 보냈다고 적는다", async () => {
  assert.equal((await postGuest(rental())).statusCode, 201);
  const mail = mails().find((item) => item.to.includes("first@unframe.kr"));
  assert.ok(mail.html.includes("로그인 없이 보냄") && mail.html.includes("공간 활용 계획입니다"));
  assert.equal(mail.reply_to, "contact@example.com");
  assert.ok(saved().adminNotifiedAt instanceof Date);
  sent = [];
  await post(rental());
  assert.equal(mails().length, 1);
  assert.ok(!mails()[0].html.includes("로그인 없이 보냄"));
});

test("비회원에게 접수 확인 메일이 가고, 보낸 사람이 쓴 글은 싣지 않는다", async () => {
  const words = { title: "나쁜 광고 evil.example", name: "광고 이름", organization: "광고 팀", plan: "광고 계획" };
  const result = await postGuest(rental(words));
  assert.equal(JSON.parse(result.body).receiptSent, true);
  const receipt = mails().find((item) => item.to.includes("contact@example.com"));
  assert.deepEqual(receipt.to, ["contact@example.com"]);
  assert.equal(receipt.reply_to, "support@unframe.kr");
  assert.doesNotMatch(JSON.stringify(receipt), /광고|evil/);
  assert.ok(saved().guestReceiptSentAt instanceof Date);
});

test("접수 확인 메일이 실패해도 비회원 문의는 접수되고, 화면이 알 수 있게 돌려준다", async () => {
  resendResponse = () => new Response("{}", { status: 500 });
  const result = await postGuest(rental());
  assert.equal(result.statusCode, 201);
  assert.equal(JSON.parse(result.body).receiptSent, false);
  assert.ok(saved().guestReceiptError && saved().adminNotifyError);
});

test("비회원 알림톡에는 평범한 이름 말고는 보낸 사람이 쓴 글이 없다", async () => {
  withSolapi();
  await postGuest(rental({ title: "광고 evil.example", purpose: "광고", date: "광고" }));
  await postGuest(rental({ name: "evil.example 클릭" }));
  clearSolapi();
  assert.deepEqual(kakaos()[0].kakaoOptions.variables, {
    "#{name}": "김담당", "#{project_name}": "UNFRAME 대관 문의", "#{selected_date}": "협의 후 결정", "#{program_name}": "공간 대관",
  });
  assert.equal(kakaos()[1].kakaoOptions.variables["#{name}"], "신청자");
  assert.equal(kakaos()[1].kakaoOptions.variables["#{selected_date}"], "2027-03-02");
});
