// Thư viện nhân vật (giống thật): thân, tay, chân, đầu là bề mặt liền khối dựng theo xương (organic.js: loft),
// quần áo vẽ thành ảnh vải phủ lên (cổ áo, nẹp nút, thắt lưng, sọc / ca rô), mặt có mắt - mi - lông mày - mũi - môi - tai,
// bàn tay có 5 ngón, giày có đế. Có khớp vai - khuỷu - hông - gối - cổ để tạo dáng.
// Áo có gấu, cổ áo, cổ tay nổi khối; đồ mặc thêm (giáp, mũ sắt, áo choàng, ống tên...) khai báo ở OUTFITS[..].gear, dựng bằng gear.js.
//   const p = makePerson({ age: "adult", gender: "f", outfit: "driver", seed: 3 });
//   p.userData.setPose("stand" | "walk" | "wave" | "sit" | "sitLow" | "ride");   p.userData.update(dt, t) mỗi khung hình
//   standAt(p, x, y, z)          -> đặt đứng trên mặt đất (gốc người ở giữa hông)
//   randomPerson(seed, { outfit, age, gender })
//   addDriver(xe, { seed })      -> đặt tài xế / người cưỡi vào chỗ ngồi đánh dấu trong xe (seatAt trong vehicles.js)
// Quy ước giống thư viện xe: mét, mặt người hướng +x, bên phải là +z, trục y hướng lên.
import { THREE, mergeTree } from "./core.js";
import { mergeRigid } from "./rigidmerge.js";
import { loft } from "./organic.js";
import { applyGear, hidesHair, hasHeadgear, shellGeo, at as stAt, limb } from "./gear.js";

// ---------- Vật liệu ----------
const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const plain = (color, rough = 0.6, metal = 0) => memo(`p${color}|${rough}|${metal}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
const css = (c) => "#" + new THREE.Color(c).getHexString();
function rng(seed) { let s = Math.abs(Math.floor(seed)) % 2147483647 || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// Ảnh vải phủ lên 1 bộ phận: u = dọc theo bộ phận (0 -> 1), v = vòng quanh (thân: 0 = lưng, 0.5 = ngực; tay chân: 0 = phía trước)
//   bands: [[u0, u1, màu, kiểu]] kiểu: "plain" | "stripes" | "check" | "skin" ; placket: nẹp nút giữa ngực; belt: [u0, u1]; collar: u bắt đầu cổ áo
function clothMaterial(o) {
  return memo("c" + JSON.stringify(o), () => {
    const W = 256, H = 128, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d"), r = rng(o.seed || 3);
    o.bands.forEach(([u0, u1, color, kind]) => {
      const x0 = u0 * W, w = (u1 - u0) * W;
      g.fillStyle = css(color); g.fillRect(x0, 0, w, H);
      if (kind === "skin") return;
      const dark = new THREE.Color(color).multiplyScalar(0.78), light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25);
      if (kind === "stripes") { g.fillStyle = css(o.accent ?? dark); for (let y = 0; y < H; y += 10) g.fillRect(x0, y, w, 4); }
      if (kind === "check") { g.fillStyle = css(o.accent ?? dark); g.globalAlpha = 0.45; for (let y = 0; y < H; y += 16) g.fillRect(x0, y, w, 6); for (let x = x0; x < x0 + w; x += 16) g.fillRect(x, 0, 6, H); g.globalAlpha = 1; }
      // sợi vải + nếp nhăn nhẹ
      for (let i = 0; i < w * 2; i++) { g.fillStyle = r() < 0.5 ? css(dark) : css(light); g.globalAlpha = 0.18; g.fillRect(x0 + r() * w, r() * H, 1 + r() * 3, 1); }
      g.globalAlpha = 0.12; g.fillStyle = css(dark);
      for (let i = 0; i < w / 18; i++) g.fillRect(x0 + r() * w, 0, 2, H);
      g.globalAlpha = 1;
    });
    if (o.belt) { g.fillStyle = css(o.beltColor ?? 0x3e2723); g.fillRect(o.belt[0] * W, 0, (o.belt[1] - o.belt[0]) * W, H); g.fillStyle = "#c9a227"; g.fillRect(o.belt[0] * W, H * 0.47, (o.belt[1] - o.belt[0]) * W, H * 0.06); }
    if (o.placket) {                                       // nẹp áo + hàng nút ở giữa ngực (v = 0.5)
      const [a, b] = o.placket;
      g.fillStyle = css(new THREE.Color(o.shirt).multiplyScalar(0.85)); g.fillRect(a * W, H * 0.49, (b - a) * W, H * 0.02);
      g.fillStyle = "#f1f3f5"; for (let u = a + 0.03; u < b; u += 0.08) { g.beginPath(); g.arc(u * W, H * 0.505, 1.6, 0, Math.PI * 2); g.fill(); }
    }
    if (o.collar != null) { g.fillStyle = css(o.collarColor ?? new THREE.Color(o.shirt).multiplyScalar(0.9)); g.fillRect(o.collar * W, 0, W - o.collar * W, H); }
    if (o.reflect) o.reflect.forEach((u) => { g.fillStyle = "#e9ecef"; g.fillRect(u * W, 0, 5, H); });
    if (o.logo) { g.fillStyle = css(o.logo); g.fillRect(0.72 * W, H * 0.58, 10, 8); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide });
  });
}
const skinMat = (color) => memo(`s${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0 }));
// Tóc: ảnh sợi tóc chạy dọc
function hairMat(color) {
  return memo(`h${color}`, () => {
    const c = document.createElement("canvas"); c.width = 128; c.height = 128;
    const g = c.getContext("2d"), r = rng(color);
    g.fillStyle = css(color); g.fillRect(0, 0, 128, 128);
    const base = new THREE.Color(color);
    for (let i = 0; i < 500; i++) {
      g.strokeStyle = css(base.clone().multiplyScalar(0.65 + r() * 0.7)); g.globalAlpha = 0.5; g.lineWidth = 1;
      const x = r() * 128; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 10, 40, x + (r() - 0.5) * 10, 90, x + (r() - 0.5) * 8, 128); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide });
  });
}

// ---------- Khối cơ bản ----------
function mesh(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o; }
const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1, seg = 14) => { const o = mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7 | 0)), m, x, y, z); o.scale.set(sx, sy, sz); return o; };
function joint(parent, x, y, z) { const j = new THREE.Group(); j.position.set(x, y, z); j.userData.static = true; parent.add(j); return j; }
const scaled = (st, k) => st.map(([x, y, a, b, c]) => [x * k, y * k, a * k, b * k, c * k]);
const grow = (st, d) => st.map(([x, y, a, b, c]) => [x, y, a + d, b + d, c + d]);

