// Lính cho map chiến thuật, vẽ cả đám: lính cùng bộ (loại, tộc, vũ khí, khiên) dùng chung 1 khối hình, card đồ hoạ vẽ hàng loạt
// (1-2 lệnh vẽ cho cả lô), mỗi lính tự uốn theo bộ xương riêng; gần ~2.300-3.600 tam giác, xa hơn LOD_DIST bản nhẹ.
//   scene.add(crowd.group);  mỗi khung hình: crowd.update(camera) rồi renderer.render(...)
// Khung xương cùng cách đặt tên khớp với characters.js (body, head, arms[{sh, el, hand}], legs[{hp, kn, ft}], legLen, setPose, update)
// nên units / combat / gather / weapons dùng như người thường. Chi tiết nhỏ (vảy giáp, mặt, huy hiệu khiên) vẽ trên 1 ảnh dán chung.
//   const p = makeSoldier({ kind: "spearman", style: "kingdom", seed: 3 });
//   p.userData.setPose("stand" | "walk" | "aim" | "ride" | "sit" | "sitLow" | "wave");  p.userData.update(dt, t)
//   p.userData.equip("spear" | "sword" | "bow" | "rifle" | "staff")  · p.userData.equipShield()   (weapons.js equip() gọi sang đây)
//   STYLES[tộc]: màu áo, giáp, chùm tua...  KITS[loại lính]: giáp gì, mũ gì, vũ khí, khiên, áo choàng, ống tên
// Quy ước như characters.js: mét, mặt hướng +x, bên phải +z, gốc ở giữa hông.
import { THREE } from "./core.js";
import { outdoorEnv } from "../vq/lib3d/envsky.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HOLD, WEAPONS as WEAPON_SPEC } from "../vq/lib3d/weapons.js";
import { skinMeshData } from "./anatomy.js";

