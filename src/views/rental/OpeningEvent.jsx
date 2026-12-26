import React from "react";
import { PROGRAMS } from "../../constants/programs";
import { civilAdd } from "../../lib/rentalDates";
import { discounted, eventMonths, eventOutcome, eventTier, fullPriceMonth, monthDay, priceText, RENTAL_EVENT } from "../../lib/rentalEvent";

const SPECIAL = PROGRAMS.filter((program) => program.specialPrice);
const EXAMPLE = PROGRAMS.find((program) => program.id === "un-frame");

// The regular price first, then what it becomes. Read out as one sentence. Narrow columns leave the first unit out.
export const PricePair = ({ price, percent, short = false }) => (
  <>
    <span className="sr-only">정가 {priceText(price)}, 할인가 {priceText(discounted(price, percent))}</span>
    <span aria-hidden="true"><s>{short ? price : priceText(price)}</s> → <b>{priceText(discounted(price, percent))}</b></span>
  </>
);

// Shown above the programs while the event runs, and gone by itself afterwards.
export default function OpeningEvent({ today }) {
  const current = eventTier(today);
  if (!current) return null;
  const { tiers, name, lastStart } = RENTAL_EVENT;
  return (
    <div id="opening" className="rt-event rv">
      <div className="rt-event__head">
        <span className="rt-tag rt-tag--blue">{name}</span>
        <h3>108호의 첫 대관 시즌,<br />지금 신청하면 {current.percent}% 할인<span className="rt-dot">.</span></h3>
        <p>대관을 처음 여는 기념으로 이번 시즌에만 드립니다. 가격은 아래 순서로 오르고, {fullPriceMonth(RENTAL_EVENT)}에 시작하는 일정부터는 정가입니다.</p>
      </div>
      <ol className="rt-event__stages">
        {tiers.map((tier, index) => {
          const ended = today > tier.applyBy;
          return (
            <li key={tier.id} className={ended ? "is-ended" : tier === current ? "is-now" : ""}>
              <h4>{index === 0 ? `${monthDay(tier.applyBy)}까지 신청` : `${monthDay(civilAdd(tiers[index - 1].applyBy, 1))}부터 신청`}</h4>
              <p className="rt-event__rate">{tier.percent}%<small>{ended ? "끝났습니다" : tier === current ? "지금 적용" : "할인"}</small></p>
              <p>{eventMonths(RENTAL_EVENT)}에 시작하는 일정</p>
              <p className="rt-event__price"><PricePair price={EXAMPLE.price} percent={tier.percent} /></p>
            </li>
          );
        })}
        <li>
          <h4>{fullPriceMonth(RENTAL_EVENT)}부터 시작하는 일정</h4>
          <p className="rt-event__rate">정가</p>
          <p>언제 신청해도 같습니다</p>
          <p className="rt-event__price"><b>{priceText(EXAMPLE.price)}</b></p>
        </li>
      </ol>
      <div className="rt-event__foot">
        <p>
          금액은 {EXAMPLE.name} 프로그램의 예입니다. 할인은 {monthDay(lastStart)}까지 시작하는 일정에 하나만 적용하고, 신청일은 한국 시간으로 셉니다. 공간만 이용하면 견적 금액에서 할인하며, {SPECIAL.map(({ name: program, specialPrice }) => `${specialPrice}인 ${program}`).join(", ")}와 지킴이 같은 추가 선택은 할인에 들어가지 않습니다. {RENTAL_EVENT.without}
        </p>
        <a className="rt-btn" href="#availability">비어 있는 날짜 보기</a>
      </div>
    </div>
  );
}

// Under the calendar, once dates are picked: what each program costs on those dates.
export function SelectionDiscount({ record, start, format }) {
  if (!record) return null;
  if (eventOutcome(record, start) !== "applied") {
    return <p className="rental-month__discount">{fullPriceMonth(record)} 이후에 시작하는 일정이라 정가입니다.</p>;
  }
  return (
    <div className="rental-month__discount">
      <p><b>{record.name} {record.percent}% 할인</b>을 받는 날짜입니다.{format === "week" ? "" : " 견적 금액에서 할인해 안내드립니다."}</p>
      {format === "week" ? (
        <ul>{PROGRAMS.map(({ id, name, price, specialPrice }) => (
          <li key={id}><span>{name}{specialPrice ? <small>{specialPrice}</small> : null}</span> {specialPrice ? <b>{priceText(price)}</b> : <PricePair price={price} percent={record.percent} />}</li>
        ))}</ul>
      ) : null}
    </div>
  );
}

// A special-price program in the inquiry form: who it is for, and where everyone else should go.
export function SpecialProgramNotice({ program, today, onSwitch }) {
  const instead = PROGRAMS.find(({ id }) => id === program.insteadId);
  return (
    <div role="status" className="rounded-lg border border-[#004AAD]/25 bg-[#EEF4FF] p-4 text-sm leading-6 text-zinc-800 sm:col-span-2">
      <p><b>{program.name} {priceText(program.price)}</b>, {program.specialPrice}</p>
      <p>{program.eligibility}{eventTier(today) ? ` 이미 특별가라서 ${RENTAL_EVENT.name} 할인은 적용되지 않습니다.` : ""}</p>
      <p>학위청구전이 아니라면 <button type="button" onClick={() => onSwitch(instead)} className="font-bold text-[#004AAD] underline underline-offset-4">{instead.name} 프로그램으로 바꾸기</button></p>
    </div>
  );
}

// In the inquiry form. Follows the date and the program as they are chosen.
export function InquiryDiscount({ record, start, scopeUndecided }) {
  if (!record) return null;
  const outcome = eventOutcome(record, start);
  const deadline = monthDay(record.lastStart);
  return (
    <div role="status" className="rounded-lg border border-[#004AAD]/25 bg-[#EEF4FF] p-4 text-sm leading-6 text-zinc-800 sm:col-span-2">
      {outcome === "full_price" ? (
        <p><b>{record.listPrice ? `${record.program} 정가 ${priceText(record.listPrice)}` : "정가로 안내드리는 일정입니다."}</b><span className="block text-zinc-600">{record.name} 할인은 {eventMonths(record)}에 시작하는 일정에 적용됩니다.</span></p>
      ) : (
        <>
          <p className="font-bold text-[#004AAD]">{outcome === "applied" ? `${record.name} ${record.percent}% 할인이 적용됩니다.` : `시작일이 ${deadline} 안으로 정해지면 ${record.percent}% 할인을 받습니다.`}</p>
          {record.listPrice ? <p className="mt-1 text-base">{record.program} <PricePair price={record.listPrice} percent={record.percent} /></p>
            : <p>{scopeUndecided ? "지원 범위에서 전시 프로그램을 고르면 할인된 금액이 보입니다." : "견적 금액에서 할인해 안내드립니다."}</p>}
          <p className="text-zinc-600">{outcome === "pending" ? "오늘 신청한 것으로 기록되어, 날짜를 나중에 정해도 같은 할인율이 남습니다. " : ""}지킴이 같은 추가 선택은 할인에 들어가지 않습니다. {RENTAL_EVENT.without} 최종 금액은 검토 후 계약할 때 확정합니다.</p>
        </>
      )}
    </div>
  );
}
