// Thư viện thú hoang (20 loài). Import file này là các con tự đăng ký vào makeAnimal() của animals.js.
// Quy ước giống animals.js: mét, đầu hướng +x, đứng trên mặt đất y = 0, có userData.en / userData.vi.
//
// Cách dựng (beasts.js + anatomy.js): mỗi con có bộ xương (cột sống, cổ, đầu, chân 3 đốt, đuôi nhiều đốt) và các khối cơ
// gắn vào xương; các khối hoà thành MỘT lớp da liền rồi gắn vào xương, nên khi đi chân co duỗi, vai - hông chuyển động theo.
// Thú 4 chân chỉ cần khai báo số đo + màu lông + hoa văn trong SPECS; chuột túi, đà điểu, cá sấu có bộ khung riêng.
//
// Mỗi con có "gait" (cách bước chân) - khi userData.move > 0 thì chân bước theo nhịp:
//   quad  : 4 chân (đi bước chéo, chạy phi)         biped : 2 chân (đà điểu)
//   hop   : bật nhảy (chuột túi)                      crawl : bò sát đất, thân uốn (cá sấu)
// Đứng yên thì có động tác riêng: cúi ăn cỏ, ngó quanh, vẫy đuôi, giật tai, chớp mắt, voi vẫy vòi - vỗ tai...
import { THREE } from "./core.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ANIMALS } from "./animals.js";
import { quadruped as beast, coat, catHead, PATTERN, whiskers as bWhiskers, horn as bHorn, teeth as bTeeth, pmat, kangaroo as bKangaroo, ostrich as bOstrich, crocodile as bCrocodile, withAges } from "./beasts.js";
export { ageSpec } from "./beasts.js";
import { fbm3, skinField } from "./anatomy.js";
import "./farm.js";   // vật nuôi chi tiết (chó, mèo, gà, vịt, heo, bò, trâu, ngựa, cừu, thỏ) thay bản đơn giản trong animals.js

