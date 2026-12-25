import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { DEFAULT_ROOM_PHOTOS, arrangeRoomPhotos, mergeRoomPhotos } from "../src/constants/rentalPhotos.js";
import { fitWithin } from "../src/lib/resizeImage.js";

const ids = (photos) => photos.map((photo) => photo.id);
const UPLOADED = "https://pub-example.r2.dev/images/2027/01/admin/x-room.jpg";

test("default photos ship with the site and describe themselves", () => {
  DEFAULT_ROOM_PHOTOS.forEach((photo) => {
    assert.ok(existsSync(new URL(`../public${photo.src}`, import.meta.url)), photo.src);
    assert.ok(photo.alt && photo.title && photo.note);
  });
});

test("nothing saved, or nonsense saved, shows the default photos", () => {
  for (const saved of [undefined, null, [], "x", {}, [null, 3, { id: "unknown", src: UPLOADED }]]) {
    assert.deepEqual(arrangeRoomPhotos(saved).map(({ src }) => src), DEFAULT_ROOM_PHOTOS.map(({ src }) => src));
  }
});

test("a saved photo replaces its place, keeps its order and remembers what to fall back to", () => {
  const photos = arrangeRoomPhotos([{ id: "salon", src: UPLOADED, title: " 빈 전시장 ", note: "", alt: "", tag: "Space" }]);
  assert.deepEqual(ids(photos), ["salon", "exhibition", "entrance", "install-1", "install-2"]);
  assert.deepEqual(
    [photos[0].src, photos[0].title, photos[0].note, photos[0].alt, photos[0].tag, photos[0].frame],
    [UPLOADED, "빈 전시장", "", "빈 전시장", "Space", "wide"]
  );
  assert.equal(photos[0].fallbackSrc, "/images/rental/room-salon.webp");
});

test("unsafe addresses and repeated places are ignored", () => {
  for (const src of ["javascript:alert(1)", "http://example.com/a.jpg", "data:image/png;base64,AA", "//x.example/a.jpg", 5]) {
    assert.equal(mergeRoomPhotos([{ id: "exhibition", src }])[0].src, "/images/rental/room-exhibition.webp");
  }
  assert.equal(mergeRoomPhotos([{ id: "salon" }, { id: "salon", src: UPLOADED }]).length, 5);
});

test("hidden photos leave no holes, and hiding all of them shows the defaults", () => {
  const hide = (count) => DEFAULT_ROOM_PHOTOS.map((photo, index) => ({ ...photo, hidden: index >= DEFAULT_ROOM_PHOTOS.length - count }));
  const spans = { wide: 8, tall: 4, base: 4, half: 6, full: 12 };
  for (const count of [0, 1, 2, 3, 4]) {
    const photos = arrangeRoomPhotos(hide(count));
    assert.equal(photos.length, 5 - count);
    assert.equal(photos.reduce((sum, photo) => sum + spans[photo.frame], 0) % 12, 0);
  }
  assert.equal(arrangeRoomPhotos(hide(5)).length, 5);
});

test("large photos shrink to fit and small ones stay as they are", () => {
  assert.deepEqual(fitWithin(6000, 4000), { width: 2000, height: 1333 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 1500, height: 2000 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
});
