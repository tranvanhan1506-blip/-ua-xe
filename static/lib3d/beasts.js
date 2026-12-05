// Thú hoang "giống thật" dựng bằng anatomy.js: bộ xương + khối cơ hoà thành 1 lớp da liền, da cử động theo xương.
//   quadruped(spec) -> { g, update(dt, t, ud), gait }   (dùng trong WILDLIFE của wildlife.js, gọi qua makeAnimal)
// Quy ước: mét, đầu hướng +x, chân chạm đất y = 0, bên phải +z.
//
// spec (số đo chính, đơn vị mét):
//   len: khoảng cách khớp vai - khớp hông; h: cao tới u vai; hipH: cao tới mông
//   chest / belly / hips: [bán kính đứng, bán kính ngang]
//   neck: { len, angle (độ ngóc lên, radian), r0, r1 }
//   head: { len, r, w, muzzle: [dài, cao, ngang], drop (cúi xuống), jaw }
//   legs: { f: [vai, khuỷu, cổ chân, bàn], h: [đùi, gối, khuỷu sau, bàn], hock: độ cao khuỷu sau / chiều cao hông, foot: "paw" | "hoof" | "pad", cloven: móng chẻ đôi, nails: [số móng chân trước, sau] (chân cột) }
//   tail: { len, r0, r1, droop, curl, tuft: [bán kính], bushy, back, up (dời gốc đuôi) }
//   ears: { len, w, kind: "round" | "point" | "big", tilt }
//   colors: { base, back, belly, nose, hoof, earIn, muzzle }, pattern(p, n, tag, t, prim, spec) -> [màu, độ đậm 0..1] | null (spec: thông số đang dựng - bản sao tuổi / giống)
//   eye: { r, iris, lashes, lid (màu mí), snap (gắn đúng mặt da), socket (khoét hốc mắt, nhãn cầu lọt vào trong) }, graze: true (đứng yên hay cúi ăn cỏ), extras(add, P) -> sừng, ngà, bờm...
//   cell: độ mịn da (m); fur: lông sợi (xem addFur); animate(bones, dt, t, ud, st): động tác riêng của loài
//   wrinkle: da nhăn (xem wrinkleMaterial): { crack: tỉ lệ ô nứt (1/m), bump: độ sâu, ext(p, n, tag, t, prim) -> [độ nứt 0..1, độ gấp nếp 0..1, pha nếp gấp] }
//   skinBone(p, prim) -> tên xương | null: bắt da ở p theo hẳn 1 xương (vd: dưới khe miệng theo hàm để há miệng không kéo rách da)
import { THREE } from "./core.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildCreature, fbm3, worley3, noise3, skinField } from "./anatomy.js";

export const C = (h) => new THREE.Color(h);
export const mixc = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const mats = new Map();
export const pmat = (color, rough = 0.5, metal = 0) => { const k = `${color}|${rough}|${metal}`; if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })); return mats.get(k); };

// ---------- Mắt: nhãn cầu, tròng, con ngươi (tròn / dọc), đốm sáng, mí mắt chớp ----------
function makeEye(r, iris, lidColor, slit = false, lashes = false, pupil = 0.42) {
  const e = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), pmat(0x1e1a16, 0.15));
  e.add(ball);
  // tròng: chỏm cầu phủ nửa trước nhãn cầu, nhô hẳn ra ngoài nhãn cầu (không chồng mặt -> không lấm tấm); con ngươi, đốm sáng nằm trước tròng
  const ir = new THREE.Mesh(new THREE.SphereGeometry(r * 0.98, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), pmat(iris, 0.2));
  ir.rotation.z = -Math.PI / 2; ir.position.x = r * 0.06; e.add(ir);
  const pr = r * (slit ? 0.5 : pupil);
  const pu = new THREE.Mesh(new THREE.SphereGeometry(pr, 12, 8), pmat(0x050505, 0.1));
  pu.position.x = r * 1.06 - pr * 0.4; pu.scale.set(0.4, slit ? 1.2 : 1, slit ? 0.35 : 1); e.add(pu);
  const hl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.14, 6, 5), pmat(0xffffff, 0.05));
  hl.position.set(r * 1.0, r * 0.35, r * 0.22); e.add(hl);
  const lid = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), pmat(lidColor, 0.8));
  lid.rotation.z = -0.25; lid.scale.y = 0.35; e.add(lid);
  if (lashes) {                                            // lông mi: hàng sợi mảnh dọc mép mí trên, cong ra trước - chớp theo mí
    const lm = pmat(0x14100c, 0.6);
    for (let i = 0; i < 9; i++) {
      const a = -0.9 + (i / 8) * 1.8, l = new THREE.Mesh(new THREE.ConeGeometry(r * 0.05, r * 0.55, 3), lm);
      l.position.set(Math.cos(a) * r * 1.1, r * 0.08, Math.sin(a) * r * 1.1);
      l.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 1.25);
      lid.add(l);
    }
  }
  e.userData.lid = lid;
  return e;
}

// Điểm trên da gần `at` nhất (cùng bên sd của thân), lùi vào trong da `sink` m - để gắn mắt...
function snapToSkin(mesh, at, sd, sink) {
  const P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal;
  let best = -1, bd = Infinity;
  for (let i = 0; i < P.count; i++) {
    if (P.getZ(i) * sd <= 0) continue;
    const d = (P.getX(i) - at[0]) ** 2 + (P.getY(i) - at[1]) ** 2 + (P.getZ(i) - at[2]) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return at;
  return [P.getX(best) - N.getX(best) * sink, P.getY(best) - N.getY(best) * sink, P.getZ(best) - N.getZ(best) * sink];
}

// ---------- Miệng dùng chung ----------
// Điểm p (pháp tuyến n) có nằm trong lòng khe miệng không (để tô màu lòng miệng / không mọc lông)
export function inMouth(M, p, n) {
  if (!M || Math.abs(p[2]) > M.w || (n && Math.abs(n[0] * M.m[0] + n[1] * M.m[1]) < 0.55)) return false;
  const ax = M.B[0] - M.A[0], ay = M.B[1] - M.A[1], t = Math.max(0, Math.min(1, ((p[0] - M.A[0]) * ax + (p[1] - M.A[1]) * ay) / (ax * ax + ay * ay)));
  return Math.hypot(p[0] - M.A[0] - ax * t, p[1] - M.A[1] - ay * t) < M.r;
}
// Da ở p theo xương nào: dưới khe miệng (trong độ sâu hàm) -> hàm; phần của hàm nhô lên trên khe -> đầu
function mouthBone(M, p, prim) {
  if (!M || !["head", "jaw", "neck", "neck2"].includes(prim.bone) || prim.tag === "ear" || Math.abs(p[2]) > M.w * 1.3) return null;   // cổ to ôm cằm (hổ, gấu): da cằm vẫn theo hàm
  const ax = M.B[0] - M.A[0], ay = M.B[1] - M.A[1], t = ((p[0] - M.A[0]) * ax + (p[1] - M.A[1]) * ay) / (ax * ax + ay * ay);
  if (t < -0.12 || t > 1.05 || (prim.bone.startsWith("neck") && t < 0.35)) return null;   // da cổ chỉ theo hàm ở phần cằm (không kéo cổ / họng)
  const sv = (p[0] - M.A[0]) * M.m[0] + (p[1] - M.A[1]) * M.m[1];
  if (sv < 0 && sv > -M.depth) return "jaw";
  return sv >= 0 && prim.bone === "jaw" ? "head" : null;
}
// Răng theo kiểu ăn: "carn" (răng cửa nhỏ, nanh dài, răng hàm nhọn), "herb" (răng cửa dưới chìa ra, răng hàm bằng), "omni" (nanh ngắn)
function mouthTeeth(o, M, hd, MO) {
  const mh = hd.muzzle[1], mw = hd.muzzle[2], kind = MO.teeth, len = M.x1 - M.x0, up = [], lo = [];
  const at = (u, side, dy) => [M.x0 + len * u, M.y + dy, side * mw * 0.78 * (1 - 0.55 * u ** 3)];
  const g = M.gap, r0 = mh * 0.075 * (MO.toothScale ?? (kind === "herb" ? 0.6 : 1));
  if (kind === "herb") {                                     // thú ăn cỏ: răng cửa dưới chìa ra trước, răng hàm phẳng
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) / 2.5, p = at(0.97 - Math.abs(z) * 0.05, z, 0);
      lo.push({ at: [p[0] - len * 0.02, M.y - g * 0.5, z * mw * 0.3], dir: [1, 0.7, z * 0.3], len: g * 2, r: r0 * 0.75 });
    }
    [-1, 1].forEach((sd) => { for (let i = 0; i < 4; i++) {
      const u = 0.14 + i * 0.12, tl = Math.min(g * 1.2, mh * 0.22);
      up.push({ at: at(u, sd, g * 0.45), dir: [0, -1, 0], len: tl, r: r0 * 1.4 });
      lo.push({ at: at(u + 0.05, sd * 0.95, -g * 0.45), dir: [0, 1, 0], len: tl, r: r0 * 1.4 });
    } });
  } else {
    // thú ăn thịt / ăn tạp: 6 răng cửa nhỏ lùi sau môi, nanh dài nhọn (nanh dưới đứng trước nanh trên), hàng răng hàm liền
    // to dần vào trong, răng xé thịt (carnassial) to nhất; ăn tạp (gấu) răng hàm thấp, tù
    const carn = kind === "carn", cl = mh * (carn ? 0.55 : 0.42) * (MO.fang ?? 1);
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) / 2.5, u = 0.9 - z * z * 0.035, x = M.x0 + len * u, zz = z * mw * 0.42;
      up.push({ at: [x, M.y + g * 0.45, zz], dir: [0.05, -1, 0], len: g * 1.1 + mh * 0.05, r: r0 * 0.6, tip: 0.6 });
      lo.push({ at: [x - len * 0.12, M.y - g * 0.45, zz * 0.85], dir: [0.05, 1, 0], len: g * 1.1 + mh * 0.05, r: r0 * 0.55, tip: 0.6 });   // hàm dưới ngắn hơn hàm trên: lùi vào
    }
    [-1, 1].forEach((sd) => {
      up.push({ at: at(0.8, sd * 0.97, g * 0.5), dir: [0.04, -1, -sd * 0.06], len: cl, r: r0 * 1.7, tip: 0.12 });            // nanh trên
      lo.push({ at: at(0.74, sd * 0.86, -g * 0.5), dir: [0.06, 1, sd * 0.06], len: cl * 0.85, r: r0 * 1.5, tip: 0.12 });    // nanh dưới (khít trước nanh trên)
      const n = 6;
      for (let i = 0; i < n; i++) {                          // răng hàm: liền nhau, to dần vào trong
        const u = 0.7 - i * 0.1, big = carn && i === 3 ? 1.5 : 1, k = 0.7 + i * 0.08;
        const h = Math.min(g * 1.4, mh * 0.26) * k * big * (carn ? 1 : 0.75), r = r0 * (1.25 + i * 0.12) * (carn ? 1 : 1.25);
        up.push({ at: at(u, sd * 0.98, g * 0.5), dir: [0, -1, 0], len: h, r, tip: carn ? 0.35 : 0.75, flat: 1.6 });
        lo.push({ at: at(u + 0.03, sd * 0.93, -g * 0.5), dir: [0, 1, 0], len: h * 0.9, r: r * 0.95, tip: carn ? 0.35 : 0.75, flat: 1.6 });
      }
    });
  }
  return [teeth(o, up, { bone: "head", color: MO.toothColor }), teeth(o, lo, { bone: "jaw", color: MO.toothColor })];
}

