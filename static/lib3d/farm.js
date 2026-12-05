// Vật nuôi chi tiết: chó, mèo, gà, vịt, heo, bò, trâu, ngựa, cừu, thỏ.
// Import file này (wildlife.js đã import sẵn) là các con tự thay bản đơn giản trong ANIMALS của animals.js -> makeAnimal("dog")...
// Cùng cách dựng với thú hoang (beasts.js): bộ xương + khối cơ hoà thành 1 lớp da liền, lông sợi theo vùng, mắt trong hốc có lông mi,
// miệng há được có răng; gà, vịt là chim 2 chân có lông vũ.
// Quy ước: mét, đầu hướng +x, chân chạm đất y = 0.
import { THREE } from "./core.js";
import { ANIMALS } from "./animals.js";
import { quadruped as beast, coat, catHead, PATTERN, whiskers, horn, custom, lerpTo, C, mixc, withAges } from "./beasts.js";
import { noise3, fbm3 } from "./anatomy.js";

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CARN_MOUTH = { teeth: "carn", inside: 0x6a2a2e, tongue: 0xe07a88 };
const HERB_MOUTH = { teeth: "herb", inside: 0x4a2a2a, tongue: 0x9a5a60 };
// Gờ bờm dọc gáy (ngựa): khối mảnh chạy phía trên cổ, gắn xương cổ 2
const neckRidge = (P, a, b, ra, rb) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = -dy / l, uy = dx / l;
  P({ bone: "neck2", a: [a[0] + ux * ra, a[1] + uy * ra, 0], b: [b[0] + ux * rb, b[1] + uy * rb, 0], ra: 0.03, rb: 0.025, k: 0.03, tag: "mane" });
};

