import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { programScope, PROGRAMS, SHARED_PROGRAM_DETAILS } from "../constants/programs";
import {
  ARTIST_TASKS,
  ATTENDANT_OPTION,
  INCLUDED_ITEMS,
  RENTAL_EMAIL,
  RENTAL_FAQ,
  RENTAL_PHONE,
  RENTAL_SECTIONS,
  RENTAL_STEPS,
  ROOM_SIZE,
} from "../constants/rental";
import { openingNote, seoulToday } from "../lib/rentalDates";
import { eventFaq, eventTier, RENTAL_EVENT, tierTerms } from "../lib/rentalEvent";
import { ChapterPage } from "./chapters/Chapters";
import { PHOTO_CREDITS, VENUE_ADDRESS } from "./chapters/data";
import OpeningEvent, { PricePair } from "./rental/OpeningEvent";
import RentalAvailability from "./rental/RentalAvailability";
import RentalFaq from "./rental/RentalFaq";
import RoomGallery from "./rental/RoomGallery";
import { useRoomPhotos } from "./rental/useRoomPhotos";
import "./rental/rental.css";

const FEATURED_PROGRAM_ID = "un-frame";
const SERIF_FONTS = [
  "https://cdn.jsdelivr.net/npm/@fontsource/eb-garamond@5.3.1/latin-400.css",
  "https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-kr@5.3.2/400.css",
];

const SectionHead = ({ id, title, children }) => (
  <div className="rt-head rv">
    <h2 id={id}>{title}<span className="rt-dot">.</span></h2>
    <p>{children}</p>
  </div>
);

