// Khủng long: T-rex, Giganotosaurus, Spinosaurus, Velociraptor (đi 2 chân) + Triceratops, Ankylosaurus (đi 4 chân).
// Gọi qua monsters.js: makeMonster("trex" | "giga" | "spino" | "raptor" | "trike" | "ankylo", { size, seed, color })
// Quy ước như rồng / kaiju: mét, đầu hướng +x, chân chạm đất y = 0, bên phải +z. Cỡ gốc như thật (T-rex dài ~12 m, cao tới hông ~3 m).
// Mỗi con có:
//   userData.en / vi, userData.update(dt, t)
//   userData.mode "idle" | "walk" (userData.speed: m/s theo cỡ gốc), userData.velocity (đã nhân cỡ - chương trình gọi dời con vật theo +x), userData.altitude = 0
//   userData.roar()                   - gầm (ngửa cổ, há hàm, rung đầu)
//   userData.attack(kiểu)             - "bite": chồm cắn · "tail": quật đuôi sang ngang (ankylo: chuỳ đuôi) · "swipe": vả vuốt (spino) · "pounce": vồ (raptor)
//   userData.charging = true          - cúi đầu chĩa sừng khi lao tới (triceratops)
//   userData.stomp: 0..1 rung khi dậm chân (con to) · userData.onStep(chân, lực) nếu có · userData.sound = createSound() (sound.js) nếu có
// Cách dựng giống kaiju.js: 1 lớp da liền từ bộ xương + khối cơ (anatomy.js), vảy vẽ bằng shader (monsters.js: scaleMaterial),
// răng / sừng / vuốt / gai / lông vũ / buồm lưng là hình riêng gắn vào xương; chân đặt đúng xuống đất bằng IK 2 đốt.
// Lưu ý: monsters.js nhập file này và file này nhập lại hàm của monsters.js (vòng tròn) -> chỉ gọi các hàm đó bên trong lúc dựng.
import { THREE } from "./core.js";
import { buildCreature, fbm3, noise3, worley3 } from "./anatomy.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { scaleSkin, pointGeo, hornGeo, reptileEye } from "./monsters.js";

const C = (h) => new THREE.Color(h);
const mixc = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const V = (a) => new THREE.Vector3(...a);
const lerpTo = (o, k, v, f) => { o[k] += (v - o[k]) * f; };

// =====================================================================
// Bảng màu: back (lưng), base (thân), belly (bụng), stripe (sọc / đốm), head, brow (gờ mày), gum (lợi), claw [gốc, chóp],
//   iris / eyeGlow (mắt), sheen (ánh da), pattern ("stripes" | "spots" | "bands"), sf (độ dày sọc), extra: feather / sail / frill / plate
// =====================================================================
export const DINO_COLORS = {
  trex: { vi: "Nâu sẫm", back: 0x3b2c1e, base: 0x6b5236, belly: 0xc2a77c, stripe: 0x2a1d12, head: 0x5a4430, brow: 0x2a1d12, gum: 0x6a1e1e,
    claw: [0x2a2018, 0xd8ccb0], iris: ["#fff3b0", "#f0a020", "#7a3a06"], eyeGlow: 0xffa030, sheen: 0xd8c098, pattern: "stripes", sf: 2.2 },
  giga: { vi: "Xám bùn", back: 0x3a3a34, base: 0x6a675a, belly: 0xb9b49c, stripe: 0x8a3a1e, head: 0x56544a, brow: 0x7a2a14, gum: 0x6a1e22,
    claw: [0x262420, 0xd0c8b4], iris: ["#fff6c8", "#f0c040", "#8a5208"], eyeGlow: 0xffb840, sheen: 0xc8c4b0, pattern: "bands", sf: 1.6 },
  spino: { vi: "Xanh rêu, buồm đỏ", back: 0x2a3a2e, base: 0x4c6448, belly: 0xc4c2a0, stripe: 0x1c2a20, head: 0x405a42, brow: 0x1c2a20, gum: 0x6a2228,
    claw: [0x1e241c, 0xd2ccb4], iris: ["#fffbd0", "#e0c040", "#6a5208"], eyeGlow: 0xffd040, sheen: 0xb8d0a8, pattern: "spots", sf: 2.6,
    sail: [0x5a3a2a, 0xd8482a, 0xffb040] },
  raptor: { vi: "Vàng cát sọc đen", back: 0x6a4a2a, base: 0xb08a5a, belly: 0xe4d4b0, stripe: 0x2a1c10, head: 0x9a7448, brow: 0x3a2814, gum: 0x7a2a2a,
    claw: [0x1a1410, 0xe8e0d0], iris: ["#fffbd0", "#f0d040", "#a05a08"], eyeGlow: 0xffd040, sheen: 0xe8d8b8, pattern: "stripes", sf: 6,
    feather: [0x3a2a1a, 0xc0502a] },
  trike: { vi: "Xanh ô liu, diềm đỏ cam", back: 0x3e4a2c, base: 0x6a7448, belly: 0xc4bc94, stripe: 0x2e3820, head: 0x5a6440, brow: 0x2e3820, gum: 0x5a2420,
    claw: [0x2a2a22, 0xcfc8b0], iris: ["#fff8d0", "#d8b040", "#6a4a08"], eyeGlow: 0xffc040, sheen: 0xc8d0a8, pattern: "bands", sf: 1.8,
    frill: [0x6a7448, 0xd84a20, 0x2a1810], horn: [0xd8ccb0, 0x3a2e1e] },
  ankylo: { vi: "Nâu đất, giáp sẫm", back: 0x4a3a28, base: 0x7a6444, belly: 0xc8b28a, stripe: 0x2e2216, head: 0x6a563a, brow: 0x2e2216, gum: 0x5a2420,
    claw: [0x2a241c, 0xd0c4a8], iris: ["#fff8d0", "#e0b040", "#6a4a08"], eyeGlow: 0xffc040, sheen: 0xd0c0a0, pattern: "spots", sf: 3,
    plate: [0x5a4630, 0xd8c49a], horn: [0x8a7a5a, 0x2a2016] },
};
const VI = { trex: "Khủng long bạo chúa T-rex", giga: "Giganotosaurus", spino: "Spinosaurus", raptor: "Velociraptor", trike: "Triceratops", ankylo: "Ankylosaurus" };
const EN = { trex: "Tyrannosaurus rex", giga: "Giganotosaurus", spino: "Spinosaurus", raptor: "Velociraptor", trike: "Triceratops", ankylo: "Ankylosaurus" };

// =====================================================================
// Bộ dựng chung: khai báo xương + khối theo cỡ "đơn vị" rồi nhân cỡ S cho cả bộ
// =====================================================================
function kit() {
  const B = [], P = [], parts = [], toes = [];
  return {
    B, P, parts, toes,
    b: (name, parent, at) => B.push({ name, parent, at: [...at] }),
    ell: (bone, c, r, tag, k = 0.06, rotZ = 0, noise) => P.push({ bone, c: [...c], r: [...r], tag, k, rotZ, ...(noise && { noise }) }),
    cone: (bone, a, b, ra, rb, tag, k = 0.06, noise) => P.push({ bone, a: [...a], b: [...b], ra, rb, tag, k, ...(noise && { noise }) }),
    hole: (bone, c, r, tag, rotZ = 0) => P.push({ bone, c: [...c], r: [...r], sub: true, tag, rotZ }),
  };
}
function scaleKit(K, S) {
  const m = (a) => a.map((v) => v * S);
  K.B.forEach((q) => { q.at = m(q.at); });
  K.P.forEach((p) => {
    if (p.c) { p.c = m(p.c); p.r = m(p.r); } else { p.a = m(p.a); p.b = m(p.b); p.ra *= S; p.rb *= S; }
    p.k *= S;
    if (p.noise) p.noise = [p.noise[0] * S, p.noise[1] / S];
  });
  K.parts.forEach(([, g]) => g.scale(S, S, S));
  K.toes.forEach((t) => { t[1] = m(t[1]); t[3] *= S; t[4] *= S; });
}
// Chuỗi xương đuôi theo các điểm [x, y, bán kính]: tail0 gắn vào hông
function tailChain(K, pts, parent = "hips", tag = "tail", noise = null) {
  for (let i = 0; i < pts.length - 1; i++) K.b("tail" + i, i ? "tail" + (i - 1) : parent, [pts[i][0], pts[i][1], 0]);
  for (let i = 0; i < pts.length - 1; i++) K.cone("tail" + i, [pts[i][0], pts[i][1], 0], [pts[i + 1][0], pts[i + 1][1], 0], pts[i][2], pts[i + 1][2], tag, 0.1 * pts[i][2] + 0.02, i < 4 ? noise : null);
  return pts.length - 1;
}

