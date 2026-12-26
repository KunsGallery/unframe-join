// Rental inquiries can be sent without an account, so nobody has proved who they are. These limits stand in for that:
// they keep one sender, one phone number, or a flood of senders from filling the inbox or using our mail and Kakao
// channel to bother other people. Signing in is always the way past them.
import crypto from "node:crypto";
import { RENTAL_EMAIL } from "../../../src/constants/rental.js";
import { enforceRateLimit } from "./rateLimit.mjs";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const GUEST_LIMITS = Object.freeze({ perAddressHour: 5, perAddressDay: 10, perPhoneDay: 3, perEmailDay: 3, everyoneDay: 50 });

const OTHER_WAYS = `로그인해서 보내시거나 ${RENTAL_EMAIL}로 메일을 보내 주세요.`;
const TOO_MANY = `로그인 없이 보낼 수 있는 횟수를 넘었습니다. ${OTHER_WAYS}`;
const BUSY = `오늘은 로그인 없는 문의가 많아 잠시 닫았습니다. ${OTHER_WAYS}`;
const FILLED_TRAP = `자동 입력으로 보여 보내지 못했습니다. 한 번 더 눌러 주세요. 계속 안 되면 ${OTHER_WAYS}`;

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

// Counters must not say who sent what. An unkeyed hash of an IP address or a phone number can be guessed back.
const secret = () => process.env.SALON_QR_TOKEN_SECRET || process.env.FIREBASE_PRIVATE_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "";
const anonymised = (kind, value) => crypto.createHmac("sha256", secret()).update(`guest-inquiry:${kind}:${value}`).digest("hex");

// Netlify sets this header itself. x-forwarded-for can be typed in by the sender, so it is not used.
// One home or office usually gets a whole IPv6 /64, so its addresses count as one.
export const senderAddress = (event) => {
  const address = String(event.headers?.["x-nf-client-connection-ip"] || "").trim().toLowerCase();
  if (!address.includes(":") || /^::ffff:\d+\./.test(address)) return address.replace(/^::ffff:/, "");
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
};

// The form hides this box from people; programs that fill in every box fill it too.
export const refuseFilledTrap = (body) => {
  if (String(body?.leaveBlank ?? "").trim()) throw fail(400, FILLED_TRAP);
};

export const enforceGuestLimits = async (event, fields) => {
  const count = async (scope, subject, limit, windowMs, message = TOO_MANY) => {
    try {
      await enforceRateLimit({ scope: `guest-inquiry-${scope}`, subject, limit, windowMs });
    } catch (error) {
      throw error.statusCode === 429 ? fail(429, message) : error;
    }
  };
  const address = senderAddress(event);
  if (address) {
    await count("address-hour", anonymised("address", address), GUEST_LIMITS.perAddressHour, HOUR_MS);
    await count("address-day", anonymised("address", address), GUEST_LIMITS.perAddressDay, DAY_MS);
  }
  await count("phone-day", anonymised("phone", fields.phone), GUEST_LIMITS.perPhoneDay, DAY_MS);
  await count("email-day", anonymised("email", fields.email.toLowerCase()), GUEST_LIMITS.perEmailDay, DAY_MS);
  await count("everyone-day", "everyone", GUEST_LIMITS.everyoneDay, DAY_MS, BUSY);
};
