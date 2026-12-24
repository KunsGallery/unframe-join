// U.A.U (uau.unframe.kr) keeps its accounts in its own Firebase project. Its ID tokens are signed by
// Google, so they are checked here with public keys: the two sites share no secret and no admin key.
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { adminAuth } from "./firebaseAdmin.mjs";
import { adminApp } from "./firebaseDatabase.mjs";

const UAU_PROJECT_ID = "unframe-uau";
const uauApp = getApps().find((app) => app.name === "uau") || initializeApp({ credential: adminApp.options.credential, projectId: UAU_PROJECT_ID }, "uau");
const uauAuth = getAuth(uauApp);

export const verifyUauRequest = async (event) => {
  const header = event.headers?.authorization || event.headers?.Authorization || "";
  const token = header.match(/^Bearer\s+(.+)$/i)?.[1];
  try {
    return await uauAuth.verifyIdToken(token);
  } catch {
    throw Object.assign(new Error("U.A.U 로그인 정보가 필요합니다."), { statusCode: 401, code: "sign-in" });
  }
};

// Google's own account number, which is the same on every site. An email address is never enough:
// it can be typed, changed or reused.
export const googleIdOf = (decoded) => {
  const ids = decoded?.firebase?.identities?.["google.com"];
  return Array.isArray(ids) && typeof ids[0] === "string" ? ids[0] : "";
};

// The account here that signs in with that Google account, or "".
export const findJoinUid = async (googleId) => {
  try {
    const user = await adminAuth.getUserByProviderUid("google.com", googleId);
    return user.disabled ? "" : user.uid;
  } catch (error) {
    if (error?.code === "auth/user-not-found") return "";
    throw error;
  }
};
