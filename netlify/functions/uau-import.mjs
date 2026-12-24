// Lets an artist bring what they already wrote here into their U.A.U profile (docs/uau-import.md).
// U.A.U's server calls this with the artist's own U.A.U sign-in. The answer only ever holds the data of
// the account that uses the same Google account, and never an address, a price or a review result.
import { isPrivateRef, parseStoredKey } from "../../src/constants/storedFiles.js";
import { adminDb, isAdminToken } from "./_lib/firebaseAdmin.mjs";
import { locateStoredFile, r2Settings, signPrivateView } from "./_lib/r2.mjs";
import { enforceRateLimit } from "./_lib/rateLimit.mjs";
import { applicationsPath, asDate, json, parseBody } from "./_lib/salonShared.mjs";
import { findJoinUid, googleIdOf, verifyUauRequest } from "./_lib/uauAccounts.mjs";

const importsPath = "artifacts/unframe-join/admin/data/uauImports";
const HOUR_MS = 60 * 60 * 1000;
const LINK_SECONDS = 600;
const MAX_APPLICATIONS = 5;

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });
const text = (value, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const pick = (source, limits) => Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, text(source?.[key], max)]));

const PROFILE_FIELDS = { realName: 100, englishName: 100, stageName: 100, birthYear: 4, phone: 20, snsLink: 500 };
const APPLICATION_FIELDS = { openCallTitle: 200, name: 100, englishName: 100, stageName: 100, birthYear: 4, phone: 20, snsLink: 500, otherLink: 500, artistStatement: 2000 };
const WORK_FIELDS = { title: 200, material: 200, year: 10, size: 100 };

// The artist's own copy of a work image: only a file uploaded under their account.
const signWorkImage = async (value, uid, settings) => {
  const file = locateStoredFile(value, settings);
  const parsed = file && parseStoredKey(file.key);
  if (parsed?.folder !== "open-call/works" || parsed.uid !== uid) return "";
  return isPrivateRef(value) ? signPrivateView(file.key, settings, LINK_SECONDS) : value;
};

const readOwnData = async (uid) => {
  const [profileSnapshot, found] = await Promise.all([
    adminDb.doc(`artifacts/unframe-join/users/${uid}/profile/basic`).get(),
    adminDb.collection(applicationsPath).where("userId", "==", uid).get(),
  ]);
  const applications = found.docs
    .map((doc) => ({ id: doc.id, data: doc.data() }))
    .filter(({ data }) => data.trackType === "open-call")
    .sort((a, b) => (asDate(b.data.submittedAt)?.getTime() || 0) - (asDate(a.data.submittedAt)?.getTime() || 0))
    .slice(0, MAX_APPLICATIONS);
  const profile = pick(profileSnapshot.data(), PROFILE_FIELDS);
  return { profile, applications, hasData: applications.length > 0 || Object.values(profile).some(Boolean) };
};

const describe = async ({ profile, applications }, uid, settings) => ({
  profile,
  applications: await Promise.all(applications.map(async ({ id, data }) => ({
    id,
    submittedAt: asDate(data.submittedAt)?.toISOString() || "",
    ...pick(data, APPLICATION_FIELDS),
    works: await Promise.all((Array.isArray(data.works) ? data.works : []).slice(0, 12).map(async (work, index) => ({
      index,
      ...pick(work, WORK_FIELDS),
      previewUrl: await signWorkImage(work?.imageUrl, uid, settings),
    }))),
  }))),
});

// One line per account here, first come first served, so the thank-you Orbs can't be collected twice
// by moving one Google account between U.A.U accounts. U.A.U pays them; nothing is paid from here.
const recordImport = (joinUid, uauUid) => adminDb.runTransaction(async (transaction) => {
  const ref = adminDb.collection(importsPath).doc(joinUid);
  const current = (await transaction.get(ref)).data();
  if (current) return current.uauUid === uauUid;
  transaction.set(ref, { uauUid, importedAt: new Date() });
  return true;
});

const listImports = async () => {
  const found = await adminDb.collection(importsPath).orderBy("importedAt", "desc").limit(300).get();
  return found.docs.map((doc) => ({ uauUid: doc.data().uauUid, importedAt: asDate(doc.data().importedAt)?.toISOString() || "" }));
};

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  try {
    const identity = await verifyUauRequest(event);
    const body = parseBody(event);

    if (body.action === "list") {
      if (!isAdminToken(identity)) throw fail(403, "admin", "관리자 권한이 없습니다.");
      return json(200, { imports: await listImports() });
    }
    if (!["preview", "photo", "complete"].includes(body.action)) throw fail(400, "action", "지원하지 않는 요청입니다.");

    const googleId = googleIdOf(identity);
    if (!googleId) throw fail(409, "no-google", "구글 계정 연결이 필요합니다.");
    await enforceRateLimit({ scope: `uau-import-${body.action === "photo" ? "photo" : "read"}`, subject: identity.uid, limit: body.action === "photo" ? 120 : 30, windowMs: HOUR_MS });

    const uid = await findJoinUid(googleId);
    if (!uid) throw fail(404, "no-account", "같은 구글 계정으로 가입한 기록이 없습니다.");
    const own = await readOwnData(uid);
    if (!own.hasData) throw fail(404, "no-data", "입력해 둔 정보가 없습니다.");
    const settings = r2Settings();

    if (body.action === "photo") {
      const application = own.applications.find(({ id }) => id === body.applicationId);
      const url = await signWorkImage(application?.data.works?.[body.index]?.imageUrl, uid, settings);
      if (!url) throw fail(404, "no-photo", "작품 사진을 찾을 수 없습니다.");
      return json(200, { url });
    }
    if (body.action === "complete") return json(200, { orbs: await recordImport(uid, identity.uid) });
    return json(200, await describe(own, uid, settings));
  } catch (error) {
    if (!error.statusCode) console.error("uau-import error");
    return json(error.statusCode || 500, { code: error.code && error.statusCode ? error.code : "failed", error: error.statusCode ? error.message : "정보를 불러오지 못했습니다." });
  }
}
