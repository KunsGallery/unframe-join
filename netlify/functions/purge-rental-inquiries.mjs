// Runs every day at 04:00 in Seoul. Netlify runs scheduled functions only on the published site and refuses calls to their URL.
import { adminDb } from "./_lib/firebaseDatabase.mjs";
import { purgeRentalInquiries } from "./_lib/rentalRetention.mjs";

export default async () => {
  const result = await purgeRentalInquiries(adminDb);
  console.log("purge-rental-inquiries", JSON.stringify(result));
};

export const config = { schedule: "0 19 * * *" };
