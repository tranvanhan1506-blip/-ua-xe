// Thư viện bụi cây nhẹ: mỗi bụi là vài chục "tấm cụm lá" (ảnh canvas vẽ sẵn hàng trăm lá nhỏ) cắm chéo nhau quanh 1 khối tròn.
// Cả đám bụi cùng kiểu = 1 lệnh vẽ (InstancedMesh), mỗi bụi chỉ ~100–200 tam giác, không đổ bóng (độ sáng lấy từ k).
// Thân cành: 3-5 thân gỗ + cành nhánh (~60 tam giác, 1 lệnh vẽ riêng) - nhìn gần bụi có gốc, không lơ lửng.
//   import { shrubs } from "./lib3d/shrubs.js";
//   scene.add(shrubs({ kind: "round", count: 200, place: (i, R) => ({ x, y, z, s: 1, k: 0.8 }) }));   // place trả null để bỏ chỗ đó
// Kiểu bụi (SHRUBS): low - bụi thấp trải rộng, tall - bụi cao cành thưa, round - bụi tròn rậm có hoa tím.
// Gió dùng chung với cây to (setTreeWind trong bigtree.js); cảnh không có cây to thì gọi mesh.userData.update(dt, t) mỗi khung hình.
import { THREE, keepAlphaFar } from "./core.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "./nature.js";
import { treeWind } from "./bigtree.js";

export const SHRUBS = {
  low: { vi: "bụi thấp", en: "low shrub", tex: { leaf: 0.055, n: 650, hue: [82, 108] }, cards: 24, rx: 1.5, ry: 0.55, card: 1.15, flat: 0.25 },   // flat: tấm nằm ngửa nhiều hơn
  tall: { vi: "bụi cành thưa", en: "sparse shrub", tex: { sprig: true, hue: [88, 112] }, sprigs: 9, h: 1.7 },
  round: { vi: "bụi hoa tím", en: "flowering shrub", tex: { leaf: 0.075, n: 420, hue: [92, 120], flowers: 26 }, cards: 26, rx: 1.1, ry: 1.0, card: 1.1 },
};

// ---------- Ảnh tấm cụm lá ----------