// ---------- Bảng màu, trang phục ----------
export const SKINS = [0xf6d5b8, 0xeec4a0, 0xdcae88, 0xc08a62, 0x8d5a3b];
export const HAIR_COLORS = [0x1b1714, 0x3b2a20, 0x5c4033, 0x8a6a4f, 0xc9a66b, 0xb0b0b0, 0xe8e8e8];
const SHIRTS = [0xe63946, 0x457b9d, 0x2a9d8f, 0xf4a261, 0x6a4c93, 0xffbe0b, 0x06d6a0, 0xff70a6, 0x3a86ff, 0xf1faee, 0x8d99ae];
const PANTS = [0x1d3557, 0x264653, 0x495057, 0x6d4c41, 0x2b2d42, 0x3d5a80, 0xc2b280];
const EYES = [0x3b2314, 0x2b1a10, 0x4a2f1b, 0x1b1b1b];

export const OUTFITS = {
  casual: {},
  driver: { shirt: 0x457b9d, pants: 0x1d3557, hat: "cap", hatColor: 0x1d3557, long: true, collar: true, buttons: true },
  rider: { shirt: 0x2b2d42, pants: 0x1d3557, helmet: true, long: true },
  worker: { shirt: 0xff7b00, pants: 0x264653, helmet: true, helmetColor: 0xffd60a, vest: 0xffd60a, boots: true },
  mechanic: { shirt: 0x1d4e89, pants: 0x1d4e89, long: true, hat: "cap", hatColor: 0xe63946, collar: true, logo: 0xe63946 },
  police: { shirt: 0x3a5a40, pants: 0x344e41, long: true, hat: "peaked", hatColor: 0x344e41, collar: true, buttons: true, logo: 0xffd166 },
  doctor: { shirt: 0x90e0ef, pants: 0x90e0ef, coat: true },
  fire: { shirt: 0x6b5d3f, pants: 0x6b5d3f, long: true, helmet: true, helmetColor: 0xd62828, vest: 0xffd60a, boots: true },
  farmer: { shirt: 0x99582a, pants: 0x283618, hat: "conical", hatColor: 0xe9d8a6, rolled: true, gear: [["scarf", {}], ["basket", {}]] },
  student: { shirt: 0xf8f9fa, pants: 0x1d3557, scarf: 0xe63946, collar: true, buttons: true },
  // lính (map chiến thuật): áo xanh làng + viền vàng để nhận ra quân mình từ xa; mỗi binh chủng 1 bộ đồ riêng (gear.js)
  spearman: { shirt: 0x2b5fb3, pants: 0x4e3b2a, long: true, boots: true, spread: 0.14,
    gear: [["tunic", {}], ["cuirass", { style: "leather" }], ["helmet", { kind: "nasal", mail: true }], ["bracers", {}], ["belt", { y: 0.02, over: true, pouch: true }]] },
  swordsman: { shirt: 0x2b5fb3, pants: 0x37474f, long: true, boots: true, spread: 0.2,
    gear: [["tunic", { len: 0.24 }], ["cuirass", { style: "plate" }], ["pauldrons", {}], ["bracers", { style: "plate" }], ["greaves", {}], ["tallBoots", {}],
      ["helmet", { kind: "knight", plume: 0xd62828 }], ["cape", {}], ["belt", { y: 0.02, over: true, scabbard: true }]] },
  archer: { shirt: 0x3d6b35, pants: 0x4e342e, long: true, boots: true, spread: 0.13,
    gear: [["tunic", { color: 0x3d6b35, trim: 0x8d6e4a, len: 0.18 }], ["cuirass", { style: "gambeson", color: 0xb59b6a }], ["helmet", { kind: "hood", color: 0x2e5a2a }],
      ["bracers", { only: 0 }], ["quiver", { over: 0.02 }], ["belt", { y: 0.04, over: true, pouch: true }]] },
  ranger: { shirt: 0xb59b6a, pants: 0x6b5b3e, long: true, boots: true, collar: true, buttons: true,
    gear: [["vest", {}], ["helmet", { kind: "bush", color: 0x8a7a52 }], ["belt", { y: 0.1, pouch: true }], ["tallBoots", { color: 0x4e342e }]] },
  cavalry: { shirt: 0x2b5fb3, pants: 0x263238, long: true, boots: true, spread: 0.2,
    gear: [["cuirass", { style: "plate" }], ["pauldrons", {}], ["bracers", { style: "plate" }], ["tallBoots", {}], ["helmet", { kind: "crest", plume: 0xffc107 }], ["cape", { len: 0.4 }]] },
  // anh hùng (heroes.js): mỗi người 1 màu riêng, viền vàng, áo choàng dài - nhìn từ xa là nhận ra
  heroKnight: { shirt: 0x8b1a1a, pants: 0x2b2d42, long: true, boots: true, spread: 0.2,
    gear: [["tunic", { color: 0x8b1a1a, len: 0.26 }], ["cuirass", { style: "plate" }], ["pauldrons", {}], ["bracers", { style: "plate" }], ["greaves", {}], ["tallBoots", {}],
      ["helmet", { kind: "knight", plume: 0xffd166 }], ["cape", { color: 0x8b1a1a, len: 0.62 }], ["belt", { y: 0.02, over: true, scabbard: true }]] },
  heroArcher: { shirt: 0x1f5e3a, pants: 0x3e2723, long: true, boots: true, spread: 0.13,
    gear: [["tunic", { color: 0x1f5e3a, len: 0.2 }], ["cuirass", { style: "leather", color: 0x5d3a1a }], ["helmet", { kind: "hood", color: 0x173f27 }],
      ["bracers", { only: 0 }], ["quiver", { over: 0.02 }], ["cape", { color: 0x1f5e3a, len: 0.5 }], ["tallBoots", {}], ["belt", { y: 0.04, over: true, pouch: true }]] },
  heroHealer: { shirt: 0xf1f3f5, pants: 0xdee2e6, long: true, spread: 0.1,
    gear: [["tunic", { color: 0xf1f3f5, trim: 0x2ec4b6, len: 0.48 }], ["helmet", { kind: "hood", color: 0xe9ecef }], ["cape", { color: 0x2ec4b6, len: 0.66 }],
      ["belt", { y: 0.06, over: true, pouch: true, color: 0x6d4c2f }]] },
  heroRider: { shirt: 0x7f3b08, pants: 0x3e2723, long: true, boots: true, spread: 0.2,
    gear: [["cuirass", { style: "lamellar", color: 0xb5651d }], ["pauldrons", {}], ["bracers", {}], ["tallBoots", {}], ["helmet", { kind: "crest", plume: 0xff6b35 }], ["cape", { color: 0xff6b35, len: 0.5 }]] },
};

