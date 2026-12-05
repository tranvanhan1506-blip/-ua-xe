// Ảnh dán mặt đất nhìn từ trên cao (kiểu RTS), vẽ bằng canvas 1 lần, lặp liền mạch:
//   grassTexture() -> cỏ: hàng chục nghìn ngọn cỏ xanh đậm / xanh vàng / cỏ khô đan nhau, khe hở lộ đất sẫm (ngọn sáng, khe tối -> shader dùng độ sáng làm "độ phủ cỏ")
//   lawnTexture()  -> bãi cỏ tươi: ngọn mảnh, rất dày, nhiều sắc xanh (xanh lục / xanh vàng / xanh sẫm), ít ngọn khô, ít khe hở
//   soilTexture()  -> đất khô: nền nâu vàng loang, hạt đất, sỏi nhỏ có sáng / bóng, vài hòn đá, vết nứt, cọng rơm
// Cả hai trả về THREE.CanvasTexture (sRGB, lặp, mipmap). GRASS_M / SOIL_M: 1 ảnh phủ bao nhiêu mét.
import { THREE } from "./core.js";
import { cachedCanvas } from "./texcache.js";

export const GRASS_M = 4, SOIL_M = 3;
const S = 512;

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
// vẽ lặp liền mạch: gọi fn(x, y) thêm ở 8 bản sao quanh ảnh nếu nét nằm sát mép
function wrapDraw(x, y, r, fn) {
  for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
    if ((dx && Math.abs(x + dx - S / 2) > S / 2 + r) || (dy && Math.abs(y + dy - S / 2) > S / 2 + r)) continue;
    fn(x + dx, y + dy);
  }
}
function canvasTex(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const rgb = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;

let grass = null, soil = null;
function paintGrass() {
  const c = Object.assign(document.createElement("canvas"), { width: S, height: S }), g = c.getContext("2d"), R = rng(77);
  g.fillStyle = "#2c331c"; g.fillRect(0, 0, S, S);                             // đất sẫm dưới gốc cỏ
  for (let k = 0; k < 90; k++) {                                               // đốm nền loang (búi cỏ dày / thưa)
    const x = R() * S, y = R() * S, r = 20 + R() * 60, dark = R() < 0.5;
    wrapDraw(x, y, r, (X, Y) => {
      const q = g.createRadialGradient(X, Y, 0, X, Y, r);
      q.addColorStop(0, dark ? "rgba(22,30,14,0.5)" : "rgba(78,82,40,0.35)"); q.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = q; g.fillRect(X - r, Y - r, r * 2, r * 2);
    });
  }
  // ngọn cỏ: lớp dưới tối, lớp trên sáng -> có chiều sâu; hướng ngẫu nhiên hơi nghiêng 1 phía (gió)
  const layers = [[9000, 0.55, 0.75], [9000, 0.8, 0.95], [5000, 1.0, 1.15]];
  for (const [n, lo, hi] of layers) {
    for (let k = 0; k < n; k++) {
      const x = R() * S, y = R() * S, len = 5 + R() * 11, a = R() * Math.PI * 2 * 0.7 + 0.4, w = 0.8 + R() * 1.3;
      const t = R(), b = lo + (hi - lo) * R();
      let col;
      if (t < 0.08) col = [150 * b, 136 * b, 82 * b];                          // cọng khô
      else if (t < 0.4) col = [96 * b, 118 * b, 52 * b];                       // xanh vàng
      else col = [62 * b, 92 * b, 38 * b];                                     // xanh đậm
      const ex = Math.cos(a) * len, ey = Math.sin(a) * len, bend = (R() - 0.5) * 5;
      wrapDraw(x, y, len, (X, Y) => {
        g.strokeStyle = rgb(...col); g.lineWidth = w; g.lineCap = "round";
        g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + ex * 0.5 - ey * 0.1 * bend / 5, Y + ey * 0.5 + ex * 0.1 * bend / 5, X + ex, Y + ey); g.stroke();
      });
    }
  }
  for (let k = 0; k < 260; k++) {                                              // cỏ ba lá / lá nhỏ tròn
    const x = R() * S, y = R() * S, col = R() < 0.5 ? [70, 104, 44] : [92, 120, 54];
    wrapDraw(x, y, 6, (X, Y) => { for (let i = 0; i < 3; i++) { const a = i * 2.1 + R(); g.fillStyle = rgb(...col.map((v) => v * (0.85 + R() * 0.3))); g.beginPath(); g.ellipse(X + Math.cos(a) * 2.2, Y + Math.sin(a) * 2.2, 2.4, 1.7, a, 0, 7); g.fill(); } });
  }
  return c;
}
// vẽ 1 lần rồi lưu file (texcache.js)
export function grassTexture() { return (grass ??= canvasTex(cachedCanvas("grass", paintGrass))); }

