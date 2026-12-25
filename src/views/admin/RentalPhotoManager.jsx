import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, Loader2, RotateCcw, Save, Undo2, Upload } from "lucide-react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import {
  DEFAULT_ROOM_PHOTOS,
  RENTAL_PHOTO_COLLECTION,
  RENTAL_PHOTO_DOC,
  ROOM_PHOTO_TAGS,
  mergeRoomPhotos,
} from "../../constants/rentalPhotos";
import { resizeImageForWeb } from "../../lib/resizeImage";
import { uploadImageToR2, validateImageFile } from "../../lib/uploads";

const TAG_LABELS = { Exhibition: "전시", Salon: "살롱", Install: "설치", Space: "공간" };
const inputClass = "mt-2 min-h-11 w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-normal text-zinc-900 outline-none focus:border-[#004aad] focus:ring-2 focus:ring-[#004aad]/15";
const iconButton = "inline-flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-300 bg-white disabled:opacity-35";
const defaultOf = (id) => ({ ...DEFAULT_ROOM_PHOTOS.find((photo) => photo.id === id), hidden: false });

export default function RentalPhotoManager({ db, appId, currentUser }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [upload, setUpload] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const photos = draft || saved || [];
  const dirty = useMemo(() => Boolean(draft) && JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const busy = saving || Boolean(upload);
  const visibleCount = photos.filter((photo) => !photo.hidden).length;
  const photoDoc = useMemo(
    () => doc(db, "artifacts", appId, "public", "data", RENTAL_PHOTO_COLLECTION, RENTAL_PHOTO_DOC),
    [appId, db]
  );

  useEffect(() => onSnapshot(
    photoDoc,
    (snapshot) => setSaved(mergeRoomPhotos(snapshot.exists() ? snapshot.data().photos : [])),
    (error) => {
      console.error(error);
      setMessage({ error: true, text: "저장된 사진을 불러오지 못했습니다. 새로고침 후 다시 확인해 주세요." });
    }
  ), [photoDoc]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (updater) => {
    setMessage(null);
    setDraft((current) => updater(current || saved));
  };
  const patch = (id, values) => change((list) => list.map((photo) => (photo.id === id ? { ...photo, ...values } : photo)));
  const move = (index, offset) => change((list) => {
    const next = [...list];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    return next;
  });

  const replacePhoto = async (id, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    const invalid = validateImageFile(file);
    if (invalid) { setMessage({ error: true, text: invalid }); return; }
    setMessage(null);
    setUpload({ id, progress: 0 });
    try {
      const result = await uploadImageToR2({
        file: await resizeImageForWeb(file),
        folder: "images",
        isAdminUpload: true,
        onProgress: (progress) => setUpload({ id, progress }),
      });
      // The old words describe the old photo.
      patch(id, { src: result.url, title: "", note: "", alt: "", hidden: false });
      setMessage({ text: "사진을 올렸습니다. 제목을 적고 저장하면 대관 페이지에 나옵니다." });
    } catch (error) {
      setMessage({ error: true, text: error.message || "사진을 올리지 못했습니다. 다시 시도해 주세요." });
    } finally {
      setUpload(null);
    }
  };

  const save = async () => {
    if (busy || !dirty) return;
    const next = mergeRoomPhotos(draft);
    setSaving(true);
    setMessage(null);
    try {
      await setDoc(photoDoc, { photos: next, updatedAt: serverTimestamp() });
      setSaved(next);
      setDraft(null);
      setMessage({ text: "저장했습니다. 대관 페이지를 새로 열면 보입니다." });
    } catch (error) {
      console.error(error);
      setMessage({
        error: true,
        text: error.code === "permission-denied"
          ? `${currentUser?.email || "현재 계정"}에 저장 권한이 없습니다.`
          : "저장하지 못했습니다. 바꾼 내용은 그대로 있으니 다시 시도해 주세요.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!saved) {
    return message
      ? <p role="alert" className="py-12 text-sm text-red-700">{message.text}</p>
      : <p className="flex items-center gap-2 py-12 text-sm text-zinc-600"><Loader2 size={20} className="animate-spin" />대관 사진을 불러오는 중입니다.</p>;
  }

  return (
    <section className="mb-10 min-w-0">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm leading-6 text-zinc-700">
          가로로 찍은 큰 사진이 가장 잘 나옵니다. 올릴 때 화면에 맞게 줄이고, 사진에 담긴 위치 정보는 지웁니다. 맨 앞 사진이 가장 크게 보입니다.
        </p>
        <a href="/rental#room" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold">
          <ExternalLink size={16} />대관 페이지 보기
        </a>
      </div>

      <ol className="grid gap-4">
        {photos.map((photo, index) => {
          const uploading = upload?.id === photo.id;
          return (
            <li key={photo.id} className="grid min-w-0 gap-5 rounded-xl border border-zinc-200 bg-white p-4 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] md:p-5">
              <div className="min-w-0">
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-zinc-100">
                  <img src={photo.src} alt={photo.alt || photo.title || `${index + 1}번 사진`} className={`h-full w-full object-cover ${photo.hidden ? "opacity-30" : ""}`} />
                  <span className="absolute left-2 top-2 rounded bg-zinc-950 px-2 py-1 text-xs font-bold text-white">{index + 1}</span>
                  {photo.hidden ? <span className="absolute inset-0 grid place-items-center text-sm font-bold text-zinc-900">숨김</span> : null}
                </div>
                <label className={`mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#004aad] px-3 text-sm font-semibold text-white focus-within:ring-2 focus-within:ring-[#004aad] focus-within:ring-offset-2 ${busy ? "opacity-50" : "cursor-pointer"}`}>
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                  {uploading ? `올리는 중 ${upload.progress}%` : "사진 바꾸기"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => replacePhoto(photo.id, event)} className="sr-only" />
                </label>
              </div>

              <fieldset disabled={busy} className="grid min-w-0 content-start gap-4 sm:grid-cols-2">
                <label className="min-w-0 text-sm font-semibold text-zinc-700 sm:col-span-2">제목
                  <input value={photo.title} maxLength={80} onChange={(event) => patch(photo.id, { title: event.target.value })} placeholder="예: 빈 전시장 전경" className={inputClass} />
                </label>
                <label className="min-w-0 text-sm font-semibold text-zinc-700">날짜·짧은 설명
                  <input value={photo.note} maxLength={80} onChange={(event) => patch(photo.id, { note: event.target.value })} placeholder="예: 2027.01 · 조명을 켠 모습" className={inputClass} />
                </label>
                <label className="min-w-0 text-sm font-semibold text-zinc-700">종류
                  <select value={photo.tag} onChange={(event) => patch(photo.id, { tag: event.target.value })} className={inputClass}>
                    {ROOM_PHOTO_TAGS.map((tag) => <option key={tag} value={tag}>{TAG_LABELS[tag]} ({tag})</option>)}
                  </select>
                </label>
                <label className="min-w-0 text-sm font-semibold text-zinc-700 sm:col-span-2">사진 내용
                  <input value={photo.alt} maxLength={160} onChange={(event) => patch(photo.id, { alt: event.target.value })} placeholder="예: 조명이 켜진 흰 벽의 빈 전시장" className={inputClass} />
                  <span className="mt-1 block text-xs font-normal text-zinc-500">화면을 보지 못하는 분께 읽어 드리는 말입니다. 비우면 제목을 읽습니다.</span>
                </label>
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <button type="button" aria-label={`${index + 1}번 사진 앞으로`} title="앞으로" disabled={index === 0} onClick={() => move(index, -1)} className={iconButton}><ArrowUp size={17} /></button>
                  <button type="button" aria-label={`${index + 1}번 사진 뒤로`} title="뒤로" disabled={index === photos.length - 1} onClick={() => move(index, 1)} className={iconButton}><ArrowDown size={17} /></button>
                  <button
                    type="button"
                    disabled={!photo.hidden && visibleCount === 1}
                    onClick={() => patch(photo.id, { hidden: !photo.hidden })}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold disabled:opacity-35"
                  >
                    {photo.hidden ? <Eye size={16} /> : <EyeOff size={16} />}{photo.hidden ? "다시 보이기" : "숨기기"}
                  </button>
                  <button type="button" onClick={() => patch(photo.id, defaultOf(photo.id))} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-zinc-600 hover:bg-zinc-100">
                    <Undo2 size={16} />처음 사진으로
                  </button>
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>

      <div className="sticky bottom-0 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-white px-3 py-4">
        <p role="status" aria-live="polite" className={`text-sm ${message?.error ? "text-red-700" : "text-zinc-700"}`}>
          {message?.text || (dirty ? "저장하지 않은 변경이 있습니다." : "저장된 사진입니다.")}
        </p>
        <div className="flex gap-2">
          <button type="button" title="변경 취소" aria-label="변경 취소" disabled={busy || !dirty} onClick={() => { setDraft(null); setMessage(null); }} className={iconButton}><RotateCcw size={17} /></button>
          <button type="button" onClick={save} disabled={busy || !dirty} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-zinc-950 px-5 text-sm font-semibold text-white disabled:opacity-50">
            <Save size={16} />{saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </section>
  );
}
