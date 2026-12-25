import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

const CLOSE_MS = 300;

const PLACEHOLDER_FRAMES = ["wide", "tall"];

// A photo that no longer loads gives way to the one that ships with the site.
const withFallback = (photo) => (event) => {
  if (!photo.fallbackSrc || event.currentTarget.getAttribute("src") === photo.fallbackSrc) return;
  event.currentTarget.src = photo.fallbackSrc;
};

const RoomPhoto = ({ photo, ...props }) => <img src={photo.src} alt={photo.alt} onError={withFallback(photo)} {...props} />;

export default function RoomGallery({ photos }) {
  if (!photos) {
    return (
      <div className="rt-room" aria-busy="true">
        {PLACEHOLDER_FRAMES.map((frame) => <div key={frame} className={`rt-shot rt-shot--${frame} rt-shot--blank`} />)}
      </div>
    );
  }
  return <LoadedGallery photos={photos} />;
}

function LoadedGallery({ photos }) {
  const dialogRef = useRef(null);
  const closeTimerRef = useRef(0);
  const [current, setCurrent] = useState(0);
  const [shown, setShown] = useState(false);
  const photo = photos[current] || photos[0];
  const caption = (item) => [item.title, item.note].filter(Boolean).join(" · ");

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  const step = (offset) => setCurrent((index) => (index + offset + photos.length) % photos.length);
  const open = (index) => {
    window.clearTimeout(closeTimerRef.current);
    setCurrent(index);
    if (!dialogRef.current.open) dialogRef.current.showModal();
    setShown(true);
  };
  const close = () => {
    setShown(false);
    const wait = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : CLOSE_MS;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => dialogRef.current?.close(), wait);
  };

  return (
    <>
      <div className="rt-room">
        {photos.map((item, index) => (
          <figure key={item.id} className={`rt-shot rt-shot--${item.frame} ${item.fillsRow ? "is-row" : ""} rv`} style={{ "--i": index % 3 }}>
            <button type="button" onClick={() => open(index)} aria-label={`크게 보기: ${item.title || item.alt}`}>
              <RoomPhoto photo={item} loading="lazy" />
            </button>
            <span className={`rt-tag ${item.tag === "Salon" ? "rt-tag--blue" : ""}`}>{item.tag}</span>
            {caption(item) ? <figcaption>{item.title ? <b>{item.title}</b> : null}{item.title && item.note ? " · " : ""}{item.note}</figcaption> : null}
          </figure>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        className={`rt-viewer ${shown ? "is-shown" : ""}`}
        aria-label="공간 사진 크게 보기"
        onCancel={(event) => { event.preventDefault(); close(); }}
        onClose={() => setShown(false)}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") step(-1);
          if (event.key === "ArrowRight") step(1);
        }}
      >
        <div className="rt-viewer__inner">
          <RoomPhoto key={photo.src} photo={photo} />
          <div className="rt-viewer__bar">
            <p aria-live="polite">{caption(photo)}</p>
            <div>
              <button type="button" onClick={() => step(-1)} aria-label="이전 사진"><ArrowLeft size={18} /></button>
              <button type="button" onClick={() => step(1)} aria-label="다음 사진"><ArrowRight size={18} /></button>
              <button type="button" onClick={close} aria-label="닫기"><X size={18} /></button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
