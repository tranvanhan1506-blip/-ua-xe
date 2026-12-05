// Bãi biển: rặng cọ dừa 5 kiểu (dừa thân cong ngả ra biển, chà là thân vảy, cọ bụi nhiều thân, cọ lùn lá quạt, cau thân mảnh bẹ xanh)
// + đồ trên cát: sao biển 5 kiểu, ốc, sò, đá cuội, gỗ trôi dạt.
//   import { beachPalms } from "./lib3d/palms.js";
//   const b = beachPalms({ heightAt, slopeAt, shoreX: (z) => x mép nước, area: [x0, x1, z0, z1], avoid: (x, z) => bool, rocky: (x, z) => 0..1 (gần đá: nhiều cuội), queue, onTree });
//   scene.add(b.group); mỗi khung: b.update(controls.target, dt) (tàu lá đung đưa, ô gần vẽ chi tiết, ô xa bản nhẹ)
//   Dừa / chà là / cau chặt được: onTree(proxy) như oakforest.js (gather.js addNode("tree", proxy)) · b.spots: [[x, z, r]] gốc cây (chặn lưới đường đi)
// Tàu lá là dải tấm có ảnh tàu dừa thật (bigtree.js leafCardTexture("palm")), gập hình chữ V, cong rủ dần ra ngọn.
import { THREE } from "./core.js";
import { rng } from "./nature.js";
import { makeNoise, colored, at, mergeGeos } from "./terrain.js";
import { skin, treeSkin } from "./treetex.js";
import { leafCardTexture } from "./bigtree.js";
import { chunkField } from "./chunkfield.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const geoOf = (pos, col) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
};

// thân cọ dọc đường cong pts: n mặt, vân đốt mỗi ring m (sáng / tối xen nhau), swell: gốc phình, bumpy: so le (gốc bẹ lá chà là)
// mức giữa (80-170 m): trong lúc dựng 1 kiểu cọ qua withMid(), mỗi thân chi tiết (ring < 1) chép thêm bản ít cạnh, mỗi tàu lá chép thêm bản 3 đoạn 1 dải
let MID = null;
function withMid(make) {
  MID = { trunks: [], A: acc() };
  const k = make(), M = MID;
  MID = null;
  if (!k.mid && M.A.pos.length) { k.mid = mergeGeos(M.trunks); k.midCards = cardsOf(M.A); }
  return k;
}
function trunkGeo(pts, opts) {
  const { r0, r1, n = 7, ring = 0.35, color, dark = 0.8, bumpy = 0, swell = 0.6 } = opts;
  if (MID && ring < 1) { const m = MID; MID = null; m.trunks.push(trunkGeo(pts, { ...opts, n: Math.max(3, n - 3), ring: ring * 3, bumpy: 0 })); MID = m; }
  const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength(), S = Math.max(2, Math.round(len / ring));
  const fr = curve.computeFrenetFrames(S, false), pos = [], col = [], base = new THREE.Color(color), c = new THREE.Color();
  const ringPts = [];
  for (let i = 0; i <= S; i++) {
    const t = i / S, p = curve.getPointAt(t), N = fr.normals[i], B = fr.binormals[i];
    const r = (r0 + (r1 - r0) * t) * (1 + swell * Math.exp((-t * len) / 0.6)), row = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, rr = r * (1 + (bumpy && (i + k) % 2 ? bumpy : 0));
      row.push(p.clone().addScaledVector(N, Math.cos(a) * rr).addScaledVector(B, Math.sin(a) * rr));
    }
    ringPts.push([row, c.copy(base).multiplyScalar(i % 2 ? dark : 1).clone()]);
  }
  for (let i = 0; i < S; i++) for (let k = 0; k < n; k++) {
    const [A, ca] = ringPts[i], [B, cb] = ringPts[i + 1], k2 = (k + 1) % n;
    for (const [p, cc] of [[A[k], ca], [B[k], cb], [A[k2], ca], [A[k2], ca], [B[k], cb], [B[k2], cb]]) { pos.push(p.x, p.y, p.z); col.push(cc.r, cc.g, cc.b); }
  }
  return skin(geoOf(pos, col), "bark");
}