// ---------- Da nhăn (voi, tê giác, hà mã...): vẽ bằng shader, không thêm tam giác ----------
// Vết nứt nẻ đan chéo (ô Voronoi 2 cỡ, theo vị trí da lúc đứng yên nên dính theo da khi cử động) + nếp gấp vòng (vòi, chân)
// Mỗi đỉnh da có thuộc tính ext = [độ nứt, độ gấp nếp, pha nếp] (từ W.ext); chỗ trũng tối màu hơn, pháp tuyến lồi lõm theo vết nhăn.
const wrinkleMats = new Map();
function wrinkleMaterial(base, W) {
  const key = base.uuid + JSON.stringify([W.crack, W.bump]);
  if (wrinkleMats.has(key)) return wrinkleMats.get(key);
  const m = base.clone();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCrack = { value: W.crack ?? 16 };
    sh.uniforms.uBump = { value: W.bump ?? 1.2 };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 ext;\nvarying vec3 vExt;\nvarying vec3 vRest;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvExt = ext;\nvRest = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vExt;
varying vec3 vRest;
uniform float uCrack, uBump;
float skinHgt;
vec3 wHash(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
float wCells(vec3 p) {                         // khoảng cách tới đường biên giữa 2 ô gần nhất (0 = ngay trên vết nứt)
  vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z)), r = g + wHash(i + g) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(d2) - sqrt(d1);
}
vec3 wPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 vSigmaX = normalize(dFdx(surf_pos)), vSigmaY = normalize(dFdy(surf_pos)), vN = surf_norm;
  vec3 R1 = cross(vSigmaY, vN), R2 = cross(vN, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDir;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
{
  // ở xa (ô nứt nhỏ hơn vài điểm ảnh) thì mờ dần vết nhăn -> không nhiễu lấm tấm
  float fw1 = length(fwidth(vRest * uCrack)), fw2 = fw1 * 2.6, fwf = fwidth(vExt.z);
  float k1 = 1.0 - smoothstep(0.06, 0.22, fw1), k2 = 1.0 - smoothstep(0.06, 0.22, fw2), kf = 1.0 - smoothstep(0.08, 0.3, fwf);
  vec3 fwv = fwidth(vRest * uCrack); fw1 = max(fw1, 2.0 * max(fwv.x, max(fwv.y, fwv.z)));   // nhìn nghiêng: theo chiều bị nén mạnh nhất
  k1 = 1.0 - smoothstep(0.06, 0.22, fw1); k2 = 1.0 - smoothstep(0.06, 0.22, fw1 * 2.6);
  float c1 = mix(1.0, smoothstep(0.0, 0.14, wCells(vRest * uCrack)), k1);
  float c2 = mix(1.0, smoothstep(0.0, 0.12, wCells(vRest * uCrack * 2.6 + 7.0)), k2);
  float fold = mix(1.0, smoothstep(0.0, 0.45, 0.5 + 0.5 * cos(vExt.z * 6.2832)), kf);
  skinHgt = mix(1.0, c1 * (0.55 + 0.45 * c2), clamp(vExt.x, 0.0, 1.0)) * mix(1.0, fold, clamp(vExt.y, 0.0, 1.0));
  diffuseColor.rgb *= mix(0.68, 1.0, skinHgt);
}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
normal = wPerturb(-vViewPosition, normal, clamp(vec2(dFdx(skinHgt), dFdy(skinHgt)) * uBump, -0.35, 0.35), faceDirection);   // giới hạn: nhìn nghiêng không lật pháp tuyến`);
  };
  m.customProgramCacheKey = () => "wrinkle-skin";
  wrinkleMats.set(key, m);
  return m;
}

// ---------- Màu lông chung: lưng sẫm, bụng sáng, mõm / tai / móng riêng, sợi lông lấm tấm ----------
function furColor(spec) {
  const c = spec.colors;
  const base = C(c.base), back = C(c.back ?? c.base), belly = C(c.belly ?? c.base), nose = C(c.nose ?? 0x2a2220);
  const hoof = C(c.hoof ?? 0x2b2622), earIn = C(c.earIn ?? c.belly ?? c.base), muzzle = c.muzzle != null ? C(c.muzzle) : null;
  const legs = c.legs != null ? C(c.legs) : null, tuft = C(c.tuft ?? c.back ?? c.base), mane = C(c.mane ?? c.back ?? c.base);
  const tongue = C(spec.mouth?.tongue ?? 0xb06868), inside = C(spec.mouth?.inside ?? 0x5a2828);
  return (p, n, tag, t, prim) => {
    let col = base.clone();
    if (tag === "tongue") return tongue.toArray();
    if (spec._mouth && inMouth(spec._mouth, p, n) && tag !== "nose") return inside.toArray();
    if (tag === "nose") return nose.toArray();
    if (tag === "hoof" || tag === "claw") return hoof.toArray();
    if (tag === "tuft") col = tuft.clone();
    else if (tag === "mane") col = mixc(mane, mane.clone().multiplyScalar(0.7), fbm3(p[0] * 30, p[1] * 30, p[2] * 30));
    else {
      col = mixc(col, back, sstep(0.25, 0.9, n[1]) * (tag.startsWith("leg") ? 0.3 : 1));
      col = mixc(col, belly, sstep(-0.15, -0.7, n[1]) * (tag.startsWith("leg") ? 0.6 : 1));
      if (tag === "ear" && n[0] > 0.2) col = mixc(col, earIn, sstep(0.2, 0.7, n[0]));
      if (muzzle && (tag === "muzzle" || tag === "jaw")) col = mixc(col, muzzle, 0.85);
      if (legs && tag.startsWith("leg")) col = mixc(col, legs, sstep(0.25, 0.75, t) * 0.9 + (tag.endsWith("foot") ? 0.3 : 0));
      if (spec.pattern) { const r = spec.pattern(p, n, tag, t, prim, spec); if (r) col = mixc(col, C(r[0]), r[1]); }
    }
    // lấm tấm sợi lông
    const f = 0.9 + 0.2 * noise3(p[0] * 90, p[1] * 90, p[2] * 90) + 0.08 * (fbm3(p[0] * 12, p[1] * 12, p[2] * 12) - 0.5);
    return [col.r * f, col.g * f, col.b * f];
  };
}

