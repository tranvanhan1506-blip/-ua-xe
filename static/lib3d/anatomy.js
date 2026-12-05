// Bộ dựng thú "giống thật": khai báo bộ xương + các khối cơ (hình nón bo tròn, hình bầu dục) gắn vào từng xương,
// các khối được hoà trộn mượt vào nhau thành MỘT lớp da liền (trường khoảng cách SDF -> lưới tam giác bằng Surface Nets),
// rồi gắn da vào xương (SkinnedMesh) để khi xương cử động thì da co giãn theo như động vật thật.
//
//   const body = buildCreature({
//     bones: [{ name, parent, at: [x, y, z] }],                 // vị trí khớp lúc đứng yên (toạ độ của con vật)
//     prims: [{ bone, a, b, ra, rb, k, tag }                    // hình nón bo tròn từ a (bán kính ra) tới b (rb)
//            | { bone, c, r: [rx, ry, rz], rotZ, k, tag }],     // hình bầu dục tâm c, bán kính r (xoay quanh trục z)
//            (sub: true -> khoét bỏ; rigid: true -> da ở khối này theo hẳn xương của nó)
//     color: (p, n, tag, t) => [r, g, b],                       // màu lông tại điểm p (pháp tuyến n, khối gần nhất tag)
//                                                               // (trả [r, g, b, ...thêm] -> các số sau thành thuộc tính đỉnh "ext" cho shader riêng)
//     cell: 0.025,                                              // độ mịn lưới (m)
//     skinBone: (p, prim) => tên xương | null                   // (tuỳ chọn) bắt đỉnh da ở p theo hẳn 1 xương
//     material: { sheen, rough },
//     lod: 2.5,                                                 // dựng thêm da thô (ô to gấp lod lần) cho bản nhẹ ở xa; 0 = không
//   })  -> { mesh (SkinnedMesh), bones: { tên: THREE.Bone }, rest, attach, tags: { id: Uint8Array (mỗi đỉnh), names } }
//   mesh.userData.geoHi / geoLo: da mịn / da thô cùng bộ xương - lod.js đổi qua lại theo khoảng cách (cử động giữ nguyên)
// Hình dạng (geometry) được lưu lại theo key nên con thứ 2 cùng loài dựng rất nhanh.
import { THREE } from "./core.js";
import { unwrap, expand, bake, normalFromHeight, halfSize } from "./uvatlas.js";
import { cachedPixels, hasCached } from "./texcache.js";
import { simplifyMesh } from "./simplify.js";

// ---------- Lưu sẵn hình đã dựng vào trình duyệt (IndexedDB) để lần mở sau không phải tính lại ----------
const DB_NAME = "creatures", STORE = "geo";
const saved = new Map();
let db = null;
// Mở kho + đọc hết hình đã lưu; quá 1,5 giây (trình duyệt chặn / chế độ riêng tư...) thì bỏ qua, tự dựng như thường
const loadSaved = async () => {
  const d = await new Promise((ok, fail) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  await new Promise((ok) => {
    const tx = d.transaction(STORE, "readonly"), req = tx.objectStore(STORE).openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { saved.set(c.key, c.value); c.continue(); } else ok(); };
    req.onerror = () => ok();
  });
  return d;
};
try { db = await Promise.race([loadSaved(), new Promise((ok) => setTimeout(() => ok(null), 1500))]); } catch { db = null; }
export const cacheInfo = () => `${saved.size} hình đã lưu, kho ${db ? "mở được" : "không mở được"}`;
function remember(key, value) {
  saved.set(key, value);
  if (!db) return;
  try { db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key); } catch { /* bỏ qua */ }
}
// Mã băm ngắn của 1 chuỗi (để biết thông số con vật có đổi không)
export function hashText(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

// ---------- Hàm khoảng cách ----------
function sdRoundCone(px, py, pz, a, b, r1, r2) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
function sdEllipsoid(px, py, pz, c, r, rotZ = 0) {
  let x = px - c[0], y = py - c[1];
  const z = pz - c[2];
  if (rotZ) { const cs = Math.cos(-rotZ), sn = Math.sin(-rotZ); [x, y] = [x * cs - y * sn, x * sn + y * cs]; }
  const ax = x / r[0], ay = y / r[1], az = z / r[2], bx = ax / r[0], by = ay / r[1], bz = az / r[2];   // (Math.hypot rất chậm -> dùng sqrt)
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az), k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
}
const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

