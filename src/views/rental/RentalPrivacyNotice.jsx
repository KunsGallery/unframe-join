import React from "react";
import { RENTAL_EMAIL } from "../../constants/rental";
import { RENTAL_PRIVACY_ITEMS, RENTAL_PRIVACY_PROCESSORS } from "../../constants/rentalPrivacy";

export default function RentalPrivacyNotice() {
  return (
    <section aria-labelledby="rental-privacy-title" className="rounded-lg border border-zinc-300 bg-white p-4 text-sm leading-6 text-zinc-800 md:p-5">
      <h2 id="rental-privacy-title" className="text-base font-bold">개인정보 수집·이용 안내</h2>
      <dl className="mt-3 divide-y divide-zinc-200 border-t border-zinc-200">
        {RENTAL_PRIVACY_ITEMS.map((item) => (
          <div key={item.label} className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)]">
            <dt className="font-bold">{item.label}</dt>
            <dd className="min-w-0 break-keep">
              <p className={item.strong ? "font-bold" : ""}>{item.body}</p>
              {item.extra ? <p className="text-zinc-600">{item.extra}</p> : null}
              {item.more ? <p className="text-zinc-600">{item.more}</p> : null}
            </dd>
          </div>
        ))}
      </dl>
      <details className="border-t border-zinc-200 pt-3">
        <summary className="cursor-pointer font-bold">정보를 대신 처리하는 곳과 해외 이전</summary>
        <p className="mt-2 text-zinc-600 break-keep">문의를 보내면 아래 회사가 접수와 알림을 대신 처리합니다. 해외 회사에는 문의를 보내는 순간 인터넷으로 전송됩니다. 원하지 않으시면 문의서를 보내지 않으시면 되고, 이 경우 온라인 접수는 되지 않습니다.</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {RENTAL_PRIVACY_PROCESSORS.map((company) => (
            <li key={company.name} className="min-w-0 rounded-lg bg-zinc-50 p-3 break-keep">
              <p className="font-bold">{company.name}</p>
              <p>{company.work}</p>
              <p className="text-zinc-600">정보: {company.items}</p>
              <p className="text-zinc-600">처리 국가: {company.place} · 보관: {company.keep}</p>
              <p className="break-all text-zinc-600">연락처: {company.contact}</p>
            </li>
          ))}
        </ul>
      </details>
      <p className="mt-3 text-zinc-600">내 정보를 보거나 고치거나 지우고 싶다면 <a className="font-semibold underline underline-offset-2" href={`mailto:${RENTAL_EMAIL}`}>{RENTAL_EMAIL}</a>로 알려 주세요.</p>
    </section>
  );
}