// ---------- Bộ khung 4 chân ----------
export function quadruped(spec, rand = Math.random) {
  const L = spec.len, h = spec.h, hipH = spec.hipH ?? h * 0.97;
  const [cd, cw] = spec.chest, [hd, hw] = spec.hips, [bd, bw] = spec.belly ?? [(cd + hd) / 2, (cw + hw) / 2];
  const spread = spec.spread ?? Math.min(cw, hw) * 0.72;
  const bones = [], prims = [];
  const B = (name, parent, at) => { bones.push({ name, parent, at }); return at; };
  const P = (o) => { prims.push({ k: 0.04 * h, ...o }); };

  // Cột sống
  const hipsJ = B("hips", null, [-L * 0.45, hipH - hd * 0.75, 0]);
  const spineJ = B("spine", "hips", [0, (h + hipH) / 2 - (cd + hd) / 2 * 0.8, 0]);
  const chestJ = B("chest", "spine", [L * 0.36, h - cd * 0.8, 0]);
  P({ bone: "chest", c: [L * 0.3, h - cd, 0], r: [L * 0.36 + cd * 0.25, cd, cw], k: 0.08 * h, tag: "body" });                 // lồng ngực
  P({ bone: "spine", c: [-L * 0.03, (h - cd + hipH - hd) / 2 - (bd - (cd + hd) / 2) * 0.4, 0], r: [L * 0.38, bd, bw], k: 0.1 * h, tag: "body" });   // bụng
  P({ bone: "hips", c: [-L * 0.38, hipH - hd, 0], r: [L * 0.24 + hd * 0.3, hd, hw], k: 0.08 * h, tag: "body" });            // mông
  P({ bone: "chest", c: [L * 0.38, h - cd * 0.35, 0], r: [L * 0.16, cd * 0.42, cw * 0.55], k: 0.06 * h, tag: "body" });    // u vai
  P({ bone: "chest", c: [L * 0.42, h - cd * 1.55, 0], r: [L * 0.2, cd * 0.4, cw * 0.62], k: 0.08 * h, tag: "body" });        // ức (ngực dưới nhô ra trước)

  // Cổ + đầu
  const nk = spec.neck, hdS = spec.head;
  const neckBase = B("neck", "chest", [L * 0.5 + cd * 0.15, h - cd * 0.55, 0]);
  const dir = [Math.cos(nk.angle), Math.sin(nk.angle), 0];
  const neckMid = B("neck2", "neck", add3(neckBase, dir.map((v) => v * nk.len * 0.5)));
  const headJ = B("head", "neck2", add3(neckBase, dir.map((v) => v * nk.len)));
  P({ bone: "neck", a: lerp3(neckBase, neckMid, -0.25), b: neckMid, ra: nk.r0, rb: (nk.r0 + nk.r1) / 2, k: 0.07 * h, tag: "neck" });
  P({ bone: "neck2", a: neckMid, b: headJ, ra: (nk.r0 + nk.r1) / 2, rb: nk.r1, k: 0.05 * h, tag: "neck" });
  // điểm trong "không gian đầu" (x ra trước theo mõm, cúi xuống góc drop)
  const drop = hdS.drop ?? 0.35, cs = Math.cos(-drop), sn = Math.sin(-drop);
  const H = (x, y, z = 0) => [headJ[0] + x * cs - y * sn, headJ[1] + x * sn + y * cs, headJ[2] + z];
  const [ml, mh, mw] = hdS.muzzle;
  const rz = drop >= 0.5 ? -drop : undefined;                     // đầu cúi nhiều (ngựa, bò, nai...): sọ, mõm, hàm xoay theo góc cúi (không nằm ngang lệch khỏi hàm)
  P({ bone: "head", c: H(hdS.len * 0.1, hdS.r * 0.2), r: [hdS.len * 0.42, hdS.r, hdS.w], rotZ: rz, k: 0.04 * h, tag: "head" });           // sọ
  P({ bone: "head", c: H(hdS.len * 0.38 + ml * 0.45, -hdS.r * 0.15), r: [ml * 0.6, mh, mw], rotZ: rz, k: 0.05 * h, tag: "muzzle" });      // mõm
  P({ bone: "head", c: H(hdS.len * 0.28 + ml * 0.3, -hdS.r * 0.55), r: [ml * 0.55, mh * (hdS.jaw ?? 0.6), mw * 0.85], rotZ: rz, k: 0.04 * h, tag: "jaw" });   // hàm dưới
  [-1, 1].forEach((sd) => P({ bone: "head", c: H(hdS.len * 0.12, -hdS.r * 0.2, sd * hdS.w * 0.6), r: [hdS.len * 0.22, hdS.r * 0.55, hdS.w * 0.42], rotZ: rz, k: 0.03 * h, tag: "head" }));   // má
  const noseP = H(hdS.len * 0.38 + ml * 1.02, -hdS.r * 0.1);
  const nz = hdS.nose ?? 1;
  P({ bone: "head", c: noseP, r: [mh * 0.32 * nz, mh * 0.42 * nz, mw * 0.62 * nz], k: 0.015 * h, tag: "nose" });

  // Tai
  const ears = spec.ears;
  if (ears) [-1, 1].forEach((sd) => {
    const base = H(-hdS.len * 0.1, hdS.r * 0.75, sd * hdS.w * 0.6);
    const name = sd < 0 ? "earL" : "earR";
    B(name, "head", base);
    const tip = add3(base, [-ears.len * 0.25, ears.len * Math.cos(ears.tilt ?? 0.3), sd * ears.len * Math.sin(ears.tilt ?? 0.3)]);
    if (ears.kind === "big") P({ bone: name, c: lerp3(base, tip, 0.5), r: [ears.w * 0.35, ears.len * 0.55, ears.w], k: 0.01 * h, tag: "ear" });
    else P({ bone: name, a: base, b: tip, ra: ears.w, rb: ears.kind === "round" ? ears.w * 0.8 : ears.w * 0.15, k: 0.012 * h, tag: "ear" });
  });

  // Đuôi: chuỗi xương rủ xuống
  const tl = spec.tail;
  if (tl) {
    const n = 5, pts = [];
    let p = [-L * 0.5 - hd * 0.55 - (tl.back ?? 0), hipH - hd * 0.3 + (tl.up ?? 0), 0], ang = Math.PI - (tl.lift ?? 0.4);   // back / up: dời gốc đuôi ra sau / lên trên (mông to)
    for (let i = 0; i <= n; i++) {
      pts.push(p);
      B("tail" + i, i ? "tail" + (i - 1) : "hips", p);
      ang += (tl.droop ?? 0.35) + (tl.curl ?? 0) * (i / n);
      p = add3(p, [Math.cos(ang) * tl.len / n, Math.sin(ang) * tl.len / n, 0]);
    }
    for (let i = 0; i < n; i++) {
      const r0 = tl.r0 + (tl.r1 - tl.r0) * (i / n), r1 = tl.r0 + (tl.r1 - tl.r0) * ((i + 1) / n);
      P({ bone: "tail" + i, a: pts[i], b: pts[i + 1], ra: r0, rb: r1, k: 0.02 * h, tag: "tail", noise: tl.bushy ? [tl.bushy, 18] : undefined });
    }
    if (tl.tuft) P({ bone: "tail" + (n - 1), c: pts[n], r: [tl.tuft * 1.3, tl.tuft, tl.tuft], k: 0.02 * h, tag: "tuft", noise: [tl.tuft * 0.4, 30] });
  }

  // Chân: trước (vai - khuỷu - cổ chân - bàn), sau (hông - gối - khuỷu sau - bàn)
  const lg = spec.legs, foot = lg.foot ?? "paw";
  const legChains = [];
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R";
    // Chân trước
    const fS = B("fU" + s, "chest", [L * 0.42, h - cd * 1.05, sd * spread]);
    const Y = fS[1];
    const fE = B("fL" + s, "fU" + s, [fS[0] - Y * 0.05, Y * (1 - (lg.fUp ?? 0.36)), sd * spread]);
    const fW = B("fF" + s, "fL" + s, [fE[0] + Y * 0.02, Y * (lg.fWrist ?? 0.16), sd * spread]);
    const fT = [fW[0] + (foot === "paw" ? Y * 0.1 : Y * 0.04), lg.f[3], sd * spread];
    P({ bone: "fU" + s, c: [fS[0] + 0.01, fS[1] + cd * 0.3, sd * (cw * 0.62)], r: [lg.f[0] * 1.3, cd * 0.62, lg.f[0] * 0.8], k: 0.06 * h, tag: "body" });   // bả vai
    P({ bone: "fU" + s, a: fS, b: fE, ra: lg.f[0], rb: lg.f[1], k: 0.05 * h, tag: "leg" });
    P({ bone: "fL" + s, a: fE, b: fW, ra: lg.f[1] * 0.92, rb: lg.f[2], k: 0.03 * h, tag: "leg" });
    footPrims("fF" + s, fW, fT, lg.f[2], lg.f[3], sd);
    legChains.push({ u: "fU" + s, l: "fL" + s, f: "fF" + s, front: true, off: sd < 0 ? 0.25 : 0.75 });
    // Chân sau
    const hH = B("hU" + s, "hips", [-L * 0.5, hipH - hd * 1.0, sd * spread]);
    const Yh = hH[1], hock = lg.hock ?? 0.26;
    const hK = B("hL" + s, "hU" + s, [hH[0] + Yh * 0.16, Yh * (1 - 0.4), sd * spread]);
    const hT = B("hF" + s, "hL" + s, [hH[0] - Yh * 0.1, Yh * hock, sd * spread]);
    const hTo = [hT[0] + (foot === "paw" ? Yh * 0.12 : Yh * 0.05), lg.h[3], sd * spread];
    P({ bone: "hU" + s, c: lerp3([hH[0], hH[1] + hd * 0.25, sd * hw * 0.55], [hK[0], hK[1], sd * spread], 0.4), r: [lg.h[0] * 1.35, Yh * 0.26, lg.h[0] * 0.9], k: 0.07 * h, tag: "body" });   // bắp đùi
    P({ bone: "hU" + s, a: hH, b: hK, ra: lg.h[0], rb: lg.h[1], k: 0.05 * h, tag: "leg" });
    P({ bone: "hL" + s, a: hK, b: hT, ra: lg.h[1], rb: lg.h[2], k: 0.03 * h, tag: "leg" });
    footPrims("hF" + s, hT, hTo, lg.h[2], lg.h[3], sd);
    legChains.push({ u: "hU" + s, l: "hL" + s, f: "hF" + s, front: false, off: sd < 0 ? 0 : 0.5 });
  });
  function footPrims(bone, a, toe, r0, r1, sd) {
    if (foot === "paw") {
      P({ bone, a, b: [toe[0], r1 * 1.1, toe[2]], ra: r0, rb: r1 * 0.95, k: 0.02 * h, tag: "legfoot" });
      P({ bone, c: [toe[0] + r1 * 0.3, r1 * 0.8, toe[2]], r: [r1 * 1.45, r1 * 0.8, r1 * 1.15], k: 0.02 * h, tag: "legfoot" });    // bàn chân tròn
      for (let k = -1; k <= 1; k++) P({ bone, c: [toe[0] + r1 * 1.4, r1 * 0.4, toe[2] + k * r1 * 0.55], r: [r1 * 0.32, r1 * 0.18, r1 * 0.18], k: 0, tag: "claw" });
    } else if (foot === "hoof") {
      P({ bone, a, b: [toe[0], r1 * 2.2, toe[2]], ra: r0, rb: r1 * 0.9, k: 0.015 * h, tag: "legfoot" });
      P({ bone, a: [toe[0], r1 * 2.0, toe[2]], b: [toe[0] + r1 * 0.25, r1 * 0.55, toe[2]], ra: r1 * 0.95, rb: r1 * 1.12, k: 0.004 * h, tag: "hoof" });
      if (lg.cloven) {                                     // móng chẻ đôi (khe giữa 2 ngón) + 2 móng phụ nhỏ phía sau
        P({ bone, c: [toe[0] + r1 * 0.75, r1 * 0.9, toe[2]], r: [r1 * 0.85, r1 * 1.2, r1 * 0.09], sub: true });
        [-1, 1].forEach((k) => P({ bone, c: [toe[0] - r1 * 0.95, r1 * 2.3, toe[2] + k * r1 * 0.5], r: [r1 * 0.32, r1 * 0.3, r1 * 0.26], k: 0.002 * h, tag: "hoof" }));
      }
    } else {                                               // pad: chân cột (voi, hà mã, tê giác)
      P({ bone, a, b: [toe[0], r1 * 0.6, toe[2]], ra: r0, rb: r1, k: 0.02 * h, tag: "legfoot" });
      if (lg.nails) {                                      // móng xếp vòng cung quanh mép trước bàn chân (voi: trước 5, sau 4)
        const nn = lg.nails[bone[0] === "f" ? 0 : 1];
        for (let k = 0; k < nn; k++) { const a = (k / (nn - 1) - 0.5) * 1.9; P({ bone, c: [toe[0] + Math.cos(a) * r1 * 0.92, r1 * 0.28, toe[2] + Math.sin(a) * r1 * 0.92], r: [r1 * 0.2, r1 * 0.17, r1 * 0.21], k: 0.004 * h, tag: "claw" }); }
      } else for (let k = -1; k <= 1; k++) P({ bone, c: [toe[0] + r1 * 0.85, r1 * 0.35, toe[2] + k * r1 * 0.5], r: [r1 * 0.22, r1 * 0.2, r1 * 0.22], k: 0, tag: "claw" });
    }
  }

  // Phần riêng của loài (bờm, sừng...): thêm khối cơ hoặc vật gắn vào xương sau khi dựng
  if (spec.prims) spec.prims({ P, H, B, L, h, hipH, cd, cw, hd, hw, headJ, neckBase, neckMid, spec, prims });

  // Miệng (spec.mouth): xương hàm khớp ở góc miệng, khe miệng khoét dày >= 2 ô lưới (môi trên / dưới tách gọn), lưỡi, lòng miệng;
  // mõm trên theo hẳn đầu, hàm dưới theo hẳn hàm (prim.rigid) -> há miệng không kéo rách da
  const TXS = TEX_ON && spec.texture ? { cellK: 1.4, furK: 0.4, ...spec.texture } : null;   // da dán ảnh: chi tiết nằm trong ảnh -> lưới thưa hơn, ít sợi lông hơn
  const MO = spec.mouth, cellV = (spec.cell ?? (MO ? Math.max(0.006, Math.min(Math.max(0.012, h * 0.022), hdS.muzzle[1] * 0.3)) : Math.max(0.012, h * 0.022))) * (TXS?.cellK ?? 1);   // có miệng: lưới đủ mịn so với mõm
  if (MO) {
    const dr = hdS.drop ?? 0.35, [ml, mh, mw] = hdS.muzzle;
    const herb = MO.teeth === "herb";                                                    // thú ăn cỏ: khoé miệng ở giữa mõm, há ít, răng nhỏ
    const x0 = MO.x0 ?? hdS.len * (herb ? 0.3 : 0.08), x1 = MO.x1 ?? hdS.len * 0.38 + ml * 1.02, y = MO.y ?? -hdS.r * 0.15 - mh * 0.5;
    const gap = Math.max(MO.gap ?? 0, cellV * 1.1), len = x1 - x0;
    B("jaw", "head", H(x0 - len * 0.12, y - mh * 0.15));
    prims.forEach((q) => {
      if (q.bone === "head" && (q.tag === "muzzle" || q.tag === "nose")) q.rigid = true;
      if (q.bone === "head" && q.tag === "jaw") { q.bone = "jaw"; q.rigid = true; q.c = q.c && H(hdS.len * 0.28 + ml * 0.3, y - mh * 0.45); }
    });
    P({ bone: "jaw", a: H(x0, y - mh * 0.45), b: H(x1 - len * 0.04, y - mh * 0.3), ra: mh * (MO.chin ?? (herb ? 0.42 : 0.55)), rb: mh * 0.32, k: 0.03 * h, tag: "jaw", rigid: true });   // hàm dưới
    P({ bone: "jaw", c: H(x0 + len * 0.5, y - gap * 0.9), r: [len * 0.42, gap * 0.6, mw * 0.55], rotZ: -dr, k: 0.004 * h, tag: "tongue", rigid: true });          // lưỡi
    P({ bone: "head", c: H(x0 + len * 0.58, y), r: [len * 0.62, gap, mw * 2.6], rotZ: -dr, sub: true });                                                        // khe miệng
    spec._mouth = { A: H(x0, y), B: H(x1 + len * 0.08, y), m: [Math.sin(dr), Math.cos(dr), 0], w: mw * 1.7, r: gap * 1.6, depth: MO.depth ?? mh * 1.6 + hdS.r * 0.3, y, x0, x1, gap, dr, close: MO.close ?? (gap * 2.1 * (MO.closeK ?? (MO.teeth && MO.teeth !== "herb" ? 1.4 : 1))) / len };   // closeK: khép chặt hơn (môi kín, không lộ lợi)   // close: góc khép hàm cho kín khe lúc ngậm
  }

  // Hốc mắt (eye.socket): tìm điểm mặt da theo hướng mắt (đi từ giữa đầu ra ngoài), khoét hốc tròn, nhãn cầu nằm lọt trong hốc
  const eyeR = spec.eye?.r ?? hdS.r * 0.18;
  spec._eyeR = eyeR;
  const eyeAt = [-1, 1].map((sd) => H(hdS.len * (spec.eye?.x ?? 0.32), hdS.r * (spec.eye?.y ?? 0.35), sd * hdS.w * (spec.eye?.z ?? 0.78)));
  if (spec.eye?.socket) {
    spec._eyeS = [];
    [-1, 1].forEach((sd, i) => {
      const a = spec.eye?.side ?? 0.5, look = H(Math.cos(a), 0, sd * Math.sin(a)), o = H(0, 0, 0);
      const dir = new THREE.Vector3(look[0] - o[0], look[1] - o[1], look[2] - o[2]).multiplyScalar(spec.eye?.fwd ?? 0.4).add(new THREE.Vector3(0, 0, sd)).normalize();   // fwd: mắt nhìn ra trước nhiều (họ mèo) / ra 2 bên (thú ăn cỏ)
      const p = new THREE.Vector3(eyeAt[i][0], eyeAt[i][1], 0);
      for (let k = 0; k < 200 && skinField(prims, [p.x, p.y, p.z]) < 0; k++) p.addScaledVector(dir, 0.002);
      const rs = eyeR * 1.15, c = p.clone().addScaledVector(dir, -eyeR * 0.2);
      P({ bone: "head", c: [c.x, c.y, c.z], r: [rs, rs, rs], sub: true });
      eyeAt[i] = p.clone().addScaledVector(dir, -eyeR * 0.55).toArray();                 // nhãn cầu lấp kín hốc, lồi ra vừa phải
      spec._eyeS.push(p.toArray());
      (spec._eyeDir ??= [])[i] = dir.toArray();
    });
  }

  const salt = JSON.stringify(spec, (k, v) => (typeof v === "function" ? v.toString() : v));   // thông số đổi -> dựng lại
  const fc = furColor(spec), W = spec.wrinkle;
  const color = W ? (p, n, tag, t, prim) => [...fc(p, n, tag, t, prim), ...W.ext(p, n, tag, t, prim)] : fc;
  const { mesh, bones: bn, attach, rest, tags } = buildCreature({ key: spec.key, salt, bones, prims, color, cell: cellV, texture: TXS ? { bump: spec.fur ? FUR_GRAIN : null, ...TXS, cellK: 1 } : null, material: spec.material ?? { sheen: 0.15, rough: 0.9, sheenColor: spec.colors.base }, soft: 0.04 * h, skinBone: spec.skinBone ?? (MO ? (p, prim) => mouthBone(spec._mouth, p, prim) : null) });
  const g = new THREE.Group();
  g.add(mesh);
  if (W) mesh.material = wrinkleMaterial(mesh.material, W);
  if (spec.fur) addFur(g, mesh, tags, TXS ? { ...spec.fur, density: spec.fur.density * TXS.furK, cap: (spec.fur.cap ?? 45000) * TXS.furK, count: spec.fur.count && spec.fur.count * TXS.furK } : spec.fur, rand, { mouth: spec._mouth, eyes: spec._eyeS, eyeR });

  // Mắt
  const eyes = [-1, 1].map((sd, i) => {
    const e = makeEye(eyeR, spec.eye?.iris ?? 0x8a5a2b, spec.eye?.lid ?? spec.colors.base, spec.eye?.slit, spec.eye?.lashes, spec.eye?.pupil);
    let at = eyeAt[i];
    if (spec.eye?.snap && !spec.eye?.socket) at = snapToSkin(mesh, at, sd, eyeR * 0.35);   // đặt nhãn cầu đúng mặt da (không bị lọt vào trong đầu)
    if (spec.eye?.socket) e.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...spec._eyeDir[i]));   // nhìn đúng theo hướng hốc mắt
    else e.rotation.y = -sd * (spec.eye?.side ?? 0.5);
    attach("head", e, at);
    return e;
  });
  const toothMeshes = MO?.teeth ? mouthTeeth({ attach, H, rest }, spec._mouth, hdS, MO) : [];
  if (spec.extras) spec.extras({ attach, H, rest, bones: bn, mesh, L, h, spec, rand });
  if (MO) bn.jaw.rotation.z = spec._mouth.close;                   // dựng xong là ngậm miệng ngay

  // ---------- Cử động ----------
  const st = { phase: rand() * 10, blinkT: 2 + rand() * 3, look: 0, lookT: 0, graze: 0, grazeT: 4 + rand() * 6, earT: rand() * 3 };
  const lerpA = (o, k, v, f) => { o[k] += (v - o[k]) * f; };
  function update(dt, t, ud) {
    const m = ud.move || 0, run = m > 1.2;
    const freq = (run ? 1.9 : 1.05) / Math.sqrt(h) * (m > 0 ? 1 : 0);
    st.phase += dt * freq;
    const amp = (m > 0 ? (run ? 0.55 : 0.32) : 0) * (lg.foot === "pad" ? 0.55 : 1);   // chân cột (voi, tê giác) bước ngắn hơn
    const f = Math.min(1, dt * 8);
    legChains.forEach((c) => {
      const off = run ? (c.front ? (c.off > 0.5 ? 0.6 : 0.5) : (c.off > 0.25 ? 0.1 : 0)) : c.off;
      const ph = 2 * Math.PI * (st.phase + off), sw = Math.sin(ph), lift = Math.max(0, Math.cos(ph));
      lerpA(bn[c.u].rotation, "z", amp * sw, f);
      lerpA(bn[c.l].rotation, "z", amp ? (c.front ? -0.9 : 0.75) * lift * amp * 1.8 : 0, f);
      lerpA(bn[c.f].rotation, "z", amp ? (c.front ? 0.7 : -0.6) * lift * amp * 1.6 - amp * sw * 0.5 : 0, f);
    });
    // thân nhún nhẹ khi đi, thở khi đứng
    const bob = amp ? Math.abs(Math.sin(2 * Math.PI * st.phase)) : 0;
    bn.hips.position.y = rest.hips[1] - bob * h * 0.015 * (run ? 2 : 1);
    bn.spine.rotation.z = run ? Math.sin(2 * Math.PI * st.phase) * 0.06 : 0;
    const br = 1 + Math.sin(t * 1.7) * 0.012;
    bn.chest.scale.set(1, br, br);
    // đầu: nhìn quanh, cúi ăn cỏ khi đứng yên
    if ((st.lookT -= dt) < 0) { st.lookT = 2 + Math.random() * 4; st.look = (Math.random() - 0.5) * 1.1; }
    if (spec.graze && m === 0 && (st.grazeT -= dt) < 0) { st.graze = st.graze ? 0 : 1; st.grazeT = st.graze ? 3 + Math.random() * 3 : 5 + Math.random() * 6; }
    const gz = m === 0 ? st.graze : 0;
    lerpA(bn.neck.rotation, "z", -gz * (spec.grazeAngle ?? 0.9) + (amp ? Math.sin(4 * Math.PI * st.phase) * 0.04 : 0), Math.min(1, dt * 2));
    lerpA(bn.head.rotation, "y", m ? 0 : st.look * (1 - gz), Math.min(1, dt * 2));
    lerpA(bn.head.rotation, "z", -gz * 0.3, Math.min(1, dt * 2));
    // tai giật nhẹ
    if (spec.ears && (st.earT -= dt) < 0) { st.earT = 1.5 + Math.random() * 4; const w = Math.random() < 0.5 ? "earL" : "earR"; bn[w].rotation.x = (w === "earL" ? 1 : -1) * 0.5; }
    if (spec.ears) ["earL", "earR"].forEach((e) => { bn[e].rotation.x *= 1 - Math.min(1, dt * 6); });
    // đuôi vẫy
    if (spec.tail) for (let i = 0; i < 5; i++) {
      const b = bn["tail" + i];
      b.rotation.y = Math.sin(t * (amp ? 3 : 1.3) + i * 0.7) * (0.12 + i * 0.05) * (spec.tail.swish ?? 1);
      b.rotation.z = amp ? Math.sin(2 * Math.PI * st.phase + i) * 0.05 : 0;
    }
    // chớp mắt
    if ((st.blinkT -= dt) < 0) { eyes.forEach((e) => (e.userData.lid.scale.y = 1)); if (st.blinkT < -0.12) { st.blinkT = 2 + Math.random() * 4; eyes.forEach((e) => (e.userData.lid.scale.y = 0.35)); } }
    // miệng: ud.mouth (0..1) bắt há; tự nhai khi gặm cỏ, thở há miệng khi chạy, thỉnh thoảng ngáp / gầm (mouth.idle)
    if (MO) {
      let open = ud.mouth ?? 0;
      if (m === 0 && MO.idle && (st.mT = (st.mT ?? 4 + Math.random() * 8) - dt) < 0) { st.mAct = MO.idle[Math.floor(Math.random() * MO.idle.length)]; st.mT = 7 + Math.random() * 9; st.mU = 0; }
      if (st.mAct) {
        st.mU += dt;
        const D = st.mAct === "yawn" ? 2.4 : 1.5, u = st.mU / D;
        if (u >= 1) st.mAct = null;
        else {
          const e = Math.sin(Math.min(1, u) * Math.PI) ** (st.mAct === "roar" ? 0.6 : 1.4);
          open = Math.max(open, e);
          lerpA(bn.head.rotation, "z", e * (st.mAct === "roar" ? 0.12 : 0.18), Math.min(1, dt * 4));
        }
      }
      if (gz) open = Math.max(open, (0.5 + 0.5 * Math.sin(t * 7)) * (MO.chew ?? 0.22));   // nhai (MO.chew: há bao nhiêu khi nhai, nai ngậm gần kín)
      if (m > 0 && MO.pant) open = Math.max(open, MO.pant + Math.sin(t * 11) * 0.06);          // thở há miệng khi chạy
      st.jaw = (st.jaw ?? 0) + (open - (st.jaw ?? 0)) * Math.min(1, dt * 10);
      bn.jaw.rotation.z = spec._mouth.close - st.jaw * (MO.open ?? (MO.teeth === "herb" ? 0.28 : 0.5));
      const showT = st.jaw > 0.3;                                         // ngậm / nhai nhẹ: ẩn răng (không lòi ra ngoài môi); há to mới hiện
      for (const m of toothMeshes) m.visible = showT;
    }
    if (spec.animate) spec.animate(bn, dt, t, ud, st);
  }
  return { g, update, gait: "quad", bones: bn };
}