// điểm trên tàu lá: gốc b, hướng az, ngóc lên pitch, dài L, rộng W, rủ droop, gập chữ V fold; t: 0 cuống -> 1 ngọn, v: 0..1 ngang tàu
function frondPt(b, { az, pitch, L, W, droop, fold = 0.3 }, t, v) {
  const s = (v - 0.5) * W, h = L * t * Math.cos(pitch), y = L * (t * Math.sin(pitch) - droop * t * t) - Math.abs(s) * fold * Math.min(1, t * 4);
  return V(b.x + Math.cos(az) * h - Math.sin(az) * s, b.y + y, b.z + Math.sin(az) * h + Math.cos(az) * s);
}
// tàu lá vào bộ gom A (tấm có ảnh): pháp tuyến = hướng từ tâm chùm tàu ra (sáng như mặt khối tán), aSway: ra ngọn đung đưa mạnh
function frond(A, b, center, F, NS = 7, strips = [[0, 0.5], [0.5, 1]]) {
  if (MID && A !== MID.A) frond(MID.A, b, center, F, 3, [[0, 1]]);
  const tint = F.tint;
  for (let i = 0; i < NS; i++) for (const [v0, v1] of strips) {
    const t0 = i / NS, t1 = (i + 1) / NS;
    for (const [t, v] of [[t0, v0], [t1, v0], [t1, v1], [t0, v0], [t1, v1], [t0, v1]]) {
      const p = frondPt(b, F, t, v), n = p.clone().sub(center).add(V(0, F.L * 0.3, 0)).normalize(), li = 0.78 + 0.3 * t;
      A.pos.push(p.x, p.y, p.z); A.nor.push(n.x, n.y, n.z); A.uv.push(t, v);
      A.col.push(tint[0] * li, tint[1] * li, tint[2] * li); A.sway.push((F.sway ?? 1) * t ** 1.5);
    }
  }
}
// bản nhẹ: tàu lá = hình thoi 2 tam giác màu trơn
function frondLite(parts, b, F, color) {
  const p0 = frondPt(b, F, 0, 0.5), pl = frondPt(b, F, 0.45, 0.15), pr = frondPt(b, F, 0.45, 0.85), p1 = frondPt(b, F, 1, 0.5), c = new THREE.Color(color), col = [];
  for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
  parts.push(geoOf([p0, pl, p1, p0, p1, pr].flatMap((p) => [p.x, p.y, p.z]), col));
}
const cardsOf = (A) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(A.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(A.nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(A.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(A.col, 3));
  g.setAttribute("aSway", new THREE.Float32BufferAttribute(A.sway, 1));
  return g;
};
// lá quạt (cọ lùn, sò): tâm c, mặt phẳng (fwd, side), bán kính r, xoè span rad, w nan gấp nếp pleat
function fanGeo(c, fwd, side, { r, span, w = 12, pleat = 0.06, colors, jag = 0 }) {
  const nrm = fwd.clone().cross(side).normalize(), pos = [], col = [], P = (a, k = 0, rr = r) => c.clone().addScaledVector(fwd, Math.cos(a) * rr).addScaledVector(side, Math.sin(a) * rr).addScaledVector(nrm, k * rr);
  for (let i = 0; i < w; i++) {                                           // jag: mép xẻ tua (đầu mỗi nếp dài ngắn so le, giữa 2 nếp lõm vào)
    const a0 = -span / 2 + (span * i) / w, a1 = a0 + span / w, rt = r * (1 - jag * (i % 3) * 0.12), m = P((a0 + a1) / 2, i % 2 ? pleat : -pleat, rt), cc = new THREE.Color(colors[i % colors.length]);
    for (const p of [c, P(a0, 0, r * (1 - jag * 0.35)), m, c, m, P(a1, 0, r * (1 - jag * 0.35))]) { pos.push(p.x, p.y, p.z); col.push(cc.r, cc.g, cc.b); }
  }
  return geoOf(pos, col);
}
const ball = (r, x, y, z, color, sy = 1) => colored(at(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1), x, y, z), color);
const acc = () => ({ pos: [], nor: [], uv: [], col: [], sway: [] });
const GREEN = [0.92, 1.02, 0.78], DEAD = [1.55, 1.0, 0.5];

