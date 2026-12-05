// Đá tảng nhiều dáng (tảng tròn, khối góc cạnh, phiến dẹt, tảng nứt đôi, cột nghiêng, chồng đá) cỡ từ 1 m³ tới vài trăm m³ + núi đá.
// Dáng: khối cầu ít mặt -> méo theo nhiễu -> cắt bằng vài mặt phẳng ngẫu nhiên (mặt vỡ phẳng, cạnh sắc) -> đáy phẳng cắm xuống đất.
// Đo thể tích thật của khối rồi phóng cho đúng số m³ yêu cầu. Rêu phủ mặt trên (surfaces.js topCover), màu đá lệch nhẹ từng hòn (màu đỉnh).
//   import { rock, scatterRocks, rockMountain } from "./lib3d/rocks.js";
//   scene.add(rock({ kind: "block", volume: 40, seed: 3 }));        // chân đá ở y = 0 (cắm xuống ~15% chiều cao)
//   const f = scatterRocks({ heightAt, area: [x0, x1, z0, z1], count: 60, sizes: [1, 300], avoid: (x, z) => ..., queue, onBuilt });
//   scene.add(f.group); f.near(x, z) -> khoảng cách tới mép hòn đá gần nhất (cây cỏ tránh)
//   scene.add(rockMountain({ r: 45, h: 60, seed: 2 }));           // núi đá: khối lõi + chỏm nhọn + đá tảng quanh chân
import { THREE, mergeStatic } from "./core.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { makeNoise } from "./terrain.js";
import { rng } from "./nature.js";
import { surface, topCover, SCALE } from "./surfaces.js";

export const ROCK_KINDS = ["boulder", "block", "slab", "split", "column", "stack"];
let mats = null;
const rockMat = (moss) => { mats ??= { bare: surface("rock", { vertexColors: true }) }; return moss ? (mats.moss ??= topCover(mats.bare, "moss", { from: 0.55, to: 0.85 })) : mats.bare; };
const TONES = [[1, 1, 1], [0.92, 0.91, 0.89], [1.04, 1, 0.92], [0.88, 0.9, 0.88], [0.97, 0.93, 0.86]];   // hệ số nhân ảnh đá: xám, xám ấm, xám rêu

// Khối đá đơn vị (chưa đúng cỡ): mảng đỉnh rời từng tam giác. cuts: số mặt vỡ, round: 0 góc cạnh .. 1 tròn nhẵn
function lump(R, N, { detail = 3, cuts = 6, depth = [0.55, 0.85], bumpy = 0.18, flatBottom = -0.45 }) {
  const geo = new THREE.IcosahedronGeometry(1, detail), p = geo.attributes.position, v = new THREE.Vector3();
  const planes = [];
  for (let k = 0; k < cuts; k++) {
    const n = new THREE.Vector3(R() - 0.5, (R() - 0.5) * 1.4, R() - 0.5).normalize();
    planes.push([n, depth[0] + R() * (depth[1] - depth[0])]);
  }
  const o = R() * 100;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + bumpy * (N.fbm(v.x * 1.3 + o, v.y * 1.3, 3) + N.fbm(v.y * 1.3 - o, v.z * 1.3, 3) + N.fbm(v.z * 1.3, v.x * 1.3 + o, 3)) / 1.5;
    v.multiplyScalar(k);
    for (const [n, d] of planes) { const s = v.dot(n); if (s > d) v.addScaledVector(n, d - s); }   // mặt vỡ phẳng
    if (v.y < flatBottom) v.y = flatBottom;                                                    // đáy phẳng
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

// Thể tích khối kín (tổng tứ diện có dấu) - để phóng đúng số m³
function volumeOf(geo) {
  const p = geo.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let V = 0;
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); V += a.dot(b.cross(c)) / 6; }
  return Math.abs(V);
}

