import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

const CLOSE_MS = 300;

export default function RoomGallery({ photos }) {
  const dialogRef = useRef(null);
  const closeTimerRef = useRef(0);
  const [current, setCurrent] = useState(0);
  const [shown, setShown] = useState(false);
  const photo = photos[current];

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
          <figure key={item.src} className={`rt-shot rt-shot--${item.frame} rv`} style={{ "--i": index % 3 }}>
            <button type="button" onClick={() => open(index)} aria-label={`크게 보기: ${item.title}`}>
              <img src={item.src} alt={item.alt} loading="lazy" />
            </button>
            <span className={`rt-tag ${item.tag === "Salon" ? "rt-tag--blue" : ""}`}>{item.tag}</span>
            <figcaption><b>{item.title}</b> · {item.note}</figcaption>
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
          <img key={photo.src} src={photo.src} alt={photo.alt} />
          <div className="rt-viewer__bar">
            <p aria-live="polite">{photo.title} · {photo.note}</p>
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