// ---------- 5 kiểu cọ (mỗi hàm: 1 dáng theo R) -> { near, cards, lite, tree, trunk } ----------
// Dừa: thân cong ngả về +x (đặt cây quay ry quanh 0 -> ngả ra biển), vân đốt, chùm 15 tàu dài rủ, buồng dừa, lác đác tàu khô
function coconut(R) {
  const H = 8 + R() * 5, lean = 0.18 + R() * 0.22, ph = R() * 6, pts = [];
  for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(V(lean * H * (1 - (1 - u) ** 1.8), H * u, Math.sin(u * 3 + ph) * 0.18)); }
  const top = pts[8], A = acc(), lite = [trunkGeo([pts[0], pts[4], pts[8]], { r0: 0.24, r1: 0.16, n: 4, ring: H, color: 0x8e8474, swell: 0.4 })];
  const solid = [trunkGeo(pts, { r0: 0.21, r1: 0.15, n: 7, ring: 0.32, color: 0x9a8e7c, swell: 0.7 }), colored(at(new THREE.ConeGeometry(0.32, 0.9, 6), top.x, top.y + 0.3, top.z), 0x6f6a3c)];
  for (let i = 0, n = 5 + Math.floor(R() * 5); i < n; i++) { const a = R() * 6.28; solid.push(ball(0.15, top.x + Math.cos(a) * 0.3, top.y - 0.15 - R() * 0.3, top.z + Math.sin(a) * 0.3, [0x5f8a22, 0x7a9a2a, 0xa88a2a, 0x6b4a2b][Math.floor(R() * 4)], 1.15)); }
  const center = top.clone().add(V(0, 0.3, 0)), nF = 15;
  for (let i = 0; i < nF; i++) {
    const u = i / nF, az = i * 2.39996 + R() * 0.3, dead = u > 0.7 && R() < 0.3, b = top.clone().add(V(Math.cos(az) * 0.2, 0.2, Math.sin(az) * 0.2));
    const F = dead ? { az, pitch: -1.2, L: 3.2, W: 1.1, droop: 0.05, tint: DEAD, sway: 0.3 }
      : { az, pitch: 0.8 - u * 1.4 + (R() - 0.5) * 0.2, L: (4 + R() * 1.2) * (0.8 + 0.3 * u), W: 1.7, droop: 0.3 + 0.3 * u, tint: GREEN };
    frond(A, b, center, F);
    if (i % 2 === 0) frondLite(lite, b, F, dead ? 0x7a5e34 : 0x3f5a26);
  }
  return { near: mergeGeos(solid), cards: cardsOf(A), lite: mergeGeos(lite), tree: true, trunk: 0.3, cast: true };
}
// Chà là: thân thẳng to, vảy gốc bẹ so le, tán dày 26 tàu cứng xanh xám chĩa lên, váy tàu khô rủ dưới tán, chùm quả cam
function datePalm(R) {
  const H = 4.5 + R() * 2.5, top = V(0.15, H, 0), pts = [V(0, 0, 0), V(0.05, H * 0.5, 0), top], A = acc();
  const solid = [trunkGeo(pts, { r0: 0.38, r1: 0.31, n: 8, ring: 0.26, color: 0x7d6650, dark: 0.85, bumpy: 0.16, swell: 0.25 })];
  const lite = [trunkGeo(pts, { r0: 0.36, r1: 0.3, n: 4, ring: H, color: 0x6e5a46, swell: 0.2 })];
  for (let k = 0; k < 3; k++) { const a = k * 2.1 + R(); for (let j = 0; j < 7; j++) solid.push(ball(0.07, top.x + Math.cos(a) * 0.45 + (R() - 0.5) * 0.18, top.y - 0.5 - R() * 0.4, top.z + Math.sin(a) * 0.45 + (R() - 0.5) * 0.18, [0xd08a2a, 0xb8642a][j % 2])); }
  const center = top.clone().add(V(0, 0.8, 0)), nF = 26;
  for (let i = 0; i < nF; i++) {
    const u = i / nF, az = i * 2.39996 + R() * 0.3, b = top.clone().add(V(Math.cos(az) * 0.3, 0.1, Math.sin(az) * 0.3));
    const F = { az, pitch: 1.15 - u * 1.25 + (R() - 0.5) * 0.15, L: 3 + R() * 0.9, W: 1.3, droop: 0.12 + 0.18 * u, fold: 0.4, tint: [0.78, 0.92, 0.9], sway: 0.6 };
    frond(A, b, center, F);
    if (i % 3 === 0) frondLite(lite, b, F, 0x4e6448);
  }
  for (let i = 0; i < 8; i++) { const az = i * 0.79 + R() * 0.3; frond(A, top.clone().add(V(Math.cos(az) * 0.3, -0.25, Math.sin(az) * 0.3)), center, { az, pitch: -1.35, L: 2.2, W: 1, droop: 0.05, tint: DEAD, sway: 0.15 }); }
  return { near: mergeGeos(solid), cards: cardsOf(A), lite: mergeGeos(lite), tree: true, trunk: 0.4, cast: true };
}
// Cọ bụi: 4-6 thân mảnh mọc từ 1 gốc ngả xoè ra, mỗi thân 7 tàu ngắn, tàu non mọc sát đất
function clumpPalm(R) {
  const A = acc(), solid = [], lite = [], n = 4 + Math.floor(R() * 3);
  for (let s = 0; s < n; s++) {
    const a = s * 2.39996 + R() * 0.5, h = 2 + R() * 2.6, lean = 0.12 + R() * 0.22, out = V(Math.cos(a), 0, Math.sin(a));
    const base = out.clone().multiplyScalar(0.3), pts = [base, base.clone().addScaledVector(out, lean * h * 0.35).add(V(0, h * 0.5, 0)), base.clone().addScaledVector(out, lean * h).add(V(0, h, 0))];
    solid.push(trunkGeo(pts, { r0: 0.08, r1: 0.06, n: 5, ring: 0.25, color: 0x6e7a52, swell: 0.3 }));
    lite.push(trunkGeo(pts, { r0: 0.08, r1: 0.06, n: 3, ring: h, color: 0x5e6a44, swell: 0 }));
    const top = pts[2], center = top.clone().add(V(0, 0.2, 0));
    for (let i = 0; i < 7; i++) {
      const u = i / 7, az = i * 2.39996 + R(), F = { az, pitch: 0.9 - u * 1.1, L: 1.5 + R() * 0.7, W: 0.9, droop: 0.45, tint: GREEN };
      frond(A, top, center, F);
      if (i % 2 === 0) frondLite(lite, top, F, 0x46642c);
    }
  }
  for (let i = 0; i < 5; i++) { const az = i * 1.26 + R() * 0.4; frond(A, V(Math.cos(az) * 0.2, 0.25, Math.sin(az) * 0.2), V(0, 0.3, 0), { az, pitch: 0.7, L: 1.2 + R() * 0.4, W: 0.8, droop: 0.4, tint: GREEN, sway: 0.5 }); }
  return { near: mergeGeos(solid), cards: cardsOf(A), lite: mergeGeos(lite), cast: true };
}
// Cọ lùn lá quạt: gốc thấp sần, 13 cuống lá vươn xiên, đầu cuống là lá quạt xoè gấp nếp
function fanPalm(R) {                                                    // cọ lùn lá quạt: lá quạt dựng chếch theo cuống (không nằm bẹt thành vòng), mép xẻ tua
  const h = 0.4 + R() * 1.1, top = V(0, h, 0), solid = [trunkGeo([V(0, 0, 0), V(0, h * 0.5, 0), top], { r0: 0.26, r1: 0.2, n: 7, ring: 0.12, color: 0x6a5a44, bumpy: 0.15, swell: 0.2 })];
  const n = 9 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const az = i * 2.39996 + R() * 0.3, el = 0.55 + R() * 0.75, pl = 0.8 + R() * 0.7;
    const dir = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), end = top.clone().addScaledVector(dir, pl);
    solid.push(trunkGeo([top, top.clone().addScaledVector(dir, pl * 0.5).add(V(0, 0.05, 0)), end], { r0: 0.025, r1: 0.018, n: 3, ring: pl, color: 0x5e7a3a, swell: 0 }));
    const tilt = el * 0.55 + 0.15, fwd = V(Math.cos(az) * Math.cos(tilt), Math.sin(tilt), Math.sin(az) * Math.cos(tilt)), side = V(-Math.sin(az), 0, Math.cos(az));
    solid.push(skin(fanGeo(end, fwd, side, { r: 0.7 + R() * 0.35, span: 2.3 + R() * 0.5, w: 16, pleat: 0.09, jag: 1, colors: [0x4a7a3a, 0x5f8c46, 0x557f40] }), "leaf"));
  }
  const g = mergeGeos(solid);
  return { near: g, mid: g, small: true };
}
// Cau: thân thẳng mảnh xám trắng vân đốt sẫm, bẹ xanh nhẵn ở ngọn, buồng cau cam, 9 tàu cong vồng
function arecaPalm(R) {
  const H = 9 + R() * 3.5, ph = R() * 6, pts = [];
  for (let i = 0; i <= 5; i++) { const u = i / 5; pts.push(V(Math.sin(u * 2 + ph) * 0.2 * u, H * u, Math.cos(u * 2 + ph) * 0.15 * u)); }
  const top = pts[5], shaft = top.clone().add(V(0, 1.3, 0)), A = acc();
  const solid = [trunkGeo(pts, { r0: 0.13, r1: 0.11, n: 6, ring: 0.4, color: 0xb1ab9e, dark: 0.72, swell: 0.35 }), trunkGeo([top, top.clone().add(V(0, 0.65, 0)), shaft], { r0: 0.17, r1: 0.12, n: 7, ring: 0.65, color: 0x6f8f3e, dark: 0.92, swell: 0 })];
  for (let j = 0; j < 8; j++) solid.push(ball(0.06, top.x + 0.22 + (R() - 0.5) * 0.15, top.y - 0.1 - R() * 0.35, top.z + (R() - 0.5) * 0.15, [0xd8862a, 0x9aa83a][j % 2]));
  const lite = [trunkGeo([pts[0], pts[3], shaft], { r0: 0.13, r1: 0.11, n: 3, ring: H, color: 0xa29c8e, swell: 0 })], center = shaft.clone().add(V(0, 0.4, 0));
  for (let i = 0; i < 9; i++) {
    const u = i / 9, az = i * 2.39996 + R() * 0.3, F = { az, pitch: 0.95 - u * 0.9, L: 2.4 + R() * 0.8, W: 1.5, droop: 0.65, fold: 0.15, tint: [0.95, 1.1, 0.8] };
    frond(A, shaft, center, F);
    if (i % 2 === 0) frondLite(lite, shaft, F, 0x4a6a2a);
  }
  return { near: mergeGeos(solid), cards: cardsOf(A), lite: mergeGeos(lite), tree: true, trunk: 0.15, cast: true };
}

