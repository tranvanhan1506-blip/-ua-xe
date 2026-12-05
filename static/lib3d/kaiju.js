// Quái vật khổng lồ kiểu Godzilla (kaiju): đi 2 chân, thân đứng gần thẳng, da sần như đá núi lửa,
// 3 hàng vây lưng lởm chởm như lá phong chạy từ gáy xuống tận chóp đuôi, đuôi rất dài và nặng, đầu nhỏ, cổ to, tay ngắn.
// Gọi qua monsters.js: makeMonster("kaiju", { size, seed, color }). Quy ước như rồng: mét, đầu hướng +x, chân chạm đất y = 0, bên phải +z.
// Cỡ gốc: cao tới đỉnh đầu ~5,8 m, dài từ mũi tới chóp đuôi ~15,6 m (đuôi ~13 m) (muốn khổng lồ như phim thì size = 10..20).
// Có: userData.en / vi, userData.update(dt, t), userData.mode ("idle" | "walk", tốc độ userData.speed), userData.modes (các mode làm được),
//     userData.velocity (tốc độ tiến, chương trình gọi dời con vật theo +x của nó), userData.altitude (luôn 0),
//     userData.roar() (gầm), userData.breathe(giây) (tụ lực: vây lưng sáng dần từ đuôi lên gáy, rồi phun tia nguyên tử), userData.stomp (rung khi dậm chân), userData.onStep(chân, lực), userData.jawOpen (radian, giữ cố định độ há hàm),
//     userData.sound = createSound() (sound.js) để có tiếng dậm chân, tiếng gầm, userData.dispose()
// Lưu ý: monsters.js nhập file này và file này nhập lại hàm của monsters.js (vòng tròn) -> chỉ gọi các hàm đó bên trong kaiju(), không gọi lúc nạp file.
import { THREE } from "./core.js";
import { buildCreature, fbm3, noise3, worley3 } from "./anatomy.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { scaleSkin, pointGeo, hornGeo, reptileEye } from "./monsters.js";
import { createBeam } from "./breath.js";

const C = (h) => new THREE.Color(h);
const mixc = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const V = (a) => new THREE.Vector3(...a);
const lerpTo = (o, k, v, f) => { o[k] += (v - o[k]) * f; };

// =====================================================================
// Đường giữa thân từ mũi tới chóp đuôi: [x, y, bán kính thân, xương điều khiển đoạn từ điểm này tới điểm sau]
// (thân đứng chếch ~60 độ: hông thấp phía sau, ngực cao phía trước; đuôi rất dài từ hông vươn ra sau rồi quét sát đất)
// =====================================================================
const SPINE = [
  [2.6, 5.3, 0.14, "head"], [1.6, 5.4, 0.44, "neck"], [0.95, 4.9, 0.62, "chest"], [0.35, 4.05, 0.84, "spine"], [0.0, 3.3, 0.9, "hips"],
  [-0.35, 2.6, 0.86, "hips"], [-1.2, 2.05, 0.72, "tail0"], [-2.1, 1.5, 0.6, "tail1"], [-3.3, 1.0, 0.5, "tail2"], [-4.7, 0.66, 0.41, "tail3"],
  [-6.2, 0.44, 0.33, "tail4"], [-7.7, 0.32, 0.26, "tail5"], [-9.2, 0.25, 0.19, "tail6"], [-10.6, 0.19, 0.12, "tail7"], [-11.9, 0.13, 0.065, "tail8"],
  [-13.0, 0.09, 0.025, null],
];
const TAIL0 = 6, NTAIL = 9;                                          // chỉ số điểm đầu đuôi trong SPINE, số đốt đuôi
const SEGS = SPINE.slice(0, -1).map((a, i) => {
  const b = SPINE[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  return { a, b, len, T: [dx / len, dy / len], bone: a[3] };
});
let acc = 0; SEGS.forEach((s) => { s.u0 = acc; acc += s.len; });
const SPINE_LEN = acc;
const CURVE = (() => {
  const c = new THREE.CatmullRomCurve3(SPINE.map((q) => new THREE.Vector3(q[0], q[1], 0)), false, "centripetal"), n = 500, out = [];
  let u = 0, prev = null;
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n), t = c.getTangent(i / n);
    if (prev) u += p.distanceTo(prev);
    prev = p;
    const near = SEGS.reduce((b, s) => { const d = Math.hypot(p.x - s.a[0], p.y - s.a[1]); return d < b[0] ? [d, s] : b; }, [Infinity, null]);
    out.push({ x: p.x, y: p.y, u, T: [t.x, t.y], seg: near[1] });
  }
  return out;
})();
// Điểm trên đường giữa thân ứng với (x, y) -> { u, T (hướng về đuôi), U (hướng lưng), r (bán kính thân), bone }
function spineAt(x, y) {
  let dmin = Infinity;
  const ds = CURVE.map((q) => { const d = Math.hypot(x - q.x, y - q.y); if (d < dmin) dmin = d; return d; });
  let w = 0, u = 0, tx = 0, ty = 0, bi = 0, bw = -1;
  ds.forEach((d, i) => {
    const k = Math.exp(-(d - dmin) / 0.1);
    if (k < 1e-3) return;
    const q = CURVE[i];
    w += k; u += q.u * k; tx += q.T[0] * k; ty += q.T[1] * k;
    if (k > bw) { bw = k; bi = i; }
  });
  u /= w;
  const tl = Math.hypot(tx, ty) || 1, T = [tx / tl, ty / tl];
  const U = T[0] < 0 ? [-T[1], T[0]] : [T[1], -T[0]];
  const s = CURVE[bi].seg, k = Math.max(0, Math.min(1, ((CURVE[bi].x - s.a[0]) * s.T[0] + (CURVE[bi].y - s.a[1]) * s.T[1]) / s.len));
  return { u, T, U: U[1] < 0 ? [-U[0], -U[1]] : U, r: s.a[2] + (s.b[2] - s.a[2]) * k, bone: s.bone };
}
function spineAtU(u) {                                                 // điểm, hướng, bán kính, xương tại quãng u (m tính từ mũi) theo các đoạn thẳng
  const s = SEGS.find((q) => u <= q.u0 + q.len) ?? SEGS.at(-1), t = Math.max(0, Math.min(1, (u - s.u0) / s.len));
  return { c: [s.a[0] + s.T[0] * s.len * t, s.a[1] + s.T[1] * s.len * t], r: s.a[2] + (s.b[2] - s.a[2]) * t };
}

// Đầu: gốc toạ độ của đầu (khớp đầu - cổ); H(dx, dy, dz) = điểm trên đầu
const HO = [1.6, 5.4];
const H = (dx, dy, dz = 0) => [HO[0] + dx, HO[1] + dy, dz];
const mouthY = (dx) => -0.18 - (dx - 0.5) * 0.04;                     // đường miệng (so với gốc đầu)
const snoutW = (dx) => (dx < 0.55 ? 0.22 : 0.22 - (dx - 0.55) * 0.16); // nửa bề ngang mép miệng