// =====================================================================
// KHUNG 2 CHÂN (theropod) - số đo theo T-rex, các loài khác đổi tham số
//   hip: dài chân · bulk: độ to thân · neck: dài cổ · snout: dài mõm · sw / sh: sọ rộng / cao · croc: mõm cá sấu (hẹp, dài)
//   arm: dài tay · fingers: số ngón tay · tail: dài đuôi · crest: gờ mày to · sickle: vuốt liềm (raptor) · sail: buồm lưng (spino)
// =====================================================================
const THEROPODS = {
  trex:   { S: 1.0, hip: 1, bulk: 1, neck: 1, snout: 1, sw: 1, sh: 1, arm: 1, fingers: 2, tail: 1, teeth: 0.15, cell: 0.045, speed: 2.2 },
  giga:   { S: 1.04, hip: 1.03, bulk: 0.92, neck: 1.08, snout: 1.4, sw: 0.78, sh: 0.92, arm: 1.6, fingers: 3, tail: 1.12, crest: true, teeth: 0.12, cell: 0.046, speed: 2.5 },
  spino:  { S: 1.05, hip: 0.8, bulk: 0.86, neck: 1.3, snout: 2.3, sw: 0.56, sh: 0.7, croc: true, arm: 2.5, fingers: 3, tail: 1.18, sail: 1.9, teeth: 0.07, cell: 0.046, speed: 2.0 },
  raptor: { S: 0.36, hip: 1.05, bulk: 0.7, neck: 1.35, snout: 1.15, sw: 0.66, sh: 0.82, arm: 2.6, fingers: 3, tail: 1.15, sickle: true, feathers: true, teeth: 0.06, cell: 0.018, speed: 3.2 },
};

function theropodBody(P) {
  const K = kit(), { b, ell, cone, hole } = K, h = P.hip, bk = P.bulk;
  const H0 = 2.8 * h;                                                  // độ cao khớp hông
  const R1 = [0.035, 2.4], R2 = [0.02, 4.5];                           // độ sần da thân / chân
  // ---- thân ----
  b("hips", null, [0, H0 + 0.15, 0]); b("spine", "hips", [1.15, H0 + 0.25, 0]); b("chest", "spine", [2.15, H0 + 0.32, 0]);
  const N1 = [2.75 + 0.25 * (P.neck - 1), H0 + 0.55 + 0.35 * (P.neck - 1)];
  const HJ = [3.3 + 0.45 * (P.neck - 1), H0 + 0.92 + 0.5 * (P.neck - 1)];          // khớp đầu (gáy)
  b("neck", "chest", [N1[0], N1[1], 0]); b("head", "neck", [HJ[0], HJ[1], 0]);
  const sh = P.sh, sw = P.sw;
  b("jaw", "head", [HJ[0] + 0.05, HJ[1] - 0.2 * sh, 0]);
  ell("hips", [0, H0 + 0.15, 0], [0.95 * bk, 0.75 * bk, 0.62 * bk], "body", 0.3, 0, R1);
  ell("spine", [1.15, H0 + 0.02, 0], [1.25 * bk, 0.95 * bk, 0.78 * bk], "body", 0.32, 0.06, R1);
  ell("chest", [2.05, H0 + 0.2, 0], [0.85 * bk, 0.8 * bk, 0.64 * bk], "body", 0.3, 0.25, R1);
  ell("spine", [1.0, H0 + 0.52 * bk, 0], [1.6, 0.32 * bk, 0.42 * bk], "body", 0.3, 0.02, R1);   // lưng trơn liền
  // ---- cổ ----
  cone("chest", [2.2, H0 + 0.35, 0], [N1[0], N1[1], 0], 0.68 * bk, 0.52 * bk, "neck", 0.25, R1);
  cone("neck", [N1[0], N1[1], 0], [HJ[0], HJ[1], 0], 0.52 * bk, 0.38 * sh + 0.06, "neck", 0.2, R2);
  ell("neck", [HJ[0] - 0.15, HJ[1] - 0.25 * sh, 0], [0.4, 0.28 * sh, 0.3 * sw], "neck", 0.15, 0.4, R2);     // họng
  // ---- đầu: sọ, mõm, gờ mày, má; hàm dưới; khe miệng + hốc mắt + lỗ mũi khoét sau cùng ----
  const tip = 0.75 + 0.78 * P.snout;                                   // từ gáy tới chóp mõm
  const snw = 0.28 * sw * (P.croc ? 0.55 : 1);                         // nửa bề ngang mõm
  const H = (dx, dy, dz = 0) => [HJ[0] + dx, HJ[1] + dy, dz];
  const mouthY = (dx) => -0.17 * sh - 0.03 * (dx - 0.3);
  const halfW = (dx) => (dx < 0.45 ? 0.36 * sw : 0.36 * sw + (snw - 0.36 * sw) * Math.min(1, (dx - 0.45) / Math.max(0.3, tip - 0.75)));
  ell("head", H(0.45, 0.0), [0.6, 0.47 * sh, 0.44 * sw], "head", 0.12, 0, R2);
  ell("head", H(0.6, 0.25 * sh), [0.52, 0.14 * sh, 0.32 * sw], "head", 0.1, -0.06, R2);
  ell("head", H((0.65 + tip) / 2, -0.03 * sh), [(tip - 0.65) / 2 + 0.1, 0.3 * sh * (P.croc ? 0.6 : 1), snw], "muzzle", 0.12, -0.06, R2);
  ell("head", H(tip - 0.1, -0.06 * sh), [0.14, 0.25 * sh * (P.croc ? 0.75 : 1), snw * (P.croc ? 1.2 : 0.88)], "muzzle", 0.06);
  [-1, 1].forEach((sd) => {
    ell("head", H(0.5, 0.28 * sh, sd * 0.27 * sw), [P.crest ? 0.26 : 0.16, P.crest ? 0.1 : 0.07, 0.08], "brow", 0.05, P.crest ? -0.25 : 0, R2);   // gờ mày
    ell("head", H(0.32, -0.08 * sh, sd * 0.32 * sw), [0.32, 0.28 * sh, 0.14 * sw], "head", 0.08, 0.1, R2);   // má
    ell("jaw", H(0.1, -0.24 * sh, sd * 0.3 * sw), [0.24, 0.2 * sh, 0.13 * sw], "jaw", 0.08, 0, R2);       // cơ hàm
    ell("head", H(tip - 0.1, -0.02 * sh, sd * snw * 0.5), [0.04, 0.025, 0.035], "nose", 0.02);
  });
  if (P.crest) for (let i = 0; i < 4; i++) ell("head", H(0.75 + i * 0.22 * P.snout, 0.13 * sh - i * 0.025, 0), [0.1, 0.06, 0.06], "brow", 0.05);   // gờ sống mũi
  if (P.croc) ell("head", H(0.55, 0.3 * sh), [0.14, 0.09, 0.07], "brow", 0.05);                                                                // mào nhỏ trên sọ
  ell("jaw", H(0.38, -0.36 * sh), [0.46, 0.19 * sh, 0.36 * sw], "jaw", 0.1, -0.03, R2);
  ell("jaw", H((0.6 + tip) / 2, mouthY((0.6 + tip) / 2) - 0.12 * sh), [(tip - 0.6) / 2 + 0.05, 0.13 * sh, snw * 0.92], "jaw", 0.08, -0.03, R2);
  const gap = Math.max(0.045, (P.cell * 1.4) / P.S);
  hole("head", H((0.12 + tip) / 2, mouthY((0.12 + tip) / 2)), [(tip - 0.12) / 2 + 0.08, gap, 0.45 * sw + 0.1], "jaw", -Math.atan(0.03));
  const eye = H(0.5, 0.1 * sh, 0.36 * sw);
  [-1, 1].forEach((sd) => {
    hole("head", [eye[0], eye[1], sd * eye[2]], [0.06, 0.05, 0.06], "head");
    hole("head", H(tip - 0.06, -0.01 * sh, sd * snw * 0.5), [0.025, 0.018, 0.022], "nose");
  });
  // ---- đuôi: dài, thuôn, gần nằm ngang làm đối trọng ----
  const TL = P.tail, tp = [];
  const tr = [0.7, 0.6, 0.5, 0.4, 0.3, 0.21, 0.13, 0.06, 0.02];
  for (let i = 0; i < 9; i++) tp.push([-0.6 - i * 1.02 * TL, H0 + 0.15 - 0.12 * i * (1 + 0.06 * i), tr[i] * bk]);
  const NT = tailChain(K, tp, "hips", "tail", R1);
  cone("hips", [-0.2, H0 + 0.1, 0], [tp[0][0], tp[0][1], 0], 0.8 * bk, tp[0][2], "tail", 0.3, R1);
  // ---- chân: đùi to, cẳng dài, bàn chân 3 ngón như chim ----
  const legs = [], armPts = {};
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R", Z = (z) => sd * z * bk;
    const hU = [0.05, H0, Z(0.55)], hK = [0.65 * h + 0.05, 1.75 * h, Z(0.6)], hH = [-0.08 * h, 0.62 * h, Z(0.62)], hF = [0.3 * h, 0.12 * h, Z(0.62)];
    b("hU" + s, "hips", hU); b("hK" + s, "hU" + s, hK); b("hH" + s, "hK" + s, hH); b("hF" + s, "hH" + s, hF);
    ell("hU" + s, [(hU[0] + hK[0]) / 2 + 0.06, (hU[1] + hK[1]) / 2 + 0.08, Z(0.6)], [0.78 * h * bk + 0.1, 0.5 * bk, 0.42 * bk], "leg", 0.25, Math.atan2(hK[1] - hU[1], hK[0] - hU[0]), R2);
    cone("hU" + s, hU, hK, 0.45 * bk, 0.3 * bk, "leg", 0.2, R2);
    cone("hK" + s, hK, hH, 0.34 * bk, 0.19 * bk, "leg", 0.12, R2);
    ell("hK" + s, [(hK[0] * 2 + hH[0]) / 3 - 0.05, (hK[1] * 2 + hH[1]) / 3, Z(0.6)], [0.45 * h, 0.25 * bk, 0.24 * bk], "leg", 0.12, Math.atan2(hH[1] - hK[1], hH[0] - hK[0]), R2);   // bắp chân
    cone("hH" + s, hH, hF, 0.15 * Math.sqrt(bk), 0.13 * Math.sqrt(bk), "legfoot", 0.06, R2);
    ell("hF" + s, [hF[0], 0.1 * h, hF[2]], [0.18 * h, 0.1 * h, 0.15 * bk], "foot", 0.06);
    [-0.34, 0, 0.34].forEach((a, i) => {
      const len = (i === 1 ? 0.55 : 0.42) * h, b0 = [hF[0] + 0.06, 0.1 * h, hF[2] + Math.sin(a) * 0.08 * bk];
      const tipP = [b0[0] + Math.cos(a) * len, 0.07 * h, b0[2] + Math.sin(a) * len * 0.8];
      if (P.sickle && i === 0) {                                       // ngón trong dựng lên mang vuốt liềm
        const up = [b0[0] + 0.12 * h, 0.2 * h, b0[2] + sd * -0.02];
        cone("hF" + s, b0, up, 0.1 * h, 0.07 * h, "toe", 0.03);
        K.toes.push(["hF" + s, up, [0.6, 0.6, 0], 0.32 * h, 0.06 * h, 0.9]);
        return;
      }
      cone("hF" + s, b0, tipP, 0.1 * h * Math.sqrt(bk), 0.07 * h * Math.sqrt(bk), "toe", 0.03);
      K.toes.push(["hF" + s, [tipP[0] - Math.cos(a) * 0.04, 0.08 * h, tipP[2] - Math.sin(a) * 0.03], [Math.cos(a), -0.1, Math.sin(a) * 0.8], 0.22 * h, 0.06 * h * Math.sqrt(bk), 0.35]);
    });
    legs.push(s);
    // ---- tay: T-rex 2 ngón bé tí, Giga 3 ngón, Spino tay to vuốt lớn, Raptor tay dài ----
    const A = P.arm, aU = [2.45, H0 - 0.05, Z(0.5)], aL = [aU[0] + 0.22 * A, aU[1] - 0.32 * A, Z(0.56)], aH = [aL[0] + 0.28 * A, aL[1] - 0.04 * A, Z(0.52)];
    b("aU" + s, "chest", aU); b("aL" + s, "aU" + s, aL); b("aH" + s, "aL" + s, aH);
    armPts[s] = { aL, aH, sd };
    cone("aU" + s, aU, aL, 0.13 * A ** 0.6 * bk, 0.09 * A ** 0.6 * bk, "arm", 0.08, R2);
    cone("aL" + s, aL, aH, 0.09 * A ** 0.6 * bk, 0.065 * A ** 0.6 * bk, "arm", 0.05, R2);
    ell("aH" + s, [aH[0] + 0.04 * A, aH[1] - 0.01, aH[2]], [0.07 * A ** 0.7, 0.04 * A ** 0.7, 0.05 * A ** 0.7], "hand", 0.03);
    for (let f = 0; f < P.fingers; f++) {
      const a = (f - (P.fingers - 1) / 2) * 0.35, fl = (P.fingers === 2 ? 0.14 : 0.12) * A ** 0.8;
      const f0 = [aH[0] + 0.07 * A ** 0.7, aH[1] - 0.01, aH[2] + Math.sin(a) * 0.04 * A ** 0.7], f1 = [f0[0] + Math.cos(a) * fl, f0[1] - fl * 0.55, f0[2] + Math.sin(a) * fl * 0.6];
      cone("aH" + s, f0, f1, 0.026 * A ** 0.7, 0.02 * A ** 0.7, "hand", 0.02);
      K.toes.push(["aH" + s, f1, [Math.cos(a) * 0.6, -0.7, Math.sin(a) * 0.4], (P.croc ? 0.16 : 0.1) * A ** 0.8, 0.022 * A ** 0.7, 0.7]);
    }
  });
  return { K, H0, HJ, tip, mouthY, halfW, eye, NT, tp, legs, armPts, H };
}