// ---------- Kiểu theo tộc ----------
export const STYLES = {
  // Vương quốc cổ trang: chiến bào xanh, giáp vảy sắt viền vàng, chùm tua đỏ trên mũ, khiên đỏ chữ "勇"
  kingdom: { robe: 0x2a5db0, trim: 0xd4a52a, armor: 0x9aa0a8, leather: 0x6b4226, pants: 0x2a2a30, boots: 0x1d1b1a, plume: 0xc8102e, sash: 0xc8102e, peasant: 0x8a6a48, straw: 0xd9c08a, shield: "勇" },
  // Hắc kỵ sĩ: sắt đen ánh xanh, viền đỏ thẫm, áo giáp lưới sẫm, áo choàng đỏ máu
  dark: { suit: 0x6a6258, hair: 0x1e1410, robe: 0x4a4c52, trim: 0x8a1a1a, armor: 0x5c626c, leather: 0x2a1e18, pants: 0x34363c, boots: 0x5c626c, plume: 0x4a0c0c, sash: 0x4a0c0c, peasant: 0x5a5048, straw: 0x8a7a5a, shield: "黑" },
};
// Bộ đồ theo loại lính: armor: "lamellar" (giáp vảy) | "heavy" (giáp vảy + giáp vai to) | "leather" | null;
// helmet: "iron" (mũ sắt chùm tua) | "band" (khăn buộc đầu, búi tóc) | "cap" (mũ vải đen) | "conical" (nón lá)
export const KITS = {
  farmer:    { armor: null, helmet: "conical", robe: "peasant", skirt: 0.3 },
  spearman:  { armor: "lamellar", helmet: "iron", skirt: 0.46 },
  swordsman: { armor: "heavy", helmet: "iron", skirt: 0.46, scabbard: true },
  archer:    { armor: "leather", helmet: "band", skirt: 0.42, quiver: true },
  ranger:    { armor: "leather", helmet: "cap", skirt: 0.42, quiver: true },
  cavalry:   { armor: "lamellar", helmet: "iron", skirt: 0.36, cape: true },
  // hắc kỵ sĩ: lắp từ kho mảnh GEAR (parts), cao hơn lính thường
  darkknight: {
    armor: "plate", skirt: 0.4, scale: 1.12,
    parts: ["ao-luoi", "giap-nguc", "dai-giap", "co-giap", "vay-luoi", "vat-giap", "ao-choang", "mu-kin", "vuong-mien-gai",
      "tay-luoi", "giap-bap-tay", "vai-gai", "khuyu-canh", "giap-cang-tay", "gang-sat", "chan-luoi", "giap-dui", "goi-canh", "ong-chan", "giay-sat"],
  },
  // thân gốc nữ (để lắp đồ): đồ lưới bó + tóc
  nu: { body: "f", parts: ["than-nu", "dau-nu", "toc-ngan"] },
  nuTocDai: { body: "f", parts: ["than-nu", "dau-nu", "toc-dai"] },
  // nữ hắc kỵ sĩ: giáp lá đen viền đỏ, áo đỏ sẫm, áo choàng xám than
  nuHacKySi: {
    body: "f", armor: "plate", shape: { neck: 0.62 }, colors: { armor: 0x26282e, trim: 0x8c1418, suit: 0x3a1418, sleeve: 0x5e1418, cloth: 0x7a1216, plume: 0x2c2e33, cape: 0x5c5c62 },
    parts: ["than-nu", "mu-nu", "co-cao", "giap-nguc-nu", "vai-la", "giap-tay-nu", "gang-vuot", "dai-la", "vat-do", "ung-cao", "ao-choang-rach"],
  },
};
const SKINS = [0xe8b896, 0xdca582, 0xc98f6c, 0xf0c8a8];
// ---------- Ảnh dán chung 1024 x 768 + ảnh độ sần (normal map) tạo từ ảnh độ cao ----------
// Mỗi vùng là 1 hình chữ nhật trên ảnh [x, y, rộng, cao, độ sần]; mảnh nào gắn vùng nào thì toạ độ ảnh dán (uv) của mảnh trải hết vùng đó.
// Ống / vỏ tròn xoay: u chạy vòng quanh, u = 0.25 là phía trước (+x); quả cầu (đầu): u = 0.5 là phía trước.
const AW = 1024, AH = 1280;
const REGION = {
  plain:   [0, 0, 256, 256, 1.2],      // trơn, lấm tấm (gỗ, da tay, sắt trơn)
  plate:   [256, 0, 256, 256, 5],      // giáp vảy: miếng sắt vát cạnh, xếp chồng, dây buộc
  cloth:   [512, 0, 256, 256, 2.5],    // vải: nếp dọc, thớ dệt
  face:    [768, 0, 256, 256, 0.6],    // mặt: mắt, mày, môi, tóc có sợi
  shield:  [0, 256, 256, 256, 2],      // khiên: sơn son, viền vàng đinh tán, chữ
  straw:   [256, 256, 256, 256, 2],    // nón lá: nan tre
  belt:    [512, 256, 512, 128, 2.5],  // đai lưng da có khoá đồng (màu vẽ sẵn, mảnh dùng màu trắng)
  leather: [512, 384, 512, 128, 2],    // da: ủng, bao cổ tay, ống tên
  trim:    [0, 512, 1024, 128, 3],     // viền hoa văn mây (vàng): gấu áo, viền ngực, vành mũ, viền vai
  dplate:  [0, 640, 512, 384, 2.5],    // giáp tấm: mép cuộn, rãnh chạm hoa văn gai, đinh tán, gờ giữa, vết xước
  dtrim:   [512, 640, 512, 128, 3],    // viền giáp tấm: dải chạm hình thoi
  mail:    [512, 768, 512, 256, 4],    // giáp lưới: vòng sắt nhỏ đan
  face2:   [0, 1024, 256, 256, 0.6],   // mặt nữ: mày mảnh, mi dài, môi đầy, đầu trọc (tóc là mảnh riêng)
  hair:    [256, 1024, 256, 256, 3],   // tóc: sợi dọc, dải bóng
};
let atlas = null;
function getAtlas(shieldText = "勇") {
  if (atlas) return atlas;
  const mk = () => Object.assign(document.createElement("canvas"), { width: AW, height: AH });
  const c = mk(), g = c.getContext("2d"), hc = mk(), h = hc.getContext("2d");
  let s = 12345;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // vẽ trong 1 vùng (gốc toạ độ ở góc trên trái vùng, cắt mép)
  const reg = (ctx, name, draw) => { const [x, y, w, hh] = REGION[name]; ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, w, hh); ctx.clip(); draw(w, hh); ctx.restore(); };
  // tô từng điểm ảnh theo hàm độ sáng (0..1) hoặc [r, g, b]
  const pix = (name, fn) => {
    const [x, y, w, hh] = REGION[name], im = g.createImageData(w, hh), d = im.data;
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
      const v = fn(i, j, w, hh), k = (j * w + i) * 4;
      if (typeof v === "number") d[k] = d[k + 1] = d[k + 2] = v * 255; else [d[k], d[k + 1], d[k + 2]] = v.map((q) => q * 255);
      d[k + 3] = 255;
    }
    g.putImageData(im, x, y);
  };
  const TAU = Math.PI * 2, wave = (x, w, n, p) => Math.sin(TAU * (n * x / w + p));   // n nguyên -> nối liền khi chạy vòng quanh

  // ----- trơn -----
  pix("plain", () => 0.93 + rnd() * 0.07);
  // ----- vải: nếp dọc lượn nhẹ theo chiều cao, thớ dệt chéo, sợi ngang -----
  const ph = [rnd(), rnd(), rnd(), rnd()];
  pix("cloth", (i, j, w, hh) => {
    const y = j / hh, fold = 0.5 * wave(i, w, 3, ph[0] + 0.08 * Math.sin(TAU * y)) + 0.3 * wave(i, w, 7, ph[1] + 0.05 * Math.sin(TAU * y * 2 + 1)) + 0.2 * wave(i, w, 13, ph[2]);
    const weave = ((i + j) % 4 < 2 ? 0.02 : -0.02) + (j % 3 === 0 ? -0.025 : 0);
    return Math.min(1, 0.88 + fold * 0.09 + weave + (rnd() - 0.5) * 0.04);
  });
  // ----- da: lốm đốm, vết xước -----
  const ph2 = [rnd(), rnd()];
  pix("leather", (i, j, w, hh) => Math.min(1, 0.84 + 0.05 * wave(i, w, 5, ph2[0] + j / hh * 0.7) * wave(j, hh, 2, ph2[1]) + (rnd() - 0.5) * 0.1));
  reg(g, "leather", (w, hh) => {
    for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(255,255,255,${0.1 + rnd() * 0.12})`; g.lineWidth = 0.8; const x = rnd() * w, y = rnd() * hh; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 30, y + (rnd() - 0.5) * 10); g.stroke(); }
    g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, 0, w, 6); g.fillRect(0, hh - 6, w, 6);   // mép tối
  });

  // ----- giáp vảy: 10 hàng x 24 cột, hàng dưới vẽ trước, miếng hàng trên chờm xuống che đầu miếng hàng dưới -----
  const lamellar = (ctx, height) => reg(ctx, "plate", (w, hh) => {
    s = 777;
    const R = 10, C = 24, rh = hh / R, cw = w / C;
    ctx.fillStyle = height ? "#000" : "#3c3c3c"; ctx.fillRect(0, 0, w, hh);
    for (let r = R - 1; r >= 0; r--) {
      for (let k = -1; k <= C; k++) {
        const x = k * cw + (r % 2 ? cw / 2 : 0) + 0.7, y = r * rh, pw = cw - 1.4, ph = rh * 1.28, b = 0.8 + rnd() * 0.2;
        const grd = ctx.createLinearGradient(0, y, 0, y + ph);
        const L = (v) => (height ? `rgb(${v * 255},${v * 255},${v * 255})` : `rgb(${v * 240 * b},${v * 242 * b},${v * 246 * b})`);
        if (height) { grd.addColorStop(0, L(0.25)); grd.addColorStop(0.85, L(0.8)); grd.addColorStop(1, L(0.55)); }
        else { grd.addColorStop(0, L(0.62)); grd.addColorStop(0.55, L(1)); grd.addColorStop(0.88, L(0.86)); grd.addColorStop(1, L(0.5)); }
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.roundRect(x, y, pw, ph, [1, 1, pw * 0.45, pw * 0.45]); ctx.fill();
        if (height) continue;
        ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(x, y, 1, ph * 0.85);          // cạnh vát sáng
        ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(x + pw - 1, y, 1, ph * 0.85);         // cạnh khuất tối
        ctx.fillStyle = "#222"; ctx.fillRect(x + pw / 2 - 0.8, y + rh * 0.62, 1.6, 1.6);      // lỗ xỏ dây
        if (rnd() < 0.18) { ctx.fillStyle = `rgba(110,62,30,${0.15 + rnd() * 0.2})`; ctx.beginPath(); ctx.ellipse(x + pw * rnd(), y + ph * (0.6 + rnd() * 0.3), 1.5 + rnd() * 2.5, 1 + rnd() * 2, 0, 0, TAU); ctx.fill(); }   // gỉ
      }
      // dây buộc ngang hàng (sau đó hàng trên che bớt phần đầu)
      const cy = r * rh + rh * 0.42;
      ctx.fillStyle = height ? "#d0d0d0" : "#6b2a22"; ctx.fillRect(0, cy - 1.2, w, 2.4);
      if (!height) for (let k = 0; k < C * 2; k++) { ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(k * cw / 2 + (r % 2 ? cw / 4 : 0), cy - 1.2, 1, 2.4); }
    }
  });
  lamellar(g, false);

  // ----- mặt: tóc có sợi, mắt (lòng trắng, con ngươi, mí), mày, mũi, môi, má -----
  reg(g, "face", (w, hh) => {
    const cx = w / 2;
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, hh);
    for (const sd of [-1, 1]) { const rg = g.createRadialGradient(cx + sd * 24, hh * 0.58, 1, cx + sd * 24, hh * 0.58, 20); rg.addColorStop(0, "rgba(220,110,95,0.22)"); rg.addColorStop(1, "rgba(220,110,95,0)"); g.fillStyle = rg; g.fillRect(0, 0, w, hh); }
    // tóc: chân tóc trước trán cao, 2 bên thái dương xuống, sau gáy dài
    const hair = (x) => { const d = Math.abs(x / w - 0.5); return hh * (d < 0.12 ? 0.33 : d < 0.2 ? 0.33 + (d - 0.12) / 0.08 * 0.17 : d < 0.26 ? 0.5 + (d - 0.2) / 0.06 * 0.14 : 0.64); };
    g.fillStyle = "#231812"; g.beginPath(); g.moveTo(0, 0);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, hair(x));
    g.lineTo(w, 0); g.fill();
    for (let k = 0; k < 500; k++) {                                       // sợi tóc
      const x = rnd() * w, y0 = rnd() * hair(x) * 0.9, len = 10 + rnd() * 30;
      g.strokeStyle = rnd() < 0.5 ? "rgba(80,58,44,0.6)" : "rgba(10,6,4,0.6)"; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + (x - cx) * 0.03, y0 + len / 2, x + (x - cx) * 0.05, Math.min(y0 + len, hair(x))); g.stroke();
    }
    for (const sd of [-1, 1]) {
      const ex = cx + sd * 16, ey = hh * 0.53;                         // thấp hơn vành mũ sắt
      // mày: đầu trong dày, đuôi xếch lên rồi hạ
      g.fillStyle = "#1c120d"; g.beginPath();
      g.moveTo(cx + sd * 6, ey - 9); g.quadraticCurveTo(cx + sd * 15, ey - 15, cx + sd * 26, ey - 12);
      g.quadraticCurveTo(cx + sd * 15, ey - 12, cx + sd * 6, ey - 6); g.fill();
      // mắt
      g.fillStyle = "#f2ebe3"; g.beginPath(); g.moveTo(ex - 7, ey); g.quadraticCurveTo(ex, ey - 4.2, ex + 7, ey - 0.6); g.quadraticCurveTo(ex, ey + 3, ex - 7, ey); g.fill();
      g.fillStyle = "#2e1d12"; g.beginPath(); g.arc(ex - sd * 0.5, ey - 0.6, 2.7, 0, TAU); g.fill();
      g.fillStyle = "#050302"; g.beginPath(); g.arc(ex - sd * 0.5, ey - 0.6, 1.2, 0, TAU); g.fill();
      g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(ex - sd * 0.5 + 0.6, ey - 2.2, 1, 1);
      g.strokeStyle = "#1a100a"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(ex - 7.5, ey + 0.3); g.quadraticCurveTo(ex, ey - 4.6, ex + 7.5, ey - 0.8); g.stroke();   // mí trên
      g.strokeStyle = "rgba(120,70,50,0.35)"; g.lineWidth = 0.8; g.beginPath(); g.moveTo(ex - 5, ey + 1.8); g.quadraticCurveTo(ex, ey + 3.4, ex + 6, ey + 0.8); g.stroke();   // bọng dưới
    }
    // mũi: bóng dưới + lỗ mũi
    g.fillStyle = "rgba(130,70,50,0.3)"; g.beginPath(); g.ellipse(cx, hh * 0.59, 7, 2.2, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(70,35,25,0.55)"; for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(cx + sd * 3, hh * 0.587, 1.4, 0.8, 0, 0, TAU); g.fill(); }
    // môi
    const my = hh * 0.65;
    g.fillStyle = "rgba(175,90,75,0.55)"; g.beginPath(); g.ellipse(cx, my + 2, 7, 2.4, 0, 0, TAU); g.fill();
    g.strokeStyle = "#6a3226"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx - 9, my + 0.5); g.quadraticCurveTo(cx - 4, my - 1, cx, my); g.quadraticCurveTo(cx + 4, my - 1, cx + 9, my + 0.5); g.stroke();
    g.fillStyle = "rgba(60,40,30,0.07)"; for (let k = 0; k < 300; k++) g.fillRect(cx - 18 + rnd() * 36, my + 4 + rnd() * 18, 1, 1);   // râu lún phún cằm
  });

  // ----- khiên: sơn son vân gỗ, viền vàng có đinh tán, vòng tròn, chữ nổi -----
  reg(g, "shield", (w, hh) => {
    g.fillStyle = "#8e1b1b"; g.fillRect(0, 0, w, hh);
    for (let k = 0; k < 60; k++) { g.strokeStyle = `rgba(40,0,0,${0.08 + rnd() * 0.12})`; g.lineWidth = 0.6 + rnd(); const x = rnd() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, hh * 0.3, x - 6, hh * 0.7, x + 2, hh); g.stroke(); }
    for (let k = 0; k < 25; k++) { g.strokeStyle = "rgba(255,200,170,0.12)"; g.lineWidth = 0.7; const x = rnd() * w, y = rnd() * hh; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 20, y + (rnd() - 0.5) * 20); g.stroke(); }   // xước
    const gold = g.createLinearGradient(0, 0, w, hh); gold.addColorStop(0, "#f2cf63"); gold.addColorStop(0.5, "#b8861f"); gold.addColorStop(1, "#e0b444");
    g.strokeStyle = gold; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, hh - 16);
    g.strokeStyle = "#5a3a08"; g.lineWidth = 1.2; g.strokeRect(16.5, 16.5, w - 33, hh - 33); g.strokeRect(1.5, 1.5, w - 3, hh - 3);
    for (let t = 20; t < w - 10; t += 26) for (const [x, y] of [[t, 8], [t, hh - 8], [8, t], [w - 8, t]]) {   // đinh tán
      g.fillStyle = "#6a4510"; g.beginPath(); g.arc(x + 0.6, y + 0.6, 3.6, 0, TAU); g.fill();
      g.fillStyle = "#f6dc8a"; g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill();
      g.fillStyle = "#fff6d6"; g.fillRect(x - 1.4, y - 1.6, 1.4, 1.4);
    }
    g.strokeStyle = gold; g.lineWidth = 7; g.beginPath(); g.arc(w / 2, hh / 2, 66, 0, TAU); g.stroke();
    g.strokeStyle = "#5a3a08"; g.lineWidth = 1; g.beginPath(); g.arc(w / 2, hh / 2, 61, 0, TAU); g.stroke();
    g.fillStyle = "#6e1010"; g.beginPath(); g.arc(w / 2, hh / 2, 60, 0, TAU); g.fill();
    g.font = "bold 92px serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#3a0606"; g.fillText(shieldText, w / 2 + 2.5, hh / 2 + 6.5);
    g.fillStyle = gold; g.fillText(shieldText, w / 2, hh / 2 + 4);
  });
  // ----- nón lá: nan toả từ chóp, vòng tre -----
  reg(g, "straw", (w, hh) => {
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, hh);
    for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(110,75,30,${0.12 + rnd() * 0.15})`; g.fillRect(x, 0, 1, hh); }
    for (let y = 14; y < hh; y += 22) { g.fillStyle = "rgba(90,60,20,0.45)"; g.fillRect(0, y, w, 2.5); g.fillStyle = "rgba(255,255,255,0.4)"; g.fillRect(0, y - 1, w, 1); }
  });
  // ----- đai lưng: da nâu, đường chỉ, đinh đồng, khoá đồng phía trước (u = 0.25) -----
  reg(g, "belt", (w, hh) => {
    g.fillStyle = "#6b4226"; g.fillRect(0, 0, w, hh);
    for (let k = 0; k < 1500; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "255,220,180"},${rnd() * 0.1})`; g.fillRect(rnd() * w, rnd() * hh, 2, 2); }
    const sh = g.createLinearGradient(0, 0, 0, hh); sh.addColorStop(0, "rgba(0,0,0,0.45)"); sh.addColorStop(0.15, "rgba(0,0,0,0)"); sh.addColorStop(0.85, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,0.45)");
    g.fillStyle = sh; g.fillRect(0, 0, w, hh);
    g.strokeStyle = "rgba(230,205,160,0.7)"; g.lineWidth = 2; g.setLineDash([7, 5]);
    for (const y of [20, hh - 20]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.setLineDash([]);
    const bronze = (x0, y0, x1, y1) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, "#f0cf70"); q.addColorStop(0.5, "#a8781c"); q.addColorStop(1, "#d8ac40"); return q; };
    for (let x = 32; x < w; x += 64) if (Math.abs(x - w * 0.25) > 60) { g.fillStyle = bronze(x - 8, 50, x + 8, 78); g.beginPath(); g.arc(x, hh / 2, 9, 0, TAU); g.fill(); g.fillStyle = "rgba(255,250,220,0.8)"; g.fillRect(x - 4, hh / 2 - 5, 3, 3); }
    const bx = w * 0.25;                                                  // khoá: bản đồng chữ nhật, viền chìm, mặt hổ cách điệu
    g.fillStyle = "rgba(0,0,0,0.5)"; g.beginPath(); g.roundRect(bx - 38, 8, 80, hh - 12, 10); g.fill();
    g.fillStyle = bronze(bx - 40, 0, bx + 40, hh); g.beginPath(); g.roundRect(bx - 40, 6, 80, hh - 12, 10); g.fill();
    g.strokeStyle = "#5a3a08"; g.lineWidth = 2; g.beginPath(); g.roundRect(bx - 32, 14, 64, hh - 28, 6); g.stroke();
    g.beginPath(); g.arc(bx, hh / 2, 20, 0, TAU); g.stroke();
    g.beginPath(); for (const sd of [-1, 1]) { g.moveTo(bx + sd * 9, hh / 2 - 6); g.arc(bx + sd * 9, hh / 2 - 6, 4, 0, TAU); } g.stroke();
    g.beginPath(); g.moveTo(bx - 10, hh / 2 + 8); g.quadraticCurveTo(bx, hh / 2 + 14, bx + 10, hh / 2 + 8); g.stroke();
  });
  // ----- viền hoa văn mây: dải dài chạy vòng, 32 cụm mây cuộn, chỉ chìm 2 mép -----
  reg(g, "trim", (w, hh) => {
    const grd = g.createLinearGradient(0, 0, 0, hh); grd.addColorStop(0, "#ffffff"); grd.addColorStop(0.5, "#e6e6e6"); grd.addColorStop(1, "#c8c8c8");
    g.fillStyle = grd; g.fillRect(0, 0, w, hh);
    g.fillStyle = "#6a6a6a"; for (const y of [10, hh - 14]) g.fillRect(0, y, w, 4);
    for (let x = 0; x < w; x += 8) { g.fillStyle = "#8a8a8a"; g.fillRect(x + 2, 2, 4, 5); g.fillRect(x + 2, hh - 7, 4, 5); }   // hạt cườm 2 mép
    const N = 32, cw = w / N, mid = hh / 2;
    const spiral = (x, y, r, dir) => {                                    // xoắn ốc vào trong, kéo giãn dọc cho khỏi bè khi dán lên dải hẹp
      for (let t = 0; t <= Math.PI * 3; t += 0.15) { const rr = r * (1 - t / (Math.PI * 3.6)), a = dir * t; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 3.2); }
    };
    g.strokeStyle = "#4e4e4e"; g.lineWidth = 2.2; g.lineCap = "round";
    for (let k = 0; k < N; k++) {
      const x = k * cw + cw / 2;
      g.beginPath(); g.moveTo(x - cw / 2, mid + 10); g.bezierCurveTo(x - cw / 4, mid + 30, x + cw / 4, mid - 30, x + cw / 2, mid - 10); g.stroke();   // sóng nối
      g.beginPath(); g.moveTo(x - cw * 0.25, mid); spiral(x - cw * 0.22, mid - 12, 7, 1); g.stroke();
      g.beginPath(); g.moveTo(x + cw * 0.25, mid); spiral(x + cw * 0.22, mid + 12, 7, -1); g.stroke();
    }
  });

  // ----- mặt nữ: da, má hồng, mày mảnh cong, mắt có mi, phấn mắt, môi đầy -----
  reg(g, "face2", (w, hh) => {
    const cx = w / 2;
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, hh);
    for (const sd of [-1, 1]) { const rg = g.createRadialGradient(cx + sd * 24, hh * 0.6, 1, cx + sd * 24, hh * 0.6, 18); rg.addColorStop(0, "rgba(225,120,110,0.12)"); rg.addColorStop(1, "rgba(225,120,110,0)"); g.fillStyle = rg; g.fillRect(0, 0, w, hh); }
    for (const sd of [-1, 1]) {
      const ex = cx + sd * 16, ey = hh * 0.53;
      const sh = g.createRadialGradient(ex, ey - 3, 1, ex, ey - 3, 11); sh.addColorStop(0, "rgba(90,60,70,0.35)"); sh.addColorStop(1, "rgba(90,60,70,0)"); g.fillStyle = sh; g.fillRect(ex - 12, ey - 14, 24, 18);   // phấn mắt
      g.strokeStyle = "#3a2418"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx + sd * 7, ey - 9); g.quadraticCurveTo(cx + sd * 16, ey - 15, cx + sd * 26, ey - 10); g.stroke();   // mày mảnh
      g.fillStyle = "#f4eee8"; g.beginPath(); g.moveTo(ex - 7, ey); g.quadraticCurveTo(ex, ey - 4.6, ex + 7, ey - 0.8); g.quadraticCurveTo(ex, ey + 3, ex - 7, ey); g.fill();
      g.fillStyle = "#4a6a5a"; g.beginPath(); g.arc(ex - sd * 0.5, ey - 0.8, 2.8, 0, TAU); g.fill();   // tròng xanh rêu
      g.fillStyle = "#050302"; g.beginPath(); g.arc(ex - sd * 0.5, ey - 0.8, 1.2, 0, TAU); g.fill();
      g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(ex - sd * 0.5 + 0.6, ey - 2.4, 1, 1);
      g.strokeStyle = "#120806"; g.lineWidth = 2; g.beginPath(); g.moveTo(ex - 7.5, ey + 0.3); g.quadraticCurveTo(ex, ey - 5, ex + 7.5, ey - 0.8); g.stroke();   // mí trên + kẻ mắt
      g.lineWidth = 0.8; for (let k = 0; k < 6; k++) { const t = k / 5, x = ex - 6 + t * 13, y = ey - 3.4 + Math.abs(t - 0.5) * 3.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + sd * (t - 0.3) * 3, y - 2.6); g.stroke(); }   // mi
      g.strokeStyle = "rgba(140,80,70,0.35)"; g.lineWidth = 0.7; g.beginPath(); g.moveTo(ex - 5, ey + 1.8); g.quadraticCurveTo(ex, ey + 3.2, ex + 6, ey + 0.8); g.stroke();
    }
    g.fillStyle = "rgba(150,85,70,0.25)"; g.beginPath(); g.ellipse(cx, hh * 0.595, 5.5, 1.8, 0, 0, TAU); g.fill();   // bóng mũi
    g.fillStyle = "rgba(90,45,35,0.45)"; for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(cx + sd * 2.6, hh * 0.59, 1.1, 0.7, 0, 0, TAU); g.fill(); }
    const my = hh * 0.655;                                                // môi: trên hình cánh cung, dưới đầy
    g.fillStyle = "#b25a5a"; g.beginPath(); g.moveTo(cx - 8, my); g.quadraticCurveTo(cx - 4, my - 3.2, cx, my - 1.4); g.quadraticCurveTo(cx + 4, my - 3.2, cx + 8, my); g.quadraticCurveTo(cx, my + 0.6, cx - 8, my); g.fill();
    g.fillStyle = "#c06a68"; g.beginPath(); g.moveTo(cx - 7.5, my + 0.3); g.quadraticCurveTo(cx, my + 5.5, cx + 7.5, my + 0.3); g.fill();
    g.strokeStyle = "#6a2c26"; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 8, my + 0.2); g.quadraticCurveTo(cx, my + 1.2, cx + 8, my + 0.2); g.stroke();
    g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(cx - 2, my + 2.2, 4, 1);
  });
  // ----- tóc: sợi dọc (v chạy từ đỉnh xuống), dải bóng ngang -----
  pix("hair", (i, j, w, hh) => Math.min(1, 0.62 + 0.18 * Math.sin(i * 0.9 + Math.sin(i * 0.13) * 3) * Math.sin(i * 0.31) + (rnd() - 0.5) * 0.12 + 0.25 * Math.exp(-(((j / hh) - 0.3) ** 2) / 0.004)));
  reg(g, "hair", (w, hh) => { for (let k = 0; k < 900; k++) { const x = rnd() * w, y = rnd() * hh; g.strokeStyle = rnd() < 0.5 ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.2)"; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 2, y + 20 + rnd() * 40); g.stroke(); } });

  // ----- giáp tấm (hắc kỵ sĩ): thép mài xước ngang, 2 mép cuộn + rãnh, dải chạm gai cuộn, hàng đinh tán, gờ giữa (u = 0.25 phía trước) -----
  const rowN = Array.from({ length: 384 }, () => (rnd() - 0.5) * 0.03);
  pix("dplate", (i, j) => 0.8 + rowN[j] + (rnd() - 0.5) * 0.015);
  reg(g, "dplate", (w, hh) => {
    for (const [y, dir] of [[0, 1], [hh, -1]]) {
      const lip = g.createLinearGradient(0, y, 0, y + dir * 12); lip.addColorStop(0, "rgba(255,255,255,0.55)"); lip.addColorStop(0.6, "rgba(255,255,255,0.1)"); lip.addColorStop(1, "rgba(0,0,0,0.5)");
      g.fillStyle = lip; g.fillRect(0, Math.min(y, y + dir * 12), w, 12);   // mép cuộn
      g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(0, y + dir * 46 - (dir < 0 ? 2 : 0), w, 2);   // rãnh trong dải chạm
      // dải chạm: dây gai cuộn, 16 cụm nối liền vòng
      g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 1.6; g.lineCap = "round";
      const N = 16, cw = w / N, my = y + dir * 29;
      for (let k = 0; k < N; k++) {
        const x = k * cw;
        g.beginPath(); g.moveTo(x, my); g.bezierCurveTo(x + cw * 0.3, my - dir * 12, x + cw * 0.7, my + dir * 12, x + cw, my); g.stroke();
        g.beginPath(); g.arc(x + cw * 0.3, my - dir * 5, 5, 0, Math.PI * 1.5); g.stroke();
        g.beginPath(); g.moveTo(x + cw * 0.62, my + dir * 4); g.lineTo(x + cw * 0.7, my + dir * 13); g.lineTo(x + cw * 0.76, my + dir * 5); g.stroke();   // gai
      }
      for (let x = 16; x < w; x += 32) {                                   // đinh tán
        const ry = y + dir * 58;
        g.fillStyle = "rgba(0,0,0,0.6)"; g.beginPath(); g.arc(x + 0.8, ry + 0.8, 4.2, 0, TAU); g.fill();
        g.fillStyle = "#e8e8e8"; g.beginPath(); g.arc(x, ry, 3.6, 0, TAU); g.fill();
        g.fillStyle = "#fff"; g.fillRect(x - 1.6, ry - 1.8, 1.5, 1.5);
      }
    }
    const rx = w * 0.25, rg = g.createLinearGradient(rx - 10, 0, rx + 10, 0);   // gờ giữa
    rg.addColorStop(0, "rgba(0,0,0,0)"); rg.addColorStop(0.4, "rgba(0,0,0,0.25)"); rg.addColorStop(0.5, "rgba(255,255,255,0.6)"); rg.addColorStop(0.6, "rgba(0,0,0,0.3)"); rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg; g.fillRect(rx - 10, 64, 20, hh - 128);
    for (let k = 0; k < 30; k++) { const x = rnd() * w, y = 70 + rnd() * (hh - 140), r = 10 + rnd() * 40, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(0,0,0,0.12)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }   // ố
    for (let k = 0; k < 160; k++) {                                      // vết xước
      const x = rnd() * w, y = rnd() * hh, a = rnd() * TAU, l = 4 + rnd() * 22;
      g.strokeStyle = rnd() < 0.6 ? `rgba(255,255,255,${0.12 + rnd() * 0.25})` : `rgba(0,0,0,${0.15 + rnd() * 0.2})`; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.4); g.stroke();
    }
  });
  // ----- viền giáp tấm: dải hình thoi chạm nổi, 2 mép rãnh -----
  reg(g, "dtrim", (w, hh) => {
    const grd = g.createLinearGradient(0, 0, 0, hh); grd.addColorStop(0, "#f4f4f4"); grd.addColorStop(0.5, "#d8d8d8"); grd.addColorStop(1, "#b0b0b0");
    g.fillStyle = grd; g.fillRect(0, 0, w, hh);
    g.fillStyle = "#505050"; for (const y of [12, hh - 16]) g.fillRect(0, y, w, 4);
    const N = 16, cw = w / N, mid = hh / 2;
    for (let k = 0; k < N; k++) {
      const x = k * cw + cw / 2;
      g.fillStyle = "#6a6a6a"; g.beginPath(); g.moveTo(x - cw * 0.4, mid); g.lineTo(x, mid - 34); g.lineTo(x + cw * 0.4, mid); g.lineTo(x, mid + 34); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(x - cw * 0.3, mid); g.lineTo(x, mid - 25); g.lineTo(x + cw * 0.3, mid); g.lineTo(x, mid + 25); g.fill();
      g.fillStyle = "#505050"; g.beginPath(); g.arc(x, mid, 5, 0, TAU); g.fill();
      g.fillStyle = "#909090"; g.beginPath(); g.arc(x + cw / 2, mid, 3, 0, TAU); g.fill();
    }
  });
  // ----- giáp lưới: vòng sắt nhỏ đan so le -----
  reg(g, "mail", (w, hh) => {
    g.fillStyle = "#2a2a2a"; g.fillRect(0, 0, w, hh);
    g.lineWidth = 1.6;
    g.lineWidth = 1.2;
    for (let r = 0; r < hh / 3.5 + 1; r++) for (let x = (r % 2) * 2.5; x < w + 5; x += 5) {
      g.strokeStyle = `rgb(${200 + rnd() * 40 | 0},${200 + rnd() * 40 | 0},${205 + rnd() * 40 | 0})`;
      g.beginPath(); g.ellipse(x, r * 3.5, 2.2, 1.8, 0, 0, TAU); g.stroke();
    }
  });

  // ----- ảnh độ cao: mặc định lấy độ sáng; giáp vảy vẽ riêng (miếng sắt chồng lên nhau) -----
  h.filter = "grayscale(1)"; h.drawImage(c, 0, 0); h.filter = "none";
  lamellar(h, true);
  const src = h.getImageData(0, 0, AW, AH).data, nm = h.createImageData(AW, AH), d = nm.data;
  for (let k = 0; k < d.length; k += 4) { d[k] = d[k + 1] = 128; d[k + 2] = d[k + 3] = 255; }
  for (const [x, y, w, hh, k] of Object.values(REGION)) for (let j = y; j < y + hh; j++) for (let i = x; i < x + w; i++) {
    const at = (ii, jj) => src[(jj * AW + ii) * 4] / 255;
    const L = at(x + (i - x - 1 + w) % w, j), R = at(x + (i - x + 1) % w, j), U = at(i, Math.max(y, j - 1)), D = at(i, Math.min(y + hh - 1, j + 1));
    const nx = -(R - L) * k, ny = (D - U) * k, inv = 1 / Math.hypot(nx, ny, 1), o = (j * AW + i) * 4;
    d[o] = (nx * inv * 0.5 + 0.5) * 255; d[o + 1] = (ny * inv * 0.5 + 0.5) * 255; d[o + 2] = (inv * 0.5 + 0.5) * 255;
  }
  h.putImageData(nm, 0, 0);
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  atlas = { map: tex(c, true), normalMap: tex(hc, false) };
  return atlas;
}
let mats = null;
const getMats = () => mats ??= [
  new THREE.MeshStandardMaterial({ ...getAtlas(), vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),   // vải, da, gỗ
  new THREE.MeshStandardMaterial({ ...getAtlas(), vertexColors: true, roughness: 0.38, metalness: 0.8, side: THREE.DoubleSide }),   // sắt, đồng (lá giáp mỏng thấy cả 2 mặt)
  new THREE.MeshStandardMaterial({ ...mailTile(), vertexColors: true, roughness: 0.45, metalness: 0.7 }),   // đồ lưới bó (ảnh lặp: uv tính theo mét)
];
// Ảnh lặp giáp lưới: 8 x 8 vòng sắt đan so le trong 1 ô (1 ô = 4 cm trên người -> vòng ~5 mm) + ảnh độ sần
function mailTile() {
  const N = 128, c = Object.assign(document.createElement("canvas"), { width: N, height: N }), g = c.getContext("2d");
  g.fillStyle = "#1c1c1c"; g.fillRect(0, 0, N, N);
  const cw = N / 8;
  for (let r = -1; r <= 16; r++) for (let k = -1; k <= 8; k++) {
    const x = k * cw + (r % 2 ? cw / 2 : 0), y = r * cw / 2;
    const grd = g.createLinearGradient(x, y - 6, x, y + 6); grd.addColorStop(0, "#f2f2f2"); grd.addColorStop(1, "#8a8a8a");
    g.strokeStyle = grd; g.lineWidth = 3.2; g.beginPath(); g.ellipse(x, y, cw * 0.42, cw * 0.32, 0, 0, Math.PI * 2); g.stroke();
  }
  const src = g.getImageData(0, 0, N, N).data, nc = Object.assign(document.createElement("canvas"), { width: N, height: N }), ng = nc.getContext("2d"), im = ng.createImageData(N, N);
  const at = (i, j) => src[(((j + N) % N) * N + ((i + N) % N)) * 4] / 255;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const nx = -(at(i + 1, j) - at(i - 1, j)) * 3, ny = (at(i, j + 1) - at(i, j - 1)) * 3, inv = 1 / Math.hypot(nx, ny, 1), o = (j * N + i) * 4;
    im.data[o] = (nx * inv * 0.5 + 0.5) * 255; im.data[o + 1] = (ny * inv * 0.5 + 0.5) * 255; im.data[o + 2] = (inv * 0.5 + 0.5) * 255; im.data[o + 3] = 255;
  }
  ng.putImageData(im, 0, 0);
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: tex(c, true), normalMap: tex(nc, false) };
}
// ---------- Hình khối (toạ độ trong khung khớp) ----------
const cyl = (r0, r1, h, y, seg = 8, open = true) => new THREE.CylinderGeometry(r1, r0, h, seg, 1, open).translate(0, y, 0);   // r0 dưới, r1 trên
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
// Vỏ tròn xoay quanh trục y theo [bán kính, y] (từ dưới lên), dẹt theo x (sâu) so với z (ngang vai)
const shell = (prof, flat = 0.72, seg = 12) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg).scale(flat, 1, 1);
// Mảnh vỏ cong (1 phần vòng): phi = 0 là +z (bên phải), PI/2 là +x (phía trước)
const arc = (prof, phi0, phiLen, seg = 6) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg, phi0, phiLen);
// Thân người: ngực đầy ra trước (cao nhất ở y 0.33), lưng phẳng hơn; giáp / áo da dùng chung để lồng khít nhau
const TORSO = [[0.15, -0.08], [0.155, 0], [0.148, 0.1], [0.172, 0.24], [0.2, 0.37], [0.205, 0.43], [0.17, 0.49], [0.1, 0.53], [0.06, 0.55]], TF = 0.72;
const chestX = (x, y) => (x > 0 ? x * (1 + 0.12 * Math.max(0, 1 - ((y - 0.33) / 0.13) ** 2)) : x * 0.94);
function torso(prof, flat = TF, seg = 16) {
  const g = shell(prof, flat, seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, chestX(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  return g;
}
// góc cạnh: tách điểm theo từng mặt tam giác -> mỗi mặt phẳng 1 hướng sáng (giáp nhiều mặt vát)
const facet = (g) => { const n = g.toNonIndexed(); n.computeVertexNormals(); return n; };
const rAt = (prof, y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { const [r0, y0] = prof[i - 1], [r1, y1] = prof[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return prof.at(-1)[0]; };
// Dải bám mặt trước thân (cổ áo giao lĩnh): đi từ [y, z] đầu đến [y, z] cuối, rộng w, nổi lên khỏi áo 7 mm
function lapel([ya, za], [yb, zb], w, n = 8) {
  const P = [], N = [], pos = [], nor = [], uv = [], ix = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = ya + (yb - ya) * t, z = za + (zb - za) * t, r = rAt(TORSO, y);
    const x = chestX(TF * Math.sqrt(Math.max(0, r * r - z * z)), y);
    const nv = new THREE.Vector3(x / (TF * TF), 0.15, z).normalize();
    P.push(new THREE.Vector3(x, y, z).addScaledVector(nv, 0.007)); N.push(nv);
  }
  const side = new THREE.Vector3(), tan = new THREE.Vector3();
  P.forEach((p, i) => {
    tan.subVectors(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]);
    side.crossVectors(tan, N[i]).normalize().multiplyScalar(w / 2);
    for (const s of [-1, 1]) { pos.push(p.x + side.x * s, p.y + side.y * s, p.z + side.z * s); nor.push(N[i].x, N[i].y, N[i].z); uv.push(i / n, s < 0 ? 0 : 1); }
    if (i < n) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  return g;
}
// Đầu: nắn quả cầu cho hẹp dần xuống quai hàm, cằm; sau gáy thu vào, đỉnh sau hơi gồ
function headGeo(r, w = 14, h = 11) {
  const g = new THREE.SphereGeometry(r, w, h), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    const ny = p.getY(i) / r, t = Math.max(0, (0.1 - ny) / 1.1);
    z *= 1 - 0.3 * t;
    x *= x > 0 ? 1 - 0.08 * t : 1 - 0.35 * t + (ny > 0 ? 0.06 * ny : 0);
    p.setXYZ(i, x, p.getY(i), z);
  }
  g.computeVertexNormals();
  return g;
}
// Giày cổ trang: mũi thon, thấp dần, hơi vểnh lên; gót tròn
function shoeGeo(w, h, d, seg = 6) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg > 2 ? 2 : 1, seg > 2 ? 2 : 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i), z = p.getZ(i);
    const t = (p.getX(i) + w / 2) / w;
    if (t > 0.5) { const k = (t - 0.5) / 0.5; z *= 1 - 0.5 * k; if (y > 0) y -= h * 0.5 * k; y += h * 0.3 * k ** 3; }
    if (t < 0.15) z *= 0.8 + t * 1.3;
    p.setXYZ(i, p.getX(i), y, z);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- Vũ khí: dựng dọc +y như weapons.js (cùng chỗ cầm, cùng HOLD) ----------
function weaponParts(kind, S, add) {
  const wood = S.leather, steel = 0xd0d6dc;
  if (kind === "spear") {
    add(cyl(0.02, 0.016, 2, 0.35, 6), { color: 0x7a5a3a });
    add(new THREE.ConeGeometry(0.038, 0.28, 4).translate(0, 1.49, 0), { color: steel, mat: 1 });
    add(cyl(0.024, 0.024, 0.05, 1.33, 6, false), { color: S.trim, mat: 1 });
    add(new THREE.ConeGeometry(0.07, 0.17, 7, 1, true).translate(0, 1.25, 0), { color: S.plume });   // tua đỏ
  } else if (kind === "sword") {                                          // đao: chuôi, chắn tay tròn, lưỡi bản to hơi cong
    add(cyl(0.02, 0.02, 0.2, 0.02, 6, false), { color: 0x3a2418 });
    add(cyl(0.055, 0.055, 0.025, 0.13, 10, false), { color: S.trim, mat: 1 });
    const b = box(0.065, 0.78, 0.012, 0, 0.53, 0), p = b.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - 0.14) / 0.78; p.setX(i, p.getX(i) + t * t * 0.06 + (p.getX(i) < 0 && t > 0.85 ? (t - 0.85) * 0.25 : 0)); }
    add(b, { color: steel, mat: 1 });
  } else if (kind === "bow") {
    const R = 0.62, A = Math.PI * 0.31;
    add(new THREE.TorusGeometry(R, 0.017, 5, 16, A * 2).rotateZ(-Math.PI / 2 - A).translate(0, R, 0), { color: 0x5a3a20 });
    add(new THREE.CylinderGeometry(0.004, 0.004, 2 * R * Math.sin(A), 3).rotateZ(Math.PI / 2).translate(0, R * (1 - Math.cos(A)), 0), { color: 0xeeeeee });
  } else if (kind === "rifle") {                                          // nỏ: thân gỗ, cánh nỏ ngang, dây
    add(box(0.05, 0.7, 0.05, 0, -0.1, 0), { color: wood });
    for (const s of [-1, 1]) add(box(0.03, 0.03, 0.3).rotateX(s * 0.35).translate(0, -0.4, s * 0.14), { color: 0x4a3020 });
    add(new THREE.CylinderGeometry(0.003, 0.003, 0.5, 3).rotateX(Math.PI / 2).translate(0, -0.33, 0), { color: 0xeeeeee });
    add(box(0.035, 0.05, 0.035, 0, -0.42, 0), { color: steel, mat: 1 });
  } else if (kind === "greatsword") {                                     // kiếm lớn hai tay: chuôi dài, chắn tay thẳng mũi vểnh, lưỡi 1,2 m mặt cắt hình thoi
    const blade = 0xa8aeb6;
    add(cyl(0.018, 0.018, 0.32, 0.06, 6, false), { color: 0x2a1a12, region: "leather", uvs: [0.3, 1] });
    add(new THREE.OctahedronGeometry(0.036, 0).scale(1, 1.3, 1).translate(0, -0.13, 0), { color: S.armor, mat: 1 });
    add(box(0.4, 0.034, 0.04, 0, 0.23, 0), { color: S.armor, region: "dtrim", mat: 1, uvs: [0.4, 1] });
    for (const sd of [-1, 1]) add(new THREE.ConeGeometry(0.022, 0.07, 4).rotateZ(-sd * Math.PI * 0.62).translate(sd * 0.22, 0.25, 0), { color: S.armor, mat: 1 });
    add(cyl(0.034, 0.034, 0.08, 0.285, 4, false).scale(1, 1, 0.34), { color: S.armor, mat: 1 });   // gót lưỡi
    add(cyl(0.036, 0.028, 1.02, 0.835, 4, false).scale(1, 1, 0.3), { color: blade, mat: 1 });
    add(new THREE.ConeGeometry(0.028, 0.16, 4).scale(1, 1, 0.3).translate(0, 1.425, 0), { color: blade, mat: 1 });
  } else if (kind === "staff") {
    add(cyl(0.022, 0.018, 1.6, 0.25, 6), { color: 0x6d4c2f });
    add(new THREE.OctahedronGeometry(0.07, 0).translate(0, 1.14, 0), { color: 0x7dffd4, mat: 1 });
  }
}

// ---------- Khung xương ----------
// Mỗi lính có bộ xương riêng (JS xoay khớp như characters.js: setPose, update; combat / gather / build xoay tay...)
// nhưng KHÔNG có mesh riêng: lính cùng loại vẽ chung 1 lần (crowd, bên dưới).
// Xương nằm trong nhóm "skel" (con của gốc người, ẩn): three.js không tự tính ma trận nhóm này mỗi khung hình
// (crowd tự tính khi cần); bàn tay .getWorldPosition() vẫn đúng.
// Dáng người (BODIES): cùng số xương, cùng tên khớp, khác vị trí khớp -> mỗi dáng 1 bộ xương mẫu riêng.
//   m: nam (lính thường) · f: nữ (vai hẹp, hông rộng hơn, tay chân ngắn hơn)
//   headY: cổ (từ hông) · shY / shZ: khớp vai · upper / fore: bắp tay / cẳng tay · hipY / hipZ: khớp háng · thigh / shin: đùi / ống chân · foot: cổ chân xuống đất
export const BODIES = {
  m: { headY: 0.59, shY: 0.47, shZ: 0.21, upper: 0.28, fore: 0.25, hipY: -0.035, hipZ: 0.095, thigh: 0.43, shin: 0.42, foot: 0.087 },
  f: { headY: 0.565, shY: 0.45, shZ: 0.185, upper: 0.262, fore: 0.232, hipY: -0.035, hipZ: 0.1, thigh: 0.42, shin: 0.405, foot: 0.08 },
};
function makeRig(D = BODIES.m) {
  const root = new THREE.Group(), skel = new THREE.Group(), bones = [];
  root.add(skel);
  const J = (parent, x, y, z) => { const b = new THREE.Bone(); b.position.set(x, y, z); parent.add(b); bones.push(b); return b; };
  const body = J(skel, 0, 0, 0), head = J(body, 0, D.headY, 0), cape = J(body, -0.13, D.shY, 0);
  const arms = [-1, 1].map((sd) => { const sh = J(body, -0.005, D.shY, sd * D.shZ), el = J(sh, 0, -D.upper, 0), hand = J(el, 0, -D.fore, 0); return { sh, el, hand }; });
  const legs = [-1, 1].map((sd) => { const hp = J(skel, 0, D.hipY, sd * D.hipZ), kn = J(hp, 0, -D.thigh, 0), ft = J(kn, 0, -D.shin, 0); return { hp, kn, ft }; });
  const wpn = J(arms[1].hand, 0, -0.05, 0), wpnL = J(arms[0].hand, 0, -0.05, 0), shield = J(arms[0].hand, 0, 0.12, -0.09);
  return { root, skel, bones, body, head, cape, arms, legs, wpn, wpnL, shield };
}
// bộ xương mẫu ở tư thế nghỉ của từng dáng: dựng khối hình + ma trận nghịch đảo tư thế nghỉ (dùng chung mọi lính cùng dáng)
const RIGS = Object.fromEntries(Object.entries(BODIES).map(([k, D]) => {
  const R = makeRig(D);
  R.root.updateMatrixWorld(true);
  R.D = D; R.bidx = new Map(R.bones.map((b, i) => [b, i]));
  R.rest = R.bones.map((b) => b.matrixWorld.clone()); R.restInv = R.rest.map((m) => m.clone().invert());
  R.parent = R.bones.map((b) => (b.parent === R.skel ? -1 : R.bidx.get(b.parent)));
  R.legLen = -D.hipY + D.thigh + D.shin + D.foot;
  return [k, R];
}));
const NB = RIGS.m.bones.length;
let RIG = RIGS.m;                                                         // bộ xương mẫu đang dựng khối hình (template đặt theo dáng của loại lính)

// ---------- Hình khối thân người: low = bản nhẹ cho tầm xa (ít cạnh, bỏ chi tiết nhỏ) ----------
// low: 0 = đủ chi tiết · 1 = nhẹ (tầm xa) · 2 = rất nhẹ (thật xa: chỉ còn dáng người, màu áo, mũ, tua, vũ khí)
function bodyParts(S, K, skin, low, on) {
  const { body, head, cape, arms, legs } = RIG, hi = !low, tiny = low === 2, q = (n) => (low ? Math.max(3, Math.round(n / (tiny ? 3 : 2))) : n);
  const lp = (prof) => (!low ? prof : prof.filter((_, i) => i === 0 || i === prof.length - 1 || (tiny ? i === prof.length >> 1 : i % 2 === 0)));   // bản nhẹ: ống thưa vòng
  const B = on(body), H = on(head), iron = S.armor, gold = S.trim, robe = K.robe === "peasant" ? S.peasant : S.robe;
  B(torso(lp(TORSO), TF, q(16)), { color: robe, region: "cloth" });
  if (!tiny) B(cyl(0.042, 0.038, 0.08, 0.565, q(8)), { color: skin });   // cổ (ngắn)
  if (hi) {                                                               // cổ áo giao lĩnh: vòng áo trong trắng, vạt trái chéo sang nách phải
    B(cyl(0.072, 0.054, 0.05, 0.54, 12).scale(0.85, 1, 1), { color: 0xe8e0cc, region: "cloth" });
    const lap = K.robe === "peasant" ? { color: 0x5a4632, region: "cloth" } : { color: gold, region: "trim", uvs: [0.22, 1] };
    B(lapel([0.535, 0.055], [0.47, 0.012], 0.034, 3), lap);
    B(lapel([0.538, -0.055], [0.29, 0.135], 0.036), lap);
  }
  // vạt áo dài quanh 2 chân: trên dính thân, xuống dưới theo đùi trái / phải
  const skirt = (r0, r1, len, top, opt) => B(shell([[r1, top - len], [(r0 + r1) / 2, top - len / 2], [r0, top]], 0.78, q(16)), { ...opt, skirt: true });
  skirt(0.165, 0.25, K.skirt + 0.06, 0.06, { color: robe, region: "cloth" });
  if (!tiny) skirt(0.25, 0.253, 0.03, 0.03 - K.skirt, { color: gold, region: "trim" });   // nẹp gấu áo (viền vàng)
  if (!tiny) B(cyl(0.172, 0.172, 0.06, 0.06, q(16)).scale(0.8, 1, 1), K.armor ? { region: "belt" } : { color: S.sash, region: "cloth" });   // thắt lưng
  if (K.armor === "lamellar" || K.armor === "heavy") {
    const AR = [[0.168, 0.06], [0.172, 0.15], [0.19, 0.25], [0.218, 0.37], [0.222, 0.43], [0.19, 0.48], [0.125, 0.515]];
    B(torso(lp(AR), 0.74, q(16)), { color: iron, region: "plate", mat: 1 });  // giáp ngực vảy
    if (hi) {
      B(torso([[0.222, 0.35], [0.225, 0.375]], 0.75), { color: gold, region: "trim", mat: 1 });   // viền ngực
      B(ball(0.035, chestX(0.2 * 0.74, 0.3) + 0.004, 0.3, 0, 0.5, 1, 1), { color: gold, mat: 1 });   // hộ tâm kính (gương đồng giữa ngực)
    }
    if (!tiny) skirt(0.172, 0.235, K.skirt * 0.62, 0.05, { color: iron, region: "plate", mat: 1 });   // váy giáp che đùi
  } else if (K.armor === "leather") {
    B(torso(lp([[0.168, 0.07], [0.172, 0.15], [0.19, 0.25], [0.216, 0.37], [0.216, 0.44], [0.182, 0.48]]), 0.74, q(16)), { color: S.leather, region: "cloth" });
  }
  if (K.cape) on(cape)(new THREE.PlaneGeometry(0.42, 0.85, 1, 4).rotateY(-Math.PI / 2).translate(-0.01, -0.42, 0), { color: S.plume, region: "cloth", flare: true });
  if (K.quiver && !tiny) {                                                // ống tên chéo sau lưng
    B(cyl(0.05, 0.045, 0.5, 0, q(7), false).rotateX(0.5).translate(-0.17, 0.3, 0.04), { color: S.leather, region: "leather" });
    if (hi) for (let k = 0; k < 4; k++) B(new THREE.ConeGeometry(0.018, 0.08, 3).rotateX(0.5).translate(-0.17, 0.55, 0.16 + (k - 1.5) * 0.015), { color: k % 2 ? 0xf1f1f1 : S.plume });
  }
  if (K.scabbard && !tiny) B(box(0.06, 0.7, 0.03).rotateZ(-1.0).rotateX(0.15).translate(-0.05, -0.1, -0.2), { color: 0x2a1a12 });

  // ----- Đầu + mũ: đầu nhỏ (dáng 7,5 đầu), quai hàm thon xuống cằm -----
  H(headGeo(0.09, low ? (tiny ? 5 : 6) : 14, low ? (tiny ? 4 : 5) : 11).scale(1, 1.15, 0.92).translate(0.008, 0.095, 0), { color: skin, region: "face" });
  if (hi) {
    H(new THREE.ConeGeometry(0.016, 0.036, 4).rotateZ(-Math.PI / 2).translate(0.097, 0.074, 0), { color: skin });   // mũi
    for (const z of [-1, 1]) H(ball(0.02, -0.004, 0.084, z * 0.082, 0.6, 1.2, 0.5, 6, 4), { color: skin });       // tai
  }
  if (K.helmet === "iron") {
    H(new THREE.SphereGeometry(0.108, q(14), q(6), 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1.04, 1.0, 0.98).translate(0.004, 0.118, 0), { color: iron, mat: 1 });
    if (!tiny) H(cyl(0.12, 0.116, 0.026, 0.12, q(14), false), { color: gold, region: "trim", mat: 1 });   // vành mũ
    // vè che gáy: vảy rủ, loe mềm ra ngoài; vè che má 2 bên ôm theo quai hàm
    if (!tiny) H(arc([[0.136, 0.0], [0.127, 0.045], [0.12, 0.085], [0.116, 0.115]], Math.PI - 0.1, Math.PI + 0.2, q(10)), { color: iron, region: "plate", mat: 1, uvs: [0.6, 0.25] });
    if (hi) {
      for (const sd of [-1, 1]) H(arc([[0.09, 0.025], [0.104, 0.065], [0.116, 0.115]], sd > 0 ? -0.05 : Math.PI - 0.85, 0.9, 4), { color: iron, region: "plate", mat: 1, uvs: [0.18, 0.3] });
      H(new THREE.ConeGeometry(0.013, 0.07, 6).translate(0, 0.255, 0), { color: gold, mat: 1 });   // chóp mũ
    }
    H(new THREE.ConeGeometry(0.068, 0.15, q(10), 1, true).translate(-0.01, 0.29, 0), { color: S.plume });   // chùm tua đỏ
  } else if (K.helmet === "band") {
    H(cyl(0.096, 0.094, 0.028, 0.14, q(14)), { color: S.plume });
    H(ball(0.036, -0.02, 0.215, 0, 1, 1, 1, q(8), q(6)), { color: 0x2a1d16 });   // búi tóc
  } else if (K.helmet === "cap") {
    H(new THREE.SphereGeometry(0.1, q(12), q(5), 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.12, 0), { color: 0x1b1b1f });
    H(box(0.07, 0.09, 0.1, -0.028, 0.22, 0), { color: 0x1b1b1f });       // mũ ô sa (gờ sau)
  } else if (K.helmet === "conical") {
    H(new THREE.ConeGeometry(0.28, 0.16, q(18), 1, true).translate(0, 0.185, 0), { color: S.straw, region: "straw" });
  }

  // ----- Tay -----
  arms.forEach(({ sh, el, hand }, i) => {
    const A = on(sh), E = on(el), side = i ? 1 : -1;
    // tay áo trên: bắp vai đầy, thon xuống khuỷu
    A(shell(lp([[0.047, -0.29], [0.052, -0.2], [0.06, -0.08], [0.062, -0.02], [0.045, 0.035], [0.01, 0.05]]), 0.92, q(10)), { color: robe, region: "cloth" });
    if ((K.armor === "lamellar" || K.armor === "heavy") && !tiny) {       // giáp vai: chỏm + các lớp vảy rủ chồng nhau, lớp dưới loe rộng hơn, mép dưới viền vàng
      const b = K.armor === "heavy" ? 1.15 : 1, phi = side > 0 ? -0.55 * Math.PI : 0.45 * Math.PI, rows = low ? 1 : K.armor === "heavy" ? 3 : 2;
      if (hi) A(new THREE.SphereGeometry(0.066 * b, 10, 3, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(1.1, 0.7, 1.05).translate(0, 0.005, side * 0.01), { color: iron, region: "plate", mat: 1, uvs: [0.4, 0.2] });
      let y = 0.02, r = 0.066 * b;
      for (let k = 0; k < rows; k++) {
        const h = (low ? 0.11 : 0.07) * b, r1 = r + 0.024;
        A(arc([[r1, y - h], [r + 0.01, y - h * 0.5], [r, y]], phi, 1.1 * Math.PI, q(9)).translate(0, 0, side * 0.012), { color: iron, region: "plate", mat: 1, uvs: [0.32, 0.26] });
        if (hi && k === rows - 1) A(arc([[r1 + 0.002, y - h], [r1 - 0.002, y - h + 0.014]], phi, 1.1 * Math.PI, 9).translate(0, 0, side * 0.012), { color: gold, region: "trim", mat: 1, uvs: [0.3, 1] });
        y -= h * 0.6; r += 0.006;
      }
    }
    if (hi) E(ball(0.047, 0, 0, 0, 1, 1, 1, 8, 5), { color: robe, region: "cloth" });   // khuỷu (khỏi hở khi gập tay)
    // tay áo dưới: thon ở giữa, loe ở cổ tay
    E(shell(lp([[0.056, -0.235], [0.047, -0.2], [0.042, -0.12], [0.047, 0]]), 0.92, q(10)), { color: robe, region: "cloth" });
    if (K.armor && !tiny) E(shell(lp([[0.052, -0.235], [0.046, -0.17], [0.05, -0.1]]), 1, q(10)), { color: S.leather, region: "leather" });   // bao cổ tay
    // bàn tay nắm: lòng bàn tay + ngón cái chéo ra trước
    const Hd = on(hand);
    Hd(ball(0.034, 0.006, -0.042, 0, 0.9, 1.25, 0.72, q(8), q(6)), { color: skin });
    if (hi) Hd(cyl(0.0105, 0.0125, 0.042, -0.021, 5, false).rotateZ(0.6).translate(0.016, -0.022, -side * 0.017), { color: skin });
  });

  // ----- Chân -----
  const shoe = K.robe === "peasant" ? 0x6a5a40 : S.boots;
  legs.forEach(({ hp, kn, ft }) => {
    on(hp)(shell(lp([[0.062, -0.43], [0.068, -0.3], [0.078, -0.12], [0.08, 0.02]]), 0.95, q(10)), { color: S.pants, region: "cloth" });
    const N = on(kn);
    if (hi) N(ball(0.06, 0, 0, 0, 1, 1, 1, 8, 5), { color: S.pants, region: "cloth" });   // gối
    if (K.robe !== "peasant") {
      if (hi) N(shell([[0.046, -0.3], [0.058, -0.18], [0.066, -0.13], [0.06, 0]], 0.95, 10), { color: S.pants, region: "cloth" });   // ống quần bó, phồng trên miệng ủng
      else if (!tiny) N(cyl(0.058, 0.062, 0.2, -0.08, q(10)), { color: S.pants, region: "cloth" });
      N(shell(tiny ? [[0.05, -0.43], [0.064, 0]] : low ? [[0.05, -0.43], [0.062, -0.17], [0.074, -0.135]] : [[0.05, -0.43], [0.052, -0.35], [0.056, -0.25], [0.062, -0.17], [0.074, -0.135], [0.072, -0.125]], 0.95, q(10)), { color: S.boots, region: "leather" });   // ủng cao, miệng loe
    } else {
      N(shell(lp([[0.042, -0.41], [0.048, -0.3], [0.056, -0.12], [0.06, 0]]), 0.95, q(10)), { color: S.pants, region: "cloth" });   // quần xắn
      if (hi) N(cyl(0.04, 0.042, 0.08, -0.38, 8), { color: skin });       // cổ chân
    }
    on(ft)(shoeGeo(0.23, 0.07, 0.095, low ? 2 : 6).translate(0.055, -0.052, 0), { color: shoe, region: K.robe === "peasant" ? "plain" : "leather" });
  });
}


// ---------- Kho mảnh giáp lắp ghép (GEAR) ----------
// Mỗi mảnh là 1 hàm dựng hình gắn vào xương (đủ 3 mức: c.low 0 gần · 1 xa · 2 rất xa); bộ đồ của loại lính = danh sách tên mảnh (KITS[..].parts).
//   GEAR["tên"] = { slot: "đầu" | "cổ" | "thân" | "hông" | "lưng" | "tay" | "chân", vi: "tên tiếng Việt", build(c) }
//   c: { S (màu tộc), K (bộ đồ), low, hi, tiny, q(số cạnh), lp(lược điểm), on(xương), B (thân), H (đầu), P() giáp tấm, M lưới, T viền, DARK, arms(fn), legs(fn) }
// Hoa văn chạm, đinh tán, vết xước nằm trong ảnh dán (dplate, dtrim, mail).
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// nắn từng điểm của khối hình rồi tính lại pháp tuyến
function warp(g, f) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { f(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}
// mũ kín: phía trước dồn thành sống mũi nhọn, cằm thu hẹp, sau gáy hơi bẹt
const HELM_PROF = [[0.118, -0.1], [0.11, -0.07], [0.103, -0.03], [0.102, 0.0], [0.109, 0.04], [0.113, 0.09], [0.112, 0.14], [0.101, 0.185], [0.08, 0.218], [0.047, 0.24], [0.004, 0.248]];
const helmWarp = (v) => {
  if (v.x > 0) v.x += 0.026 * Math.max(0, 1 - Math.abs(v.z) / 0.075) * smooth01(-0.06, 0.02, v.y) * (1 - smooth01(0.17, 0.235, v.y));
  if (v.y < 0.05) v.z *= 1 - 0.06 * smooth01(0.05, -0.02, v.y);
  if (v.x < 0) v.x *= 0.95;
  v.x = v.x * 1.04 + 0.008; v.z *= 0.94;
};
// giáp ngực: sống giữa nổi từ bụng lên ngực
const ridgeWarp = (k, y0, y1) => (v) => { if (v.x > 0) v.x += k * Math.max(0, 1 - Math.abs(v.z) / 0.09) * smooth01(y0, y0 + 0.08, v.y) * (1 - smooth01(y1 - 0.06, y1, v.y)); };
const RIDGE = ridgeWarp(0.02, 0.06, 0.5);

// chỏm tóc: nửa cầu ôm đầu xuống ngang tai, phía trước đẩy chân tóc lên khỏi trán
const hairCap = (q) => warp(new THREE.SphereGeometry(0.097, q(18), q(9), 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.99, 1.1, 0.94).translate(0.004, 0.1, 0), (v) => {
  const f = smooth01(0.02, 0.08, v.x) * Math.max(0, 1 - (v.z / 0.085) ** 2);
  v.y = Math.max(v.y, v.y + (0.155 - v.y) * f * smooth01(0.16, 0.1, v.y));
});
// ---------- Da liền (anatomy.js): các khối tròn hàn mượt thành 1 lớp da, gắn xương mềm ở khớp ----------
// Khối (prims) viết theo toạ độ gốc người lúc đứng nghỉ; bone = tên trong SDF_BONES. uvFn(p) -> [u, v, chu kỳ u] (0..1 trong ô ảnh).
const SDF_BONES = ["body", "head", "sh0", "el0", "hand0", "sh1", "el1", "hand1", "hp0", "kn0", "ft0", "hp1", "kn1", "ft1"];
const sdfBoneOf = (R, n) => (n === "body" ? R.body : n === "head" ? R.head : n[0] === "h" && n[1] === "p" ? R.legs[+n[2]].hp
  : n[0] === "k" ? R.legs[+n[2]].kn : n[0] === "f" ? R.legs[+n[2]].ft : n[0] === "s" ? R.arms[+n[2]].sh : n[0] === "e" ? R.arms[+n[2]].el : R.arms[+n[4]].hand);
function sdfPart(R, key, prims, cell, uvFn) {
  const d = skinMeshData({ key: "soldier-" + key, bones: SDF_BONES.map((name) => ({ name })), prims, cell, soft: 0.025 });
  const map = SDF_BONES.map((n) => R.bidx.get(sdfBoneOf(R, n))), T = d.idx.length;
  // bỏ chỉ số (mỗi tam giác 3 đỉnh riêng) để sửa đường nối ảnh dán chỗ u quay vòng 1 -> 0
  const pos = new Float32Array(T * 3), nrm = new Float32Array(T * 3), uv = new Float32Array(T * 2), si = new Uint16Array(T * 4), sw = new Float32Array(T * 4);
  const U = [];
  for (let t = 0; t < T; t += 3) {
    if (uvFn === "tri") {                                                // ảnh lặp: chiếu theo hướng mặt tam giác (mét / 4 cm) -> không méo
      const [a, b, c] = [0, 1, 2].map((k) => d.idx[t + k] * 3), e1 = [0, 1, 2].map((j) => d.pos[b + j] - d.pos[a + j]), e2 = [0, 1, 2].map((j) => d.pos[c + j] - d.pos[a + j]);
      const nx = Math.abs(e1[1] * e2[2] - e1[2] * e2[1]), ny = Math.abs(e1[2] * e2[0] - e1[0] * e2[2]), nz = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]);
      const [i0, i1] = nx >= ny && nx >= nz ? [2, 1] : nz >= ny ? [0, 1] : [0, 2];
      for (let k = 0; k < 3; k++) { const v = d.idx[t + k] * 3; U[k] = [d.pos[v + i0] / 0.04, d.pos[v + i1] / 0.04, 0]; }
    } else for (let k = 0; k < 3; k++) { const v = d.idx[t + k]; U[k] = uvFn([d.pos[v * 3], d.pos[v * 3 + 1], d.pos[v * 3 + 2]]); }
    const W = U[0][2];
    if (W) { const us = U.map((q) => q[0]); if (Math.max(...us) - Math.min(...us) > W / 2) U.forEach((q) => { if (q[0] < W / 2) q[0] += W; }); }
    for (let k = 0; k < 3; k++) {
      const v = d.idx[t + k], o = t + k;
      pos.set(d.pos.subarray(v * 3, v * 3 + 3), o * 3); nrm.set(d.nrm.subarray(v * 3, v * 3 + 3), o * 3);
      uv[o * 2] = U[k][0]; uv[o * 2 + 1] = U[k][1];
      for (let j = 0; j < 4; j++) { si[o * 4 + j] = map[d.si[v * 4 + j]] ?? 0; sw[o * 4 + j] = d.sw[v * 4 + j]; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  g.setIndex([...Array(T).keys()]);
  if (globalThis.SDF_LOG) console.log(`PROBE sdf ${key}: ${T / 3} tam giác`);
  return g;
}
// Khối thân nữ (toạ độ gốc người, tư thế nghỉ tay buông thẳng) theo dáng D
// part: "body" (thân + chân) | "arms" (2 tay) | "all"
// o: chỉnh dáng theo bộ đồ (K.shape): neck = hệ số cổ (giáp kín thì cổ nhỏ cho vừa cổ giáp)
function femaleBodyPrims(D, part = "all", o = {}) {
  const nk = o.neck ?? 1, P = [], z2 = (f) => [-1, 1].forEach((sd, i) => f(sd, i));
  const E = (bone, c, r, k = 0.04) => P.push({ bone, c, r, k }), C = (bone, a, b, ra, rb, k = 0.02) => P.push({ bone, a, b, ra, rb, k });
  if (part !== "arms") {
  E("body", [0, -0.02, 0], [0.1, 0.1, 0.15], 0.05);                       // chậu hông
  z2((sd) => E("body", [-0.05, -0.06, sd * 0.066], [0.068, 0.082, 0.066], 0.04));   // mông
  E("body", [0.004, 0.12, 0], [0.066, 0.11, 0.09], 0.05);                 // eo (thon: dáng đồng hồ cát)
  E("body", [0, 0.29, 0], [0.098, 0.14, 0.124], 0.05);                    // lồng ngực
  E("body", [-0.01, 0.4, 0], [0.08, 0.062, 0.138], 0.05);                 // ngực trên / vai
  z2((sd) => E("body", [0.062, 0.33, sd * 0.054], [0.048, 0.046, 0.05], 0.035));   // ngực
  z2((sd) => C("body", [-0.015, 0.47 - (1 - nk) * 0.03, sd * (0.04 * nk)], [-0.01, 0.448, sd * 0.15], 0.04, 0.036, 0.04));   // cơ thang
  C("body", [-0.01, 0.42, 0], [0, 0.535, 0], 0.046 * nk, 0.04 * nk, 0.04 * nk);          // cổ áo lưới (cổ da của đầu lồng vào trong)
  }
  const ay = D.shY, ey = ay - D.upper, wy = ey - D.fore, hy = D.hipY, ky = hy - D.thigh, fy = ky - D.shin;
  z2((sd, i) => {
    const az = sd * D.shZ;
    if (part !== "body") {                                                // tay: khối da riêng (khỏi hàn vào hông khi tay buông sát người)
    E("sh" + i, [-0.005, ay - 0.035, az * 0.96], [0.042, 0.05, 0.04], 0.03);   // bờ vai
    C("sh" + i, [-0.005, ay - 0.03, az], [-0.006, ey + 0.02, az], 0.043, 0.034, 0.015);   // bắp tay
    E("el" + i, [-0.008, ey, az], [0.031, 0.034, 0.031], 0.015);            // khuỷu
    C("el" + i, [0, ey - 0.02, az], [0, wy + 0.012, az], 0.035, 0.024, 0.015);   // cẳng tay
    E("el" + i, [0.004, ey - 0.07, az], [0.037, 0.06, 0.035], 0.02);        // bụng cẳng tay
    }
    if (part === "arms") return;
    const lz = sd * D.hipZ;
    C("hp" + i, [0, hy - 0.03, lz * 0.95], [0, ky + 0.02, lz], 0.082, 0.048, 0.02);   // đùi
    E("hp" + i, [0, hy - 0.12, lz * 1.02], [0.07, 0.1, 0.064], 0.03);       // đùi ngoài
    E("kn" + i, [0.012, ky, lz], [0.043, 0.048, 0.042], 0.02);              // gối
    C("kn" + i, [0, ky - 0.02, lz], [0, fy + 0.015, lz], 0.041, 0.026, 0.015);   // ống chân
    E("kn" + i, [-0.022, ky - 0.13, lz], [0.043, 0.075, 0.04], 0.025);      // bắp chân
  });
  return P;
}
// Khối đầu nữ: hộp sọ, quai hàm, cằm, gò má, sống mũi, cánh mũi, môi, cung mày, hốc mắt, tai, cổ
function femaleHeadPrims(D) {
  const P = [], H = D.headY, c = [0.004, H + 0.1, 0], z2 = (f) => [-1, 1].forEach((sd) => f(sd));
  const E = (cc, r, k = 0.02, o = {}) => P.push({ bone: "head", c: [c[0] + cc[0], c[1] + cc[1], cc[2]], r, k, ...o });
  E([-0.008, 0.012, 0], [0.088, 0.096, 0.077], 0.03);                     // hộp sọ
  E([0.026, -0.035, 0], [0.062, 0.062, 0.057], 0.035);                    // quai hàm
  E([0.062, -0.074, 0], [0.022, 0.02, 0.026], 0.025);                     // cằm
  z2((sd) => E([0.056, -0.012, sd * 0.04], [0.026, 0.02, 0.026], 0.02));   // gò má
  P.push({ bone: "head", a: [c[0] + 0.078, c[1] + 0.008, 0], b: [c[0] + 0.097, c[1] - 0.026, 0], ra: 0.0065, rb: 0.0105, k: 0.012 });   // sống mũi
  z2((sd) => E([0.087, -0.029, sd * 0.009], [0.008, 0.007, 0.008], 0.006));   // cánh mũi
  E([0.081, -0.046, 0], [0.01, 0.0055, 0.019], 0.008);                    // môi trên
  E([0.079, -0.056, 0], [0.011, 0.0065, 0.016], 0.008);                   // môi dưới
  z2((sd) => E([0.072, 0.016, sd * 0.03], [0.016, 0.01, 0.025], 0.015));   // cung mày
  z2((sd) => E([0.086, -0.004, sd * 0.029], [0.008, 0.0075, 0.013], 0, { sub: true }));   // hốc mắt
  z2((sd) => E([-0.004, -0.006, sd * 0.077], [0.013, 0.024, 0.008], 0.008));   // tai
  P.push({ bone: "head", a: [0, H - 0.06, 0], b: [0, H + 0.05, 0], ra: 0.034, rb: 0.033, k: 0.03 });   // cổ (lồng vào cổ của thân)
  return { prims: P, c };
}
// ảnh dán mặt: chiếu cầu quanh tâm đầu (giống quả cầu đầu cũ: u = 0.5 phía trước)
const faceUV = (c) => (p) => {
  const dx = (p[0] - c[0]) / 0.95, dy = (p[1] - c[1]) / 1.12, dz = (p[2] - c[2]) / 0.88, l = Math.hypot(dx, dy, dz) || 1;
  let ph = Math.atan2(dz, -dx); if (ph < 0) ph += Math.PI * 2;
  return [ph / (Math.PI * 2), 1 - Math.acos(Math.max(-1, Math.min(1, dy / l))) / Math.PI, 1];
};
// bàn tay nữ: gần 5 ngón rời (2 đốt, cong nhẹ vào lòng) · xa ngón dính thành 1 khối · rất xa 1 khối
function femaleHand(Hd, side, low, SK) {
  Hd(cyl(0.019, 0.018, 0.034, -0.006, low ? 5 : 8, false), SK);            // cổ tay
  Hd(ball(0.03, 0.004, -0.046, 0, 0.92, 1.35, 0.42, low ? 5 : 10, low ? 4 : 6), SK);   // lòng bàn tay
  if (low === 2) return;
  if (low) {
    Hd(ball(0.026, 0.0, -0.098, -side * 0.004, 0.95, 1.25, 0.36, 6, 4), SK);   // ngón dính
    Hd(new THREE.CapsuleGeometry(0.008, 0.03, 1, 4).rotateZ(0.5).translate(0.03, -0.045, -side * 0.01), SK);
    return;
  }
  [[0.022, 0.06], [0.0075, 0.068], [-0.0075, 0.064], [-0.021, 0.052]].forEach(([x, L], k) => {
    const r = 0.0068 - k * 0.0004, y0 = -0.08;
    Hd(new THREE.CapsuleGeometry(r, L * 0.5 - r, 1, 5).translate(x, y0 - L * 0.25, 0), SK);   // đốt gốc
    Hd(new THREE.CapsuleGeometry(r * 0.9, L * 0.5 - r, 1, 5).translate(0, -L * 0.25, 0).rotateX(side * 0.45).translate(x, y0 - L * 0.5 + r, 0), SK);   // đốt ngọn cong vào lòng
  });
  Hd(new THREE.CapsuleGeometry(0.0078, 0.036, 1, 5).translate(0, -0.018, 0).rotateZ(0.3).rotateX(side * 0.3).translate(0.024, -0.034, -side * 0.01), SK);   // ngón cái
}
// bàn chân trần: gần gót + mu + 5 ngón · xa gót + bàn · rất xa 1 khối
function femaleFoot(F, low, SK) {
  if (low === 2) { F(shoeGeo(0.19, 0.045, 0.068, 2).translate(0.05, -0.045, 0), SK); return; }
  F(cyl(0.026, 0.028, 0.05, -0.01, low ? 5 : 8, false), SK);               // cổ chân
  F(ball(0.03, -0.012, -0.05, 0, 1.15, 1, 0.95, low ? 5 : 8, low ? 4 : 6), SK);   // gót
  F(ball(0.04, 0.055, -0.058, 0, 2.0, 0.6, 0.95, low ? 6 : 12, low ? 4 : 6), SK);   // mu bàn chân
  if (low) return;
  [[0.012, 0.011, 0.142], [-0.005, 0.0085, 0.138], [-0.018, 0.0078, 0.132], [-0.03, 0.007, 0.124], [-0.04, 0.0065, 0.114]].forEach(([z, r, x], k) => {
    F(ball(r * 0.85, x - 0.012, -0.072, z * 1.1 + 0.004, 1.3, 0.8, 1, 5, 4), SK);         // ngón (ngón cái phía trong)
  });
}
export const GEAR = {
  // ===== thân =====
  "ao-luoi": { slot: "thân", vi: "Áo giáp lưới", build({ tiny, lp, q, B, M }) { if (!tiny) B(torso(lp(TORSO), TF, q(16)), M); } },
  "giap-nguc": {
    slot: "thân", vi: "Giáp ngực có sống giữa + tấm bụng chữ V", build({ hi, tiny, lp, q, B, P, T }) {
      B(warp(torso(lp([[0.178, 0.07], [0.184, 0.14], [0.205, 0.24], [0.234, 0.35], [0.24, 0.42], [0.218, 0.47], [0.165, 0.505], [0.125, 0.525]]), 0.76, q(22)), RIDGE), P());
      if (tiny) return;
      B(warp(arc([[0.19, 0.03], [0.196, 0.11], [0.212, 0.19]], Math.PI / 2 - 1.25, 2.5, q(14)).scale(0.77, 1, 1), (v) => {   // tấm bụng, mép trên nhọn chữ V
        v.x = chestX(v.x, v.y) + 0.006;
        if (v.y > 0.15) v.y += 0.07 * Math.max(0, 1 - Math.abs(v.z) / 0.16);
        RIDGE(v);
      }), P({ uvs: [0.6, 0.5] }));
      if (hi) B(warp(new THREE.TorusGeometry(0.15, 0.011, 5, 22).rotateX(Math.PI / 2).scale(0.8, 1, 0.98).translate(0, 0.512, 0), (v) => { v.x = chestX(v.x, 0.5); }), T);   // viền cuộn cổ
      for (const [r0, r1, y0, y1] of [[0.198, 0.19, -0.06, 0.0], [0.192, 0.184, -0.005, 0.05]]) B(shell([[r0, y0], [(r0 + r1) / 2 + 0.004, (y0 + y1) / 2], [r1, y1]], 0.78, q(18)), P({ uvs: [1, 0.25] }));   // vòng giáp hông
    },
  },
  "dai-giap": { slot: "thân", vi: "Đai lưng", build({ q, B }) { B(cyl(0.204, 0.204, 0.05, -0.085, q(18)).scale(0.8, 1, 1), { color: 0x606060, region: "belt" }); } },
  // ===== cổ =====
  "co-giap": {
    slot: "cổ", vi: "Cổ giáp 2 lớp", build({ hi, tiny, q, B, P, T }) {
      if (tiny) return;
      B(shell([[0.135, 0.47], [0.112, 0.515], [0.094, 0.55], [0.088, 0.575]], 0.9, q(16)), P({ uvs: [1, 0.35] }));
      if (hi) B(shell([[0.125, 0.5], [0.106, 0.54]], 0.9, 16), T);
    },
  },
  // ===== hông: váy =====
  "vay-luoi": { slot: "hông", vi: "Váy lưới dài tới gối", build({ K, lp, q, B, M }) { B(shell(lp([[0.25, -0.1 - K.skirt], [0.215, -0.1 - K.skirt / 2], [0.185, -0.08]]), 0.78, q(18)), { ...M, skirt: true }); } },
  "vat-giap": {
    slot: "hông", vi: "Váy giáp 2 tầng vạt cong, viền đỏ", build({ hi, tiny, lp, q, B, P, T }) {
      const flaps = tiny ? 4 : 7;
      for (const [top, len, r0, r1, off] of tiny ? [[-0.06, 0.3, 0.19, 0.25, 0]] : [[-0.1, 0.3, 0.19, 0.258, 0.5], [-0.05, 0.2, 0.202, 0.248, 0]]) {   // vạt dưới so le khe vạt trên
        for (let k = 0; k < flaps; k++) {
          const a = ((k + off) / flaps) * Math.PI * 2, wd = (Math.PI * 2) / flaps - 0.06, mid = a + wd / 2;
          const prof = [[r1, top - len], [r1 - 0.012, top - len * 0.7], [(r0 + r1) / 2 + 0.004, top - len * 0.4], [r0, top]];
          B(warp(arc(lp(prof), a, wd, q(6)).scale(0.8, 1, 1), (v) => {      // vạt hơi phồng giữa, 2 góc dưới bo tròn
            const ang = Math.atan2(v.x / 0.8, v.z), d = Math.abs(Math.atan2(Math.sin(ang - mid), Math.cos(ang - mid))) / (wd / 2), bulge = 1 + 0.035 * (1 - d * d);
            v.x *= bulge; v.z *= bulge;
            v.y += Math.max(0, d - 0.6) ** 2 * 0.12 * smooth01(top - len * 0.5, top - len, v.y);
          }), P({ uvs: [0.25, 0.6], skirt: true }));
          if (hi) B(arc([[r1 + 0.003, top - len + 0.004], [r1 - 0.001, top - len + 0.024]], a + wd * 0.15, wd * 0.7, 4).scale(0.8, 1, 1), { ...T, skirt: true });
        }
      }
    },
  },
  // ===== lưng =====
  "ao-choang": { slot: "lưng", vi: "Áo choàng dài", build({ S, tiny, on }) { on(RIG.cape)(new THREE.PlaneGeometry(0.52, 1.12, 1, tiny ? 2 : 6).rotateY(-Math.PI / 2).translate(-0.03, -0.56, 0), { color: S.plume, region: "cloth", flare: true }); } },
  // ===== đầu =====
  "mu-kin": {
    slot: "đầu", vi: "Mũ kín sống mũi nhọn, khe mắt, lỗ thở", build({ hi, tiny, lp, q, H, P, DARK }) {
      H(warp(shell(lp(HELM_PROF), 1, q(22)), helmWarp), P({ uvs: [1, 0.8] }));
      if (tiny) return;
      const band = (dr, y0, y1, p0, pl, seg) => warp(arc([[rAt(HELM_PROF, y0) + dr, y0], [rAt(HELM_PROF, y1) + dr, y1]], p0, pl, seg), helmWarp);
      H(band(0.002, 0.09, 0.103, Math.PI / 2 - 0.8, 1.6, q(12)), DARK);   // khe mắt
      H(band(0.006, 0.104, 0.12, Math.PI / 2 - 0.9, 1.8, q(12)), P({ uvs: [0.4, 0.15] }));   // gờ mày
      if (hi) for (let k = 0; k < 4; k++) H(band(0.0015, 0.02 + k * 0.016, 0.027 + k * 0.016, Math.PI / 2 - 0.62, 0.3, 3), DARK);   // lỗ thở (má phải)
    },
  },
  "vuong-mien-gai": {
    slot: "đầu", vi: "Vương miện 9 gai (đội trên mũ kín)", build({ S, tiny, q, H, T }) {
      if (tiny) { for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; H(new THREE.ConeGeometry(0.02, 0.08, 3).translate(Math.cos(a) * 0.1 + 0.008, 0.21, Math.sin(a) * 0.1), { color: S.armor, mat: 1 }); } return; }
      for (let k = 0; k < 9; k++) {                                       // gai nghiêng ra ngoài, gai trước trán cao nhất
        const a = (k / 9) * Math.PI * 2, front = Math.max(0, Math.cos(a)), h = 0.045 + 0.075 * front ** 3 + (k % 2 ? 0 : 0.015), r = rAt(HELM_PROF, 0.16) + 0.004;
        const tip = new THREE.ConeGeometry(0.015, h, q(6)).translate(0, h / 2, 0).rotateZ(-0.18).rotateY(-a).translate(Math.cos(a) * r, 0.158, Math.sin(a) * r);
        H(warp(tip, (v) => { if (v.x > 0) v.x += 0.026 * Math.max(0, 1 - Math.abs(v.z) / 0.075) * 0.35; v.x = v.x * 1.04 + 0.008; v.z *= 0.94; }), { color: S.armor, mat: 1 });
      }
      H(warp(shell([[rAt(HELM_PROF, 0.148) + 0.008, 0.146], [rAt(HELM_PROF, 0.162) + 0.008, 0.162]], 1, q(22)), helmWarp), T);   // vành
    },
  },
  // ===== tay =====
  "tay-luoi": { slot: "tay", vi: "Tay áo lưới", build({ tiny, lp, q, M, arms }) { if (!tiny) arms(({ A }) => A(shell(lp([[0.05, -0.29], [0.056, -0.16], [0.062, -0.04], [0.04, 0.04]]), 0.92, q(10)), M)); } },
  "giap-bap-tay": {
    slot: "tay", vi: "Giáp bắp tay 2 đoạn", build({ tiny, lp, q, P, arms }) {
      arms(({ A }) => {
        A(shell(lp([[0.056, -0.27], [0.059, -0.22], [0.062, -0.17]]), 0.95, q(12)), P({ uvs: [1, 0.3] }));
        if (!tiny) A(shell(lp([[0.06, -0.18], [0.064, -0.12], [0.068, -0.06]]), 0.95, q(12)), P({ uvs: [1, 0.3] }));
      });
    },
  },
  "vai-gai": {
    slot: "tay", vi: "Giáp vai 3 lớp + 3 gai", build({ S, hi, tiny, lp, q, P, T, arms }) {
      arms(({ A, side }) => {
        const phi = side > 0 ? -0.58 * Math.PI : 0.42 * Math.PI;
        A(new THREE.SphereGeometry(0.098, q(16), q(6), 0, Math.PI * 2, 0, Math.PI * 0.47).scale(1.12, 0.85, 1.1).translate(0, 0.005, side * 0.02), P({ uvs: [1, 0.35] }));   // chỏm
        let y = 0.005, r = 0.1;
        for (let k = 0; k < (tiny ? 1 : 3); k++) {                          // lớp rủ cong, lớp dưới loe rộng, lớp cuối viền đỏ
          const h = tiny ? 0.15 : 0.072, r1 = r + 0.024;
          A(arc(lp([[r1, y - h], [r1 - 0.004, y - h * 0.75], [r + 0.012, y - h * 0.4], [r, y]]), phi, 1.16 * Math.PI, q(14)).scale(1.06, 1, 1).translate(0, 0, side * 0.02), P({ uvs: [0.35, 0.3] }));
          if (hi && k === 2) A(arc([[r1 + 0.003, y - h], [r1 - 0.001, y - h + 0.011]], phi + 0.05, 1.1 * Math.PI, 12).scale(1.06, 1, 1).translate(0, 0, side * 0.02), T);
          y -= h * 0.62; r += 0.008;
        }
        for (const [x, h] of tiny ? [[0, 0.12]] : [[0.055, 0.085], [0, 0.15], [-0.055, 0.1]]) {   // gai chĩa lên - ra ngoài
          A(new THREE.ConeGeometry(0.019, h, q(6)).translate(0, h / 2, 0).rotateX(side * 0.6).translate(x, 0.06, side * 0.07), { color: S.armor, mat: 1 });
        }
      });
    },
  },
  "khuyu-canh": {
    slot: "tay", vi: "Giáp khuỷu có cánh chắn + gai", build({ S, tiny, q, P, arms }) {
      arms(({ E, side }) => {
        E(new THREE.SphereGeometry(0.058, q(10), q(6)).scale(1, 1, 1.05), P({ uvs: [0.3, 0.3] }));
        if (tiny) return;
        E(warp(new THREE.CircleGeometry(0.062, q(12)).scale(1, 1.15, 1).translate(0.005, -0.01, 0), (v) => { v.z = -0.0048 * (v.x * v.x + v.y * v.y) / 0.004; }).translate(0, 0, side * 0.062), P({ uvs: [0.3, 0.3] }));
        E(new THREE.ConeGeometry(0.016, 0.075, q(6)).translate(0, 0.037, 0).rotateZ(Math.PI / 2).translate(-0.045, 0, 0), { color: S.armor, mat: 1 });
      });
    },
  },
  "giap-cang-tay": { slot: "tay", vi: "Giáp cẳng tay", build({ lp, q, P, arms }) { arms(({ E }) => E(shell(lp([[0.046, -0.21], [0.047, -0.15], [0.052, -0.08], [0.056, -0.02]]), 0.95, q(12)), P({ uvs: [1, 0.45] }))); } },
  "gang-sat": {
    slot: "tay", vi: "Găng sắt cổ loe, đốt ngón", build({ S, hi, tiny, lp, q, P, arms }) {
      arms(({ E, Hd, side }) => {
        E(shell(lp([[0.068, -0.275], [0.06, -0.25], [0.05, -0.205]]), 0.95, q(12)), P({ uvs: [1, 0.25] }));   // cổ găng loe hình chuông
        Hd(ball(0.036, 0.004, -0.04, 0, 0.75, 1.1, 0.95, q(10), q(6)), P({ uvs: [0.2, 0.2] }));   // mu bàn tay
        if (!tiny) for (const [x, y, r] of hi ? [[0.03, -0.066, 0.018], [0.026, -0.088, 0.017]] : [[0.028, -0.075, 0.022]]) Hd(new THREE.CapsuleGeometry(r, 0.036, 2, q(8)).rotateX(Math.PI / 2).translate(x, y, 0), P({ uvs: [0.15, 0.1] }));   // đốt ngón nắm
        if (hi) Hd(cyl(0.012, 0.014, 0.046, -0.021, 6, false).rotateZ(0.6).translate(0.018, -0.022, -side * 0.02), { color: S.armor, mat: 1 });   // ngón cái
      });
    },
  },
  // ===== chân =====
  "chan-luoi": { slot: "chân", vi: "Quần lưới", build({ tiny, lp, q, M, legs }) { if (!tiny) legs(({ Hp }) => Hp(shell(lp([[0.066, -0.43], [0.072, -0.3], [0.08, -0.12], [0.082, 0.02]]), 0.95, q(10)), M)); } },
  "giap-dui": { slot: "chân", vi: "Giáp đùi có sống", build({ lp, q, P, legs }) { legs(({ Hp }) => Hp(warp(shell(lp([[0.078, -0.38], [0.083, -0.3], [0.09, -0.18], [0.096, -0.07]]), 0.97, q(14)), (v) => { if (v.x > 0) v.x += 0.009 * Math.max(0, 1 - Math.abs(v.z) / 0.04); }), P({ uvs: [1, 0.5] }))); } },
  "goi-canh": {
    slot: "chân", vi: "Giáp gối có cánh chắn + gai", build({ S, tiny, q, P, legs }) {
      legs(({ N, side }) => {
        N(new THREE.SphereGeometry(0.076, q(12), q(6), Math.PI / 2, Math.PI).scale(0.85, 1, 1.02).translate(0.014, 0, 0), P({ uvs: [0.3, 0.3] }));
        if (tiny) return;
        N(warp(new THREE.CircleGeometry(0.058, q(12)).scale(1.1, 1.2, 1), (v) => { v.z = -0.006 * (v.x * v.x + v.y * v.y) / 0.0034; }).translate(0.012, 0, side * 0.068), P({ uvs: [0.3, 0.3] }));
        N(new THREE.ConeGeometry(0.017, 0.07, q(6)).translate(0, 0.035, 0).rotateZ(-Math.PI / 2).translate(0.062, 0.01, 0), { color: S.armor, mat: 1 });
      });
    },
  },
  "ong-chan": {
    slot: "chân", vi: "Giáp ống chân có bắp, sống ống quyển", build({ hi, tiny, lp, q, P, T, legs }) {
      legs(({ N }) => {
        N(warp(shell(lp([[0.058, -0.43], [0.061, -0.37], [0.068, -0.29], [0.072, -0.21], [0.07, -0.13], [0.072, -0.07]]), 0.97, q(14)), (v) => {
          if (v.x < 0) v.x *= 1 + 0.25 * smooth01(-0.36, -0.24, v.y) * (1 - smooth01(-0.18, -0.1, v.y));   // bắp chân
          if (v.x > 0) v.x += 0.008 * Math.max(0, 1 - Math.abs(v.z) / 0.035);
        }), P({ uvs: [1, 0.55] }));
        if (!tiny) N(shell([[0.074, -0.08], [0.079, -0.04]], 0.97, q(14)), hi ? T : P());   // đốt trên
      });
    },
  },
  "giay-sat": {
    slot: "chân", vi: "Giày sắt nhiều lớp mũi nhọn", build({ hi, tiny, q, P, legs }) {
      legs(({ F }) => {
        if (tiny) { F(shoeGeo(0.25, 0.08, 0.105, 2).translate(0.055, -0.05, 0), P({ uvs: [0.5, 0.4] })); return; }
        F(box(0.28, 0.02, 0.115, 0.06, -0.086, 0), { color: 0x1c1612, region: "leather" });   // đế da
        F(ball(0.058, -0.045, -0.072, 0, 0.9, 1.05, 1, q(8), q(5)), P({ uvs: [0.3, 0.3] }));   // gót
        const NL = hi ? 4 : 2;
        for (let k = 0; k < NL; k++) {                                      // vòm chồng nhau thu nhỏ dần về mũi
          const t = k / (NL - 1), rr = 0.064 - t * 0.024, len = hi ? 0.065 : 0.12, x = -0.03 + t * 0.16;
          F(new THREE.CylinderGeometry(rr, rr, len, q(10), 1, true, Math.PI, Math.PI).rotateZ(-Math.PI / 2).scale(1, 1.05, 0.95).translate(x + len / 2, -0.078, 0), P({ uvs: [0.4, 0.3] }));
        }
        F(new THREE.ConeGeometry(0.04, 0.09, q(8), 1, true, Math.PI, Math.PI).rotateZ(-Math.PI / 2).scale(1, 1, 0.95).translate(0.205, -0.078, 0), P({ uvs: [0.3, 0.3] }));   // mũi nhọn
      });
    },
  },
  // ===== thân gốc nữ: 1 lớp da liền (đồ lưới bó từ cổ tới cổ tay, cổ chân), bàn tay / bàn chân trần, dây da ở eo / đùi / cổ tay =====
  "than-nu": {
    slot: "thân", vi: "Thân nữ da liền, đồ lưới bó", build({ S, K, skin, low, hi, tiny, on, arms, legs, B, sdf, has }) {
      const D = RIG.D, SK = { color: skin, region: "plain" }, strap = { color: 0x3a2a20, region: "leather" };
      sdf("nu-than", femaleBodyPrims(D, "body", K.shape), [0.028, 0.042, 0.065][low], "tri", { color: S.suit ?? 0x6a6258, region: "tile", mat: 2 });
      sdf("nu-tay", femaleBodyPrims(D, "arms"), [0.024, 0.04, 0.065][low], "tri", { color: S.sleeve ?? S.suit ?? 0x6a6258, region: "tile", mat: 2 });
      if (hi && !has("giap-nguc-nu")) {
        B(cyl(0.1, 0.098, 0.022, 0.16, 20).scale(0.8, 1, 1), strap);         // dây eo
        B(cyl(0.043, 0.04, 0.03, 0.525, 14).translate(-0.004, 0, 0), strap);  // vòng da cổ (che mép áo lưới)
        legs(({ Hp }) => { Hp(cyl(0.086, 0.085, 0.022, -0.17, 16), strap); Hp(cyl(0.08, 0.079, 0.018, -0.21, 16), strap); });   // 2 dây đùi
        arms(({ E }) => E(cyl(0.027, 0.026, 0.016, -D.fore + 0.03, 10, false), strap));   // dây cổ tay
      }
      if (!has("gang-vuot")) arms(({ Hd, side }) => femaleHand(Hd, side, low, SK));
      if (!has("ung-cao")) legs(({ F }) => femaleFoot(F, low, SK));
    },
  },
  "dau-nu": {
    slot: "đầu", vi: "Đầu nữ (mũi, môi, cằm, gò má, hốc mắt bằng hình khối; mắt, mày vẽ trên ảnh dán)", build({ skin, low, tiny, H, sdf }) {
      if (tiny) { H(headGeo(0.087, 6, 5).scale(0.95, 1.12, 0.88).translate(0.004, 0.1, 0), { color: skin, region: "face2" }); return; }
      const { prims, c } = femaleHeadPrims(RIG.D);
      sdf("nu-dau", prims, low ? 0.022 : 0.0135, faceUV(c), { color: skin, region: "face2" });
    },
  },
  // (chỏm tóc dùng chung: nửa cầu ôm đầu, chân tóc phía trước kéo lên khỏi trán)
  "toc-ngan": {
    slot: "đầu", vi: "Tóc ngắn ngang cằm, mái chéo", build({ S, hi, tiny, q, H }) {
      const C = { color: S.hair ?? 0x1e1410, region: "hair" }, ph = Math.PI / 2;
      H(hairCap(q), C);
      H(arc([[0.098, -0.005], [0.101, 0.04], [0.1, 0.09], [0.096, 0.115]], ph + 0.85, Math.PI * 2 - 1.7, q(18)).scale(0.99, 1, 0.94).translate(0.004, 0, 0), C);   // 2 bên + sau gáy rủ tới cằm
    },
  },
  "toc-dai": {
    slot: "đầu", vi: "Tóc dài xoã lưng, rẽ ngôi giữa", build({ S, hi, tiny, q, H }) {
      const C = { color: S.hair ?? 0x1e1410, region: "hair" }, ph = Math.PI / 2;
      H(hairCap(q), C);
      H(arc(tiny ? [[0.124, -0.12], [0.096, 0.115]] : [[0.124, -0.12], [0.108, -0.03], [0.101, 0.04], [0.1, 0.09], [0.096, 0.115]], ph + 0.8, Math.PI * 2 - 1.6, q(18)).scale(0.99, 1, 0.94).translate(0.004, 0, 0), C);   // 2 bên ôm má, xuống vai
      H(arc(tiny ? [[0.15, -0.32], [0.125, -0.1]] : [[0.152, -0.32], [0.14, -0.22], [0.126, -0.1]], ph + 1.25, Math.PI * 2 - 2.5, q(14)).scale(1, 1, 0.94).translate(0.004, 0, 0), C);   // xoã sau lưng
    },
  },
};
// ===== Bộ nữ hắc kỵ sĩ: giáp lá đen viền đỏ, mũ kín mào vuốt, găng vuốt, ủng cao, vạt đỏ, áo choàng xẻ dải =====
// (khớp theo dáng nữ BODIES.f; P = sắt đen trơn bóng, R = đỏ máu)
const leafPoint = (mid, half, k, yBot, len) => (v) => {                   // mép dưới vạt / lá: nhọn ở giữa
  const ang = Math.atan2(v.x, v.z), d = Math.min(1, Math.abs(Math.atan2(Math.sin(ang - mid), Math.cos(ang - mid))) / half);
  v.y -= k * (1 - d) * smooth01(yBot + len * 0.6, yBot, v.y);
};
Object.assign(GEAR, {
  "mu-nu": {
    slot: "đầu", vi: "Mũ kín nữ dáng trứng (cao / rộng 1,3, rộng nhất ngang má): sọ tròn trơn; mặt nạ 6 lá giáp cong xếp chồng quét chéo từ 2 má xuống giữa thành chữ V, lá trên nhô hơn lá dưới, khe tối giữa lá 1–2 làm mắt; cằm bằng; viền đỏ mảnh mép dưới; 2 sừng mảnh mọc từ mép đỉnh sọ cong ra ngoài như tai dơi", build({ S, hi, tiny, low, lp, H, T, DARK }) {
      const A = { color: S.armor, region: "plain", mat: 1 };
      const SZ = 1.05, SXF = 0.95, SXB = 1.1;                             // ngang / sâu trước / sâu sau
      const prof = [[0.06, -0.05], [0.078, -0.02], [0.09, 0.02], [0.094, 0.05], [0.092, 0.09], [0.085, 0.13], [0.068, 0.168], [0.042, 0.193], [0, 0.205]];
      const egg = (v) => { v.x *= v.x > 0 ? SXF : SXB; v.z *= SZ; };
      // vỏ trứng bo mượt (không tách mặt -> sọ trơn, hết viền sáng lóa ở mép vát)
      H(warp(shell(lp(prof), 1, low ? 10 : 16), egg), A);
      if (tiny) return;
      // điểm trên mặt vỏ: góc th tính từ giữa mặt (0 = trước), độ cao y, nổi ra off
      const surf = (th, y, off) => { const r = rAt(prof, y) + off, v = new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th)); egg(v); return v; };
      // dải cong quét ngang mặt: hàng điểm theo góc, mỗi hàng là mặt cắt [y tâm, nổi] ; nâng 2 bên (chữ V)
      // dải cong quét ngang mặt: secAt(a) cho mặt cắt [y, nổi] tại |u| = a (0 giữa mặt -> 1 đầu lá)
      const strip = (thMax, U, secAt) => {
        const pos = [], uv = [], ix = [], R = secAt(0).length;
        for (let j = 0; j < R - 1; j++) {                                 // mỗi đoạn mặt cắt có điểm riêng: mượt theo chiều ngang (khỏi ô sáng lóa), gãy cạnh giữa các đoạn
          const base = pos.length / 3;
          for (let i = 0; i <= U; i++) {
            const u = -1 + (2 * i) / U, sec = secAt(Math.abs(u));
            for (const k of [j, j + 1]) { const [y, off] = sec[k]; surf(u * thMax, y, off + 0.0015).toArray(pos, pos.length); uv.push(i / U, k / (R - 1)); }
          }
          for (let i = 0; i < U; i++) { const a = base + i * 2, b = a + 2; ix.push(a, b, a + 1, b, b + 1, a + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
        g.computeVertexNormals(); return g;
      };
      const D = Math.PI / 180, U = low ? 6 : 10;
      // nâng 2 bên theo bề ngang thật: dốc ~40° (0,84 × độ lệch ngang) -> chữ V nhọn; đuôi hạ nhẹ cong ra sau má (chữ S)
      const liftAt = (a, th) => 0.84 * 0.095 * SZ * Math.sin(a * th) - 0.01 * smooth01(0.7, 1, a);
      // 7 lá: [y mép dưới giữa mặt, cao giữa mặt, góc nửa rộng, nâng (1 = đủ dốc)]; phủ kín trán (ngay dưới sọ) -> cằm; lá trên nhô hơn lá dưới 3 mm
      const PL = [[0.098, 0.028, 56, 1], [0.072, 0.026, 62, 1], [0.036, 0.027, 66, 1], [0.012, 0.026, 64, 1], [-0.012, 0.026, 58, 1], [-0.035, 0.025, 50, 0.8], [-0.058, 0.026, 37, 0.12]];
      // khe mắt: dải tối lót dưới, lộ ra giữa lá 2 và lá 3 (khe rộng + sâu hơn các khe khác)
      H(strip(64 * D, U, (a) => { const l = liftAt(a, 64 * D); return [[0.075 + l, 0], [0.058 + l, 0]]; }), DARK);
      PL.forEach(([yc, h, deg, lk], i) => {
        const th = deg * D, off0 = 0.003 + (6 - i) * 0.003, chin = i === 6;
        H(strip(th, chin ? Math.max(4, U - 2) : U, (a) => {
          const t = 1 - a ** 1.6, yb = yc + lk * liftAt(a, th);          // dày nhất giữa mặt, thon nhọn về 2 đầu (không cắt vuông)
          let hh = chin ? h * (0.6 + 0.4 * t) : h * t ** 0.7 + 0.002;
          if (i === 0) hh = (0.128 + 0.45 * liftAt(a, th) - yb) * t ** 0.5 + 0.002;   // lá trán: mép trên thoải (lấp tam giác trơn giữa 2 nhánh V), ôm sát chân sọ
          const off = off0 * (chin ? 1 - a ** 4 : 0.3 + 0.7 * t), yt = yb + hh;
          // nửa dưới mặt: vỏ trứng thu vào nên mặt lá chúc xuống -> giáp phản chiếu nền tối; bù độ thu cho mặt ngoài lá dựng gần thẳng đứng
          const ex = i >= 3 ? 0.9 * Math.max(0, rAt(prof, yt) - rAt(prof, yb)) : 0, ob = off + ex;
          if (i >= 5) return [[yt, off], [yb + Math.min(0.006, hh * 0.4), ob], [yb, ob * 0.75]];
          if (!low) return [[yt, off * 0.65], [yb + Math.min(0.006, hh * 0.4), ob], [yb, ob - 0.002 * t], [yb + 0.003, off * 0.2]];
          return low ? [[yt, off * 0.65], [yb, off], [yb + 0.003, off * 0.2]]
                     : [[yt, off * 0.65], [yb + Math.min(0.006, hh * 0.4), off], [yb, off - 0.002 * t], [yb + 0.003, off * 0.2]];   // mép trên chìm, mặt ngoài, vát 1 đoạn, mặt đáy
        }), A);
      });
      if (hi) H(warp(shell([[0.061, -0.054], [0.064, -0.046]], 1, 16), egg), T);   // viền đỏ mảnh mép dưới
      // 2 sừng: gốc ở mép ngoài đỉnh sọ, mảnh, cong ra ngoài (tai dơi), ngọn nhô trên đỉnh ~25% chiều cao mũ; hai bên đối xứng
      // (dựng thẳng từng bên bằng sd chứ không lật scale -1: lật làm ngược chiều mặt -> sáng tối bị đảo)
      const L = 0.11;
      for (const sd of [-1, 1]) H(facet(warp(new THREE.ConeGeometry(0.011, L, 6, low ? 2 : 4, true).translate(0, L / 2, 0), (v) => { const t = v.y / L; v.z += sd * 0.03 * t * t; v.x -= 0.012 * t; })
        .translate(-0.008, 0.162, sd * 0.058)), A);
    },
  },
  "co-cao": {
    slot: "cổ", vi: "Gorget 3 vòng xếp lớp (mép dưới loe, vòng trên lọt vào trong mũ) + cổ áo nửa ống cong ~200° ôm 2 bên cổ ra sau gáy, có độ dày, viền đỏ mép trên", build({ S, tiny, q, B, T, hi }) {
      if (tiny) return;
      const A = { color: S.armor, region: "plain", mat: 1 }, n = q(12);
      // gorget: 3 vòng chồng, vòng dưới phủ lên chân vòng trên; vòng trên cùng lọt vào trong mép mũ -> không lộ ống cổ
      [[[0.112, 0.438], [0.078, 0.492]], [[0.082, 0.478], [0.054, 0.526]], [[0.058, 0.512], [0.036, 0.556]]]
        .forEach((pr) => B(facet(shell(pr, 0.92, n).scale(1, 1, 0.86)), A));
      // cổ áo: nửa ống cong 200° quanh gáy, dày 8 mm, chân loe đặt trên vai, mép trên thấp dần về 2 đầu trước
      const ph0 = Math.PI * 1.5 - 1.745, len = 3.49, th = 0.008;
      const out = [[0.132, 0.462], [0.118, 0.53], [0.122, 0.628]], inn = out.map(([r, y]) => [r - th, y]);
      const sag = (v) => { const d = Math.abs(Math.atan2(Math.sin(Math.atan2(v.x, v.z) - Math.PI * 1.5), Math.cos(Math.atan2(v.x, v.z) - Math.PI * 1.5))) / 1.745; if (v.y > 0.6) v.y -= 0.035 * d * d; const k = smooth01(0.47, 0.6, v.y); v.z *= 0.86 + 0.14 * k; };   // chân trùm vai, mép trên ôm mũ dáng trứng (cách ~1,5 cm)
      const mk = (pr) => facet(warp(arc(pr, ph0, len, n), sag));
      B(mk(out), A); B(mk([...inn].reverse()), A); B(mk([inn[0], out[0]]), A);
      B(mk([out.at(-1), inn.at(-1)]), hi ? T : A);                         // mép trên viền đỏ
      // bịt 2 đầu cổ áo (thấy độ dày khi nhìn chéo)
      const P3 = ([r, y], ph) => { const v = new THREE.Vector3(r * Math.sin(ph), y, r * Math.cos(ph)); sag(v); return v; };
      for (const ph of [ph0, ph0 + len]) {
        const pts = [];
        for (let k = 0; k < out.length - 1; k++) { const a = P3(out[k], ph), b = P3(inn[k], ph), c = P3(out[k + 1], ph), d = P3(inn[k + 1], ph); pts.push(a, b, c, b, d, c); }
        const g = new THREE.BufferGeometry().setFromPoints(pts); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pts.length * 2), 2)); g.computeVertexNormals();
        B(g, A);
      }
    },
  },
  "giap-nguc-nu": {
    slot: "thân", vi: "Giáp ngực tròn xoay dáng đồng hồ cát (ngực đầy, eo thắt, hông nở) + đai hông viền đỏ", build({ S, tiny, hi, lp, q, B, T }) {
      const A = { color: S.armor, region: "plain", mat: 1 };
      // [bán kính ngang, y]; sâu = 0,8 ngang. Eo (y 0,14) nhỏ hơn ngực (y 0,33) ~30%
      const prof = [[0.122, 0.035], [0.108, 0.09], [0.1, 0.14], [0.11, 0.2], [0.13, 0.27], [0.142, 0.33], [0.152, 0.39], [0.156, 0.43], [0.136, 0.468], [0.086, 0.498], [0.046, 0.51]];
      const bust = (v) => {                                               // 2 bầu ngực nổi phía trước, lưng phẳng hơn
        if (v.x > 0) v.x += 0.036 * Math.exp(-(((v.y - 0.33) / 0.045) ** 2) - (((Math.abs(v.z) - 0.058) / 0.036) ** 2)) + 0.008 * smooth01(0.1, 0.3, v.y);
        else v.x *= 0.95;
      };
      B(warp(shell(lp(prof), 0.84, q(20)), bust), A);
      if (tiny) return;
      B(cyl(0.13, 0.12, 0.05, 0.05, q(20)).scale(0.84, 1, 1), A);         // đai hông
      if (hi) { B(cyl(0.132, 0.132, 0.012, 0.025, 20).scale(0.84, 1, 1), T); B(cyl(0.122, 0.122, 0.01, 0.075, 20).scale(0.84, 1, 1), T); }
    },
  },
  "vai-la": {
    slot: "tay", vi: "Vai 3 lá nhọn chồng nhau + gai vuốt", build({ S, hi, tiny, lp, q, T, arms }) {
      const A = { color: S.armor, region: "plain", mat: 1 };
      arms(({ A: Sh, side }) => {
        const mid = side > 0 ? 0 : Math.PI, half = 1.15;                    // giữa lá ở phía ngoài vai
        Sh(new THREE.SphereGeometry(0.068, q(12), q(5), 0, Math.PI * 2, 0, Math.PI * 0.45).scale(1.15, 0.8, 1.1).translate(0, 0.0, side * 0.02), A);
        let y = 0.0, r = 0.07;
        for (let k = 0; k < (tiny ? 1 : 3); k++) {
          const h = 0.06 + k * 0.012, r1 = r + 0.022;
          Sh(warp(arc(lp([[r1, y - h], [r + 0.01, y - h * 0.5], [r, y]]), mid - half, half * 2, q(12)).scale(1.1, 1, 1).translate(0, 0, side * 0.02), (v) => leafPoint(mid, half, 0.045, y - h, h)({ x: v.x / 1.1, z: v.z - side * 0.02, get y() { return v.y; }, set y(t) { v.y = t; } })), A);
          if (hi && k === 2) Sh(warp(arc([[r1 + 0.002, y - h], [r1, y - h + 0.01]], mid - half, half * 2, 12).scale(1.1, 1, 1).translate(0, 0, side * 0.02), (v) => leafPoint(mid, half, 0.045, y - h - 0.001, 0.02)({ x: v.x / 1.1, z: v.z - side * 0.02, get y() { return v.y; }, set y(t) { v.y = t; } })), T);
          y -= h * 0.55; r += 0.007;
        }
        Sh(new THREE.ConeGeometry(0.02, 0.13, q(5)).scale(1, 1, 0.5).translate(0, 0.065, 0).rotateZ(0.7).rotateX(side * 0.5).translate(-0.01, 0.04, side * 0.05), A);   // gai vuốt ra sau
      });
    },
  },
  "giap-tay-nu": {
    slot: "tay", vi: "Giáp cẳng tay có cánh nhọn ở khuỷu", build({ S, tiny, lp, q, arms }) {
      const A = { color: S.armor, region: "plain", mat: 1 };
      arms(({ E }) => {
        E(shell(lp([[0.034, -0.215], [0.036, -0.16], [0.043, -0.08], [0.046, -0.02]]), 0.95, q(12)), A);
        if (!tiny) E(new THREE.ConeGeometry(0.03, 0.09, 4).scale(0.4, 1, 1).translate(0, 0.045, 0).rotateZ(2.4).translate(-0.03, -0.01, 0), A);   // cánh nhọn sau khuỷu
      });
    },
  },
  "gang-vuot": {
    slot: "tay", vi: "Găng sắt có vuốt nhọn", build({ S, low, hi, tiny, lp, q, arms }) {
      const A = { color: S.armor, region: "plain", mat: 1 };
      arms(({ E, Hd: Hd0, side }) => {
        const Hd = (g, o) => Hd0(g.scale(1.2, 1.2, 1.2), o);              // bàn tay to hơn 20% cho cân cẳng tay giáp
        E(shell(lp([[0.056, -0.25], [0.045, -0.222], [0.037, -0.19]]), 0.95, q(12)), A);   // cổ găng loe
        Hd(ball(0.031, 0.004, -0.044, 0, 0.92, 1.35, 0.5, q(10), q(6)), A);  // mu bàn tay
        if (tiny) return;
        if (low) { Hd(ball(0.027, 0.0, -0.097, -side * 0.004, 0.95, 1.3, 0.4, 6, 4), A); return; }
        [[0.022, 0.06], [0.0075, 0.068], [-0.0075, 0.064], [-0.021, 0.052]].forEach(([x, L], k) => {
          const r = 0.0075 - k * 0.0004, y0 = -0.08;
          Hd(new THREE.CapsuleGeometry(r, L * 0.45 - r, 1, 5).translate(x, y0 - L * 0.22, 0), A);
          const tip = new THREE.CapsuleGeometry(r * 0.9, L * 0.35 - r, 1, 5).translate(0, -L * 0.2, 0);
          Hd(tip.rotateX(side * 0.5).translate(x, y0 - L * 0.44 + r, 0), A);
          Hd(new THREE.ConeGeometry(r * 0.85, 0.028, 4).rotateX(Math.PI).translate(0, -L * 0.4 - 0.012, 0).rotateX(side * 0.5).translate(x, y0 - L * 0.44 + r, 0), A);   // vuốt
        });
        Hd(new THREE.CapsuleGeometry(0.008, 0.032, 1, 5).translate(0, -0.016, 0).rotateZ(0.3).rotateX(side * 0.3).translate(0.024, -0.034, -side * 0.012), A);   // ngón cái
      });
    },
  },
  "dai-la": {
    slot: "hông", vi: "Lá giáp rủ 2 bên hông (nhọn đầu)", build({ S, hi, tiny, lp, q, B, T }) {
      const A = { color: S.armor, region: "plain", mat: 1, skirt: true };
      for (const sd of [-1, 1]) for (const [k, top, len, off] of tiny ? [[0, 0.04, 0.3, 0]] : [[0, 0.04, 0.34, -0.35], [1, 0.03, 0.3, 0.35], [2, 0.02, 0.24, 0]]) {
        const mid = (sd > 0 ? 0 : Math.PI) + off * sd * -1, half = 0.42;
        B(warp(arc(lp([[0.175 + k * 0.004, top - len], [0.16, top - len * 0.5], [0.13, top]]), mid - half, half * 2, q(6)).scale(0.8, 1, 1), (v) => {
          const ang = Math.atan2(v.x / 0.8, v.z), d = Math.min(1, Math.abs(Math.atan2(Math.sin(ang - mid), Math.cos(ang - mid))) / half);
          v.y -= 0.07 * (1 - d) * smooth01(top - len * 0.4, top - len, v.y);
        }), A);
        if (hi && k === 2) B(arc([[0.164, top - 0.01], [0.15, top - 0.02]], mid - half, half * 2, 6).scale(0.8, 1, 1), { ...T, skirt: true });
      }
    },
  },
  "vat-do": {
    slot: "hông", vi: "Vạt vải đỏ dài phía trước (đuôi nhọn)", build({ S, tiny, B }) {
      const red = { color: S.cloth ?? 0x7a1216, region: "cloth", skirt: true };
      B(warp(new THREE.PlaneGeometry(0.15, 0.58, 1, tiny ? 2 : 8).rotateY(Math.PI / 2).translate(0.112, -0.21, 0), (v) => {
        const t = smooth01(0.08, -0.5, v.y);
        v.z *= 1 - 0.4 * t; v.x += 0.012 * t;                              // hẹp dần, hơi xoè ra trước theo đùi
        if (t > 0.9) v.y -= 0.06 * (1 - Math.abs(v.z) / 0.05);
      }), red);
      B(warp(new THREE.PlaneGeometry(0.15, 0.4, 1, tiny ? 2 : 6).rotateY(-Math.PI / 2).translate(-0.118, -0.14, 0), (v) => { const t = smooth01(0.06, -0.34, v.y); v.z *= 1 - 0.4 * t; v.x -= 0.03 * t; }), red);   // vạt sau ngắn
    },
  },
  "ung-cao": {
    slot: "chân", vi: "Ủng cao quá gối, ốp gối nhọn nhô trước, mũi nhọn, gót cao", build({ S, hi, tiny, lp, q, legs }) {
      const A = { color: S.armor, region: "plain", mat: 1 }, L = { color: S.boots2 ?? 0x1a1414, region: "leather" }, th = RIG.D.thigh;
      legs(({ Hp, N, F }) => {
        // ống ủng: cổ chân nhỏ -> bắp chân -> dưới gối thắt -> trùm gối
        N(warp(shell(lp([[0.031, -0.405], [0.034, -0.34], [0.047, -0.25], [0.05, -0.17], [0.043, -0.08], [0.048, -0.02], [0.054, 0.03]]), 0.97, q(14)), (v) => {
          if (v.x < 0) v.x *= 1 + 0.3 * smooth01(-0.32, -0.22, v.y) * (1 - smooth01(-0.14, -0.06, v.y));   // bắp chân
        }), L);
        if (!tiny) Hp(shell(lp([[0.052, -th - 0.02], [0.058, -th + 0.04], [0.064, -th + 0.1]]), 0.97, q(14)), L);   // cổ ủng trên gối (theo đùi, khỏi xuyên khi gập gối)
        // ốp gối: bầu ôm gối nhô ra trước, mũi nhọn chĩa lên
        N(warp(arc(lp([[0.058, -0.085], [0.07, -0.025], [0.073, 0.03], [0.066, 0.08]]), Math.PI / 2 - 0.95, 1.9, q(8)), (v) => {
          const c = Math.max(0, 1 - Math.abs(v.z) / 0.05);
          v.x += 0.02 * c * Math.exp(-(((v.y + 0.005) / 0.05) ** 2)) + 0.004;
          if (v.y > 0.02) { v.y += 0.065 * c * c; v.x += 0.012 * c * c; }   // mũi nhọn chĩa lên, hơi ra trước
        }), A);
        F(cyl(0.036, 0.033, 0.06, -0.02, q(10), false), L);                  // cổ ủng nối xuống bàn
        // bàn ủng gót cao: gót nhấc lên ~3,5 cm, mu dốc xuống, mũi nhọn chạm đất
        F(warp(shoeGeo(0.21, 0.05, 0.064, hi ? 6 : 2), (v) => {
          if (v.x > -0.01) v.z *= 1 - 0.85 * smooth01(-0.01, 0.105, v.x) ** 0.8;   // mũi thon nhọn
          v.y += 0.036 * smooth01(0.07, -0.04, v.x);
          if (v.y > 0 && v.x > -0.02) v.y -= 0.012 * smooth01(-0.02, 0.06, v.x);   // mu bàn chân dốc
        }).translate(0.045, -0.055, 0), L);
        if (!tiny) F(cyl(0.011, 0.018, 0.036, -0.062, q(6), false).scale(1, 1, 0.85).translate(-0.042, 0, 0), A);   // gót nhọn
      });
    },
  },
  "ao-choang-rach": {
    slot: "lưng", vi: "Áo choàng dài xẻ 6 dải nhọn", build({ S, tiny, on }) {
      const C = { color: S.cape ?? S.plume, region: "cloth", flare: true }, n = tiny ? 3 : 5, W = 0.46;
      for (let k = 0; k < n; k++) {
        const zc = ((k + 0.5) / n - 0.5) * W, Lk = 1.08 + [0.06, 0.16, 0.0, 0.2, 0.1][k % 5] * (tiny ? 0 : 1);
        on(RIG.cape)(warp(new THREE.PlaneGeometry(W / n + 0.006, Lk, 2, tiny ? 2 : 8).rotateY(-Math.PI / 2).translate(-0.03, -Lk / 2, 0), (v) => {
          const t = -v.y / Lk, lo = smooth01(0.45, 1, t);                   // 0 ở vai -> 1 ở đuôi; nửa dưới mới xẻ
          v.z = zc * (1 + 0.25 * t) + v.z * (1 - 0.92 * lo * lo);           // xoè nhẹ, đuôi thon nhọn
          v.x -= 0.02 * Math.sin(k * 2.1 + t * 4) * t;                       // gợn vải
        }), C);
      }
    },
  },
});
// Lắp các mảnh theo danh sách tên (bỏ qua tên không có trong kho)
function gearParts(S0, K, skin, low, on) {
  const S = K.colors ? { ...S0, ...K.colors } : S0;
  const hi = !low, tiny = low === 2, q = (n) => (low ? Math.max(3, Math.round(n / (tiny ? 3 : 2))) : n);
  const lp = (prof) => (!low ? prof : prof.filter((_, i) => i === 0 || i === prof.length - 1 || (tiny ? i === prof.length >> 1 : i % 2 === 0)));
  const c = {
    S, K, skin, low, hi, tiny, q, lp, on, B: on(RIG.body), H: on(RIG.head),
    P: (o = {}) => ({ color: S.armor, region: "dplate", mat: 1, ...o }), M: { color: S.robe, region: "mail", mat: 1 }, T: { color: S.trim, region: "dtrim", mat: 1 }, DARK: { color: 0x050505 },
    arms: (fn) => RIG.arms.forEach(({ sh, el, hand }, i) => fn({ A: on(sh), E: on(el), Hd: on(hand), side: i ? 1 : -1 })),
    legs: (fn) => RIG.legs.forEach(({ hp, kn, ft }, i) => fn({ Hp: on(hp), N: on(kn), F: on(ft), side: i ? 1 : -1 })),
    has: (name) => K.parts.includes(name),
    sdf: (key, prims, cell, uvFn, opt) => on(null)(sdfPart(RIG, `${key}-${K.body ?? "m"}-${cell}`, prims, cell, uvFn), { ...opt, pre: true }),
  };
  if (!globalThis.GEAR_LOG) { for (const name of K.parts) GEAR[name]?.build(c); return; }
  const tally = {}; let cur = "";                                         // đếm tam giác từng mảnh (bật globalThis.GEAR_LOG)
  const on2 = (bone) => (geo, opt) => { tally[cur] = (tally[cur] ?? 0) + (geo.index ? geo.index.count : geo.attributes.position.count) / 3; on(bone)(geo, opt); };
  Object.assign(c, { on: on2, B: on2(RIG.body), H: on2(RIG.head), sdf: (key, prims, cell, uvFn, opt) => on2(null)(sdfPart(RIG, `${key}-${K.body ?? "m"}-${cell}`, prims, cell, uvFn), { ...opt, pre: true }),
    arms: (fn) => RIG.arms.forEach(({ sh, el, hand }, i) => fn({ A: on2(sh), E: on2(el), Hd: on2(hand), side: i ? 1 : -1 })),
    legs: (fn) => RIG.legs.forEach(({ hp, kn, ft }, i) => fn({ Hp: on2(hp), N: on2(kn), F: on2(ft), side: i ? 1 : -1 })) });
  for (const name of K.parts) { cur = name; GEAR[name]?.build(c); }
  console.log(`PROBE mảnh (mức ${low}): ` + Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(" · "));
}

// ---------- Gộp mảnh: chuyển về toạ độ gốc (tư thế nghỉ), gắn trọng số xương, màu, ô ảnh dán ----------
const _v = new THREE.Vector3();
function bake([geo0, bone, { color = 0xffffff, region = "plain", mat = 0, skirt = false, flare = false, uvs: [su, sv] = [1, 1], pre = false }]) {
  const tile = region === "tile", [rx, ry, rw, rh] = REGION[tile ? "plain" : region];
  if (pre) {                                                             // khối đã ở toạ độ gốc + đã gắn xương (da liền dựng bằng anatomy.js): chỉ đặt ô ảnh + màu
    const geo = geo0.clone(), uv = geo.attributes.uv, n = uv.count, col = new Float32Array(n * 3), c = new THREE.Color(color);
    const cl = (x) => Math.min(1, Math.max(0, x));
    for (let i = 0; i < n; i++) { c.toArray(col, i * 3); if (!tile) uv.setXY(i, (rx + rw * (0.02 + cl(uv.getX(i)) * su * 0.96)) / AW, 1 - (ry + rh * (0.98 - cl(uv.getY(i)) * sv * 0.96)) / AH); }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return [geo, mat];
  }
  const bi = RIG.bidx.get(bone), geo = geo0.clone().applyMatrix4(RIG.rest[bi]);
  if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);   // khối đa diện không có chỉ số -> gộp chung được
  const n = geo.attributes.position.count, P = geo.attributes.position;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), c = new THREE.Color(color);
  const uv = geo.attributes.uv;
  const hL = RIG.bidx.get(RIG.legs[0].hp), hR = RIG.bidx.get(RIG.legs[1].hp), bI = RIG.bidx.get(RIG.body);
  for (let i = 0; i < n; i++) {
    c.toArray(col, i * 3);
    uv.setXY(i, (rx + rw * (0.02 + uv.getX(i) * su * 0.96)) / AW, 1 - (ry + rh * (0.98 - uv.getY(i) * sv * 0.96)) / AH);   // uvs: chỉ dùng 1 phần ô (miếng nhỏ khỏi bị vảy li ti)
    _v.fromBufferAttribute(P, i);
    if (skirt) {                                                          // vạt áo: càng xuống càng theo đùi; giữa 2 chân chia đôi
      const down = THREE.MathUtils.clamp((0.02 - _v.y) / 0.32, 0, 1), right = THREE.MathUtils.clamp(0.5 + _v.z / 0.14, 0, 1);
      si.set([bI, hL, hR, 0], i * 4); sw.set([1 - down, down * (1 - right), down * right, 0], i * 4);
    } else if (flare && _v.y < 0.2) {                                     // áo choàng: mép dưới xoè ra sau
      P.setX(i, _v.x - (0.2 - _v.y) * 0.12);
      si[i * 4] = bi; sw[i * 4] = 1;
    } else { si[i * 4] = bi; sw[i * 4] = 1; }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  return [geo, mat];
}
// Khối hình mẫu theo (loại lính, tộc, vũ khí, khiên, độ chi tiết): dựng 1 lần, mọi lính cùng bộ dùng chung
const TPL = new Map();
function template(key, S, K, skin, weaponKind, hasShield, low) {
  let t = TPL.get(key);
  if (t) return t;
  RIG = RIGS[K.body ?? "m"];
  const parts = [], on = (bone) => (geo, opt = {}) => parts.push([geo, bone, opt]);
  if (K.parts) gearParts(S, K, skin, low, on); else bodyParts(S, K, skin, low, on);
  if (weaponKind) weaponParts(weaponKind, S, on(WEAPON_SPEC[weaponKind].hand ? RIG.wpn : RIG.wpnL));
  if (hasShield) {
    parts.push([box(0.46, 0.62, 0.035), RIG.shield, { region: "shield" }]);
    if (!low) parts.push([ball(0.05, 0, 0, -0.03, 1, 1, 0.5, 8, 4), RIG.shield, { color: S.trim, mat: 1 }]);
  }
  const baked = parts.map(bake), used = [0, 1, 2].filter((m) => baked.some(([, k]) => k === m));
  const geo = mergeGeometries(used.map((m) => mergeGeometries(baked.filter(([, k]) => k === m).map(([g]) => g))), true);
  t = { geo, used, tris: geo.index.count / 3 };
  TPL.set(key, t);
  return t;
}

// ---------- Vẽ cả đám (crowd) ----------
// Mỗi (loại lính, tộc, vũ khí, khiên, độ chi tiết) là 1 "lô": 1 mesh dùng chung khối hình mẫu, vẽ n bản sao (instancing) trong 1-2 lệnh vẽ.
// Ma trận xương của mọi lính trong lô nằm trong 1 ảnh số: mỗi hàng 1 lính = NB xương + 1 ma trận gốc người (toạ độ thế giới);
// card đồ hoạ tự uốn từng bản sao theo hàng của nó (gl_InstanceID). Lính ngoài khung nhìn không vẽ; xa hơn LOD_DIST dùng bản nhẹ.
//   scene.add(crowd.group);  mỗi khung hình trước renderer.render: crowd.update(camera)
export const LOD_DIST = 32, LOD_FAR = 55;                               // xa hơn LOD_DIST: bản nhẹ · xa hơn LOD_FAR: bản rất nhẹ
const SLOTS = NB + 1, ALL = new Set(), batches = new Map(), metalMats = [];
let envTex;                                                               // undefined: chưa dựng · null: đang dựng
function patch(mat, uni) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.crowdBones = uni;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec4 skinIndex;
attribute vec4 skinWeight;
uniform highp sampler2D crowdBones;
mat4 crowdBone(int i) { int x = i * 4, y = gl_InstanceID; return mat4(texelFetch(crowdBones, ivec2(x, y), 0), texelFetch(crowdBones, ivec2(x + 1, y), 0), texelFetch(crowdBones, ivec2(x + 2, y), 0), texelFetch(crowdBones, ivec2(x + 3, y), 0)); }
mat4 crowdSkin() {
  mat4 m = crowdBone(int(skinIndex.x));                                   // phần lớn điểm theo 1 xương: đọc 1 ma trận
  if (skinWeight.x < 0.999) m = skinWeight.x * m + skinWeight.y * crowdBone(int(skinIndex.y)) + skinWeight.z * crowdBone(int(skinIndex.z));
  return crowdBone(${NB}) * m;
}`)
      .replace("void main() {", "void main() {\n  mat4 crowdM = crowdSkin();")             // tính 1 lần, dùng cho cả vị trí lẫn pháp tuyến
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n  objectNormal = mat3(crowdM) * objectNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed = (crowdM * vec4(transformed, 1.0)).xyz;");
  };
  mat.customProgramCacheKey = () => "soldier-crowd";
  return mat;
}
// lần vẽ đầu: dựng ảnh trời phản chiếu cho kim loại (cần renderer; đợi khung hình đó vẽ xong)
function envHook(r) {
  if (envTex !== undefined) return;
  envTex = null;
  queueMicrotask(() => { envTex = outdoorEnv(r); metalMats.forEach((m) => { m.envMap = envTex; m.needsUpdate = true; }); });
}
function getBatch(r, lod) {
  const key = r.key + "|" + lod;
  let b = batches.get(key);
  if (b) return b;
  const t = template(key, r.S, r.K, r.skin, r.weaponKind, r.hasShield, lod);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = t.geo.index;
  for (const n in t.geo.attributes) geo.setAttribute(n, t.geo.attributes[n]);
  t.geo.groups.forEach((gr, i) => geo.addGroup(gr.start, gr.count, i));
  geo.instanceCount = 0;
  const uni = { value: null }, mats = t.used.map((m) => patch(getMats()[m].clone(), uni));
  t.used.forEach((m, i) => { if (m >= 1) { metalMats.push(mats[i]); if (envTex) mats[i].envMap = envTex; } });
  const mesh = new THREE.Mesh(geo, mats);
  mesh.frustumCulled = false;                                             // tự cắt từng lính trong update
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uni);
  mesh.onBeforeRender = envHook;
  crowdGroup.add(mesh);
  b = { mesh, geo, uni, cap: 0, data: null, tex: null, list: [], tris: t.tris };
  batches.set(key, b);
  return b;
}
function ensure(b, n) {                                                   // ảnh số đủ hàng cho n lính (nhân đôi khi thiếu)
  if (n <= b.cap) return;
  b.cap = Math.max(16, 2 ** Math.ceil(Math.log2(n)));
  b.tex?.dispose();
  b.data = new Float32Array(SLOTS * 16 * b.cap);
  b.tex = new THREE.DataTexture(b.data, SLOTS * 4, b.cap, THREE.RGBAFormat, THREE.FloatType);
  b.uni.value = b.tex;
}
const shown = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o.isScene) return true; } return false; };
const crowdGroup = new THREE.Group();
crowdGroup.name = "soldier-crowd";
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere(), _cam = new THREE.Vector3(), _m = new THREE.Matrix4();
export const crowd = {
  group: crowdGroup,
  stats: { total: 0, drawn: 0, low: 0, calls: 0, tris: 0 },
  update(camera) {
    camera.updateMatrixWorld();
    _fr.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    _cam.setFromMatrixPosition(camera.matrixWorld);
    const now = performance.now() / 1000, st = this.stats;
    for (const b of batches.values()) b.list.length = 0;
    st.drawn = st.low = 0;
    for (const r of ALL) {
      r.vis = false;
      if (!shown(r.root)) { if (!r.root.parent && ++r.orphan > 600) ALL.delete(r); continue; }   // bỏ hẳn lính đã gỡ khỏi cảnh lâu
      r.orphan = 0;
      r.root.updateWorldMatrix(true, false);
      _sp.center.set(0, 0.1, 0).applyMatrix4(r.root.matrixWorld); _sp.radius = 2.2;
      if (!(r.vis = _fr.intersectsSphere(_sp))) continue;
      const d = r.dist = _sp.center.distanceTo(_cam), lod = d > LOD_FAR ? 2 : d > LOD_DIST ? 1 : 0;
      r.pose(now, d);
      getBatch(r, lod).list.push(r);
      st.drawn++; st.low += lod > 0;
    }
    st.calls = st.tris = 0;
    for (const b of batches.values()) {
      const n = b.list.length;
      b.geo.instanceCount = n; b.mesh.visible = n > 0;
      if (!n) continue;
      ensure(b, n);
      b.list.forEach((r, i) => { const o = i * SLOTS * 16; b.data.set(r.mats, o); r.root.matrixWorld.toArray(b.data, o + NB * 16); });
      b.tex.needsUpdate = true;
      st.calls += b.mesh.material.length; st.tris += b.tris * n;
    }
    st.total = ALL.size;
  },
};