export const WILDLIFE = {
  tiger:     { vi: "Con hổ",      en: "Tiger",        emoji: "🐅" },
  lion:      { vi: "Sư tử",       en: "Lion",         emoji: "🦁" },
  leopard:   { vi: "Con báo",     en: "Leopard",      emoji: "🐆" },
  elephant:  { vi: "Con voi",     en: "Elephant",     emoji: "🐘" },
  giraffe:   { vi: "Hươu cao cổ", en: "Giraffe",      emoji: "🦒" },
  zebra:     { vi: "Ngựa vằn",    en: "Zebra",        emoji: "🦓" },
  rhino:     { vi: "Tê giác",     en: "Rhinoceros",   emoji: "🦏" },
  hippo:     { vi: "Hà mã",       en: "Hippopotamus", emoji: "🦛" },
  bear:      { vi: "Con gấu",     en: "Bear",         emoji: "🐻" },
  panda:     { vi: "Gấu trúc",    en: "Panda",        emoji: "🐼" },
  wolf:      { vi: "Chó sói",     en: "Wolf",         emoji: "🐺" },
  fox:       { vi: "Con cáo",     en: "Fox",          emoji: "🦊" },
  deer:      { vi: "Con nai",     en: "Deer",         emoji: "🦌" },
  antelope:  { vi: "Linh dương",  en: "Antelope",     emoji: "🐐" },
  boar:      { vi: "Lợn rừng",    en: "Wild boar",    emoji: "🐗" },
  hare:      { vi: "Thỏ rừng",    en: "Wild hare",    emoji: "🐇" },
  monkey:    { vi: "Con khỉ",     en: "Monkey",       emoji: "🐒" },
  kangaroo:  { vi: "Chuột túi",   en: "Kangaroo",     emoji: "🦘" },
  camel:     { vi: "Lạc đà",      en: "Camel",        emoji: "🐫" },
  ostrich:   { vi: "Đà điểu",     en: "Ostrich",      emoji: "🐦" },
  crocodile: { vi: "Cá sấu",      en: "Crocodile",    emoji: "🐊" },
};
// Vuông góc "phía trên" của cổ (để đặt bờm dọc gáy)
const neckTop = (P, a, b, offA, offB, r0, r1, bone, noise) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = -dy / l, uy = dx / l;
  P({ bone, a: [a[0] + ux * offA, a[1] + uy * offA, 0], b: [b[0] + ux * offB, b[1] + uy * offB, 0], ra: r0, rb: r1, k: 0.03, tag: "mane", noise });
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// Tai voi: tấm da mỏng hình quạt to (viền tròn, thuỳ dưới thon), mặt hơi lõm như đĩa, mép trên cuộn ra ngoài, viền dày;
// mép trước gắn ở thái dương, xoè chếch ra ngoài ~35 độ; gắn vào xương tai nên quạt / vỗ được; dùng chung da nhăn với thân, viền tai đốm hồng
function elephantEar({ attach, rest, mesh, H }, sd) {
  const bone = sd < 0 ? "earL" : "earR", hinge = rest[bone], flare = 0.45;          // xoè lúc nghỉ: vừa đủ không chạm vai (tai chỉ mở ra thêm, không cụp vào)
  const back = new THREE.Vector3(-Math.cos(flare), 0, sd * Math.sin(flare)), up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3(Math.sin(flare), 0, sd * Math.cos(flare));          // pháp tuyến mặt ngoài tai
  // viền tai (toạ độ phẳng: X ra sau, Y lên): mép trên gần thẳng, góc sau trên bo, mép sau lượn sóng, thuỳ dưới nhọn rủ xuống lệch về trước
  const OUT = [[0.02, 0.1], [0.2, 0.19], [0.42, 0.21], [0.6, 0.15], [0.72, 0.0], [0.77, -0.2], [0.73, -0.4], [0.64, -0.55], [0.5, -0.64],
    [0.38, -0.76], [0.27, -0.92], [0.19, -1.02], [0.12, -0.9], [0.07, -0.64], [0.03, -0.36], [0.0, -0.12]];
  const curve = new THREE.CatmullRomCurve3(OUT.map(([x, y], i) => new THREE.Vector3(x + (i > 3 && i < 11 ? (fbm3(i * 3.1, sd, 1) - 0.5) * 0.06 : 0), y, 0)), true, "centripetal");
  const C = [0.34, -0.32], R = (t) => { const q = curve.getPointAt(t / (Math.PI * 2)); return [q.x - C[0], q.y - C[1]]; };
  const NS = 14, NT = 56, pos = [], col = [], ext = [], idx = [];
  const base = new THREE.Color(0x6b6560), pink = new THREE.Color(0xc09888), c = new THREE.Color();
  const P3 = (X, Y, s, t) => {
    const yN = Math.sin(t);
    let d = 0.025 * (1 - s * s);                                                     // mặt ngoài hơi phồng
    const [ox, oy] = R(t), top = oy > 0.3 ? 1 : 0;                                  // mép trên cuộn ra ngoài
    if (s > 0.8 && top) d += 0.08 * ((s - 0.8) / 0.2) ** 2;
    return new THREE.Vector3(hinge[0], hinge[1], hinge[2]).addScaledVector(back, X).addScaledVector(up, Y).addScaledVector(nrm, d);
  };
  for (let i = 0; i <= NS; i++) for (let j = 0; j <= NT; j++) {
    const s = i / NS, t = (j / NT) * Math.PI * 2, [rx, ry] = R(t);
    const X = C[0] + rx * s, Y = C[1] + ry * s, p = P3(Math.max(-0.02, X), Y, s, t);
    pos.push(p.x - hinge[0], p.y - hinge[1], p.z - hinge[2]);
    const pk = sstep(0.72, 0.95, s) * sstep(0.45, 0.6, fbm3(p.x * 6, p.y * 6, p.z * 6)) * 0.85;
    c.copy(base).lerp(pink, pk).multiplyScalar(0.92 + 0.12 * fbm3(p.x * 30, p.y * 30, p.z * 30));
    col.push(c.r, c.g, c.b);
    ext.push(0.45, 0, 0);                                                            // da tai nứt nhẹ
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) {
    const a = i * (NT + 1) + j, b2 = a + NT + 1;
    idx.push(a, b2, a + 1, b2, b2 + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("ext", new THREE.Float32BufferAttribute(ext, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // viền tai dày: ống chạy quanh mép
  const rimPts = [];
  for (let j = 0; j <= NT; j++) { const t = (j / NT) * Math.PI * 2, [rx, ry] = R(t); rimPts.push(P3(Math.max(-0.02, C[0] + rx), C[1] + ry, 1, t).sub(new THREE.Vector3(...hinge))); }
  const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), NT * 2, 0.018, 6, true);
  const rc = [], re = [];
  for (let i = 0; i < rim.attributes.position.count; i++) { c.copy(base).lerp(pink, 0.35); rc.push(c.r, c.g, c.b); re.push(0.3, 0, 0); }
  rim.setAttribute("color", new THREE.Float32BufferAttribute(rc, 3));
  rim.setAttribute("ext", new THREE.Float32BufferAttribute(re, 3));
  rim.deleteAttribute("uv"); g.deleteAttribute("uv");
  const m = mesh.material.clone();
  m.onBeforeCompile = mesh.material.onBeforeCompile;
  m.customProgramCacheKey = mesh.material.customProgramCacheKey;
  m.side = THREE.DoubleSide;
  const ear = new THREE.Mesh(mergeGeometries([g, rim]), m);
  ear.castShadow = ear.receiveShadow = true;
  ear.userData.keep = true;
  attach(bone, ear, hinge);
  return ear;
}

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerpTo = (o, k, v, f) => { o[k] += (v - o[k]) * f; };
// Điểm p (pháp tuyến n) có nằm trong lòng khe miệng không: gần đoạn mép miệng A-B (nhìn nghiêng), mặt quay lên / xuống theo khe (m)
// M.w: nửa bề ngang miệng, M.r: độ dày lòng miệng (m)
const inMouth = (M, p, n) => {
  if (!M || Math.abs(p[2]) > (M.w ?? 0.09) || Math.abs(n[0] * M.m[0] + n[1] * M.m[1]) < 0.55) return false;
  const ax = M.B[0] - M.A[0], ay = M.B[1] - M.A[1], t = Math.max(0, Math.min(1, ((p[0] - M.A[0]) * ax + (p[1] - M.A[1]) * ay) / (ax * ax + ay * ay)));
  return Math.hypot(p[0] - M.A[0] - ax * t, p[1] - M.A[1] - ay * t) < (M.r ?? 0.016);
};
const BIG_CAT = { foot: "paw" };
const SPECS = {
  tiger: {
    key: "tiger", len: 1.05, h: 0.98, hipH: 0.94, chest: [0.25, 0.18], belly: [0.16, 0.16], hips: [0.21, 0.17],
    neck: { len: 0.42, angle: 0.25, r0: 0.17, r1: 0.14 },
    head: { len: 0.33, r: 0.15, w: 0.17, muzzle: [0.12, 0.085, 0.1], drop: 0.15, jaw: 0.55, nose: 0.55 },
    legs: { ...BIG_CAT, f: [0.12, 0.08, 0.058, 0.072], h: [0.135, 0.08, 0.052, 0.066], hock: 0.25, fUp: 0.38 },   // chân to khoẻ
    prims: catHead,
    tail: { len: 0.95, r0: 0.042, r1: 0.03, droop: 0.32, curl: -0.55, lift: 0.25 },
    ears: { len: 0.075, w: 0.05, kind: "round", tilt: 0.45 },
    colors: { base: 0xa85e30, back: 0x8e4620, belly: 0xe6ddcf, muzzle: 0xe2d8c8, nose: 0xa86e60, earIn: 0xe2d8c8 },   // cam nâu (bớt rực)
    texture: { size: 1024 },   // da dán ảnh: hoa văn sắc nét
    pattern: PATTERN.tiger(0x0d0a08, 12), eye: { iris: 0xd4a017, x: 0.34, y: 0.38, socket: true, pupil: 0.24, fwd: 1.6 }, cell: 0.016,
    mouth: { teeth: "carn", idle: ["yawn", "roar", "yawn"], open: 0.75, inside: 0x6a2a2e, tongue: 0xc87a80 },
    fur: { density: 9000, cap: 42000, tipColor: 0xd8c4a4, rootDark: 0.2, sheen: 0.3, region: coat({ body: 0.03, w: 0.0016, tip: 0.15, head: 0.02, cheek: 2.6, muzzle: 0.008, belly: 0.045, tail: 0.025, leg: 0.018, neck: 0.035, ruff: 1.4 }) },
    extras: (o) => bWhiskers(o, 0.17),
  },
  lion: {
    key: "lion", len: 1.05, h: 1.05, hipH: 1.0, chest: [0.27, 0.19], belly: [0.17, 0.17], hips: [0.22, 0.18],
    neck: { len: 0.42, angle: 0.3, r0: 0.19, r1: 0.16 },
    head: { len: 0.34, r: 0.165, w: 0.18, muzzle: [0.13, 0.1, 0.1], drop: 0.15, jaw: 0.55 },
    legs: { ...BIG_CAT, f: [0.1, 0.066, 0.048, 0.065], h: [0.115, 0.068, 0.045, 0.06], hock: 0.25, fUp: 0.38 },
    tail: { len: 0.85, r0: 0.036, r1: 0.024, droop: 0.42, curl: -0.25, lift: 0.2, tuft: 0.05 },
    ears: { len: 0.06, w: 0.045, kind: "round", tilt: 0.5 },
    colors: { base: 0xb88c56, back: 0xa47a44, belly: 0xdcc8a4, muzzle: 0xe2d2b4, nose: 0x8f5048, tuft: 0x3b2614, mane: 0x5e3a1e, earIn: 0x5a3a20 },
    ages: { young: 0.65, baby: 0.35 }, femaleScale: 0.85,
    ageMods: (s, age, sex) => { if (sex === "f" || age !== "adult") s.prims = catHead; if (age === "baby") s.pattern = PATTERN.spots(0x8a6a44, 14, 0.18); },   // sư tử cái / con: không bờm; con có đốm mờ
    eye: { iris: 0xc89a2a, x: 0.34, y: 0.38, socket: true, fwd: 1.5, pupil: 0.28 },
    prims: (o) => { catHead(o); const { P, H, neckBase, headJ, neckMid } = o;
      P({ bone: "neck2", c: lerp3(neckMid, headJ, 0.3).map((v, i) => v + [-0.06, 0.06, 0][i]), r: [0.3, 0.33, 0.3], k: 0.06, tag: "mane", noise: [0.06, 14] });
      P({ bone: "head", c: H(-0.06, 0.02), r: [0.16, 0.32, 0.31], k: 0.05, tag: "mane", noise: [0.06, 16] });
      P({ bone: "neck", c: neckBase.map((v, i) => v + [0.08, -0.12, 0][i]), r: [0.22, 0.3, 0.22], k: 0.08, tag: "mane", noise: [0.05, 12] });
    },
    extras: (o) => bWhiskers(o, 0.16),
    mouth: { teeth: "carn", idle: ["roar", "yawn", "roar"], open: 0.8, inside: 0x6a2a2e, tongue: 0xc87a80 },
    fur: { density: 8000, cap: 40000, tipColor: 0xdcc8a0, rootDark: 0.22, sheen: 0.3, region: coat({ body: 0.022, w: 0.0016, tip: 0.2, head: 0.015, muzzle: 0.007, mane: 0.2, maneLift: 0.45, maneSag: 0.5, tuft: 0.08, leg: 0.015, belly: 0.035 }) },
  },
  leopard: {
    key: "leopard", len: 0.72, h: 0.68, hipH: 0.68, chest: [0.17, 0.12], belly: [0.11, 0.11], hips: [0.15, 0.12],
    neck: { len: 0.3, angle: 0.28, r0: 0.12, r1: 0.1 },
    head: { len: 0.22, r: 0.1, w: 0.11, muzzle: [0.08, 0.06, 0.065], drop: 0.15 },
    legs: { ...BIG_CAT, f: [0.065, 0.044, 0.031, 0.042], h: [0.075, 0.045, 0.03, 0.04], hock: 0.25, fUp: 0.38 },
    tail: { len: 0.85, r0: 0.03, r1: 0.024, droop: 0.38, curl: -0.6, lift: 0.2 },
    ears: { len: 0.05, w: 0.034, kind: "round", tilt: 0.45 },
    colors: { base: 0xbf9150, back: 0xa87a3c, belly: 0xece2cc, muzzle: 0xe8dcc6, nose: 0xa86a5a, earIn: 0xe8dcc6 },
    texture: { size: 1024 },   // da dán ảnh: hoa văn sắc nét
    pattern: PATTERN.rosette(0x1a120a, 0xb0702a, 13), eye: { iris: 0xb8c43a, x: 0.34, y: 0.38, socket: true, fwd: 1.5, pupil: 0.28 },
    extras: (o) => bWhiskers(o, 0.11),
    prims: catHead,
    mouth: { teeth: "carn", idle: ["yawn", "roar"], open: 0.75, inside: 0x6a2a2e, tongue: 0xc87a80 },
    fur: { density: 11000, cap: 32000, tipColor: 0xe0d0b0, rootDark: 0.18, sheen: 0.3, region: coat({ body: 0.014, w: 0.0011, tip: 0.1, head: 0.01, cheek: 2.2, muzzle: 0.005, belly: 0.03, tail: 0.016, leg: 0.01 }) },
  },
  // Voi châu Á: lưng vồng cao nhất ở giữa, đầu 2 u trán, tai nhỏ hình tam giác mép trên cuộn lại; vòi dài gần chạm đất, đầu vòi có 1 "ngón" + 2 lỗ mũi;
  // môi dưới nhọn (hàm há được), ngà mọc từ bao ngà dưới gốc vòi; mắt nhỏ trong hốc, lông mi dài; da nhăn nứt nẻ, nếp gấp vòng ở vòi và chân,
  // mảng da bạc màu hồng ở tai - mặt - gốc vòi; lông cứng lưa thưa trên đầu, lưng, chùm lông đen ở đuôi; chân cột: trước 5 móng, sau 4 móng
  elephant: {
    key: "elephant2", len: 1.75, h: 2.6, hipH: 2.4, chest: [0.85, 0.62], belly: [0.95, 0.72], hips: [0.78, 0.6], spread: 0.42,
    neck: { len: 0.5, angle: 0.3, r0: 0.6, r1: 0.5 },
    head: { len: 1.0, r: 0.54, w: 0.46, muzzle: [0.3, 0.32, 0.26], drop: 0.2, jaw: 0.3, nose: 0.3 },
    legs: { foot: "pad", nails: [5, 4], f: [0.32, 0.27, 0.24, 0.28], h: [0.36, 0.27, 0.24, 0.28], hock: 0.3, fUp: 0.47, fWrist: 0.12 },
    tail: { len: 1.15, r0: 0.07, r1: 0.025, droop: 0.3, lift: -0.35, tuft: 0.04, swish: 0.6, back: -0.185, up: 0.03 },   // gốc đuôi ngay trên mặt mông, vòng ra ngoài chỗ mông nở rồi rủ xuống
    colors: { base: 0x6b6560, back: 0x625c57, belly: 0x77716b, hoof: 0xd6cbb6, nose: 0x5a544f, earIn: 0x7a6c69, tuft: 0x1e1a18, muzzle: 0x6e6762 },
    material: { sheen: 0, rough: 0.82 }, cell: 0.03, graze: false,
    eye: { r: 0.034, iris: 0x4a2c14, x: 0.3, y: 0.05, z: 0.96, side: 0.75, lashes: true, socket: true, lid: 0x4e4844 },
    // da bạc màu hồng lốm đốm ở mép tai, mặt trước, gốc vòi; lỗ mũi đầu vòi; lòng miệng hồng
    pattern: (p, n, tag, t, prim) => {
      const S = SPECS.elephant;
      if (tag === "tongue") return [0xb07070, 1];
      if (inMouth(S._mouth, p, n)) return [0x8a5050, 1];
      if (S._nos && S._nos.some((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 0.025)) return [0x1a1614, 1];
      const nz = fbm3(p[0] * 6, p[1] * 6, p[2] * 6);
      let pink = 0;
      if ((tag === "head" || tag === "muzzle") && p[0] > S._faceX) pink = sstep(S._faceX, S._faceX + 0.25, p[0]) * 0.8;
      if (tag === "trunk" && prim.seg <= 2) pink = (1 - (prim.seg + t) / 3) * 0.9;
      pink *= sstep(0.5, 0.62, nz);
      return pink > 0.01 ? [0xc09888, pink] : null;
    },
    // nếp nhăn: [độ nứt, độ gấp nếp, pha nếp] - vòi: nếp vòng dày; chân: nếp ngang; thân: nứt nẻ
    wrinkle: {
      crack: 15, bump: 1.4,
      ext: (p, n, tag, t, prim) => {
        if (tag === "trunk") return [0.5, 0.9, (prim.seg + t) * 7];
        if (tag === "leg" || tag === "legfoot") return [0.85, 0.45 * sstep(1.3, 0.5, p[1]), p[1] * 11 + fbm3(p[0] * 4, p[1] * 2, p[2] * 4) * 3];   // nếp gấp ngang ở cẳng chân, lệch nhịp
        if (tag === "ear") return [0.45, 0, 0];
        if (tag === "claw" || tag === "tongue") return [0, 0, 0];
        return [1, 0.25 * sstep(0.3, -0.6, n[1]), p[0] * 9];     // bụng có nếp gấp dọc nhẹ
      },
    },
    prims: ({ P, B, H, L, h, spec, prims }) => {
      const dr = spec.head.drop;
      spec._faceX = H(0.3, 0)[0];
      P({ bone: "chest", c: [-0.15, h - 0.25, 0], r: [1.0, 0.45, 0.52], k: 0.25, tag: "body" });                                   // lưng vồng cao ở giữa
      [-1, 1].forEach((sd) => P({ bone: "head", c: H(0.06, 0.36, sd * 0.15), r: [0.24, 0.15, 0.16], k: 0.1, tag: "head" }));    // 2 u trán (thấp, không phồng)
      P({ bone: "head", c: H(0.26, 0.02), r: [0.16, 0.38, 0.32], k: 0.1, tag: "head" });                                          // trán phẳng phía trước
      // tai: xương tai ở thái dương (mép trước tai); tấm tai dựng riêng trong extras (elephantEar)
      [-1, 1].forEach((sd) => B(sd < 0 ? "earL" : "earR", "head", H(-0.1, 0.15, sd * 0.5)));
      // vòi: 8 đốt rủ xuống, cuối hơi cong ra trước; nhỏ dần
      let pt = H(0.42, -0.05), prev = "head";
      const segs = 8, pts = [pt], segL = 0.245;
      for (let i = 0; i < segs; i++) {
        B("trunk" + i, prev, pt); prev = "trunk" + i;
        const ang = -1.2 - Math.min(i, 3) * 0.1 + (i > 5 ? (i - 5) * 0.25 : 0);
        pt = [pt[0] + Math.cos(ang) * segL, pt[1] + Math.sin(ang) * segL, 0]; pts.push(pt);
      }
      const rad = (i) => 0.25 - i * 0.024;
      for (let i = 0; i < segs; i++) P({ bone: "trunk" + i, a: pts[i], b: pts[i + 1], ra: rad(i), rb: rad(i + 1), k: 0.05, tag: "trunk", seg: i });
      // đầu vòi: "ngón" ở mép trước, 2 lỗ mũi trên mặt cắt đầu vòi
      const tip = pts[segs], pv = pts[segs - 1], dx = tip[0] - pv[0], dy = tip[1] - pv[1], dl = Math.hypot(dx, dy), ux = dx / dl, uy = dy / dl;
      P({ bone: "trunk7", a: [tip[0] - ux * 0.03 + uy * -0.04, tip[1] - uy * 0.03 - ux * -0.04, 0], b: [tip[0] + ux * 0.07 - uy * 0.045, tip[1] + uy * 0.07 + ux * 0.045, 0], ra: 0.03, rb: 0.016, k: 0.02, tag: "trunk", seg: 7.9 });
      spec._nos = [-1, 1].map((sd) => [tip[0] + ux * 0.045, tip[1] + uy * 0.045, sd * 0.025]);
      spec._nos.forEach((c) => P({ bone: "trunk7", c, r: [0.022, 0.022, 0.016], sub: true }));
      // bao ngà 2 bên dưới gốc vòi
      [-1, 1].forEach((sd) => P({ bone: "head", c: H(0.4, -0.27, sd * 0.2), r: [0.13, 0.1, 0.09], k: 0.08, tag: "muzzle", rigid: true }));
      // hàm dưới: môi dưới nhọn chĩa ra trước dưới gốc vòi; khe miệng khoét dày hơn 2 ô lưới
      B("jaw", "head", H(0.05, -0.28));
      prims.forEach((q) => { if (q.bone === "head" && q.tag === "jaw") { q.bone = "jaw"; q.rigid = true; } });
      P({ bone: "jaw", a: H(0.1, -0.42), b: H(0.52, -0.52), ra: 0.17, rb: 0.035, k: 0.06, tag: "jaw", rigid: true });
      P({ bone: "jaw", c: H(0.3, -0.37), r: [0.16, 0.025, 0.1], rotZ: -dr, k: 0.02, tag: "tongue", rigid: true });
      spec._mouth = { A: H(0.12, -0.32), B: H(0.5, -0.36), m: [Math.sin(dr), Math.cos(dr), 0], w: 0.2, r: 0.05 };
      P({ bone: "head", c: H(0.32, -0.34), r: [0.22, 0.032, 0.24], rotZ: -dr - 0.1, sub: true });
    },
    skinBone: (p, prim) => {
      const M = SPECS.elephant._mouth;
      if (!M || prim.tag === "trunk" || prim.tag === "ear" || Math.abs(p[2]) > 0.28) return null;
      const ax = M.B[0] - M.A[0], ay = M.B[1] - M.A[1], t = ((p[0] - M.A[0]) * ax + (p[1] - M.A[1]) * ay) / (ax * ax + ay * ay);
      if (t < -0.15 || t > 1.2) return null;
      const s = (p[0] - M.A[0]) * M.m[0] + (p[1] - M.A[1]) * M.m[1];
      if (s < 0 && s > -0.3) return "jaw";
      return s >= 0 && prim.bone === "jaw" ? "head" : null;
    },
    femaleExtras: (o) => [-1, 1].forEach((sd) => elephantEar(o, sd)),     // voi châu Á cái: không ngà
    youngExtras: (o) => [-1, 1].forEach((sd) => elephantEar(o, sd)),
    extras: (o) => [-1, 1].forEach((sd) => elephantEar(o, sd) && bHorn(o, [[0.36, -0.26, sd * 0.2], [0.6, -0.46, sd * 0.24], [0.86, -0.56, sd * 0.22], [1.06, -0.5, sd * 0.16]], 0.062, 0xefe6cf, { tipR: 0.22 })),
    fur: {
      count: 3500, tipColor: 0x2a2420, rootDark: 0.1, sheen: 0.1,
      region: (p, n, tag) => {
        if (tag === "tuft") return { len: 0.26, lift: 0.0, w: 0.0028, tip: 0, flow: [0, -1, 0], sag: 0.9 };                     // chùm lông đuôi đen cứng
        if (tag === "head" && n[1] > 0.4) return { len: 0.06, lift: 0.65, d: 0.35, w: 0.0013, tip: 0.3, flow: [-1, 0.5, 0], sag: 0.1 };
        if (tag === "jaw") return { len: 0.04, lift: 0.3, d: 0.25, w: 0.0012, flow: [0, -1, 0] };
        if (tag === "body" && n[1] > 0.6) return { len: 0.045, lift: 0.5, d: 0.08, w: 0.0012, tip: 0.3 };
        if (tag === "trunk") return { len: 0.03, lift: 0.4, d: 0.05, w: 0.001, flow: [0, -1, 0] };
        return null;
      },
    },
    // ud.act: ép làm 1 động tác ("feed" | "smell" | "trumpet" | "idle")
    // vẫy tai; vòi đung đưa; thỉnh thoảng: thò vòi xuống đất nhặt cỏ rồi cuộn vào miệng, giơ vòi đánh hơi, giơ vòi rống (há miệng)
    animate: (bn, dt, t, ud, st) => {
      if ((st.actT = (st.actT ?? 3 + Math.random() * 3) - dt) < 0) { st.act = ud.act ?? (ud.move ? "idle" : ["feed", "feed", "smell", "trumpet", "idle"][Math.floor(Math.random() * 5)]); st.actT = st.act === "feed" ? 6 : st.act === "idle" ? 4 + Math.random() * 4 : 3.5; st.actDur = st.actT; }
      const u = st.act && st.act !== "idle" ? 1 - st.actT / st.actDur : 0, env = Math.sin(Math.min(1, u) * Math.PI);
      const curl = [], k = Math.min(1, dt * 3);
      for (let i = 0; i < 8; i++) {
        let a = Math.sin(t * 0.8 + i * 0.5) * 0.05 + (ud.move ? Math.sin(t * 3 + i) * 0.04 : 0);
        if (st.act === "feed") {                       // 0 - 0.35: thò xuống đất; 0.35 - 0.5: cuộn cỏ; 0.5 - 1: cuộn vòi đưa vào miệng
          const down = sstep(0, 0.25, u) * (1 - sstep(0.4, 0.55, u)), roll = sstep(0.3, 0.45, u) * (1 - sstep(0.85, 1, u)), lift = sstep(0.45, 0.7, u) * (1 - sstep(0.85, 1, u));
          a += (i < 3 ? -0.08 : 0.04) * down + (i > 5 ? 0.5 : 0) * roll + (i >= 2 ? 0.42 : 0.15) * lift;
        } else if (st.act === "smell") a += (i < 2 ? 0.6 : i < 5 ? 0.25 : -0.15) * env;          // giơ vòi ra trước, đầu vòi hếch
        else if (st.act === "trumpet") a += (i < 3 ? 0.7 : 0.3) * env;                            // giơ vòi cao
        curl.push(a);
        bn["trunk" + i].rotation.z += (a - bn["trunk" + i].rotation.z) * k;
      }
      const open = st.act === "trumpet" ? sstep(0.2, 0.4, u) * (1 - sstep(0.8, 0.95, u)) * 0.35 : st.act === "feed" ? sstep(0.6, 0.75, u) * (1 - sstep(0.85, 0.95, u)) * 0.18 : 0;
      bn.jaw.rotation.z = 0.04 - Math.max(open, (ud.mouth ?? 0) * 0.35);
      lerpTo(bn.head.rotation, "z", st.act === "feed" ? -0.12 * env : st.act === "trumpet" ? 0.15 * env : 0, k);
      // tai: quạt nhè nhẹ, thỉnh thoảng vỗ mạnh; dựng xoè khi rống / đánh hơi
      if ((st.flapT = (st.flapT ?? 2) - dt) < 0) st.flapT = 3 + Math.random() * 5;
      // tai chỉ mở ra ngoài rồi trở về vị trí nghỉ (không cụp vào thân)
      const flap = st.flapT < 1.2 ? Math.abs(Math.sin(st.flapT * Math.PI * 2.5)) * 0.45 : 0, spread = (st.act === "trumpet" || st.act === "smell" ? 0.55 : 0) * env;
      bn.earL.rotation.y = -((0.5 + 0.5 * Math.sin(t * 1.1)) * 0.1 + flap + spread);   // dương: tai mở ra ngoài (tai phải), tai trái ngược dấu
      bn.earR.rotation.y = (0.5 + 0.5 * Math.sin(t * 1.1 + 0.4)) * 0.1 + flap + spread;
    },
  },
  giraffe: {
    key: "giraffe", len: 1.25, h: 3.0, hipH: 2.55, chest: [0.55, 0.38], belly: [0.45, 0.35], hips: [0.42, 0.32], spread: 0.25,
    neck: { len: 2.1, angle: 1.0, r0: 0.32, r1: 0.13 },
    head: { len: 0.5, r: 0.13, w: 0.12, muzzle: [0.28, 0.1, 0.085], drop: 0.35, jaw: 0.5 },
    legs: { foot: "hoof", f: [0.13, 0.085, 0.055, 0.065], h: [0.16, 0.085, 0.055, 0.065], hock: 0.33, fUp: 0.3, fWrist: 0.28 },
    tail: { len: 1.0, r0: 0.05, r1: 0.02, droop: 1.0, lift: 0.3, tuft: 0.06 },
    ears: { len: 0.16, w: 0.05, kind: "point", tilt: 1.15 },
    colors: { base: 0xe6cc98, belly: 0xece0c2, nose: 0x3a2a20, hoof: 0x2a2018, tuft: 0x2a1a10, mane: 0x8a5a2a, muzzle: 0xe8d4a8 },
    texture: { size: 1024 },   // da dán ảnh: hoa văn sắc nét
    pattern: PATTERN.patches(0x9b5a26, 0xf0dcb0, 4.5), eye: { iris: 0x2a1a10, x: 0.3, y: 0.3, socket: true, fwd: 0.2, pupil: 0.5, lashes: true }, cell: 0.032,
    prims: ({ P, neckBase, headJ }) => neckTop(P, lerp3(neckBase, headJ, 0.1), lerp3(neckBase, headJ, 0.95), 0.28, 0.12, 0.045, 0.035, "neck2"),
    extras: (o) => [-1, 1].forEach((sd) => bHorn(o, [[-0.02, 0.1, sd * 0.05], [-0.04, 0.2, sd * 0.06], [-0.05, 0.28, sd * 0.065]], 0.035, 0x5a3a20, { tipR: 0.9 })),
    mouth: { teeth: "herb", inside: 0x4a2a3a, tongue: 0x3a2a4a },
    fur: { density: 5000, cap: 30000, tipColor: 0xfff4dc, rootDark: 0.1, sheen: 0.2, region: coat({ body: 0.01, w: 0.0012, tip: 0.1, mane: 0.06, maneLift: 0.95, tuft: 0.2, leg: 0.007 }) },
  },
  zebra: {
    key: "zebra", len: 1.05, h: 1.3, hipH: 1.3, chest: [0.32, 0.22], belly: [0.3, 0.24], hips: [0.3, 0.23],
    neck: { len: 0.7, angle: 0.85, r0: 0.21, r1: 0.12 },
    head: { len: 0.5, r: 0.115, w: 0.1, muzzle: [0.24, 0.075, 0.07], drop: 1.0, jaw: 0.5 },
    legs: { foot: "hoof", f: [0.1, 0.065, 0.042, 0.05], h: [0.13, 0.068, 0.042, 0.05], hock: 0.3, fUp: 0.32, fWrist: 0.2 },
    tail: { len: 0.7, r0: 0.05, r1: 0.02, droop: 1.2, lift: 0.4, tuft: 0.05 },
    ears: { len: 0.14, w: 0.045, kind: "point", tilt: 0.3 },
    colors: { base: 0xf4f2ec, belly: 0xf8f6f2, nose: 0x1a1a1a, muzzle: 0x2a2a2a, mane: 0x1c1c1c, tuft: 0x1c1c1c, hoof: 0x1a1a1a },
    texture: { size: 1024 },   // da dán ảnh: hoa văn sắc nét
    pattern: PATTERN.zebra(11), eye: { iris: 0x2a1a10, x: 0.25, y: 0.3, socket: true, fwd: 0.2, pupil: 0.5, lashes: true }, graze: true,
    prims: ({ P, neckBase, headJ }) => neckTop(P, lerp3(neckBase, headJ, 0.05), lerp3(neckBase, headJ, 1.02), 0.19, 0.11, 0.045, 0.035, "neck2", [0.015, 40]),
    mouth: { teeth: "herb", inside: 0x4a2a2a },
    fur: { density: 9000, cap: 30000, tipColor: 0xffffff, rootDark: 0.05, sheen: 0.2, region: coat({ body: 0.009, w: 0.0011, tip: 0.05, mane: 0.09, maneLift: 0.95, maneSag: 0.05, tuft: 0.25, leg: 0.006 }) },
  },
  rhino: {
    key: "rhino", len: 1.6, h: 1.7, hipH: 1.65, chest: [0.6, 0.48], belly: [0.62, 0.55], hips: [0.55, 0.45], spread: 0.32,
    neck: { len: 0.45, angle: 0.05, r0: 0.5, r1: 0.42 },
    head: { len: 0.75, r: 0.3, w: 0.26, muzzle: [0.4, 0.25, 0.22], drop: 0.55, jaw: 0.6 },
    legs: { foot: "pad", f: [0.22, 0.18, 0.15, 0.18], h: [0.26, 0.18, 0.15, 0.18], hock: 0.3, fUp: 0.44 },
    tail: { len: 0.5, r0: 0.06, r1: 0.03, droop: 1.0, lift: 0.3, tuft: 0.04 },
    ears: { len: 0.16, w: 0.07, kind: "point", tilt: 0.4 },
    colors: { base: 0x77726c, back: 0x6d6862, belly: 0x837d77, nose: 0x5a5550, hoof: 0x4a453f, earIn: 0x837d77 },
    pattern: (p, n, tag) => ((Math.abs(p[0] - 0.25) < 0.025 || Math.abs(p[0] + 0.45) < 0.025) && tag === "body" && n[1] > -0.4 ? [0x5c5752, 0.8] : null),
    material: { sheen: 0, rough: 0.78 }, eye: { r: 0.03, iris: 0x3a2a1a, x: 0.3, y: 0.15, z: 0.95, socket: true, fwd: 0.3, pupil: 0.45, lashes: true }, cell: 0.035, graze: true,
    extras: (o) => { bHorn(o, [[0.85, 0.05, 0], [0.95, 0.35, 0], [0.92, 0.62, 0]], 0.12, 0x8a7e6e, { tipR: 0.05 }); bHorn(o, [[0.55, 0.12, 0], [0.6, 0.3, 0]], 0.08, 0x8a7e6e, { tipR: 0.1 }); },
    mouth: { teeth: "herb", inside: 0x5a3a3a, tongue: 0x9a6a6a },
    wrinkle: { crack: 18, bump: 1.5, ext: (p, n, tag) => (tag === "claw" || tag === "tongue" ? [0, 0, 0] : tag.startsWith("leg") ? [0.9, 0.5 * sstep(1.0, 0.3, p[1]), p[1] * 12] : [1, tag === "neck" ? 0.8 : 0.15, tag === "neck" ? p[0] * 14 : p[0] * 6]) },
  },
  hippo: {
    key: "hippo", len: 1.7, h: 1.45, hipH: 1.4, chest: [0.62, 0.6], belly: [0.7, 0.68], hips: [0.62, 0.58], spread: 0.4,
    neck: { len: 0.4, angle: 0.1, r0: 0.55, r1: 0.5 },
    head: { len: 0.75, r: 0.38, w: 0.42, muzzle: [0.42, 0.3, 0.44], drop: 0.15, jaw: 0.75, nose: 0.35 },
    legs: { foot: "pad", f: [0.22, 0.19, 0.17, 0.19], h: [0.24, 0.19, 0.17, 0.19], hock: 0.3, fUp: 0.45, fWrist: 0.15 },
    tail: { len: 0.3, r0: 0.06, r1: 0.02, droop: 0.9, lift: 0.3 },
    ears: { len: 0.06, w: 0.04, kind: "round", tilt: 0.5 },
    colors: { base: 0x6a5f5a, back: 0x58504c, belly: 0xa88a80, muzzle: 0x8c7470, nose: 0x46383a, earIn: 0xa88a80 },
    material: { sheen: 0, rough: 0.78 }, eye: { r: 0.04, iris: 0x3a2a1a, x: 0.12, y: 0.82, z: 0.55, socket: true, fwd: 0.4, pupil: 0.45, lashes: true }, cell: 0.035,
    mouth: { teeth: "omni", idle: ["yawn", "yawn"], open: 1.1, toothScale: 1.8, inside: 0x9a5a64, tongue: 0xa8707a, gap: 0.05, closeK: 2.4, y: -0.13 },   // hà mã: khe miệng chia đôi mõm to
    wrinkle: { crack: 22, bump: 1.0, ext: (p, n, tag) => (tag === "claw" || tag === "tongue" ? [0, 0, 0] : [0.55, tag === "neck" ? 0.35 : 0.1, p[0] * 10]) },
  },
  bear: {
    key: "bear", len: 0.95, h: 1.1, hipH: 1.05, chest: [0.38, 0.3], belly: [0.34, 0.3], hips: [0.33, 0.28],
    neck: { len: 0.35, angle: 0.1, r0: 0.26, r1: 0.2 },
    head: { len: 0.38, r: 0.17, w: 0.17, muzzle: [0.17, 0.1, 0.1], drop: 0.3 },
    legs: { foot: "paw", f: [0.14, 0.11, 0.09, 0.1], h: [0.16, 0.11, 0.09, 0.1], hock: 0.18, fUp: 0.42 },
    tail: { len: 0.12, r0: 0.05, r1: 0.03, droop: 0.5 },
    ears: { len: 0.07, w: 0.055, kind: "round", tilt: 0.5 },
    // gấu nâu: chân sẫm gần đen, đầu - vai - lưng trên lông hoe đầu (kiểu grizzly), mõm nâu nhạt
    texture: { size: 1024 },   // da dán ảnh (vẽ sẵn: tools/bake_skins.py)
    colors: { base: 0x553823, back: 0x4a3020, belly: 0x4a3222, muzzle: 0x7e6046, nose: 0x1a1210, earIn: 0x3a2414, legs: 0x261810 },
    pattern: (p, n, tag) => ((tag === "head" || tag === "neck" || (tag === "body" && p[0] > 0.1)) && n[1] > 0.2 ? [0x8a6a48, 0.35 * Math.min(1, (n[1] - 0.2) * 2)] : null),
    material: { sheen: 0.12, rough: 0.92, sheenColor: 0x553823 },
    ages: { young: 0.62, baby: 0.32 }, femaleScale: 0.8,
    ageMods: (s, age) => { if (age === "baby" && s.ears) { s.ears.len *= 1.25; s.ears.w *= 1.2; } if (age !== "adult" && s.mouth) s.mouth = { ...s.mouth, idle: ["yawn"] }; },
    eye: { r: 0.022, iris: 0x2a1a10, x: 0.35, y: 0.3, socket: true, fwd: 0.9, pupil: 0.5 },
    prims: ({ P, L, h, cd }) => P({ bone: "chest", c: [L * 0.35, h - cd * 0.15, 0], r: [0.26, 0.18, 0.22], k: 0.08, tag: "body", noise: [0.025, 12] }),
    mouth: { teeth: "omni", idle: ["yawn", "roar"], open: 0.7, closeK: 1.5, fang: 0.7, inside: 0x5a2a2e, tongue: 0xb06a70 },
    fur: { density: 7000, cap: 42000, tipColor: 0xa07c56, rootDark: 0.3, sheen: 0.25, region: coat({ body: 0.06, w: 0.0022, tip: 0.3, head: 0.03, muzzle: 0.01, ear: 0.025, neck: 0.065, leg: 0.05, belly: 0.06, sag: 0.45 }) },
  },
  panda: {
    key: "panda", len: 0.8, h: 0.85, hipH: 0.82, chest: [0.32, 0.27], belly: [0.3, 0.27], hips: [0.29, 0.25],
    neck: { len: 0.28, angle: 0.15, r0: 0.22, r1: 0.18 },
    head: { len: 0.32, r: 0.17, w: 0.18, muzzle: [0.11, 0.08, 0.09], drop: 0.25 },
    legs: { foot: "paw", f: [0.12, 0.1, 0.085, 0.095], h: [0.14, 0.1, 0.085, 0.095], hock: 0.18, fUp: 0.42 },
    tail: { len: 0.1, r0: 0.05, r1: 0.03, droop: 0.4 },
    ears: { len: 0.06, w: 0.06, kind: "round", tilt: 0.55 },
    colors: { base: 0xf2f0ea, belly: 0xe8e4dc, nose: 0x111111, earIn: 0x111111, hoof: 0x111111 },
    pattern: (p, n, tag) => (tag.startsWith("leg") || tag === "ear" || (Math.abs(p[0] - 0.3) < 0.13 && tag === "body" && p[1] > 0.45) ? [0x161616, 1] : null),
    eye: { r: 0.02, iris: 0x2a1a10, x: 0.34, y: 0.3, socket: true, fwd: 0.9, pupil: 0.5 },
    extras: ({ attach, H, spec }) => [-1, 1].forEach((sd) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), pmat(0x141414, 0.8));
      m.scale.set(0.5, 0.75, 1); m.rotation.set(sd * 0.4, -sd * 0.5, -0.5);
      attach("head", m, H(spec.head.len * 0.3, spec.head.r * 0.3, sd * spec.head.w * 0.72));
    }),
    mouth: { teeth: "omni", inside: 0x5a2a2e, tongue: 0xb06a70 },
    fur: { density: 7000, cap: 36000, tipColor: 0xffffff, rootDark: 0.08, sheen: 0.2, region: coat({ body: 0.045, w: 0.002, tip: 0.05, head: 0.025, muzzle: 0.008, ear: 0.025, leg: 0.04, sag: 0.4 }) },
  },
  wolf: {
    key: "wolf", len: 0.78, h: 0.8, hipH: 0.78, chest: [0.2, 0.13], belly: [0.13, 0.12], hips: [0.16, 0.13],
    neck: { len: 0.32, angle: 0.45, r0: 0.14, r1: 0.1 },
    head: { len: 0.26, r: 0.095, w: 0.1, muzzle: [0.17, 0.06, 0.055], drop: 0.2 },
    legs: { foot: "paw", f: [0.065, 0.044, 0.03, 0.037], h: [0.075, 0.045, 0.03, 0.035], hock: 0.28, fUp: 0.4 },
    tail: { len: 0.45, r0: 0.05, r1: 0.05, droop: 0.9, lift: 0.3, bushy: 0.03 },
    ears: { len: 0.1, w: 0.045, kind: "point", tilt: 0.2 },
    // sói xám: yên ngựa sẫm trên lưng - vai, sườn + chân vàng nâu, má - họng - bụng kem, sống mũi sẫm, mặt sau tai nâu, chóp đuôi đen
    texture: { size: 1024 },   // da dán ảnh (vẽ sẵn: tools/bake_skins.py)
    colors: { base: 0x786a58, back: 0x4a4038, belly: 0xc4b8a2, muzzle: 0xa8987e, nose: 0x111111, earIn: 0xd0c4b0 },
    pattern: (p, n, tag, t, prim, sp) => {
      const pup = sp?._pup;
      if (tag === "body" && n[1] > 0.35) return [pup ? 0x3a322c : 0x2e2a26, Math.min(0.85, (n[1] - 0.35) * 2.2)];   // yên ngựa sẫm
      if (tag === "neck" && n[1] > 0.5) return [0x3e3832, 0.5];
      if (tag === "leg" && !pup) return [0x86704f, 0.45];                       // chân vàng nâu
      if (tag === "tail" && p[0] < -(sp?.len ?? 0.78) * 0.5 - 0.3) return [0x161412, 0.9];   // chóp đuôi đen
      if (tag === "muzzle" && n[1] > 0.6) return [0x5a4a3c, 0.6];                // sống mũi sẫm
      return null;
    },
    material: { sheen: 0.1, rough: 0.92, sheenColor: 0x786a58 },          // ánh nhung nhẹ (mặc định 0,35 làm chân - sườn bạc trắng)
    ages: { young: 0.75, baby: 0.4 }, femaleScale: 0.88,
    ageMods: (s, age) => {                                                      // sói con: lông sẫm xám nâu, bông xù
      s._pup = age === "baby";
      if (age === "baby") Object.assign(s.colors, { base: 0x544a40, back: 0x3a322c, belly: 0x8a7e6c, muzzle: 0x6a5e50 });
      if (age === "baby" && s.mouth) s.mouth = { ...s.mouth, idle: null };
    },
    eye: { iris: 0xc8a020, x: 0.33, y: 0.35, socket: true, fwd: 1.2, pupil: 0.3 },
    prims: ({ P, neckBase }) => P({ bone: "neck", c: neckBase.map((v, i) => v + [0.03, 0.02, 0][i]), r: [0.17, 0.2, 0.16], k: 0.05, tag: "neck", noise: [0.025, 22] }),
    mouth: { teeth: "carn", fang: 0.6, closeK: 1.7, idle: ["yawn"], pant: 0.35, open: 0.75, inside: 0x6a2a2e, tongue: 0xd07a84 },
    fur: { density: 8000, cap: 36000, tipColor: 0xb0a490, rootDark: 0.3, sheen: 0.2, region: coat({ body: 0.045, w: 0.0017, tip: 0.22, head: 0.02, cheek: 1.8, muzzle: 0.008, ear: 0.015, neck: 0.06, ruff: 1.6, tail: 0.08, leg: 0.02, belly: 0.05 }) },
  },
  fox: {
    key: "fox", len: 0.45, h: 0.38, hipH: 0.37, chest: [0.1, 0.07], belly: [0.065, 0.062], hips: [0.085, 0.068],
    neck: { len: 0.17, angle: 0.5, r0: 0.072, r1: 0.055 },
    head: { len: 0.14, r: 0.055, w: 0.06, muzzle: [0.11, 0.032, 0.03], drop: 0.15 },
    legs: { foot: "paw", f: [0.032, 0.021, 0.015, 0.02], h: [0.04, 0.022, 0.015, 0.019], hock: 0.28, fUp: 0.4 },
    tail: { len: 0.4, r0: 0.04, r1: 0.055, droop: 0.65, lift: 0.2, bushy: 0.022, tuft: 0.045 },
    ears: { len: 0.08, w: 0.035, kind: "point", tilt: 0.25 },
    colors: { base: 0xb85e28, back: 0x9e4c1e, belly: 0xece4d8, muzzle: 0xe8e0d4, legs: 0x2a1a12, tuft: 0xf2eee8, nose: 0x111111, earIn: 0xe8e0d4 },
    eye: { iris: 0xd09018, x: 0.33, y: 0.38, slit: true, socket: true, fwd: 1.2 },
    mouth: { teeth: "carn", idle: ["yawn"], pant: 0.3, open: 0.75, inside: 0x6a2a2e, tongue: 0xd07a84 },
    fur: { density: 11000, cap: 24000, tipColor: 0xffe8d0, rootDark: 0.25, sheen: 0.2, region: coat({ body: 0.03, w: 0.0011, tip: 0.3, head: 0.012, cheek: 2.0, muzzle: 0.005, ear: 0.01, neck: 0.04, ruff: 1.5, tail: 0.06, tuft: 0.06, leg: 0.01, belly: 0.035 }) },
  },
  // Nai (kiểu nai sao / hoẵng lớn): lông nâu đỏ trầm, lưng sẫm, bụng - trong đùi kem; mũi đen ướt, vòng trắng quanh mép + cằm, vòng sáng quanh mắt;
  // tai to bầu dục chĩa ngang; cổ to (đực có bờm cổ sẫm); đuôi ngắn rủ, mặt dưới trắng, mảng mông trắng viền sẫm; đốm trắng nhạt thành hàng dọc sống lưng
  // đực: gạc 4 nhánh mỗi bên · cái: không gạc, cổ mảnh · con non: đốm trắng dày, chân dài, đầu to, tai to
  deer: {
    key: "deer3", len: 0.9, h: 1.02, hipH: 1.05, chest: [0.27, 0.16], belly: [0.21, 0.155], hips: [0.22, 0.16],
    neck: { len: 0.46, angle: 0.8, r0: 0.16, r1: 0.085 },
    head: { len: 0.32, r: 0.085, w: 0.08, muzzle: [0.16, 0.065, 0.05], drop: 0.8 },
    legs: { foot: "hoof", cloven: true, f: [0.065, 0.04, 0.024, 0.027], h: [0.085, 0.045, 0.025, 0.027], hock: 0.33, fUp: 0.32, fWrist: 0.2 },
    tail: { len: 0.13, r0: 0.045, r1: 0.025, droop: 0.22, lift: -0.35 },
    ears: { len: 0.16, w: 0.055, kind: "point", tilt: 1.15 },
    texture: { size: 1024 },   // da dán ảnh (vẽ sẵn: tools/bake_skins.py)
    colors: { base: 0x6c4630, back: 0x523624, belly: 0xd6c8b2, muzzle: 0x5a3e2c, nose: 0x141010, hoof: 0x2a221c, earIn: 0xb8a48c },
    pattern: (p, n, tag, t, prim, DS = SPECS.deer) => {
      if (tag === "nose") return null;
      if ((tag === "muzzle" || tag === "jaw") && n[1] < -0.35) return [0xeee6da, Math.min(1, (-0.35 - n[1]) * 4)];   // mép dưới + cằm trắng
      if (tag === "head" || tag === "muzzle") {                              // vòng sáng quanh mắt
        if (DS._eyeS && DS._eyeS.some((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < (DS._eyeR ?? 0.02) * 1.8)) return [0xc8b49a, 0.4];
      }
      if (tag === "tail" && n[1] < 0.2) return [0xf4efe6, 1];               // mặt dưới đuôi trắng
      if (tag === "body" && p[0] < -DS.len * 0.62 && p[1] > DS.hipH * 0.62 && Math.abs(n[2]) < 0.55 && n[0] < 0.2) {   // mảng mông trắng viền sẫm
        const e = Math.abs(n[2]);
        return e > 0.42 ? [0x2e2018, 0.8] : [0xf2ece2, 1];
      }
      if (tag === "body" && n[1] > 0.25 && Math.abs(n[2]) < 0.85) {          // đốm dọc lưng (con non dày + rõ, trưởng thành nhạt)
        const sp = PATTERN.spots(0xe9dcc6, DS._spotScale ?? 24, DS._spotSize ?? 0.12)(p, n, tag);
        if (sp) return [sp[0], DS._spotK ?? 0.45];
      }
      if (tag === "neck" && DS._mane) return [0x4a3424, 0.35 * Math.max(0, Math.min(1, (n[1] + 0.3) * 1.5))];   // bờm cổ sẫm (đực), nhạt dần xuống ức
      return null;
    },
    eye: { iris: 0x1e140c, x: 0.3, y: 0.32, socket: true, fwd: 0.2, pupil: 0.55, lashes: true }, graze: true,
    extras: (o) => [-1, 1].forEach((sd) => {                                 // gạc: thân chính cong ra sau rồi lên, 3 nhánh chĩa trước
      const z = sd * 0.05, col = 0x6a5038;
      bHorn(o, [[-0.02, 0.05, z], [-0.08, 0.2, sd * 0.13], [-0.12, 0.38, sd * 0.2], [-0.1, 0.55, sd * 0.22], [-0.04, 0.68, sd * 0.2]], 0.024, col, { tipR: 0.25 });
      bHorn(o, [[-0.03, 0.09, sd * 0.07], [0.06, 0.15, sd * 0.1], [0.14, 0.2, sd * 0.1]], 0.015, col, { tipR: 0.25 });          // nhánh trán
      bHorn(o, [[-0.1, 0.3, sd * 0.18], [-0.02, 0.4, sd * 0.22], [0.04, 0.46, sd * 0.22]], 0.014, col, { tipR: 0.25 });
      bHorn(o, [[-0.11, 0.5, sd * 0.22], [-0.04, 0.6, sd * 0.26], [0.0, 0.64, sd * 0.27]], 0.012, col, { tipR: 0.25 });
    }),
    ages: { young: 0.7, baby: 0.45 }, femaleScale: 0.85, femaleExtras: null, youngExtras: null,   // nai cái, nai con: không gạc
    ageMods: (s, age, sex) => {
      const D = s;
      D._spotScale = age === "baby" ? 15 : 30; D._spotSize = age === "baby" ? 0.2 : 0.16; D._spotK = age === "baby" ? 1 : age === "young" ? 0.55 : 0.28;
      D._mane = age === "adult" && sex === "m";
      if (sex === "f" || age !== "adult") { s.neck.r0 *= 0.88; s.colors.base = age === "baby" ? 0x7e5034 : 0x704a32; }
    },
    // không khoét miệng: nai luôn ngậm (khe miệng + răng lộ ra trông như nhe răng)
    fur: { density: 10000, cap: 30000, tipColor: 0x9c7c5e, rootDark: 0.22, sheen: 0.18, region: coat({ body: 0.012, w: 0.0011, tip: 0.2, head: 0.008, muzzle: 0.004, ear: 0.01, tail: 0.03, leg: 0.007, neck: 0.02 }) },
  },
  antelope: {
    key: "antelope", len: 0.7, h: 0.8, hipH: 0.82, chest: [0.18, 0.12], belly: [0.15, 0.12], hips: [0.16, 0.12],
    neck: { len: 0.32, angle: 0.9, r0: 0.1, r1: 0.06 },
    head: { len: 0.22, r: 0.065, w: 0.065, muzzle: [0.12, 0.045, 0.04], drop: 0.75 },
    legs: { foot: "hoof", f: [0.045, 0.028, 0.019, 0.022], h: [0.06, 0.03, 0.019, 0.022], hock: 0.33, fUp: 0.32, fWrist: 0.2 },
    tail: { len: 0.15, r0: 0.02, r1: 0.015, droop: 0.6, lift: 0.4, tuft: 0.02 },
    ears: { len: 0.11, w: 0.04, kind: "point", tilt: 0.7 },
    colors: { base: 0xc8975a, back: 0xb5844a, belly: 0xf8f2e8, nose: 0x1a1a1a, tuft: 0x1a1a1a, earIn: 0xf8f2e8 },
    pattern: (p, n, tag) => (tag === "body" && Math.abs(n[2]) > 0.7 && Math.abs(p[1] - 0.56) < 0.028 ? [0x1e1712, 1] : null),
    eye: { iris: 0x2a1a10, x: 0.3, y: 0.3, socket: true, fwd: 0.2, pupil: 0.5, lashes: true }, graze: true,
    extras: (o) => [-1, 1].forEach((sd) => bHorn(o, [[0, 0.06, sd * 0.03], [-0.05, 0.2, sd * 0.06], [-0.08, 0.33, sd * 0.05], [-0.04, 0.42, sd * 0.07]], 0.02, 0x2a2420, { rings: true, tipR: 0.2 })),
    mouth: { teeth: "herb", inside: 0x4a2a2a, tongue: 0x9a5a60 },
    fur: { density: 11000, cap: 26000, tipColor: 0xfff0d8, rootDark: 0.12, sheen: 0.2, region: coat({ body: 0.008, w: 0.001, tip: 0.15, head: 0.006, muzzle: 0.003, ear: 0.008, leg: 0.005 }) },
  },
  // Lợn rừng: nặng phía trước, u vai cao hơn mông, thân dẹp 2 bên; đầu hình nêm dài liền vào thân (cổ ngắn, to),
  // mõm thon dài kết thúc bằng đĩa mũi phẳng có 2 lỗ mũi; mắt nhỏ nằm cao; tai nhọn dựng; ngà dưới cong vểnh lên, ngà trên ôm ngoài;
  // bờm lông cứng dựng từ đỉnh đầu dọc sống lưng; lông thô xám nâu "muối tiêu", chân - mõm sẫm; móng chẻ đôi; đuôi thẳng có chùm lông
  // Thỏ rừng: to hơn thỏ nhà, chân sau dài, lông nâu xám lốm đốm (sợi lông khoang sẫm - vàng), bụng - dưới đuôi trắng, chóp tai viền sẫm, ngậm miệng
  hare: {
    key: "hare", len: 0.19, h: 0.19, hipH: 0.27, chest: [0.08, 0.065], belly: [0.085, 0.07], hips: [0.105, 0.085],
    neck: { len: 0.065, angle: 0.65, r0: 0.058, r1: 0.05 },
    head: { len: 0.105, r: 0.052, w: 0.05, muzzle: [0.045, 0.036, 0.038], drop: 0.3 },
    legs: { foot: "paw", f: [0.02, 0.015, 0.011, 0.015], h: [0.048, 0.027, 0.016, 0.019], hock: 0.2, fUp: 0.4 },
    tail: { len: 0.05, r0: 0.03, r1: 0.03, droop: 0.2, lift: 0.5, tuft: 0.034 },
    ears: { len: 0.15, w: 0.02, kind: "round", tilt: 0.3 },
    texture: { size: 512 },   // da dán ảnh (vẽ sẵn: tools/bake_skins.py)
    colors: { base: 0x766248, back: 0x5a4a38, belly: 0xe2dace, nose: 0x6a4e48, earIn: 0xc8a898, tuft: 0xf4f0ea },
    pattern: (p, n, tag) => {
      if (tag === "ear" && p[1] > 0.37) return [0x1e1814, 0.8];                // chóp tai sẫm
      if (tag === "body" || tag === "head" || tag === "neck") {                // lốm đốm sợi lông khoang
        const k = fbm3(p[0] * 420, p[1] * 420, p[2] * 420);
        return k > 0.58 ? [0x3a2e22, 0.3] : k < 0.38 ? [0xa48a66, 0.25] : null;
      }
      return null;
    },
    eye: { iris: 0x3a2410, socket: true, fwd: 0.1, pupil: 0.6, lashes: true }, graze: true, grazeAngle: 0.4,
    material: { sheen: 0.15, rough: 0.9, sheenColor: 0x8a7254 },
    ages: { young: 0.7, baby: 0.45 }, femaleScale: 0.95,
    fur: { density: 25000, cap: 20000, tipColor: 0x9a8a72, rootDark: 0.35, sheen: 0.25, region: coat({ body: 0.016, w: 0.0007, tip: 0.25, head: 0.008, muzzle: 0.003, ear: 0.003, leg: 0.008, tuft: 0.03, belly: 0.016 }) },
    animate: (bn, dt, t) => { bn.neck.position.y += Math.sin(t * 9) * 0.0004; },   // mũi động đậy
  },
  boar: {
    key: "boar2", len: 0.8, h: 0.86, hipH: 0.74, chest: [0.28, 0.17], belly: [0.22, 0.16], hips: [0.2, 0.15],
    neck: { len: 0.2, angle: -0.1, r0: 0.24, r1: 0.19 },
    head: { len: 0.46, r: 0.13, w: 0.11, muzzle: [0.26, 0.04, 0.055], drop: 0.42, jaw: 0.2, nose: 0.5 },
    legs: { foot: "hoof", cloven: true, f: [0.07, 0.045, 0.026, 0.03], h: [0.08, 0.048, 0.026, 0.03], hock: 0.27, fUp: 0.4, fWrist: 0.15 },
    tail: { len: 0.3, r0: 0.02, r1: 0.01, droop: 1.3, lift: 0.25, tuft: 0.022, swish: 1.5 },
    ears: { len: 0.13, w: 0.05, kind: "point", tilt: 0.55 },
    texture: { size: 1024 },   // da dán ảnh (vẽ sẵn: tools/bake_skins.py)
    colors: { base: 0x5a4c40, back: 0x3a3028, belly: 0x5e5044, nose: 0x6a5250, muzzle: 0x3a3028, mane: 0x2a221c, tuft: 0x1f1a16, legs: 0x2a2420, hoof: 0x161310, earIn: 0x3a2f28 },
    eye: { r: 0.016, iris: 0x3a2214, x: 0.2, y: 0.45, z: 1.0, side: 0.55, lashes: true, socket: true, lid: 0x2a211b }, graze: true, grazeAngle: 0.5,
    cell: 0.011,
    // lỗ mũi trên đĩa mũi: tô sẫm; lòng miệng đỏ sẫm, lưỡi hồng
    pattern: (p, n, tag, t, prim, sp) => {
      const S = SPECS.boar;
      if (tag === "tongue") return [0xa05a5a, 1];
      if (sp?._stripes && (tag === "body" || tag === "mane" || tag === "neck") && n[1] > -0.45) {   // lợn con: 4-5 sọc kem chạy dọc thân
        const a = Math.atan2(n[1], Math.abs(n[2]));
        if (Math.sin(a * 9 + 0.6) > 0.35) return [0xc8ae84, 0.85];
      }
      if (inMouth(S._mouth, p, n)) return [0x4a2020, 1];
      const de = S._eyeS ? Math.min(...S._eyeS.map((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) : 1;
      if (de < 0.03) return [0x1a1410, 1 - Math.max(0, de - 0.02) / 0.01];                                                     // viền da sẫm quanh mắt
      if (tag !== "nose" || !S._nos) return null;
      const d = Math.min(...S._nos.map((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
      return d < 0.016 ? [0x120c0a, 1 - d / 0.016 * 0.5] : null;
    },
    prims: ({ P, B, H, L, h, neckBase, spec, prims }) => {
      const dr = spec.head.drop;
      prims.forEach((q) => { if (q.bone === "head" && q.tag === "head" && q.c && Math.abs(q.c[2]) > 0.01) { q.c = [q.c[0], q.c[1] + 0.03, q.c[2]]; q.r = [q.r[0], q.r[1] * 0.7, q.r[2]]; } });   // má: nâng lên trên khe miệng
      P({ bone: "head", a: H(0.02, 0.035), b: H(0.37, 0.0), ra: 0.1, rb: 0.045, k: 0.035, tag: "muzzle" });                    // mõm thon dài (đầu hình nêm), đáy mõm ngang khe miệng
      [-1, 1].forEach((sd) => P({ bone: "head", c: H(0.085, 0.085, sd * 0.07), r: [0.045, 0.018, 0.03], k: 0.02, tag: "head" }));   // gờ mày trên mắt
      P({ bone: "head", c: H(0.0, 0.07), r: [0.17, 0.07, 0.085], rotZ: -dr + 0.25, k: 0.04, tag: "head" });                   // trán dốc liền xuống mõm
      B("snout", "head", H(0.37, -0.02));                                                                                         // đầu mõm cử động riêng (đánh hơi, dũi đất)
      P({ bone: "snout", a: H(0.34, -0.02), b: H(0.435, -0.02), ra: 0.048, rb: 0.044, k: 0.012, tag: "muzzle" });
      P({ bone: "snout", c: H(0.445, -0.02), r: [0.014, 0.044, 0.05], rotZ: -dr, k: 0.008, tag: "nose" });                    // đĩa mũi phẳng
      spec._nos = [-1, 1].map((sd) => H(0.46, -0.024, sd * 0.017));
      spec._nos.forEach((c) => P({ bone: "snout", c, r: [0.012, 0.011, 0.008], sub: true }));                                   // 2 lỗ mũi
      P({ bone: "chest", c: [L * 0.32, h - 0.03, 0], r: [0.22, 0.12, 0.12], k: 0.08, tag: "body" });                           // u vai cao
      P({ bone: "chest", a: [-L * 0.05, h - 0.04, 0], b: [neckBase[0] - 0.02, neckBase[1] + 0.12, 0], ra: 0.03, rb: 0.065, k: 0.06, tag: "mane", noise: [0.01, 30] });   // gờ bờm dọc sống lưng
      P({ bone: "neck2", c: H(-0.12, 0.1), r: [0.12, 0.07, 0.06], k: 0.05, tag: "mane" });                                     // bờm gáy
      // hàm dưới: xương riêng, khớp ở góc miệng -> há được; khe miệng khoét tách môi trên / dưới (khoét sau cùng)
      B("jaw", "head", H(0.06, -0.06));
      prims.forEach((q) => {                                                                                                   // mõm trên theo hẳn đầu, hàm dưới theo hẳn hàm
        if (q.bone === "head" && (q.tag === "muzzle" || q.tag === "nose")) q.rigid = true;
        if (q.bone === "head" && q.tag === "jaw") { q.bone = "jaw"; q.rigid = true; }
      });
      P({ bone: "jaw", a: H(0.08, -0.112), b: H(0.39, -0.094), ra: 0.05, rb: 0.03, k: 0.02, tag: "jaw", rigid: true });     // hàm dưới: nằm hẳn dưới khe miệng
      P({ bone: "jaw", c: H(0.31, -0.094), r: [0.09, 0.024, 0.052], rotZ: -dr, k: 0.02, tag: "jaw", rigid: true });          // cằm bè rộng ôm chân ngà
      P({ bone: "jaw", c: H(0.24, -0.068), r: [0.12, 0.012, 0.034], rotZ: -dr, k: 0.01, tag: "tongue", rigid: true });       // lưỡi
      [-1, 1].forEach((sd) => P({ bone: "jaw", c: H(0.15, -0.098, sd * 0.045), r: [0.1, 0.028, 0.04], rotZ: -dr, k: 0.02, tag: "jaw", rigid: true }));   // má dưới theo hàm
      const mA = H(0.1, -0.057), mB = H(0.45, -0.067);
      spec._mouth = { A: mA, B: mB, m: [Math.sin(dr), Math.cos(dr), 0] };
      P({ bone: "head", c: H(0.275, -0.062), r: [0.18, 0.012, 0.13], rotZ: -dr - 0.025, sub: true });                      // khe miệng: dày hơn 2 ô lưới da mới tách hẳn môi trên / dưới
    },
    extras: (o) => { SPECS.boar.teeth(o); SPECS.boar.tusks(o); },
    femaleExtras: (o) => SPECS.boar.teeth(o),                           // lợn cái: ngà rất nhỏ, gần như không thấy
    ages: { young: 0.62, baby: 0.34 }, femaleScale: 0.82,
    // con non: giữ nguyên hình đầu (toạ độ mõm / ngà cố định) - chỉ thân ngắn lại; lợn con nâu đỏ có sọc dưa kem dọc thân, choai nâu đỏ hết sọc
    ageMods: (s, age) => {
      const S = SPECS.boar;
      s.head = { ...S.head }; s.neck = { ...S.neck };
      if (age !== "adult") s.extras = (o) => S.teeth(o);
      if (age === "baby") Object.assign(s.colors, { base: 0x7a5636, back: 0x5e402a, belly: 0x8a6a4a, mane: 0x4a3424, legs: 0x3a2a20 });
      if (age === "young") Object.assign(s.colors, { base: 0x6a4a34, back: 0x4e3626, belly: 0x6e5440 });
      s._stripes = age === "baby";
    },
    teeth: (o) => {
      // răng: răng cửa dưới chìa ra trước, răng cửa trên nhỏ dưới đĩa mũi, hàng răng hàm 2 bên trong miệng
      const lo = [], hi = [];
      for (let i = 0; i < 6; i++) {
        const z = (i - 2.5) * 0.0085;
        lo.push({ at: [0.395, -0.076, z], dir: [1, 0.55, z * 3], len: 0.022, r: 0.0042 });
        hi.push({ at: [0.418, -0.05, z * 0.9], dir: [0.25, -1, 0], len: 0.011, r: 0.0035 });
      }
      [-1, 1].forEach((sd) => {
        for (let i = 0; i < 7; i++) {                                                     // răng hàm: to dần về phía trong, xếp khít
          const x = 0.13 + i * 0.026, w = 0.03 + i * 0.001, r = 0.0105 - i * 0.0006;
          lo.push({ at: [x, -0.08, sd * w], dir: [0.15, 1, 0], len: 0.018, r });
          hi.push({ at: [x, -0.047, sd * (w + 0.004)], dir: [0.1, -1, 0], len: 0.016, r });
        }
      });
      bTeeth(o, lo, { bone: "jaw" });
      bTeeth(o, hi, { bone: "head" });
    },
    tusks: (o) => [-1, 1].forEach((sd) => {
      bHorn(o, [[0.33, -0.075, sd * 0.04], [0.355, -0.045, sd * 0.07], [0.355, -0.01, sd * 0.09], [0.335, 0.015, sd * 0.095]], 0.0105, 0xeee6d2, { tipR: 0.15, bone: "jaw" });   // ngà dưới mọc từ hàm dưới, cong vểnh ra ngoài môi trên
      bHorn(o, [[0.32, -0.04, sd * 0.04], [0.34, -0.02, sd * 0.065], [0.335, 0.0, sd * 0.075]], 0.008, 0xe6dcc4, { tipR: 0.25 });                                  // ngà trên
    }),
    fur: {
      count: 34000, tipColor: 0xcfc3a8, rootDark: 0.3, sheen: 0.3,
      region: (p, n, tag) => {
        if (tag === "nose" || tag === "hoof" || tag === "claw" || tag === "tongue" || !tag) return null;
        const de = Math.min(...SPECS.boar._eyeS.map((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
        if (de < 0.022) return null;                                                                                            // mép mắt không có lông
        if (de < 0.045) return { len: 0.006 + (de - 0.022) * 0.6, lift: 0.1, w: 0.0012, tip: 0.2, flow: [-1, 0.2, 0] };     // quanh mắt lông ngắn, dài dần ra xa
        if (inMouth(SPECS.boar._mouth, p, n)) return null;
        if (tag === "mane") return { len: 0.03 + 0.07 * Math.min(1, Math.max(0, (p[0] + 0.05) / 0.3)), lift: 0.8, w: 0.0035, tip: 0.35, flow: [-1, 0.2, 0], sag: 0.1 };
        if (tag === "tuft") return { len: 0.07, lift: 0.05, w: 0.002, tip: 0.1, flow: [0, -1, 0], sag: 0.6 };
        if (tag === "tail") return { len: 0.015, lift: 0.1, d: 0.6, w: 0.0015, flow: [0, -1, 0] };
        if (tag === "muzzle" || tag === "jaw") return { len: 0.014, lift: 0.15, d: 0.5, w: 0.0012, tip: 0.2, flow: [-1, 0.3, 0] };
        if (tag === "head") return { len: 0.025, lift: 0.2, w: 0.0018, tip: 0.4, flow: [-1, 0.3, 0] };
        if (tag === "ear") return { len: 0.015, lift: 0.3, d: 0.6, w: 0.0015, tip: 0.2, flow: [0, 1, 0] };
        if (tag === "legfoot") return { len: 0.012, lift: 0.1, d: 0.8, w: 0.0012, flow: [0, -1, 0] };
        if (tag === "leg") return { len: p[1] > 0.4 ? 0.04 : 0.02, lift: 0.1, w: 0.0016, tip: 0.15, flow: [0, -1, 0] };
        if (n[1] > 0.75 && Math.abs(p[2]) < 0.07 && p[0] > -0.1) return { len: 0.07, lift: 0.6, w: 0.003, tip: 0.35, flow: [-1, 0.2, 0], sag: 0.15 };   // bờm chạy tiếp dọc lưng
        if (n[1] < -0.5) return { len: 0.035, lift: 0.15, d: 0.6, w: 0.0016, tip: 0.2 };                                     // bụng
        return { len: 0.05, lift: 0.22, w: 0.0019, tip: 0.8 };                                                                // thân
      },
    },
    // da dưới khe miệng theo hẳn hàm, mẩu hàm nhô lên trên khe theo đầu -> há miệng môi trên / dưới tách gọn
    skinBone: (p, prim) => {
      const M = SPECS.boar._mouth;
      if (prim.bone === "snout") return "snout";                       // đĩa mũi luôn theo xương mõm
      if (!M || Math.abs(p[2]) > 0.14) return null;
      const ax = M.B[0] - M.A[0], ay = M.B[1] - M.A[1], t = ((p[0] - M.A[0]) * ax + (p[1] - M.A[1]) * ay) / (ax * ax + ay * ay);
      if (t < -0.1 || t > 1.0) return null;
      const s = (p[0] - M.A[0]) * M.m[0] + (p[1] - M.A[1]) * M.m[1];
      if (s < 0 && s > -0.13) return "jaw";
      return s >= 0 && prim.bone === "jaw" ? "head" : null;
    },
    // động tác riêng: đứng yên thì dũi mõm đào đất (đầu hất lên xuống, lắc qua lại, vừa ủi vừa nhai) hoặc hếch mõm đánh hơi (đầu mõm giật giật);
    // thỉnh thoảng há miệng kêu; ud.mouth (0..1) để bên ngoài bắt há miệng
    animate: (bn, dt, t, ud, st) => {
      if ((st.gruntT = (st.gruntT ?? 3 + Math.random() * 4) - dt) < 0) st.gruntT = 4 + Math.random() * 6;
      const grunt = st.gruntT > 0.0 && st.gruntT < 0.7 ? Math.sin((st.gruntT / 0.7) * Math.PI) : 0;
      const chew = (st.rootK ?? 0) * (0.5 + 0.5 * Math.sin(t * 9));
      bn.jaw.rotation.z = 0.09 - Math.max(chew * 0.12, grunt * 0.45, (ud.mouth ?? 0) * 0.5);   // 0.07: hàm khép lên cho kín khe miệng lúc ngậm
      st.rootK = (st.rootK ?? 0) + ((ud.move ? 0 : st.graze) - (st.rootK ?? 0)) * Math.min(1, dt * 2);
      const k = st.rootK, oy = Math.sin(t * 6.5) * 0.12 * k, oz = Math.abs(Math.sin(t * 3.3)) * 0.14 * k;
      bn.head.rotation.y += oy - (st.oy ?? 0); bn.head.rotation.z += oz - (st.oz ?? 0); st.oy = oy; st.oz = oz;
      const sniff = (1 - k) * (Math.sin(t * 0.8) > 0.2 ? 1 : 0.15);
      bn.snout.rotation.z = (Math.sin(t * 17) * 0.05 + 0.08 * k * Math.sin(t * 6.5)) * Math.max(sniff, k);
      bn.snout.rotation.y = Math.sin(t * 11) * 0.04 * sniff;
    },
  },
  monkey: {
    key: "monkey", len: 0.3, h: 0.45, hipH: 0.5, chest: [0.1, 0.085], belly: [0.08, 0.07], hips: [0.09, 0.075],
    neck: { len: 0.08, angle: 0.5, r0: 0.05, r1: 0.045 },
    head: { len: 0.12, r: 0.065, w: 0.068, muzzle: [0.05, 0.04, 0.045], drop: 0.1 },
    legs: { foot: "paw", f: [0.035, 0.026, 0.02, 0.025], h: [0.04, 0.028, 0.02, 0.025], hock: 0.2, fUp: 0.45 },
    tail: { len: 0.55, r0: 0.02, r1: 0.012, droop: -0.1, curl: 0.9, lift: 1.2 },
    ears: { len: 0.03, w: 0.028, kind: "round", tilt: 1.2 },
    colors: { base: 0x7a5a3a, back: 0x6a4a2a, belly: 0xa58a6a, muzzle: 0xe2b49c, nose: 0x3a2420, earIn: 0xe2b49c },
    pattern: (p, n, tag) => (tag === "head" && n[0] > 0.55 ? [0xe2b49c, 1] : null),
    eye: { r: 0.012, iris: 0x3a2010, x: 0.38, y: 0.3, z: 0.55, side: 0.25, socket: true, fwd: 1.8, pupil: 0.45 },
    mouth: { teeth: "omni", idle: ["yawn"], open: 0.8, inside: 0x6a2a2e, tongue: 0xc07078 },
    fur: { density: 14000, cap: 22000, tipColor: 0xc8a888, rootDark: 0.2, sheen: 0.2, region: (p, n, tag) => (tag === "head" && n[0] > 0.5 ? null : coat({ body: 0.025, w: 0.0011, tip: 0.3, head: 0.015, muzzle: 0, ear: 0, leg: 0.015, tail: 0.012 })(p, n, tag)) },
  },
  camel: {
    key: "camel", len: 1.1, h: 1.9, hipH: 1.8, chest: [0.42, 0.3], belly: [0.4, 0.32], hips: [0.36, 0.28],
    neck: { len: 0.95, angle: 0.4, r0: 0.2, r1: 0.11 },
    head: { len: 0.38, r: 0.1, w: 0.1, muzzle: [0.22, 0.09, 0.08], drop: 0.05 },
    legs: { foot: "pad", f: [0.12, 0.065, 0.045, 0.08], h: [0.14, 0.068, 0.045, 0.08], hock: 0.3, fUp: 0.32, fWrist: 0.22 },
    tail: { len: 0.45, r0: 0.04, r1: 0.02, droop: 1.2, lift: 0.3, tuft: 0.04 },
    ears: { len: 0.05, w: 0.035, kind: "round", tilt: 0.6 },
    colors: { base: 0xae8858, back: 0x9c784a, belly: 0xc6a678, nose: 0x5a4030, hoof: 0x6a5040, tuft: 0x6a4a2a, earIn: 0xd8b886 },
    eye: { iris: 0x2a1a10, x: 0.3, y: 0.35, socket: true, fwd: 0.2, pupil: 0.5, lashes: true }, cell: 0.035, graze: true,
    prims: ({ P, L, h }) => {
      P({ bone: "chest", c: [L * 0.22, h + 0.02, 0], r: [0.2, 0.22, 0.16], k: 0.12, tag: "body" });
      P({ bone: "spine", c: [-L * 0.22, h - 0.02, 0], r: [0.2, 0.2, 0.15], k: 0.12, tag: "body" });
    },
    mouth: { teeth: "herb", inside: 0x4a2a2a, tongue: 0x9a5a60 },
    fur: { density: 3500, cap: 40000, tipColor: 0xd4ba90, rootDark: 0.18, sheen: 0.18, region: coat({ body: 0.03, w: 0.0018, tip: 0.3, head: 0.015, muzzle: 0.006, neck: 0.04, leg: 0.012, tuft: 0.1 }) },
  },
};
Object.entries(SPECS).forEach(([k, spec]) => withAges(WILDLIFE[k], spec));   // tuổi / giống (beasts.js ageSpec)
WILDLIFE.kangaroo.make = bKangaroo;
WILDLIFE.ostrich.make = bOstrich;
WILDLIFE.crocodile.make = bCrocodile;
Object.assign(ANIMALS, WILDLIFE);
