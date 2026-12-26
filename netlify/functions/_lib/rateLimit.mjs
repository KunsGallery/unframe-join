import crypto from "node:crypto";
import { adminDb } from "./firebaseDatabase.mjs";

const RATE_LIMITS_PATH = "artifacts/unframe-join/admin/data/rateLimits";

// Fixed-window counter in Firestore, since function instances share no memory.
// expiresAt lets the daily job below delete counters that no longer count.
export const enforceRateLimit = ({ scope, subject, limit, windowMs }) => {
  const id = crypto.createHash("sha256").update(`${scope}:${subject}`).digest("hex").slice(0, 40);
  const ref = adminDb.collection(RATE_LIMITS_PATH).doc(id);

  return adminDb.runTransaction(async (transaction) => {
    const current = (await transaction.get(ref)).data();
    const now = Date.now();
    const inWindow = current && now - current.windowStart < windowMs;
    if (inWindow && current.count >= limit) {
      throw Object.assign(new Error("요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."), { statusCode: 429 });
    }
    const windowStart = inWindow ? current.windowStart : now;
    transaction.set(ref, {
      scope,
      windowStart,
      count: inWindow ? current.count + 1 : 1,
      expiresAt: new Date(windowStart + windowMs),
    });
  });
};

const BATCH = 400;

// A counter past its window starts again from zero anyway, so deleting it changes no limit.
export const deleteExpiredCounters = async (db, now = new Date()) => {
  let deleted = 0;
  for (;;) {
    const expired = await db.collection(RATE_LIMITS_PATH).where("expiresAt", "<", now).limit(BATCH).get();
    if (expired.empty) return deleted;
    const batch = db.batch();
    expired.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deleted += expired.size;
  }
};