// ---------- Hình dáng chuẩn (người lớn nam, cao ~1,75m); [x, y, sau / trước, ngang] ----------
// Thân đi từ đáy chậu lên cổ: "trên" của mặt cắt = phía lưng (-x), "dưới" = phía ngực (+x)
const TORSO_M = [[0, -0.11, 0.02, 0.02, 0.05], [0, -0.07, 0.09, 0.07, 0.15], [0, 0.0, 0.115, 0.085, 0.172], [0, 0.1, 0.092, 0.085, 0.152], [0, 0.2, 0.098, 0.1, 0.158], [0, 0.31, 0.105, 0.115, 0.172], [-0.005, 0.4, 0.098, 0.098, 0.188], [-0.01, 0.46, 0.072, 0.06, 0.172], [-0.01, 0.5, 0.045, 0.045, 0.06]];
const TORSO_F = [[0, -0.11, 0.02, 0.02, 0.05], [0, -0.07, 0.095, 0.075, 0.16], [0, 0.0, 0.12, 0.09, 0.185], [0, 0.11, 0.085, 0.075, 0.13], [0, 0.2, 0.09, 0.09, 0.14], [0, 0.29, 0.095, 0.135, 0.158], [-0.005, 0.38, 0.09, 0.095, 0.162], [-0.01, 0.44, 0.068, 0.056, 0.155], [-0.01, 0.48, 0.042, 0.042, 0.055]];
// Đầu đi từ cằm lên đỉnh: [lệch ra trước, y, sau, trước, ngang]
const HEAD = [[0.06, -0.035, 0.012, 0.012, 0.02], [0.045, -0.01, 0.04, 0.03, 0.046], [0.025, 0.03, 0.07, 0.06, 0.063], [0.012, 0.075, 0.09, 0.075, 0.072], [0.005, 0.11, 0.1, 0.08, 0.077], [0.0, 0.15, 0.1, 0.082, 0.08], [-0.005, 0.19, 0.086, 0.066, 0.072], [-0.01, 0.22, 0.05, 0.036, 0.045], [-0.012, 0.235, 0.008, 0.008, 0.008]];
// Tay, chân đi xuống từ khớp: "trên" = phía trước
const UPPER_ARM = [[0, 0.02, 0.046, 0.046, 0.05], [0, -0.06, 0.05, 0.046, 0.046], [0, -0.16, 0.043, 0.04, 0.04], [0, -0.27, 0.035, 0.034, 0.036]];
const FOREARM = [[0, 0.015, 0.036, 0.034, 0.036], [0, -0.06, 0.04, 0.036, 0.039], [0, -0.17, 0.031, 0.028, 0.033], [0, -0.24, 0.022, 0.02, 0.03]];
const THIGH = [[0, 0.06, 0.08, 0.085, 0.085], [0, -0.05, 0.086, 0.078, 0.08], [0, -0.25, 0.068, 0.062, 0.066], [0, -0.42, 0.05, 0.05, 0.05]];
const SHIN = [[0, 0.02, 0.052, 0.05, 0.05], [0, -0.1, 0.046, 0.058, 0.05], [0, -0.28, 0.036, 0.038, 0.037], [0, -0.41, 0.029, 0.03, 0.03]];
const SHOE = [[-0.055, -0.03, 0.035, 0.03, 0.04], [0.0, -0.03, 0.05, 0.035, 0.045], [0.07, -0.045, 0.03, 0.022, 0.047], [0.14, -0.05, 0.02, 0.018, 0.042], [0.172, -0.055, 0.006, 0.01, 0.018]];

