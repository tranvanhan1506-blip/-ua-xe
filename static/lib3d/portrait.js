// Chân dung 2D vẽ tay (canvas) cho lính: nửa người, mặt xiên 3/4 (quay sang phải), giáp có ánh kim, vũ khí sau vai, nền núi mờ, khung viền vàng.
// Màu áo / giáp / tua lấy từ STYLES, bộ đồ từ KITS của soldier.js -> khớp với lính 3D. Vẽ 1 lần cỡ 256 rồi thu nhỏ, giữ lại dùng tiếp.
//   portrait("spearman", "kingdom", 64)      -> canvas 64 x 64 (nút tuyển lính)
//   portraitURL("archer", "kingdom", 256)    -> chuỗi data:image/png cho <img src>
//   hasPortrait("wolf")                      -> false (chưa có ảnh, dùng emoji)
// Hệ toạ độ vẽ: 256 x 256, ánh sáng từ trên trái.
import { STYLES, KITS } from "./soldier.js";

// Nét riêng từng loại lính: da, tuổi (nếp nhăn), râu, cười, vũ khí sau lưng, đồ phía trước
const LOOK = {
  farmer:    { skin: 0xc98f6c, age: 0.9, beard: "goatee", smile: 1, back: "hoe", jaw: 0.3, chin: 0 },
  spearman:  { skin: 0xe2b08c, age: 0, back: "spear", jaw: -0.3, chin: 2 },
  pikeman:   { skin: 0xd9a47e, age: 0.4, beard: "mustache", back: "spear", jaw: 0.5, chin: 1 },
  swordsman: { skin: 0xd49c78, age: 0.5, beard: "full", back: "sword", front: "shield", jaw: 1.2, chin: 1 },
  archer:    { skin: 0xecc09e, age: 0, back: "bow", quiver: true, jaw: -0.9, chin: 0 },
  ranger:    { skin: 0xdca582, age: 0.3, beard: "mustache", back: "crossbow", quiver: true, jaw: 0.2, chin: 3 },
  cavalry:   { skin: 0xd8a07c, age: 0.6, beard: "long", back: "spear", horse: true, jaw: 0.6, chin: 4 },
};
export const hasPortrait = (kind) => kind in LOOK;

// ---------- màu ----------
const rgb = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const css = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const tone = (n, k, a = 1) => css((typeof n === "number" ? rgb(n) : n).map((v) => (k <= 1 ? v * k : v + (255 - v) * (k - 1))), a);   // k < 1 tối, k > 1 sáng (2 = trắng)
const INK = "rgba(36,18,10,0.4)";                                      // nét viền nâu ấm, mờ: khối hiện ra nhờ sáng tối, không nhờ nét

// miếng nhiễu 128 x 128 lát kín ảnh làm hạt sơn (tạo 1 lần)
let grainCv = null;
function grain() {
  if (grainCv) return grainCv;
  grainCv = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  const x = grainCv.getContext("2d"), im = x.createImageData(128, 128);
  let s = 99;
  for (let k = 0; k < im.data.length; k += 4) { s = (s * 16807) % 2147483647; im.data[k] = im.data[k + 1] = im.data[k + 2] = 128 + ((s / 2147483647) - 0.5) * 120; im.data[k + 3] = 255; }
  x.putImageData(im, 0, 0);
  return grainCv;
}

const cache = new Map();
export function portrait(kind, style = "kingdom", size = 256) {
  const key = `${kind}|${style}|${size}`;
  if (cache.has(key)) return cache.get(key);
  let cv;
  if (size === 256) cv = paint(kind, style);
  else {                                                                  // thu nhỏ từng nửa cho nét mịn
    let src = portrait(kind, style, 256);
    for (let s = 128; ; s = Math.max(size, s / 2)) {
      const c = Object.assign(document.createElement("canvas"), { width: s, height: s }), g = c.getContext("2d");
      g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, s, s); src = c;
      if (s === size || s / 2 < size) { if (s !== size) { const d = Object.assign(document.createElement("canvas"), { width: size, height: size }), h = d.getContext("2d"); h.imageSmoothingQuality = "high"; h.drawImage(src, 0, 0, size, size); src = d; } break; }
    }
    cv = src;
  }
  cache.set(key, cv);
  return cv;
}
const urls = new Map();
export function portraitURL(kind, style = "kingdom", size = 256) {
  const key = `${kind}|${style}|${size}`;
  if (!urls.has(key)) urls.set(key, portrait(kind, style, size).toDataURL());
  return urls.get(key);
}