// =====================================================================
// Bảng màu: da (back: lưng, base: thân, belly: bụng ngực, leg: chân tay, foot: bàn chân, head, brow: gờ mày / quanh mắt,
//   crack: kẽ nứt giữa các mảng da, light: gờ sần nổi sáng, nose, gum: lợi), plate: vây lưng [gốc, mép ngọn],
//   claw: móng [gốc, chóp], iris / eyeGlow: mắt, sheen: ánh bóng da, glow: màu phát sáng (dùng cho tia phun ở bước sau),
//   crackMix: độ đậm kẽ nứt (mặc định 1), crackW: độ rộng kẽ nứt (có thì kẽ mảnh hơn và chỗ sáng chỗ tối như dung nham), hot: độ tự phát sáng của chỗ màu đỏ cam (kẽ nứt / vây như dung nham; mặc định 0), roarPitch: độ trầm tiếng gầm
//   makeMonster("kaiju", { color: "magma" })
// =====================================================================
export const KAIJU_COLORS = {
  classic: { vi: "Đen xám (như phim)", back: 0x1c1e20, base: 0x2c2f31, belly: 0x3a3a37, leg: 0x2a2c2e, foot: 0x18191a, head: 0x2a2c2e, brow: 0x121314,
    crack: 0x0b0c0d, light: 0x6a6d6c, nose: 0x0c0c0c, gum: 0x3e1818, plate: [0x1a1b1d, 0x66625b], claw: [0x101010, 0xcfc4b0],
    iris: ["#fff2b8", "#e0a030", "#6a3208"], eyeGlow: 0xffb040, sheen: 0x9aa6b4, glow: 0x6ad0ff, roarPitch: 0.8 },
  ocean: { vi: "Xanh đen đại dương", back: 0x0e1a20, base: 0x1c2e34, belly: 0x32423f, leg: 0x1a2a30, foot: 0x0c1418, head: 0x1a2a30, brow: 0x081014,
    crack: 0x050b0d, light: 0x4e6e66, nose: 0x060a0c, gum: 0x3a1820, plate: [0x12202a, 0x7e9ea4], claw: [0x0a1214, 0xc4ccc6],
    iris: ["#eafcff", "#5ad8ff", "#0a5a8a"], eyeGlow: 0x40c0ff, sheen: 0x7ab8cc, glow: 0x40e0ff, roarPitch: 0.78 },
  magma: { vi: "Đỏ magma", back: 0x100a08, base: 0x1c1412, belly: 0x281c18, leg: 0x18100e, foot: 0x0a0605, head: 0x1a1210, brow: 0x080504,
    crack: 0xff4a0a, light: 0x4a3a34, nose: 0x060404, gum: 0x5a1408, plate: [0x180c08, 0xff6418], claw: [0x0a0605, 0xd89a68],
    iris: ["#fff8c0", "#ffb020", "#ff3a00"], eyeGlow: 0xff6010, sheen: 0xff9a70, glow: 0xff5010, roarPitch: 0.72, crackMix: 2.4, crackW: 0.065, hot: 1.6 },
  ash: { vi: "Trắng xám tro", back: 0x5a5a56, base: 0x868682, belly: 0xa8a69e, leg: 0x767672, foot: 0x464642, head: 0x7e7e7a, brow: 0x363634,
    crack: 0x262624, light: 0xd2d0c8, nose: 0x1a1a18, gum: 0x5a1c22, plate: [0x62625e, 0xeeeae0], claw: [0x262624, 0xf2eee2],
    iris: ["#ffffff", "#ff7070", "#a01010"], eyeGlow: 0xff4040, sheen: 0xffffff, glow: 0xff3a5a, roarPitch: 0.86 },
  moss: { vi: "Xanh rêu (cổ điển)", back: 0x232b20, base: 0x384232, belly: 0x4c5242, leg: 0x323c2e, foot: 0x1a2016, head: 0x36402f, brow: 0x161d14,
    crack: 0x0e120c, light: 0x6e785e, nose: 0x0c0e0a, gum: 0x4a1c1a, plate: [0x2a3226, 0xd2cdb2], claw: [0x141810, 0xd6d0b8],
    iris: ["#fffbd0", "#f0c040", "#7a4a08"], eyeGlow: 0xffc040, sheen: 0xc8d8a0, glow: 0x80d0ff, roarPitch: 0.82 },
};
let PAL = null;
function usePalette(name) {
  const d = KAIJU_COLORS[name] ? name : "classic";
  PAL = { name: d, ...Object.fromEntries(Object.entries(KAIJU_COLORS[d]).map(([k, v]) => [k, typeof v === "number" && !["eyeGlow", "sheen", "glow", "roarPitch", "crackMix", "crackW", "hot"].includes(k) ? C(v) : v])) };
  return PAL;
}
usePalette("classic");
const FREQ = { head: 30, brow: 34, muzzle: 34, jaw: 30, nose: 40, neck: 20, body: 18, tail: 20, leg: 22, legfoot: 24, foot: 26, toe: 32, arm: 24, hand: 30 };   // số vảy / mét
const LIMB = new Set(["leg", "legfoot", "foot", "toe", "arm", "hand"]);

function kaijuColor(p, n, tag) {
  const [x, y, z] = p, sp = spineAt(x, y);
  const onTrunk = tag === "body" || tag === "neck" || tag === "tail" || tag === "jaw";
  const dors = n[0] * sp.U[0] + n[1] * sp.U[1];                      // > 0: mặt hướng ra lưng, < 0: hướng ra bụng
  let col = PAL.base.clone();
  if (LIMB.has(tag)) {
    col = mixc(PAL.leg, PAL.back, sstep(0.3, 0.9, n[1]) * 0.4);
    col = mixc(col, PAL.foot, sstep(0.6, 0.05, y) * (tag.startsWith("arm") || tag === "hand" ? 0 : 1));
  } else {
    col = mixc(col, PAL.back, sstep(0.1, 0.85, dors));
    if (onTrunk) col = mixc(col, PAL.belly, sstep(0.3, 0.85, -dors) * 0.75);
    if (tag === "head" || tag === "brow" || tag === "muzzle" || tag === "nose") col = mixc(col, PAL.head, 0.6);
    if (tag === "brow") col = mixc(col, PAL.brow, 0.5);
    if (tag === "nose") col = mixc(col, PAL.nose, 0.6);
    const dx = x - HO[0];                                             // quanh mắt sẫm, trong miệng đỏ thẫm
    if (dx > 0 && dx < 1.1) {
      col = mixc(col, PAL.brow, sstep(0.12, 0.05, Math.hypot(dx - 0.48, y - HO[1] - 0.04, Math.abs(z) - 0.21)) * 0.7);
      if (dx > 0.08 && Math.abs(y - HO[1] - mouthY(dx)) < 0.065 && Math.abs(z) < snoutW(dx) * 0.95) return [...PAL.gum.toArray(), 0, 0, 0];
    }
  }
  // da như đá núi lửa: mảng sần lớn, kẽ nứt sâu tối giữa các mảng, gờ mảng nổi sáng
  const s = tag === "head" || tag === "brow" || tag === "muzzle" || tag === "jaw" || tag === "nose" ? 7 : tag === "toe" || tag === "hand" ? 6 : 2.4;
  const [d1, d2] = worley3(x * s, y * s, z * s);
  const live = PAL.crackW ? sstep(0.3, 0.7, noise3(x * 1.3 + 7, y * 1.3, z * 1.3)) : 1;   // dung nham: chỗ rực, chỗ đã nguội tối
  col = mixc(col, PAL.crack, sstep(PAL.crackW ?? 0.12, 0.02, d2 - d1) * (0.25 + 0.25 * noise3(x * 4, y * 4, z * 4)) * (PAL.crackMix ?? 1) * live);
  col = mixc(col, PAL.light, sstep(0.55, 0.8, fbm3(x * 3, y * 3, z * 3)) * sstep(0.2, 0.5, d2 - d1) * 0.35);
  if (onTrunk && tag !== "jaw") col.multiplyScalar(1 - 0.16 * sstep(0.35, 0.8, -dors) * sstep(0.55, 0.95, Math.sin(sp.u * 15 + fbm3(x, y, z) * 2)));   // nếp gấp ngang ở bụng, ngực
  col = mixc(col, PAL.light, sstep(0.45, 0.95, n[1]) * sstep(0.45, 0.75, fbm3(x * 2, y * 2, z * 2)) * 0.22);   // bụi bám trên mặt hướng lên, da bạc màu
  col.multiplyScalar((1 - 0.16 * sstep(-0.2, -0.9, n[1])) * (0.84 + 0.3 * fbm3(x * 1.4, y * 1.4, z * 1.4) + 0.08 * (noise3(x * 11, y * 11, z * 11) - 0.5)));   // mặt hướng xuống (nách, dưới bụng, dưới hàm) sẫm hơn
  const freq = FREQ[tag] ?? 12;
  return [col.r, col.g, col.b, 0, 0, 1 + Math.log2(freq / 12)];
}