let lawn = null;
function paintLawn() {
  const c = Object.assign(document.createElement("canvas"), { width: S, height: S }), g = c.getContext("2d"), R = rng(53);
  g.fillStyle = "#24401a"; g.fillRect(0, 0, S, S);                             // gốc cỏ xanh sẫm (không lộ đất như cỏ hoang)
  for (let k = 0; k < 120; k++) {                                              // búi dày / thưa, chỗ sáng chỗ tối (25-80 cm)
    const x = R() * S, y = R() * S, r = 30 + R() * 70, t = R();
    const col = t < 0.4 ? "rgba(18,40,12,0.45)" : t < 0.75 ? "rgba(110,150,50,0.3)" : "rgba(70,120,40,0.35)";
    wrapDraw(x, y, r, (X, Y) => {
      const q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, col); q.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = q; g.fillRect(X - r, Y - r, r * 2, r * 2);
    });
  }
  // ngọn cỏ mảnh: 4 lớp từ tối (dưới) lên sáng (trên), hướng ngẫu nhiên hơi xuôi 1 phía; sắc xanh theo búi (nhiễu) để các vạt khác màu nhau
  const tone = (x, y) => 0.5 + 0.25 * Math.sin(x * 0.021 + Math.sin(y * 0.017) * 2) + 0.25 * Math.sin(y * 0.026 + Math.sin(x * 0.013) * 2);
  g.lineCap = "round";
  for (const [n, lo, hi] of [[14000, 0.5, 0.7], [14000, 0.7, 0.9], [12000, 0.88, 1.05], [6000, 1.0, 1.2]]) {
    for (let k = 0; k < n; k++) {
      const x = R() * S, y = R() * S, len = 6 + R() * 9, a = -Math.PI / 2 + (R() - 0.5) * 2.6, w = 0.6 + R() * 0.7;
      const b = lo + (hi - lo) * R(), t = R(), m = tone(x, y);
      let col;
      if (t < 0.035) col = [168, 160, 104];                                    // ngọn khô lẫn vào
      else if (t < 0.25 + 0.35 * m) col = [118, 162, 56];                       // xanh vàng
      else if (t < 0.75 + 0.15 * m) col = [70, 138, 42];                        // xanh lục tươi
      else col = [42, 98, 32];                                                 // xanh sẫm
      const ex = Math.cos(a) * len, ey = Math.sin(a) * len, bend = (R() - 0.5) * 0.5;
      wrapDraw(x, y, len, (X, Y) => {
        g.strokeStyle = rgb(col[0] * b, col[1] * b, col[2] * b); g.lineWidth = w;
        g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + ex * 0.5 - ey * bend, Y + ey * 0.5 + ex * bend, X + ex, Y + ey); g.stroke();
      });
    }
  }
  return c;
}
// vẽ 1 lần rồi lưu file (texcache.js)
export function lawnTexture() { return (lawn ??= canvasTex(cachedCanvas("lawn", paintLawn))); }

function paintSoil() {
  const c = Object.assign(document.createElement("canvas"), { width: S, height: S }), g = c.getContext("2d"), R = rng(131);
  g.fillStyle = "#8a7454"; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 140; k++) {                                              // loang sáng / tối (chỗ ẩm, chỗ khô)
    const x = R() * S, y = R() * S, r = 15 + R() * 70, t = R();
    const col = t < 0.4 ? "rgba(70,54,38,0.35)" : t < 0.8 ? "rgba(160,138,100,0.3)" : "rgba(110,96,70,0.4)";
    wrapDraw(x, y, r, (X, Y) => {
      const q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, col); q.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = q; g.fillRect(X - r, Y - r, r * 2, r * 2);
    });
  }
  const img = g.getImageData(0, 0, S, S), d = img.data;                        // hạt đất li ti
  for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 34; d[i] += n; d[i + 1] += n * 0.95; d[i + 2] += n * 0.85; }
  g.putImageData(img, 0, 0);
  g.lineCap = "round";
  for (let k = 0; k < 22; k++) {                                               // vết nứt đất khô
    let x = R() * S, y = R() * S, a = R() * 7;
    g.strokeStyle = "rgba(52,40,28,0.55)"; g.lineWidth = 0.8 + R() * 0.8;
    for (let j = 0; j < 6; j++) {
      const nx = x + Math.cos(a) * (6 + R() * 10), ny = y + Math.sin(a) * (6 + R() * 10);
      wrapDraw(x, y, 20, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + nx - x, Y + ny - y); g.stroke(); });
      x = nx; y = ny; a += (R() - 0.5) * 1.4;
    }
  }
  // sỏi: bóng đổ lệch xuống phải, thân đá, mép sáng trên trái
  const stone = (x, y, r) => {
    const e = 0.6 + R() * 0.4, a = R() * 3.14, v = 0.7 + R() * 0.5, warm = R();
    const base = [128 * v + 20 * warm, 120 * v + 8 * warm, 108 * v - 6 * warm];
    wrapDraw(x, y, r * 2, (X, Y) => {
      g.fillStyle = "rgba(40,30,20,0.45)"; g.beginPath(); g.ellipse(X + r * 0.35, Y + r * 0.35, r * 1.05, r * e * 1.05, a, 0, 7); g.fill();
      const q = g.createRadialGradient(X - r * 0.35, Y - r * 0.35, r * 0.1, X, Y, r * 1.1);
      q.addColorStop(0, rgb(...base.map((u) => u * 1.3))); q.addColorStop(0.6, rgb(...base)); q.addColorStop(1, rgb(...base.map((u) => u * 0.6)));
      g.fillStyle = q; g.beginPath(); g.ellipse(X, Y, r, r * e, a, 0, 7); g.fill();
    });
  };
  for (let k = 0; k < 1400; k++) stone(R() * S, R() * S, 0.9 + R() * 1.8);
  for (let k = 0; k < 160; k++) stone(R() * S, R() * S, 2.5 + R() * 3.5);
  for (let k = 0; k < 14; k++) stone(R() * S, R() * S, 7 + R() * 6);
  for (let k = 0; k < 120; k++) {                                              // cọng rơm, cỏ khô rơi
    const x = R() * S, y = R() * S, a = R() * 7, l = 4 + R() * 8;
    g.strokeStyle = rgb(150 + R() * 30, 130 + R() * 20, 80); g.lineWidth = 0.8;
    wrapDraw(x, y, l, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); });
  }
  return c;
}
// vẽ 1 lần rồi lưu file (texcache.js)
export function soilTexture() { return (soil ??= canvasTex(cachedCanvas("soil", paintSoil))); }
