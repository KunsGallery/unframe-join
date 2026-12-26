import { getAuth } from "firebase-admin/auth";
import { adminApp } from "./firebaseDatabase.mjs";
export { adminDb } from "./firebaseDatabase.mjs";

export const adminAuth = getAuth(adminApp);
export const SERVER_TIMESTAMP = () => new Date();

const ADMIN_EMAILS = new Set([
  "gallerykuns@gmail.com",
  "sylove887@gmail.com",
]);

const decodeBearerToken = async (event, missingMessage) => {
  const header = event.headers?.authorization || event.headers?.Authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error(missingMessage), { statusCode: 401 });
  try {
    return await adminAuth.verifyIdToken(match[1]);
  } catch {
    throw Object.assign(new Error(missingMessage), { statusCode: 401 });
  }
};

export const isAdminToken = (decoded) =>
  ADMIN_EMAILS.has(String(decoded?.email || "").trim().toLowerCase()) &&
  decoded.email_verified === true &&
  decoded.firebase?.sign_in_provider === "google.com";

export const verifyAdminRequest = async (event) => {
  const decoded = await decodeBearerToken(event, "관리자 로그인이 필요합니다.");
  const email = String(decoded.email || "").trim().toLowerCase();
  if (!isAdminToken(decoded)) {
    throw Object.assign(new Error("관리자 권한이 없습니다."), { statusCode: 403 });
  }
  return { uid: decoded.uid, email };
};

export const verifyUserRequest = async (event) => {
  const decoded = await decodeBearerToken(event, "로그인 정보가 필요합니다.");
  if (decoded.firebase?.sign_in_provider === "anonymous") {
    throw Object.assign(new Error("로그인 후 신청해 주세요."), { statusCode: 403 });
  }
  return decoded;
};

// null for someone who has not signed in, which includes the site's own anonymous sessions.
// A sign-in that no longer works is still refused, so nobody loses their account's copy without being told.
export const readOptionalUser = async (event) => {
  if (!(event.headers?.authorization || event.headers?.Authorization)) return null;
  const decoded = await decodeBearerToken(event, "로그인 정보가 필요합니다.");
  return decoded.firebase?.sign_in_provider === "anonymous" ? null : decoded;
};