// UV theo mét chiếu theo trục pháp tuyến lớn nhất của từng mặt + màu đỉnh; smooth: pháp tuyến mượt (tảng tròn) hay mặt phẳng (vỡ cạnh)
function finishGeo(geo, { smooth, tone, size }) {
  geo.deleteAttribute("normal"); geo.deleteAttribute("uv");
  if (smooth) geo = mergeVertices(geo);                          // gộp đỉnh trùng -> pháp tuyến mượt (rồi tách lại từng tam giác)
  geo.computeVertexNormals();
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position, n = geo.attributes.normal, cnt = p.count, uv = new Float32Array(cnt * 2), col = new Float32Array(cnt * 3);
  const S = Math.min(SCALE.rock, Math.max(2.5, size * 0.9)), c = new THREE.Color(...tone), fn = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), a = new THREE.Vector3();
  for (let i = 0; i < cnt; i += 3) {
    a.fromBufferAttribute(p, i); e1.fromBufferAttribute(p, i + 1).sub(a); e2.fromBufferAttribute(p, i + 2).sub(a); fn.crossVectors(e1, e2);
    const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
    for (let j = i; j < i + 3; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
      const [u, w] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y];
      uv[j * 2] = u / S; uv[j * 2 + 1] = w / S;
      const k = 0.92 + 0.16 * Math.min(1, Math.max(0, (y / size) + 0.5)) * (n.getY(j) > 0 ? 1 : 0.7);   // chân đá tối hơn
      col[j * 3] = c.r * k; col[j * 3 + 1] = c.g * k; col[j * 3 + 2] = c.b * k;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex([...Array(cnt).keys()]);                          // có chỉ số -> mergeStatic gộp được
  return geo;
}

// 1 khối theo dáng, đúng thể tích V (m³), chân ở y = 0. Trả BufferGeometry (chưa có vật liệu)
// taper: thu nhỏ dần lên đỉnh (0 = không, 0.7 = đỉnh còn 30%) - chóp núi, cột đá
export function rockGeometry({ kind = "block", volume = 10, seed = 1, taper = 0 } = {}) {
  const R = rng(seed), N = makeNoise(seed + 7);
  const L = Math.cbrt(volume), detail = L > 5 ? 4 : L > 2 ? 3 : 2;
  const parts = [];                                              // [geo, sx, sy, sz, ox, oy, oz, shear]
  const one = (opt, s, off = [0, 0, 0], shear = [0, 0]) => parts.push([lump(R, N, { detail, ...opt }), ...s, ...off, shear]);
  if (kind === "boulder") one({ cuts: 2 + Math.floor(R() * 3), depth: [0.7, 0.9], bumpy: 0.12, flatBottom: -0.5 }, [1.2, 0.8 + R() * 0.2, 1]);
  else if (kind === "block") one({ cuts: 7 + Math.floor(R() * 5), depth: [0.45, 0.75], bumpy: 0.2 }, [1.1, 0.85 + R() * 0.3, 0.95]);
  else if (kind === "slab") one({ cuts: 6, depth: [0.5, 0.8], bumpy: 0.15, flatBottom: -0.6 }, [1.7, 0.42 + R() * 0.15, 1.2], [0, 0, 0], [(R() - 0.5) * 0.3, 0]);
  else if (kind === "column") one({ cuts: 8, depth: [0.5, 0.75], bumpy: 0.2, flatBottom: -0.8 }, [0.6, 1.9 + R() * 0.6, 0.65], [0, 0, 0], [(R() - 0.5) * 0.5, (R() - 0.5) * 0.5]);
  else if (kind === "split") {                                   // tảng nứt đôi: 2 nửa của cùng 1 khối hơi tách + nghiêng ra
    const g = lump(R, N, { detail, cuts: 6, depth: [0.55, 0.8], bumpy: 0.18 }), gap = 0.06 + R() * 0.08;
    for (const side of [-1, 1]) {
      const h = g.clone(), p = h.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i); if (x * side < gap) p.setX(i, gap * side); }
      parts.push([h, 1.15, 0.9, 1, side * gap * 1.2, 0, 0, [side * 0.06, 0]]);
    }
  } else if (kind === "stack") {                                 // chồng 2-3 tảng nhỏ dần
    let y = 0, s = 1;
    for (let k = 0, n = 2 + (R() < 0.5 ? 1 : 0); k < n; k++) {
      parts.push([lump(R, N, { detail, cuts: 3 + Math.floor(R() * 3), depth: [0.6, 0.85], bumpy: 0.14, flatBottom: -0.55 }), 1.15 * s, 0.75 * s, 1.05 * s, (R() - 0.5) * 0.25 * s, y + 0.5 * s, (R() - 0.5) * 0.25 * s, [0, 0]]);
      y += 0.75 * s * 0.95; s *= 0.62 + R() * 0.15;
    }
  }
  // ghép các phần (đã co giãn, xô nghiêng) rồi phóng đúng thể tích
  const ps = [], m = new THREE.Matrix4();
  for (const [g, sx, sy, sz, ox, oy, oz, [hx, hz]] of parts) {
    m.makeScale(sx, sy, sz);
    g.applyMatrix4(m);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5 * sy; p.setXYZ(i, p.getX(i) + ox + hx * y, p.getY(i) + oy, p.getZ(i) + oz + hz * y); }
    ps.push(g);
  }
  const all = new THREE.BufferGeometry(), arr = new Float32Array(ps.reduce((a, g) => a + g.attributes.position.count * 3, 0));
  let o = 0; for (const g of ps) { arr.set(g.attributes.position.array, o); o += g.attributes.position.count * 3; }
  all.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const V = volumeOf(all);
  const k = Math.cbrt(volume / Math.max(1e-6, V));
  all.scale(k, k, k);
  all.computeBoundingBox();
  const bb = all.boundingBox, h = bb.max.y - bb.min.y;
  all.translate(0, -bb.min.y - h * 0.15, 0);                     // cắm chân xuống đất
  if (taper) { const p = all.attributes.position; for (let i = 0; i < p.count; i++) { const t = 1 - taper * Math.max(0, p.getY(i)) / h; p.setX(i, p.getX(i) * t); p.setZ(i, p.getZ(i) * t); } }
  return finishGeo(all, { smooth: kind === "boulder" || kind === "stack", tone: TONES[Math.floor(R() * TONES.length)], size: Math.max(bb.max.x - bb.min.x, h) });
}