function primDist(p, x, y, z) {
  const d = p.c ? sdEllipsoid(x, y, z, p.c, p.r, p.rotZ) : sdRoundCone(x, y, z, p.a, p.b, p.ra, p.rb);
  // noise: [độ xù (m), tần số] -> bề mặt lởm chởm như bờm / lông dày
  return p.noise ? d - p.noise[0] * (fbm3(x * p.noise[1], y * p.noise[1] * 0.6, z * p.noise[1]) - 0.35) : d;
}
function primBox(p) {
  const pad = (p.k || 0) + 0.01 + (p.noise ? p.noise[0] : 0);
  if (p.c) { const m = Math.max(...p.r) + pad; return [p.c[0] - m, p.c[1] - m, p.c[2] - m, p.c[0] + m, p.c[1] + m, p.c[2] + m]; }
  const m = Math.max(p.ra, p.rb) + pad;
  return [Math.min(p.a[0], p.b[0]) - m, Math.min(p.a[1], p.b[1]) - m, Math.min(p.a[2], p.b[2]) - m, Math.max(p.a[0], p.b[0]) + m, Math.max(p.a[1], p.b[1]) + m, Math.max(p.a[2], p.b[2]) + m];
}
// Vị trí dọc theo khối (0 ở đầu a / tâm, 1 ở đầu b) - dùng để tô hoa văn theo chiều dài khối
function primT(p, x, y, z) {
  if (p.c) return 0.5;
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2];
  return Math.max(0, Math.min(1, ((x - p.a[0]) * bx + (y - p.a[1]) * by + (z - p.a[2]) * bz) / (bx * bx + by * by + bz * bz)));
}