const N = 512;
export function leaf(x, px, py, ang, len, wid, col) {             // 1 chiếc lá thuôn mũi nhọn, có gân giữa
  x.save(); x.translate(px, py); x.rotate(ang);
  x.beginPath(); x.moveTo(0, 0);
  x.bezierCurveTo(len * 0.25, -wid, len * 0.7, -wid * 0.8, len, 0);
  x.bezierCurveTo(len * 0.7, wid * 0.8, len * 0.25, wid, 0, 0);
  x.fillStyle = col; x.fill();
  x.strokeStyle = "rgba(0,0,0,0.2)"; x.lineWidth = 1;
  x.beginPath(); x.moveTo(len * 0.1, 0); x.lineTo(len * 0.85, 0); x.stroke();
  x.restore();
}
function flower(x, px, py, r, rand) {                      // hoa 5 cánh tím xanh, nhuỵ sáng
  const h = 245 + rand() * 25, l = 45 + rand() * 15;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    x.fillStyle = `hsl(${h},55%,${l}%)`;
    x.beginPath(); x.arc(px + Math.cos(a) * r * 0.6, py + Math.sin(a) * r * 0.6, r * 0.55, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = "#f2efc8"; x.beginPath(); x.arc(px, py, r * 0.3, 0, Math.PI * 2); x.fill();
}
// Cụm lá tròn: lá chĩa ra ngoài nên mép cụm lởm chởm; lớp sau sẫm vẽ trước, lớp trước sáng vẽ sau; nửa dưới tối hơn
function paintCluster(x, rand, T) {
  const [h0, h1] = T.hue;
  x.strokeStyle = "#3e3020"; x.lineWidth = 3;                // cành con lấp ló
  for (let b = 0; b < 7; b++) {
    const a = rand() * Math.PI * 2;
    x.beginPath(); x.moveTo(N / 2, N * 0.62); x.lineTo(N / 2 + Math.cos(a) * N * 0.3, N / 2 + Math.sin(a) * N * 0.3); x.stroke();
  }
  const edge = (a) => 0.82 + 0.1 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5 + 4);   // mép cụm lồi lõm, không tròn vành vạnh
  x.fillStyle = `hsl(${h0 + 8},38%,13%)`;                    // lõi sẫm: giữa tấm kín, không nhìn xuyên qua
  x.beginPath();
  for (let k = 0; k <= 40; k++) { const a = (k / 40) * Math.PI * 2, r = N * 0.24 * edge(a); x.lineTo(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r); }
  x.fill();
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < T.n / 2; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * N * 0.34 * edge(a);
      const px = N / 2 + Math.cos(a) * r, py = N / 2 + Math.sin(a) * r * 0.92;
      const len = N * T.leaf * (0.75 + rand() * 0.5), up = 1 - py / N;
      const li = 20 + layer * 10 + up * 14 + rand() * 10;
      leaf(x, px, py, a + (rand() - 0.5) * 1.4, len, len * 0.36, `hsl(${h0 + rand() * (h1 - h0)},${42 + rand() * 20}%,${li}%)`);
    }
  }
  for (let i = 0; i < (T.flowers ?? 0); i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * N * 0.32;
    flower(x, N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r, N * (0.016 + rand() * 0.01), rand);
  }
}
// Cành lá đứng: cọng mảnh cong từ đáy lên ngọn, cành nhánh 2 bên, lá mọc so le chĩa lên, ngọn lá non sáng
function paintSprig(x, rand, T) {
  const [h0, h1] = T.hue, stem = [];
  for (let k = 0; k <= 20; k++) { const t = k / 20; stem.push([N / 2 + Math.sin(t * 2.4 + 0.5) * N * 0.05, N * (0.99 - t * 0.95)]); }
  const twig = (pts, w) => { x.strokeStyle = "#4a3a24"; x.lineWidth = w; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
  twig(stem, 4);
  const branches = [stem];
  for (let b = 0; b < 6; b++) {                              // cành nhánh mọc từ nửa trên cọng chính
    const k0 = 5 + Math.floor(rand() * 12), [sx, sy] = stem[k0], side = b % 2 ? 1 : -1, L = N * (0.18 + rand() * 0.14), pts = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([sx + side * t * L * 0.8, sy - t * L * (0.7 + rand() * 0.1)]); }
    twig(pts, 2.5);
    branches.push(pts);
  }
  branches.forEach((pts) => pts.forEach(([px, py], k) => {
    if (k < 2 || k % 2) return;
    const [qx, qy] = pts[Math.min(pts.length - 1, k + 1)], dir = Math.atan2(qy - py, qx - px);
    for (const side of [-1, 1]) {
      const len = N * (0.06 + rand() * 0.03), li = 24 + (1 - py / N) * 16 + rand() * 10;
      leaf(x, px, py, dir + side * (0.7 + rand() * 0.4), len, len * 0.32, `hsl(${h0 + rand() * (h1 - h0)},${45 + rand() * 18}%,${li}%)`);
    }
  }));
  branches.forEach((pts) => { const [px, py] = pts[pts.length - 1]; leaf(x, px, py, -Math.PI / 2 + (rand() - 0.5) * 0.5, N * 0.07, N * 0.02, `hsl(${84 + rand() * 12},60%,${44 + rand() * 10}%)`); });
}

// ---------- Vật liệu: tán "khối tròn" (pháp tuyến đỉnh = hướng ra ngoài khối bụi, 2 mặt tấm sáng như nhau) + gió ----------

const SHRUB_WIND = `
uniform float uWT, uWS; uniform vec2 uWD;
vec3 shrubWind(vec3 c, vec3 lp) {
  float ph = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2832;
  float g = 0.5 + 0.3 * sin(uWT * 0.55 - dot(c.xz, uWD) * 0.13) + 0.2 * sin(uWT * 1.17 + ph);
  float h = max(lp.y, 0.0);
  vec3 o = vec3(uWD.x, 0.0, uWD.y) * (0.04 + 0.08 * g) * h * h;                                  // cả bụi ngả theo gió, ngọn ngả nhiều
  o += vec3(sin(uWT * 2.2 + ph + lp.x * 2.0), 0.0, cos(uWT * 1.9 + ph + lp.z * 2.0)) * 0.025 * h;  // lắc nhẹ lệch nhịp
  o += sin(uWT * 6.5 + ph + dot(lp, vec3(4.0, 6.0, 5.0))) * (0.01 + 0.02 * g) * h * vec3(1.0, 0.5, 1.0);   // lá rung
  return o * uWS;
}
`;
const matCache = {};
function shrubMaterial(kind) {
  if (matCache[kind]) return matCache[kind];
  const T = SHRUBS[kind].tex, c = document.createElement("canvas");
  c.width = c.height = N;
  const x = c.getContext("2d"), rand = rng(777 + kind.length * 31);
  (T.sprig ? paintSprig : paintCluster)(x, rand, T);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9, metalness: 0, emissive: 0x0c1a06 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, treeWind);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + SHRUB_WIND)
      .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace("mvPosition = instanceMatrix * mvPosition;",
        "mvPosition = instanceMatrix * mvPosition;\n\tmvPosition.xyz += shrubWind(instanceMatrix[3].xyz, position);"));
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
  };
  mat.customProgramCacheKey = () => "shrub";
  keepAlphaFar(mat);
  return (matCache[kind] = mat);
}