// ---------- Tạo lính ----------
// Giữ đúng cách dùng của characters.js: userData.setPose / update / arms / legs / body / head / legLen / equip / equipShield.
export function makeSoldier({ kind = "spearman", style = "kingdom", seed = 1 } = {}) {
  const S = typeof style === "string" ? STYLES[style] : style, K = KITS[kind] ?? KITS.spearman;
  let s = (seed * 7919 + 13) % 2147483647 || 7;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const R0 = RIGS[K.body ?? "m"], { root, skel, bones, body, head, cape, arms, legs, wpn, wpnL, shield } = makeRig(R0.D);
  skel.updateMatrixWorld = () => {};                                      // three.js khỏi tính lại xương mỗi khung hình (crowd tính khi cần)
  skel.visible = false;                                                   // và khỏi duyệt qua khi vẽ
  // màu da theo loại lính (khối hình dùng chung cả loại)
  const skin = SKINS[[...kind].reduce((a, ch) => a + ch.charCodeAt(0), 0) % SKINS.length];
  const rel = bones.map(() => new THREE.Matrix4());
  const rig = {
    root, S, K, skin, kind, styleKey: typeof style === "string" ? style : style.id ?? "custom",
    weaponKind: null, hasShield: false, key: "", last: -1, orphan: 0, mats: new Float32Array(NB * 16), vis: true, dist: 0,
    // khung hình này crowd có lấy dáng không (ngoài khung nhìn / xa mà chưa tới lượt -> update() khỏi tính)
    idle(now) { return !this.vis || (this.dist >= 25 && now - this.last < (this.dist < 50 ? 1 / 30 : 1 / 12)); },
    // ma trận xương theo gốc người; càng xa càng tính thưa (gần: mọi khung hình, 25-50 m: 30 lần/giây, xa hơn: 12 lần/giây)
    pose(now, d) {
      if (now - this.last < (d < 25 ? 0 : d < 50 ? 1 / 30 : 1 / 12)) return;
      this.last = now;
      for (let i = 0; i < NB; i++) {
        const b = bones[i], p = R0.parent[i];
        b.updateMatrix();
        if (p < 0) rel[i].copy(b.matrix); else rel[i].multiplyMatrices(rel[p], b.matrix);
        _m.multiplyMatrices(rel[i], R0.restInv[i]).toArray(this.mats, i * 16);
      }
    },
  };
  const rekey = () => { rig.key = `${kind}|${rig.styleKey}|${rig.weaponKind}|${rig.hasShield ? 1 : 0}`; rig.last = -1; };

  // vũ khí giả: thay cho mesh của weapons.js (ready xoay xương vũ khí, visible = ẩn / hiện bằng thu nhỏ xương)
  function equip(kindW) {
    const W = WEAPON_SPEC[kindW];
    if (!W) return null;
    rig.weaponKind = kindW;
    rekey();
    const bone = W.hand ? wpn : wpnL, other = W.hand ? wpnL : wpn;
    other.scale.setScalar(1); other.rotation.set(0, 0, 0);
    const proxy = {
      get visible() { return bone.scale.x > 0.5; },
      set visible(on) { bone.scale.setScalar(on ? 1 : 1e-3); },
      removeFromParent() { rig.weaponKind = null; rekey(); },
      rotation: bone.rotation,
    };
    const weapon = { kind: kindW, ...W, mesh: proxy, ready(on) { bone.rotation.z = HOLD[kindW][on ? 1 : 0]; } };
    weapon.ready(false);
    root.userData.weapon = weapon;
    return weapon;
  }
  function equipShield() { rig.hasShield = true; rekey(); root.userData.shield = shield; return shield; }

  // ----- Dáng (giống characters.js) -----
  const legLen = R0.legLen * (K.scale ?? 1);
  root.scale.setScalar(K.scale ?? 1);                                     // hắc kỵ sĩ cao hơn lính thường
  const POSES = {
    stand: { lean: 0, sh: 0.05, el: 0.15, hp: 0, kn: 0, spread: 0.12 },
    walk: { lean: -0.05, sh: 0, el: 0.3, hp: 0, kn: 0, spread: 0.1 },
    wave: { lean: 0, sh: 0.05, el: 0.15, hp: 0, kn: 0, spread: 0.12 },
    sit: { lean: 0.1, sh: 1.0, el: 0.55, hp: Math.PI / 2, kn: -Math.PI / 2 + 0.05, spread: 0.14 },
    sitLow: { lean: 0.3, sh: 1.25, el: 0.35, hp: Math.PI / 2 + 0.25, kn: -0.75, spread: 0.14 },
    ride: { lean: -0.15, sh: 1.0, el: 0.45, hp: Math.PI / 2 - 0.15, kn: -1.45, spread: 0.3 },
    aim: { lean: -0.04, sh: 1.45, el: 0.12, hp: 0, kn: 0, spread: 0.14 },
  };
  let poseName = "stand";
  function setPose(name) {
    const pose = POSES[name] || POSES.stand, sp = pose.spread + (K.armor === "heavy" ? 0.08 : K.armor === "plate" ? 0.14 : 0);
    poseName = name;
    rig.last = -1;
    body.rotation.z = pose.lean;
    arms.forEach(({ sh, el, hand }, i) => { sh.rotation.set((i ? -1 : 1) * sp, 0, pose.sh); el.rotation.set(0, 0, pose.el); hand.rotation.set(0, 0, name.startsWith("sit") || name === "ride" ? 0.3 : 0.05); });
    legs.forEach(({ hp, kn, ft }, i) => { hp.rotation.set((i ? -1 : 1) * (name === "ride" ? 0.25 : 0.04), 0, pose.hp); kn.rotation.z = pose.kn; ft.rotation.z = -(pose.hp + pose.kn) * (name === "sitLow" ? 0.6 : 0.95); });
    root.userData.poseName = name;
  }
  const phase = rand() * 10;
  let moving = 0, acc = 0;
  function update(dt, t) {
    acc += dt;
    if (rig.idle(performance.now() / 1000)) return;
    dt = acc; acc = 0;
    t += phase;
    moving += ((poseName === "walk" ? 1 : 0) - moving) * Math.min(1, dt * 4);
    body.scale.y = 1 + Math.sin(t * 2) * 0.006;                           // thở
    head.rotation.y = Math.sin(t * 0.4) * 0.25;                           // nhìn quanh
    if (poseName === "walk") {
      const w = Math.sin(t * 6);
      legs.forEach(({ hp, kn }, i) => { hp.rotation.z = (i ? 1 : -1) * w * 0.45; kn.rotation.z = -Math.max(0, (i ? -1 : 1) * w) * 0.7; });
      arms.forEach(({ sh, el }, i) => { sh.rotation.z = (i ? -1 : 1) * w * 0.4; el.rotation.z = 0.25 + Math.max(0, (i ? -1 : 1) * w) * 0.35; });
      body.rotation.y = w * 0.07;
    } else body.rotation.y *= 0.9;
    if (K.cape || K.parts?.some((n) => n.startsWith("ao-choang"))) cape.rotation.z = -(0.08 + moving * 0.3 + Math.sin(t * 3) * 0.04) - (poseName === "ride" ? 0.5 : 0);   // áo choàng bay ra sau
  }

  rekey();
  setPose("stand");
  ALL.add(rig);
  Object.assign(root.userData, {
    kind: "person", en: "Soldier", vi: "Lính", soldier: kind,
    setPose, update, legLen, arms, legs, body, head, equip, equipShield,
    tris: (lod = 0) => template(rig.key + "|" + lod, S, K, skin, rig.weaponKind, rig.hasShield, lod).tris,   // số tam giác theo mức 0 / 1 / 2
  });
  return root;
}
