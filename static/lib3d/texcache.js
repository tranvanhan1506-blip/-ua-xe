// Lưu ảnh dán vẽ bằng code (canvas) thành file PNG trong static/tex/: vẽ 1 lần (~0,3-2 s mỗi ảnh), các lần mở sau chỉ đọc file (vài chục ms).
// Tên file = tên ảnh + mã băm của chính hàm vẽ -> sửa code vẽ thì tên đổi, ảnh tự vẽ lại (không dùng nhầm ảnh cũ).
// (sửa hàm phụ mà hàm vẽ gọi tới thì tăng TEX_VERSION để vẽ lại hết)
//   import { preloadTextures, cachedCanvas } from "./lib3d/texcache.js";
//   await preloadTextures();                                   // đầu trang, trước khi dựng cảnh (đọc static/tex/index.json + các ảnh)
//   const c = cachedCanvas("soil", paintSoil);                 // paintSoil() -> canvas; có file thì chép từ file, không thì vẽ
// Tạo / cập nhật file: mở trang với #texdump -> log "PROBE tex <tên> <dataURL>" cho mọi ảnh vừa phải vẽ (script chạy thử ghi ra static/tex/)
export const TEX_VERSION = 1;
const store = new Map(), painted = [];
let base = "static/tex/";

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
export const texKey = (name, fn) => `${name}-${hash(TEX_VERSION + fn.toString())}`;

export async function preloadTextures(dir = base) {
  base = dir;
  try {
    const r = await fetch(base + "index.json", { cache: "no-cache" });
    if (!r.ok) return;
    const keys = await r.json();
    await Promise.all(keys.map(async (k) => {
      try {
        const res = await fetch(`${base}${k}.png`);
        if (res.ok) store.set(k, await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
      } catch { /* thiếu file: vẽ lại */ }
    }));
  } catch { /* chưa có thư mục ảnh: vẽ hết */ }
}

// paint() -> canvas. key riêng khi 1 hàm vẽ ra nhiều ảnh (vd ảnh màu + ảnh pháp tuyến): cachedCanvas("rock", fn, "n", () => canvas2)
export function cachedCanvas(name, paint, part = "", make = paint) {
  const key = texKey(name, paint) + (part ? "-" + part : ""), bm = store.get(key);
  if (bm) {
    const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
    c.getContext("2d", { willReadFrequently: true }).drawImage(bm, 0, 0);
    return c;
  }
  const c = make();
  painted.push([key, c]);
  if (location.hash.includes("texdump")) console.log(`PROBE tex ${key} ${c.toDataURL("image/png")}`);
  return c;
}
export const paintedKeys = () => painted.map(([k]) => k);

// Điểm ảnh RGBA của 1 ảnh đã nạp (vd da thú vẽ sẵn: anatomy.js) -> { data: Uint8Array, width } | null
export function cachedPixels(key) {
  const bm = store.get(key);
  if (!bm) return null;
  const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bm, 0, 0);
  return new Uint8Array(g.getImageData(0, 0, bm.width, bm.height).data.buffer);
}
export const hasCached = (key) => store.has(key);