// ---------- Hình 1 bụi (gốc ở y = 0) ----------

// Gán pháp tuyến "khối" + màu tối dần vào trong / xuống gốc cho mọi đỉnh của 1 tấm
function shadeCard(g, center, rad, ao) {
  const p = g.attributes.position, nrm = g.attributes.normal, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(center).divide(rad);
    const out = Math.min(1, v.length());
    v.normalize(); v.y += 0.25; v.normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
    const k = ao(p.getY(i), out);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
}
function bushGeometry(kind, R) {
  const S = SHRUBS[kind], parts = [], q = new THREE.Quaternion(), roll = new THREE.Quaternion(), m4 = new THREE.Matrix4();
  const zAxis = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
  if (S.tex.sprig) {                                         // cành lá đứng toả ra từ gốc, ngả dần ra ngoài
    const center = new THREE.Vector3(0, S.h * 0.45, 0), rad = new THREE.Vector3(S.h * 0.4, S.h * 0.5, S.h * 0.4);
    for (let k = 0; k < S.sprigs; k++) {
      const h = S.h * (0.6 + R() * 0.45), a = (k / S.sprigs) * Math.PI * 2 + R() * 0.6, tilt = 0.12 + R() * 0.3;
      const g = new THREE.PlaneGeometry(h, h, 1, 2).translate(0, h / 2, 0);
      g.rotateY(R() * Math.PI).rotateZ(tilt).rotateY(a).translate(Math.cos(a) * 0.12, -0.05, Math.sin(a) * 0.12);
      shadeCard(g, center, rad, (y) => 0.35 + 0.55 * Math.min(1, y / S.h));
      parts.push(g);
    }
  } else {                                                   // tấm cụm lá rải trên khối nửa bầu dục, quay ra ngoài, xoay ngẫu nhiên
    const center = new THREE.Vector3(0, S.ry * 0.55, 0), rad = new THREE.Vector3(S.rx, S.ry, S.rx);
    for (let k = 0; k < S.cards; k++) {
      const el = Math.min(1, -0.2 + R() * 1.2 + (S.flat ?? 0)), a = R() * Math.PI * 2, cr = Math.sqrt(Math.max(0, 1 - el * el)), d = 0.3 + R() * 0.55;
      const dir = new THREE.Vector3(Math.cos(a) * cr, el, Math.sin(a) * cr);
      const pos = dir.clone().multiply(rad).multiplyScalar(d).add(center);
      const size = S.card * (0.75 + R() * 0.5) * (1.15 - d * 0.4);
      const g = new THREE.PlaneGeometry(size, size, 2, 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, size * 0.28 * (0.5 - (p.getX(i) ** 2 + p.getY(i) ** 2) * 2 / (size * size)));   // tấm cong vồng như mu rùa -> nhìn nghiêng không thành vạch thẳng
      const n = dir.clone().add(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.9)).normalize();
      q.setFromUnitVectors(zAxis, n).premultiply(roll.setFromAxisAngle(n, R() * Math.PI * 2));
      g.applyMatrix4(m4.compose(pos, q, one));
      shadeCard(g, center, rad, (y, out) => (0.35 + 0.55 * Math.min(1, Math.max(0, y) / (S.ry * 1.5))) * (0.65 + 0.35 * out));
      parts.push(g);
    }
  }
  return mergeGeometries(parts);
}

