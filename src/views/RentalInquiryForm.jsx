import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Send } from "lucide-react";
import { DEGREE_COURSES, discountTarget, programFromScope, programScope, PROGRAMS } from "../constants/programs";
import { ATTENDANT_OPTION, RENTAL_EMAIL } from "../constants/rental";
import { isStructuredRental, openingNote, RENTAL_FORMATS, RENTAL_OPENS_ON, rentalDisplay, scheduleText, seoulToday } from "../lib/rentalDates";
import { eventRecord, eventSummary } from "../lib/rentalEvent";
import { fillContactFromProfile } from "../lib/profilePrefill";
import { callSalonFunction } from "../lib/salonApi";
import { ChapterPage, MarkFooter } from "./chapters/Chapters";
import { InquiryDiscount, SpecialProgramNotice } from "./rental/OpeningEvent";
import RentalPrivacyNotice from "./rental/RentalPrivacyNotice";

const PURPOSES = ["전시", "팝업·쇼룸", "촬영", "토크·워크숍", "기타"];
const INITIAL = { title: "", organization: "", name: "", phone: "", email: "", purpose: PURPOSES[0], date: "", endDate: "", durationMode: "flexible", hours: "", attendees: "", plan: "", equipment: "", budget: "", school: "", degreeCourse: "", attendant: false, privacyAgreed: false, leaveBlank: "" };
const UNDECIDED_SCOPE = "아직 미정";
const SUPPORT_SCOPES = [...PROGRAMS.map(programScope), "공간 이용", "공간 이용 + 운영 지원 상담", "전시 기획·디렉팅 상담", UNDECIDED_SCOPE];
const inputClass = "min-h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-[#004AAD] focus:ring-2 focus:ring-[#004AAD]/15";

// Without an account there is no page to come back to, so this shows where the answer will go and how to fix a typo.
function GuestReceipt({ sent, phone, email }) {
  return <div className="mt-5 rounded-lg border border-zinc-300 bg-white p-4 text-sm leading-6 md:p-5">
    <p className="font-bold">{sent ? "접수 확인 메일을 보냈습니다." : "문의는 잘 받았지만 접수 확인 메일은 보내지 못했습니다."}</p>
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4"><dt className="text-zinc-600">이메일</dt><dd className="break-all font-semibold">{email}</dd><dt className="text-zinc-600">연락처</dt><dd className="font-semibold">{phone}</dd></dl>
    <p className="mt-2 break-keep text-zinc-600">잘못 적으셨거나 덧붙일 내용이 있으면 <a className="font-semibold underline underline-offset-2" href={`mailto:${RENTAL_EMAIL}`}>{RENTAL_EMAIL}</a>로 알려 주세요.</p>
  </div>;
}

