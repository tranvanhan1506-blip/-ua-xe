// Vùng chết: cây khô trơ cành (cây đứng, cây chẻ đôi, gốc gãy, khúc gỗ đổ), xương thú (sọ có sừng, bộ sườn, xương rải rác,
// bộ xương thú khổng lồ), vũng bùn ướt bóng loáng quanh ao. Càng vào sâu (depth -> 1) càng dày, bên ngoài thưa dần.
//   import { deadLand } from "./lib3d/deadland.js";
//   const dl = deadLand({ heightAt, slopeAt, area: [x0, x1, z0, z1], depth: (x, z) => 0..1, avoid: (x, z) => bool, ponds: [{ x, z, r }], queue });
//   scene.add(dl.group) · dl.spots: [[x, z, r]] thân cây / bộ xương lớn (chặn lưới đường đi) · dl.materials (bóng vẽ sẵn: gs.apply)
//   queue (buildqueue.js): dựng dần từng ô chunk m, gần máy quay trước; onBuilt(khối) khi mỗi ô xong (vd gs.add)
// Mỗi ô gộp hết cây + xương thành 1 khối (1 lệnh vẽ), bùn 1 khối nữa.
import { THREE } from "./core.js";
import { rng } from "./nature.js";
import { makeNoise } from "./terrain.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const UP = new THREE.Vector3(0, 1, 0);
// thêm màu đỉnh, bỏ uv (mọi mảnh cùng thuộc tính mới gộp được)
function paint(g, c) {
  g.deleteAttribute("uv");
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set(c, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
}
// đoạn thân / cành từ a tới b, bán kính r0 -> r1
function limb(parts, a, b, r0, r1, col, seg = 5) {
  const v = b.clone().sub(a), L = v.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, v.normalize())).translate(a.x, a.y, a.z);
  parts.push(paint(g, col));
}
const BARK = [[0.17, 0.15, 0.13], [0.21, 0.19, 0.17], [0.13, 0.12, 0.11]];   // vỏ cây chết xám nâu (tuyến tính)
const BONE = [0.62, 0.58, 0.48], BONE_D = [0.45, 0.41, 0.33];