// Màu da chung: lưng sẫm bụng nhạt, sọc / đốm / băng ngang theo thân, đầu sẫm hơn, trong miệng đỏ, lốm đốm nhẹ
const LIMBT = new Set(["leg", "legfoot", "foot", "toe", "arm", "hand"]);
const FREQ = { head: 34, brow: 40, muzzle: 40, jaw: 34, nose: 44, neck: 24, body: 18, tail: 22, leg: 24, legfoot: 30, foot: 32, toe: 40, arm: 30, hand: 40, frill: 30, plate: 26, beak: 0, club: 22 };
function makeColor(PAL, S, mouth) {
  const col0 = {}; for (const k in PAL) if (typeof PAL[k] === "number") col0[k] = C(PAL[k]);
  return (p, n, tag) => {
    const x = p[0] / S, y = p[1] / S, z = p[2] / S;
    let col = mixc(col0.base, col0.back, sstep(-0.05, 0.75, n[1]));
    col = mixc(col, col0.belly, sstep(-0.1, -0.7, n[1]) * (LIMBT.has(tag) ? 0.35 : 0.9));
    if (tag === "head" || tag === "muzzle" || tag === "jaw" || tag === "brow" || tag === "nose") col = mixc(col, col0.head, 0.45 * sstep(-0.3, 0.4, n[1]));
    if (tag === "brow" || tag === "nose") col = mixc(col, col0.brow, 0.55);
    if (tag === "beak") col = mixc(C(0x2a2420), C(0x6a5a44), sstep(-0.5, 0.6, n[1]));
    // hoa văn
    const dors = sstep(-0.25, 0.45, n[1]);
    if (PAL.pattern === "stripes") {
      const s = Math.sin(x * PAL.sf + fbm3(x * 0.7, y * 0.7, z * 0.7) * 3.2 + Math.abs(z) * 0.6);
      col = mixc(col, col0.stripe, sstep(0.45, 0.8, s) * dors * 0.7);
    } else if (PAL.pattern === "bands") {
      const s = Math.sin(x * PAL.sf + fbm3(x * 0.5, y * 0.5, z * 0.5) * 2.5);
      col = mixc(col, col0.stripe, sstep(0.6, 0.9, s) * dors * 0.45);
    } else if (PAL.pattern === "spots") {
      const [d1] = worley3(x * PAL.sf, y * PAL.sf, z * PAL.sf);
      col = mixc(col, col0.stripe, sstep(0.32, 0.16, d1) * dors * 0.6);
    }
    if (mouth && mouth(p)) return [...col0.gum.toArray(), 0, 0, 0];
    col.multiplyScalar(0.84 + 0.28 * fbm3(x * 1.3, y * 1.3, z * 1.3) + 0.06 * (noise3(x * 9, y * 9, z * 9) - 0.5));
    col.multiplyScalar(1 - 0.18 * sstep(-0.2, -0.9, n[1]));
    const freq = FREQ[tag] ?? 20;
    return [col.r, col.g, col.b, 0, 0, freq ? 1 + Math.log2(freq / 12) : 0];
  };
}