// ---------- Bộ lông, dáng đầu dùng chung cho nhiều loài ----------
// Bộ lông theo vùng (dùng cho spec.fur.region): o = { body: dài lông thân (m), w: nửa bề ngang sợi, tip: độ sáng ngọn,
//   head, muzzle, ear, neck, leg, belly, tail, tuft, mane (dài lông từng vùng; bỏ trống thì suy từ body), lift: độ dựng, sag: độ rủ,
//   cheek: lông má xù (họ mèo), ruff: lông cổ xù (sói, cáo) }
export const coat = (o) => (p, n, tag) => {
  const b = o.body, w = o.w, tip = o.tip ?? 0.3;
  if (tag === "nose" || tag === "hoof" || tag === "claw" || tag === "tongue" || !tag) return null;
  if (tag === "mane") return o.mane ? { len: o.mane, lift: o.maneLift ?? 0.7, w: w * 1.5, tip, flow: [-1, 0.25, 0], sag: o.maneSag ?? 0.25 } : null;
  if (tag === "tuft") return { len: o.tuft ?? b * 2.5, lift: 0.05, w: w * 1.2, tip: tip * 0.3, flow: [0, -1, 0], sag: 0.7 };
  if (tag === "tail") return { len: o.tail ?? b, lift: 0.2, w, tip, flow: [-1, -0.6, 0], sag: 0.4 };
  if ((tag === "muzzle" || tag === "jaw") && o.muzzle === 0) return null;
  if (tag === "ear" && o.ear === 0) return null;
  if (tag === "muzzle" || tag === "jaw") return { len: o.muzzle ?? b * 0.3, lift: 0.1, w: w * 0.7, d: 0.85, tip: tip * 0.5, flow: [-1, 0.15, 0] };
  if (tag === "head") return { len: (o.head ?? b * 0.5) * (o.cheek && Math.abs(n[2]) > 0.6 && n[1] < 0.3 ? o.cheek : 1), lift: 0.15, w: w * 0.85, tip, flow: [-1, 0.25, 0], sag: 0.2 };
  if (tag === "ear") return { len: o.ear ?? b * 0.35, lift: 0.3, w: w * 0.7, d: 0.75, tip, flow: [0, 1, 0] };
  if (tag === "neck") return { len: (o.neck ?? b) * (o.ruff && n[1] < 0.2 ? o.ruff : 1), lift: o.lift ?? 0.2, w, tip, flow: [-1, -0.7, 0], sag: 0.35 };
  if (tag === "legfoot") return { len: (o.leg ?? b * 0.5) * 0.6, lift: 0.1, w: w * 0.8, tip: tip * 0.4, flow: [0.2, -1, 0] };
  if (tag === "leg") return { len: o.leg ?? b * 0.5, lift: 0.1, w: w * 0.9, tip: tip * 0.5, flow: [-0.2, -1, 0] };
  if (n[1] < -0.5) return { len: o.belly ?? b * 0.9, lift: 0.15, w, d: 0.85, tip: tip * 0.6, flow: [-1, -0.3, 0], sag: 0.5 };
  return { len: b, lift: o.lift ?? 0.2, w, tip, flow: [-1, -0.35, 0], sag: o.sag ?? 0.3 };
};
// Đầu họ mèo: 2 đệm ria phồng 2 bên mõm, trán rộng phẳng, gò má, cằm tròn nhỏ
export const catHead = ({ P, H, spec }) => {
  const hd = spec.head, [ml, mh, mw] = hd.muzzle, fx = hd.len * 0.38 + ml * 0.55;
  [-1, 1].forEach((sd) => {
    P({ bone: "head", c: H(fx, -hd.r * 0.12, sd * mw * 0.48), r: [ml * 0.5, mh * 0.62, mw * 0.55], k: 0.02, tag: "muzzle" });   // đệm ria
    P({ bone: "head", c: H(hd.len * 0.05, -hd.r * 0.15, sd * hd.w * 0.72), r: [hd.len * 0.25, hd.r * 0.5, hd.w * 0.35], k: 0.03, tag: "head" });   // gò má
  });
  P({ bone: "head", c: H(hd.len * 0.12, hd.r * 0.55), r: [hd.len * 0.42, hd.r * 0.32, hd.w * 0.85], k: 0.04, tag: "head" });         // trán rộng phẳng
};