// Cây khô: thân nghiêng, cành trơ chĩa lên (2-3 tầng), ngọn gãy cụt; split: chẻ đôi từ thấp
function deadTreeGeo(R, h, { split = false } = {}) {
  const parts = [], col = BARK[Math.floor(R() * 3)];
  const grow = (p, dir, len, r, lv) => {
    const end = p.clone().addScaledVector(dir, len);
    limb(parts, p, end, r, r * 0.62, col, lv > 1 ? 6 : 4);
    if (lv <= 0) return;
    const nb = lv === 2 ? 3 + Math.floor(R() * 3) : 1 + Math.floor(R() * 3);
    for (let k = 0; k < nb; k++) {
      const t = 0.45 + R() * 0.55, at = p.clone().lerp(end, t);
      const d = dir.clone().add(new THREE.Vector3((R() - 0.5) * 1.8, 0.35 + R() * 0.5, (R() - 0.5) * 1.8)).normalize();
      grow(at, d, len * (0.45 + R() * 0.25), r * (0.5 + R() * 0.15) * (1 - t * 0.3), lv - 1);
    }
  };
  const lean = new THREE.Vector3((R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.3).normalize(), r0 = h * 0.045;
  if (split) [-1, 1].forEach((s) => grow(new THREE.Vector3(0, h * 0.2, 0), lean.clone().add(new THREE.Vector3(s * 0.35, 0, (R() - 0.5) * 0.3)).normalize(), h * 0.75, r0 * 0.75, 2));
  else grow(new THREE.Vector3(0, -0.3, 0), lean, h, r0, 2);
  if (split) limb(parts, new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, h * 0.22, 0), r0, r0 * 0.9, col, 6);
  for (let k = 0; k < 4; k++) {                                            // rễ trồi lên mặt đất
    const a = (k / 4) * Math.PI * 2 + R(), d = new THREE.Vector3(Math.cos(a), -0.35, Math.sin(a)).normalize();
    limb(parts, new THREE.Vector3(0, 0.35, 0), new THREE.Vector3(0, 0.35, 0).addScaledVector(d, h * 0.12), r0 * 0.7, r0 * 0.15, col, 4);
  }
  return mergeGeometries(parts);
}
// Gốc gãy: thân to cụt, đầu gãy lởm chởm
function snagGeo(R, h) {
  const parts = [], col = BARK[Math.floor(R() * 3)], r = 0.35 + R() * 0.25;
  limb(parts, new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((R() - 0.5) * 0.4, h, (R() - 0.5) * 0.4), r, r * 0.8, col, 7);
  for (let k = 0; k < 3; k++) { const a = R() * 6.28; limb(parts, new THREE.Vector3(0, h - 0.3, 0), new THREE.Vector3(Math.cos(a) * 0.25, h + 0.4 + R() * 0.8, Math.sin(a) * 0.25), r * 0.4, 0.02, col, 4); }   // dăm gãy
  if (R() < 0.6) limb(parts, new THREE.Vector3(0, h * 0.6, 0), new THREE.Vector3(1.2 + R(), h * 0.6 + 1.2, (R() - 0.5)), r * 0.35, r * 0.15, col, 4);
  return mergeGeometries(parts);
}
// Khúc gỗ đổ nằm ngang (nửa chìm), còn vài cành cụt
function logGeo(R, len) {
  const parts = [], col = BARK[Math.floor(R() * 3)], r = 0.3 + R() * 0.2;
  limb(parts, new THREE.Vector3(-len / 2, r * 0.6, 0), new THREE.Vector3(len / 2, r * 0.5, (R() - 0.5) * 0.6), r, r * 0.75, col, 7);
  for (let k = 0; k < 3; k++) { const x = (R() - 0.5) * len * 0.8; limb(parts, new THREE.Vector3(x, r, 0), new THREE.Vector3(x + (R() - 0.5), r + 0.8 + R(), (R() - 0.5)), r * 0.3, r * 0.1, col, 4); }
  return mergeGeometries(parts);
}
// Sọ thú có sừng (gốc ở mặt đất, mõm hướng +x)
function skullGeo(R, s = 1) {
  const parts = [];
  parts.push(paint(new THREE.SphereGeometry(0.3 * s, 8, 6).scale(1.1, 0.8, 0.9).translate(0, 0.22 * s, 0), BONE));
  parts.push(paint(new THREE.BoxGeometry(0.45 * s, 0.18 * s, 0.24 * s).translate(0.38 * s, 0.14 * s, 0), BONE));
  parts.push(paint(new THREE.SphereGeometry(0.07 * s, 5, 4).translate(0.12 * s, 0.3 * s, 0.13 * s), [0.05, 0.05, 0.04]));   // hốc mắt
  parts.push(paint(new THREE.SphereGeometry(0.07 * s, 5, 4).translate(0.12 * s, 0.3 * s, -0.13 * s), [0.05, 0.05, 0.04]));
  [-1, 1].forEach((side) => {                                              // sừng cong 3 khúc
    let p = new THREE.Vector3(-0.05 * s, 0.4 * s, side * 0.2 * s), d = new THREE.Vector3(-0.3, 0.5, side).normalize(), r = 0.07 * s;
    for (let k = 0; k < 3; k++) { const q = p.clone().addScaledVector(d, 0.28 * s); limb(parts, p, q, r, r * 0.65, BONE_D, 5); p = q; r *= 0.65; d.add(new THREE.Vector3(-0.3, 0.25, -side * 0.3)).normalize(); }
  });
  return mergeGeometries(parts);
}
// Bộ sườn: xương sống + các cặp xương sườn cong vòm (nửa chìm trong đất), s = cỡ (1: thú lớn ~3 m, 4: thú khổng lồ)
function ribcageGeo(R, s = 1) {
  const parts = [], n = 6 + Math.floor(R() * 4), L = 2.6 * s;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i / (n - 1)) * L, h = (0.55 + 0.45 * Math.sin((i / (n - 1)) * Math.PI)) * 0.8 * s;
    parts.push(paint(new THREE.BoxGeometry(0.16 * s, 0.14 * s, 0.14 * s).translate(x, h + 0.1 * s, 0), BONE_D));   // đốt sống
    if (R() < 0.15) continue;                                              // sườn gãy mất
    [-1, 1].forEach((side) => {                                            // sườn: cong từ xương sống xuống đất ra 2 bên (4 khúc)
      const w = h * (0.8 + R() * 0.2), end = 0.75 + R() * 0.25;
      let p = new THREE.Vector3(x, h + 0.1 * s, 0);
      for (let j = 1; j <= 4; j++) {
        const t = (j / 4) * end * (Math.PI / 2), q = new THREE.Vector3(x - 0.15 * s * (j / 4), 0.1 * s + h * Math.cos(t), side * w * Math.sin(t) * 1.15);
        limb(parts, p, q, 0.04 * s, 0.035 * s, BONE, 4); p = q;
      }
    });
  }
  return mergeGeometries(parts);
}
// Xương rải rác: vài khúc xương dài 2 đầu phình
function bonesGeo(R) {
  const parts = [];
  for (let k = 0; k < 3 + Math.floor(R() * 4); k++) {
    const a = R() * 6.28, l = 0.4 + R() * 0.6, x = (R() - 0.5) * 1.6, z = (R() - 0.5) * 1.6;
    const p = new THREE.Vector3(x, 0.05, z), q = new THREE.Vector3(x + Math.cos(a) * l, 0.05 + R() * 0.1, z + Math.sin(a) * l);
    limb(parts, p, q, 0.035, 0.035, BONE, 4);
    [p, q].forEach((e) => parts.push(paint(new THREE.SphereGeometry(0.06, 5, 4).translate(e.x, e.y, e.z), BONE)));
  }
  return mergeGeometries(parts);
}
// ảnh mép mềm cho vũng bùn (trắng giữa, mờ dần ra mép, mép lởm chởm)
let mudTex = null;
function mudTexture() {
  if (mudTex) return mudTex;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), N = makeNoise(4), im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const dx = x / 64 - 1, dy = y / 64 - 1, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy) * (1 + 0.25 * N.fbm(Math.cos(a) * 2 + 3, Math.sin(a) * 2, 3));
    const al = (1 - THREE.MathUtils.smoothstep(d, 0.6, 1)) * 255, wet = 200 + 55 * (1 - THREE.MathUtils.smoothstep(d, 0.2, 0.8));
    im.data.set([wet, wet, wet, al], (y * 128 + x) * 4);
  }
  g.putImageData(im, 0, 0);
  mudTex = new THREE.CanvasTexture(c); mudTex.colorSpace = THREE.SRGBColorSpace;
  return mudTex;
}

