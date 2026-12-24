import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const ROOT = "artifacts/unframe-join";
const APPLICATIONS = `${ROOT}/public/data/applications`;
const IMPORTS = `${ROOT}/admin/data/uauImports`;
const PROFILE = (uid) => `${ROOT}/users/${uid}/profile/basic`;
const google = (id, extra = {}) => ({ firebase: { sign_in_provider: "google.com", identities: { "google.com": [id] } }, ...extra });

// U.A.U tokens, and the accounts here that use each Google account.
const tokens = {
  artist: { uid: "uau-artist", email: "artist@example.com", ...google("g-artist") },
  second: { uid: "uau-second", email: "artist@example.com", ...google("g-artist") },
  kakao: { uid: "uau-kakao", email: "artist@example.com", email_verified: true, firebase: { sign_in_provider: "oidc.kakao", identities: { "oidc.kakao": ["k"] } } },
  stranger: { uid: "uau-stranger", email: "artist@example.com", ...google("g-stranger") },
  empty: { uid: "uau-empty", ...google("g-empty") },
  admin: { uid: "uau-admin", email: "gallerykuns@gmail.com", email_verified: true, ...google("g-admin") },
};
const accounts = { "g-artist": "join-artist", "g-empty": "join-empty" };

let docs;
let collections;
let limits;
const snapshot = (path) => ({ id: path.split("/").pop(), exists: path in docs, data: () => docs[path] });
const ref = (path) => ({ path, get: async () => snapshot(path) });
const adminDb = {
  doc: ref,
  collection: (path) => ({
    doc: (id) => ref(`${path}/${id}`),
    where: (field, _op, value) => ({ get: async () => ({ docs: Object.entries(collections[path] || {}).filter(([, data]) => data[field] === value).map(([id, data]) => ({ id, data: () => data })) }) }),
    orderBy: () => ({ limit: () => ({ get: async () => ({ docs: Object.keys(docs).filter((key) => key.startsWith(`${path}/`)).map(snapshot) }) }) }),
  }),
  runTransaction: (work) => work({ get: (target) => target.get(), set: (target, data) => { docs[target.path] = data; } }),
};

mock.module("../netlify/functions/_lib/firebaseAdmin.mjs", { namedExports: { adminDb, isAdminToken: (token) => token.email === "gallerykuns@gmail.com" && token.email_verified === true } });
mock.module("../netlify/functions/_lib/rateLimit.mjs", { namedExports: { enforceRateLimit: async ({ scope, subject }) => { limits.push(`${scope}:${subject}`); } } });
mock.module("../netlify/functions/_lib/r2.mjs", {
  namedExports: {
    r2Settings: () => ({}),
    signPrivateView: async (key) => `https://signed.example/${key}`,
    locateStoredFile: (value) => (typeof value === "string" && value.startsWith("r2-private://") ? { bucket: "private", key: value.slice(13) } : null),
  },
});
mock.module("../netlify/functions/_lib/uauAccounts.mjs", {
  namedExports: {
    verifyUauRequest: async (event) => { const found = tokens[event.headers.authorization.slice(7)]; if (!found) throw Object.assign(new Error("sign in"), { statusCode: 401, code: "sign-in" }); return found; },
    googleIdOf: (decoded) => decoded.firebase.identities["google.com"]?.[0] || "",
    findJoinUid: async (id) => accounts[id] || "",
  },
});

