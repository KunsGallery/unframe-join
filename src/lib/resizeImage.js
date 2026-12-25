const MAX_EDGE = 2000;
const QUALITY = 0.86;

export const fitWithin = (width, height, maxEdge = MAX_EDGE) => {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

// Phone photos run to many megabytes. Redrawing them keeps pages light and drops the location stored in the file.
export const resizeImageForWeb = async (file) => {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("이 사진을 열지 못했습니다. JPG나 PNG로 저장해 다시 올려 주세요.");
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  if (!blob) throw new Error("사진을 줄이지 못했습니다. 다른 사진으로 다시 해 주세요.");
  return new File([blob], "room.jpg", { type: "image/jpeg" });
};