export default function RentalInfoPage({ onBack, onContinue }) {
  const [title, setTitle] = useState("");
  const roomPhotos = useRoomPhotos();
  const trimmedTitle = title.trim();
  const today = seoulToday();
  const opening = openingNote(today);
  const tier = eventTier(today);
  const faq = useMemo(() => [...eventFaq(today), ...RENTAL_FAQ], [today]);
  const toInquiry = (overrides = {}) => onContinue({ title: trimmedTitle, ...overrides });

  return (
    <ChapterPage className="rt">
      {SERIF_FONTS.map((href) => <link key={href} rel="stylesheet" href={href} />)}

      <nav className="rt-sections" aria-label="이 페이지 안내">
        {RENTAL_SECTIONS.map((section) => <a key={section.href} href={section.href}>{section.label}</a>)}
      </nav>

      <header className="rt-hero">
        <img className="rt-hero__photo" src="/images/insadong/street.jpg" alt="UNFRAME이 있는 서울 인사동 거리" fetchPriority="high" />
        <button type="button" className="ch-back rt-hero__back" onClick={onBack}><ArrowLeft size={16} /> 메인으로</button>
        <div className="rt-wrap rt-hero__copy">
          <h1>인사동 108호를,<br />당신의 전시로<span className="rt-dot">.</span></h1>
          <p className="rt-hero__lead">
            UNFRAME의 공간을 전시, 팝업, 촬영, 토크에 빌려 드립니다.<br />일정과 비용은 문의 후 함께 정합니다.
            {opening ? <><br />{opening}</> : null}
            {tier ? <a className="rt-hero__event" href="#opening"><b>{RENTAL_EVENT.name} {tier.percent}% 할인</b> {tierTerms(tier)} <ArrowRight size={16} /></a> : null}
          </p>
          <form
            className="rt-plate"
            aria-label="문패에 전시 제목 걸어 보기"
            onSubmit={(event) => { event.preventDefault(); toInquiry(); }}
          >
            <span className="rt-plate__room" aria-hidden="true">108</span>
            <div className="rt-plate__body">
              <output htmlFor="rental-title">{trimmedTitle || "당신의 전시 제목"}</output>
              <div className="rt-plate__row">
                <input
                  id="rental-title"
                  value={title}
                  maxLength={40}
                  autoComplete="off"
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="전시 제목을 입력해 문패에 걸어 보세요"
                  aria-label="전시 제목"
                />
                <button type="submit" className="rt-btn rt-btn--blue">대관 문의하기 <ArrowRight size={16} /></button>
              </div>
            </div>
          </form>
        </div>
      </header>

      <section id="room" className="rt-section rt-wrap" aria-labelledby="room-title">
        <SectionHead id="room-title" title="THE ROOM IN USE">108호가 실제로 쓰인 장면. 전시, 살롱, 설치 때 찍은 사진입니다.</SectionHead>
        <RoomGallery photos={roomPhotos} />
        <p className="rt-room__note rv">
          <span>사진을 누르면 크게 볼 수 있습니다.</span>
          <a href="https://main.unframe.kr/exhibition" target="_blank" rel="noopener noreferrer">지난 전시 전체 보기 <ArrowUpRight size={14} /></a>
        </p>
      </section>

      <section className="rt-about rt-wrap" aria-labelledby="about-title">
        <h2 id="about-title" className="rv">NOT JUST A ROOM<span className="rt-dot">.</span></h2>
        <p>공간만 빌려주지 않습니다.</p>
        <p>전시 프로그램에는 인사동 한가운데의 공간과 함께 전시를 위한 글과 음악, 홍보가 들어 있습니다. 어디까지 맡길지는 문의서에서 고르면 됩니다.</p>
        <a className="rt-btn" href="#support">함께하는 일 보기</a>
      </section>

      <section id="support" className="rt-included rt-section" aria-labelledby="support-title">
        <div className="rt-wrap">
          <SectionHead id="support-title" title="WHAT'S INCLUDED">모든 전시 프로그램에 기본으로 들어 있는 것</SectionHead>
          <div className="rt-included__grid">
            <figure className="rt-included__photo">
              <img src="/images/insadong/insadong-gil.jpg" alt="공방과 화랑이 늘어선 인사동길" loading="lazy" />
              <figcaption>인사동길</figcaption>
            </figure>
            <div>
              <h3 className="rt-included__title">전시를 여는 일,<br />함께 준비합니다.</h3>
              <p className="rt-included__lead">작품 세계를 전하는 글과 전시 음악, 조명과 장비, 홍보와 오프닝까지 모든 전시 프로그램에 담습니다.</p>
              <dl className="rt-size">
                {ROOM_SIZE.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>{item.value}<small>{item.unit}</small></dd>
                  </div>
                ))}
              </dl>
              <ul className="rt-included__list">
                {INCLUDED_ITEMS.map((item) => (
                  <li key={item.label}>
                    <b>{item.label}</b>
                    <div><h4>{item.title}</h4><p>{item.body}</p></div>
                  </li>
                ))}
              </ul>
              <div className="rt-addon">
                <b>{ATTENDANT_OPTION.label}</b>
                <div>
                  <h4>{ATTENDANT_OPTION.title}</h4>
                  <p>{ATTENDANT_OPTION.body}</p>
                  <p className="rt-addon__fee">{ATTENDANT_OPTION.fee}</p>
                </div>
              </div>
              <div className="rt-tasks">
                <h4>작가님이 준비하실 일</h4>
                <ul>{ARTIST_TASKS.map((task) => <li key={task}>{task}</li>)}</ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="programs" className="rt-section rt-wrap" aria-labelledby="programs-title">
        <SectionHead id="programs-title" title="FOUR PROGRAMS">
          어디까지 함께할지에 따라 네 가지로 나눴습니다. 금액은 기본 구성 기준이며, 전시 기간과 세부 조건은 문의 후 안내드립니다.
        </SectionHead>
        <OpeningEvent today={today} />
        <div className="rt-programs">
          {PROGRAMS.map((program, index) => {
            const featured = program.id === FEATURED_PROGRAM_ID;
            return (
              <article key={program.id} className={`rt-program ${featured ? "rt-program--featured" : ""} rv`} style={{ "--i": index }}>
                <span className={`rt-tag ${featured ? "rt-tag--blue" : ""}`}>{program.badge}</span>
                <h3>{program.name}</h3>
                <p className="rt-program__subtitle">{program.subtitle}</p>
                <p className="rt-program__description">{program.description}</p>
                <ul>{[...program.details, program.eligibility].filter(Boolean).map((detail) => <li key={detail}>{detail}</li>)}</ul>
                {program.specialPrice ? (
                  <div className="rt-program__offer">
                    <p className="rt-program__price"><b>{program.price}만원</b></p>
                    <p>{program.specialPrice}{tier ? ", 할인 제외" : ""}</p>
                  </div>
                ) : tier ? (
                  <div className="rt-program__offer">
                    <p className="rt-program__price"><PricePair price={program.price} percent={tier.percent} short /></p>
                    <p>{tierTerms(tier)}</p>
                  </div>
                ) : <p className="rt-program__price">{program.price}<small>만원</small></p>}
                <button
                  type="button"
                  className={`rt-btn ${featured ? "rt-btn--blue" : "rt-btn--ghost"}`}
                  onClick={() => toInquiry({ purpose: "전시", supportScope: programScope(program) })}
                >
                  이 프로그램으로 문의 <ArrowRight size={16} />
                </button>
              </article>
            );
          })}
        </div>
        <p className="rt-shared rv">
          <b>네 프로그램 모두 포함</b>
          {SHARED_PROGRAM_DETAILS.map((detail) => <span key={detail}>{detail}</span>)}
        </p>
        <p className="rt-shared rt-shared--extra rv">
          <b>{ATTENDANT_OPTION.label}</b>
          <span>{ATTENDANT_OPTION.title} ({ATTENDANT_OPTION.fee})</span>
        </p>
        <div className="rt-band rv">
          <div>
            <h3>공간만 필요하다면</h3>
            <p>촬영, 팝업, 쇼룸, 토크와 워크숍은 공간 이용으로 문의해 주세요. 목적과 기간에 맞춰 견적을 드립니다.</p>
          </div>
          <button type="button" className="rt-btn rt-btn--ghost" onClick={() => toInquiry({ supportScope: "공간 이용" })}>
            공간 이용 문의 <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <RentalAvailability onContinue={toInquiry} />

      <section id="steps" className="rt-section rt-section--joined rt-wrap" aria-labelledby="steps-title">
        <SectionHead id="steps-title" title="FROM INQUIRY TO CLOSING">
          문의서를 보낸다고 일정이 잡히지는 않습니다. 함께 검토하고 조건을 정한 뒤 계약으로 확정합니다.
        </SectionHead>
        <ol className="rt-steps">
          {RENTAL_STEPS.map((step, index) => (
            <li key={step.title} className="rv" style={{ "--i": index }}><h3>{step.title}</h3><p>{step.body}</p></li>
          ))}
        </ol>
        <p className="rt-steps__note">문의 접수만으로는 예약되지 않습니다. 조건을 확정한 뒤 계약과 입금으로 일정을 잡습니다.</p>
      </section>

      <section id="faq" className="rt-section rt-section--joined rt-wrap" aria-labelledby="faq-title">
        <div className="rt-faq-grid rv">
          <h2 id="faq-title">자주 묻는<br />질문<span className="rt-dot">.</span></h2>
          <RentalFaq items={faq} />
        </div>
      </section>

      <section id="inquiry" className="rt-close" aria-labelledby="inquiry-title">
        <img src="/images/insadong/pavilion.jpg" alt="인사동의 전통 정자와 건물" loading="lazy" />
        <div className="rt-close__main">
          <h2 id="inquiry-title">{trimmedTitle ? `${trimmedTitle}, 108호에서` : "108호에서 무엇을 여시겠어요?"}</h2>
          <p>{VENUE_ADDRESS}.<br />정해진 만큼만 적어 보내 주세요. 일정·인원·예산은 ‘미정’이어도 됩니다.</p>
          <div className="rt-close__actions">
            <button type="button" className="rt-btn" onClick={() => toInquiry()}>대관 문의서 쓰기 <ArrowRight size={16} /></button>
            <a className="rt-btn rt-btn--ghost" href={`mailto:${RENTAL_EMAIL}?subject=${encodeURIComponent("[UNFRAME] 대관문의")}`}>메일로 문의</a>
          </div>
          <p className="rt-close__contact">
            <a href={`mailto:${RENTAL_EMAIL}`}>{RENTAL_EMAIL}</a> · <a href={`tel:${RENTAL_PHONE.replaceAll("-", "")}`}>T. {RENTAL_PHONE}</a>
          </p>
        </div>
        <img src="/images/insadong/annyeong.jpg" alt="인사동의 복합 문화 건물" loading="lazy" />
      </section>

      <footer className="rt-footer rt-wrap">
        <p className="rt-footer__word">UNFRAME<span className="rt-dot">.</span></p>
        <p className="rt-footer__bar"><span>Beyond the Frame · © 2026 UNFRAME SEOUL</span><span>{VENUE_ADDRESS}</span></p>
        <p className="rt-footer__credits">
          거리 사진:{" "}
          {PHOTO_CREDITS.map((credit, index) => (
            <React.Fragment key={credit.url}>
              {index > 0 ? ", " : ""}
              <a href={credit.url} target="_blank" rel="noopener noreferrer">{credit.label}</a> ({credit.author})
            </React.Fragment>
          ))}
          . 모두 <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>, Wikimedia Commons.
        </p>
      </footer>
    </ChapterPage>
  );
}