const SPECS = {
  // chó ta: lông vàng ngắn, tai vểnh, đuôi cong vắt lên lưng, hay thè lưỡi thở
  dog: {
    key: "dog2", len: 0.42, h: 0.52, hipH: 0.5, chest: [0.13, 0.085], belly: [0.085, 0.075], hips: [0.1, 0.08],
    neck: { len: 0.2, angle: 0.65, r0: 0.08, r1: 0.06 },
    head: { len: 0.17, r: 0.065, w: 0.068, muzzle: [0.1, 0.042, 0.04], drop: 0.25, nose: 0.8 },
    legs: { foot: "paw", f: [0.042, 0.03, 0.021, 0.026], h: [0.05, 0.03, 0.021, 0.025], hock: 0.28, fUp: 0.4 },
    tail: { len: 0.3, r0: 0.025, r1: 0.018, droop: -0.35, lift: 1.1, curl: -0.6, bushy: 0.01, swish: 2.5 },
    ears: { len: 0.07, w: 0.035, kind: "point", tilt: 0.35 },
    colors: { base: 0xc8904a, back: 0xa8702e, belly: 0xf2e2c8, muzzle: 0xe8d2b0, nose: 0x1a1412, earIn: 0xd8a888 },
    eye: { iris: 0x6a3a14, socket: true, fwd: 1.2, pupil: 0.42, lashes: true },
    mouth: { ...CARN_MOUTH, idle: ["yawn"], pant: 0.4, open: 0.6 },
    fur: { density: 12000, cap: 26000, tipColor: 0xf0dcb8, rootDark: 0.2, sheen: 0.22, region: coat({ body: 0.02, w: 0.0011, tip: 0.25, head: 0.01, muzzle: 0.004, ear: 0.008, tail: 0.035, leg: 0.01, neck: 0.025 }) },
    animate: (bn, dt, t, ud) => { for (let i = 0; i < 5; i++) bn["tail" + i].rotation.y = Math.sin(t * (ud.move ? 10 : 7) + i * 0.4) * (0.15 + i * 0.06); },   // vẫy đuôi
  },
  // mèo mướp: sọc vằn nâu, mắt xanh vàng con ngươi dọc, ria dài, đuôi dựng
  cat: {
    key: "cat2", len: 0.24, h: 0.25, hipH: 0.26, chest: [0.07, 0.05], belly: [0.055, 0.05], hips: [0.06, 0.05],
    neck: { len: 0.09, angle: 0.5, r0: 0.045, r1: 0.038 },
    head: { len: 0.09, r: 0.045, w: 0.05, muzzle: [0.035, 0.025, 0.03], drop: 0.15, nose: 0.6 },
    legs: { foot: "paw", f: [0.022, 0.016, 0.012, 0.015], h: [0.028, 0.017, 0.012, 0.014], hock: 0.26, fUp: 0.4 },
    tail: { len: 0.26, r0: 0.014, r1: 0.012, droop: -0.1, lift: 1.2, curl: -0.5 },
    ears: { len: 0.04, w: 0.028, kind: "point", tilt: 0.35 },
    colors: { base: 0xb08050, back: 0x8a6038, belly: 0xf0e4d0, muzzle: 0xf0e4d0, nose: 0xd08080, earIn: 0xe8b0a8 },
    texture: { size: 512 },
    pattern: PATTERN.tiger(0x4a3018, 36), prims: catHead,
    eye: { iris: 0x9ac030, slit: true, socket: true, fwd: 1.6 },
    mouth: { ...CARN_MOUTH, idle: ["yawn"], open: 0.7 },
    fur: { density: 16000, cap: 18000, tipColor: 0xf0e0c8, rootDark: 0.2, sheen: 0.22, region: coat({ body: 0.012, w: 0.0008, tip: 0.2, head: 0.007, cheek: 1.8, muzzle: 0.003, ear: 0.004, tail: 0.012, leg: 0.006 }) },
    extras: (o) => whiskers(o, 0.06),
  },
  // heo nhà: da hồng, lông tơ thưa, mõm tròn đĩa mũi to 2 lỗ, tai to rủ ra trước, đuôi xoắn
  pig: {
    key: "pig2", len: 0.55, h: 0.55, hipH: 0.55, chest: [0.2, 0.17], belly: [0.22, 0.18], hips: [0.19, 0.16],
    neck: { len: 0.12, angle: 0.05, r0: 0.17, r1: 0.14 },
    head: { len: 0.26, r: 0.1, w: 0.1, muzzle: [0.14, 0.055, 0.06], drop: 0.3, nose: 1.3 },
    legs: { foot: "hoof", cloven: true, f: [0.045, 0.032, 0.02, 0.024], h: [0.055, 0.032, 0.02, 0.024], hock: 0.26, fUp: 0.42 },
    tail: { len: 0.14, r0: 0.012, r1: 0.008, droop: -0.5, lift: 0.9, curl: 2.2, swish: 1.5 },
    ears: { len: 0.1, w: 0.06, kind: "point", tilt: 1.3 },
    colors: { base: 0xdcaaa0, back: 0xd29e94, belly: 0xe6b8ae, nose: 0xd08888, hoof: 0x8a6a5a, earIn: 0xe09090, muzzle: 0xe8a8a0 },
    eye: { iris: 0x3a2a1a, socket: true, fwd: 0.6, pupil: 0.45, lashes: true },
    mouth: { teeth: "omni", inside: 0x7a3a3e, tongue: 0xd08088 }, graze: true, grazeAngle: 0.5,
    material: { sheen: 0.2, rough: 0.6, sheenColor: 0xffe0d8 },
    prims: ({ P, H, spec }) => {                                    // 2 lỗ mũi trên đĩa mũi
      const hd = spec.head, x = hd.len * 0.38 + hd.muzzle[0] * 1.02;
      P({ bone: "head", c: H(x + 0.005, -hd.r * 0.1), r: [0.018, 0.05, 0.055], rotZ: -hd.drop, k: 0.01, tag: "nose" });                    // đĩa mũi tròn to
      [-1, 1].forEach((sd) => P({ bone: "head", c: H(x + 0.022, -hd.r * 0.1, sd * 0.02), r: [0.012, 0.014, 0.01], sub: true }));
    },
    fur: { density: 1500, cap: 3000, tipColor: 0xfff4ec, rootDark: 0, sheen: 0.3, region: coat({ body: 0.012, w: 0.0005, tip: 0.6, head: 0.008, muzzle: 0.003, leg: 0.006 }) },
  },
  // bò vàng / bò sữa: lang trắng đen, sừng nhỏ, tai ngang, đuôi dài có chùm lông, ăn cỏ
  cow: {
    key: "cow3", len: 1.3, h: 1.4, hipH: 1.42, chest: [0.4, 0.26], belly: [0.42, 0.31], hips: [0.34, 0.25],   // thân dài chữ nhật, hông xương
    neck: { len: 0.66, angle: 0.42, r0: 0.25, r1: 0.12 },
    head: { len: 0.62, r: 0.125, w: 0.13, muzzle: [0.27, 0.125, 0.125], drop: 1.0, nose: 0.95 },
    legs: { foot: "hoof", cloven: true, f: [0.09, 0.06, 0.04, 0.05], h: [0.12, 0.06, 0.04, 0.05], hock: 0.32, fUp: 0.34, fWrist: 0.2 },
    tail: { len: 0.8, r0: 0.04, r1: 0.015, droop: 1.35, lift: 0.3, tuft: 0.05 },
    ears: { len: 0.17, w: 0.08, kind: "point", tilt: 1.5 },
    colors: { base: 0xf4f0ea, belly: 0xf8f4ee, nose: 0xd8a0a0, muzzle: 0xe8c0b8, hoof: 0x3a3028, tuft: 0x1a1a1a, earIn: 0xe8c0b8 },
    pattern: PATTERN.piebald(0x1c1a1a, 2.4, -0.02),
    texture: { size: 1024 },                 // da dán ảnh: bờ mảng lang sắc nét   // lang đen mảng to méo, chân trắng
    eye: { iris: 0x2a1a10, socket: true, fwd: 0.2, pupil: 0.5, lashes: true }, graze: true,
    mouth: HERB_MOUTH,
    fur: { density: 4000, cap: 30000, tipColor: 0xffffff, rootDark: 0.05, sheen: 0.22, region: coat({ body: 0.012, w: 0.0013, tip: 0.05, head: 0.01, muzzle: 0.004, tuft: 0.15, leg: 0.008 }) },
    extras: (o) => [-1, 1].forEach((sd) => horn(o, [[-0.04, 0.13, sd * 0.1], [-0.02, 0.18, sd * 0.2], [0.04, 0.24, sd * 0.24]], 0.028, 0xe8dcc0, { tipR: 0.2 })),
  },
  // trâu: da xám đen bóng, lông cứng thưa, sừng to cong ngược ra sau có vân ngấn
  buffalo: {
    key: "buffalo2", len: 1.05, h: 1.35, hipH: 1.32, chest: [0.42, 0.32], belly: [0.45, 0.36], hips: [0.36, 0.3],
    neck: { len: 0.4, angle: 0.1, r0: 0.32, r1: 0.22 },
    head: { len: 0.5, r: 0.15, w: 0.16, muzzle: [0.18, 0.12, 0.12], drop: 0.8, nose: 0.9 },
    legs: { foot: "hoof", cloven: true, f: [0.095, 0.065, 0.045, 0.055], h: [0.13, 0.065, 0.045, 0.055], hock: 0.3, fUp: 0.36 },
    tail: { len: 0.7, r0: 0.04, r1: 0.015, droop: 1.35, lift: 0.3, tuft: 0.04 },
    ears: { len: 0.11, w: 0.055, kind: "point", tilt: 1.5 },
    colors: { base: 0x4a4a4e, back: 0x3a3a3e, belly: 0x6a6a6c, nose: 0x2a2a2c, hoof: 0x1a1a1a, tuft: 0x1a1a1a, muzzle: 0x3a3a3c, earIn: 0x5a5a5c },
    material: { sheen: 0.1, rough: 0.55 },
    eye: { iris: 0x2a1a10, socket: true, fwd: 0.3, pupil: 0.5, lashes: true }, graze: true,
    mouth: HERB_MOUTH,
    wrinkle: { crack: 14, bump: 1.0, ext: (p, n, tag) => (tag === "claw" || tag === "tongue" || tag === "hoof" ? [0, 0, 0] : [0.45, tag === "neck" ? 0.6 : 0, p[0] * 12]) },
    fur: { density: 600, cap: 6000, tipColor: 0x6a6a6a, rootDark: 0, sheen: 0.2, region: coat({ body: 0.03, w: 0.0009, tip: 0.3, head: 0.02, tuft: 0.15, leg: 0.015 }) },
    extras: (o) => [-1, 1].forEach((sd) => horn(o, [[-0.02, 0.1, sd * 0.1], [-0.1, 0.16, sd * 0.35], [-0.3, 0.2, sd * 0.55], [-0.5, 0.32, sd * 0.5], [-0.55, 0.45, sd * 0.38]], 0.055, 0x3a3530, { rings: true, tipR: 0.15 })),
  },
  // ngựa: nâu bóng, bờm và đuôi lông dài rủ, chân sẫm, móng liền
  horse: {
    key: "horse3", len: 1.2, h: 1.55, hipH: 1.55, chest: [0.33, 0.23], belly: [0.3, 0.24], hips: [0.31, 0.24],
    neck: { len: 0.8, angle: 0.95, r0: 0.23, r1: 0.12 },
    head: { len: 0.55, r: 0.12, w: 0.1, muzzle: [0.26, 0.08, 0.075], drop: 1.15, jaw: 0.5 },
    legs: { foot: "hoof", f: [0.1, 0.065, 0.042, 0.05], h: [0.13, 0.068, 0.042, 0.05], hock: 0.3, fUp: 0.32, fWrist: 0.2 },
    tail: { len: 0.6, r0: 0.05, r1: 0.03, droop: 1.1, lift: 0.5 },
    ears: { len: 0.13, w: 0.045, kind: "point", tilt: 0.3 },
    colors: { base: 0x5e3a22, back: 0x4e301c, belly: 0x6a4630, legs: 0x2a1a12, nose: 0x2a1e1a, muzzle: 0x3a2a20, mane: 0x1e1410, tuft: 0x1e1410, hoof: 0x2a2420, earIn: 0x3a2a20 },
    material: { sheen: 0.3, rough: 0.6, sheenColor: 0x7a5236 },
    eye: { iris: 0x2a1a10, socket: true, fwd: 0.2, pupil: 0.55, lashes: true }, graze: true,
    mouth: HERB_MOUTH,
    prims: ({ P, neckBase, headJ }) => neckRidge(P, neckBase, headJ, 0.2, 0.11),
    fur: { density: 6000, cap: 34000, tipColor: 0x3a2010, rootDark: 0.05, sheen: 0.22, region: (p, n, tag) => {
      if (tag === "mane") return { len: 0.26, lift: 0.3, w: 0.0018, tip: 0, flow: [-0.6, -1, 0.4], sag: 0.9 };   // bờm dài rủ sang 1 bên
      if (tag === "tail") return { len: 0.5, lift: 0.1, w: 0.0018, tip: 0, flow: [-0.3, -1, 0], sag: 1.0 };      // đuôi lông dài
      return coat({ body: 0.008, w: 0.001, tip: 0.05, head: 0.006, muzzle: 0.003, leg: 0.006 })(p, n, tag);
    } },
  },
  // cừu: lông xoăn dày trắng ngà phủ thân, mặt và chân lông ngắn sẫm
  sheep: {
    key: "sheep2", len: 0.55, h: 0.7, hipH: 0.7, chest: [0.22, 0.18], belly: [0.24, 0.2], hips: [0.21, 0.17],
    neck: { len: 0.2, angle: 0.5, r0: 0.13, r1: 0.09 },
    head: { len: 0.22, r: 0.07, w: 0.065, muzzle: [0.1, 0.05, 0.045], drop: 0.9 },
    legs: { foot: "hoof", cloven: true, f: [0.035, 0.025, 0.018, 0.022], h: [0.045, 0.025, 0.018, 0.022], hock: 0.3, fUp: 0.35 },
    tail: { len: 0.15, r0: 0.035, r1: 0.025, droop: 1.2, lift: 0.4 },
    ears: { len: 0.08, w: 0.035, kind: "point", tilt: 1.5 },
    colors: { base: 0xf2ece0, belly: 0xece4d4, legs: 0x4a3a30, muzzle: 0xd8c8b8, nose: 0x3a2a28, hoof: 0x2a2420, earIn: 0xd8c8b8 },
    eye: { iris: 0x8a6a2a, socket: true, fwd: 0.15, pupil: 0.35, lashes: true }, graze: true,
    mouth: HERB_MOUTH,
    prims: ({ P, L, h }) => P({ bone: "spine", c: [-L * 0.05, h - 0.18, 0], r: [L * 0.62, 0.24, 0.24], k: 0.08, tag: "body", noise: [0.03, 18] }),   // khối lông cừu bông xù
    fur: { density: 9000, cap: 40000, tipColor: 0xfffcf4, rootDark: 0.2, sheen: 0.2, region: (p, n, tag) =>
      tag === "body" || tag === "neck" || tag === "tail" ? { len: 0.05, lift: 0.75, w: 0.003, tip: 0.3, flow: [-1, (noise3(p[0] * 40, p[1] * 40, p[2] * 40) - 0.5) * 4, (noise3(p[2] * 40, p[0] * 40, 3) - 0.5) * 4], sag: 0.15 }   // len xoăn
        : coat({ body: 0.01, w: 0.0009, tip: 0.1, head: 0.006, muzzle: 0.003, leg: 0.006 })(p, n, tag) },
  },
  // thỏ: lông mềm nâu xám, tai dài dựng, đuôi bông trắng, răng cửa to
  rabbit: {
    key: "rabbit2", len: 0.14, h: 0.14, hipH: 0.2, chest: [0.06, 0.05], belly: [0.065, 0.055], hips: [0.08, 0.065],
    neck: { len: 0.05, angle: 0.6, r0: 0.045, r1: 0.04 },
    head: { len: 0.08, r: 0.04, w: 0.04, muzzle: [0.035, 0.028, 0.03], drop: 0.3, nose: 0.5 },
    legs: { foot: "paw", f: [0.016, 0.012, 0.009, 0.012], h: [0.035, 0.02, 0.012, 0.014], hock: 0.2, fUp: 0.4 },
    tail: { len: 0.04, r0: 0.025, r1: 0.025, droop: 0.2, lift: 0.4, tuft: 0.028 },
    ears: { len: 0.12, w: 0.015, kind: "round", tilt: 0.25 },
    colors: { base: 0xb8a088, back: 0xa08870, belly: 0xf2ece4, nose: 0xd09090, earIn: 0xe8b8b0, tuft: 0xffffff },
    eye: { iris: 0x2a1a10, socket: true, fwd: 0.1, pupil: 0.6, lashes: true }, graze: true, grazeAngle: 0.4,
    mouth: { ...HERB_MOUTH, toothScale: 1.4 },
    fur: { density: 25000, cap: 20000, tipColor: 0xe8dccc, rootDark: 0.25, sheen: 0.22, region: coat({ body: 0.015, w: 0.0007, tip: 0.3, head: 0.008, muzzle: 0.003, ear: 0.003, leg: 0.008, tuft: 0.03, belly: 0.016 }) },
    animate: (bn, dt, t) => { bn.head.rotation.x = 0; bn.neck.position.y += Math.sin(t * 9) * 0.0004; },   // mũi động đậy
  },
};
Object.entries(SPECS).forEach(([k, spec]) => withAges(ANIMALS[k], spec));   // tuổi / giống (beasts.js ageSpec)