// =====================================================================
// Hoa văn lông
// =====================================================================
// Da dán ảnh (spec.texture = { size }): bật / tắt chung để so sánh
let TEX_ON = true;
export const skinTextures = (on) => { TEX_ON = on; };
// Vân lông cho ảnh nổi: sợi lông chải dọc thân (ngang), dọc chân (đứng) - độ cao tính bằng mét
export const FUR_GRAIN = (p, n, tag) => {
  const leg = tag.startsWith("leg");
  const a = leg ? noise3(p[0] * 300, p[1] * 40, p[2] * 300) : noise3(p[0] * 40, p[1] * 300, p[2] * 300);
  const b = leg ? noise3(p[0] * 700, p[1] * 110, p[2] * 700) : noise3(p[0] * 110, p[1] * 700, p[2] * 700);
  return (a - 0.5) * 0.0012 + (b - 0.5) * 0.0006;
};

export const PATTERN = {
  // sọc hổ: sọc dọc theo thân, gợn sóng, mảnh dần xuống bụng
  // sọc hổ / mèo mướp: sọc gợn sóng, to nhỏ không đều, có chỗ đứt / chẻ đôi, nhọn dần xuống bụng; mặt sọc mảnh dày hơn
  tiger: (color, freq = 9) => (p, n, tag) => {
    if (tag === "nose" || tag === "muzzle" || n[1] < -0.55) return null;
    const head = tag === "head" || tag === "ear", leg = tag.startsWith("leg");
    const f = head ? freq * 2.2 : freq;
    const along = leg ? p[1] * 1.3 : p[0];
    const warp = fbm3(p[0] * 4, p[1] * 4, p[2] * 4) * 6 + (noise3(p[0] * 11, p[1] * 11, p[2] * 11) - 0.5) * 1.2;
    const w = Math.sin(along * f * Math.PI + warp + p[1] * 2.5);
    const vary = (noise3(p[0] * 7 + 3, p[1] * 7, p[2] * 7) - 0.5) * 0.5;             // sọc dày mỏng thất thường, có chỗ đứt
    const thin = (head ? 0.86 : 0.7) + vary + Math.max(0, -n[1]) * 0.35 + Math.abs(n[2]) * 0.04;
    if (w <= thin) return null;
    const split = Math.abs(Math.sin(along * f * Math.PI * 2 + warp * 2)) < 0.12 && w < thin + 0.2;   // vài sọc chẻ đôi ở mép
    return split ? null : [color, Math.min(1, (w - thin) * 10)];
  },
  zebra: (freq = 11) => (p, n, tag) => {
    if (tag === "nose" || tag === "hoof") return null;
    const leg = tag.startsWith("leg");
    const v = leg ? p[1] * freq * 1.6 : p[0] * freq + Math.abs(p[1]) * (tag === "neck" || tag === "head" ? 6 : 2);
    const w = Math.sin(v * Math.PI + fbm3(p[0] * 3, p[1] * 3, p[2] * 3) * 3);
    return w > 0.1 ? [0x141414, Math.min(1, (w - 0.1) * 5)] : null;
  },
  // đốm hoa (báo): vòng tròn sẫm có lõi nâu
  // đầu, chân, đuôi: đốm đặc nhỏ dần; thân: vòng đứt thành 3-5 cục méo, lõi sẫm hơn nền
  rosette: (dark, core, scale = 14) => (p, n, tag) => {
    if (tag === "nose" || tag === "muzzle" || n[1] < -0.6) return null;
    const wx = (fbm3(p[0] * 5, p[1] * 5, p[2] * 5) - 0.44) * 0.6 / scale * 4;            // làm méo ô cho đốm không tròn đều
    const solid = tag === "head" || tag === "ear" || tag === "neck" || tag.startsWith("leg") || tag === "tail";
    const sc = solid ? scale * (tag === "head" ? 2.6 : 1.7) : scale;
    const [d1] = worley3((p[0] + wx) * sc, (p[1] - wx) * sc, (p[2] + wx) * sc);
    const br = noise3(p[0] * sc * 2.2, p[1] * sc * 2.2, p[2] * sc * 2.2);
    const edge = (noise3(p[0] * sc * 6, p[1] * sc * 6, p[2] * sc * 6) - 0.5) * 0.08;   // bờ đốm lởm chởm
    if (solid) return d1 + edge < 0.26 ? [dark, 1] : null;
    if (d1 + edge > 0.17 && d1 + edge < 0.42 && br > 0.3) return [dark, 1];
    if (d1 <= 0.24) return [core, 0.55];
    return null;
  },
  spots: (dark, scale = 16, size = 0.3) => (p, n, tag) => { const [d1] = worley3(p[0] * scale, p[1] * scale, p[2] * scale); return d1 < size ? [dark, 1] : null; },
  // mảng lớn ngăn bởi đường kẻ sáng (hươu cao cổ)
  patches: (dark, line, scale = 6) => (p, n, tag) => {
    if (tag === "nose" || tag === "hoof") return null;
    const sc = tag.startsWith("leg") ? scale * 1.6 : scale;
    const [d1, d2] = worley3(p[0] * sc, p[1] * sc * 0.8, p[2] * sc);
    const e = d2 - d1;                                    // gần đường biên giữa 2 ô -> vạch sáng
    return [dark, sstep(0.1, 0.2, e) * (tag.startsWith("leg") ? 0.6 : 0.95)];
  },
  // lang (bò sữa): mảng to méo mó bờ răng cưa, chân - bụng dưới trắng
  piebald: (dark, scale = 2.4, thr = 0.02) => (p, n, tag) => {
    if (tag === "nose" || tag === "hoof" || tag === "muzzle" || tag === "tuft") return null;
    if (tag.startsWith("leg") && p[1] < 0.55) return null;
    const v = fbm3(p[0] * scale + 7.3, p[1] * scale * 1.3, p[2] * scale * 0.8) - 0.47 + (noise3(p[0] * 14, p[1] * 14, p[2] * 14) - 0.5) * 0.06 - (n[1] < -0.5 ? 0.25 : 0);
    return v > thr ? [dark, Math.min(1, (v - thr) * 30)] : null;
  },
  // vảy (cá sấu): ô vuông gồ có viền sẫm
  scales: (dark, scale = 30) => (p, n, tag) => { const [d1, d2] = worley3(p[0] * scale, p[1] * scale * 0.8, p[2] * scale); return d2 - d1 < 0.08 ? [dark, 0.8] : null; },
};

// =====================================================================
// Chi tiết gắn thêm (dùng trong spec.extras / spec.prims)
// =====================================================================
// Ria mép (họ mèo): các sợi mảnh toả ra 2 bên mõm
export function whiskers({ attach, H, spec }, len = 0.16, n = 4) {
  const hd = spec.head, [ml, mh, mw] = hd.muzzle, wm = pmat(0xf5f5f0, 0.4);
  [-1, 1].forEach((sd) => {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.002, len, 3), wm);
      const g = new THREE.Group(); g.add(m); m.position.y = len / 2;
      g.rotation.set(sd * (1.25 + (i - n / 2) * 0.08), 0, -0.2 + (i - n / 2) * 0.06);
      attach("head", g, H(hd.len * 0.38 + ml * 0.75, -mh * 0.35 + (i - n / 2) * 0.008, sd * mw * 0.75));
    }
  });
}
// Sừng / gạc / ngà: ống thuôn nhọn theo đường cong qua các điểm (toạ độ "không gian đầu" của H), có thể có vân ngấn
export function horn({ attach, H, rest }, pts, r0, color = 0xe8dcc2, { rings = false, bone = "head", tipR = 0.05 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(...H(x, y, z))));
  const seg = 20, rad = 10, geo = new THREE.TubeGeometry(curve, seg, r0, rad, false);
  const p = geo.attributes.position;
  for (let i = 0; i <= seg; i++) {                       // thuôn nhỏ dần về đầu nhọn (+ vân ngấn)
    const c = curve.getPointAt(i / seg), k = ((1 - i / seg) * (1 - tipR) + tipR) * (rings ? 0.88 + 0.12 * Math.abs(Math.sin(i * 1.9)) : 1);
    for (let j = 0; j <= rad; j++) { const v = i * (rad + 1) + j; p.setXYZ(v, c.x + (p.getX(v) - c.x) * k, c.y + (p.getY(v) - c.y) * k, c.z + (p.getZ(v) - c.z) * k); }
  }
  geo.computeVertexNormals();
  const r = rest[bone];
  geo.translate(-r[0], -r[1], -r[2]);                   // hình đang ở toạ độ con vật -> đổi về toạ độ của xương
  const m = new THREE.Mesh(geo, pmat(color, 0.45));
  m.castShadow = true;
  attach(bone, m);
  return m;
}

// Răng: mỗi răng là 1 chiếc nón thuôn (chân to, đầu tù), toạ độ "không gian đầu" của H; gộp thành 1 mảnh gắn vào xương
//   list: [{ at: [x, y, z], dir: [dx, dy, dz], len, r }]   (dir: hướng mọc của răng, cũng theo không gian đầu)
export function teeth({ attach, H = (x, y, z = 0) => [x, y, z], rest }, list, { bone = "head", color } = {}) {
  color ??= 0xeee4cc;
  const o = H(0, 0, 0), geos = [], up = new THREE.Vector3(0, 1, 0);
  list.forEach(({ at, dir, len, r, tip = 0.45, flat = 1 }) => {          // tip: bán kính chóp / gốc (nhọn 0,1 .. tù 0,8) · flat: dẹt theo dọc hàm (răng hàm)
    const p = H(...at), d3 = H(...dir), d = new THREE.Vector3(d3[0] - o[0], d3[1] - o[1], d3[2] - o[2]).normalize();
    const g = new THREE.CylinderGeometry(r * tip, r, len, 6, 1);
    if (flat !== 1) g.scale(flat, 1, 1 / Math.sqrt(flat));
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d));
    g.translate(p[0] - rest[bone][0], p[1] - rest[bone][1], p[2] - rest[bone][2]);
    geos.push(g);
  });
  const m = new THREE.Mesh(mergeGeometries(geos), pmat(color, 0.35));
  attach(bone, m, rest[bone]);
  return m;
}