// ---------- Trường khoảng cách trên lưới + Surface Nets ----------
function polygonize(prims, cell) {
  const boxes = prims.map(primBox);
  const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b[i])) - cell * 2);
  const hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b[i + 3])) + cell * 2);
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const F = new Float32Array(nx * ny * nz).fill(1e3);
  const id = (i, j, k) => (k * ny + j) * nx + i;
  // Mỗi khối chỉ tính trong hộp bao của nó (nhanh hơn rất nhiều so với tính mọi khối ở mọi điểm)
  prims.forEach((p, n) => {
    const b = boxes[n], k = p.k ?? 0.02;
    const i0 = Math.max(0, Math.floor((b[0] - lo[0]) / cell)), i1 = Math.min(nx - 1, Math.ceil((b[3] - lo[0]) / cell));
    const j0 = Math.max(0, Math.floor((b[1] - lo[1]) / cell)), j1 = Math.min(ny - 1, Math.ceil((b[4] - lo[1]) / cell));
    const k0 = Math.max(0, Math.floor((b[2] - lo[2]) / cell)), k1 = Math.min(nz - 1, Math.ceil((b[5] - lo[2]) / cell));
    for (let kk = k0; kk <= k1; kk++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = id(i, j, kk), d = primDist(p, lo[0] + i * cell, lo[1] + j * cell, lo[2] + kk * cell);
      F[q] = p.sub ? Math.max(F[q], -d) : smin(F[q], d, k);
    }
  });
  // Mỗi ô có đổi dấu -> 1 đỉnh (trung bình các điểm cắt trên 12 cạnh)
  const vIndex = new Int32Array(nx * ny * nz).fill(-1), pos = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) { cv[c] = F[id(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (cv[c] < 0) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t); sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t);
      n++;
    }
    vIndex[id(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / n) * cell, lo[1] + (j + sy / n) * cell, lo[2] + (k + sz / n) * cell);
  }
  // Mỗi cạnh lưới có đổi dấu -> 1 mặt tứ giác nối 4 ô quanh cạnh
  const idx = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {      // cạnh theo x
    const f0 = F[id(i, j, k)] < 0, f1 = F[id(i + 1, j, k)] < 0;
    if (f0 !== f1) quad(vIndex[id(i, j - 1, k - 1)], vIndex[id(i, j, k - 1)], vIndex[id(i, j, k)], vIndex[id(i, j - 1, k)], f0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {      // cạnh theo y
    const f0 = F[id(i, j, k)] < 0, f1 = F[id(i, j + 1, k)] < 0;
    if (f0 !== f1) quad(vIndex[id(i - 1, j, k - 1)], vIndex[id(i - 1, j, k)], vIndex[id(i, j, k)], vIndex[id(i, j, k - 1)], f0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {      // cạnh theo z
    const f0 = F[id(i, j, k)] < 0, f1 = F[id(i, j, k + 1)] < 0;
    if (f0 !== f1) quad(vIndex[id(i - 1, j - 1, k)], vIndex[id(i, j - 1, k)], vIndex[id(i, j, k)], vIndex[id(i - 1, j, k)], f0);
  }
  return { pos, idx };
}

// Khoảng cách tới toàn bộ hình (để tính pháp tuyến mượt + kéo đỉnh về đúng mặt da)
function fieldAt(prims, x, y, z, boxes) {
  let f = 1e3;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if (boxes) { const b = boxes[i]; if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) continue; }   // ngoài hộp bao: khối này không ảnh hưởng
    const d = primDist(p, x, y, z); f = p.sub ? Math.max(f, -d) : smin(f, d, p.k ?? 0.02);
  }
  return f;
}

// Giá trị trường khoảng cách của cả bộ khối tại p (< 0: trong da) - để tìm điểm mặt da trước khi dựng (vd: khoét hốc mắt)
export const skinField = (prims, p) => fieldAt(prims, p[0], p[1], p[2], prims.map(primBox));

const geoCache = new Map();
function buildGeometry(key, prims, cell, simplify = null) {
  if (key && geoCache.has(key)) return geoCache.get(key);
  let { pos, idx } = polygonize(prims, cell);
  let n = pos.length / 3, nrm = new Float32Array(n * 3);
  const e = cell * 0.5;
  const boxes = prims.map(primBox);
  const F = (x, y, z) => fieldAt(prims, x, y, z, boxes);
  for (let v = 0; v < n; v++) {
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    for (let it = 0; it < 1; it++) {                                   // kéo đỉnh về đúng mặt da (1 bước Newton)
      const f = F(x, y, z);
      const gx = F(x + e, y, z) - F(x - e, y, z), gy = F(x, y + e, z) - F(x, y - e, z), gz = F(x, y, z + e) - F(x, y, z - e);
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      const step = Math.max(-cell * 0.5, Math.min(cell * 0.5, f));
      x -= (gx / gl) * step; y -= (gy / gl) * step; z -= (gz / gl) * step;
      nrm[v * 3] = gx / gl; nrm[v * 3 + 1] = gy / gl; nrm[v * 3 + 2] = gz / gl;
    }
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
  }
  if (simplify) {                                                      // bản nhẹ: gọt lưới mịn còn simplify.tris tam giác (giữ hình khối, simplify.weight ưu tiên vùng)
    const t0 = performance.now(), r = simplifyMesh(pos, idx, simplify.tris, { weight: simplify.weight });
    const nn = new Float32Array(r.keep.length * 3); r.keep.forEach((v, i) => nn.set(nrm.subarray(v * 3, v * 3 + 3), i * 3));
    console.log(`[gọt lưới] ${idx.length / 3} -> ${r.idx.length / 3} tam giác, ${Math.round(performance.now() - t0)} ms`);
    pos = Array.from(r.pos); idx = Array.from(r.idx); nrm = nn; n = r.keep.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  const out = { g, n };
  if (key) geoCache.set(key, out);
  return out;
}

// Nhiễu 3D đơn giản (giá trị) - dùng cho màu lông
export function noise3(x, y, z) {
  const fl = Math.floor, fx = fl(x), fy = fl(y), fz = fl(z), ux = x - fx, uy = y - fy, uz = z - fz;
  const h = (i, j, k) => { let s = (i * 374761393 + j * 668265263 + k * 1442695040888963) | 0; s = (s ^ (s >>> 13)) * 1274126177; return ((s ^ (s >>> 16)) >>> 0) / 4294967295; };
  const sm = (t) => t * t * (3 - 2 * t), a = sm(ux), b = sm(uy), c = sm(uz);
  const L = (p, q, t) => p + (q - p) * t;
  return L(L(L(h(fx, fy, fz), h(fx + 1, fy, fz), a), L(h(fx, fy + 1, fz), h(fx + 1, fy + 1, fz), a), b), L(L(h(fx, fy, fz + 1), h(fx + 1, fy, fz + 1), a), L(h(fx, fy + 1, fz + 1), h(fx + 1, fy + 1, fz + 1), a), b), c);
}
export const fbm3 = (x, y, z, o = 3) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise3(x * f, y * f, z * f); a *= 0.5; f *= 2.03; } return s; };
// Ô Voronoi 3D: [khoảng cách tới tâm gần nhất, tới tâm gần thứ 2] - dùng cho đốm, mảng (hươu cao cổ, báo)
export function worley3(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  let d1 = 9, d2 = 9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const cx = fx + i, cy = fy + j, cz = fz + k;
    const r1 = noise3(cx * 7.13 + 0.5, cy * 3.71 + 0.5, cz * 5.37 + 0.5), r2 = noise3(cx * 2.31 + 9.5, cy * 6.17 + 1.5, cz * 4.73 + 3.5), r3 = noise3(cx * 5.77 + 4.5, cy * 1.93 + 7.5, cz * 8.11 + 2.5);
    const dx = cx + r1 - x, dy = cy + r2 - y, dz = cz + r3 - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return [d1, d2];
}