// =====================================================================
// Chim 2 chân (gà, vịt): thân bầu dục phủ lông vũ, cánh khép, đuôi, cổ, mỏ, chân có ngón; mắt chớp
// =====================================================================
function bird(o) {
  const B = [], P = [], S = o.s;                                 // S: tỉ lệ (gà = 1)
  const b = (name, parent, at) => B.push({ name, parent, at: at.map((v) => v * S) });
  const p = (q) => P.push({ ...q, c: q.c?.map((v) => v * S), a: q.a?.map((v) => v * S), b: q.b?.map((v) => v * S), r: q.r?.map((v) => v * S), ra: q.ra && q.ra * S, rb: q.rb && q.rb * S, k: (q.k ?? 0.02) * S });
  const by = o.bodyY, hx = o.headX, hy = o.headY;
  b("hips", null, [0, by, 0]); b("chest", "hips", [0.07, by + 0.02, 0]); b("neck", "chest", [0.1, by + 0.06, 0]); b("head", "neck", [hx, hy, 0]); b("tail0", "hips", [-0.12, by + 0.06, 0]);
  p({ bone: "hips", c: [0, by, 0], r: o.body, k: 0.05, tag: "feather" });
  p({ bone: "chest", c: [0.07, by - 0.01, 0], r: [o.body[0] * 0.6, o.body[1] * 0.75, o.body[2] * 0.85], k: 0.04, tag: "breast" });
  p({ bone: "neck", a: [0.08, by + 0.04, 0], b: [hx, hy - 0.01, 0], ra: o.neckR[0], rb: o.neckR[1], k: 0.04, tag: "neckf" });
  p({ bone: "head", c: [hx + 0.01, hy, 0], r: o.headR, k: 0.02, tag: "head" });
  if (o.beak === "flat") {                                       // mỏ vịt: dẹt, rộng, đầu tròn
    p({ bone: "head", c: [hx + o.headR[0] + 0.035, hy - 0.012, 0], r: [0.045, 0.011, 0.022], k: 0.01, tag: "beak" });
  } else {
    p({ bone: "head", a: [hx + o.headR[0] * 0.7, hy - 0.004, 0], b: [hx + o.headR[0] + 0.03, hy - 0.016, 0], ra: 0.012, rb: 0.002, k: 0.006, tag: "beak" });
  }
  if (o.comb) {                                                  // mào răng cưa + yếm đỏ
    for (let i = 0; i < 5; i++) p({ bone: "head", c: [hx - 0.015 + i * 0.012, hy + o.headR[1] + 0.006 + (i % 2 ? 0.006 : 0.012), 0], r: [0.008, 0.014, 0.004], k: 0.006, tag: "comb" });
    [-1, 1].forEach((sd) => p({ bone: "head", c: [hx + 0.03, hy - 0.04, sd * 0.006], r: [0.008, 0.016, 0.004], k: 0.004, tag: "comb" }));
  }
  p({ bone: "tail0", c: [-0.15, by + 0.06, 0], r: o.tailR, k: 0.04, tag: "tailf" });
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R", lz = sd * o.legZ;
    b("w" + s, "chest", [0.03, by + 0.03, sd * o.body[2] * 0.9]);
    p({ bone: "w" + s, c: [-0.02, by + 0.01, sd * o.body[2] * 0.95], r: [o.body[0] * 0.8, o.body[1] * 0.55, 0.022], k: 0.03, tag: "wing" });
    b("lU" + s, "hips", [0.01, by - 0.06, lz]); b("lL" + s, "lU" + s, [0.025, o.knee, lz]); b("lF" + s, "lL" + s, [0.01, 0.025, lz]);
    p({ bone: "lU" + s, c: [0.01, by - 0.07, lz], r: [0.035, 0.05, 0.03], k: 0.03, tag: "feather" });
    p({ bone: "lL" + s, a: [0.025, o.knee, lz], b: [0.01, 0.025, lz], ra: 0.008, rb: 0.007, k: 0.006, tag: "leg" });
    if (o.web) p({ bone: "lF" + s, c: [0.03, 0.006, lz], r: [0.032, 0.004, 0.022], k: 0.004, tag: "leg" });   // chân màng
    else [-0.45, 0, 0.45].forEach((a) => p({ bone: "lF" + s, a: [0.01, 0.008, lz], b: [0.01 + Math.cos(a) * 0.05, 0.005, lz + Math.sin(a) * 0.05], ra: 0.005, rb: 0.003, k: 0.003, tag: "leg" }));
    if (!o.web) p({ bone: "lF" + s, a: [0.01, 0.008, lz], b: [-0.025, 0.006, lz], ra: 0.004, rb: 0.003, k: 0.003, tag: "leg" });       // ngón sau
  });
  const cl = Object.fromEntries(Object.entries(o.colors).map(([k, v]) => [k, C(v)]));
  const color = (q, n, tag) => {
    let col = (cl[tag] ?? cl.feather).clone();
    if (tag === "neckf" && o.ring && Math.abs(q[1] - (by + 0.1) * S) < 0.008 * S) col = cl.ring.clone();      // vòng cổ trắng (vịt trời)
    if (tag === "neckf" && cl.head && q[1] > (by + 0.12) * S) col = cl.head.clone();
    const f = 0.9 + 0.2 * noise3(q[0] * 120, q[1] * 120, q[2] * 120);
    return [col.r * f, col.g * f, col.b * f];
  };
  const fl = { feather: o.fl, breast: o.fl * 0.9, neckf: o.fl * 0.8, head: o.fl * 0.35, wing: o.fl * 1.3, tailf: o.tailLen };
  const c = custom({ key: o.key, salt: JSON.stringify(o), bones: B, prims: P, color, h: by * 2 * S, cell: 0.006 * S, material: { sheen: 0.2, rough: 0.8 },
    fur: { density: o.density / (S * S), cap: 26000, tipColor: o.tip ?? 0xffffff, rootDark: 0.15, sheen: 0.35, region: (q, n, tag) => {
      const L = fl[tag];
      if (!L) return null;
      if (tag === "tailf") return { len: L * S, lift: 0.75, w: 0.004 * S, tip: 0.05, flow: [-1, 0.6, 0], sag: o.tailSag ?? 0.6 };   // đuôi vút lên rồi rủ
      return { len: L * S, lift: 0.15, w: 0.0035 * S, tip: tag === "neckf" ? 0.25 : 0.08, flow: tag === "neckf" ? [-0.4, -1, 0] : [-1, -0.25, 0], sag: 0.35 };
    } },
    eyes: [-1, 1].map((sd) => ({ bone: "head", at: [(hx + o.headR[0] * 0.45) * S, (hy + o.headR[1] * 0.25) * S, sd * o.headR[2] * 0.85 * S], r: 0.011 * S, iris: o.iris, lid: o.colors.head ?? o.colors.feather, rotY: -sd * 1.1 })) });
  const { bn } = c;
  let ph = Math.random() * 6, peckT = 2 + Math.random() * 3, peck = 0;
  function update(dt, t, ud) {
    const m = ud.move || 0;
    ph += dt * (m ? 3 * m + 1 : 0);
    const f = Math.min(1, dt * 10), a = m ? 0.5 : 0;
    ["L", "R"].forEach((s, i) => {
      const sw = Math.sin(ph * 2 * Math.PI + i * Math.PI), lift = Math.max(0, Math.cos(ph * 2 * Math.PI + i * Math.PI));
      lerpTo(bn["lU" + s].rotation, "z", a * sw * 0.6, f);
      lerpTo(bn["lL" + s].rotation, "z", a ? 0.6 * lift : 0, f);
      lerpTo(bn["lF" + s].rotation, "z", a ? -0.7 * lift : 0, f);
      bn["w" + s].rotation.x = (s === "L" ? 1 : -1) * Math.max(0, Math.sin(t * 0.7) - 0.97) * 30 * 0.4;   // thỉnh thoảng giũ cánh
    });
    if (o.waddle) bn.hips.rotation.x = m ? Math.sin(ph * 2 * Math.PI) * 0.12 : 0;                       // vịt lạch bạch
    // gà: mổ thóc, đầu giật cục; vịt: rỉa lông, lắc đầu
    if (!m && (peckT -= dt) < 0) { peck = peck ? 0 : 1; peckT = peck ? 0.35 : 0.6 + Math.random() * 2.5; }
    lerpTo(bn.neck.rotation, "z", !m && peck ? -1.0 : m ? Math.sin(ph * 4 * Math.PI) * 0.12 : 0, Math.min(1, dt * 18));
    bn.head.rotation.y = m ? 0 : Math.round(Math.sin(t * 0.9) * 3) * 0.25;                               // nghiêng đầu từng nấc
    bn.tail0.rotation.y = Math.sin(t * 2) * 0.08;
    c.blink(dt);
  }
  return { g: c.g, update, gait: "biped" };
}