// ---------- Tuổi / giống: con non đầu to, mõm ngắn, tai to, thân ngắn - mảnh, chân dài so với thân; cái nhỏ hơn đực, không gạc / ngà nhỏ ----------
//   makeAnimal("deer", { age: "adult" | "young" | "baby", sex: "m" | "f" }) · spec.ages = { baby, young }: cỡ so với con trưởng thành
//   spec.femaleScale · spec.femaleExtras / spec.youngExtras (hàm | null; không có = giữ extras) · spec.ageMods(s, age, sex): sửa riêng từng loài (vd nai con nhiều đốm trắng, lợn con sọc dưa)
const AGE_K = { adult: 0, young: 0.5, baby: 1 };
const scl = (a, k) => (Array.isArray(a) ? a.map((v) => v * k) : a * k);
export function ageSpec(spec, { age = "adult", sex = "m" } = {}) {
  const t = AGE_K[age] ?? 0;
  if (!t && sex !== "f" && !spec.ageMods) return spec;
  const s = { ...spec, key: `${spec.key}_${age}${sex}`, head: { ...spec.head }, neck: { ...spec.neck }, legs: { ...spec.legs }, colors: { ...spec.colors } };
  if (spec.ears) s.ears = { ...spec.ears };
  if (spec.tail) s.tail = { ...spec.tail };
  // trường tạm lúc dựng (miệng, mắt, lỗ mũi...): bản sao ghi / đọc chung với bản gốc vì nhiều hàm của loài đọc thẳng SPECS.x._mouth
  // (mỗi con dựng xong trong 1 lần chạy nên không lẫn giữa các con)
  for (const k of ["_mouth", "_eyeS", "_eyeR", "_eyeDir", "_nos"]) Object.defineProperty(s, k, { get: () => spec[k], set: (v) => { spec[k] = v; }, enumerable: true, configurable: true });
  if (t) {
    const L = (a, b) => a + (b - a) * t;                                    // trưởng thành -> con non
    s.len = spec.len * L(1, 0.74);
    s.chest = scl(spec.chest, L(1, 0.78)); s.belly = scl(spec.belly ?? spec.chest, L(1, 0.8)); s.hips = scl(spec.hips, L(1, 0.76));
    s.neck.len = spec.neck.len * L(1, 0.8); s.neck.r0 = spec.neck.r0 * L(1, 0.8); s.neck.r1 = spec.neck.r1 * L(1, 0.9);
    s.head.len = spec.head.len * L(1, 0.92); s.head.r = spec.head.r * L(1, 1.12); s.head.w = spec.head.w * L(1, 1.1);
    s.head.muzzle = [spec.head.muzzle[0] * L(1, 0.62), spec.head.muzzle[1] * L(1, 0.85), spec.head.muzzle[2] * L(1, 0.9)];
    if (s.ears) { s.ears.len = spec.ears.len * L(1, 1.12); s.ears.w = spec.ears.w * L(1, 1.1); }
    s.legs.f = scl(spec.legs.f, L(1, 0.82)); s.legs.h = scl(spec.legs.h, L(1, 0.8));
    if (s.tail) s.tail.len = spec.tail.len * L(1, 0.75);
    if ("youngExtras" in spec) s.extras = spec.youngExtras;                 // gạc, ngà...: con non chưa có (loài tự khai báo; không khai báo = giữ nguyên, vd ria mèo, tai voi)
  }
  if (sex === "f" && "femaleExtras" in spec && !(t && "youngExtras" in spec)) s.extras = spec.femaleExtras;   // con cái: loài tự khai báo (null = bỏ)
  if (spec.ageMods) spec.ageMods(s, age, sex);
  return s;
}
// gắn vào bảng con vật (ANIMALS[k]): make(rand, { age, sex }) + ageScale({ age, sex }) -> cỡ so với con trưởng thành (makeAnimal nhân vào)
export function withAges(entry, spec) {
  entry.make = (rand, o) => quadruped(ageSpec(spec, o), rand);
  entry.textured = !!spec.texture;                                      // có da dán ảnh (tools/bake_skins.py vẽ sẵn mọi tuổi / giống)
  entry.ageScale = ({ age = "adult", sex = "m" } = {}) => ({ adult: 1, young: 0.68, baby: 0.42, ...spec.ages })[age] * (sex === "f" ? spec.femaleScale ?? 0.9 : 1);
}

// =====================================================================
// Thú dáng đặc biệt: chuột túi (nhảy 2 chân), đà điểu (chim chạy 2 chân), cá sấu (bò sát đất)
// =====================================================================
// Dựng chung: xương + khối cơ + mắt; trả về { g, bn, rest, eyes, blink(dt) }
// fur: lông sợi (addFur), wrinkle: da nhăn (wrinkleMaterial, màu trả thêm ext), skinBone: chọn xương cho da theo vị trí
export function custom({ key, salt, bones, prims, color, eyes, cell, material, soft, h, fur, wrinkle, skinBone, avoid }) {
  const col = wrinkle ? (p, n, tag, t, prim) => [...color(p, n, tag, t, prim), ...wrinkle.ext(p, n, tag, t, prim)] : color;
  const { mesh, bones: bn, rest, attach, tags } = buildCreature({ key, salt: salt + JSON.stringify([!!fur, !!wrinkle]), bones, prims, color: col, cell, material: material ?? { sheen: 0.35, rough: 0.88 }, soft: soft ?? 0.04 * h, skinBone });
  const g = new THREE.Group();
  g.add(mesh);
  if (wrinkle) mesh.material = wrinkleMaterial(mesh.material, wrinkle);
  if (fur) { let s = 7; addFur(g, mesh, tags, fur, () => (s = (s * 16807) % 2147483647) / 2147483647, { eyes: eyes.map((e) => e.at), eyeR: eyes[0].r, mouth: avoid?.mouth }); }
  const eyeObjs = eyes.map((e) => { const o = makeEye(e.r, e.iris, e.lid, e.slit, e.lashes, e.pupil); o.rotation.y = e.rotY ?? 0; attach(e.bone, o, e.at); return o; });
  let bt = 2 + Math.random() * 3;
  const blink = (dt) => { if ((bt -= dt) < 0) { eyeObjs.forEach((e) => (e.userData.lid.scale.y = 1)); if (bt < -0.12) { bt = 2 + Math.random() * 4; eyeObjs.forEach((e) => (e.userData.lid.scale.y = 0.35)); } } };
  return { g, bn, rest, attach, eyes: eyeObjs, blink };
}
export const lerpTo = (o, k, v, f) => { o[k] += (v - o[k]) * f; };

export function kangaroo() {
  const B = [], P = [];
  const b = (name, parent, at) => B.push({ name, parent, at });
  b("hips", null, [0, 0.55, 0]); b("spine", "hips", [0.1, 0.8, 0]); b("chest", "spine", [0.17, 1.0, 0]);
  b("neck", "chest", [0.21, 1.14, 0]); b("head", "neck", [0.25, 1.28, 0]);
  b("tail0", "hips", [-0.15, 0.45, 0]); b("tail1", "tail0", [-0.45, 0.26, 0]); b("tail2", "tail1", [-0.75, 0.11, 0]);
  P.push({ bone: "hips", c: [0.02, 0.6, 0], r: [0.22, 0.27, 0.2], k: 0.08, tag: "body" });
  P.push({ bone: "spine", a: [0.04, 0.66, 0], b: [0.17, 0.98, 0], ra: 0.19, rb: 0.12, k: 0.08, tag: "body" });
  P.push({ bone: "chest", c: [0.19, 0.98, 0], r: [0.11, 0.15, 0.115], k: 0.06, tag: "body" });
  P.push({ bone: "neck", a: [0.18, 1.06, 0], b: [0.25, 1.28, 0], ra: 0.075, rb: 0.058, k: 0.05, tag: "neck" });
  P.push({ bone: "head", c: [0.27, 1.32, 0], r: [0.085, 0.07, 0.065], k: 0.03, tag: "head" });
  P.push({ bone: "head", c: [0.36, 1.3, 0], r: [0.09, 0.052, 0.048], k: 0.03, tag: "muzzle" });
  P.push({ bone: "head", c: [0.44, 1.305, 0], r: [0.022, 0.026, 0.032], k: 0.01, tag: "nose" });
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R";
    b("ear" + s, "head", [0.22, 1.38, sd * 0.04]);
    P.push({ bone: "ear" + s, a: [0.22, 1.38, sd * 0.04], b: [0.17, 1.53, sd * 0.08], ra: 0.032, rb: 0.012, k: 0.01, tag: "ear" });
    b("aU" + s, "chest", [0.24, 1.02, sd * 0.1]); b("aL" + s, "aU" + s, [0.31, 0.86, sd * 0.1]); b("aF" + s, "aL" + s, [0.37, 0.77, sd * 0.1]);
    P.push({ bone: "aU" + s, a: [0.24, 1.02, sd * 0.1], b: [0.31, 0.86, sd * 0.1], ra: 0.036, rb: 0.028, k: 0.03, tag: "leg" });
    P.push({ bone: "aL" + s, a: [0.31, 0.86, sd * 0.1], b: [0.37, 0.77, sd * 0.1], ra: 0.028, rb: 0.02, k: 0.02, tag: "leg" });
    P.push({ bone: "aF" + s, c: [0.385, 0.75, sd * 0.1], r: [0.025, 0.03, 0.02], k: 0.01, tag: "legfoot" });
    b("lU" + s, "hips", [0.0, 0.5, sd * 0.13]); b("lL" + s, "lU" + s, [0.18, 0.3, sd * 0.14]); b("lF" + s, "lL" + s, [-0.12, 0.09, sd * 0.13]);
    P.push({ bone: "lU" + s, c: [0.05, 0.45, sd * 0.14], r: [0.19, 0.2, 0.095], k: 0.08, tag: "body" });                 // bắp đùi to
    P.push({ bone: "lU" + s, a: [0.0, 0.5, sd * 0.13], b: [0.18, 0.3, sd * 0.14], ra: 0.1, rb: 0.065, k: 0.05, tag: "leg" });
    P.push({ bone: "lL" + s, a: [0.18, 0.3, sd * 0.14], b: [-0.12, 0.09, sd * 0.13], ra: 0.055, rb: 0.035, k: 0.03, tag: "leg" });
    P.push({ bone: "lF" + s, a: [-0.12, 0.07, sd * 0.13], b: [0.22, 0.025, sd * 0.13], ra: 0.035, rb: 0.022, k: 0.02, tag: "legfoot" });
    P.push({ bone: "lF" + s, c: [0.25, 0.02, sd * 0.13], r: [0.025, 0.012, 0.012], k: 0, tag: "claw" });
  });
  const tp = [[-0.15, 0.45, 0.1], [-0.45, 0.26, 0.075], [-0.75, 0.11, 0.05], [-1.0, 0.04, 0.03]];
  for (let i = 0; i < 3; i++) P.push({ bone: "tail" + i, a: [tp[i][0], tp[i][1], 0], b: [tp[i + 1][0], tp[i + 1][1], 0], ra: tp[i][2], rb: tp[i + 1][2], k: 0.04, tag: "tail" });
  const color = furColor({ colors: { base: 0x9c6c4a, back: 0x845a3c, belly: 0xdccab0, muzzle: 0xc0a68a, nose: 0x2a1a14, earIn: 0xe8c8b0, hoof: 0x2a1a14 } });
  const c = custom({ key: "kangaroo", salt: kangaroo.toString(), bones: B, prims: P, color, h: 1.4, cell: 0.014,
    eyes: [-1, 1].map((sd) => ({ bone: "head", at: [0.325, 1.355, sd * 0.056], r: 0.016, iris: 0x2a1a10, lid: 0x5a3a24, lashes: true, rotY: -sd * 0.6 })),
    fur: { density: 9000, cap: 30000, tipColor: 0xc8b49a, rootDark: 0.2, sheen: 0.2, region: (p, n, tag) => {
      if (tag === "nose" || tag === "claw" || !tag) return null;
      const L = { body: 0.025, neck: 0.022, head: 0.012, muzzle: 0.006, ear: 0.01, leg: 0.012, legfoot: 0.008, tail: 0.018 }[tag] ?? 0.02;
      return { len: L, lift: 0.18, w: 0.0013, tip: 0.3, flow: tag === "tail" ? [-1, -0.2, 0] : [-0.4, -1, 0], sag: 0.3 };
    } } });
  const { bn, rest } = c;
  let ph = Math.random() * 6, earT = 1;
  function update(dt, t, ud) {
    const m = ud.move || 0;
    ph += dt * (m ? 2.4 + m : 0);
    const air = m ? Math.max(0, Math.sin(ph)) : 0, crouch = m ? Math.max(0, -Math.sin(ph)) : 0;
    const f = Math.min(1, dt * 10);
    bn.hips.position.y = rest.hips[1] + air * 0.28 - crouch * 0.05;
    ["L", "R"].forEach((s) => {
      lerpTo(bn["lU" + s].rotation, "z", -0.55 * air + 0.25 * crouch, f);
      lerpTo(bn["lL" + s].rotation, "z", 0.7 * air - 0.2 * crouch, f);
      lerpTo(bn["lF" + s].rotation, "z", 0.45 * air, f);
      bn["aU" + s].rotation.z = 0.2 * Math.sin(t * 1.5) * (m ? 0.3 : 1);
    });
    bn.spine.rotation.z = -0.15 * air;
    lerpTo(bn.tail0.rotation, "z", -0.25 * air, f);
    bn.tail1.rotation.y = Math.sin(t * 0.8) * 0.08;
    bn.head.rotation.y = m ? 0 : Math.sin(t * 0.35) * 0.5;
    if ((earT -= dt) < 0) { earT = 1 + Math.random() * 3; bn[Math.random() < 0.5 ? "earL" : "earR"].rotation.x = 0.5; }
    ["earL", "earR"].forEach((e) => { bn[e].rotation.x *= 1 - Math.min(1, dt * 6); });
    c.blink(dt);
  }
  return { g: c.g, update, gait: "hop" };
}