// Gộp hình theo xương rồi gắn vào xương (hình đang ở toạ độ con vật)
function attachParts(parts, mat, { attach, rest }) {
  const byBone = new Map();
  parts.forEach(([bone, geo]) => { if (!byBone.has(bone)) byBone.set(bone, []); byBone.get(bone).push(geo); });
  byBone.forEach((list, bone) => {
    const r = rest[bone];
    const m = new THREE.Mesh(mergeGeometries(list.map((g) => { g.translate(-r[0], -r[1], -r[2]); ["uv", "ph", "pu"].forEach((a) => g.deleteAttribute(a)); return g; })), mat);
    m.castShadow = true;
    attach(bone, m);
  });
}
// Tìm điểm cao nhất trên da (lưng) tại x, ở bề ngang |z| < w
function backTop(pos, x, w = 0.08, dx = 0.06) {
  let best = -1e9;
  for (let v = 0; v < pos.length; v += 3) if (Math.abs(pos[v] - x) < dx && Math.abs(pos[v + 2]) < w && pos[v + 1] > best) best = pos[v + 1];
  return best > -1e8 ? best : null;
}
// Xương gần nhất (theo rest) trong 1 danh sách tên xương
const nearestBone = (rest, names, x) => names.reduce((a, n) => (Math.abs(rest[n][0] - x) < Math.abs(rest[a][0] - x) ? n : a), names[0]);

// Buồm lưng (spino) / vây đuôi: màng da căng giữa các gai xương; mỗi đoạn gắn vào xương gần nhất để uốn theo thân
function sailParts(pos, rest, { x0, x1, height, bones, S, colors, ribs = 18, side = 0.025 }) {
  const out = [], base = C(colors[0]), mid = C(colors[1]), top = C(colors[2]);
  const N = 40;
  const prof = (t) => height * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.75) * (1 - 0.15 * t);
  const xs = [], ys = [], hs = [];
  for (let i = 0; i <= N; i++) { const x = x1 + (x0 - x1) * (i / N), y = backTop(pos, x, 0.08 * S, 0.08 * S); xs.push(x); ys.push(y ?? (ys.at(-1) ?? 0)); hs.push(prof(i / N) * S); }
  // màng: dải nhiều đoạn theo xương
  const byBone = new Map();
  for (let i = 0; i < N; i++) {
    const bone = nearestBone(rest, bones, (xs[i] + xs[i + 1]) / 2);
    if (!byBone.has(bone)) byBone.set(bone, []);
    byBone.get(bone).push(i);
  }
  byBone.forEach((ids, bone) => {
    const pos2 = [], colA = [], idx = [];
    const R = 6;
    ids.forEach((i, k) => {
      [i, i + 1].forEach((j) => {
        for (let r = 0; r <= R; r++) {
          const f = r / R, wob = Math.sin(j * 1.7) * 0.02 * S * f;
          const yy = ys[j] - 0.05 * S + hs[j] * f;
          [-1, 1].forEach((sd) => { pos2.push(xs[j] + wob, yy, sd * side * S * (1 - 0.7 * f)); const c = f < 0.6 ? mixc(base, mid, f / 0.6) : mixc(mid, top, (f - 0.6) / 0.4); const rib = Math.abs(Math.sin(j / N * Math.PI * ribs)) > 0.93 ? 0.7 : 1; colA.push(c.r * rib, c.g * rib, c.b * rib); });
        }
      });
      const o = k * 2 * (R + 1) * 2;
      for (let r = 0; r < R; r++) for (let sd = 0; sd < 2; sd++) {
        const a = o + r * 2 + sd, b = a + 2, c = o + (R + 1) * 2 + r * 2 + sd, d = c + 2;
        if (sd) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos2, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colA, 3));
    g.setIndex(idx); g.computeVertexNormals();
    out.push([bone, g]);
  });
  return out;
}

function theropod(species, { seed = 1, color } = {}) {
  const P = THEROPODS[species], PAL = DINO_COLORS[color && DINO_COLORS[color] ? color : species], S = P.S;
  const D = theropodBody(P), { K, HJ, tip, mouthY, halfW } = D;
  // ---- răng (hình riêng), vuốt: dựng theo đơn vị rồi nhân cỡ cùng bộ khung ----
  const hr = (i) => { const v = Math.sin(i * 127.1 + seed * 31.7) * 43758.5453; return v - Math.floor(v); };
  const tooth = { flat: 0.75, bend: 0.12, cBase: 0xc8bc9c, cTip: 0xf6f0e0, seg: 6 };
  let ti = 0;
  [-1, 1].forEach((sd) => {
    for (let dx = 0.22; dx < tip - 0.05; dx += 0.075 * Math.max(0.7, P.teeth / 0.12)) {
      const w = halfW(dx) * 0.86, th = P.teeth * (0.55 + 0.6 * hr(ti++)) * (dx < 0.4 ? 0.7 : 1);
      K.parts.push(["head", pointGeo([HJ[0] + dx, HJ[1] + mouthY(dx) + 0.04, sd * w], [0.05 * (hr(ti) - 0.5), -1, sd * 0.12], [-1, 0, 0], th, 0.012 + th * 0.18, tooth)]);
      const lx = dx + 0.035, lh = P.teeth * (0.45 + 0.4 * hr(ti++));
      if (lx < tip - 0.06) K.parts.push(["jaw", pointGeo([HJ[0] + lx, HJ[1] + mouthY(lx) - 0.04, sd * halfW(lx) * 0.8], [0.05 * (hr(ti) - 0.5), 1, sd * 0.08], [-1, 0, 0], lh, 0.011 + lh * 0.18, tooth)]);
    }
  });
  // lông vũ (raptor): mào gáy + cánh tay + chóp đuôi
  const feathers = [];
  if (P.feathers) {
    const [fb, ft] = PAL.feather, fo = (c) => ({ flat: 0.12, bend: 0.35, cBase: fb, cTip: ft, seg: 6, ...c });
    const neck0 = [2.2, D.H0 + 0.35];
    for (let i = 0; i <= 8; i++) {                                     // bờm lông dọc gáy + cổ
      const t = i / 8, cx = HJ[0] + (neck0[0] - HJ[0]) * t, cy = HJ[1] + (neck0[1] - HJ[1]) * t, r = (0.38 * P.sh + 0.06) * (1 - t) + 0.68 * P.bulk * t;
      feathers.push([t < 0.5 ? "neck" : "chest", pointGeo([cx - 0.05, cy + r * 0.8, 0], [-0.8, 1, 0], [-1, -0.4, 0], 0.5 - 0.15 * t, 0.1, fo())]);
    }
    for (let i = 0; i < 4; i++) feathers.push(["head", pointGeo(D.H(0.2 + i * 0.12, 0.3 * P.sh, 0), [-1, 0.7, 0], [0, -1, 0], 0.4, 0.09, fo())]);   // mào sau sọ
    Object.entries(D.armPts).forEach(([s, { aL, aH, sd }]) => {        // lông cánh dọc cẳng tay
      for (let i = 0; i <= 5; i++) {
        const t = i / 5, p = [aL[0] + (aH[0] - aL[0]) * t, aL[1] + (aH[1] - aL[1]) * t + 0.03, aL[2] + (aH[2] - aL[2]) * t + sd * 0.05];
        feathers.push(["aL" + s, pointGeo(p, [-0.85, -0.45, sd * 0.3], [0, 1, 0], 0.55 - 0.05 * i, 0.1, fo({ bend: 0.2 }))]);
      }
    });
    const lt = D.tp.length - 2;
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 1.8; feathers.push(["tail" + (lt - 1), pointGeo([D.tp[lt][0] + 0.5, D.tp[lt][1] + 0.02, Math.sin(a) * 0.06], [-Math.cos(a * 0.5), 0.08, Math.sin(a) * 0.8], [0, 1, 0], 0.95, 0.12, fo({ bend: 0.1 }))]); }
  }
  scaleKit(K, S);
  feathers.forEach(([, g]) => g.scale(S, S, S));
  const HJs = HJ.map((v) => v * S), mouth = (p) => { const dx = p[0] / S - HJ[0]; return dx > 0.12 && dx < tip - 0.04 && Math.abs(p[1] / S - HJ[1] - mouthY(dx)) < 0.05 && Math.abs(p[2] / S) < halfW(dx) * 0.95; };
  const salt = species + JSON.stringify(P) + JSON.stringify(PAL) + makeColor.toString();
  const body = buildCreature({
    key: "dino-" + species + "-" + (color ?? species), salt, bones: K.B, prims: K.P, color: makeColor(PAL, S, mouth), cell: P.cell, soft: 0.06 * S, texture: { size: S > 0.6 ? 2048 : 1024, cellK: 1.3 },
    skinBone: (p) => {                                                // đầu / hàm tách rời theo khe miệng
      const dx = p[0] / S - HJ[0];
      if (dx < 0.16 || Math.abs(p[2] / S) > 0.6) return null;
      const dy = p[1] / S - HJ[1];
      if (dy < -0.8 || dy > 0.6) return null;
      return dy < mouthY(dx) ? "jaw" : "head";
    },
  });
  return finish(species, P, PAL, body, K, { seed, S, HJs, feathers, biped: true, D });
}