// ---------- vẽ ----------
function paint(kind, style) {
  const S = typeof style === "string" ? STYLES[style] : style, K = KITS[kind] ?? KITS.spearman, L = LOOK[kind] ?? LOOK.spearman;
  // vẽ gấp đôi (512) rồi thu về 256 cho nét mịn; không đọc điểm ảnh của canvas này -> card đồ hoạ vẽ, nhoè nhanh
  const big = Object.assign(document.createElement("canvas"), { width: 512, height: 512 }), g = big.getContext("2d");
  g.scale(2, 2);
  let s = 4242 + kind.length * 97;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const robe = K.robe === "peasant" ? S.peasant : S.robe, metal = rgb(S.armor), gold = S.trim;
  const armored = K.armor === "lamellar" || K.armor === "heavy";
  const path = (fn) => { g.beginPath(); fn(); };
  const fill = (style, fn) => { path(fn); g.fillStyle = style; g.fill(); };
  const ink = (lw = 1.6, fn) => { if (fn) path(fn); g.strokeStyle = INK; g.lineWidth = lw; g.lineJoin = g.lineCap = "round"; g.stroke(); };
  const lin = (x0, y0, x1, y1, stops) => { const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c]) => q.addColorStop(t, c)); return q; };
  const rad = (x, y, r0, r1, stops) => { const q = g.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([t, c]) => q.addColorStop(t, c)); return q; };
  const clip = (fn, draw) => { g.save(); path(fn); g.clip(); draw(); g.restore(); };
  // phủ sáng trên trái / tối dưới phải lên 1 hình (cho có khối)
  const light = (fn, k = 1) => clip(fn, () => { g.fillStyle = lin(40, 40, 230, 250, [[0, `rgba(255,244,222,${0.22 * k})`], [0.45, "rgba(0,0,0,0)"], [1, `rgba(16,20,36,${0.45 * k})`]]); g.fillRect(0, 0, 256, 256); });
  // tô mềm như bút vẽ: nhoè (đơn vị toạ độ 256) + chế độ hoà màu ("screen" sáng lên, "multiply" tối đi...)
  const soft = (blur, draw, op = "source-over", a = 1) => { g.save(); g.filter = `blur(${blur * 2}px)`; g.globalCompositeOperation = op; g.globalAlpha = a; draw(); g.restore(); };
  const layer = (src) => { const c = Object.assign(document.createElement("canvas"), { width: 512, height: 512 }); c.getContext("2d").drawImage(src, 0, 0); return c; };
  const gold3 = (x0, y0, x1, y1) => lin(x0, y0, x1, y1, [[0, "#fbe08a"], [0.45, "#c79528"], [0.7, "#8a5f12"], [1, "#e8bd4c"]]);

  // giáp vảy: miếng sắt hẹp dài xếp hàng, hàng dưới vẽ trước, hàng trên chờm xuống và đổ bóng lên hàng dưới;
  // mỗi miếng: mép trên ánh trời, giữa màu sắt, đáy tối, cạnh trái vát sáng; dây buộc đỏ nâu ở mối nối
  const plates = (x0, y0, x1, y1, pw, ph) => {
    const step = ph * 0.62, rows = Math.ceil((y1 - y0) / step) + 1;
    for (let r = rows; r >= 0; r--) {
      const y = y0 + r * step - ph * 0.3, off = r % 2 ? pw / 2 : 0;
      g.fillStyle = lin(0, y + ph * 0.55, 0, y + ph * 1.05, [[0, "rgba(0,0,8,0)"], [0.6, "rgba(0,0,8,0.45)"], [1, "rgba(0,0,8,0)"]]);
      g.fillRect(x0 - pw, y + ph * 0.55, x1 - x0 + pw * 2, ph * 0.5);   // bóng hàng này đổ lên hàng dưới
      for (let x = x0 - pw + off; x < x1 + pw; x += pw) {
        const b = 0.88 + rnd() * 0.22;
        g.fillStyle = lin(0, y, 0, y + ph, [[0, css([228 * b, 236 * b, 244 * b])], [0.16, css(metal.map((v) => v * 1.1 * b))], [0.5, css(metal.map((v) => v * 0.78 * b))], [1, css(metal.map((v) => v * 0.28))]]);
        path(() => g.roundRect(x + 0.5, y, pw - 1, ph, [pw * 0.3, pw * 0.3, pw * 0.5, pw * 0.5])); g.fill();
        g.strokeStyle = "rgba(14,14,20,0.6)"; g.lineWidth = 0.7; g.stroke();
        g.fillStyle = "rgba(255,255,255,0.45)"; g.fillRect(x + 1, y + 1.5, 0.8, ph * 0.7);
        if (rnd() < 0.1) { g.fillStyle = `rgba(120,64,28,${0.18 + rnd() * 0.2})`; g.beginPath(); g.ellipse(x + pw * rnd(), y + ph * 0.8, 1.4, 1.1, 0, 0, 7); g.fill(); }   // gỉ
        g.fillStyle = "rgba(120,40,30,0.95)"; g.fillRect(x + pw - 1.6, y + ph * 0.32, 2.2, ph * 0.16);   // dây buộc mối nối
      }
    }
  };
  // khối tròn (ngực, vai): sáng trên trái, tối ra mép
  const form = (fn, cx, cy, r) => clip(fn, () => {
    g.fillStyle = rad(cx, cy, r * 0.05, r, [[0, "rgba(255,250,240,0.28)"], [0.45, "rgba(0,0,0,0)"], [1, "rgba(4,6,16,0.55)"]]); g.fillRect(0, 0, 256, 256);
  });
  // dải gấm vàng dọc theo 1 đường thẳng: 2 chỉ viền, hoa 4 cánh cách quãng, ánh sáng giữa dải
  const trimBand = (ax, ay, bx, by, w) => {
    const len = Math.hypot(bx - ax, by - ay), a = Math.atan2(by - ay, bx - ax);
    g.save(); g.translate(ax, ay); g.rotate(a);
    g.fillStyle = lin(0, -w / 2, 0, w / 2, [[0, "#8a5c14"], [0.3, "#f2cf6a"], [0.55, "#d6a63a"], [1, "#6e470c"]]); g.fillRect(0, -w / 2, len, w);
    g.fillStyle = "rgba(70,40,6,0.7)"; g.fillRect(0, -w / 2 + 1.4, len, 0.8); g.fillRect(0, w / 2 - 2.2, len, 0.8);
    for (let x = 7; x < len - 4; x += 14) {
      g.fillStyle = "rgba(120,30,20,0.75)";
      g.beginPath(); for (let k = 0; k < 4; k++) { const q = k * Math.PI / 2; g.ellipse(x + Math.cos(q) * w * 0.16, Math.sin(q) * w * 0.16, w * 0.13, w * 0.09, q, 0, 7); } g.fill();
      g.fillStyle = "#fff0b0"; g.beginPath(); g.arc(x, 0, w * 0.07, 0, 7); g.fill();
    }
    g.restore();
  };

  // ===== 1. nền: chiều tà chiến trường - trời nâu sẫm, quầng cam sau đầu, núi đen xa, khói, sương (vẽ xong cất ra lớp riêng) =====
  g.fillStyle = lin(0, 0, 0, 256, [[0, "#2e2620"], [0.5, "#5a3e2a"], [1, "#221c18"]]); g.fillRect(0, 0, 256, 256);
  g.fillStyle = rad(104, 96, 4, 170, [[0, "rgba(255,200,120,0.95)"], [0.2, "rgba(232,140,64,0.65)"], [0.55, "rgba(130,64,30,0.25)"], [1, "rgba(0,0,0,0)"]]); g.fillRect(0, 0, 256, 256);
  [[168, 0.7, "#4a3830"], [192, 0.8, "#33282a"], [214, 0.9, "#221c1c"]].forEach(([base, a, c], k) => {
    g.globalAlpha = a; g.fillStyle = c; g.beginPath(); g.moveTo(0, 256); g.lineTo(0, base);
    for (let x = 0; x <= 256; x += 6) g.lineTo(x, base - 20 * Math.abs(Math.sin(x * 0.023 + k * 2.1)) - 26 * Math.max(0, Math.sin(x * 0.01 + k)) - rnd() * 3);
    g.lineTo(256, 256); g.fill();
    g.fillStyle = lin(0, base - 24, 0, base + 30, [[0, "rgba(200,140,90,0)"], [1, "rgba(200,140,90,0.35)"]]); g.fillRect(0, base - 24, 256, 54);   // sương ấm chân núi
  });
  g.globalAlpha = 1;
  soft(9, () => { for (let k = 0; k < 16; k++) { g.fillStyle = `rgba(${70 + rnd() * 40},${56 + rnd() * 30},${48 + rnd() * 20},${0.25 + rnd() * 0.25})`; g.beginPath(); g.ellipse(rnd() * 256, 40 + rnd() * 200, 20 + rnd() * 40, 8 + rnd() * 16, rnd(), 0, 7); g.fill(); } });   // khói
  g.fillStyle = rad(128, 120, 70, 200, [[0, "rgba(0,0,0,0)"], [1, "rgba(10,6,4,0.7)"]]); g.fillRect(0, 0, 256, 256);   // tối 4 góc
  const bgLayer = layer(big);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 512, 512); g.restore();

  // ===== 2. phía sau người: ngựa, vũ khí, ống tên, áo choàng =====
  if (L.horse) {                                                          // đầu ngựa nghiêng, quay sang phải, ló sau vai phải ảnh
    const brown = 0x7a4426;
    const head = () => {
      g.moveTo(170, 256); g.bezierCurveTo(166, 200, 176, 142, 196, 112);   // gáy
      g.bezierCurveTo(212, 112, 226, 124, 234, 140);                        // trán
      g.bezierCurveTo(242, 156, 250, 166, 256, 178);                        // sống mũi
      g.lineTo(256, 196); g.bezierCurveTo(246, 198, 238, 194, 232, 190);    // mõm, môi
      g.bezierCurveTo(222, 186, 214, 182, 208, 178);                        // cằm
      g.bezierCurveTo(212, 204, 222, 232, 232, 256); g.closePath();         // cổ họng
    };
    fill(lin(180, 110, 250, 220, [[0, tone(brown, 1.3)], [0.5, tone(brown, 1)], [1, tone(brown, 0.55)]]), head);
    clip(head, () => {
      g.fillStyle = rad(216, 160, 2, 24, [[0, "rgba(255,220,180,0.25)"], [1, "rgba(255,220,180,0)"]]); g.fillRect(0, 0, 256, 256);   // má ngựa sáng
      g.strokeStyle = tone(brown, 0.5); g.lineWidth = 2; path(() => { g.moveTo(206, 176); g.bezierCurveTo(196, 160, 204, 140, 222, 146); }); g.stroke();   // đường hàm
      g.fillStyle = rad(252, 190, 1, 14, [[0, "rgba(30,14,8,0.6)"], [1, "rgba(30,14,8,0)"]]); g.fillRect(0, 0, 256, 256);   // mõm sẫm
      g.fillStyle = "rgba(240,230,220,0.85)"; path(() => { g.moveTo(224, 128); g.quadraticCurveTo(236, 146, 250, 168); g.lineTo(246, 170); g.quadraticCurveTo(232, 148, 220, 130); g.closePath(); }); g.fill();   // vệt trắng trên trán
    });
    ink(1.5, head);
    fill(tone(brown, 0.9), () => { g.moveTo(196, 114); g.lineTo(200, 90); g.lineTo(210, 112); g.closePath(); }); ink(1.2);   // tai
    fill("#120a06", () => g.ellipse(218, 134, 4.5, 3, 0.5, 0, 7));                // mắt
    fill("rgba(255,255,255,0.8)", () => g.arc(219.5, 132.8, 1.1, 0, 7));
    fill("rgba(20,10,6,0.8)", () => g.ellipse(248, 184, 2.5, 4, 0.4, 0, 7));      // lỗ mũi
    for (let k = 0; k < 40; k++) {                                        // bờm sẫm rủ về phía sau gáy
      const t = rnd(), x = 196 - t * 30, y = 108 + t * 140;
      g.strokeStyle = rnd() < 0.5 ? "#1a100a" : "#3a2414"; g.lineWidth = 1.5 + rnd() * 1.5;
      path(() => { g.moveTo(x + 4, y); g.quadraticCurveTo(x - 4, y + 8, x - 8 - rnd() * 6, y + 18); }); g.stroke();
    }
    g.strokeStyle = "#1a100a"; g.lineWidth = 2; for (let k = 0; k < 6; k++) { path(() => { g.moveTo(200, 110); g.quadraticCurveTo(206 + k, 116, 204 + k * 2, 126 + k); }); g.stroke(); }   // chỏm bờm trước trán
    g.strokeStyle = tone(S.plume, 0.75); g.lineWidth = 3; g.lineCap = "round";   // dây cương đỏ + nút đồng
    path(() => { g.moveTo(206, 120); g.lineTo(236, 176); g.moveTo(232, 168); g.quadraticCurveTo(244, 162, 256, 164); g.moveTo(208, 150); g.quadraticCurveTo(216, 166, 210, 178); }); g.stroke();
    for (const [x, y] of [[222, 150], [236, 174]]) { fill(gold3(x - 4, y - 4, x + 4, y + 4), () => g.arc(x, y, 3.6, 0, 7)); ink(1); }
  }
  if (L.back === "spear") {                                               // giáo dựng sau vai trái (bên trái ảnh), tua đỏ
    const x0 = L.horse ? 40 : 200, x1 = L.horse ? 22 : 220;
    g.strokeStyle = lin(x0, 256, x1, 50, [[0, "#3a2414"], [0.5, "#7a5232"], [1, "#4a2e18"]]); g.lineWidth = 7; g.lineCap = "round";
    g.beginPath(); g.moveTo(x0, 256); g.lineTo(x1, 54); g.stroke(); ink(1.4, () => { g.moveTo(x0 - 3.5, 256); g.lineTo(x1 - 3.5, 54); g.moveTo(x0 + 3.5, 256); g.lineTo(x1 + 3.5, 54); });
    const tx = x1 + (x1 - x0) * 0.02;
    fill(lin(tx - 8, 0, tx + 8, 0, [[0, "#f4f8fb"], [0.5, "#9aa6b2"], [1, "#4a525c"]]), () => { g.moveTo(tx, 6); g.quadraticCurveTo(tx + 10, 26, tx + 3, 52); g.lineTo(tx - 3, 52); g.quadraticCurveTo(tx - 10, 26, tx, 6); });
    ink(1.3); g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 1; g.beginPath(); g.moveTo(tx, 10); g.lineTo(tx, 48); g.stroke();
    fill(gold3(tx - 6, 52, tx + 6, 58), () => g.rect(tx - 5, 51, 10, 6));
    for (let k = 0; k < 26; k++) {                                        // tua đỏ rủ
      const a = rnd(); g.strokeStyle = tone(S.plume, 0.6 + a * 0.7); g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(tx - 4 + rnd() * 8, 58); g.quadraticCurveTo(tx - 10 + rnd() * 20, 70, tx - 14 + rnd() * 26, 78 + rnd() * 14); g.stroke();
    }
  } else if (L.back === "hoe") {                                          // cuốc vác vai phải người (bên trái ảnh)
    g.strokeStyle = lin(150, 256, 40, 30, [[0, "#5a3a20"], [1, "#9a7448"]]); g.lineWidth = 7; g.lineCap = "round";
    g.beginPath(); g.moveTo(160, 256); g.lineTo(46, 36); g.stroke(); ink(1.3, () => { g.moveTo(156, 258); g.lineTo(42, 38); });
    fill(lin(44, 36, 6, 56, [[0, "#3c4044"], [0.6, "#8a9094"], [1, "#d8dde0"]]), () => { g.moveTo(43, 31); g.lineTo(50, 41); g.lineTo(12, 67); g.quadraticCurveTo(4, 60, 2, 50); g.closePath(); });   // lưỡi cuốc vuông góc cán
    ink(1.4);
    fill("#2c2e30", () => g.ellipse(46, 36, 6, 4, -1.1, 0, 7));             // khâu tra cán
  } else if (L.back === "bow") {                                          // cung sau vai trái
    g.strokeStyle = "#e8e4da"; g.lineWidth = 1; g.beginPath(); g.moveTo(34, 18); g.lineTo(52, 250); g.stroke();
    g.strokeStyle = lin(0, 20, 0, 250, [[0, "#2a1a0e"], [0.5, "#7a4a24"], [1, "#2a1a0e"]]); g.lineWidth = 6;
    g.beginPath(); g.moveTo(34, 18); g.bezierCurveTo(-6, 70, -6, 190, 52, 250); g.stroke();
    for (const [x, y] of [[34, 18], [52, 250]]) fill(gold3(x - 4, y - 4, x + 4, y + 4), () => g.arc(x, y, 4, 0, 7));
    g.strokeStyle = "#c8a050"; g.lineWidth = 6; g.beginPath(); g.moveTo(10, 128); g.lineTo(11, 142); g.stroke();   // chỗ cầm quấn da
  } else if (L.back === "crossbow") {                                     // nỏ chéo sau vai trái
    g.save(); g.translate(46, 120); g.rotate(-0.5);
    fill(lin(-6, 0, 6, 0, [[0, "#3a2414"], [0.5, "#8a6038"], [1, "#3a2414"]]), () => g.roundRect(-6, -40, 12, 150, 3)); ink(1.4);
    g.strokeStyle = "#2a1a10"; g.lineWidth = 5; g.beginPath(); g.moveTo(-46, -24); g.quadraticCurveTo(0, -48, 46, -24); g.stroke();
    g.strokeStyle = "#e8e4da"; g.lineWidth = 1; g.beginPath(); g.moveTo(-46, -24); g.lineTo(0, -6); g.lineTo(46, -24); g.stroke();
    fill(gold3(-8, -6, 8, 4), () => g.rect(-7, -8, 14, 8));
    g.restore();
  } else if (L.back === "sword") {                                        // chuôi đao ló qua vai trái người (bên phải ảnh)
    g.save(); g.translate(184, 186); g.rotate(0.42);
    fill(lin(-5, 0, 5, 0, [[0, "#1a0e08"], [0.5, "#5a3020"], [1, "#1a0e08"]]), () => g.rect(-5, -70, 10, 56));
    g.strokeStyle = "rgba(200,160,80,0.8)"; g.lineWidth = 1.2; for (let y = -66; y < -16; y += 6) { g.beginPath(); g.moveTo(-5, y); g.lineTo(5, y + 4); g.stroke(); }   // quấn dây
    fill(gold3(-16, -14, 16, -6), () => g.ellipse(0, -12, 16, 5, 0, 0, 7)); ink(1.2);
    fill(gold3(-7, -82, 7, -70), () => g.arc(0, -76, 7, 0, 7)); ink(1.2);
    g.restore();
  }
  if (L.quiver) {                                                         // ống tên sau vai phải ảnh
    g.save(); g.translate(196, 140); g.rotate(0.35);
    for (let k = 0; k < 5; k++) {
      const x = -12 + k * 6, top = -92 - (k % 2) * 8;
      g.strokeStyle = "#7a5a3a"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, -50); g.lineTo(x, top); g.stroke();
      fill(k % 2 ? "#f1ece0" : tone(S.plume, 1), () => { g.moveTo(x, top); g.lineTo(x - 4, top + 6); g.lineTo(x - 4, top + 20); g.lineTo(x, top + 15); g.lineTo(x + 4, top + 20); g.lineTo(x + 4, top + 6); g.closePath(); });
    }
    fill(lin(-18, 0, 18, 0, [[0, tone(S.leather, 0.6)], [0.4, tone(S.leather, 1.2)], [1, tone(S.leather, 0.5)]]), () => g.roundRect(-18, -56, 36, 140, 6)); ink(1.5);
    fill(gold3(-18, -56, 18, -46), () => g.rect(-18, -56, 36, 9)); ink(1);
    g.restore();
  }
  if (K.cape) {                                                           // áo choàng đỏ toả sau 2 vai
    fill(lin(0, 150, 0, 256, [[0, tone(S.plume, 1.1)], [1, tone(S.plume, 0.45)]]), () => { g.moveTo(70, 160); g.bezierCurveTo(20, 180, 2, 220, 0, 256); g.lineTo(256, 256); g.bezierCurveTo(250, 220, 232, 180, 184, 160); g.closePath(); });
    ink(1.6);
  }

  // ===== 3. thân: áo, giáp / áo da =====
  const torso = () => { g.moveTo(102, 158); g.bezierCurveTo(82, 164, 50, 168, 34, 190); g.bezierCurveTo(20, 208, 14, 232, 12, 256); g.lineTo(244, 256); g.bezierCurveTo(242, 232, 236, 208, 222, 190); g.bezierCurveTo(206, 168, 172, 164, 152, 158); g.closePath(); };
  fill(lin(30, 160, 230, 256, [[0, tone(robe, 1.25)], [0.5, tone(robe, 0.95)], [1, tone(robe, 0.55)]]), torso);
  clip(torso, () => {                                                     // nếp vải
    g.strokeStyle = tone(robe, 0.55, 0.6); g.lineWidth = 2;
    for (const [x, c] of [[60, -8], [96, 6], [168, -6], [204, 8]]) { g.beginPath(); g.moveTo(x, 200); g.quadraticCurveTo(x + c, 230, x + c * 0.5, 258); g.stroke(); }
    if (K.robe === "peasant") { g.fillStyle = tone(robe, 0.8); g.fillRect(170, 214, 26, 22); g.strokeStyle = "rgba(240,220,180,0.5)"; g.setLineDash([3, 3]); g.lineWidth = 1; g.strokeRect(170, 214, 26, 22); g.setLineDash([]); }   // miếng vá
  });
  if (armored) {
    const chest = () => { g.moveTo(66, 170); g.bezierCurveTo(90, 162, 162, 162, 188, 170); g.lineTo(194, 256); g.lineTo(60, 256); g.closePath(); };
    clip(chest, () => plates(60, 160, 196, 256, 9, 17));
    form(chest, 104, 186, 120);
    clip(chest, () => {
      soft(2.5, () => { g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = 5; path(() => { g.moveTo(76, 186); g.quadraticCurveTo(100, 172, 132, 176); }); g.stroke(); }, "screen");   // vệt bóng loáng
      soft(8, () => { g.fillStyle = "rgba(255,140,60,0.55)"; g.beginPath(); g.ellipse(70, 244, 40, 24, 0, 0, 7); g.fill(); }, "screen");   // ánh lửa hắt từ dưới trái
    });
    ink(1.6, chest);
    trimBand(64, 236, 192, 236, 9);                                       // viền ngực
    fill(rad(132, 212, 1, 16, [[0, "#fff4c0"], [0.35, "#e2b240"], [0.8, "#8a5c10"], [1, "#5a3a08"]]), () => g.arc(132, 212, 14, 0, 7)); ink(1.4);   // hộ tâm kính
    fill("rgba(255,255,255,0.75)", () => g.ellipse(127, 207, 4, 2.5, -0.5, 0, 7));
  } else if (K.armor === "leather") {
    const vest = () => { g.moveTo(70, 168); g.bezierCurveTo(100, 160, 156, 160, 186, 168); g.lineTo(196, 256); g.lineTo(58, 256); g.closePath(); };
    fill(lin(60, 160, 200, 256, [[0, tone(S.leather, 1.3)], [1, tone(S.leather, 0.55)]]), vest);
    clip(vest, () => {
      for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "255,220,180"},${rnd() * 0.08})`; g.fillRect(50 + rnd() * 150, 160 + rnd() * 96, 2, 2); }
      g.strokeStyle = "rgba(240,215,170,0.6)"; g.setLineDash([4, 3]); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(76, 174); g.bezierCurveTo(100, 166, 156, 166, 180, 174); g.stroke(); g.setLineDash([]);
    });
    ink(1.6, vest);
    if (L.quiver) { g.strokeStyle = tone(S.leather, 0.6); g.lineWidth = 9; g.beginPath(); g.moveTo(186, 176); g.lineTo(84, 256); g.stroke(); fill(gold3(140, 210, 150, 222), () => g.roundRect(136, 208, 14, 12, 2)); }   // dây đeo ống tên
  }
  // giáp vai: các lớp vảy rủ cong theo vai, lớp dưới loe rộng, mép dưới viền vàng
  if (armored) {
    const big = K.armor === "heavy" ? 1.15 : 1;
    for (const [cx, cy, sc, dir] of [[52, 192, 1 * big, -1], [204, 190, 0.86 * big, 1]]) {
      const n = K.armor === "heavy" ? 3 : 2;
      for (let k = n - 1; k >= 0; k--) {
        const y = cy - 18 * sc + k * 15 * sc, w = (34 + k * 5) * sc;
        const lame = () => { g.moveTo(cx - w, y + 12 * sc); g.quadraticCurveTo(cx - dir * 6, y - 14 * sc, cx + w, y + 10 * sc); g.lineTo(cx + w + 2, y + 26 * sc); g.quadraticCurveTo(cx - dir * 6, y + 6 * sc, cx - w - 2, y + 28 * sc); g.closePath(); };
        clip(lame, () => plates(cx - w - 4, y - 14 * sc, cx + w + 4, y + 30 * sc, 8 * sc, 14 * sc));
        form(lame, cx - 8, y - 4, w * 1.4);
        ink(1.4, lame);
        if (k === n - 1) { g.strokeStyle = gold3(cx - w, 0, cx + w, 0); g.lineWidth = 4; path(() => { g.moveTo(cx - w - 2, y + 28 * sc); g.quadraticCurveTo(cx - dir * 6, y + 6 * sc, cx + w + 2, y + 26 * sc); }); g.stroke(); }
      }
      g.strokeStyle = "rgba(220,235,248,0.7)"; g.lineWidth = 2; path(() => { const y = cy - 18 * sc, w = 34 * sc; g.moveTo(cx - w + 4, y + 9 * sc); g.quadraticCurveTo(cx - dir * 6, y - 12 * sc, cx + w - 4, y + 7 * sc); }); g.stroke();   // ánh trời mép vai
    }
  }
  light(torso, 0.8);

  // ===== 4. cổ áo giao lĩnh: áo trong trắng ôm cổ, vạt trái đè chéo sang nách phải =====
  g.strokeStyle = lin(100, 0, 156, 0, [[0, "#f6f0e2"], [1, "#b8b0a0"]]); g.lineWidth = 10;
  path(() => { g.moveTo(98, 160); g.quadraticCurveTo(126, 180, 154, 160); }); g.stroke();
  const lapC = K.robe === "peasant" ? null : 1;
  if (lapC) { trimBand(112, 162, 132, 186, 11); trimBand(156, 160, 84, 232, 13); }
  else { g.strokeStyle = tone(0x5a4632, 1); g.lineWidth = 11; path(() => { g.moveTo(112, 162); g.lineTo(132, 186); g.moveTo(156, 160); g.lineTo(84, 232); }); g.stroke(); }
  fill(rad(130, 164, 4, 40, [[0, "rgba(30,14,6,0.42)"], [1, "rgba(30,14,6,0)"]]), () => g.ellipse(130, 166, 40, 16, 0, 0, 7));   // bóng đầu đổ xuống cổ áo

  // ===== 5. vè gáy mũ sắt (sau cổ, trước vai) =====
  const iron = K.helmet === "iron";
  if (iron) {
    const guard = () => { g.moveTo(84, 82); g.bezierCurveTo(78, 110, 74, 140, 70, 162); g.bezierCurveTo(92, 170, 112, 168, 120, 160); g.lineTo(112, 90); g.closePath(); };
    clip(guard, () => plates(66, 80, 124, 172, 8, 15)); form(guard, 84, 96, 80); ink(1.5, guard);
    g.strokeStyle = gold3(70, 160, 120, 166); g.lineWidth = 3.5; path(() => { g.moveTo(70, 162); g.bezierCurveTo(92, 170, 112, 168, 120, 160); }); g.stroke();
  }

  // ===== 6. cổ + mặt =====
  const sk = L.skin;
  fill(lin(100, 0, 150, 0, [[0, tone(sk, 0.9)], [1, tone(sk, 0.62)]]), () => { g.moveTo(108, 130); g.bezierCurveTo(108, 146, 104, 158, 102, 166); g.quadraticCurveTo(126, 178, 150, 164); g.bezierCurveTo(146, 154, 146, 142, 146, 130); g.closePath(); });
  fill("rgba(70,30,20,0.35)", () => { g.moveTo(108, 138); g.quadraticCurveTo(128, 156, 146, 136); g.lineTo(146, 146); g.quadraticCurveTo(128, 162, 108, 148); g.closePath(); });   // bóng cằm đổ xuống cổ
  if (!iron) {                                                            // tai (mũ sắt thì vè má che)
    fill(lin(84, 96, 98, 118, [[0, tone(sk, 1)], [1, tone(sk, 0.7)]]), () => g.ellipse(91, 106, 7, 12, 0.15, 0, 7)); ink(1.3);
    g.strokeStyle = tone(sk, 0.55); g.lineWidth = 1.5; path(() => { g.moveTo(93, 98); g.quadraticCurveTo(88, 106, 93, 114); }); g.stroke();
  }
  const j = L.jaw ?? 0, c = L.chin ?? 0;
  const face = () => {
    g.moveTo(100, 64); g.bezierCurveTo(91, 76, 89, 98, 93 - j * 2, 114); g.bezierCurveTo(97 - j * 4, 132 + c, 110 - j * 3, 146 + c, 127, 149 + c);
    g.bezierCurveTo(140 + j * 3, 149 + c, 148 + j * 3, 141 + c, 151 + j * 2, 129); g.bezierCurveTo(154, 119, 157, 111, 155, 100); g.bezierCurveTo(156, 82, 150, 68, 138, 61); g.bezierCurveTo(125, 56, 110, 58, 100, 64); g.closePath();
  };
  fill(tone(sk, 1), face);
  clip(face, () => {
    g.fillStyle = rad(112, 92, 4, 70, [[0, "rgba(255,240,222,0.35)"], [1, "rgba(255,240,222,0)"]]); g.fillRect(0, 0, 256, 256);
    g.fillStyle = lin(136, 0, 158, 0, [[0, "rgba(90,40,26,0)"], [1, "rgba(90,40,26,0.42)"]]); g.fillRect(0, 0, 256, 256);          // má xa tối
    g.fillStyle = lin(0, 124, 0, 152, [[0, "rgba(90,40,26,0)"], [1, "rgba(90,40,26,0.3)"]]); g.fillRect(0, 0, 256, 256);            // dưới hàm
    g.fillStyle = rad(106, 120, 1, 14, [[0, "rgba(214,100,84,0.28)"], [1, "rgba(214,100,84,0)"]]); g.fillRect(0, 0, 256, 256);   // má hồng
    g.fillStyle = rad(150, 118, 1, 9, [[0, "rgba(214,100,84,0.2)"], [1, "rgba(214,100,84,0)"]]); g.fillRect(0, 0, 256, 256);
    g.fillStyle = "rgba(120,170,220,0.18)"; g.fillRect(152, 60, 8, 90);   // ánh trời viền mép
    g.fillStyle = "rgba(90,40,26,0.25)"; g.beginPath(); g.ellipse(124, 92, 24, 5, 0, 0, 7); g.fill();   // bóng dưới gờ mày
    for (const [x, y, r, a] of [[115, 100, 15, 0.2], [145, 100, 11, 0.26]]) { g.fillStyle = rad(x, y, 2, r, [[0, `rgba(90,40,26,${a})`], [1, "rgba(90,40,26,0)"]]); g.fillRect(0, 0, 256, 256); }   // hốc mắt
    g.fillStyle = rad(106, 111, 1, 13, [[0, "rgba(255,238,220,0.32)"], [1, "rgba(255,238,220,0)"]]); g.fillRect(0, 0, 256, 256);   // gò má sáng
    g.fillStyle = rad(96, 86, 1, 14, [[0, "rgba(90,40,26,0.18)"], [1, "rgba(90,40,26,0)"]]); g.fillRect(0, 0, 256, 256);          // thái dương
    g.fillStyle = rad(130 + j, 143 + c, 1, 10, [[0, "rgba(255,238,220,0.22)"], [1, "rgba(255,238,220,0)"]]); g.fillRect(0, 0, 256, 256);   // cằm sáng
    g.save(); g.beginPath(); g.rect(142, 0, 40, 256); g.clip(); g.strokeStyle = "rgba(175,205,235,0.45)"; g.lineWidth = 5; path(face); g.stroke(); g.restore();   // ánh trời viền mép
  });
  ink(1.3, face);
  // mắt: gần (trái) to, xa (phải) hẹp; mí trên đậm, tròng nâu sẫm có đốm sáng
  const eye = (cx, cy, w, k) => {
    const sh = () => { g.moveTo(cx - w / 2, cy + 0.5); g.quadraticCurveTo(cx - w * 0.05, cy - w * 0.3, cx + w / 2, cy - 1.2); g.quadraticCurveTo(cx + w * 0.05, cy + w * 0.2, cx - w / 2, cy + 0.5); };
    fill("#efe6dc", sh);
    clip(sh, () => {
      fill(rad(cx + w * 0.1, cy - 1, 0.5, w * 0.22, [[0, "#6a4024"], [0.7, "#2a170c"], [1, "#120a06"]]), () => g.arc(cx + w * 0.1, cy - 0.8, w * 0.22, 0, 7));
      fill("#050302", () => g.arc(cx + w * 0.1, cy - 0.8, w * 0.09, 0, 7));
      g.fillStyle = "rgba(60,30,20,0.35)"; g.fillRect(cx - w, cy - w, w * 2, w * 0.62);   // bóng mí trên
    });
    fill("rgba(255,255,255,0.95)", () => g.arc(cx + w * 0.04, cy - 2.2, w * 0.06 + 0.3, 0, 7));
    g.strokeStyle = "#1a0f09"; g.lineWidth = 2.4 * k; g.lineCap = "round";
    path(() => { g.moveTo(cx - w / 2 - 1, cy + 0.6); g.quadraticCurveTo(cx - w * 0.05, cy - w * 0.32, cx + w / 2 + 1.5, cy - 1.8); }); g.stroke();
    g.strokeStyle = "rgba(110,60,40,0.45)"; g.lineWidth = 1; path(() => { g.moveTo(cx - w * 0.3, cy + w * 0.2); g.quadraticCurveTo(cx, cy + w * 0.3, cx + w * 0.35, cy + w * 0.14); }); g.stroke();
  };
  eye(115, 101, 19, 1); eye(145, 100, 13, 0.85);
  // mày: đầu trong thấp, đậm (vẻ quyết tâm); người cười thì mày cong hiền
  const brow = (x0, y0, x1, y1, th) => fill("#1c120c", () => { g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 5, x1, y1); g.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 5 + th, x0, y0 + th * 0.3); g.closePath(); });
  if (L.smile) { brow(102, 90, 124, 90, 3.5); brow(138, 90, 153, 89, 3); }
  else { brow(101, 88, 125, 93, 5); brow(137, 93, 154, 87, 4); }
  if (L.age > 0.4) { g.strokeStyle = "rgba(90,45,30,0.4)"; g.lineWidth = 1.1; for (const y of [76, 81]) { path(() => { g.moveTo(112, y); g.quadraticCurveTo(128, y - 3, 144, y); }); g.stroke(); } }   // nếp trán
  // mũi: sống mũi sáng, bóng phía xa, cánh mũi + lỗ mũi
  g.strokeStyle = "rgba(255,240,225,0.5)"; g.lineWidth = 2; path(() => { g.moveTo(131, 98); g.quadraticCurveTo(134, 108, 135, 116); }); g.stroke();
  fill("rgba(100,45,30,0.4)", () => { g.moveTo(137, 98); g.quadraticCurveTo(142, 110, 142, 118); g.lineTo(137, 119); g.quadraticCurveTo(139, 108, 135, 98); g.closePath(); });
  g.strokeStyle = "rgba(80,36,24,0.85)"; g.lineWidth = 1.6; path(() => { g.moveTo(125, 117); g.quadraticCurveTo(124, 122, 130, 122); g.quadraticCurveTo(136, 124, 142, 120); }); g.stroke();
  fill("rgba(50,20,14,0.8)", () => g.ellipse(131, 121, 2.4, 1.2, 0.2, 0, 7));
  fill("rgba(255,242,228,0.55)", () => g.ellipse(135, 114, 2.6, 1.8, 0, 0, 7));   // đầu mũi sáng
  if (L.age > 0.4) { g.strokeStyle = "rgba(90,45,30,0.4)"; g.lineWidth = 1.2; path(() => { g.moveTo(122, 118); g.quadraticCurveTo(116, 128, 118, 136); }); g.stroke(); }   // rãnh mũi má
  // miệng
  const my = 133, up = L.smile ? -3 : 1;
  fill(tone(0xb06050, 1, 0.75), () => { g.moveTo(122, my); g.quadraticCurveTo(134, my + 7, 146, my - 0.5); g.quadraticCurveTo(134, my + 2, 122, my); });   // môi dưới
  g.strokeStyle = "#5a2418"; g.lineWidth = 1.7; path(() => { g.moveTo(121, my + up); g.quadraticCurveTo(128, my - 1.5, 134, my); g.quadraticCurveTo(140, my - 1.5, 147, my - 0.5 + up); }); g.stroke();
  fill("rgba(255,235,220,0.4)", () => g.ellipse(134, my + 4, 4, 1.3, 0, 0, 7));
  // râu
  const hairC = L.age > 0.7 ? "#5a524c" : "#1e140e";
  const strands = (n, fn) => { g.strokeStyle = hairC; g.lineCap = "round"; for (let k = 0; k < n; k++) { g.lineWidth = 0.8 + rnd() * 0.8; g.globalAlpha = 0.55 + rnd() * 0.45; path(() => fn(k / (n - 1), rnd() - 0.5)); g.stroke(); } g.globalAlpha = 1; };
  if (L.beard === "mustache" || L.beard === "full" || L.beard === "long") {
    const drop = L.beard === "long" ? 26 : 8;
    strands(18, (t, j) => { const sd = t < 0.5 ? -1 : 1, u = Math.abs(t - 0.5) * 2; g.moveTo(134 + sd * 2, 126 + j); g.quadraticCurveTo(134 + sd * (6 + u * 6), 127 + j, 134 + sd * (12 + u * 2), 130 + drop * (0.4 + u * 0.6) + j * 2); });
  }
  if (L.beard === "full") strands(60, (t, j) => { const x = 100 + t * 50, y = 120 + Math.sin(t * Math.PI) * 28 + j * 4; g.moveTo(x, y); g.lineTo(x + j * 2, y + 5 + rnd() * 4); });
  if (L.beard === "long" || L.beard === "goatee") strands(L.beard === "long" ? 22 : 14, (t, j) => { const x = 124 + t * 14; g.moveTo(x, 142); g.quadraticCurveTo(x + j * 4, 152, 130 + t * 4 + j * 2, (L.beard === "long" ? 170 : 158) + j * 4); });

  // ===== 7. tóc + mũ =====
  const hair = (fn) => { fill(lin(90, 50, 150, 100, [[0, "#3a2818"], [1, "#0e0806"]]), fn); clip(fn, () => strands(60, (t, j) => { const x = 92 + t * 64; g.moveTo(x, 54 + j * 6); g.quadraticCurveTo(x - 4, 70, x - 6 + j * 4, 84); })); };
  if (iron) {
    fill("#1e140e", () => { g.moveTo(96, 74); g.lineTo(100, 96); g.lineTo(104, 76); g.closePath(); });   // tóc mai
    // vè má gần: vảy rủ ôm má, che tai
    const cheek = () => { g.moveTo(86, 82); g.bezierCurveTo(84, 104, 88, 122, 96, 132); g.lineTo(108, 128); g.bezierCurveTo(104, 112, 104, 96, 106, 84); g.closePath(); };
    clip(cheek, () => plates(82, 80, 110, 136, 7, 14)); form(cheek, 92, 90, 50); ink(1.4, cheek);
    const cheekF = () => { g.moveTo(154, 84); g.bezierCurveTo(160, 100, 160, 114, 154, 124); g.lineTo(150, 120); g.bezierCurveTo(154, 108, 152, 96, 148, 86); g.closePath(); };
    clip(cheekF, () => plates(144, 80, 164, 128, 6, 12)); form(cheekF, 146, 90, 40); ink(1.2, cheekF);
    // chóp mũ sắt: ánh trời xanh trên trái, tối dưới phải
    const dome = () => { g.moveTo(82, 84); g.bezierCurveTo(80, 42, 116, 28, 128, 28); g.bezierCurveTo(146, 28, 170, 44, 168, 84); g.closePath(); };
    fill(lin(84, 30, 166, 90, [[0, css([196, 210, 226])], [0.25, css([140, 162, 186])], [0.6, css(metal.map((v) => v * 0.62))], [1, css(metal.map((v) => v * 0.22))]]), dome);
    clip(dome, () => {
      g.fillStyle = rad(108, 48, 1, 12, [[0, "rgba(255,255,255,0.8)"], [1, "rgba(255,255,255,0)"]]); g.fillRect(0, 0, 256, 256);
      g.strokeStyle = "rgba(20,20,26,0.5)"; g.lineWidth = 1.2;            // đường ghép tấm + đinh tán
      for (const x of [104, 128, 152]) { path(() => { g.moveTo(128, 28); g.quadraticCurveTo(x + (x - 128) * 0.15, 50, x, 86); }); g.stroke(); for (let k = 0; k < 4; k++) fill("#d8c070", () => g.arc(128 + (x - 128) * (0.3 + k * 0.22), 40 + k * 11, 1.4, 0, 7)); }
    });
    clip(dome, () => {
      soft(2, () => { g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 4; path(() => { g.moveTo(96, 74); g.quadraticCurveTo(98, 44, 120, 34); }); g.stroke(); }, "screen");   // vệt bóng loáng sắc
      soft(7, () => { g.fillStyle = "rgba(255,150,70,0.6)"; g.beginPath(); g.ellipse(160, 82, 26, 14, 0, 0, 7); g.fill(); }, "screen");   // ánh lửa hắt mép dưới
    });
    ink(1.7, dome);
    const brim = () => { g.moveTo(80, 82); g.quadraticCurveTo(124, 72, 170, 80); g.lineTo(170, 92); g.quadraticCurveTo(124, 84, 80, 94); g.closePath(); };
    fill(gold3(80, 74, 80, 94), brim);
    clip(brim, () => {                                                    // hoa 4 cánh đỏ nhụy vàng chạy quanh vành
      for (let x = 88; x < 170; x += 12) {
        const y = 87 - Math.sin((x - 80) / 90 * Math.PI) * 4;
        g.fillStyle = "rgba(120,30,20,0.8)"; g.beginPath(); for (let k = 0; k < 4; k++) { const q = k * Math.PI / 2; g.ellipse(x + Math.cos(q) * 2, y + Math.sin(q) * 2, 1.7, 1.2, q, 0, 7); } g.fill();
        g.fillStyle = "#fff0b0"; g.beginPath(); g.arc(x, y, 0.9, 0, 7); g.fill();
      }
      g.fillStyle = "rgba(255,248,210,0.5)"; g.fillRect(80, 78, 92, 1.2);   // ánh mép trên
    });
    ink(1.5, brim);
    fill(gold3(120, 10, 136, 30), () => { g.moveTo(128, 6); g.lineTo(134, 28); g.lineTo(122, 28); g.closePath(); }); ink(1.2);   // chóp
    fill(gold3(118, 24, 138, 32), () => g.ellipse(128, 28, 9, 3.5, 0, 0, 7)); ink(1);
    for (let k = 0; k < 70; k++) {                                        // chùm tua đỏ: sợi toả từ chóp, rủ ra sau (trái)
      const a = rnd(), len = 30 + rnd() * 40;
      g.strokeStyle = tone(S.plume, 0.5 + a * 0.9); g.lineWidth = 1 + rnd() * 1.2;
      path(() => { g.moveTo(128, 16); g.bezierCurveTo(128 - len * 0.3, 6 - rnd() * 8, 128 - len * 0.8, 14 + rnd() * 10, 128 - len - rnd() * 10, 34 + rnd() * 34); }); g.stroke();
    }
  } else if (K.helmet === "band") {                                       // tóc búi, khăn đỏ buộc trán, 2 đuôi khăn bay ra sau
    hair(() => { g.moveTo(92, 104); g.bezierCurveTo(84, 60, 108, 46, 128, 46); g.bezierCurveTo(152, 46, 162, 66, 156, 96); g.bezierCurveTo(150, 74, 128, 66, 104, 72); g.bezierCurveTo(98, 80, 96, 92, 92, 104); g.closePath(); });
    fill(lin(110, 20, 140, 50, [[0, "#3a2818"], [1, "#0e0806"]]), () => g.ellipse(122, 38, 15, 13, -0.2, 0, 7)); ink(1.4);
    fill(tone(S.plume, 1), () => g.ellipse(122, 48, 13, 3.5, -0.1, 0, 7));
    const band = () => { g.moveTo(90, 80); g.quadraticCurveTo(124, 64, 158, 76); g.lineTo(158, 86); g.quadraticCurveTo(124, 74, 92, 92); g.closePath(); };
    fill(lin(0, 66, 0, 92, [[0, tone(S.plume, 1.3)], [1, tone(S.plume, 0.6)]]), band); ink(1.4, band);
    for (const [dy, len] of [[0, 46], [8, 38]]) { fill(tone(S.plume, 0.85), () => { g.moveTo(92, 84 + dy * 0.3); g.bezierCurveTo(74, 80 + dy, 60, 94 + dy, 92 - len, 88 + dy * 1.5); g.lineTo(92 - len + 2, 96 + dy * 1.5); g.bezierCurveTo(66, 100 + dy, 78, 92 + dy, 94, 92); g.closePath(); }); ink(1.2); }
  } else if (K.helmet === "cap") {                                        // mũ vải đen có gờ sau, 2 dải buông
    hair(() => { g.moveTo(92, 104); g.bezierCurveTo(88, 86, 92, 76, 100, 70); g.lineTo(104, 92); g.closePath(); });
    for (const dx of [0, 8]) { fill("#1a1a20", () => { g.moveTo(92 - dx, 84); g.bezierCurveTo(84 - dx, 104, 82 - dx, 124, 80 - dx, 146); g.lineTo(84 - dx, 147); g.bezierCurveTo(86 - dx, 124, 90 - dx, 104, 97 - dx, 85); g.closePath(); }); }   // 2 dải mũ buông sau gáy
    fill(lin(100, 20, 150, 90, [[0, "#3a3a44"], [1, "#08080a"]]), () => { g.moveTo(88, 86); g.bezierCurveTo(86, 46, 112, 34, 132, 36); g.bezierCurveTo(154, 38, 166, 56, 164, 84); g.quadraticCurveTo(126, 72, 88, 86); g.closePath(); }); ink(1.6);
    fill(lin(84, 10, 120, 50, [[0, "#2a2a32"], [1, "#050506"]]), () => g.roundRect(84, 14, 40, 34, [12, 12, 4, 4])); ink(1.4);   // gờ sau
    g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 2; path(() => { g.moveTo(100, 54); g.quadraticCurveTo(112, 44, 130, 42); }); g.stroke();
  } else if (K.helmet === "conical") {                                    // nón lá: bóng vành đổ lên trán, nan toả từ chóp, quai dưới cằm
    hair(() => { g.moveTo(92, 104); g.bezierCurveTo(88, 80, 100, 70, 124, 68); g.bezierCurveTo(146, 68, 158, 80, 156, 98); g.bezierCurveTo(140, 82, 110, 82, 92, 104); g.closePath(); });
    clip(face, () => { g.fillStyle = lin(0, 70, 0, 104, [[0, "rgba(60,30,18,0.5)"], [1, "rgba(60,30,18,0)"]]); g.fillRect(0, 0, 256, 256); });
    g.strokeStyle = "rgba(70,40,20,0.7)"; g.lineWidth = 1; path(() => { g.moveTo(94, 86); g.quadraticCurveTo(100, 130, 124, 150); g.moveTo(156, 86); g.quadraticCurveTo(156, 130, 132, 150); }); g.stroke();
    fill(lin(0, 80, 0, 96, [[0, "#6a5430"], [1, "#a88a58"]]), () => g.ellipse(124, 84, 112, 14, -0.04, 0, Math.PI));   // mặt dưới vành
    const cone = () => { g.moveTo(12, 86); g.lineTo(124, 18); g.lineTo(236, 78); g.ellipse(124, 84, 112, 14, -0.04, 0, Math.PI, true); g.closePath(); };
    fill(lin(30, 20, 230, 100, [[0, "#f6e6b8"], [0.5, tone(S.straw, 1)], [1, tone(S.straw, 0.55)]]), cone);
    clip(cone, () => {
      g.strokeStyle = "rgba(110,80,36,0.4)"; g.lineWidth = 0.8;
      for (let k = 0; k <= 40; k++) { path(() => { g.moveTo(124, 18); g.lineTo(12 + k * 5.6, 86 + Math.sin(k / 40 * Math.PI) * 12); }); g.stroke(); }
      g.strokeStyle = "rgba(100,70,30,0.5)"; g.lineWidth = 1.4;
      for (const t of [0.3, 0.55, 0.8]) { path(() => g.ellipse(124, 18 + 66 * t, 112 * t, 14 * t, -0.04, 0, Math.PI)); g.stroke(); }
    });
    ink(1.6, cone);
  }
  if (!iron) light(face, 0.5);

  // ===== 8. phía trước: khiên =====
  if (L.front === "shield") {
    g.save(); g.translate(64, 206); g.rotate(-0.1);
    const sh = () => g.roundRect(-58, -50, 110, 130, 6);
    fill(lin(-58, -50, 52, 80, [[0, "#b02626"], [0.6, "#7e1616"], [1, "#4a0a0a"]]), sh);
    g.strokeStyle = gold3(-58, -50, 52, 80); g.lineWidth = 9; path(() => g.roundRect(-53, -45, 100, 120, 4)); g.stroke();
    for (let x = -46; x < 46; x += 13) for (const y of [-45, 75]) fill("#f6dc8a", () => g.arc(x, y, 2.2, 0, 7));
    g.font = "bold 50px serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#3a0606"; g.fillText(S.shield ?? "勇", 0, 14); g.fillStyle = gold3(-30, -14, 30, 40); g.fillText(S.shield ?? "勇", -2, 11);
    ink(1.8, sh);
    g.restore();
  }

  // ===== 9. chiếu sáng chung cho cả người (như tranh vẽ: 1 nguồn sáng ấm trên trái, bóng xanh tím dưới phải, viền sáng 2 bên) =====
  const mask = layer(big);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  const W = 512, all = (op, style, a = 1) => { g.globalCompositeOperation = op; g.globalAlpha = a; g.fillStyle = style; g.fillRect(0, 0, W, W); };
  const r2 = (x, y, r0, r1, stops) => { const q = g.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([t, c]) => q.addColorStop(t, c)); return q; };
  all("soft-light", r2(150, 120, 10, 420, [[0, "rgba(255,214,160,1)"], [0.6, "rgba(255,190,130,0.3)"], [1, "rgba(0,0,0,0)"]]), 0.55);   // đèn ấm chính
  all("multiply", r2(470, 500, 40, 520, [[0, "rgba(46,44,92,1)"], [0.55, "rgba(120,110,150,0.6)"], [1, "rgba(255,255,255,0)"]]), 0.75);   // bóng xanh tím
  // viền sáng: dải mép = dáng người trừ chính nó dịch đi vài điểm ảnh, tô màu, nhoè, cộng sáng
  const rim = (dx, color, a, blur) => {
    const e = layer(mask), x = e.getContext("2d");
    x.globalCompositeOperation = "destination-out"; x.drawImage(mask, dx, Math.abs(dx) * 0.3);
    x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, W, W);
    g.globalCompositeOperation = "screen"; g.globalAlpha = a; g.filter = `blur(${blur}px)`; g.drawImage(e, 0, 0); g.filter = "none";
  };
  rim(-7, "rgb(150,195,255)", 0.85, 3);                                  // trời lạnh mép phải
  rim(6, "rgb(255,150,70)", 0.3, 4);                                    // lửa ấm mép trái
  g.globalCompositeOperation = "destination-in"; g.globalAlpha = 1; g.drawImage(mask, 0, 0);   // giữ đúng dáng người
  const lit = layer(big);
  // ghép: nền -> bóng người đổ lên nền -> người
  g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, W); g.drawImage(bgLayer, 0, 0);
  g.filter = "blur(14px) brightness(0)"; g.globalAlpha = 0.55; g.drawImage(mask, 18, 10); g.filter = "none"; g.globalAlpha = 1;
  g.drawImage(lit, 0, 0);
  // quầng sáng lan ở chỗ sáng (bloom): bản nhoè, đẩy tương phản để chỉ còn chỗ sáng, cộng lên
  const bl = layer(big);
  g.globalCompositeOperation = "screen"; g.globalAlpha = 0.32; g.filter = "blur(10px) brightness(0.75) contrast(2.2)"; g.drawImage(bl, 0, 0); g.filter = "none";
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  // tăng tương phản + ấm màu cả bức
  const gr = layer(big); g.clearRect(0, 0, W, W); g.filter = "contrast(1.12) saturate(1.1)"; g.drawImage(gr, 0, 0); g.filter = "none";
  g.restore();
  // đốm lửa bay (trước người): lõi sáng + quầng nhoè
  for (let k = 0; k < 18; k++) {
    const x = rnd() * 256, y = 60 + rnd() * 190, r = 0.6 + rnd() * 1.4;
    soft(2.5, () => { g.fillStyle = "rgba(255,150,50,0.8)"; g.beginPath(); g.arc(x, y, r * 2.5, 0, 7); g.fill(); }, "screen");
    g.fillStyle = "rgba(255,230,160,0.95)"; g.beginPath(); g.arc(x, y, r * 0.7, 0, 7); g.fill();
  }

  // ===== 10. hạt sơn (miếng nhiễu lát kín, hoà kiểu phủ) + khung viền vàng =====
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "overlay"; g.globalAlpha = 0.16; g.fillStyle = g.createPattern(grain(), "repeat"); g.fillRect(0, 0, 512, 512); g.restore();
  g.strokeStyle = "rgba(20,12,4,0.6)"; g.lineWidth = 3; g.strokeRect(10.5, 10.5, 235, 235);
  g.strokeStyle = gold3(0, 0, 256, 256); g.lineWidth = 9; g.strokeRect(4.5, 4.5, 247, 247);
  g.strokeStyle = "rgba(255,246,200,0.7)"; g.lineWidth = 1; g.strokeRect(1.5, 1.5, 253, 253);
  g.strokeStyle = "rgba(70,44,6,0.9)"; g.lineWidth = 1.2; g.strokeRect(8.5, 8.5, 239, 239);
  for (const [x, y] of [[5, 5], [251, 5], [5, 251], [251, 251]]) {        // hoa góc
    fill(gold3(x - 9, y - 9, x + 9, y + 9), () => { g.moveTo(x, y - 10); g.lineTo(x + 10, y); g.lineTo(x, y + 10); g.lineTo(x - 10, y); g.closePath(); });
    ink(1.2); fill(tone(S.plume, 1), () => g.arc(x, y, 3, 0, 7));
  }
  const cv = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }), out = cv.getContext("2d");
  out.imageSmoothingQuality = "high"; out.drawImage(big, 0, 0, 256, 256);
  return cv;
}