export function ostrich() {
  const B = [], P = [];
  const b = (name, parent, at) => B.push({ name, parent, at });
  b("hips", null, [0, 1.1, 0]); b("chest", "hips", [0.25, 1.15, 0]); b("neck", "chest", [0.42, 1.3, 0]); b("neck2", "neck", [0.47, 1.75, 0]); b("head", "neck2", [0.5, 2.18, 0]);
  b("tail0", "hips", [-0.38, 1.25, 0]);
  P.push({ bone: "hips", c: [0.05, 1.22, 0], r: [0.5, 0.32, 0.33], k: 0.06, tag: "feather", noise: [0.035, 12] });
  P.push({ bone: "tail0", c: [-0.47, 1.33, 0], r: [0.18, 0.15, 0.16], k: 0.06, tag: "plume", noise: [0.05, 14] });
  P.push({ bone: "neck", a: [0.36, 1.3, 0], b: [0.47, 1.75, 0], ra: 0.075, rb: 0.042, k: 0.05, tag: "skin" });
  P.push({ bone: "neck2", a: [0.47, 1.75, 0], b: [0.5, 2.16, 0], ra: 0.042, rb: 0.033, k: 0.03, tag: "skin" });
  P.push({ bone: "head", c: [0.52, 2.21, 0], r: [0.06, 0.05, 0.05], k: 0.02, tag: "skin" });
  P.push({ bone: "head", a: [0.55, 2.2, 0], b: [0.66, 2.18, 0], ra: 0.03, rb: 0.012, k: 0.012, tag: "beak" });
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R";
    b("w" + s, "chest", [0.15, 1.27, sd * 0.28]);
    P.push({ bone: "w" + s, c: [-0.02, 1.26, sd * 0.31], r: [0.36, 0.17, 0.08], k: 0.04, tag: "wing", noise: [0.03, 16] });
    b("lU" + s, "hips", [0.03, 1.0, sd * 0.12]); b("lL" + s, "lU" + s, [0.1, 0.62, sd * 0.13]); b("lF" + s, "lL" + s, [-0.02, 0.32, sd * 0.12]);
    P.push({ bone: "lU" + s, c: [0.06, 0.86, sd * 0.13], r: [0.1, 0.18, 0.08], k: 0.06, tag: "skin" });
    P.push({ bone: "lL" + s, a: [0.1, 0.62, sd * 0.13], b: [-0.02, 0.32, sd * 0.12], ra: 0.05, rb: 0.03, k: 0.03, tag: "skin" });
    P.push({ bone: "lF" + s, a: [-0.02, 0.32, sd * 0.12], b: [0.06, 0.035, sd * 0.12], ra: 0.03, rb: 0.024, k: 0.02, tag: "skin" });
    P.push({ bone: "lF" + s, a: [0.04, 0.025, sd * 0.12], b: [0.2, 0.02, sd * 0.13], ra: 0.024, rb: 0.016, k: 0.01, tag: "skin" });
    P.push({ bone: "lF" + s, c: [0.21, 0.018, sd * 0.13], r: [0.02, 0.012, 0.01], k: 0, tag: "claw" });
  });
  const cl = { feather: C(0x1b1a19), plume: C(0xf3f1ec), skin: C(0xc9968e), beak: C(0xc8a37a), claw: C(0x3a3028) };
  const color = (p, n, tag) => {
    let col = (cl[tag] ?? cl.feather).clone();
    if (tag === "wing") col = p[0] < -0.2 ? cl.plume.clone() : cl.feather.clone();
    if (tag === "skin" && p[1] > 1.3) col = mixc(col, C(0x9a8a88), 0.5);
    const f = 0.88 + 0.24 * noise3(p[0] * 70, p[1] * 70, p[2] * 70);
    return [col.r * f, col.g * f, col.b * f];
  };
  const c = custom({ key: "ostrich", salt: ostrich.toString(), bones: B, prims: P, color, h: 2.2, cell: 0.016, material: { sheen: 0.15, rough: 0.85 },
    fur: { density: 2500, cap: 16000, tipColor: 0xe8e4dc, rootDark: 0.1, sheen: 0.3, region: (p, n, tag) => {      // lông vũ dài mềm rủ xuống
      if (tag === "feather") return { len: 0.12, lift: 0.25, w: 0.006, tip: 0.05, flow: [-1, -0.8, 0], sag: 0.6 };
      if (tag === "wing" || tag === "plume") return { len: 0.16, lift: 0.2, w: 0.008, tip: 0.0, flow: [-1, -0.5, 0], sag: 0.7 };
      return null;
    } }, eyes: [-1, 1].map((sd) => ({ bone: "head", at: [0.545, 2.235, sd * 0.042], r: 0.022, iris: 0x4a3018, lid: 0xc9968e, lashes: true, rotY: -sd * 0.9 })) });
  const { bn } = c;
  let ph = Math.random() * 6;
  function update(dt, t, ud) {
    const m = ud.move || 0;
    ph += dt * (m ? 1.6 * m + 0.6 : 0);
    const f = Math.min(1, dt * 8), a = m ? 0.45 : 0;
    ["L", "R"].forEach((s, i) => {
      const sw = Math.sin(ph * 2 * Math.PI + i * Math.PI), lift = Math.max(0, Math.cos(ph * 2 * Math.PI + i * Math.PI));
      lerpTo(bn["lU" + s].rotation, "z", a * sw * 0.6, f);
      lerpTo(bn["lL" + s].rotation, "z", a ? 0.6 * lift : 0, f);
      lerpTo(bn["lF" + s].rotation, "z", a ? -0.7 * lift : 0, f);
      bn["w" + s].rotation.x = (s === "L" ? 1 : -1) * (m ? 0.15 + Math.sin(t * 6) * 0.05 : 0.02);
    });
    lerpTo(bn.neck.rotation, "z", m ? Math.sin(ph * 4 * Math.PI) * 0.06 - 0.1 : Math.sin(t * 0.5) * 0.08, f);
    bn.head.rotation.y = m ? 0 : Math.sin(t * 0.6) * 0.7;
    bn.tail0.rotation.y = Math.sin(t * 1.3) * 0.1;
    c.blink(dt);
  }
  return { g: c.g, update, gait: "biped" };
}

export function crocodile() {
  const B = [], P = [];
  const b = (name, parent, at) => B.push({ name, parent, at });
  b("hips", null, [-0.35, 0.22, 0]); b("spine", "hips", [0.0, 0.23, 0]); b("chest", "spine", [0.35, 0.22, 0]); b("head", "chest", [0.66, 0.21, 0]);
  const tail = [[-0.55, 0.2], [-0.9, 0.17], [-1.25, 0.14], [-1.6, 0.11], [-1.95, 0.08], [-2.3, 0.06]];
  tail.slice(0, 5).forEach((p, i) => b("tail" + i, i ? "tail" + (i - 1) : "hips", [p[0], p[1], 0]));
  P.push({ bone: "chest", c: [0.25, 0.22, 0], r: [0.42, 0.13, 0.24], k: 0.08, tag: "body" });
  P.push({ bone: "spine", c: [-0.1, 0.21, 0], r: [0.45, 0.14, 0.27], k: 0.08, tag: "body" });
  P.push({ bone: "hips", c: [-0.42, 0.2, 0], r: [0.3, 0.13, 0.21], k: 0.08, tag: "body" });
  P.push({ bone: "head", c: [0.8, 0.24, 0], r: [0.2, 0.07, 0.13], k: 0.05, tag: "head" });
  P.push({ bone: "head", c: [1.1, 0.215, 0], r: [0.3, 0.032, 0.085], k: 0.04, tag: "muzzle", rigid: true });          // hàm trên dẹt dài
  P.push({ bone: "head", c: [1.36, 0.225, 0], r: [0.04, 0.025, 0.045], k: 0.02, tag: "nose", rigid: true });
  b("jaw", "head", [0.66, 0.16, 0]);                                                                                   // hàm dưới: khớp tận sau mắt
  P.push({ bone: "jaw", c: [0.78, 0.15, 0], r: [0.2, 0.04, 0.12], k: 0.04, tag: "jaw", rigid: true });
  P.push({ bone: "jaw", c: [1.09, 0.155, 0], r: [0.3, 0.025, 0.08], k: 0.04, tag: "jaw", rigid: true });
  P.push({ bone: "jaw", c: [1.0, 0.172, 0], r: [0.3, 0.008, 0.055], k: 0.004, tag: "tongue", rigid: true });
  P.push({ bone: "head", c: [1.02, 0.183, 0], r: [0.42, 0.022, 0.2], sub: true });                                   // khe miệng chạy hết mõm
  [-1, 1].forEach((sd) => P.push({ bone: "head", c: [0.8, 0.29, sd * 0.07], r: [0.05, 0.035, 0.035], k: 0.02, tag: "head" }));   // u mắt
  const tr = [0.17, 0.13, 0.1, 0.07, 0.045, 0.02];
  tail.forEach((p, i) => { if (i < 5) P.push({ bone: "tail" + i, a: [p[0], p[1], 0], b: [tail[i + 1][0], tail[i + 1][1], 0], ra: tr[i], rb: tr[i + 1], k: 0.05, tag: "body" }); });
  for (let x = -2.1; x < 0.6; x += 0.11) {                              // hàng vảy gồ trên lưng / đuôi
    const onTail = x < -0.55, seg = Math.min(4, Math.floor((-0.55 - x) / 0.35));
    const bone = onTail ? "tail" + seg : x < -0.2 ? "hips" : x < 0.2 ? "spine" : "chest";
    const y = onTail ? 0.2 + (x + 0.55) * 0.085 + tr[Math.min(5, seg)] * 0.85 : 0.33;
    (onTail ? [0] : [-0.08, 0.08]).forEach((z) => P.push({ bone, c: [x, y, z], r: [0.035, 0.025, 0.02], k: 0.015, tag: "scute" }));
  }
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R";
    [["f", 0.38, "chest", 0.08], ["h", -0.38, "hips", -0.06]].forEach(([fh, x0, parent, dx]) => {
      b(fh + "U" + s, parent, [x0, 0.16, sd * 0.17]); b(fh + "L" + s, fh + "U" + s, [x0 + dx * 0.3, 0.14, sd * 0.38]); b(fh + "F" + s, fh + "L" + s, [x0 + dx * 0.6, 0.03, sd * 0.41]);
      P.push({ bone: fh + "U" + s, a: [x0, 0.16, sd * 0.17], b: [x0 + dx * 0.3, 0.14, sd * 0.38], ra: 0.07, rb: 0.05, k: 0.04, tag: "leg" });
      P.push({ bone: fh + "L" + s, a: [x0 + dx * 0.3, 0.14, sd * 0.38], b: [x0 + dx * 0.6, 0.03, sd * 0.41], ra: 0.05, rb: 0.035, k: 0.02, tag: "leg" });
      P.push({ bone: fh + "F" + s, c: [x0 + dx * 0.6 + 0.07, 0.02, sd * 0.43], r: [0.09, 0.02, 0.06], k: 0.015, tag: "legfoot" });
      for (let k = -1; k <= 1; k++) P.push({ bone: fh + "F" + s, c: [x0 + dx * 0.6 + 0.17, 0.012, sd * 0.43 + k * 0.035], r: [0.025, 0.01, 0.008], k: 0, tag: "claw" });
    });
  });
  const croMouth = { A: [0.62, 0.183, 0], B: [1.42, 0.183, 0], m: [0, 1, 0], w: 0.11, r: 0.03 };
  const color = furColor({ colors: { base: 0x56653a, back: 0x3c4a28, belly: 0xcfc596, nose: 0x2a3020, hoof: 0x2a2a20, muzzle: 0x5f6c40 }, mouth: { inside: 0xd8c898, tongue: 0xd0b890 }, _mouth: croMouth,
    pattern: (p, n, tag) => (tag === "scute" ? [0x2e3820, 0.9] : PATTERN.scales(0x2e3a22, 26)(p, n, tag)) });
  const c = custom({ key: "crocodile", salt: crocodile.toString(), bones: B, prims: P, color, h: 0.5, cell: 0.014, material: { sheen: 0, rough: 0.6 }, soft: 0.05,
    eyes: [-1, 1].map((sd) => ({ bone: "head", at: [0.82, 0.315, sd * 0.075], r: 0.02, iris: 0xc8b030, lid: 0x56653a, slit: true, rotY: -sd * 1.0 })),
    wrinkle: { crack: 30, bump: 1.6, ext: (p, n, tag) => (tag === "tongue" || tag === "claw" ? [0, 0, 0] : [tag === "scute" ? 0.3 : 0.9, tag === "leg" ? 0.4 : 0, p[1] * 40]) },
    skinBone: (p, prim) => (["head", "jaw"].includes(prim.bone) && p[0] > 0.6 ? (p[1] < 0.183 ? "jaw" : "head") : null) });
  // răng: hàng răng nhọn lởm chởm 2 bên hàm trên / dưới, so le, lộ ra cả khi ngậm miệng
  const up = [], lo = [];
  [-1, 1].forEach((sd) => { for (let i = 0; i < 16; i++) {
    const x = 0.72 + i * 0.043, w = (0.075 - i * 0.0018) * (x > 1.3 ? 0.8 : 1), big = i === 3 || i === 12;
    up.push({ at: [x, 0.195, sd * w], dir: [0.1, -1, sd * 0.25], len: big ? 0.045 : 0.026, r: big ? 0.008 : 0.0055 });
    lo.push({ at: [x + 0.02, 0.17, sd * (w - 0.006)], dir: [0.1, 1, sd * 0.25], len: big ? 0.04 : 0.024, r: big ? 0.0075 : 0.005 });
  } });
  teeth(c, up.map((q) => ({ ...q, at: [q.at[0] - 0, q.at[1], q.at[2]] })), { bone: "head", color: 0xe8e0c0 });
  teeth(c, lo, { bone: "jaw", color: 0xe8e0c0 });
  const { bn } = c;
  let gapeT = 3 + Math.random() * 5, gape = 0;
  let ph = Math.random() * 6;
  function update(dt, t, ud) {
    const m = ud.move || 0;
    ph += dt * (m ? 1.4 * m : 0);
    const w = 2 * Math.PI * ph, a = m ? 0.5 : 0, f = Math.min(1, dt * 6);
    lerpTo(bn.hips.rotation, "y", a * 0.18 * Math.sin(w), f);
    lerpTo(bn.chest.rotation, "y", -a * 0.18 * Math.sin(w), f);
    for (let i = 0; i < 5; i++) bn["tail" + i].rotation.y = Math.sin(m ? w - i * 0.8 : t * 0.6 - i * 0.5) * (m ? 0.22 : 0.06);
    [["fUL", 0], ["hUR", 0], ["fUR", Math.PI], ["hUL", Math.PI]].forEach(([n, o]) => {
      lerpTo(bn[n].rotation, "y", a * 0.7 * Math.sin(w + o), f);
      lerpTo(bn[n].rotation, "x", a ? 0.25 * Math.max(0, Math.cos(w + o)) * (n.endsWith("L") ? 1 : -1) : 0, f);
    });
    bn.head.rotation.z = m ? 0 : Math.max(0, Math.sin(t * 0.25)) * 0.08;
    // há miệng phơi nắng / đớp: thỉnh thoảng há rộng vài giây; ud.mouth (0..1) bắt há
    if (!m && (gapeT -= dt) < 0) { gape = gape ? 0 : 1; gapeT = gape ? 2.5 + Math.random() * 3 : 5 + Math.random() * 6; }
    lerpTo(bn.jaw.rotation, "z", -Math.max(m ? 0 : gape * 0.55, (ud.mouth ?? 0) * 0.6), Math.min(1, dt * 5));
    c.blink(dt);
  }
  return { g: c.g, update, gait: "crawl" };
}