// =====================================================================
// KHUNG 4 CHÂN: Triceratops (sừng + diềm cổ), Ankylosaurus (giáp gai + chuỳ đuôi)
// =====================================================================
const QUADS = {
  trike: { S: 1.0, cell: 0.038, speed: 1.8 },
  ankylo: { S: 1.0, cell: 0.034, speed: 1.3 },
};
function quadLegs(K, legs, R2) {
  // legs: { s: tên chân ("H" sau / "F" trước), pts: [khớp gốc, gối / khuỷu, cổ chân, bàn chân], parent, r: [đùi, cẳng, bàn], bk }
  legs.forEach(({ key, pts, parent, r, toes = 3 }) => {
    [-1, 1].forEach((sd) => {
      const s = key + (sd < 0 ? "L" : "R"), Z = (p) => [p[0], p[1], sd * p[2]];
      const [U, Kn, Hh, F] = pts.map(Z), n = ["U", "K", "H", "F"].map((x) => s + x);
      K.b(n[0], parent, U); K.b(n[1], n[0], Kn); K.b(n[2], n[1], Hh); K.b(n[3], n[2], F);
      K.ell(n[0], [(U[0] + Kn[0]) / 2, (U[1] + Kn[1]) / 2 + 0.05, (U[2] + Kn[2]) / 2], [Math.hypot(U[0] - Kn[0], U[1] - Kn[1]) * 0.62, r[0] * 0.9, r[0] * 0.8], "leg", 0.2, Math.atan2(Kn[1] - U[1], Kn[0] - U[0]), R2);
      K.cone(n[1], Kn, Hh, r[1], r[1] * 0.75, "leg", 0.1, R2);
      K.cone(n[2], Hh, F, r[2], r[2] * 0.95, "legfoot", 0.06, R2);
      K.ell(n[3], [F[0] + 0.05, F[1] + 0.02, F[2]], [r[2] * 1.2, r[2] * 0.6, r[2] * 1.15], "foot", 0.05);
      for (let i = 0; i < toes; i++) {
        const a = (i - (toes - 1) / 2) * 0.45, t0 = [F[0] + r[2] * 0.9 * Math.cos(a), 0.06, F[2] + r[2] * Math.sin(a)];
        K.toes.push([n[3], t0, [Math.cos(a), -0.2, Math.sin(a)], r[2] * 0.55, r[2] * 0.3, 0.2]);
      }
    });
  });
}

function trikeBody() {
  const K = kit(), { b, ell, cone, hole } = K, R1 = [0.03, 2.6], R2 = [0.018, 5];
  b("hips", null, [0, 2.15, 0]); b("spine", "hips", [1.25, 2.1, 0]); b("chest", "spine", [2.35, 1.95, 0]);
  b("neck", "chest", [3.0, 1.75, 0]); b("head", "neck", [3.35, 1.72, 0]); b("jaw", "head", [3.6, 1.4, 0]);
  ell("hips", [0.1, 2.08, 0], [0.95, 0.75, 0.72], "body", 0.3, 0, R1);
  ell("spine", [1.25, 1.85, 0], [1.4, 0.92, 0.98], "body", 0.35, 0.03, R1);
  ell("chest", [2.3, 1.72, 0], [0.78, 0.72, 0.74], "body", 0.3, 0.15, R1);
  cone("chest", [2.5, 1.8, 0], [3.25, 1.72, 0], 0.62, 0.48, "neck", 0.25, R1);
  const Hd = (dx, dy, dz = 0) => [3.35 + dx, 1.72 + dy, dz];
  ell("head", Hd(0.35, 0.05), [0.55, 0.42, 0.4], "head", 0.15, -0.1, R2);
  ell("head", Hd(0.92, -0.08), [0.5, 0.33, 0.27], "muzzle", 0.12, -0.25, R2);
  ell("head", Hd(1.36, -0.25), [0.16, 0.22, 0.14], "beak", 0.06, -0.5);
  [-1, 1].forEach((sd) => ell("head", Hd(0.42, -0.2, sd * 0.36), [0.24, 0.18, 0.1], "head", 0.08, 0, R2));   // má (gò má nhọn)
  // diềm cổ: tấm dày ngả lên trên ra sau từ gáy
  ell("head", Hd(-0.33, 0.66), [0.1, 1.0, 1.08], "frill", 0.12, 0.52);
  ell("head", Hd(-0.05, 0.25), [0.32, 0.4, 0.5], "head", 0.15, 0.4);
  ell("jaw", Hd(0.75, -0.42), [0.58, 0.14, 0.25], "jaw", 0.08, -0.22, R2);
  ell("jaw", Hd(1.25, -0.5), [0.14, 0.1, 0.12], "beak", 0.05, -0.4);
  hole("head", Hd(0.82, -0.31), [0.66, 0.04, 0.32], "jaw", -0.24);
  [-1, 1].forEach((sd) => { hole("head", Hd(0.52, 0.12, sd * 0.33), [0.06, 0.05, 0.06], "head"); hole("head", Hd(1.22, -0.06, sd * 0.1), [0.04, 0.03, 0.03], "nose"); });
  const tp = [[-0.7, 2.05, 0.55], [-1.6, 1.85, 0.45], [-2.5, 1.6, 0.35], [-3.4, 1.35, 0.25], [-4.2, 1.1, 0.16], [-4.9, 0.9, 0.08], [-5.4, 0.78, 0.02]];
  const NT = tailChain(K, tp, "hips", "tail", R1);
  cone("hips", [-0.2, 2.05, 0], [tp[0][0], tp[0][1], 0], 0.72, 0.55, "tail", 0.3, R1);
  quadLegs(K, [
    { key: "h", parent: "hips", pts: [[0.05, 1.95, 0.6], [0.45, 1.05, 0.66], [-0.05, 0.38, 0.66], [0.12, 0.08, 0.66]], r: [0.5, 0.26, 0.17], toes: 4 },
    { key: "f", parent: "chest", pts: [[2.45, 1.6, 0.62], [2.2, 0.95, 0.78], [2.42, 0.32, 0.72], [2.5, 0.06, 0.72]], r: [0.36, 0.22, 0.15], toes: 4 },
  ], R2);
  // sừng, gờ diềm (dựng theo toạ độ con vật)
  const [hb, ht] = DINO_COLORS.trike.horn;
  [-1, 1].forEach((sd) => K.parts.push(["head", hornGeo([Hd(0.5, 0.3, sd * 0.17), Hd(0.85, 0.52, sd * 0.2), Hd(1.25, 0.66, sd * 0.2), Hd(1.55, 0.7, sd * 0.19)], 0.085, { cBase: hb, cTip: ht, rings: 0.6, seg: 18, rad: 10 })]));
  K.parts.push(["head", hornGeo([Hd(1.1, 0.18), Hd(1.2, 0.36), Hd(1.27, 0.46)], 0.065, { cBase: hb, cTip: ht, seg: 10, rad: 8 })]);
  [-1, 1].forEach((sd) => K.parts.push(["head", pointGeo(Hd(0.45, -0.32, sd * 0.42), [0.2, -0.6, sd * 0.8], [-1, 0, 0], 0.16, 0.05, { flat: 0.7, cBase: hb, cTip: ht })]));
  const fc = Hd(-0.33, 0.66), ax = [Math.cos(0.52), Math.sin(0.52)], up = [-Math.sin(0.52), Math.cos(0.52)];
  for (let i = 0; i <= 16; i++) {                                       // gai nhỏ viền diềm (epoccipital)
    const a = Math.PI * (0.08 + 0.84 * i / 16), u = Math.cos(a), v = Math.sin(a);
    const p = [fc[0] + up[0] * v * 0.98, fc[1] + up[1] * v * 0.98, u * 1.06];
    K.parts.push(["head", pointGeo(p, [up[0] * v + ax[0] * 0.15, up[1] * v + ax[1] * 0.15, u * 1.1], ax.concat(0), 0.1, 0.05, { flat: 0.5, bend: 0, cBase: hb, cTip: ht })]);
  }
  return { K, NT, frill: { c: fc, ax, up } };
}