export default function RentalInquiryForm({ initial, user, initialProfileData, handleLogin, onBack, onViewInquiry }) {
  const [form, setForm] = useState(() => ({ ...INITIAL, supportScope: "공간 이용", ...initial }));
  const [status, setStatus] = useState("idle");
  const structured = isStructuredRental(form.durationMode);
  const today = seoulToday();
  const opening = openingNote(today);
  const discount = eventRecord({ appliedOn: today, ...discountTarget(form) });
  const schedule = structured ? scheduleText(form.durationMode, form.date, form.endDate) : null;
  const [error, setError] = useState("");
  const [inquiryId, setInquiryId] = useState("");
  const special = programFromScope(form.supportScope)?.specialPrice ? programFromScope(form.supportScope) : null;
  const [savedDiscount, setSavedDiscount] = useState(null);
  const signedIn = Boolean(user) && !user.isAnonymous;
  const [guestReceipt, setGuestReceipt] = useState(null);
  useEffect(() => {
    // The saved profile arrives after this form mounts, and typed values must survive it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm((current) => fillContactFromProfile(current, initialProfileData, user?.email || ""));
  }, [initialProfileData, user?.email]);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (status === "saving") return;
    if (!form.privacyAgreed) { setError("개인정보 수집 및 이용에 동의해 주세요."); return; }
    setStatus("saving"); setError("");
    try {
      const result = await callSalonFunction("submit-application", { ...form, trackType: "rental" }, { guest: !signedIn });
      setInquiryId(result.applicationId);
      setGuestReceipt(result.guest ? { sent: result.receiptSent === true } : null);
      setSavedDiscount(result.openingDiscount ?? null);
      setStatus("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { console.error(e); setError(e.message || "문의 내용을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요."); update("leaveBlank", ""); setStatus("idle"); }
  };
  if (status === "done") return <section className="mx-auto max-w-3xl py-14"><Check size={28} className="text-emerald-700"/><h1 className="mt-5 break-keep text-3xl font-black">대관 문의가 접수되었습니다.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-800">문의 내용을 검토한 뒤 입력하신 연락처로 안내드립니다. 일정과 비용은 별도 협의 후 확정되며, 지금은 예약 상태가 아닙니다.</p>{savedDiscount ? <p className="mt-4 rounded-lg bg-[#EEF4FF] px-4 py-3 text-sm leading-6"><b>오픈 기념 할인</b> {eventSummary(savedDiscount, form.date)}</p> : null}{guestReceipt ? <GuestReceipt sent={guestReceipt.sent} phone={form.phone} email={form.email} /> : null}<div className="mt-7 flex flex-wrap gap-3">{guestReceipt ? null : <button type="button" onClick={() => onViewInquiry?.(inquiryId)} className="rounded-lg bg-[#004AAD] px-5 py-3 text-sm font-bold text-white">내 문의 확인</button>}<button type="button" onClick={onBack} className="rounded-lg border border-zinc-300 px-5 py-3 text-sm font-bold">대관 안내로</button></div></section>;
  return <ChapterPage>
    <header className="ch-field on-blue" style={{ paddingTop: 56, paddingBottom: 56 }}>
      <button type="button" onClick={onBack} className="ch-back"><ArrowLeft size={18}/> 대관 안내</button>
      <h1 className="ch-display" style={{ marginTop: 16 }}>{form.title.trim() || "공간 이용 문의"}</h1>
      <p style={{ marginTop: 16, maxWidth: "52ch" }}>{form.title.trim() ? "인사동 108호에서 열 전시를 알려 주세요. " : ""}확정되지 않은 일정·인원·예산은 ‘미정’으로 적어도 됩니다. 문의 접수는 일정 예약이나 계약 확정이 아닙니다.</p>
    </header>
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-4 text-zinc-950 md:px-6">
    {signedIn ? null : <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#EEF4FF] px-4 py-3"><p className="min-w-0 break-keep text-sm leading-6 text-zinc-700"><b className="text-zinc-950">로그인 없이 바로 보낼 수 있습니다.</b> 로그인하면 보낸 문의를 마이페이지에서 다시 볼 수 있습니다.</p><button type="button" onClick={handleLogin} disabled={status === "saving"} className="min-h-11 shrink-0 rounded-full border border-[#004AAD] bg-white px-4 text-sm font-bold text-[#004AAD]">로그인하고 쓰기</button></div>}
    <form onSubmit={submit}><fieldset disabled={status === "saving"} className="grid min-w-0 gap-x-5 gap-y-5 py-7 sm:grid-cols-2 disabled:opacity-60">
      <label className="grid gap-2 text-sm font-bold">문의 제목<input required className={inputClass} value={form.title} onChange={e=>update("title",e.target.value)} placeholder="예: 11월 브랜드 팝업"/></label>
      <label className="grid gap-2 text-sm font-bold">이용 목적<select className={inputClass} value={form.purpose} disabled={form.durationMode === "week"} onChange={e=>update("purpose",e.target.value)}>{PURPOSES.map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="grid gap-2 text-sm font-bold">팀 / 브랜드명<input className={inputClass} value={form.organization} onChange={e=>update("organization",e.target.value)}/></label>
      <label className="grid gap-2 text-sm font-bold">담당자 이름<input required className={inputClass} value={form.name} onChange={e=>update("name",e.target.value)}/></label>
      <label className="grid content-start gap-2 text-sm font-bold">연락처<input required type="tel" className={inputClass} value={form.phone} onChange={e=>update("phone",e.target.value)} placeholder="010-0000-0000"/></label>
      <label className="grid gap-2 text-sm font-bold">회신 이메일<input required type="email" className={inputClass} value={form.email || user?.email || ""} onChange={e=>update("email",e.target.value)}/>{signedIn ? null : <span className="text-xs font-normal leading-5 text-zinc-600">접수 확인 메일을 이 주소로 보냅니다.</span>}</label>
      <label className="grid gap-2 text-sm font-bold">희망 날짜{structured ? <><span className={inputClass}>{rentalDisplay(form.date, form.endDate)} · {RENTAL_FORMATS[form.durationMode].label}</span>{schedule ? <span className="text-xs font-normal leading-5 text-zinc-600">{schedule}</span> : null}</> : <><input type="date" className={inputClass} min={opening ? RENTAL_OPENS_ON : undefined} value={form.date} onChange={e=>update("date",e.target.value)}/><span className="text-xs font-normal text-zinc-500">미정이면 비워 두세요.{opening ? " " + opening : ""}</span></>}</label>
      <label className="grid content-start gap-2 text-sm font-bold">이용 시간 / 기간<input className={inputClass} value={form.hours} readOnly={structured} onChange={e=>update("hours",e.target.value)} placeholder="예: 3일, 오전 10시–오후 6시"/></label>
      <label className="grid gap-2 text-sm font-bold">예상 인원<input inputMode="numeric" className={inputClass} value={form.attendees} onChange={e=>update("attendees",e.target.value)} placeholder="미정 가능"/></label>
      <label className="grid gap-2 text-sm font-bold">예산 범위<input className={inputClass} value={form.budget} onChange={e=>update("budget",e.target.value)} placeholder="미정 가능"/></label>
      <label className="grid gap-2 text-sm font-bold sm:col-span-2">필요한 지원 범위<select className={inputClass} value={form.supportScope || "공간 이용"} onChange={e=>update("supportScope",e.target.value)}>{[...new Set([form.supportScope, ...SUPPORT_SCOPES])].filter(Boolean).map(value => <option key={value}>{value}</option>)}</select></label>
      {special ? <>
        <SpecialProgramNotice program={special} today={today} onSwitch={(program) => update("supportScope", programScope(program))} />
        <label className="grid gap-2 text-sm font-bold">학교<input required className={inputClass} value={form.school} onChange={e=>update("school",e.target.value)} placeholder="예: OO대학교 대학원 회화과"/></label>
        <label className="grid gap-2 text-sm font-bold">학위 과정<select required className={inputClass} value={form.degreeCourse} onChange={e=>update("degreeCourse",e.target.value)}><option value="">골라 주세요</option>{DEGREE_COURSES.map(x=><option key={x}>{x}</option>)}</select></label>
      </> : null}
      <InquiryDiscount record={discount} start={form.date} scopeUndecided={form.supportScope === UNDECIDED_SCOPE} />
      <label className="flex items-start gap-3 rounded-lg border border-zinc-300 bg-white p-3 text-sm leading-6 sm:col-span-2"><input type="checkbox" checked={form.attendant} onChange={e=>update("attendant",e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#004AAD]"/><span><b>{ATTENDANT_OPTION.title} 추가</b> ({ATTENDANT_OPTION.fee})<span className="block text-zinc-600">필요한 날짜나 시간이 정해졌다면 아래 공간 활용 계획에 적어 주세요.</span></span></label>
      <label className="grid gap-2 text-sm font-bold sm:col-span-2">공간 활용 계획<textarea required rows={5} className="w-full rounded-lg border border-zinc-300 p-3 text-sm outline-none focus:border-[#004AAD] focus:ring-2 focus:ring-[#004AAD]/15" value={form.plan} onChange={e=>update("plan",e.target.value)} placeholder="행사 내용과 공간을 어떻게 사용할지 적어 주세요."/></label>
      <label className="grid gap-2 text-sm font-bold sm:col-span-2">반입 장비 / 설치 요청<textarea rows={3} className="w-full rounded-lg border border-zinc-300 p-3 text-sm outline-none focus:border-[#004AAD] focus:ring-2 focus:ring-[#004AAD]/15" value={form.equipment} onChange={e=>update("equipment",e.target.value)} placeholder="없으면 비워 두세요."/></label>
      <div className="min-w-0 sm:col-span-2"><RentalPrivacyNotice /></div>
      <label className="flex items-start gap-3 text-sm font-medium leading-6 text-zinc-700 sm:col-span-2"><input type="checkbox" checked={form.privacyAgreed} onChange={e=>update("privacyAgreed",e.target.checked)} className="mt-1 h-4 w-4 accent-[#004AAD]"/>(필수) 위 안내를 읽었고, 개인정보 수집·이용에 동의합니다.</label>
      <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden"><label>이 칸은 비워 두세요<input type="text" name="leaveBlank" tabIndex={-1} autoComplete="off" value={form.leaveBlank} onChange={e=>update("leaveBlank",e.target.value)}/></label></div>
      {error && <p role="alert" className="sm:col-span-2 text-sm font-bold text-red-700">{error}</p>}
      <div className="sm:col-span-2"><button disabled={status === "saving"} className="inline-flex min-h-12 items-center gap-2 whitespace-nowrap rounded-full bg-[#004AAD] px-6 text-sm font-bold text-white disabled:opacity-50"><Send size={16}/>{status === "saving" ? "문의 접수 중..." : "대관 문의 보내기"}<ArrowRight size={16}/></button></div>
    </fieldset></form>
    </main>
    <MarkFooter credits={[]} />
  </ChapterPage>;
}
