import { adminDb } from "./_lib/firebaseDatabase.mjs";
import { readAvailability } from "./_lib/rentalCalendar.mjs";

const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
export async function handler(event) {
  if (event.httpMethod !== "GET") return { statusCode: 405, headers, body: "{}" };
  try {
    return { statusCode: 200, headers, body: JSON.stringify(await readAvailability(adminDb)) };
  } catch (error) {
    if (!error.statusCode) console.error("rental-availability failed");
    return { statusCode: 503, headers, body: JSON.stringify({ error: "가능 일정을 불러오지 못했습니다." }) };
  }
}