// ---------- Dựng người ----------
export function makePerson({
  age = "adult", gender = "m", skin = SKINS[1], hair = null, hairColor = null,
  shirt = null, pants = null, shoes = 0x343a40, outfit = "casual", glasses = false, beard = false, seed = 1,
} = {}) {
  const rand = rng(seed * 7919 + 13);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const o = { ...OUTFITS[outfit] };
  const female = gender === "f", child = age === "child", elder = age === "elder";
  shirt = shirt ?? o.shirt ?? pick(SHIRTS);
  pants = pants ?? o.pants ?? pick(PANTS);
  hairColor = hairColor ?? (elder ? pick([0xb0b0b0, 0xe8e8e8, 0x9e9e9e]) : pick(HAIR_COLORS.slice(0, 5)));
  hair = hair ?? (female ? pick(["long", "ponytail", "bob", "bun"]) : pick(["short", "short", "spiky", "curly"]));
  if (elder && !female && rand() < 0.4) hair = "bald";
  const gear = o.gear || [];
  if (hasHeadgear(gear) && ["spiky", "curly", "bun"].includes(hair)) hair = female ? "ponytail" : "short";   // tóc lòi ra dưới mũ sắt: kiểu gọn
  const covered = o.helmet || hidesHair(gear);
  const pattern = outfit === "casual" ? pick(["plain", "plain", "stripes", "check"]) : "plain";
  const skirt = female && !o.long && !o.coat && outfit === "casual" && rand() < 0.45;
  const shorts = !female && child && rand() < 0.6;
  const sleeveShort = !o.long && !o.coat;

  const S = child ? 0.62 : elder ? 0.95 : female ? 0.93 : 1;        // tỉ lệ thân
  const K = child ? 0.84 : female ? 0.94 : elder ? 0.97 : 1;          // tỉ lệ đầu (trẻ em đầu to so với người)
  const skinM = skinMat(skin);
  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0);                                    // phần trên hông (để ngả / cúi người)

  // ----- Thân + quần (1 bề mặt liền, ảnh vải chia: quần dưới, thắt lưng, áo trên, cổ áo) -----
  const TS = scaled(female ? TORSO_F : TORSO_M, S);
  const waistU = 3 / 8;
  const torsoMat = clothMaterial({
    seed, shirt,
    bands: [[0, waistU, pants, "plain"], [waistU - (o.vest ? 0 : 0.04), 1, shirt, pattern]],
    belt: !female && !child ? [waistU - 0.01, waistU + 0.025] : null,
    placket: o.buttons ? [waistU + 0.03, 0.92] : null,
    collar: o.collar ? 0.9 : null,
    logo: o.logo ?? null,
  });
  const torso = loft(TS, torsoMat, { seg: 32, around: 24 });
  body.add(torso);
  const ring = (st, m, opt = {}) => mesh(shellGeo(st, { seg: 2, around: 20, ...opt }), m);
  const plainCloth = (c) => clothMaterial({ seed, shirt: c, bands: [[0, 1, c, pattern]] });
  const wy = TS[3][1];                                                  // eo (chỗ áo gặp quần)
  if ((female || child || outfit === "farmer") && !o.vest && !o.coat && !gear.some(([k]) => ["tunic", "cuirass", "vest"].includes(k))) body.add(ring([stAt(TS, wy - 0.05 * S, 0.012 * S), stAt(TS, wy - 0.01 * S, 0.008 * S), stAt(TS, wy + 0.02 * S, 0.003 * S)], plainCloth(shirt)));   // gấu áo bỏ ngoài quần
  if (o.collar && !o.coat && !hasHeadgear(gear)) {                      // cổ áo đứng, hở trước ngực
    const nt = TS[TS.length - 1][1];
    body.add(ring([[-0.01 * S, nt - 0.035 * S, 0.068 * S, 0.064 * S, 0.095 * S], [-0.006 * S, nt - 0.005 * S, 0.06 * S, 0.056 * S, 0.074 * S]], clothMaterial({ shirt, bands: [[0, 1, o.collarColor ?? new THREE.Color(shirt).multiplyScalar(0.9).getHex(), "plain"]] }), { a0: -Math.PI * 0.82, a1: Math.PI * 0.82 }));
  }
  if (o.vest) body.add(loft(grow(TS.slice(2, 8), 0.012), clothMaterial({ shirt: o.vest, bands: [[0, 1, o.vest, "plain"]], reflect: [0.25, 0.5] }), { seg: 20, around: 24, cap: false }));
  if (o.coat) {                                                         // áo blouse dài trắng (từ vai xuống đùi)
    const coat = [[0, -0.32 * S, 0.14 * S, 0.12 * S, 0.21 * S], ...grow(TS.slice(2, 8), 0.016)];
    body.add(loft(coat, clothMaterial({ shirt: 0xf8f9fa, bands: [[0, 1, 0xf8f9fa, "plain"]], placket: [0.1, 0.9], collar: 0.88, collarColor: 0xe9ecef }), { seg: 24, around: 24, cap: false }));
  }
  if (skirt) body.add(loft([[0, 0.12 * S, 0.1 * S, 0.09 * S, 0.14 * S], [0, -0.05 * S, 0.14 * S, 0.12 * S, 0.2 * S], [0, -0.3 * S, 0.19 * S, 0.17 * S, 0.24 * S]], clothMaterial({ shirt: pants, bands: [[0, 1, pants, pick(["plain", "check"])]] }), { seg: 10, around: 24, cap: false }));
  if (o.scarf) body.add(mesh(new THREE.TorusGeometry(0.06 * S, 0.022 * S, 8, 18), plain(o.scarf, 0.8), -0.005 * S, TS[TS.length - 1][1] - 0.01 * S, 0).rotateX(Math.PI / 2));

  // ----- Cổ + đầu -----
  const neckTop = TS[TS.length - 1][1];
  body.add(loft([[0, neckTop - 0.03 * S, 0.045 * S, 0.045 * S, 0.05 * S], [0.008 * S, neckTop + 0.04 * S, 0.04 * S, 0.04 * S, 0.044 * S], [0.015 * S, neckTop + 0.09 * S, 0.042 * S, 0.04 * S, 0.045 * S]], skinM, { seg: 6, around: 16 }));
  const head = joint(body, 0.015 * S, neckTop + 0.08 * S, 0);
  const H = scaled(HEAD, K);
  const skull = loft(H, skinM, { seg: 28, around: 28 });
  head.add(skull);
  const at = (k, ang, inset = 0) => skull.userData.atT(k / (H.length - 1), ang, inset);   // điểm trên mặt / đầu theo trạm k
  // Mắt: lòng trắng, tròng màu, con ngươi, đốm sáng; mi trên màu da (chớp mắt)
  const eyeC = pick(EYES), eyes = [];
  [-1, 1].forEach((sd) => {
    const p = at(4, Math.PI - sd * 0.42, 0.006 * K);
    const e = new THREE.Group(); e.position.copy(p); e.rotation.y = -sd * 0.35;
    e.add(ball(0.0125 * K, plain(0xfdfdfd, 0.25), 0, 0, 0, 0.7, 1, 1.15));
    e.add(ball(0.0078 * K, plain(eyeC, 0.3), 0.0072 * K, 0, 0, 0.45, 1, 1));
    e.add(ball(0.0042 * K, plain(0x050505, 0.2), 0.0098 * K, 0, 0, 0.4, 1, 1));
    e.add(ball(0.0018 * K, plain(0xffffff, 0.1), 0.0108 * K, 0.0032 * K, 0.002 * K));
    const lid = ball(0.0135 * K, skinM, 0.001 * K, 0.002 * K, 0, 0.75, 0.25, 1.2);   // mi trên
    e.add(lid);
    const lash = mesh(new THREE.TorusGeometry(0.0118 * K, 0.0012 * K, 4, 12, Math.PI), plain(0x1b1714, 0.5), 0.004 * K, 0.0045 * K, 0);
    lash.rotation.set(0, Math.PI / 2, 0); lash.scale.set(1, 0.55, 1); e.add(lash);
    head.add(e); eyes.push({ e, lid });
    // lông mày
    const b = mesh(new THREE.CapsuleGeometry(0.0028 * K, 0.022 * K, 3, 6), hairMat(hairColor), 0, 0, 0);
    b.position.copy(at(4.75, Math.PI - sd * 0.42, -0.002 * K)); b.rotation.set(Math.PI / 2 + sd * 0.12, sd * 0.35, 0); head.add(b);
    // tai
    const ep = at(3.6, Math.PI / 2 * sd, 0.004 * K);
    head.add(ball(0.024 * K, skinM, ep.x - 0.01 * K, ep.y, ep.z, 0.45, 1.15, 0.28));
    head.add(ball(0.013 * K, skinMat(new THREE.Color(skin).multiplyScalar(0.85).getHex()), ep.x - 0.008 * K, ep.y, ep.z + sd * 0.004 * K, 0.4, 0.9, 0.2));
    // má ửng hồng nhẹ
    const cp = at(3, Math.PI - sd * 0.75, 0.001 * K);
    head.add(ball(0.016 * K, memo(`ck${skin}`, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(skin).lerp(new THREE.Color(0xff8fa3), 0.35), roughness: 0.6, transparent: true, opacity: 0.3 })), cp.x, cp.y, cp.z, 0.3, 0.7, 1));
  });
  // Mũi: sống mũi + đầu mũi + 2 cánh mũi
  const np = at(3.2, Math.PI, 0);
  const nose = mesh(new THREE.ConeGeometry(0.012 * K, 0.042 * K, 8), skinM, np.x + 0.004 * K, np.y + 0.012 * K, 0);
  nose.rotation.z = -1.25; head.add(nose);
  head.add(ball(0.0095 * K, skinM, np.x + 0.012 * K, np.y - 0.004 * K, 0));
  [-1, 1].forEach((sd) => head.add(ball(0.006 * K, skinM, np.x + 0.004 * K, np.y - 0.006 * K, sd * 0.009 * K)));
  // Miệng: môi trên, môi dưới, khoé cười
  const lipM = skinMat(new THREE.Color(skin).lerp(new THREE.Color(0xc0505a), female ? 0.55 : 0.35).getHex());
  const mp = at(2.15, Math.PI, 0.001 * K);
  head.add(ball(0.016 * K, lipM, mp.x, mp.y + 0.004 * K, 0, 0.35, 0.28, 1.15));
  head.add(ball(0.015 * K, lipM, mp.x - 0.001 * K, mp.y - 0.004 * K, 0, 0.38, 0.35, 1.05));
  const smile = mesh(new THREE.TorusGeometry(0.017 * K, 0.0012 * K, 4, 12, Math.PI), plain(0x5a2a2a, 0.6), mp.x + 0.003 * K, mp.y + 0.003 * K, 0);
  smile.rotation.set(0, Math.PI / 2, Math.PI); smile.scale.set(1, 0.45, 1); head.add(smile);
  if (glasses) [-1, 1].forEach((sd) => { const p = at(4, Math.PI - sd * 0.42, -0.006 * K); const g = mesh(new THREE.TorusGeometry(0.017 * K, 0.0018 * K, 6, 18), plain(0x222222, 0.3, 0.5), p.x + 0.004 * K, p.y, p.z); g.rotation.y = Math.PI / 2; head.add(g); });
  if (beard || (elder && !female && rand() < 0.4)) { const bp = at(1.2, Math.PI, -0.004 * K); head.add(ball(0.04 * K, hairMat(hairColor), bp.x - 0.012 * K, bp.y + 0.008 * K, 0, 0.75, 0.75, 1.05)); }

  // Tóc: chỏm (trên đường chân tóc), mảng sau gáy + 2 bên, rồi kiểu riêng
  const hM = hairMat(hairColor);
  const HC = new THREE.Vector3(-0.004 * K, 0.112 * K, 0), HR = new THREE.Vector3(0.1 * K, 0.128 * K, 0.086 * K);
  const shell = (phiS, phiL, thS, thL, k = 1.06) => {
    const g = mesh(new THREE.SphereGeometry(1, 28, 16, phiS, phiL, thS, thL), hM, HC.x, HC.y, HC.z);
    g.scale.set(HR.x * k, HR.y * k, HR.z * k * 1.04); return g;
  };
  if (!covered && hair !== "bald") {
    if (["short", "spiky", "curly"].includes(hair) && !hasHeadgear(gear)) { const q = ball(0.05 * K, hM, HC.x + 0.06 * K, HC.y + 0.1 * K, 0, 0.7, 0.45, 1.45); q.rotation.z = -0.4; head.add(q); }   // mái vuốt
    if (["long", "bob", "ponytail"].includes(hair)) head.add(ball(0.05 * K, hM, HC.x + 0.076 * K, HC.y + 0.085 * K, 0, 0.5, 0.4, 1.5));   // tóc mái
    if (hair === "long") [-1, 1].forEach((sd) => head.add(loft([[0.05 * K, 0.1 * K, 0.02 * K, 0.02 * K, 0.025 * K], [0.04 * K, -0.02 * K, 0.022 * K, 0.02 * K, 0.026 * K], [0.03 * K, -0.12 * K, 0.008 * K, 0.008 * K, 0.012 * K]], hM, { seg: 8, around: 8 }).translateZ(sd * 0.085 * K)));   // lọn tóc 2 bên má
    head.add(shell(0, Math.PI * 2, 0, Math.PI * 0.33));                                  // chỏm đầu (đường chân tóc trên trán)
    head.add(shell(-Math.PI * 0.62, Math.PI * 1.24, 0, Math.PI * (hair === "bob" ? 0.66 : 0.6)));   // sau gáy + 2 bên (không che mặt)
    if (hair === "spiky") for (let i = 0; i < 9; i++) { const c = mesh(new THREE.ConeGeometry(0.018 * K, 0.05 * K, 5), hM, -0.04 * K + (i % 3) * 0.03 * K, 0.225 * K, (i / 3 - 1) * 0.03 * K - 0.01 * K); c.rotation.z = 0.35; head.add(c); }
    if (hair === "curly") for (let i = 0; i < 46; i++) {                // lọn xoăn nhỏ rải khắp chỏm + gáy (trên vỏ tóc)
      const th = Math.acos(1 - (i + 0.5) / 46 * 1.25), ph = i * 2.39996;
      if (Math.cos(ph) > 0.55 && th > 0.75) continue;                    // chừa mặt
      head.add(ball(0.017 * K, hM, HC.x + HR.x * 1.04 * Math.sin(th) * Math.cos(ph), HC.y + HR.y * 1.04 * Math.cos(th), HR.z * 1.08 * Math.sin(th) * Math.sin(ph), 1, 1, 1, 7));
    }
    if (hair === "long") {
      const l = mesh(new THREE.CylinderGeometry(0.085 * K, 0.07 * K, 0.3 * K, 18, 1, true, Math.PI, Math.PI), hM, -0.025 * K, -0.02 * K, 0);
      l.scale.z = 1.15; head.add(l);
    }
    if (hair === "ponytail") { head.add(ball(0.022 * K, hM, -0.1 * K, 0.15 * K, 0)); head.add(loft([[-0.11 * K, 0.15 * K, 0.02 * K, 0.02 * K, 0.022 * K], [-0.13 * K, 0.06 * K, 0.024 * K, 0.02 * K, 0.024 * K], [-0.125 * K, -0.05 * K, 0.008 * K, 0.008 * K, 0.008 * K]], hM, { seg: 10, around: 10 })); }
    if (hair === "bun") head.add(ball(0.04 * K, hM, -0.06 * K, 0.23 * K, 0));
  }
  // Mũ
  if (o.helmet) {
    const hc = o.helmetColor ?? pick([0xe63946, 0xf8f9fa, 0x1d3557, 0xffbe0b, 0x2a9d8f]);
    const hm = plain(hc, 0.25, 0.2);
    if (outfit === "rider") {                                                          // mũ bảo hiểm xe máy + kính chắn gió
      const g = mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hm, HC.x, HC.y + 0.01 * K, 0); g.scale.set(HR.x * 1.25, HR.y * 1.18, HR.z * 1.3); head.add(g);
      const vz = mesh(new THREE.SphereGeometry(1, 16, 8, Math.PI * 0.68, Math.PI * 0.64, Math.PI * 0.3, Math.PI * 0.26), memo("visor", () => new THREE.MeshStandardMaterial({ color: 0x1b2a3a, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.55 })), HC.x, HC.y + 0.01 * K, 0);
      vz.scale.set(HR.x * 1.3, HR.y * 1.2, HR.z * 1.34); head.add(vz);
    } else {                                                                           // mũ công trình / cứu hoả: trên lông mày, có vành
      const g = mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hm, HC.x, HC.y + 0.035 * K, 0); g.scale.set(HR.x * 1.2, HR.y * 1.05, HR.z * 1.25); head.add(g);
      const brim = mesh(new THREE.CylinderGeometry(1, 1, 0.006 * K, 24), hm, HC.x + 0.01 * K, HC.y + 0.035 * K, 0); brim.scale.set(HR.x * 1.45, 1, HR.z * 1.45); head.add(brim);
      head.add(mesh(new THREE.BoxGeometry(0.2 * K, 0.012 * K, 0.012 * K), hm, HC.x, HC.y + 0.16 * K, 0));
    }
  } else if (o.hat === "cap") {
    const m = plain(o.hatColor, 0.8);
    const g = mesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), m, HC.x, HC.y + 0.01 * K, 0); g.scale.set(HR.x * 1.1, HR.y * 1.08, HR.z * 1.14); head.add(g);
    const b = mesh(new THREE.CylinderGeometry(0.06 * K, 0.06 * K, 0.005 * K, 18, 1, false, 0, Math.PI), m, HC.x + 0.08 * K, HC.y + 0.065 * K, 0); b.scale.set(1.2, 1, 1.25); b.rotation.set(0, Math.PI / 2, -0.12); head.add(b);
  } else if (o.hat === "peaked") {
    const m = plain(o.hatColor, 0.6);
    head.add(mesh(new THREE.CylinderGeometry(0.11 * K, 0.09 * K, 0.06 * K, 24), m, HC.x, HC.y + 0.115 * K, 0));
    const b = mesh(new THREE.CylinderGeometry(0.06 * K, 0.06 * K, 0.005 * K, 18, 1, false, 0, Math.PI), plain(0x111111, 0.2), HC.x + 0.07 * K, HC.y + 0.085 * K, 0); b.rotation.set(0, Math.PI / 2, -0.15); head.add(b);
    head.add(mesh(new THREE.BoxGeometry(0.004 * K, 0.03 * K, 0.03 * K), plain(0xffd166, 0.3, 0.7), HC.x + 0.105 * K, HC.y + 0.12 * K, 0));
  } else if (o.hat === "conical") {
    head.add(mesh(new THREE.ConeGeometry(0.26 * K, 0.15 * K, 28, 1, true), plain(o.hatColor, 0.9), HC.x, HC.y + 0.17 * K, 0));
  }

  // ----- Tay: vai -> khuỷu -> cổ tay -> bàn tay 5 ngón -----
  const shY = TS[6][1] + 0.035 * S, shZ = TS[6][4] + 0.005 * S;
  const sleeve = 0.55;
  const armShirt = o.coat ? 0xf8f9fa : shirt;
  const upperMat = clothMaterial({ seed, shirt: armShirt, bands: sleeveShort ? [[0, sleeve, armShirt, pattern], [sleeve, 1, skin, "skin"]] : [[0, 1, armShirt, pattern]] });
  const foreMat = sleeveShort ? skinM : clothMaterial({ seed, shirt: armShirt, bands: [[0, 0.85, armShirt, pattern], [0.85, 1, new THREE.Color(armShirt).multiplyScalar(0.85).getHex(), "plain"]] });
  const arms = [-1, 1].map((sd) => {
    const sh = joint(body, -0.005 * S, shY, sd * shZ);
    sh.add(ball(0.048 * S, plain(armShirt, 0.85), 0, -0.022 * S, 0, 1.0, 1.25, 1.02, 12));   // cơ vai (bầu xuống bắp tay)
    sh.add(loft(scaled(UPPER_ARM, S), upperMat, { seg: 10, around: 14 }));
    const el = joint(sh, 0, -0.275 * S, 0);
    el.add(ball(0.035 * S, foreMat, 0, 0, 0, 1, 1, 1, 10));
    el.add(loft(scaled(FOREARM, S), foreMat, { seg: 10, around: 14 }));
    const UA = scaled(UPPER_ARM, S), FA = scaled(FOREARM, S);
    if (sleeveShort) sh.add(ring([-0.142, -0.125, -0.105].map((y, k) => limb(stAt(UA, y * S, [0.011, 0.009, 0.004][k] * S))), upperMat));   // gấu tay áo ngắn
    else el.add(ring([-0.236, -0.215, -0.19].map((y, k) => limb(stAt(FA, y * S, [0.007, 0.007, 0.003][k] * S))), plain(new THREE.Color(armShirt).multiplyScalar(0.85).getHex(), 0.85)));   // măng sét cổ tay
    // bàn tay: lòng bàn tay + 4 ngón (2 đốt, hơi co) + ngón cái chỉa ra trước
    const hand = joint(el, 0, -0.245 * S, 0);
    hand.add(loft(scaled([[0, 0.01, 0.014, 0.016, 0.026], [0, -0.035, 0.016, 0.016, 0.034], [0, -0.075, 0.012, 0.012, 0.032]], S), skinM, { seg: 6, around: 12 }));
    [-0.021, -0.007, 0.007, 0.021].forEach((fz, i) => {
      const len = [0.062, 0.07, 0.066, 0.052][i] * S;
      const f = joint(hand, 0.002 * S, -0.075 * S, fz * S * sd);
      f.rotation.z = 0.15;
      f.add(mesh(new THREE.CapsuleGeometry(0.0072 * S, len * 0.5, 3, 6), skinM, 0, -len * 0.3, 0));
      const f2 = joint(f, 0, -len * 0.55, 0); f2.rotation.z = 0.35;
      f2.add(mesh(new THREE.CapsuleGeometry(0.0065 * S, len * 0.35, 3, 6), skinM, 0, -len * 0.22, 0));
    });
    const th = joint(hand, 0.014 * S, -0.025 * S, -sd * 0.018 * S);
    th.rotation.set(sd * 0.5, 0, 0.7);
    th.add(mesh(new THREE.CapsuleGeometry(0.0085 * S, 0.04 * S, 3, 6), skinM, 0, -0.025 * S, 0));
    return { sh, el, hand };
  });

  // ----- Chân: hông -> gối -> cổ chân -> giày -----
  const legLow = shorts || skirt, rolled = o.rolled && !legLow;
  const thighMat = clothMaterial({ seed: seed + 1, shirt: pants, bands: shorts ? [[0, 0.55, pants, "plain"], [0.55, 1, skin, "skin"]] : skirt ? [[0, 1, skin, "skin"]] : [[0, 1, pants, "plain"]] });
  const shinMat = legLow ? skinM : rolled ? clothMaterial({ seed: seed + 2, shirt: pants, bands: [[0, 0.45, pants, "plain"], [0.45, 1, skin, "skin"]] })
    : clothMaterial({ seed: seed + 2, shirt: pants, bands: [[0, 0.9, pants, "plain"], [0.9, 1, new THREE.Color(pants).multiplyScalar(0.8).getHex(), "plain"]] });
  const shoeColor = o.boots ? 0x3e2723 : child ? pick([0xe63946, 0x3a86ff, 0xf8f9fa, 0x2a9d8f]) : shoes;
  const legs = [-1, 1].map((sd) => {
    const hp = joint(root, 0, -0.035 * S, sd * (female ? 0.1 : 0.095) * S);
    hp.add(loft(scaled(THIGH, S), thighMat, { seg: 10, around: 16 }));
    const kn = joint(hp, 0, -0.43 * S, 0);
    kn.add(ball(0.05 * S, shinMat, 0, 0, 0, 1, 1, 1, 10));
    kn.add(loft(scaled(SHIN, S), shinMat, { seg: 10, around: 16 }));
    const SH = scaled(SHIN, S);
    if (rolled) kn.add(ring([-0.21, -0.19, -0.165].map((y, k) => limb(stAt(SH, y * S, [0.012, 0.015, 0.008][k] * S))), plain(new THREE.Color(pants).multiplyScalar(0.9).getHex(), 0.9)));   // ống quần xắn
    else if (!legLow && !o.boots) kn.add(ring([-0.405, -0.38].map((y) => limb(stAt(SH, y * S, 0.008 * S))), plain(new THREE.Color(pants).multiplyScalar(0.8).getHex(), 0.85)));   // gấu quần
    const ft = joint(kn, 0, -0.42 * S, 0);
    ft.add(loft(scaled(o.boots ? grow(SHOE, 0.006) : SHOE, S), plain(shoeColor, 0.5), { seg: 12, around: 14 }));
    ft.add(mesh(new THREE.BoxGeometry(0.235 * S, 0.014 * S, 0.085 * S), plain(o.boots ? 0x1b1b1b : 0xf1f3f5, 0.8), 0.06 * S, -0.08 * S, 0));   // đế giày
    if (o.boots) ft.add(loft(scaled([[0, 0.12, 0.045, 0.045, 0.045], [0, -0.03, 0.05, 0.05, 0.05]], S), plain(shoeColor, 0.5), { seg: 4, around: 14 }));
    return { hp, kn, ft };
  });

  // ---------- Đồ mặc thêm (gear.js) ----------
  const rig = { root, body, head, torso, arms, legs, TS, S, K, HC, HR, shY, shZ, female, extras: [],
    shapes: { UA: scaled(UPPER_ARM, S), FA: scaled(FOREARM, S), TH: scaled(THIGH, S), SH: scaled(SHIN, S) } };
  applyGear(rig, gear);

  // ---------- Dáng ----------
  const legLen = (0.035 + 0.43 + 0.42 + 0.087) * S;
  // lean: ngả ra sau (+) / cúi tới (-); sh: tay đưa ra trước; el: gập khuỷu; hp: đùi đưa ra trước; kn: gập gối (-); spread: dang tay
  const POSES = {
    stand: { lean: elder ? -0.08 : 0, sh: 0.05, el: 0.15, hp: 0, kn: 0, spread: 0.1 },
    walk: { lean: -0.05, sh: 0, el: 0.3, hp: 0, kn: 0, spread: 0.08 },
    wave: { lean: 0, sh: 0.05, el: 0.15, hp: 0, kn: 0, spread: 0.1 },
    sit: { lean: 0.1, sh: 1.0, el: 0.55, hp: Math.PI / 2, kn: -Math.PI / 2 + 0.05, spread: 0.12 },             // ghế cao (xe tải, buýt)
    sitLow: { lean: 0.3, sh: 1.25, el: 0.35, hp: Math.PI / 2 + 0.25, kn: -0.75, spread: 0.12 },                // ghế thấp (xe con)
    ride: { lean: -0.15, sh: 1.0, el: 0.45, hp: Math.PI / 2 - 0.15, kn: -1.45, spread: 0.3 },                  // cưỡi xe máy
    aim: { lean: -0.04, sh: 1.45, el: 0.12, hp: 0, kn: 0, spread: 0.12 },                                       // giơ 2 tay ra trước: ngắm súng / giương cung / đâm giáo
  };
  let poseName = "stand", blinkT = 1 + rand() * 3;
  function setPose(name) {
    const pose = POSES[name] || POSES.stand, spread = pose.spread + Math.max(0, (o.spread ?? 0.1) - 0.1);
    poseName = name;
    body.rotation.z = pose.lean;
    // tay / chân trái (i = 0, phía -z) dang ra ngoài là quay x dương, bên phải ngược lại
    arms.forEach(({ sh, el, hand }, i) => { sh.rotation.set((i ? -1 : 1) * spread, 0, pose.sh); el.rotation.set(0, 0, pose.el); hand.rotation.set(0, 0, name.startsWith("sit") || name === "ride" ? 0.3 : 0.05); });
    legs.forEach(({ hp, kn, ft }, i) => { hp.rotation.set((i ? -1 : 1) * (name === "ride" ? 0.25 : 0.04), 0, pose.hp); kn.rotation.z = pose.kn; ft.rotation.z = -(pose.hp + pose.kn) * (name === "sitLow" ? 0.6 : 0.95); });
    root.userData.poseName = name;
  }
  const phase = rand() * 10, ctx = { pose: "stand", walk: 0, moving: 0 };
  function update(dt, t) {
    t += phase;
    ctx.moving += ((poseName === "walk" ? 1 : 0) - ctx.moving) * Math.min(1, dt * 4);
    if ((blinkT -= dt) < 0) {                                                           // chớp mắt: mi trên kéo xuống
      eyes.forEach(({ lid }) => { lid.scale.y = 0.95; });
      if (blinkT < -0.12) { blinkT = 2 + Math.random() * 3; eyes.forEach(({ lid }) => { lid.scale.y = 0.25; }); }
    }
    body.scale.y = 1 + Math.sin(t * 2) * 0.006;                                        // thở
    head.rotation.y = Math.sin(t * 0.4) * 0.25;                                         // nhìn quanh
    if (poseName === "walk") {
      const w = Math.sin(t * 6);
      legs.forEach(({ hp, kn }, i) => { hp.rotation.z = (i ? 1 : -1) * w * 0.45; kn.rotation.z = -Math.max(0, (i ? -1 : 1) * w) * 0.7; });
      arms.forEach(({ sh, el }, i) => { sh.rotation.z = (i ? -1 : 1) * w * 0.4; el.rotation.z = 0.25 + Math.max(0, (i ? -1 : 1) * w) * 0.35; });   // tay vung ra trước thì khuỷu co
      body.rotation.y = w * 0.07;                                                      // vai vặn ngược hông
    } else body.rotation.y *= 0.9;
    ctx.pose = poseName; ctx.walk = poseName === "walk" ? Math.sin(t * 6) : 0;
    for (const f of rig.extras) f(dt, t, ctx);
    if (poseName === "wave") { arms[1].sh.rotation.set(-2.6, 0, 0); arms[1].el.rotation.set(-0.4 - Math.sin(t * 8) * 0.4, 0, 0); }
  }
  setPose("stand");
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  mergeTree(root);
  // 2026-11-22 gộp cả người thành vài lưới có xương (rigidmerge.js): mỗi mảnh 1 xương, khớp xoay / nháy mắt / thở vẫn như cũ; ~66 -> ~10 lệnh vẽ / người
  //   mảnh nhỏ (mắt, mi, nút áo, ngón tay... bán kính < 9 cm) gộp riêng, không đổ bóng; bản xa: cách camera > 35 m (settings.js: globalThis.GFX.personFar) thì ẩn
  const R = mergeRigid(root, { small: 0.09 });
  const small = [...R.small]; let big = null, bigR = 0;
  root.traverse((m) => {
    if (!m.isMesh || m.material?.visible === false) return;
    const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere.radius;
    if (!m.isSkinnedMesh && r < 0.09) { m.castShadow = false; small.push(m); }   // mảnh nhỏ chưa gộp được (lẻ 1 vật liệu)
    if (!R.small.includes(m) && r > bigR) { bigR = r; big = m; }
  });
  if (big && small.length) {
    const wp = new THREE.Vector3(); let far = false;
    const prev = big.onBeforeRender;
    big.onBeforeRender = function (rr, sc, cam, ...rest) {
      if (cam.isPerspectiveCamera) { root.getWorldPosition(wp); const f = wp.distanceToSquared(cam.position) > (globalThis.GFX?.personFar ?? 35) ** 2; if (f !== far) { far = f; small.forEach((m) => { m.visible = !f; }); } }
      return prev && prev.call(this, rr, sc, cam, ...rest);
    };
  }
  root.userData.kind = "person";
  root.userData.en = child ? (female ? "Girl" : "Boy") : elder ? (female ? "Grandma" : "Grandpa") : female ? "Woman" : "Man";
  root.userData.vi = child ? (female ? "Bạn gái" : "Bạn trai") : elder ? (female ? "Bà" : "Ông") : female ? "Cô" : "Chú";
  root.userData.setPose = setPose;
  root.userData.update = update;
  root.userData.legLen = legLen;
  root.userData.arms = arms;
  root.userData.rig = rig;                                       // khung để mặc thêm đồ sau (gear.js: wearGear)                                     // [trái, phải]: { sh: vai, el: khuỷu, hand: bàn tay } - gắn vũ khí, động tác đánh
  return root;
}