export function rock({ kind = "block", volume = 10, seed = 1, moss = true, taper = 0 } = {}) {
  const m = new THREE.Mesh(rockGeometry({ kind, volume, seed, taper }), rockMat(moss));
  m.castShadow = m.receiveShadow = true;
  m.userData.en = "rock"; m.userData.vi = "đá tảng";
  return m;
}

// Dáng hợp với cỡ: đá nhỏ tròn / phiến, đá vừa đủ kiểu, đá to góc cạnh / cột / nứt đôi
function pickKind(V, R) {
  const r = R();
  if (V < 6) return r < 0.4 ? "boulder" : r < 0.7 ? "block" : r < 0.9 ? "slab" : "stack";
  if (V < 60) return r < 0.2 ? "boulder" : r < 0.45 ? "block" : r < 0.6 ? "slab" : r < 0.75 ? "split" : r < 0.88 ? "stack" : "column";
  return r < 0.4 ? "block" : r < 0.6 ? "split" : r < 0.8 ? "column" : "slab";
}

// Rải đá trong vùng area, cỡ từ sizes[0] tới sizes[1] m³ (nhiều hòn nhỏ, ít hòn to); hòn to có vài hòn nhỏ vây chân.
// Gộp theo ô chunk m; queue: dựng dần (gần máy quay trước), onBuilt(mesh) mỗi khối gộp xong (vẽ sẵn bóng...)
// single(o) -> true: hòn đó để riêng, không gộp (vd làm mỏ đá: đục dần thì nhỏ dần); mesh.userData.rock = { x, z, V, kind, r }
export function scatterRocks({ heightAt, area, count = 60, sizes = [1, 300], seed = 5, avoid = () => false, chunk = 120, moss = true, single = () => false, queue = null, onBuilt = () => {} } = {}) {
  const R = rng(seed), group = new THREE.Group(), list = [], spots = [];
  const [x0, x1, z0, z1] = area, lo = Math.log(sizes[0]), hi = Math.log(sizes[1]);
  const free = (x, z, r) => !avoid(x, z) && spots.every(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) > r + sr + 0.5);
  const put = (x, z, V) => {
    const kind = pickKind(V, R), r = Math.cbrt(V) * (kind === "slab" ? 1.0 : kind === "column" ? 0.45 : 0.7);
    if (!free(x, z, r)) return false;
    list.push({ x, z, V, kind, r, seed: Math.floor(R() * 1e5), ry: R() * Math.PI * 2 });
    spots.push([x, z, r]);
    return true;
  };
  for (let i = 0, tries = 0; i < count && tries < count * 20; tries++) {
    const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), V = Math.exp(lo + (hi - lo) * Math.pow(R(), 1.6));
    if (!put(x, z, V)) continue;
    i++;
    if (V > 25) for (let k = 0, n = 2 + Math.floor(R() * 3); k < n; k++) {       // hòn nhỏ vây chân hòn to
      const a = R() * Math.PI * 2, d = Math.cbrt(V) * (0.8 + R() * 0.5);
      put(x + Math.cos(a) * d, z + Math.sin(a) * d, Math.max(sizes[0], V * (0.02 + R() * 0.06)));
    }
  }
  const cells = new Map();
  for (const o of list) { const k = `${Math.floor(o.x / chunk)},${Math.floor(o.z / chunk)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); }
  const build = (os) => {
    const g = new THREE.Group();
    for (const o of os) {
      const m = rock({ kind: o.kind, volume: o.V, seed: o.seed, moss });
      const L = Math.cbrt(o.V), y = Math.min(heightAt(o.x, o.z), heightAt(o.x + L * 0.5, o.z), heightAt(o.x - L * 0.5, o.z), heightAt(o.x, o.z + L * 0.5), heightAt(o.x, o.z - L * 0.5));
      m.position.set(o.x, y, o.z); m.rotation.y = o.ry;
      if (single(o)) { m.userData.keep = true; m.userData.rock = o; }       // mergeStatic bỏ qua mảnh keep
      g.add(m);
    }
    mergeStatic(g);
    const made = [...g.children];
    group.add(...made); group.updateMatrixWorld(true);
    made.forEach((m) => onBuilt(m));
  };
  for (const os of cells.values()) {
    const cx = os.reduce((a, o) => a + o.x, 0) / os.length, cz = os.reduce((a, o) => a + o.z, 0) / os.length;
    if (queue) queue.add(() => build(os), cx, cz); else build(os);
  }
  const near = (x, z) => { let d = Infinity; for (const [sx, sz, sr] of spots) d = Math.min(d, Math.hypot(x - sx, z - sz) - sr); return d; };
  group.userData.spots = spots;
  return { group, spots, near, list };
}

// Núi đá: khối lõi góc cạnh + 2-4 chỏm nhọn (cột đá) + đá tảng to nhỏ đổ quanh chân. r: bán kính chân, h: cao. Chân ở y = 0.
// heightAt (tuỳ chọn) + x, z: đặt từng khối theo mặt đất thật (dưới đất dốc không hở chân)
export function rockMountain({ r = 45, h = 60, seed = 2, heightAt = null, x = 0, z = 0, moss = true } = {}) {
  const R = rng(seed), g = new THREE.Group(), spots = [];
  const ground = (lx, lz) => (heightAt ? heightAt(x + lx, z + lz) : 0);
  const add = (kind, V, lx, lz, dy = 0, sy = 1, taper = 0) => {
    const m = rock({ kind, volume: V, seed: Math.floor(R() * 1e5), moss, taper });
    m.position.set(lx, ground(lx, lz) - (heightAt ? ground(0, 0) : 0) + dy, lz); m.rotation.y = R() * Math.PI * 2; m.scale.y = sy;
    g.add(m);
    spots.push([x + lx, z + lz, Math.cbrt(V) * 0.7]);
    return m;
  };
  // lõi: khối to thu nhỏ lên đỉnh (dáng núi) + 2 khối vai lệch 2 bên thành sống núi
  const core = r * r * h * 0.5;
  add("block", core * 0.6, 0, 0, 0, 1.5, 0.65);
  add("block", core * 0.22, r * 0.45, r * 0.15, 0, 1.1, 0.5);
  add("block", core * 0.18, -r * 0.4, -r * 0.2, 0, 1.1, 0.5);
  // chỏm nhọn: cột đá nhô khỏi đỉnh, nghiêng
  for (let k = 0, n = 2 + Math.floor(R() * 3); k < n; k++) {
    const a = R() * Math.PI * 2, d = r * (0.08 + R() * 0.25), ch = h * (0.35 + R() * 0.35);
    add("column", Math.pow(ch / 2.3, 3) * 0.5, Math.cos(a) * d, Math.sin(a) * d, h * (0.45 - d / r * 0.6), 1, 0.4);
  }
  // sườn + chân: đá tảng đổ vòng quanh, to ở trong nhỏ ra ngoài
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * Math.PI * 2 + R() * 0.2, t = R(), d = r * (0.6 + t * 0.6), V = Math.pow(r * (0.3 - t * 0.22), 3) * (0.5 + R());
    add(pickKind(V, R), Math.max(2, V), Math.cos(a) * d, Math.sin(a) * d * 0.9, -t * 1.5);
  }
  mergeStatic(g);
  g.userData.spots = spots;
  g.userData.en = "rock mountain"; g.userData.vi = "núi đá";
  return g;
}