// ---------- Dựng con vật ----------
const matCache = new Map();
function computeSkin(boneDefs, prims, color, cell, soft, skinBone, simplify = null) {
  const { g: geo, n } = buildGeometry(null, prims, cell, simplify);
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  // Gắn da vào xương: mỗi đỉnh theo tối đa 4 xương gần nhất (trọng số mềm theo khoảng cách tới khối cơ)
  const boneIndex = new Map(boneDefs.map((b, i) => [b.name, i]));
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), col = new Float32Array(n * 3);
  const tagNames = [...new Set(prims.map((p) => p.tag || ""))], tg = new Uint8Array(n);
  const pi = new Uint16Array(n);                                       // khối gần nhất ở mỗi đỉnh (để nướng ảnh da)   // bộ phận (tag) của khối gần nhất ở mỗi đỉnh - để mọc lông theo vùng
  let ext = null;                                                      // màu trả về hơn 3 số -> phần thừa là dữ liệu thêm (thuộc tính "ext")
  const boxes = prims.map(primBox);
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
    const ws = new Map();
    let best = Infinity, bp = prims[0], bi0 = 0;
    const ds = [];
    prims.forEach((p, i) => {
      if (p.sub) return;
      const b = boxes[i];
      if (x < b[0] - 0.1 || x > b[3] + 0.1 || y < b[1] - 0.1 || y > b[4] + 0.1 || z < b[2] - 0.1 || z > b[5] + 0.1) return;
      const d = primDist(p, x, y, z);
      ds.push([d, p]);
      if (d < best) { best = d; bp = p; bi0 = i; }
    });
    const forced = skinBone ? skinBone([x, y, z], bp) : null;          // loài tự chọn xương theo vị trí (vd: dưới khe miệng -> hàm)
    if (forced) ws.set(boneIndex.get(forced) ?? 0, 1);
    else if (bp.rigid) ws.set(boneIndex.get(bp.bone) ?? 0, 1);        // khối "cứng" (hàm, mõm): đỉnh theo hẳn 1 xương, không kéo theo xương bên cạnh
    else ds.forEach(([d, p]) => { const w = Math.exp(-(d - best) / soft); const bi = boneIndex.get(p.bone) ?? 0; ws.set(bi, (ws.get(bi) || 0) + w); });
    const top = [...ws.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
    top.forEach(([bi, w], k) => { si[v * 4 + k] = bi; sw[v * 4 + k] = w / sum; });
    if (!top.length) sw[v * 4] = 1;
    tg[v] = tagNames.indexOf(bp.tag || ""); pi[v] = bi0;
    const c = color([x, y, z], [nrm.getX(v), nrm.getY(v), nrm.getZ(v)], bp.tag || "", primT(bp, x, y, z), bp);
    col.set(c.length > 3 ? c.slice(0, 3) : c, v * 3);
    if (c.length > 3) { const k = c.length - 3; ext ??= new Float32Array(n * k); for (let j = 0; j < k; j++) ext[v * k + j] = c[3 + j]; }
  }
  const idx = geo.index.array;
  return { pos: new Float32Array(pos.array), nrm: new Float32Array(nrm.array), idx: idx.length > 65535 * 3 || n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), si, sw, col, ext, tg, tagNames, pi };
}