// ---------- Đồ trên cát ----------
// sao biển: arms cánh dài rOut, eo rIn, gồ giữa cao h
function starfish({ arms = 5, rOut, rIn, h, color }) {
  const top = V(0, h, 0), out = [], parts = [], c = new THREE.Color(color), tip = c.clone().lerp(new THREE.Color(0xffffff), 0.2);
  for (let k = 0; k < arms * 2; k++) { const a = (k * Math.PI) / arms, r = k % 2 ? rIn : rOut; out.push(V(Math.cos(a) * r, k % 2 ? h * 0.45 : h * 0.12, Math.sin(a) * r)); }
  const pos = [], col = [];
  out.forEach((p, k) => {
    const q = out[(k + 1) % out.length], cp = k % 2 ? c : tip, cq = k % 2 ? tip : c;
    for (const [v, cc] of [[top, c], [q, cq], [p, cp], [p, cp], [q, cq], [V(q.x, 0, q.z), cq], [p, cp], [V(q.x, 0, q.z), cq], [V(p.x, 0, p.z), cp]]) { pos.push(v.x, v.y, v.z); col.push(cc.r, cc.g, cc.b); }
  });
  parts.push(geoOf(pos, col));
  return mergeGeos(parts);
}
// ốc: 3 vòng xoắn nón nằm nghiêng, sọc nâu
function conch(R) {
  const parts = [];
  for (let k = 0; k < 3; k++) parts.push(colored(at(new THREE.ConeGeometry(0.075 - k * 0.018, 0.08, 7).rotateZ(Math.PI / 2), 0.05 - k * 0.055, 0.045, 0), [0xe6d6b8, 0xb08a5e, 0xd8c4a0][k]));
  return mergeGeos(parts);
}
const scallop = (R) => mergeGeos([fanGeo(V(0, 0.015, 0), V(1, 0.25, 0).normalize(), V(0, 0, 1), { r: 0.1, span: 2.7, w: 11, pleat: 0.1, colors: [0xe8b8a0, 0xf2dccc] })]);
function pebbles(R) {
  const parts = [], C = [0x8a8780, 0x6e6a64, 0xa59f92, 0x7a6e60, 0xb8b2a6];
  for (let k = 0; k < 7; k++) { const a = R() * 6.28, d = R() * 0.6, r = 0.06 + R() * 0.2; parts.push(colored(at(new THREE.IcosahedronGeometry(r, 0).scale(1.2, 0.55, 1).rotateY(R() * 3), Math.cos(a) * d, r * 0.3, Math.sin(a) * d), C[Math.floor(R() * C.length)])); }
  return mergeGeos(parts);
}
// gỗ trôi dạt: khúc gỗ cong bạc màu nằm trên cát, 2 mẩu cành gãy
function driftwood(R) {
  const L = 2.4 + R() * 1.6, b = R() * 0.6, pts = [V(-L / 2, 0.12, 0), V(0, 0.15, b * 0.5), V(L / 2, 0.1, b)];
  const parts = [trunkGeo(pts, { r0: 0.17, r1: 0.08, n: 6, ring: 0.6, color: 0xb5aa96, dark: 0.93, swell: 0.15 })];
  for (let k = 0; k < 2; k++) { const x = -L / 4 + k * L / 3, z = b * (0.2 + k * 0.3), s = k ? 1 : -1; parts.push(trunkGeo([V(x, 0.15, z), V(x + 0.3, 0.3, z + s * 0.35), V(x + 0.45, 0.4, z + s * 0.7)], { r0: 0.06, r1: 0.03, n: 4, ring: 0.5, color: 0xa89c88, swell: 0 })); }
  return mergeGeos(parts);
}