function ankyloBody() {
  const K = kit(), { b, ell, cone, hole } = K, R1 = [0.03, 3], R2 = [0.018, 5];
  b("hips", null, [0, 1.45, 0]); b("spine", "hips", [1.1, 1.5, 0]); b("chest", "spine", [2.1, 1.35, 0]);
  b("neck", "chest", [2.7, 1.2, 0]); b("head", "neck", [3.0, 1.12, 0]); b("jaw", "head", [3.2, 0.95, 0]);
  ell("spine", [0.9, 1.35, 0], [2.0, 0.6, 1.15], "body", 0.3, 0, R1);
  ell("hips", [0.1, 1.32, 0], [0.9, 0.55, 1.0], "body", 0.25, 0, R1);
  ell("chest", [2.0, 1.2, 0], [0.7, 0.5, 0.85], "body", 0.25, 0, R1);
  cone("chest", [2.3, 1.2, 0], [3.0, 1.12, 0], 0.48, 0.36, "neck", 0.2, R1);
  const Hd = (dx, dy, dz = 0) => [3.0 + dx, 1.12 + dy, dz];
  ell("head", Hd(0.3, 0.04), [0.4, 0.25, 0.34], "head", 0.1, 0, R2);
  ell("head", Hd(0.65, -0.03), [0.22, 0.18, 0.24], "muzzle", 0.08, -0.15, R2);
  ell("head", Hd(0.85, -0.1), [0.08, 0.12, 0.16], "beak", 0.04);
  ell("jaw", Hd(0.5, -0.2), [0.35, 0.08, 0.24], "jaw", 0.05, -0.1);
  hole("head", Hd(0.55, -0.12), [0.38, 0.03, 0.3], "jaw", -0.12);
  [-1, 1].forEach((sd) => { hole("head", Hd(0.42, 0.06, sd * 0.3), [0.05, 0.04, 0.05], "head"); ell("head", Hd(0.42, 0.13, sd * 0.28), [0.13, 0.05, 0.06], "brow", 0.04); });
  // giáp lưng: các u xương nổi trên da (osteoderm) xếp hàng ngang
  for (let i = 0; i < 9; i++) for (let j = -3; j <= 3; j++) {
    const x = -0.75 + i * 0.36, zz = j * 0.27, top = 1.35 + 0.58 * Math.sqrt(Math.max(0, 1 - ((x - 0.9) / 2.05) ** 2 - (zz / 1.18) ** 2));
    ell(i < 3 ? "hips" : i < 7 ? "spine" : "chest", [x, top - 0.02, zz], [0.13, 0.07, 0.11], "plate", 0.03);
  }
  const tp = [[-0.6, 1.4, 0.48], [-1.4, 1.3, 0.36], [-2.2, 1.15, 0.26], [-3.0, 1.0, 0.18], [-3.7, 0.9, 0.13], [-4.3, 0.82, 0.1], [-4.5, 0.8, 0.09]];
  const NT = tailChain(K, tp, "hips", "tail", R1);
  ell("tail" + (NT - 1), [-4.5, 0.8, 0], [0.42, 0.26, 0.5], "club", 0.08, 0, [0.03, 6]);   // chuỳ đuôi
  [-1, 1].forEach((sd) => ell("tail" + (NT - 1), [-4.45, 0.8, sd * 0.32], [0.26, 0.2, 0.2], "club", 0.06));
  quadLegs(K, [
    { key: "h", parent: "hips", pts: [[0.05, 1.2, 0.75], [0.35, 0.65, 0.82], [0.0, 0.25, 0.82], [0.12, 0.06, 0.82]], r: [0.36, 0.2, 0.14], toes: 3 },
    { key: "f", parent: "chest", pts: [[2.1, 1.05, 0.72], [1.95, 0.6, 0.85], [2.12, 0.2, 0.82], [2.2, 0.05, 0.82]], r: [0.28, 0.17, 0.12], toes: 3 },
  ], R2);
  // gai: hàng gai nhọn 2 bên sườn, gai nón thấp trên lưng, sừng sau đầu
  const [pb, pt] = DINO_COLORS.ankylo.plate, [hb, ht] = DINO_COLORS.ankylo.horn;
  [-1, 1].forEach((sd) => {
    for (let i = 0; i < 10; i++) {
      const x = -0.9 + i * 0.36, bone = i < 3 ? "hips" : i < 8 ? "spine" : "chest", len = 0.28 + 0.14 * Math.sin(Math.PI * i / 9);
      K.parts.push([bone, pointGeo([x, 1.3, sd * (1.06 - 0.08 * Math.abs(i - 5) / 5)], [-0.2, 0.55, sd], [-1, 0, 0], len + 0.06, 0.1, { flat: 0.85, bend: 0.25, cBase: pb, cTip: pt })]);
    }
    for (let i = 0; i < 4; i++) K.parts.push(["tail" + i, pointGeo([tp[i][0] - 0.3, tp[i][1] + 0.05, sd * tp[i][2] * 0.85], [-0.3, 0.5, sd], [-1, 0, 0], 0.26 - i * 0.03, 0.07, { flat: 0.85, bend: 0.25, cBase: pb, cTip: pt })]);
    K.parts.push(["head", pointGeo(Hd(0.02, 0.12, sd * 0.3), [-0.7, 0.25, sd * 0.7], [0, 1, 0], 0.24, 0.07, { flat: 0.6, bend: 0.1, cBase: hb, cTip: ht })]);
    K.parts.push(["head", pointGeo(Hd(0.15, -0.1, sd * 0.33), [-0.4, -0.4, sd * 0.8], [0, 1, 0], 0.16, 0.05, { flat: 0.6, bend: 0.1, cBase: hb, cTip: ht })]);
    for (let i = 0; i < 6; i++) {
      const x = -0.5 + i * 0.55, top = 1.35 + 0.6 * Math.sqrt(Math.max(0, 1 - ((x - 0.9) / 2.05) ** 2 - (0.35 / 1.18) ** 2));
      K.parts.push([i < 2 ? "hips" : i < 5 ? "spine" : "chest", pointGeo([x, top, sd * 0.35], [0, 1, sd * 0.15], [-1, 0, 0], 0.16, 0.1, { flat: 0.8, bend: 0.1, cBase: pb, cTip: pt })]);
    }
  });
  return { K, NT };
}

function quadruped(species, { seed = 1, color } = {}) {
  const Q = QUADS[species], PAL = DINO_COLORS[color && DINO_COLORS[color] ? color : species];
  const D = species === "trike" ? trikeBody() : ankyloBody(), { K } = D;
  const head = K.B.find((q) => q.name === "head").at, jaw = K.B.find((q) => q.name === "jaw").at;
  const mouthY = (x) => (species === "trike" ? head[1] - 0.31 - (x - head[0] - 0.82) * 0.24 : head[1] - 0.12 - (x - head[0] - 0.55) * 0.12);
  const colorFn = makeColor(PAL, 1, (p) => p[0] > jaw[0] && Math.abs(p[1] - mouthY(p[0])) < 0.045 && Math.abs(p[2]) < 0.25);
  const frillCol = PAL.frill && PAL.frill.map(C);
  const plateCol = PAL.plate && PAL.plate.map(C);
  const color2 = (p, n, tag, t) => {
    const c = colorFn(p, n, tag, t);
    if (tag === "frill" && frillCol) {                                 // diềm: vành ngoài đỏ cam, đốm mắt giả sẫm
      const F = D.frill, dx = p[0] - F.c[0], dy = p[1] - F.c[1], v = (dx * F.up[0] + dy * F.up[1]) / 1.0, u = p[2] / 1.08, r = Math.hypot(u, v);
      let col = mixc(frillCol[0], frillCol[1], sstep(0.45, 0.9, r));
      col = mixc(col, frillCol[2], sstep(0.16, 0.08, Math.hypot(Math.abs(u) - 0.45, v - 0.4)) * 0.85);
      col.multiplyScalar(0.85 + 0.25 * fbm3(p[0] * 3, p[1] * 3, p[2] * 3));
      return [col.r, col.g, col.b, 0, 0, 1 + Math.log2(30 / 12)];
    }
    if ((tag === "plate" || tag === "club") && plateCol) { const col = mixc(plateCol[0], plateCol[1], sstep(0.2, 0.9, n[1]) * 0.6).multiplyScalar(0.8 + 0.35 * fbm3(p[0] * 4, p[1] * 4, p[2] * 4)); return [col.r, col.g, col.b, 0, 0, 1 + Math.log2(26 / 12)]; }
    return c;
  };
  const salt = species + JSON.stringify(PAL) + makeColor.toString() + color2.toString();
  const body = buildCreature({
    key: "dino-" + species + "-" + (color ?? species), salt, bones: K.B, prims: K.P, color: color2, cell: Q.cell, soft: 0.06, texture: { size: 2048, cellK: 1.3 },
    skinBone: (p) => {
      const dx = p[0] - head[0];
      if (dx < 0.35 || Math.abs(p[2]) > 0.4) return null;
      const dy = p[1] - head[1];
      if (dy < -0.8 || dy > 0.15) return null;
      return p[1] < mouthY(p[0]) ? "jaw" : "head";
    },
  });
  return finish(species, { ...Q, S: 1 }, PAL, body, K, { seed, S: 1, biped: false, D });
}