function skinData(key, salt, boneDefs, prims, color, cell, soft, skinBone, needPi = false, simplify = null) {
  const ck = key ? `${key}:${hashText(salt + JSON.stringify(prims) + cell + soft)}` : null;
  let data = ck ? saved.get(ck) : null;
  if (!data || (needPi && !data.pi)) {
    data = computeSkin(boneDefs, prims, color, cell, soft, skinBone, simplify);
    if (ck) remember(ck, data);
  }
  return data;
}
// Chỉ lấy lưới da liền + trọng số xương (không dựng SkinnedMesh) - cho người vẽ cả đám (soldier.js tự gộp vào khối hình mẫu)
//   -> { pos, nrm, idx, si (chỉ số trong bones), sw, pi (khối gần nhất mỗi đỉnh) } · lưu IndexedDB theo key như thú
export const skinMeshData = ({ key, salt = "", bones, prims, cell, soft = 0.03 }) => skinData(key, salt, bones, prims, () => [1, 1, 1], cell, soft, null, true);
function skinGeometry(data) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(data.pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(data.nrm, 3));
  geo.setIndex(new THREE.BufferAttribute(data.idx, 1));
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(data.si, 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(data.sw, 4));
  geo.setAttribute("color", new THREE.BufferAttribute(data.col, 3));
  if (data.ext) geo.setAttribute("ext", new THREE.BufferAttribute(data.ext, data.ext.length / (data.pos.length / 3)));
  if (data.uv) geo.setAttribute("uv", new THREE.BufferAttribute(data.uv, 2));
  geo.computeBoundingSphere();
  return geo;
}