ANIMALS.chicken.make = () => bird({
  key: "chicken2", s: 1, bodyY: 0.3, headX: 0.15, headY: 0.48, body: [0.14, 0.12, 0.1], neckR: [0.055, 0.035], headR: [0.04, 0.038, 0.032],
  tailR: [0.05, 0.07, 0.04], legZ: 0.045, knee: 0.15, comb: true, beak: "sharp", iris: 0xd88a20,
  fl: 0.035, tailLen: 0.16, tailSag: 0.9, density: 20000, tip: 0xffd890,
  colors: { feather: 0x9a3e18, breast: 0x5a2410, neckf: 0xe0902a, head: 0xb04a20, wing: 0x7a2e12, tailf: 0x14201a, beak: 0xd8a030, leg: 0xd8a030, comb: 0xd82020, claw: 0x8a6a30 },
});
ANIMALS.duck.make = () => bird({
  key: "duck2", s: 1, bodyY: 0.17, headX: 0.17, headY: 0.33, body: [0.18, 0.09, 0.1], neckR: [0.05, 0.03], headR: [0.042, 0.038, 0.034],
  tailR: [0.05, 0.03, 0.04], legZ: 0.05, knee: 0.07, web: true, beak: "flat", iris: 0x2a1a10, waddle: true, ring: true,
  fl: 0.025, tailLen: 0.04, tailSag: 0.2, density: 22000, tip: 0xffffff,
  colors: { feather: 0x9a8a7a, breast: 0x7a4a34, neckf: 0x9a8a7a, head: 0x1e6a3a, wing: 0x6a5a4e, tailf: 0x2a2a2a, beak: 0xe8c040, leg: 0xff8f00, ring: 0xffffff, claw: 0x8a6a30 },
});