const { handler } = await import("../netlify/functions/uau-import.mjs");
const ask = async (token, body) => { const result = await handler({ httpMethod: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return { status: result.statusCode, body: JSON.parse(result.body) }; };

const application = (uid, extra = {}) => ({
  userId: uid, trackType: "open-call", name: "예시작가", englishName: "Example Artist", stageName: "", birthYear: "1990", phone: "01000000000", email: "artist@example.com", snsLink: "@example", artistStatement: "예시 소개",
  openCallReviewStatus: "selected", status: "review", portfolioUrl: `r2-private://open-call/portfolio/2026/11/${uid}/p.pdf`, submittedAt: "2026-11-20T00:00:00Z",
  works: [{ title: "작품", material: "캔버스에 유채", year: "2026", size: "53 x 45.5 cm", price: "1000000", imageUrl: `r2-private://open-call/works/2026/11/${uid}/a.jpg` }], ...extra,
});

beforeEach(() => {
  limits = [];
  docs = { [PROFILE("join-artist")]: { realName: "예시작가", phone: "01000000000", addressMain: "서울시 어딘가", addressDetail: "1호" }, [PROFILE("join-empty")]: { welcomeSeenAt: "x" } };
  collections = { [APPLICATIONS]: { mine: application("join-artist"), older: application("join-artist", { submittedAt: "2026-01-01T00:00:00Z", works: [] }), rental: application("join-artist", { trackType: "rental" }), theirs: application("someone") } };
});

test("같은 구글 계정의 본인 자료만 돌려주고, 주소·가격·심사 결과·파일 주소는 넣지 않는다", async () => {
  const { status, body } = await ask("artist", { action: "preview" });
  assert.equal(status, 200);
  assert.deepEqual(body.applications.map((item) => item.id), ["mine", "older"]);
  assert.equal(body.profile.realName, "예시작가");
  assert.equal(body.applications[0].works[0].previewUrl, "https://signed.example/open-call/works/2026/11/join-artist/a.jpg");
  assert.doesNotMatch(JSON.stringify(body), /서울시|1호|1000000"|selected|ReviewStatus|portfolio|r2-private|artist@example/);
});

test("이메일이 같아도 구글 계정이 다르거나 연결되지 않았으면 아무것도 보여 주지 않는다", async () => {
  assert.deepEqual(await ask("kakao", { action: "preview" }).then(({ status, body }) => [status, body.code]), [409, "no-google"]);
  assert.deepEqual(await ask("stranger", { action: "preview" }).then(({ status, body }) => [status, body.code]), [404, "no-account"]);
  assert.deepEqual(await ask("empty", { action: "preview" }).then(({ status, body }) => [status, body.code]), [404, "no-data"]);
  assert.deepEqual(await ask("forged", { action: "preview" }).then(({ status, body }) => [status, body.code]), [401, "sign-in"]);
});

test("지원 없이 기본 정보만 적은 사람도 불러올 수 있다", async () => {
  collections[APPLICATIONS] = {};
  const { status, body } = await ask("artist", { action: "preview" });
  assert.equal(status, 200);
  assert.deepEqual(body.applications, []);
});

test("사진 링크는 본인 지원서의 본인 파일만 준다", async () => {
  assert.equal((await ask("artist", { action: "photo", applicationId: "mine", index: 0 })).body.url, "https://signed.example/open-call/works/2026/11/join-artist/a.jpg");
  assert.equal((await ask("artist", { action: "photo", applicationId: "theirs", index: 0 })).status, 404);
  assert.equal((await ask("artist", { action: "photo", applicationId: "mine", index: 9 })).status, 404);
  collections[APPLICATIONS].mine.works[0].imageUrl = "r2-private://open-call/works/2026/11/someone/a.jpg";
  assert.equal((await ask("artist", { action: "photo", applicationId: "mine", index: 0 })).status, 404);
});

test("불러오기 기록은 이 사이트 계정마다 하나라서 다른 U.A.U 계정으로 한 번 더 받을 수 없다", async () => {
  assert.equal((await ask("artist", { action: "complete" })).body.orbs, true);
  assert.equal((await ask("artist", { action: "complete" })).body.orbs, true);
  assert.equal((await ask("second", { action: "complete" })).body.orbs, false);
  assert.equal(docs[`${IMPORTS}/join-artist`].uauUid, "uau-artist");
  assert.equal((await ask("stranger", { action: "complete" })).status, 404);
});

test("불러온 사람 목록은 관리자만 본다", async () => {
  await ask("artist", { action: "complete" });
  assert.equal((await ask("artist", { action: "list" })).status, 403);
  const { status, body } = await ask("admin", { action: "list" });
  assert.equal(status, 200);
  assert.deepEqual(body.imports.map((item) => item.uauUid), ["uau-artist"]);
  assert.deepEqual(Object.keys(body.imports[0]).sort(), ["importedAt", "uauUid"]);
});