// =====================================================================
// Lông sợi: hàng nghìn sợi lông mọc trên da, gắn cùng bộ xương nên da cử động thì lông cử động theo
// =====================================================================
// spec.fur = {
//   count: số sợi (tối đa),
//   region(p, n, tag) -> null (không mọc) | { len, lift, d, w, tip, flow, sag }
//      len: dài (m); lift: 0 nằm rạp theo chiều lông .. 1 dựng đứng; d: mật độ 0..1; w: nửa bề ngang gốc sợi (m)
//      tip: độ sáng ngọn lông 0..1 (lông "muối tiêu"); flow: [x, y, z] chiều chải lông (mặc định xuôi về sau, chếch xuống)
//      sag: ngọn rủ xuống theo trọng lực
//   tipColor: màu ngọn lông, rootDark: gốc sẫm hơn bao nhiêu (0..1), sheen: độ bóng mượt
// }
// Mỗi sợi là dải mỏng 3 khúc (gốc - giữa - ngọn) thuôn nhọn, cong theo chiều chải; chiếu sáng theo pháp tuyến da -> lông dày trông liền khối.
const furMats = new Map();
export function addFur(g, mesh, tags, F, rand, avoid = {}) {
  const geo = mesh.geometry, P = geo.attributes.position, N = geo.attributes.normal, Cl = geo.attributes.color;
  const UV = geo.attributes.uv, TI = UV && mesh.material.map?.image?.data, TS = TI ? mesh.material.map.image.width : 0;
  const SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight, idx = geo.index.array, nt = idx.length / 3;
  const tagOf = (v) => (tags ? tags.names[tags.id[v]] : "");
  // chọn tam giác theo diện tích -> sợi lông rải đều trên da
  const cum = new Float64Array(nt);
  let tot = 0;
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  for (let i = 0; i < nt; i++) {
    va.fromBufferAttribute(P, idx[i * 3]); vb.fromBufferAttribute(P, idx[i * 3 + 1]); vc.fromBufferAttribute(P, idx[i * 3 + 2]);
    tot += vb.sub(va).cross(vc.sub(va)).length() * 0.5; cum[i] = tot;
  }
  if (F.density) F = { ...F, count: Math.min(F.cap ?? 45000, Math.round(tot * F.density)) };   // số sợi theo diện tích da
  const pickTri = () => { const r = rand() * tot; let lo = 0, hi = nt - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return lo; };
  const pos = [], nrm = [], col = [], si = [], sw = [], ix = [];
  const tipC = new THREE.Color(F.tipColor ?? 0xd8cbb0), c0 = new THREE.Color(), c1 = new THREE.Color(), c2 = new THREE.Color();
  const p = new THREE.Vector3(), n = new THREE.Vector3(), fl = new THREE.Vector3(), dir = new THREE.Vector3(), d2 = new THREE.Vector3(), sd = new THREE.Vector3(), q1 = new THREE.Vector3(), q2 = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), jit = new THREE.Vector3();
  let made = 0;
  for (let tries = 0; made < F.count && tries < F.count * 6; tries++) {
    const t = pickTri(), a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    let u = rand(), v = rand();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v, main = w >= u && w >= v ? a : u >= v ? b : c;   // đỉnh gần nhất: lấy bộ phận + xương theo đỉnh này
    p.set(P.getX(a) * w + P.getX(b) * u + P.getX(c) * v, P.getY(a) * w + P.getY(b) * u + P.getY(c) * v, P.getZ(a) * w + P.getZ(b) * u + P.getZ(c) * v);
    n.set(N.getX(a) * w + N.getX(b) * u + N.getX(c) * v, N.getY(a) * w + N.getY(b) * u + N.getY(c) * v, N.getZ(a) * w + N.getZ(b) * u + N.getZ(c) * v).normalize();
    const R = F.region([p.x, p.y, p.z], [n.x, n.y, n.z], tagOf(main));
    if (!R || rand() > (R.d ?? 1)) continue;
    if (avoid.mouth && inMouth(avoid.mouth, [p.x, p.y, p.z], [n.x, n.y, n.z])) continue;     // không mọc trong lòng miệng
    let near = 1;
    if (avoid.eyes) {                                                                         // mép mắt không lông, quanh mắt lông ngắn dần
      const de = Math.min(...avoid.eyes.map((c) => Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2])));
      if (de < avoid.eyeR * 1.9) continue;                                                  // cả vách hốc mắt không mọc lông (sợi lông không chọc qua mắt)
      near = Math.min(1, (de - avoid.eyeR * 1.9) / (avoid.eyeR * 2.5)) * 0.85 + 0.15;
    }
    const len = R.len * (0.7 + rand() * 0.6) * near, lift = R.lift ?? 0.25;
    // chiều chải lông: chiếu lên mặt da (bỏ thành phần theo pháp tuyến)
    fl.fromArray(R.flow ?? [-1, -0.5, 0]).add(jit.set((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5));
    fl.addScaledVector(n, -fl.dot(n));
    if (fl.lengthSq() < 1e-6) fl.set(-n.y, n.x, 0);
    fl.normalize();
    dir.copy(fl).multiplyScalar(1 - lift).addScaledVector(n, lift + 0.12).normalize();
    d2.copy(dir).addScaledVector(fl, 0.5).add(jit.set(0, -(R.sag ?? 0.3), 0)).normalize();
    sd.crossVectors(dir, n); if (sd.lengthSq() < 1e-6) sd.crossVectors(dir, up);
    sd.normalize().applyAxisAngle(dir, (rand() - 0.5) * 1.2);   // xoay dải lông ngẫu nhiên -> nhìn nghiêng vẫn thấy lông
    const wd = (R.w ?? 0.002) * (0.7 + rand() * 0.6);
    q1.copy(p).addScaledVector(dir, len * 0.5);
    q2.copy(q1).addScaledVector(d2, len * 0.5);
    p.addScaledVector(n, -0.003);                               // chân lông chìm dưới da
    const base = pos.length / 3;
    pos.push(p.x - sd.x * wd, p.y - sd.y * wd, p.z - sd.z * wd, p.x + sd.x * wd, p.y + sd.y * wd, p.z + sd.z * wd,
      q1.x - sd.x * wd * 0.45, q1.y - sd.y * wd * 0.45, q1.z - sd.z * wd * 0.45, q1.x + sd.x * wd * 0.45, q1.y + sd.y * wd * 0.45, q1.z + sd.z * wd * 0.45,
      q2.x, q2.y, q2.z);
    ix.push(base, base + 2, base + 1, base + 1, base + 2, base + 3, base + 2, base + 4, base + 3);
    // màu: gốc sẫm, ngọn sáng dần (muối tiêu)
    if (TI) {                                                     // da dán ảnh: lông lấy đúng màu ảnh tại chân sợi (bờ đốm sắc như da)
      const x = Math.min(TS - 1, Math.floor((UV.getX(a) * w + UV.getX(b) * u + UV.getX(c) * v) * TS)), y = Math.min(TS - 1, Math.floor((UV.getY(a) * w + UV.getY(b) * u + UV.getY(c) * v) * TS)), o = (y * TS + x) * 4;
      c1.setRGB(TI[o] / 255, TI[o + 1] / 255, TI[o + 2] / 255, THREE.SRGBColorSpace);
    } else c1.fromBufferAttribute(Cl, main);
    c0.copy(c1).multiplyScalar(1 - (F.rootDark ?? 0.25));
    const tp = (R.tip ?? 0) * (0.4 + rand() * 0.6);
    c2.copy(c1).lerp(tipC, tp).multiplyScalar(0.85 + rand() * 0.3);
    for (const cc of [c0, c0, c1, c1, c2]) col.push(cc.r, cc.g, cc.b);
    for (let k = 0; k < 5; k++) {
      nrm.push(n.x, n.y, n.z);
      si.push(SI.getX(main), SI.getY(main), SI.getZ(main), SI.getW(main));
      sw.push(SW.getX(main), SW.getY(main), SW.getZ(main), SW.getW(main));
    }
    made++;
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  fg.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  fg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  fg.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  fg.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  fg.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
  const mk = F.sheen ?? 0.4;
  if (!furMats.has(mk)) {
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.75, sheen: mk, sheenRoughness: 0.6, side: THREE.DoubleSide });
    // sợi lông là dải mỏng 2 mặt: luôn chiếu sáng theo pháp tuyến da (không lật khi nhìn mặt sau -> không ám màu đất / tối loang)
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", "")); };
    m.customProgramCacheKey = () => "fur-strand";
    furMats.set(mk, m);
  }
  const fur = new THREE.SkinnedMesh(fg, furMats.get(mk));
  fur.bind(mesh.skeleton, mesh.bindMatrix);
  fur.frustumCulled = false;
  fur.receiveShadow = true;
  fur.userData.keep = true;                                   // không gộp vào mảnh khác
  fur.name = "fur";
  g.add(fur);
  return fur;
}
