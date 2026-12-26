import { civilAdd, parseCivilDate, RENTAL_OPENS_ON } from "./rentalDates.js";

// 대관 오픈 기념 할인. 비율과 날짜는 이 한 곳에서만 바꾼다. 화면 문구, 문의 접수, 알림 메일이 모두 이것을 읽는다.
// 다른 공간의 행사는 같은 모양의 설정을 만들어 아래 함수에 넘기면 된다. 가격은 부르는 쪽이 offer({ name, price })로 준다.
// without: 할인받은 전시에서 빠지는 것. 행사 안내, 자주 묻는 질문, 문의서에 같은 문장으로 보인다.
// firstStart~lastStart: 할인받는 일정의 시작일. applyBy: 그 비율로 신청할 수 있는 마지막 날(한국 시간).
export const RENTAL_EVENT = Object.freeze({
  id: "opening-2027",
  name: "대관 오픈 기념",
  firstStart: RENTAL_OPENS_ON,
  lastStart: "2027-04-30",
  without: "할인받은 전시에는 오프닝 과자와 음료가 포함되지 않습니다.",
  tiers: Object.freeze([
    Object.freeze({ id: "early", label: "초기 신청", percent: 20, applyBy: "2027-01-31" }),
    Object.freeze({ id: "season", label: "첫 시즌", percent: 10, applyBy: "2027-04-30" }),
  ]),
});

const month = (value) => Number(value.slice(5, 7));
export const monthDay = (value) => `${month(value)}월 ${Number(value.slice(8, 10))}일`;
export const eventMonths = ({ firstStart, lastStart }) =>
  month(firstStart) === month(lastStart) ? `${month(firstStart)}월` : `${month(firstStart)}~${month(lastStart)}월`;
export const fullPriceMonth = ({ lastStart }) => `${month(civilAdd(lastStart, 1))}월`;

// Prices are in 만원, like the programs. 15% off 130 is 110.5.
export const discounted = (price, percent) => Math.round(price * (100 - percent)) / 100;
export const priceText = (price) => `${price.toLocaleString("ko-KR")}만원`;

// The one tier an inquiry sent on this day gets. Tiers never add up: the larger wins.
export const eventTier = (appliedOn, event = RENTAL_EVENT) =>
  appliedOn > event.lastStart ? null :
    event.tiers.filter((tier) => appliedOn <= tier.applyBy)
      .reduce((best, tier) => (best && best.percent >= tier.percent ? best : tier), null);

// When a rate ends before the event does, visitors see its last day. Otherwise the start dates say it all.
export const tierTerms = (tier, event = RENTAL_EVENT) =>
  [tier.applyBy < event.lastStart ? `${monthDay(tier.applyBy)}까지 신청` : "", `${eventMonths(event)} 시작`].filter(Boolean).join(", ");

// Kept on the inquiry with its own window, so it can still be read after the event has ended or changed.
// The day of the inquiry is fixed here; the start date is read each time, because it can still move.
// offer is what has a listed price; without one the discount comes off the quote. excluded: never discounted.
export const eventRecord = ({ appliedOn, offer = null, excluded = false }, event = RENTAL_EVENT) => {
  const tier = excluded ? null : eventTier(appliedOn, event);
  if (!tier) return null;
  return {
    eventId: event.id, name: event.name, tierId: tier.id, label: tier.label, percent: tier.percent,
    firstStart: event.firstStart, lastStart: event.lastStart, appliedOn,
    program: offer?.name ?? "", listPrice: offer?.price ?? null,
  };
};

export const eventOutcome = (record, start) => {
  if (parseCivilDate(start) === null) return "pending";
  return start >= record.firstStart && start <= record.lastStart ? "applied" : "full_price";
};

// One line for the admin screen, the applicant's own page and the notification mail.
export const eventSummary = (record, start) => {
  const outcome = eventOutcome(record, start);
  const tier = `${record.label} ${record.percent}%`;
  const list = record.listPrice ? `${record.program} ${priceText(record.listPrice)}` : "";
  if (outcome === "applied") {
    return `${tier} 할인 · ` + (list ? `${list} → ${priceText(discounted(record.listPrice, record.percent))}` : "견적 금액에서 할인");
  }
  if (outcome === "pending") return `${tier} 대상 · 시작일이 ${monthDay(record.lastStart)} 안으로 정해지면 할인`;
  return ["정가 · 할인 기간 밖에 시작하는 일정", list].filter(Boolean).join(" · ");
};

export const eventFaq = (today, event = RENTAL_EVENT) => {
  if (!eventTier(today, event)) return [];
  const rates = event.tiers.map((tier, index) => `${index ? "그 뒤에" : `${monthDay(tier.applyBy)}까지`} 신청하면 ${tier.percent}%`).join(", ");
  return [{
    question: `${event.name} 할인은 어떻게 받나요?`,
    answer: `따로 신청하지 않아도 문의서에 자동으로 적용됩니다. ${eventMonths(event)}에 시작하는 일정이 대상이고, ${rates}입니다. 두 할인은 겹치지 않고 큰 쪽 하나만 적용합니다. 날짜가 미정이면 문의를 보낸 날의 할인율을 남겨 두었다가 시작일이 ${monthDay(event.lastStart)} 안으로 정해지면 적용합니다. ${fullPriceMonth(event)} 이후로 시작일을 옮기면 정가입니다. 이미 특별가인 FOR-CONTEXT와 지킴이 같은 추가 선택은 할인에 들어가지 않습니다.${event.without ? ` ${event.without}` : ""}`,
  }];
};