// =====================================================================
// Hoàn thiện: vật liệu, răng / vuốt / sừng, mắt, buồm; chuyển động (đứng thở, đi, gầm, cắn, quật đuôi...)
// =====================================================================
function finish(species, P, PAL, built, K, { seed, S, feathers = [], biped, D }) {
  const { mesh, bones: bn, rest, attach } = built;
  scaleSkin(mesh, { bump: 0.012 * S, rough: 0.78, sheen: PAL.sheen });
  Object.assign(mesh.material, { clearcoat: 0.06, sheen: 0.18 });
  const keratin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 });
  // vuốt: [xương, gốc, hướng, dài, bán kính gốc, độ quặp]
  K.toes.forEach(([bone, b0, dir, len, r0, curl]) => {
    const d = V(dir).normalize();
    const pts = [0, 0.3, 0.6, 0.85, 1].map((t) => [b0[0] + d.x * len * t, Math.max(0.01 * S, b0[1] + d.y * len * t + len * (0.15 * Math.sin(Math.PI * t) - curl * t * t)), b0[2] + d.z * len * t]);
    K.parts.push([bone, hornGeo(pts, r0, { cBase: PAL.claw[0], cTip: PAL.claw[1], seg: 12, rad: 8, tipR: 0.04, pow: 1.8 })]);
  });
  attachParts(K.parts, keratin, { attach, rest });
  if (feathers.length) attachParts(feathers, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), { attach, rest });
  // buồm lưng + vây đuôi (spino)
  if (P.sail) {
    const pos = mesh.geometry.attributes.position.array;
    const spineBones = ["neck", "chest", "spine", "hips", "tail0"].filter((n) => bn[n]);
    const sail = sailParts(pos, rest, { x0: rest.neck[0] - 0.2 * S, x1: rest.tail0[0] + 0.4 * S, height: P.sail, bones: spineBones, S, colors: PAL.sail });
    const fin = sailParts(pos, rest, { x0: rest.tail1[0], x1: rest.tail6[0], height: 0.55, bones: ["tail1", "tail2", "tail3", "tail4", "tail5", "tail6"], S, colors: [PAL.back, PAL.base, PAL.sail[1]], ribs: 10, side: 0.02 });
    attachParts([...sail, ...fin], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { attach, rest });
  }
  // mắt
  const eyePos = biped ? D.eye : null;
  const eyes = [-1, 1].map((sd) => {
    const r = biped ? 0.05 * S : species === "trike" ? 0.055 : 0.045;
    const e = reptileEye(r, PAL.brow, PAL.iris, PAL.eyeGlow);
    e.rotation.y = -sd * (biped ? 1.0 : 1.2);
    const at = biped ? [eyePos[0] * S, eyePos[1] * S, sd * eyePos[2] * S * 0.97] : species === "trike" ? [3.35 + 0.52, 1.72 + 0.12, sd * 0.31] : [3.0 + 0.42, 1.12 + 0.06, sd * 0.28];
    attach("head", e, at);
    return e;
  });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshStandardMaterial({ color: 0x8a3a3a, roughness: 0.45 }));
  const jr = rest.jaw;
  tongue.scale.set(0.35 * S, 0.035 * S, 0.12 * S); attach("jaw", tongue, [jr[0] + 0.35 * S, jr[1] - 0.04 * S, 0]);

  const g = new THREE.Group();
  g.add(mesh);
  g.userData.en = EN[species]; g.userData.vi = VI[species];
  g.userData.bones = bn;
  g.userData.dino = species;

  // ---- chân: IK 2 đốt (gốc - gối - cổ chân), bàn chân đang chống đứng yên trên đất ----
  const restAt = Object.fromEntries(K.B.map((q) => [q.name, V(q.at)]));
  const chains = biped ? [["hU", "hK", "hH", "hF", "L", 0], ["hU", "hK", "hH", "hF", "R", 0.5]]
    : [["hU", "hK", "hH", "hF", "L", 0], ["fU", "fK", "fH", "fF", "L", 0.25], ["hU", "hK", "hH", "hF", "R", 0.5], ["fU", "fK", "fH", "fF", "R", 0.75]];
  const LEGS = chains.map(([a, b, c, d, s, ph]) => {
    const [u, m, l, f] = biped ? [a + s, b + s, c + s, d + s] : [a[0] + s + "U", a[0] + s + "K", a[0] + s + "H", a[0] + s + "F"];
    const R = restAt[u], J = restAt[m], W = restAt[l], F = restAt[f];
    const dir = W.clone().sub(R).normalize(), jv = J.clone().sub(R);
    return { s, front: !biped && a[0] === "f", u, m, l, f, ph, a: J.distanceTo(R), b: W.distanceTo(J), off: W.clone().sub(F), F, pole: jv.sub(dir.multiplyScalar(jv.dot(dir))).normalize(), prevP: 0 };
  });
  const gq = new THREE.Quaternion(), qp = new THREE.Quaternion(), qd = new THREE.Quaternion(), ZA = new THREE.Vector3(0, 0, 1);
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), Rl = new THREE.Vector3(), Jl = new THREE.Vector3(), Wl = new THREE.Vector3(), Tl = new THREE.Vector3(), dv = new THREE.Vector3(), perp = new THREE.Vector3();
  function aim(bone, child, from, to) {
    bone.parent.getWorldQuaternion(qp);
    v0.copy(child.position).normalize().applyQuaternion(qp);
    v1.copy(to).sub(from).normalize().applyQuaternion(gq);
    qd.setFromUnitVectors(v0, v1);
    bone.quaternion.copy(qp).invert().multiply(qd).multiply(qp);
    bone.updateMatrixWorld(true);
  }
  function legIK(L, target, tilt) {
    const up = bn[L.u];
    g.worldToLocal(up.getWorldPosition(Rl));
    Tl.copy(target).add(L.off);
    dv.copy(Tl).sub(Rl);
    const d = Math.min(dv.length(), (L.a + L.b) * 0.999);
    dv.normalize();
    const ca = Math.max(-1, Math.min(1, (L.a * L.a + d * d - L.b * L.b) / (2 * L.a * d))), sa = Math.sqrt(1 - ca * ca);
    perp.copy(L.pole).addScaledVector(dv, -L.pole.dot(dv)).normalize();
    Jl.copy(Rl).addScaledVector(dv, L.a * ca).addScaledVector(perp, L.a * sa);
    Wl.copy(Rl).addScaledVector(dv, d);
    aim(up, bn[L.m], Rl, Jl);
    aim(bn[L.m], bn[L.l], Jl, Wl);
    bn[L.m].getWorldQuaternion(qp);
    bn[L.l].quaternion.copy(qp.invert()).multiply(gq).multiply(qd.setFromAxisAngle(ZA, tilt));
  }

  // ---- chuyển động ----
  let rnd = seed * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  const look = { yaw: 0, pitch: 0, ty: 0, tp: 0, next: 1.5 };
  let blinkT = 2 + rand() * 3, blink = 0, jawT = 4 + rand() * 6, jaw = 0, jawOpen = 0;
  let vel = 0, gait = 0, stomp = 0, act = null, chg = 0;
  const NT = Object.keys(bn).filter((n) => /^tail\d+$/.test(n)).length;
  const big = S * (biped ? 1 : 0.8) > 0.6;                              // con to: bước nặng, đất rung
  const rest0 = { hips: bn.hips.position.clone() };
  const foot = new THREE.Vector3();
  const ud = g.userData;
  ud.roar = () => { if (!act) act = { type: "roar", t: 0, dur: biped ? (S < 0.5 ? 1.6 : 3.2) : 2.4 }; };
  ud.attack = (type = "bite") => { act = { type, t: 0, dur: { bite: 0.9, tail: 1.3, swipe: 0.8, pounce: 0.9, gore: 0.9 }[type] ?? 1 }; };
  ud.charging = false;
  ud.dispose = () => {};
  const tailSide = species === "ankylo" ? 1.4 : 0.7;
  function update(dt, t) {
    dt = Math.min(dt, 0.1);
    const f = 1 - Math.exp(-dt * 2);
    const walking = ud.mode === "walk" && !(act && act.type === "roar");
    const want = walking ? ud.speed ?? P.speed : 0;
    vel += (want - vel) * (1 - Math.exp(-dt * 2.2));
    if (!walking && vel < 0.005) vel = 0;
    const run = Math.min(1, Math.max(0, (vel - P.speed) / P.speed));
    const amt = Math.min(1, vel / (0.3 * S + 0.2)), beta = biped ? 0.62 - 0.12 * run : 0.68 - 0.18 * run;
    const stride = (biped ? 2.2 : 1.6) * S * (0.6 + 0.35 * Math.min(2.5, vel / (P.speed * 0.6)));   // quãng thân tiến mỗi chu kỳ
    gait = (gait + dt * (vel / stride)) % 1;
    ud.velocity = vel * g.scale.x;
    const w = 2 * Math.PI * gait;
    chg += ((ud.charging ? 1 : 0) - chg) * Math.min(1, dt * 4);

    if ((look.next -= dt) < 0) { look.next = 2.5 + rand() * 4; look.ty = (rand() - 0.5) * 0.9 * (1 - 0.7 * amt); look.tp = (rand() - 0.5) * 0.3 * (1 - 0.6 * amt); }
    // hành động: gầm / cắn / quật đuôi / vả vuốt / vồ / húc
    let aj = 0, aNeck = 0, aHead = 0, aShake = 0, aTail = 0, aTailY = 0, aArm = 0, aLunge = 0, aYaw = 0;
    if (act) {
      act.t += dt;
      const T = act.t, Dd = act.dur, k = T / Dd;
      if (act.type === "roar") {
        const wind = sstep(0, 0.5, T) * (1 - sstep(0.5, 0.85, T)), main = sstep(0.6, 1.0, T) * (1 - sstep(Dd - 0.7, Dd, T));
        if (!act.snd && T > 0.6) { act.snd = true; ud.sound?.roar?.(1, biped ? 0.75 : 0.9); }
        aj = 0.75 * main; aNeck = -0.12 * wind + 0.3 * main; aHead = -0.2 * wind + 0.35 * main;
        aShake = Math.sin(T * 30) * 0.04 * main; aTail = main * 0.6; aArm = main;
      } else if (act.type === "bite" || act.type === "pounce" || act.type === "gore") {
        const open = sstep(0, 0.4, k) * (1 - sstep(0.5, 0.62, k)), lunge = Math.sin(Math.PI * Math.min(1, k * 1.15));
        aj = act.type === "gore" ? 0.1 : 0.9 * open; aNeck = -0.22 * lunge; aHead = -0.12 * lunge + 0.2 * open; aLunge = lunge;
        if (act.type === "pounce") aArm = lunge;
        if (act.type === "gore") { aNeck = -0.3 * lunge; aHead = -0.25 * lunge + 0.45 * sstep(0.45, 0.6, k) * (1 - sstep(0.75, 1, k)); }
      } else if (act.type === "tail") {
        const sw = Math.sin(Math.PI * 2 * sstep(0.05, 0.95, k));
        aTailY = sw; aYaw = -sw * 0.25;
      } else if (act.type === "swipe") {
        aArm = Math.sin(Math.PI * k) * 1.4; aNeck = -0.1 * Math.sin(Math.PI * k); aj = 0.4 * Math.sin(Math.PI * k);
      }
      if (T >= Dd) act = null;
    }
    look.yaw += (look.ty - look.yaw) * f; look.pitch += (look.tp - look.pitch) * f;
    const br = Math.sin(t * (biped ? 0.9 : 0.7)), idle = 1 - amt;
    // thân: dồn trọng tâm, nhún mỗi bước, chồm ra trước khi chạy / cắn
    const shift = biped ? -Math.cos(w - Math.PI * beta) * 0.1 * S * amt : 0;
    const dip = (biped ? 0.03 + 0.05 * (0.5 + 0.5 * Math.cos(2 * w - 0.9)) : 0.02 + 0.03 * (0.5 + 0.5 * Math.cos(4 * w))) * S * amt;
    bn.hips.position.set(rest0.hips.x + aLunge * 0.25 * S, rest0.hips.y - dip - aLunge * 0.08 * S, rest0.hips.z + shift);
    bn.hips.rotation.set(-shift * 0.4 / S, Math.sin(t * 0.25) * 0.02 * idle + Math.sin(w) * (biped ? 0.06 : 0.03) * amt + aYaw * 0.5, br * 0.006 * idle - (biped ? 0.05 + 0.06 * run : 0.02) * amt - 0.05 * aLunge);
    bn.spine.scale.set(1 + br * 0.01, 1, 1 + br * 0.018);
    bn.chest.scale.set(1 / bn.spine.scale.x, 1, 1 / bn.spine.scale.z);
    bn.spine.rotation.set(shift * 0.25 / S, -Math.sin(w) * 0.035 * amt + aYaw * 0.3, br * 0.008);
    bn.chest.rotation.set(shift * 0.2 / S, -Math.sin(w) * 0.05 * amt + aYaw * 0.3, br * 0.01 + 0.02 * amt);
    // cổ / đầu (con 4 chân húc: cúi hẳn đầu chĩa sừng)
    const ns = biped ? [["neck", 0.45], ["head", 0.55]] : [["neck", 0.5], ["head", 0.5]];
    ns.forEach(([n, sh], i) => {
      bn[n].rotation.y = look.yaw * sh + Math.sin(t * 0.4 + i) * 0.012 * idle + (i ? aShake * 0.5 : 0) - aYaw * sh;
      bn[n].rotation.z = look.pitch * sh + br * 0.01 + (i ? aHead : aNeck) - chg * (i ? 0.18 : 0.22) + (biped ? 0.03 * run * (i ? -1 : 1) : 0);
      bn[n].rotation.x = i ? aShake : 0;
    });
    // tay (con 2 chân)
    if (biped) [-1, 1].forEach((sd) => {
      const s = sd < 0 ? "L" : "R";
      bn["aU" + s].rotation.set(-sd * 0.4 * aArm, 0, br * 0.03 * idle + Math.sin(t * 0.5 + sd) * 0.03 * idle + 0.6 * aArm + Math.cos(w) * 0.1 * amt * sd);
      bn["aL" + s].rotation.z = Math.sin(t * 0.6 + sd) * 0.05 * idle + 0.4 * aArm;
      bn["aH" + s].rotation.z = -0.15 + 0.4 * aArm;
    });
    // đuôi: sóng chậm khi đứng, quẫy đối trọng khi đi, quật mạnh khi đánh đuôi
    for (let i = 0; i < NT; i++) {
      const tb = bn["tail" + i];
      tb.rotation.y = Math.sin(t * 0.5 - i * 0.5) * (0.02 + i * 0.008) * idle - Math.sin(w - 0.6 - i * 0.45) * (0.025 + i * 0.008) * amt + Math.sin(t * 4 - i * 0.6) * 0.03 * aTail + aTailY * tailSide * (0.1 + 0.05 * i);
      tb.rotation.z = -(0.5 + 0.5 * Math.sin(t * 0.35 - i * 0.4)) * 0.006 * i + (i < 2 ? 0.04 * run : 0) + (i < 3 ? 0.06 * aTail : 0);
    }
    if ((blinkT -= dt) < 0) { blink = 1; blinkT = 3 + rand() * 4; }
    blink = Math.max(0, blink - dt * 5);
    eyes.forEach((e) => e.userData.setLid(Math.sin(blink * Math.PI)));
    if ((jawT -= dt) < 0) { jaw = 1.6; jawT = 5 + rand() * 7; jawOpen = 0.06 + rand() * 0.12; }
    jaw = Math.max(0, jaw - dt);
    const jawWant = Math.max(aj, act ? 0 : jaw > 0 ? jawOpen * Math.sin((jaw / 1.6) * Math.PI) : 0) + (biped ? 0.08 * run : 0);
    lerpTo(bn.jaw.rotation, "z", -jawWant, Math.min(1, dt * 10));

    // chân
    stomp = Math.max(0, stomp - dt * 2.5);
    LEGS.forEach((L) => {
      const p = (gait + L.ph) % 1;
      let fx, lift = 0, sw = -1;
      if (p < beta) fx = 0.5 - p / beta;
      else {
        sw = (p - beta) / (1 - beta);
        const m0 = -(1 - beta) / beta, s2 = sw * sw, s3 = s2 * sw;
        fx = -0.5 * (2 * s3 - 3 * s2 + 1) + m0 * (s3 - 2 * s2 + sw) + 0.5 * (-2 * s3 + 3 * s2) + m0 * (s3 - s2);
        lift = Math.sin(Math.PI * Math.pow(sw, 0.8));
      }
      if (L.prevP > 0.8 && p < 0.2 && amt > 0.25) {
        if (big) stomp = Math.max(stomp, amt * (biped ? 1 : 0.5));
        if (big) ud.sound?.stomp?.(0.4 + 0.4 * amt);
        ud.onStep?.(L.s, amt);
      }
      L.prevP = p; L.fx = fx; L.lift = lift; L.sw = sw;
    });
    ud.stomp = stomp;
    g.updateMatrixWorld(true);
    g.getWorldQuaternion(gq);
    LEGS.forEach((L) => {
      foot.set(L.F.x + L.fx * stride * beta * amt + (L.front ? 0 : 0), L.F.y + L.lift * (biped ? 0.35 : 0.22) * S * amt * (1 + 0.5 * run), L.F.z);
      const tilt = L.sw < 0 ? 0 : -0.5 * Math.sin(Math.PI * Math.min(1, L.sw * 1.4)) * amt;
      legIK(L, foot, tilt);
    });
  }
  ud.mode = "idle";
  ud.modes = ["idle", "walk"];
  ud.speed = P.speed;
  ud.velocity = 0;
  ud.altitude = 0;
  ud.stomp = 0;
  ud.update = update;
  update(0.016, 0);
  return g;
}

export const DINOS = Object.keys(VI);
export function dinosaur(species, opts = {}) {
  if (THEROPODS[species]) return theropod(species, opts);
  if (QUADS[species]) return quadruped(species, opts);
  throw new Error("Không có khủng long: " + species);
}
export const DINO_INFO = Object.fromEntries(DINOS.map((k) => [k, { vi: VI[k], en: EN[k] }]));