function kaijuBody() {
  const B = [], P = [], toes = [];
  const b = (name, parent, at) => B.push({ name, parent, at });
  const R1 = [0.06, 2.2], R2 = [0.045, 2.6], R3 = [0.012, 7];           // độ sần [m, tần số]: thân, chân / đuôi, đầu
  const ell = (bone, c, r, tag, k = 0.06, rotZ = 0, noise) => P.push({ bone, c, r, tag, k, rotZ, ...(noise && { noise }) });
  const cone = (bone, a, bb, ra, rb, tag, k = 0.06, noise) => P.push({ bone, a, b: bb, ra, rb, tag, k, ...(noise && { noise }) });

  // ---- xương sống, cổ, đầu, hàm, đuôi ----
  b("hips", null, [-0.35, 2.6, 0]); b("spine", "hips", [0.0, 3.3, 0]); b("chest", "spine", [0.35, 4.05, 0]);
  b("neck", "chest", [0.95, 4.9, 0]); b("head", "neck", H(0, 0)); b("jaw", "head", H(0.08, -0.2));
  const tail = SPINE.slice(TAIL0);
  for (let i = 0; i < NTAIL; i++) b("tail" + i, i ? "tail" + (i - 1) : "hips", [tail[i][0], tail[i][1], 0]);

  // ---- thân: hông chắc, bụng thon, ngực nở vừa, vai u ----
  ell("hips", [-0.38, 2.58, 0], [0.86, 0.8, 0.78], "body", 0.3, 0, R1);
  ell("spine", [0.02, 3.3, 0], [1.1, 0.8, 0.74], "body", 0.3, 1.08, R1);
  ell("chest", [0.45, 4.1, 0], [0.88, 0.78, 0.82], "body", 0.3, 1.08, R1);
  [-1, 1].forEach((sd) => {
    ell("chest", [0.82, 4.02, sd * 0.36], [0.36, 0.42, 0.32], "body", 0.18, 0.9, R1);   // cơ ngực
    ell("chest", [0.5, 4.42, sd * 0.62], [0.42, 0.34, 0.32], "body", 0.22, 0.6, R1);  // u vai
  });
  // ---- cổ to bè liền vai + đầu nhỏ, đỉnh phẳng, hàm vuông ----
  cone("chest", [0.45, 4.3, 0], [0.95, 4.9, 0], 0.74, 0.56, "neck", 0.28, R1);
  cone("neck", [0.95, 4.9, 0], H(0.05, -0.03), 0.56, 0.42, "neck", 0.2, R2);
  ell("neck", [1.2, 4.85, 0], [0.44, 0.4, 0.46], "neck", 0.22, 0.6, R2);             // họng / yếm cổ phồng
  ell("head", H(0.3, 0.04), [0.45, 0.27, 0.32], "head", 0.1, 0, R3);                  // sọ
  ell("head", H(0.42, 0.15), [0.4, 0.1, 0.26], "head", 0.08, -0.1, R3);               // đỉnh đầu phẳng
  ell("head", H(0.72, -0.06), [0.3, 0.15, 0.24], "muzzle", 0.08, -0.08, R3);          // mõm
  ell("head", H(0.92, -0.09), [0.1, 0.12, 0.18], "muzzle", 0.06, 0, R3);              // đầu mõm tù
  [-1, 1].forEach((sd) => {
    ell("head", H(0.44, 0.12, sd * 0.2), [0.2, 0.06, 0.08], "brow", 0.05, -0.15, R3);  // gờ mày thấp, dày
    ell("head", H(0.2, -0.08, sd * 0.24), [0.26, 0.14, 0.1], "head", 0.06, 0.1, R3);   // gò má
    ell("head", H(0.94, -0.02, sd * 0.08), [0.045, 0.03, 0.04], "nose", 0.03);          // lỗ mũi
    ell("jaw", H(0.12, -0.26, sd * 0.24), [0.22, 0.15, 0.1], "jaw", 0.06, 0, R3);      // cơ hàm
  });
  ell("jaw", H(0.5, -0.3), [0.48, 0.11, 0.25], "jaw", 0.06, -0.04, R3);               // hàm dưới vuông, dày
  ell("jaw", H(0.88, -0.27), [0.12, 0.08, 0.17], "jaw", 0.04);                        // cằm
  // ---- đuôi: gốc to như thân, thuôn dần, quét sát đất ----
  cone("hips", [-0.6, 2.45, 0], [tail[0][0], tail[0][1], 0], 0.84, tail[0][2], "tail", 0.28, R1);
  for (let i = 0; i < NTAIL; i++) cone("tail" + i, [tail[i][0], tail[i][1], 0], [tail[i + 1][0], tail[i + 1][1], 0], tail[i][2], tail[i + 1][2], "tail", 0.12, i < 5 ? R2 : null);

  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R", Z = (z) => sd * z;
    // ---- chân: đùi to như cột, gối hơi chùng ra trước, bàn chân 4 ngón ----
    b("hU" + s, "hips", [-0.25, 2.3, Z(0.66)]); b("hK" + s, "hU" + s, [0.3, 1.3, Z(0.8)]); b("hH" + s, "hK" + s, [-0.15, 0.42, Z(0.8)]); b("hF" + s, "hH" + s, [0.15, 0.16, Z(0.8)]);
    ell("hU" + s, [0.02, 1.85, Z(0.72)], [0.7, 0.5, 0.48], "leg", 0.22, -1.07, R2);    // đùi
    cone("hU" + s, [-0.25, 2.3, Z(0.66)], [0.3, 1.3, Z(0.8)], 0.52, 0.34, "leg", 0.18, R2);
    cone("hK" + s, [0.3, 1.3, Z(0.8)], [-0.15, 0.42, Z(0.8)], 0.34, 0.24, "leg", 0.12, R2);
    ell("hK" + s, [0.02, 0.95, Z(0.8)], [0.46, 0.28, 0.28], "leg", 0.12, -2.04, R2);    // bắp chân
    cone("hH" + s, [-0.15, 0.42, Z(0.8)], [0.15, 0.16, Z(0.8)], 0.24, 0.2, "legfoot", 0.08, R2);
    ell("hF" + s, [0.3, 0.14, Z(0.8)], [0.52, 0.14, 0.34], "foot", 0.08, 0, R2);
    ell("hF" + s, [-0.12, 0.16, Z(0.8)], [0.22, 0.16, 0.25], "foot", 0.07, 0, R2);      // gót
    [-0.45, -0.15, 0.15, 0.45].forEach((a) => {
      const b0 = [0.6, 0.13, Z(0.8) + Math.sin(a) * 0.18], tip = [b0[0] + Math.cos(a) * 0.34, 0.1, b0[2] + Math.sin(a) * 0.3];
      cone("hF" + s, b0, tip, 0.12, 0.085, "toe", 0.04);
      toes.push(["hF" + s, [tip[0] - Math.cos(a) * 0.04, 0.12, tip[2] - Math.sin(a) * 0.04], [Math.cos(a), -0.05, Math.sin(a)], 0.36, 0.075, 0.32]);
    });
    cone("hF" + s, [-0.2, 0.14, Z(0.74)], [-0.42, 0.1, Z(0.68)], 0.1, 0.07, "toe", 0.05);   // ngón cựa ở gót
    toes.push(["hF" + s, [-0.4, 0.12, Z(0.68)], [-1, -0.05, sd * -0.25], 0.3, 0.065, 0.34]);
    // ---- tay ngắn buông ra trước, bàn tay 4 ngón co lại ----
    b("aU" + s, "chest", [0.66, 4.35, Z(0.8)]); b("aL" + s, "aU" + s, [0.72, 3.6, Z(0.95)]); b("aW" + s, "aL" + s, [1.28, 3.35, Z(0.86)]); b("aH" + s, "aW" + s, [1.43, 3.28, Z(0.84)]);
    cone("aU" + s, [0.66, 4.35, Z(0.8)], [0.72, 3.6, Z(0.95)], 0.27, 0.19, "arm", 0.1, R2);
    ell("aU" + s, [0.72, 4.0, Z(0.88)], [0.2, 0.36, 0.2], "arm", 0.08, 0, R2);          // bắp tay
    cone("aL" + s, [0.72, 3.6, Z(0.95)], [1.28, 3.35, Z(0.86)], 0.19, 0.13, "arm", 0.07, R2);
    ell("aH" + s, [1.48, 3.27, Z(0.84)], [0.18, 0.08, 0.13], "hand", 0.05);
    [-0.4, -0.13, 0.13, 0.4].forEach((a) => {
      const b0 = [1.6, 3.26, Z(0.84) + Math.sin(a) * 0.12], tip = [b0[0] + Math.cos(a) * 0.2, 3.12, b0[2] + Math.sin(a) * 0.18];
      cone("aH" + s, b0, tip, 0.06, 0.042, "hand", 0.02);
      toes.push(["aH" + s, tip, [Math.cos(a) * 0.85, -0.35, Math.sin(a) * 0.6], 0.3, 0.045, 0.55]);
    });
    cone("aH" + s, [1.48, 3.24, Z(0.76)], [1.62, 3.14, Z(0.68)], 0.055, 0.04, "hand", 0.02);   // ngón cái
    toes.push(["aH" + s, [1.62, 3.14, Z(0.68)], [0.7, -0.4, sd * -0.6], 0.24, 0.04, 0.5]);
  });

  // ---- khoét: khe miệng, hốc mắt, lỗ mũi (phải đặt sau cùng) ----
  P.push({ bone: "head", c: H(0.6, -0.185), r: [0.6, 0.05, 0.4], rotZ: -0.04, sub: true, tag: "jaw" });   // khe miệng dày hơn ô lưới da (0,032 m) -> môi trên / dưới tách hẳn, há miệng không dính
  [-1, 1].forEach((sd) => {
    P.push({ bone: "head", c: H(0.48, 0.04, sd * 0.22), r: [0.05, 0.04, 0.05], sub: true, tag: "head" });
    P.push({ bone: "head", c: H(0.98, -0.015, sd * 0.08), r: [0.022, 0.014, 0.018], sub: true, tag: "nose" });
  });
  return { B, P, toes };
}