export function deadLand({ heightAt, slopeAt = () => 0, area, depth, avoid = () => false, ponds = [], seed = 31, chunk = 150, trees = 1100, bones = 130, mud = 40, queue = null, onBuilt = () => {} } = {}) {
  const R = rng(seed), N = makeNoise(seed + 3), [x0, x1, z0, z1] = area, group = new THREE.Group(), spots = [];
  // mẫu hình (dùng chung): 6 cây, 2 cây chẻ, 3 gốc gãy, 3 khúc gỗ, 3 sọ, 3 bộ sườn, 3 đống xương, 2 bộ xương khổng lồ (sườn + sọ to)
  const P = {
    tree: [0, 1, 2, 3, 4, 5].map(() => deadTreeGeo(R, 6 + R() * 6)), split: [0, 1].map(() => deadTreeGeo(R, 7 + R() * 4, { split: true })),
    snag: [0, 1, 2].map(() => snagGeo(R, 2.5 + R() * 3)), log: [0, 1, 2].map(() => logGeo(R, 4 + R() * 4)),
    skull: [0, 1, 2].map(() => skullGeo(R, 1 + R() * 0.6)), ribs: [0, 1, 2].map(() => ribcageGeo(R, 1 + R() * 0.5)), bones: [0, 1, 2].map(() => bonesGeo(R)),
    giant: [0, 1].map(() => { const g = mergeGeometries([ribcageGeo(R, 4 + R() * 1.5), skullGeo(R, 4.5).translate(7.5, 0, 0)]); return g; }),
  };
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const chunks = new Map();                                               // "i,k" -> { items: [[geo, m4]], mud: [[x, z, r]] }
  const cell = (x, z) => { const k = `${Math.floor(x / chunk)},${Math.floor(z / chunk)}`; if (!chunks.has(k)) chunks.set(k, { items: [], mud: [], cx: (Math.floor(x / chunk) + 0.5) * chunk, cz: (Math.floor(z / chunk) + 0.5) * chunk }); return chunks.get(k); };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const place = (geo, x, z, s, ry, sink = 0, tilt = 0) => {
    q.setFromEuler(new THREE.Euler(tilt * (R() - 0.5), ry, tilt * (R() - 0.5), "YXZ"));
    cell(x, z).items.push([geo, m4.compose(pos.set(x, heightAt(x, z) - sink, z), q, sc.setScalar(s)).clone()]);
  };
  const free = (x, z, r) => x > x0 && x < x1 && z > z0 && z < z1 && !avoid(x, z) && slopeAt(x, z) < 0.5 && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r * 1.25 + r + 1) && !spots.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr + r + 1.5);
  const sample = () => {
    if (ponds.length && R() < 0.3) { const p = pick(ponds), a = R() * 6.28, d = p.r + 3 + R() * 18; return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d]; }   // quanh ao: rậm cây chết
    return [x0 + R() * (x1 - x0), z0 + R() * (z1 - z0)];
  };
  // cây: càng sâu càng dày; mọc thành cụm rừng chết xen bãi trống (nhiễu); vài cây khô to sừng sững
  for (let i = 0, n = 0; i < trees * 8 && n < trees; i++) {
    const [x, z] = sample(), d = depth(x, z), patch = 0.12 + 1.1 * THREE.MathUtils.smoothstep(N.fbm(x / 80, z / 80, 3), -0.2, 0.25);
    if (R() > Math.min(1, (0.25 + d) * patch) || !free(x, z, 1)) continue;
    n++;
    const k = R(), ry = R() * 6.28;
    if (k < 0.06) { const s = 1.5 + R() * 0.6; place(pick(P.tree), x, z, s, ry, 0, 0.06); spots.push([x, z, 0.5 * s]); }
    else if (k < 0.57) { const s = 0.75 + R() * 0.55; place(pick(P.tree), x, z, s, ry, 0, 0.12); spots.push([x, z, 0.45 * s]); }
    else if (k < 0.68) { place(pick(P.split), x, z, 0.9 + R() * 0.3, ry, 0, 0.1); spots.push([x, z, 0.5]); }
    else if (k < 0.85) { place(pick(P.snag), x, z, 0.9 + R() * 0.4, ry); spots.push([x, z, 0.5]); }
    else place(pick(P.log), x, z, 0.9 + R() * 0.4, ry, 0.15);
  }
  // xương: sọ, bộ sườn, đống xương; vài bộ xương khổng lồ chỗ sâu nhất
  for (let i = 0, n = 0; i < bones * 6 && n < bones; i++) {
    const [x, z] = sample(), d = depth(x, z);
    if (R() > d || !free(x, z, 1.5)) continue;
    n++;
    const k = R(), ry = R() * 6.28;
    if (k < 0.35) place(pick(P.skull), x, z, 0.9 + R() * 0.4, ry, 0.05, 0.4);
    else if (k < 0.6) place(pick(P.ribs), x, z, 0.9 + R() * 0.5, ry, 0.15, 0.15);
    else place(pick(P.bones), x, z, 1, ry);
  }
  for (let i = 0, n = 0; i < 400 && n < 5; i++) {
    const [x, z] = [x0 + R() * (x1 - x0), z0 + R() * (z1 - z0)];
    if (depth(x, z) < 0.65 || !free(x, z, 10)) continue;
    n++;
    place(pick(P.giant), x, z, 1, R() * 6.28, 0.6, 0.06);
    spots.push([x, z, 6]);
  }
  // bùn: viền mỗi ao vài vũng + vũng rải rác chỗ trũng
  for (const p of ponds) for (let k = 0; k < 3 + Math.floor(R() * 4); k++) { const a = R() * 6.28, d = p.r * (1.25 + R() * 0.3); /* trên bờ, không đè mặt nước */ cell(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d).mud.push([p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, Math.min(p.r * 0.2, 2.5) + R() * 3]); }
  for (let i = 0, n = 0; i < mud * 6 && n < mud; i++) { const [x, z] = sample(); if (R() > depth(x, z) || !free(x, z, 2)) continue; n++; cell(x, z).mud.push([x, z, 2.5 + R() * 5]); }

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mudMat = new THREE.MeshStandardMaterial({ map: mudTexture(), color: 0x6a5a44, roughness: 0.3, metalness: 0.1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const build = (c) => {
    if (c.items.length) {
      const m = new THREE.Mesh(mergeGeometries(c.items.map(([g, mm]) => g.clone().applyMatrix4(mm))), material);
      m.name = "deadland"; group.add(m); onBuilt(m);
    }
    if (c.mud.length) {                                                   // vũng bùn: tấm lưới nhỏ phủ theo mặt đất
      const gs = c.mud.map(([x, z, r]) => {
        const g = new THREE.PlaneGeometry(r * 2, r * 2, 6, 6).rotateX(-Math.PI / 2).rotateY(R() * 6.28), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const px = p.getX(i) + x, pz = p.getZ(i) + z; p.setXYZ(i, px, heightAt(px, pz) + 0.06, pz); }
        return g;
      });
      const m = new THREE.Mesh(mergeGeometries(gs), mudMat);
      m.userData.noCast = true; m.renderOrder = 2; m.name = "mud";
      group.add(m);
    }
  };
  for (const c of chunks.values()) if (queue) queue.add(() => build(c), c.cx, c.cz); else build(c);
  return { group, spots, materials: [material, mudMat] };
}