// Đặt người đứng trên mặt đất tại (x, y, z) - gốc người ở hông nên nâng lên đúng chiều dài chân
export function standAt(p, x, y, z) { p.position.set(x, y + p.userData.legLen, z); return p; }

// Người ngẫu nhiên
export function randomPerson(seed = 1, { outfit = "casual", age = null, gender = null } = {}) {
  const rand = rng(seed * 104729 + 7);
  return makePerson({
    seed, outfit,
    age: age ?? (rand() < 0.15 ? "elder" : rand() < 0.2 ? "child" : "adult"),
    gender: gender ?? (rand() < 0.5 ? "m" : "f"),
    skin: SKINS[Math.floor(rand() * SKINS.length)],
    glasses: rand() < 0.15,
  });
}

// Đặt người vào các chỗ ngồi đã đánh dấu trong xe (vehicles.js: seatAt). Trả về danh sách người.
const OUTFIT_BY_VEHICLE = { police: "police", fire: "fire", ambulance: "doctor", scooter: "rider", excavator: "worker", crane: "worker", dump: "worker", mixer: "worker" };
export function addDriver(v, { seed = 1, outfit = null } = {}) {
  const out = [];
  const seats = [];
  v.traverse((o) => { if (o.userData.seat) seats.push(o); });
  seats.forEach((m, i) => {
    const info = m.userData.seat;
    if (info.role !== "driver" && i > 0) return;
    const p = randomPerson(seed + i, { outfit: outfit ?? OUTFIT_BY_VEHICLE[v.userData.key] ?? "driver", age: "adult" });
    p.userData.setPose(info.pose || "sit");
    m.add(p);
    out.push(p);
  });
  v.userData.people = out;
  return out;
}