// Da dán ảnh: trải phẳng lưới da mịn + nướng màu (đúng hàm color) vào 1 ảnh vuông `size` điểm.
// Ảnh lấy theo thứ tự: file PNG vẽ sẵn (static/tex/skin-*.png, đọc qua texcache.js) -> kho IndexedDB -> nướng tại chỗ (chậm, vài giây).
// Lưới đã tách đỉnh lưu IndexedDB; ảnh dùng chung cho cả đàn cùng loài.
// Vẽ sẵn file: python tools/bake_skins.py (mở static/bake_skins.html, gọi onSkinBaked cho mỗi ảnh vừa nướng)
export const SKIN_VERSION = 2;                                         // 2: ảnh nổi nửa cỡ                                         // đổi cách trải phẳng / nướng -> tăng số này để vẽ lại hết
let onSkinBaked = null;
export const setSkinBaked = (fn) => { onSkinBaked = fn; };
export const reportSkin = (name, img, size) => onSkinBaked?.(name, img, size);   // ảnh nướng thêm ở nơi khác (vảy quái vật: monsters.js) -> công cụ vẽ sẵn ghi file
const texCache = new Map(), bakedMem = new Map();
function texturedSkin(key, salt, boneDefs, prims, color, cell, soft, skinBone, size, bump = null, bumpK = 1, simplify = null) {
  const ck = key ? `${key}:tex${size}${bump ? "b" + bumpK : ""}v${SKIN_VERSION}:${hashText(salt + JSON.stringify(prims) + cell + soft)}` : null;
  if (ck && texCache.has(ck)) return texCache.get(ck);
  const fk = key ? `skin-${key.split("_")[0]}-${hashText(`${size}${bump ? "b" + bumpK : ""}v${SKIN_VERSION}` + salt.replace(/"key":"[^"]*"/, "") + JSON.stringify(prims) + cell + soft)}` : null;   // tên file: theo hình dạng (đực / cái giống hệt nhau thì chung 1 file)
  let d = ck ? saved.get(ck) : null;
  const t0 = performance.now();
  if (!d) {
    const base = skinData(key, salt, boneDefs, prims, color, cell, soft, skinBone, true, simplify);
    const U = unwrap(base.pos, base.idx, { size });
    const nv = base.pos.length / 3, r = U.remap;
    d = { pos: expand(base.pos, r, 3), nrm: expand(base.nrm, r, 3), si: expand(base.si, r, 4), sw: expand(base.sw, r, 4), col: expand(base.col, r, 3),
      ext: base.ext ? expand(base.ext, r, base.ext.length / nv) : null, tg: expand(base.tg, r, 1), pi: expand(base.pi, r, 1), tagNames: base.tagNames,
      uv: U.uv, idx: r.length > 65535 ? U.idx : Uint16Array.from(U.idx), size, density: U.density, charts: U.charts };
  }
  if (fk && !d.img && hasCached(fk + "-s") && hasCached(fk + "-sn")) {   // quái vật: đã có ảnh vảy nướng sẵn (gồm cả màu nền) -> khỏi đọc / nướng ảnh màu nền
    const tiny = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); tiny.needsUpdate = true;
    tiny.userData.size = size;                                         // scaleSkin đọc cỡ ảnh từ đây
    if (ck && !saved.has(ck)) remember(ck, { ...d, img: null, nmap: null });
    const out = { data: d, tex: tiny, nmap: null, fk };
    if (ck) texCache.set(ck, out);
    return out;
  }
  const mem = fk && bakedMem.get(fk);                                  // biến thể khác tên nhưng cùng hình (đực / cái) đã nướng trong phiên này
  let img = d.img ?? mem?.[0] ?? (fk && cachedPixels(fk + "-c")), nmap = d.nmap ?? mem?.[1] ?? (fk && bump ? cachedPixels(fk + "-n") : null);
  let how = d.img ? "kho" : img ? "file" : "";
  if (!img || (bump && !nmap)) {
    const vi = d.idx;
    const prOf = (t, w0, w1, w2) => prims[d.pi[vi[t * 3 + (w0 >= w1 && w0 >= w2 ? 0 : w1 >= w2 ? 1 : 2)]]];
    const B = bake({ pos: d.pos, nrm: d.nrm, idx: vi, uv: d.uv, size, shade: (p, n, t, w0, w1, w2) => {
      const pr = prOf(t, w0, w1, w2);
      return color(p, n, pr.tag || "", primT(pr, p[0], p[1], p[2]), pr);
    }, height: bump ? (p, n, t, w0, w1, w2) => bump(p, n, prOf(t, w0, w1, w2).tag || "") : null });
    if (bump) { img = B.img; nmap = halfSize(normalFromHeight(B.height, size, d.density, bumpK), size); } else img = B;   // ảnh nổi: nửa cỡ ảnh màu
    d.img = img; d.nmap = nmap; how = "nướng";
    if (fk) bakedMem.set(fk, [img, nmap]);
    if (onSkinBaked && fk) { onSkinBaked(fk + "-c", img, size); if (nmap) onSkinBaked(fk + "-n", nmap, size >> 1); }
  }
  if (ck && !saved.has(ck)) remember(ck, how === "file" ? { ...d, img: null, nmap: null } : d);   // ảnh có file thì kho chỉ giữ lưới
  else if (ck && how === "nướng") remember(ck, d);
  console.log(`[da dán ảnh] ${key}: ${d.charts} mảnh, ${d.pos.length / 3} đỉnh, ${size}px, ảnh từ ${how}, ${Math.round(performance.now() - t0)} ms`);
  d = { ...d, img, nmap };
  const tex = new THREE.DataTexture(d.img, d.size, d.size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4; tex.needsUpdate = true;
  let nTex = null;
  if (d.nmap) {
    const ns = Math.round(Math.sqrt(d.nmap.length / 4));
    nTex = new THREE.DataTexture(d.nmap, ns, ns, THREE.RGBAFormat);
    nTex.generateMipmaps = true; nTex.minFilter = THREE.LinearMipmapLinearFilter; nTex.magFilter = THREE.LinearFilter; nTex.anisotropy = 4; nTex.needsUpdate = true;
  }
  const out = { data: d, tex, nmap: nTex, fk };
  if (ck) texCache.set(ck, out);
  return out;
}