// ---------- Thân cành 1 bụi (gốc ở y = 0): 3-5 thân gỗ từ gốc toả lên vào trong tán + vài cành nhánh, ống 4 cạnh (rất ít tam giác) ----------
let stemMat = null;
function stemMaterial() {
  return (stemMat ??= new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1, metalness: 0, vertexColors: true }));
}
function tube(a, b, r0, r1, sides = 4) {                   // ống thon từ điểm a tới b, gốc tối dần (màu đỉnh)
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.fill(0.55 + 0.45 * Math.min(1, p.getY(i) / 1.2), i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  return g;
}
function stemGeometry(kind, R) {
  const S = SHRUBS[kind], parts = [], H = S.tex.sprig ? S.h * 0.7 : S.ry * 0.9, W = S.tex.sprig ? 0.35 : S.rx * 0.55;
  const n = 3 + Math.floor(R() * 3), r0 = S.tex.sprig ? 0.035 : 0.06;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + R() * 0.8, base = new THREE.Vector3(Math.cos(a) * 0.08, -0.05, Math.sin(a) * 0.08);
    const top = new THREE.Vector3(Math.cos(a) * W * (0.3 + R() * 0.35), H * (0.75 + R() * 0.35), Math.sin(a) * W * (0.3 + R() * 0.35));   // ngọn thân nằm trong tán
    const mid = base.clone().lerp(top, 0.45).add(new THREE.Vector3((R() - 0.5) * 0.12, 0, (R() - 0.5) * 0.12));   // thân hơi cong
    parts.push(tube(base, mid, r0, r0 * 0.75), tube(mid, top, r0 * 0.75, r0 * 0.35));
    if (R() < 0.8) {                                                                  // cành nhánh chĩa ra từ giữa thân
      const b = a + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.6);
      parts.push(tube(mid, new THREE.Vector3(Math.cos(b) * W * 0.6, H * (0.6 + R() * 0.3), Math.sin(b) * W * 0.6), r0 * 0.5, r0 * 0.2, 3));
    }
  }
  return mergeGeometries(parts);
}

// place(i, R) -> { x, y, z, s (cỡ), k (độ sáng 0..1, vd lấy từ bóng vẽ sẵn của mặt đất) } hoặc null (bỏ chỗ đó)
// shapes: số dáng bụi khác nhau (mỗi dáng 1 lệnh vẽ lá + 1 lệnh vẽ thân cành)
// stems: có thân cành (khối riêng, userData.stem = true -> nơi gọi có thể ẩn khi ở xa vì nhìn không thấy)
export function shrubs({ kind = "round", count = 200, place, seed = 11, shapes = 2, stems = true } = {}) {
  const S = SHRUBS[kind];
  if (!S) throw new Error(`Chưa có kiểu bụi: ${kind}`);
  const R = rng(seed), mat = shrubMaterial(kind), root = new THREE.Group();
  const meshes = [];
  for (let k = 0; k < shapes; k++) {
    const mesh = new THREE.InstancedMesh(bushGeometry(kind, R), mat, Math.ceil(count / shapes));
    mesh.count = 0;
    mesh.name = `${kind}-${k}`;
    if (stems) {
      const st = new THREE.InstancedMesh(stemGeometry(kind, R), stemMaterial(), mesh.instanceMatrix.count);
      st.count = 0; st.name = `${kind}-stem-${k}`; st.userData.stem = true;
      mesh.userData.stems = st;
    }
    meshes.push(mesh);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const at = place(i, R);
    if (!at) continue;
    const mesh = meshes[i % shapes], s = at.s ?? 1, k = (at.k ?? 1) * (0.8 + R() * 0.2);
    m4.compose(new THREE.Vector3(at.x, at.y, at.z), q.setFromAxisAngle(up, R() * Math.PI * 2), new THREE.Vector3(s, s * (0.85 + R() * 0.3), s));
    mesh.setMatrixAt(mesh.count, m4);
    if (mesh.userData.stems) mesh.userData.stems.setMatrixAt(mesh.userData.stems.count++, m4);
    mesh.setColorAt(mesh.count, c.setRGB(k * (0.92 + R() * 0.12), k, k * (0.88 + R() * 0.1)));
    mesh.count++;
  }
  meshes.forEach((m) => { if (m.count) { m.computeBoundingSphere(); root.add(m); const st = m.userData.stems; if (st) { st.computeBoundingSphere(); root.add(st); } } });
  root.userData = { kind: "plant", plant: kind, vi: S.vi, en: S.en, update: (dt, t) => { treeWind.uWT.value = t; } };
  return root;
}