// =====================================================================
// Vây lưng: tấm xương dẹt hình lá phong - ngọn chính cao ngả ra sau, 2 thuỳ nhọn ở mép trước, 3 thuỳ ở mép sau,
// giữa 2 mũi nhọn là mép lõm cong; dày ở gốc giữa, mỏng sắc dần ra mép và lên ngọn; mặt vây có gờ toả từ gốc ra từng mũi nhọn
// và rãnh nhỏ xen giữa; gốc sẫm như da, mép và ngọn nhạt màu xương cũ. Toạ độ: gốc ở (0, 0), +x hướng về đầu, +y lên, bề dày theo z.
// =====================================================================
const PLATE_KEYS = [[0.42, 0], [0.42, 0.18], [0.62, 0.34], [0.38, 0.46], [0.46, 0.64], [0.18, 0.68], [-0.1, 1], [-0.08, 0.76], [-0.46, 0.82], [-0.36, 0.6],
  [-0.66, 0.54], [-0.48, 0.34], [-0.72, 0.24], [-0.52, 0.1], [-0.48, 0]];   // vòng quanh mép (ngược chiều kim đồng hồ): chỉ số chẵn 2..12 là mũi nhọn, lẻ là chỗ lõm
const PLATE_C = [-0.08, 0.3];                                        // tâm vây (gờ toả ra từ đây)
function plateGeo(h, w, seed) {
  let s = Math.floor(seed * 7919 + 13) % 2147483647;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const last = PLATE_KEYS.length - 1, SEG = 4, M = 5;
  const keys = PLATE_KEYS.map(([x, y], i) => (i === 0 || i === last ? [x, y] : [x + (r() - 0.5) * 0.08, y * (i === 6 ? 1 : 0.9 + r() * 0.16)]));
  // mép vây: giữa 2 điểm mốc là đường cong lõm vào phía tâm (mũi nhọn sắc), đáy vây thẳng
  const out = [], tipAt = [];
  keys.forEach((a, i) => {
    const b = keys[(i + 1) % keys.length], flat = i === last, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const qx = flat ? mx : mx + (PLATE_C[0] - mx) * 0.06, qy = flat ? my : my + (PLATE_C[1] - my) * 0.06;
    if (i % 2 === 0 && i > 0 && i < last) tipAt.push(out.length);
    for (let k = 0; k < SEG; k++) { const t = k / SEG, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * qx + t * t * b[0], u * u * a[1] + 2 * u * t * qy + t * t * b[1]]); }
  });
  const N = out.length;
  const ridge = out.map((_, i) => Math.max(...tipAt.map((ti) => { const d = Math.min(Math.abs(i - ti), N - Math.abs(i - ti)); return Math.exp(-((d / 2.2) ** 2)); })));
  const pos = new Float32Array(2 * N * (M + 1) * 3), col = new Float32Array(pos.length), glow = new Float32Array(pos.length / 3), idx = [];
  const base = C(PAL.plate[0]), tip = C(PAL.plate[1]), T0 = w * 0.11;
  [1, -1].forEach((sd, si) => {
    for (let i = 0; i < N; i++) for (let j = 0; j <= M; j++) {
      const t = j / M, x = PLATE_C[0] + (out[i][0] - PLATE_C[0]) * t, y = PLATE_C[1] + (out[i][1] - PLATE_C[1]) * t, f = Math.max(0, Math.min(1, y));
      const groove = 1 - 0.1 * t * Math.pow(Math.abs(Math.sin(i * 1.7)), 3) * (1 - ridge[i]);
      const th = T0 * (1 - Math.pow(t, 1.8)) * (1 - 0.6 * f) * (1 + 0.45 * ridge[i] * t * (1 - t)) * groove * (0.9 + 0.2 * noise3(x * 6 + seed, y * 6, sd));
      const v = (si * N * (M + 1) + i * (M + 1) + j) * 3;
      pos.set([x * w, y * h, sd * th], v);
      const k = Math.min(1, 0.05 + 0.7 * Math.pow(t, 3) * (0.3 + 0.7 * f) + 0.2 * f * f);
      const c = mixc(base, tip, k).multiplyScalar((0.85 + 0.15 * ridge[i] * t) * groove * (0.82 + 0.3 * noise3(x * 14 + seed, y * 14, sd * 3)));
      col.set([c.r, c.g, c.b], v);
      glow[v / 3] = Math.min(1, 0.15 + 0.85 * Math.pow(t, 1.5) * (0.5 + 0.5 * f));
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const o = si * N * (M + 1), a = o + i * (M + 1) + j, b = o + ((i + 1) % N) * (M + 1) + j, c = b + 1, d = a + 1;
      if (sd > 0) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("ph", new THREE.BufferAttribute(glow, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Tìm điểm trên lớp da ở mặt lưng (đi xa nhất theo hướng U) tại mặt cắt qua điểm c của đường giữa thân, ở bề ngang z ~ zo
function backTop(pos, c, T, U, zo) {
  let best = -1e9, top = null;
  for (let v = 0; v < pos.length; v += 3) {
    const dx = pos[v] - c[0], dy = pos[v + 1] - c[1];
    if (Math.abs(pos[v + 2] - zo) > 0.07 || Math.abs(dx * T[0] + dy * T[1]) > 0.06) continue;
    const d = dx * U[0] + dy * U[1];
    if (d > best) { best = d; top = [pos[v], pos[v + 1], pos[v + 2]]; }
  }
  return top;
}

// 3 hàng vây lưng: hàng giữa to nhất (nhỏ ở gáy, to nhất giữa lưng, nhỏ dần về chóp đuôi), 2 hàng bên nhỏ hơn, ngả ra ngoài, so le
function dorsalPlates(pos, parts) {
  const uN = SEGS[1].u0, uC = SEGS[3].u0, uH = SEGS[5].u0;          // gáy, giữa lưng, gốc đuôi
  const height = (u) => {
    if (u < uC) return 0.45 + 1.15 * sstep(uN, uC, u);
    if (u < uH) return 1.6 + 0.3 * Math.sin(((u - uC) / (uH - uC)) * Math.PI);
    return 0.1 + 1.5 * Math.pow(Math.max(0, 1 - (u - uH) / (SPINE_LEN - uH)), 1.15);
  };
  let seed = 1;
  const place = (u, sd) => {
    const side = sd !== 0, { c, r } = spineAtU(u);
    if (side && r < 0.16) return false;
    const h = height(u) * (side ? 0.6 : 1), { U, T, bone } = spineAt(c[0], c[1]);
    const top = backTop(pos, c, T, U, side ? sd * r * 0.42 : 0);
    if (!top) return true;
    const tilt = side ? 0.42 : (Math.sin(seed * 12.9) * 0.05);
    const X = V([-T[0], -T[1], 0]), Y = V([U[0] * Math.cos(tilt), U[1] * Math.cos(tilt), (side ? sd : 1) * Math.sin(tilt)]).normalize();
    const Zb = new THREE.Vector3().crossVectors(X, Y);
    const g = plateGeo(h, h * (side ? 0.7 : 0.78), seed++);
    g.setAttribute("pu", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill((u - uN) / (SPINE_LEN - uN)), 1));
    g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Zb).setPosition(top[0] - Y.x * h * 0.2, top[1] - Y.y * h * 0.2, top[2] - Y.z * h * 0.2));
    parts.push([bone, g]);
    return true;
  };
  for (let u = uN + 0.1; u < SPINE_LEN - 0.25;) { place(u, 0); u += height(u) * 0.5 + 0.06; }
  [-1, 1].forEach((sd) => {
    for (let u = uN + 0.4; u < SPINE_LEN - 0.25;) { if (!place(u, sd)) break; u += height(u) * 0.6 * 0.72 + 0.07; }
  });
}

// Chỗ màu đỏ cam (đỏ hơn hẳn xanh) tự phát sáng như dung nham: cộng thêm vào ánh sáng tự phát của vật liệu, mạnh k lần
function addHeat(m, k) {
  if (!m || m.userData.heat === k) return;                             // vật liệu dùng chung (vảy nướng sẵn): chỉ gắn 1 lần
  m.userData.heat = k;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? "";
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${k.toFixed(2)} * smoothstep(0.15, 0.45, diffuseColor.r - max(diffuseColor.g, diffuseColor.b));`);
  };
  m.customProgramCacheKey = () => key + "-heat" + k;
}

// Gộp các hình theo xương rồi gắn vào xương (hình đang ở toạ độ con vật -> đổi về toạ độ của xương)
function attachParts(parts, mat, { attach, rest }) {
  const byBone = new Map();
  parts.forEach(([bone, geo]) => { if (!byBone.has(bone)) byBone.set(bone, []); byBone.get(bone).push(geo); });
  byBone.forEach((list, bone) => {
    const r = rest[bone];
    const m = new THREE.Mesh(mergeGeometries(list.map((g) => g.translate(-r[0], -r[1], -r[2]))), mat);
    m.castShadow = true;
    attach(bone, m);
  });
}

export function kaiju({ seed = 1, color = "classic" } = {}) {
  usePalette(color);
  const { B, P, toes } = kaijuBody();
  const { mesh, bones: bn, rest, attach } = buildCreature({ key: "kaiju-" + PAL.name, salt: kaijuColor.toString() + spineAt.toString() + JSON.stringify(SPINE) + JSON.stringify(KAIJU_COLORS[PAL.name]), bones: B, prims: P, color: kaijuColor, cell: 0.032, soft: 0.08, texture: { size: 2048, cellK: 1.3 } });
  scaleSkin(mesh, { bump: 0.014, rough: 0.86, sheen: PAL.sheen });
  Object.assign(mesh.material, { clearcoat: 0.04, sheen: 0.12 });   // da khô sần, gần như không bóng
  const geo = mesh.geometry, pos = geo.attributes.position.array;

  // Hàm dưới cử động riêng: da phía dưới đường miệng theo hẳn xương hàm, phía trên theo hẳn xương đầu
  const names = B.map((q) => q.name), iJaw = names.indexOf("jaw"), iHead = names.indexOf("head");
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  for (let v = 0; v < si.count; v++) {
    const dx = pos[v * 3] - HO[0], dy = pos[v * 3 + 1] - HO[1], z = pos[v * 3 + 2];
    if (dx < 0 || Math.abs(z) > 0.42 || dy < -0.6 || dy > 0.4) continue;
    const k = sstep(0, 0.2, dx);
    const want = dy < mouthY(dx) ? iJaw : iHead;
    const w = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)].map((b, j) => [b, sw.getComponent(v, j) * (1 - k)]);
    const hit = w.find(([b]) => b === want);
    if (hit) hit[1] += k; else { w.sort((a, b2) => a[1] - b2[1]); w[0] = [want, k]; }
    si.setXYZW(v, ...w.map((q) => q[0])); sw.setXYZW(v, ...w.map((q) => q[1]));
  }

  // ---- răng, móng ----
  const keratin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 });
  const parts = [];
  [-1, 1].forEach((sd) => {
    const hr = (i) => { const v = Math.sin(i * 127.1 + sd * 311.7 + seed) * 43758.5453; return v - Math.floor(v); };
    let ti = 0;
    const tooth = { flat: 1, bend: 0.15, cBase: 0xd8ccb0, cTip: 0xfaf4e4, seg: 6 };
    for (let dx = 0.18; dx < 1.0; dx += 0.055) {                      // răng to lởm chởm, không đều
      const w = snoutW(dx), h = 0.04 + 0.05 * hr(ti++) + (Math.abs(dx - 0.84) < 0.03 ? 0.04 : 0);
      parts.push(["head", pointGeo(H(dx, mouthY(dx) + 0.05, sd * w * 0.85), [0.05 * (hr(ti) - 0.5), -1, sd * 0.1], [-1, 0, 0], h, 0.014 + h * 0.15, tooth)]);
      const lx = dx + 0.027, lh = 0.035 + 0.04 * hr(ti++);
      if (lx < 0.98) parts.push(["jaw", pointGeo(H(lx, mouthY(lx) - 0.05, sd * snoutW(lx) * 0.8), [0.05 * (hr(ti) - 0.5), 1, sd * 0.08], [-1, 0, 0], lh, 0.013 + lh * 0.15, tooth)]);
    }
  });
  // móng: [xương, gốc, hướng, dài, bán kính gốc, độ quặp] - vồng lên rồi quặp xuống, gốc to chóp nhọn sắc, không cắm xuống dưới mặt đất
  toes.forEach(([bone, b0, dir, len, r0, curl]) => {
    const d = V(dir).normalize();
    const pts = [0, 0.3, 0.6, 0.85, 1].map((t) => [b0[0] + d.x * len * t, Math.max(0.012, b0[1] + d.y * len * t + len * (0.16 * Math.sin(Math.PI * t) - curl * t * t)), b0[2] + d.z * len * t]);
    parts.push([bone, hornGeo(pts, r0, { cBase: PAL.claw[0], cTip: PAL.claw[1], seg: 16, rad: 10, tipR: 0.04, pow: 1.8 })]);
  });
  attachParts(parts, keratin, { attach, rest });

  // ---- vây lưng (vật liệu riêng, để bước sau cho vây phát sáng khi phun) ----
  const plateMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0, emissive: PAL.glow, emissiveIntensity: 0 });
  const plates = [];
  // vây phát sáng khi tụ lực: sáng dần từ chóp đuôi lên gáy (uCharge 0..1), mép / ngọn sáng nhất, lập loè
  const glowU = { uCharge: { value: 0 }, uTime: { value: 0 }, uGlowK: { value: 0 }, uGlowCol: { value: new THREE.Color(PAL.glow) } };
  plateMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, glowU);
    sh.vertexShader = "attribute float pu; attribute float ph; varying float vPu; varying float vPh;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vPu = pu; vPh = ph;");
    sh.fragmentShader = "uniform float uCharge, uTime, uGlowK; uniform vec3 uGlowCol; varying float vPu; varying float vPh;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
  float lit = smoothstep(0.0, 0.12, uCharge * 1.15 - (1.0 - vPu));
  float flick = 0.75 + 0.25 * sin(uTime * 41.0 + vPu * 60.0) * sin(uTime * 17.0 + vPu * 23.0);
  float e = lit * (0.2 + 0.8 * vPh) * flick * uGlowK;
  diffuseColor.rgb = mix(diffuseColor.rgb, uGlowCol, clamp(e * 0.3, 0.0, 0.85));
  totalEmissiveRadiance += uGlowCol * e;`);
  };
  plateMat.customProgramCacheKey = () => "kaiju-plate-glow";
  dorsalPlates(pos, plates);
  if (PAL.hot) { addHeat(mesh.material, PAL.hot); addHeat(mesh.userData.matLo, PAL.hot); addHeat(plateMat, PAL.hot); }
  attachParts(plates, plateMat, { attach, rest });

  // ---- mắt nhỏ, nằm sâu dưới gờ mày; lưỡi ----
  const eyes = [-1, 1].map((sd) => { const e = reptileEye(0.045, PAL.brow.getHex(), PAL.iris, PAL.eyeGlow); e.rotation.y = -sd * 0.95; attach("head", e, H(0.49, 0.04, sd * 0.205)); return e; });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshStandardMaterial({ color: 0x5a2222, roughness: 0.4 }));
  tongue.scale.set(0.4, 0.035, 0.15); attach("jaw", tongue, H(0.5, -0.22));

  // KHÔNG dùng đèn điểm thật: thêm đèn vào cảnh bắt mọi vật liệu của cả map dịch lại shader (khựng) + mọi điểm ảnh tính thêm đèn.
  // Giữ 2 vật giữ chỗ (intensity / distance vẫn được gán ở update) - ánh sáng tụ lực thể hiện bằng vây lưng tự phát sáng
  const backLight = new THREE.Object3D(), mouthLight = new THREE.Object3D();
  backLight.intensity = mouthLight.intensity = 0; backLight.distance = mouthLight.distance = 0;
  attach("chest", backLight, [-0.9, 4.6, 0]); attach("head", mouthLight, H(0.85, -0.22));

  const g = new THREE.Group();
  g.add(mesh);
  g.userData.en = "Kaiju"; g.userData.vi = "Quái vật khổng lồ";
  g.userData.bones = bn;

  // ---- chân: IK 2 đốt (hông - gối - cổ chân) để bàn chân đặt đúng chỗ trên mặt đất; bàn chân đang chống đứng yên trên đất
  //      (con vật tiến lên đúng bằng userData.velocity); gối gập ra trước như lúc đứng; bàn chân giữ phẳng theo thân ----
  const restAt = Object.fromEntries(B.map((q) => [q.name, V(q.at)]));
  const LEGS = [["L", 0], ["R", 0.5]].map(([s, ph]) => {
    const [u, m, l, f] = ["hU", "hK", "hH", "hF"].map((n) => n + s);
    const R = restAt[u], J = restAt[m], W = restAt[l], F = restAt[f];
    const dir = W.clone().sub(R).normalize(), jr = J.clone().sub(R);
    return { s, u, m, l, f, ph, a: J.distanceTo(R), b: W.distanceTo(J), off: W.clone().sub(F), F, pole: jr.sub(dir.multiplyScalar(jr.dot(dir))).normalize(), prevP: 0 };
  });
  const gq = new THREE.Quaternion(), qp = new THREE.Quaternion(), qd = new THREE.Quaternion(), ZA = new THREE.Vector3(0, 0, 1);
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), Rl = new THREE.Vector3(), Jl = new THREE.Vector3(), Wl = new THREE.Vector3(), Tl = new THREE.Vector3(), dv = new THREE.Vector3(), perp = new THREE.Vector3();
  // quay xương sao cho đoạn tới xương con hướng từ from tới to (toạ độ con vật)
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
    bn[L.m].getWorldQuaternion(qp);                                    // cổ chân: bàn chân phẳng theo thân, nghiêng khi nhấc chân
    bn[L.l].quaternion.copy(qp.invert()).multiply(gq).multiply(qd.setFromAxisAngle(ZA, tilt));
  }

  // ---- chuyển động: đứng yên (thở chậm sâu, bụng phồng xẹp, thân đung đưa, ngó quanh, chớp mắt, hé hàm, tay khẽ cử động, đuôi lắc lư)
  //      và đi bộ 2 chân nặng nề: dồn trọng tâm sang chân đang chống, hông lắc + nhún mỗi bước, ngực vặn ngược, đầu giữ ổn định,
  //      tay đánh ngược chân, đuôi quẫy làm đối trọng, mỗi bước dậm xuống đất rung (userData.stomp) ----
  //   userData.mode = "idle" | "walk";  userData.speed: tốc độ đi (m/s theo cỡ gốc, mặc định 1.2)
  //   userData.velocity: tốc độ tiến hiện tại (đã nhân cỡ) - chương trình gọi dời con vật về phía trước (+x của nó)
  //   userData.stomp: 0..1, vọt lên khi 1 bàn chân dậm xuống rồi tắt dần (để rung camera / mặt đất);  userData.onStep(chân "L"/"R", lực) nếu có
  let rnd = seed * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  const look = { yaw: 0, pitch: 0, ty: 0, tp: 0, next: 1.5 };
  let blinkT = 2 + rand() * 3, blink = 0, jawT = 5 + rand() * 6, jaw = 0, jawOpen = 0;
  let vel = 0, gait = 0, stomp = 0;
  const neck = ["neck", "head"], share = [0.45, 0.55];
  // gầm: userData.roar(); userData.sound = createSound() để có tiếng (gằn trầm + rít cao kiểu quái vật khổng lồ)
  const pal = PAL;
  let act = null;
  g.userData.roar = () => { if (!act) act = { type: "roar", t: 0, dur: 4.4 }; };
  // phun tia nguyên tử: userData.breathe(số giây phun) - tụ lực 2,4 giây rồi phun, tắt 0,8 giây
  const CHARGE = 2.4;
  let beamFx = null;
  const mouth = new THREE.Vector3(), mdir = new THREE.Vector3(), qh = new THREE.Quaternion(), wp = new THREE.Vector3();
  g.userData.breathe = (sec = 3) => { if (!act) act = { type: "breath", t: 0, fire: sec, dur: CHARGE + sec + 0.8 }; };
  g.userData.breath = "atomic";
  g.userData.dispose = () => { beamFx?.dispose(); beamFx = null; };
  const hipsRest = bn.hips.position.clone(), foot = new THREE.Vector3();
  function update(dt, t) {
    dt = Math.min(dt, 0.1);
    const f = 1 - Math.exp(-dt * 1.6), ud = g.userData;

    // ---- tốc độ, nhịp bước ----
    const walking = ud.mode === "walk" && !act;                        // đang gầm thì dừng lại
    vel += ((walking ? ud.speed ?? 1.2 : 0) - vel) * (1 - Math.exp(-dt * 1.2));
    if (!walking && vel < 0.005) vel = 0;
    const amt = Math.min(1, vel / 0.4), stride = Math.min(2.4, 1.0 + 0.9 * vel), beta = 0.62;   // stride: quãng thân tiến mỗi chu kỳ 2 bước; beta: phần chu kỳ chân chống
    gait = (gait + dt * (vel / stride)) % 1;
    ud.velocity = vel * g.scale.x;
    const w = 2 * Math.PI * gait;

    if ((look.next -= dt) < 0) { look.next = 3 + rand() * 4; look.ty = (rand() - 0.5) * 0.9 * (1 - 0.6 * amt); look.tp = (rand() - 0.55) * 0.35 * (1 - 0.5 * amt); }
    // ---- gầm: lấy hơi (cúi đầu, rụt cổ, ngực phồng, tay co vào) rồi ngửa cổ lên trời, há hàm hết cỡ, đầu rung, ngực ưỡn,
    //      tay dang rộng ngón xoè, đuôi nhấc lên quẫy mạnh; cuối tiếng gầm đầu hạ dần xuống ----
    // ---- phun tia nguyên tử: tụ lực (cúi đầu rụt cổ, ngực phồng, tay hơi dang, đuôi nhấc, người run, vây sáng dần từ đuôi lên gáy, miệng hé sáng)
    //      rồi ngóc đầu há miệng phun, người giật lùi, đầu quét chậm qua lại, đất rung; tắt thì vây tối dần ----
    let aj = 0, aNeck = 0, aHead = 0, aShake = 0, aChest = 0, aHips = 0, aArm = 0, aTail = 0, aBreath = 0, aYaw = 0, charge = 0, fireOn = 0;
    if (act?.type === "breath") {
      act.t += dt;
      const T = act.t, D = act.dur, F = act.fire;
      const wind = sstep(0, 0.8, T) * (1 - sstep(CHARGE - 0.3, CHARGE, T));
      fireOn = sstep(CHARGE - 0.1, CHARGE + 0.15, T) * (1 - sstep(CHARGE + F, CHARGE + F + 0.4, T));
      charge = sstep(0.1, CHARGE, T) * (1 - sstep(CHARGE + F, D, T));
      if (!act.s1 && T > 0.05) { act.s1 = true; ud.sound?.atomicCharge?.(CHARGE, pal.roarPitch ?? 0.8); }
      if (!act.s2 && T > CHARGE - 0.05) { act.s2 = true; ud.sound?.atomicBeam?.(F + 0.3, pal.roarPitch ?? 0.8); }
      aBreath = wind; aArm = 0.35 * wind + 0.5 * fireOn; aTail = 0.5 * wind + fireOn;
      aNeck = -0.1 * wind + 0.06 * fireOn; aHead = -0.15 * wind - 0.06 * fireOn;
      aShake = Math.sin(T * 45) * 0.012 * charge * (1 - fireOn) + Math.sin(T * 63) * 0.01 * fireOn;
      aj = 0.15 * sstep(CHARGE - 0.7, CHARGE, T) * (1 - fireOn) + 0.55 * fireOn;
      aHips = 0.05 * fireOn; aChest = 0.06 * fireOn - 0.04 * wind;
      aYaw = Math.sin((T - CHARGE) * 0.9) * 0.3 * fireOn;
      look.ty = look.tp = 0;
      if (T >= D) act = null;
    } else if (act) {
      act.t += dt;
      const T = act.t, D = act.dur;
      const wind = sstep(0, 0.6, T) * (1 - sstep(0.6, 1.0, T)), main = sstep(0.7, 1.15, T) * (1 - sstep(D - 0.8, D, T));
      if (!act.snd && T > 0.8) { act.snd = true; ud.sound?.kaijuRoar?.(1, pal.roarPitch ?? 0.8, D - 1.4); }
      aBreath = wind + 0.3 * main;
      aj = 0.8 * main + 0.05 * wind;
      aNeck = -0.15 * wind + 0.28 * main;
      aHead = -0.22 * wind + 0.5 * main - 0.2 * main * sstep(2.4, 3.6, T);
      aShake = Math.sin(T * 34) * 0.035 * main * (1 - 0.6 * sstep(2.6, 3.6, T));
      aChest = -0.06 * wind + 0.12 * main; aHips = 0.05 * main;
      aArm = main - 0.3 * wind; aTail = main;
      look.ty = look.tp = 0;
      if (T >= D) act = null;
    }
    look.yaw += (look.ty - look.yaw) * f; look.pitch += (look.tp - look.pitch) * f;
    const br = Math.sin(t * 0.85), idle = 1 - amt;
    // thân: dồn trọng tâm sang chân đang chống (chân trái chống giữa nhịp lúc gait = beta / 2), nhún sau mỗi lần dậm, chồm người ra trước
    const shift = -Math.cos(w - Math.PI * beta) * 0.13 * amt;
    const dip = (0.035 + 0.055 * (0.5 + 0.5 * Math.cos(2 * w - 0.9))) * amt;
    bn.hips.position.set(hipsRest.x, hipsRest.y - dip, hipsRest.z + shift);
    bn.hips.rotation.set(Math.sin(t * 0.31) * 0.01 * idle - shift * 0.5, Math.sin(t * 0.23) * 0.025 * idle + Math.sin(w) * 0.07 * amt, br * 0.006 * idle - 0.07 * amt + aHips);
    bn.spine.scale.set(1 + br * 0.012 + aBreath * 0.03, 1, 1 + br * 0.02 + aBreath * 0.05);   // bụng phồng xẹp khi thở, phồng to khi lấy hơi gầm
    bn.chest.scale.set(1 / bn.spine.scale.x, 1, 1 / bn.spine.scale.z);
    bn.spine.rotation.set(shift * 0.3, -Math.sin(w) * 0.04 * amt, br * 0.01);
    bn.chest.rotation.set(shift * 0.2, -Math.sin(t * 0.23) * 0.015 * idle - Math.sin(w) * 0.07 * amt, br * 0.012 + 0.02 * amt + aChest);
    // cổ / đầu: bù lại lắc hông, vặn ngực, nhún -> đầu giữ ổn định
    neck.forEach((n, i) => {
      bn[n].rotation.y = look.yaw * share[i] + Math.sin(t * 0.4 + i) * 0.012 * idle + Math.sin(w) * 0.02 * amt + (i ? aShake * 0.5 : 0) + aYaw * share[i];
      bn[n].rotation.z = look.pitch * share[i] + br * 0.012 * (i ? 0.6 : 1) + (i ? 0.03 : 0.02) * amt + (i ? Math.cos(2 * w - 0.9) * 0.02 * amt : 0) + (i ? aHead : aNeck);
      bn[n].rotation.x = -shift * (i ? 0.3 : 0.4) + (i ? aShake : 0);
    });
    // tay: đánh ngược với chân cùng bên
    [-1, 1].forEach((sd) => {
      const s = sd < 0 ? "L" : "R", swing = (sd < 0 ? -1 : 1) * Math.cos(w) * 0.14 * amt;
      const spread = Math.max(0, aArm);                                 // gầm: tay dang rộng sang 2 bên, giơ ra trước, khuỷu co, ngón xoè ngửa vuốt
      bn["aU" + s].rotation.set(sd * Math.sin(t * 0.37 + sd) * 0.02 * idle - sd * 0.55 * spread, 0, br * 0.03 * idle + Math.sin(t * 0.5 + sd * 2) * 0.03 * idle + swing + 0.45 * aArm);
      bn["aL" + s].rotation.z = Math.sin(t * 0.6 + sd) * 0.04 * idle + swing * 0.5 + 0.08 * amt + 0.5 * spread;
      bn["aH" + s].rotation.z = (-0.1 - (0.5 + 0.5 * Math.sin(t * 0.45 + sd * 1.3)) * 0.2) * (1 - spread) + 0.3 * spread;   // co duỗi ngón
    });
    // đuôi: đứng yên thì sóng chậm; đi thì quẫy ngược hông làm đối trọng, gốc đuôi hạ bớt để chóp đuôi vẫn quét sát đất
    for (let i = 0; i < NTAIL; i++) {
      const tb = bn["tail" + i];
      tb.rotation.y = Math.sin(t * 0.42 - i * 0.5) * (0.02 + i * 0.008) * idle - Math.sin(w - 0.6 - i * 0.45) * (0.03 + i * 0.007) * amt + Math.sin(t * 3 - i * 0.6) * (0.02 + i * 0.006) * aTail;
      tb.rotation.z = -(0.5 + 0.5 * Math.sin(t * 0.3 - i * 0.4)) * 0.004 * i + (i === 0 ? 0.05 * amt : i < 3 ? 0.01 * amt : 0) - Math.cos(2 * w - 1.4 - i * 0.4) * 0.008 * amt - (i < 3 ? 0.05 : 0) * aTail;
    }
    if ((blinkT -= dt) < 0) { blink = 1; blinkT = 3 + rand() * 4; }
    blink = Math.max(0, blink - dt * 5);
    eyes.forEach((e) => e.userData.setLid(Math.sin(blink * Math.PI)));
    if ((jawT -= dt) < 0) { jaw = 2; jawT = 6 + rand() * 8; jawOpen = rand() < 0.3 ? 0.35 : 0.08 + rand() * 0.12; }
    jaw = Math.max(0, jaw - dt);
    const jawWant = ud.jawOpen ?? Math.max(aj, act ? 0 : jaw > 0 ? jawOpen * Math.sin((jaw / 2) * Math.PI) : 0);
    lerpTo(bn.jaw.rotation, "z", -jawWant, Math.min(1, dt * 6));

    // ---- chân: chống (lùi về sau đúng bằng quãng thân tiến = beta x sải) rồi nhấc cao, đưa ra trước, dậm xuống ----
    stomp = Math.max(0, stomp - dt * 2.5);
    LEGS.forEach((L) => {
      const p = (gait + L.ph) % 1;
      let fx, lift = 0, sw = -1;
      if (p < beta) fx = 0.5 - p / beta;
      else {                                                          // vung chân: đường Hermite, đầu / cuối cùng vận tốc với lúc chống -> nhấc lên / đặt xuống bàn chân đứng yên trên đất
        sw = (p - beta) / (1 - beta);
        const m0 = -(1 - beta) / beta, s2 = sw * sw, s3 = s2 * sw;
        fx = -0.5 * (2 * s3 - 3 * s2 + 1) + m0 * (s3 - 2 * s2 + sw) + 0.5 * (-2 * s3 + 3 * s2) + m0 * (s3 - s2);
        lift = Math.sin(Math.PI * Math.pow(sw, 0.8)); }
      if (L.prevP > 0.8 && p < 0.2 && amt > 0.25) {                    // bàn chân vừa dậm xuống
        stomp = Math.max(stomp, amt);
        ud.sound?.stomp?.(0.5 + 0.5 * amt);
        ud.onStep?.(L.s, amt);
      }
      L.prevP = p; L.fx = fx; L.lift = lift; L.sw = sw;
    });
    ud.stomp = Math.max(stomp, 0.22 * fireOn);                        // phun thì đất rung
    g.updateMatrixWorld(true);
    g.getWorldQuaternion(gq);
    LEGS.forEach((L) => {
      foot.set(L.F.x + L.fx * stride * beta * amt, L.F.y + L.lift * 0.4 * amt, L.F.z);
      // rời đất: nhấc gót, mũi chân chúc xuống; sắp chạm đất: bàn chân phẳng lại
      const tilt = L.sw < 0 ? 0 : -0.45 * Math.sin(Math.PI * Math.min(1, L.sw * 1.4)) * amt;
      legIK(L, foot, tilt);
    });

    // ---- vây, đèn sáng theo độ tụ lực; tia phun ra từ giữa 2 hàm theo hướng đầu (hơi chúc xuống), bay trong cảnh (không dính theo con vật) ----
    const fl = 0.8 + 0.2 * Math.sin(t * 37) * Math.sin(t * 13);
    glowU.uCharge.value = charge; glowU.uTime.value = t; glowU.uGlowK.value = (2.2 + 1.8 * fireOn) * Math.min(1, charge * 3);
    const s2 = g.scale.x * g.scale.x;
    backLight.intensity = charge * (14 + 20 * fireOn) * fl * s2; backLight.distance = 9 * g.scale.x;
    mouthLight.intensity = (sstep(CHARGE - 1, CHARGE, act?.t ?? 0) * (1 - fireOn) * 6 + fireOn * 20) * (act?.type === "breath" ? 1 : 0) * fl * s2; mouthLight.distance = 5 * g.scale.x;
    if (fireOn > 0.01 && !beamFx) { let root = g; while (root.parent) root = root.parent; if (root !== g) beamFx = createBeam(root, { color: pal.glow }); }
    if (beamFx) {
      if (fireOn > 0.01) {
        bn.head.localToWorld(mouth.set(0.95, -0.2, 0));
        bn.head.getWorldQuaternion(qh);
        mdir.set(1, -0.34, 0).normalize().applyQuaternion(qh);
        beamFx.emit(mouth, mdir, dt, fireOn, g.scale.x, g.getWorldPosition(wp).y);
      }
      beamFx.update(dt);
    }
  }
  g.userData.mode = "idle";
  g.userData.modes = ["idle", "walk"];
  g.userData.speed = 1.2;
  g.userData.velocity = 0;
  g.userData.altitude = 0;
  g.userData.stomp = 0;
  g.userData.update = update;
  return g;
}
