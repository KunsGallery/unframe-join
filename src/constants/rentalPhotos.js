// The rental page's room photos. Admins edit them under 관리자 > 대관 사진, saved at joinHome/rentalPhotos,
// which already allows public reads and admin-only writes. These defaults show until something valid is saved.
export const RENTAL_PHOTO_COLLECTION = "joinHome";
export const RENTAL_PHOTO_DOC = "rentalPhotos";
export const ROOM_PHOTO_TAGS = ["Exhibition", "Salon", "Install", "Space"];

export const DEFAULT_ROOM_PHOTOS = [
  {
    id: "exhibition",
    src: "/images/rental/room-exhibition.webp",
    tag: "Exhibition",
    title: "All I Want For Christmas Is Art",
    note: "2026.12 · 전시 전경",
    alt: "작은 그림들이 흰 벽을 따라 걸린 108호 전시장, 지나가는 관람객은 흐릿하게 찍힘",
  },
  {
    id: "salon",
    src: "/images/rental/room-salon.webp",
    tag: "Salon",
    title: "UNFRAME SALON Vol.2 〈아님 망고〉",
    note: "2026.08 · 프로젝터 화면과 긴 나무 테이블",
    alt: "긴 나무 테이블에 둘러앉은 참가자들의 뒷모습과 정면의 프로젝터 화면",
  },
  {
    id: "entrance",
    src: "/images/rental/room-entrance.webp",
    tag: "Salon",
    title: "같은 날, 입구 쪽",
    note: "2026.08 · 창과 나무 바닥",
    alt: "입구 쪽 창과 나무 바닥, 오가는 참가자들",
  },
  {
    id: "install-1",
    src: "/images/rental/room-install-1.webp",
    tag: "Install",
    title: "최재섭 《fOUR SEASON》 설치",
    note: "2026.04 · 프리오프닝 준비",
    alt: "천장 격자 아래에서 큰 그림을 벽에 거는 두 사람의 뒷모습",
  },
  {
    id: "install-2",
    src: "/images/rental/room-install-2.webp",
    tag: "Install",
    title: "같은 전시, 벽 패널 작업",
    note: "2026.04 · 프리오프닝 준비",
    alt: "나무 틀이 있는 벽 패널을 손보는 사람",
  },
];

const TEXT_LIMITS = { title: 80, note: 80, alt: 160 };

const isPhotoSource = (value) => {
  if (typeof value !== "string") return false;
  if (value.startsWith("/images/rental/")) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const cleanPhoto = (saved, fallback) => {
  const text = (key) => (typeof saved[key] === "string" ? saved[key].trim().slice(0, TEXT_LIMITS[key]) : fallback[key]);
  return {
    id: fallback.id,
    src: isPhotoSource(saved.src) ? saved.src : fallback.src,
    tag: ROOM_PHOTO_TAGS.includes(saved.tag) ? saved.tag : fallback.tag,
    title: text("title"),
    note: text("note"),
    alt: text("alt"),
    hidden: saved.hidden === true,
  };
};

// All five places in their saved order. Anything missing or malformed falls back to its default.
export const mergeRoomPhotos = (saved) => {
  const rows = Array.isArray(saved) ? saved.filter((row) => row && typeof row === "object") : [];
  const known = rows.filter((row, index) =>
    DEFAULT_ROOM_PHOTOS.some((photo) => photo.id === row.id) && rows.findIndex((other) => other.id === row.id) === index
  );
  const missing = DEFAULT_ROOM_PHOTOS.filter((photo) => !known.some((row) => row.id === photo.id));
  return [...known, ...missing].map((row) => cleanPhoto(row, DEFAULT_ROOM_PHOTOS.find((photo) => photo.id === row.id)));
};

const FRAMES_BY_COUNT = {
  1: ["full"],
  2: ["wide", "tall"],
  3: ["full", "half", "half"],
  4: ["wide", "tall", "half", "half"],
  5: ["wide", "tall", "base", "base", "base"],
};

// What visitors see: hidden photos left out, with frames that fill the grid for however many remain.
export const arrangeRoomPhotos = (saved) => {
  const photos = mergeRoomPhotos(saved);
  const visible = photos.filter((photo) => !photo.hidden);
  const shown = visible.length > 0 ? visible : mergeRoomPhotos([]);
  return shown.map((photo, index) => ({
    ...photo,
    frame: FRAMES_BY_COUNT[shown.length][index],
    // On tablets photos pair up under the first, so an unpaired last one takes the whole row.
    fillsRow: shown.length % 2 === 0 && index === shown.length - 1,
    alt: photo.alt || photo.title || "UNFRAME 108호 공간",
    fallbackSrc: DEFAULT_ROOM_PHOTOS.find((item) => item.id === photo.id).src,
  }));
};