export function buildCreature({ key = null, salt = "", bones: boneDefs, prims, color, cell = 0.025, material = {}, soft = 0.035, skinBone = null, lod = 2.5, texture = null, simplify = null }) {
  // simplify: { tris, weight(x, y, z) } -> dựng lưới mịn rồi gọt còn ~tris tam giác (simplify.js), trước khi gắn xương / trải ảnh
  if (simplify) salt += `|gọt${simplify.tris}:${simplify.weight ?? ""}`;   // khoá kho lưu khác bản đủ
  if (texture?.cellK) cell *= texture.cellK;                          // da dán ảnh: lưới thưa hơn (chi tiết nằm trong ảnh)
  const TX = texture ? texturedSkin(key, salt, boneDefs, prims, color, cell, soft, skinBone, texture.size ?? 1024, texture.bump, texture.bumpK, simplify) : null;
  const data = TX ? TX.data : skinData(key, salt, boneDefs, prims, color, cell, soft, skinBone, false, simplify);
  const geo = skinGeometry(data);

  // Xương: vị trí tương đối so với xương cha
  const bones = {}, list = boneDefs.map((b) => { const bone = new THREE.Bone(); bone.name = b.name; bones[b.name] = bone; return bone; });
  boneDefs.forEach((b, i) => {
    const parent = b.parent ? boneDefs.find((x) => x.name === b.parent) : null;
    list[i].position.set(b.at[0] - (parent ? parent.at[0] : 0), b.at[1] - (parent ? parent.at[1] : 0), b.at[2] - (parent ? parent.at[2] : 0));
    if (parent) bones[parent.name].add(list[i]);
  });
  const mk = JSON.stringify(material);
  if (!matCache.has(mk)) matCache.set(mk, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: material.rough ?? 0.85, sheen: material.sheen ?? 0.6, sheenRoughness: 0.7, sheenColor: new THREE.Color(material.sheenColor ?? 0xffffff), metalness: 0 }));
  let mat = matCache.get(mk);
  if (TX) {                                                            // da dán ảnh: màu lấy từ ảnh, không theo đỉnh
    const tk = mk + key + (texture.size ?? 1024) + (texture.bump ? "b" : "");
    if (!matCache.has(tk)) { const m = mat.clone(); m.vertexColors = false; m.map = TX.tex; if (TX.nmap) m.normalMap = TX.nmap; matCache.set(tk, m); }
    mat = matCache.get(tk);
  }
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const roots = list.filter((b, i) => !boneDefs[i].parent);
  roots.forEach((r) => mesh.add(r));
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.userData.geoHi = geo;
  if (TX) mesh.userData.skinKey = TX.fk;                               // tên file ảnh da (nướng thêm ảnh khác cùng tên gốc)
  if (lod > 0) mesh.userData.geoLo = skinGeometry(skinData(key, salt, boneDefs, prims, color, cell * lod, soft, skinBone));   // da thô cho bản nhẹ ở xa
  if (TX && lod > 0) { mesh.userData.matHi = mat; mesh.userData.matLo = matCache.get(mk); }       // ở xa: da thô tô màu theo đỉnh (không cần ảnh)
  // Gắn vật trang trí (mắt, sừng, ngà...) vào xương: at = toạ độ theo con vật lúc đứng yên
  const rest = Object.fromEntries(boneDefs.map((b) => [b.name, b.at]));
  const attach = (name, obj, at = rest[name]) => { const r = rest[name]; obj.position.set(at[0] - r[0], at[1] - r[1], at[2] - r[2]); bones[name].add(obj); return obj; };
  return { mesh, bones, rest, attach, tags: data.tg ? { id: data.tg, names: data.tagNames } : null };
}