// VẬT LIỆU CỌ dùng chung (1 bộ cho cả trang): { solid, lite, card, cardDepth, uT } - mỗi khung uT.value += dt (tàu lá đung đưa)
let PM = null;
export function palmMats() {
  if (PM) return PM;
  const tex = leafCardTexture("palm"), uT = { value: 0 };
  const mat = treeSkin(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { bark: 1.3, leaf: 1.5 });
  const matLite = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const matCard = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide });
  matCard.onBeforeCompile = (sh) => {                                      // tàu lá đung đưa (ra ngọn mạnh, mỗi cây lệch nhịp); 2 mặt sáng như nhau
    sh.uniforms.uT = uT;
    sh.vertexShader = "attribute float aSway;\nuniform float uT;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      #else
        float ph = 0.0;
      #endif
      transformed += aSway * vec3(sin(uT * 1.6 + ph + position.x * 0.5) * 0.14, sin(uT * 2.4 + ph * 1.3 + position.z) * 0.18, cos(uT * 1.3 + ph + position.z * 0.5) * 0.14);`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
  };
  matCard.customProgramCacheKey = () => "palm-card";
  const cardDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
  return (PM = { solid: mat, lite: matLite, card: matCard, cardDepth, uT });
}
// 1 KIỂU CỌ để map khác tự rải hàng loạt (InstancedMesh): { near, cards, mid, midCards, lite, trunk, mats }
//   import { palmKit } from "./lib3d/palms.js";  const P = palmKit({ kind: "coconut", seed: 3 });
//   gần: near (thân, mats.solid) + cards (tàu lá, mats.card, bóng mats.cardDepth) · giữa: mid + midCards · xa: lite (mats.lite)
const PALM_KINDS = { coconut, date: datePalm, clump: clumpPalm, fan: fanPalm, areca: arecaPalm };
export function palmKit({ kind = "coconut", seed = 7 } = {}) {
  const R = rng(seed);
  return { ...withMid(() => PALM_KINDS[kind](R)), mats: palmMats() };
}

export function beachPalms({ heightAt, slopeAt = () => 0, shoreX, area, avoid = () => false, rocky = () => 0, palms = 600, stars = 450, shells = 800, stones = 350, drift = 90, seed = 41, queue = null, onTree = () => {} } = {}) {
  const R = rng(seed), N = makeNoise(seed + 3), [x0, x1, z0, z1] = area, spots = [], group = new THREE.Group();
  const { solid: mat, lite: matLite, card: matCard, cardDepth, uT } = palmMats();
  const mats = { solid: mat, lite: matLite, card: matCard, cardDepth };

  const KINDS = { dua0: coconut, dua1: coconut, dua2: coconut, chala: datePalm, cobui: clumpPalm, cothap: fanPalm, cau0: arecaPalm, cau1: arecaPalm };
  for (const k in KINDS) KINDS[k] = withMid(() => KINDS[k](R));
  const field = chunkField({ kinds: KINDS, mats, chunk: 120, nearR: 80, midR: 170, queue, onTree, name: "beach-palms" });
  const STARS = [
    { rOut: 0.2, rIn: 0.07, h: 0.05, color: 0xd9682e },                   // cam
    { rOut: 0.22, rIn: 0.045, h: 0.035, color: 0xb3352a },                // đỏ cánh mảnh
    { rOut: 0.18, rIn: 0.08, h: 0.05, color: 0x7a3f7e },                  // tím
    { rOut: 0.16, rIn: 0.11, h: 0.07, color: 0xc98a3a },                  // sao gối (béo)
    { arms: 9, rOut: 0.22, rIn: 0.1, h: 0.05, color: 0xd4584a },          // sao mặt trời 9 cánh
  ];
  const LIT = { conch: { near: conch(R), small: true, sink: 0 }, scallop: { near: scallop(R), small: true, sink: 0 }, pebble: { near: pebbles(R), small: true, sink: 0.03 }, drift0: { near: driftwood(R), sink: 0.05 }, drift1: { near: driftwood(R), sink: 0.05 } };
  STARS.forEach((s, i) => { LIT[`star${i}`] = { near: starfish(s), small: true, sink: 0 }; });
  const litter = chunkField({ kinds: LIT, mats, chunk: 120, nearR: 110, queue, name: "beach-litter" });
  group.add(field.group, litter.group);

  const G = new Map(), gk = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  const near = (x, z) => {
    let d = Infinity;
    for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) for (const [sx, sz, sr] of G.get(`${Math.floor(x / 6) + i},${Math.floor(z / 6) + k}`) ?? []) d = Math.min(d, Math.hypot(x - sx, z - sz) - sr);
    return d;
  };
  const addSpot = (x, z, r, block = true) => { if (block) spots.push([x, z, r]); const key = gk(x, z); if (!G.has(key)) G.set(key, []); G.get(key).push([x, z, r]); };
  const ok = (x, z) => x > x0 && x < x1 && z > z0 && z < z1 && !avoid(x, z) && slopeAt(x, z) < 0.4;
  const rnd = () => [x0 + R() * (x1 - x0), z0 + R() * (z1 - z0)];

  // cọ: thành lùm (nhiễu) xen bãi trống; sát nước toàn dừa ngả ra biển, vào trong lẫn chà là, cau, cọ bụi, cọ lùn
  const SP = { dua: 5.5, chala: 6, cau: 3.5, cobui: 4, cothap: 2.6 };
  for (let i = 0, n = 0; i < palms * 14 && n < palms; i++) {
    const [x, z] = rnd(), d = shoreX(z) - x;
    if (d < 14 || !ok(x, z)) continue;
    const grove = THREE.MathUtils.smoothstep(N.fbm(x / 60, z / 60, 3), -0.35, 0.25);
    if (R() > 0.2 + 0.8 * grove) continue;
    const back = THREE.MathUtils.smoothstep(d, 50, 160), r = R();
    const kind = r < 0.7 - 0.4 * back ? "dua" : ["chala", "cau", "cobui", "cothap"][Math.floor(R() * 4)];
    const s = kind === "dua" ? 0.9 + R() * 0.25 : kind === "cau" ? 0.9 + R() * 0.2 : 0.8 + R() * 0.45;
    if (near(x, z) < SP[kind] * s) continue;
    n++;
    const k = kind === "dua" ? `dua${Math.floor(R() * 3)}` : kind === "cau" ? `cau${Math.floor(R() * 2)}` : kind;
    field.put(k, { x, y: heightAt(x, z), z, s, ry: kind === "dua" ? (R() - 0.5) * 1.6 : R() * 6.28 });   // dừa: quay quanh 0 -> ngả về +x (ra biển)
    addSpot(x, z, kind === "cothap" ? 0.9 : kind === "cobui" ? 0.7 : 0.45 * s);
  }
  // đồ trên cát: sao biển, ốc, sò dạt sát mép nước (cát ướt); gỗ trôi theo vệt nước triều; đá cuội rải, dày gần mũi đá
  const scatter = (count, fn) => { for (let i = 0, n = 0; i < count * 10 && n < count; i++) { const [x, z] = rnd(), d = shoreX(z) - x; if (d < 0.5 || !ok(x, z)) continue; const k = fn(x, z, d); if (!k) continue; n++; litter.put(k, { x, y: heightAt(x, z), z, s: k.startsWith("drift") ? 0.8 + R() * 0.5 : k === "pebble" ? 1 + R() * 0.8 : 1.4 + R() * 0.8, ry: R() * 6.28 }); } };
  scatter(stars, (x, z, d) => (d < 14 || R() < 0.12) && near(x, z) > 0.5 && `star${Math.floor(R() * STARS.length)}`);
  scatter(shells, (x, z, d) => (d < 30 || R() < 0.15) && near(x, z) > 0.3 && (R() < 0.5 ? "conch" : "scallop"));
  scatter(stones, (x, z, d) => d > 3 && R() < 0.25 + 0.75 * rocky(x, z) && near(x, z) > 0.8 && "pebble");
  scatter(drift, (x, z, d) => d > 10 && d < 48 && near(x, z) > 3 && (addSpot(x, z, 1.5, false), `drift${Math.floor(R() * 2)}`));

  field.start(); litter.start();
  function update(at, dt = 0.016) { uT.value += dt; field.update(at, dt); litter.update(at, dt); }
  return { group, spots, near, update, materials: [mat, matLite, matCard] };
}
