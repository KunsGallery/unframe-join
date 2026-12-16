import { adminDb, verifyAdminRequest } from "./_lib/firebaseAdmin.mjs";
import { json, parseBody } from "./_lib/salonShared.mjs";
import { applyCalendarChange } from "./_lib/rentalCalendar.mjs";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  try {
    await verifyAdminRequest(event);
    return json(200, await applyCalendarChange(adminDb, parseBody(event)));
  } catch (error) {
    if (!error.statusCode) console.error("manage-rental-calendar failed");
    return json(error.statusCode || 500, { error: error.statusCode ? error.message : "일정을 저장하지 못했습니다." });
  }
}
