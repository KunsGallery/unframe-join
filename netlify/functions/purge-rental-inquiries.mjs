// Runs every day at 04:00 in Seoul. Netlify runs scheduled functions only on the published site and refuses calls to their URL.
import { adminDb } from "./_lib/firebaseDatabase.mjs";
import { deleteExpiredCounters } from "./_lib/rateLimit.mjs";
import { purgeRentalInquiries } from "./_lib/rentalRetention.mjs";

export default async () => {
  // The notice on the inquiry form promises these are gone within two days, so a problem with one job must not stop the other.
  const [counters, inquiries] = await Promise.allSettled([deleteExpiredCounters(adminDb), purgeRentalInquiries(adminDb)]);
  if (counters.status === "rejected") console.error("rate limit counters were not deleted");
  if (inquiries.status === "rejected") throw inquiries.reason;
  const result = inquiries.value;
  console.log("purge-rental-inquiries", JSON.stringify(result));
};

export const config = { schedule: "0 19 * * *" };
