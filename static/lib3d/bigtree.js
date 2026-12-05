// Thư viện cây to chi tiết. Gọi: makeBigTree("ancient", { seed: 3, size: 1 })  (loài cây: xem SPECIES ở cuối file)
// Gốc cây ở (0, 0, 0), đơn vị mét. Cùng loài + cùng seed thì cây giống hệt nhau.
//   - thân to ngắn, hơi vặn, gốc bạnh ra thành gờ chạy xuống các rễ nổi bò trên mặt đất
//   - vỏ cây sần nứt dọc (ảnh vỏ tự vẽ bằng canvas, dùng chung cho mọi cây)
import { THREE, keepAlphaFar } from "./core.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "./nature.js";

// ---------- Nhiễu (noise) lặp lại được để ảnh vỏ cây ghép liền mép ----------

function hash2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Nhiễu giá trị 2D, lặp lại sau px ô theo x và py ô theo y
function vnoise(x, y, px = 1e9, py = 1e9, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const m = (a, p) => ((a % p) + p) % p;
  const x0 = m(xi, px), x1 = m(xi + 1, px), y0 = m(yi, py), y1 = m(yi + 1, py);
  const a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Nhiễu nhiều lớp (to -> nhỏ), kết quả 0..1
function fbm(x, y, px, py, s, oct = 4) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(x, y, px, py, s + i * 17) * amp;
    tot += amp; x *= 2; y *= 2; px *= 2; py *= 2; amp *= 0.5;
  }
  return sum / tot;
}

// ---------- Ảnh vỏ cây: mảng vỏ dài theo chiều dọc, kẽ nứt sâu tối, nứt ngang ngắn, đốm địa y ----------

// Ảnh vỏ cây (lặp liền mạch, giãn dọc): { map: màu sRGB, bump: độ cao kẽ nứt } - dùng chung cho cây to và cây rừng (treetex.js)
let barkTex = null, barkCache = null;
export function barkTexture() {
  if (barkTex) return barkTex;
  const N = 512, col = document.createElement("canvas"), hgt = document.createElement("canvas");
  col.width = col.height = hgt.width = hgt.height = N;
  const ci = col.getContext("2d").createImageData(N, N), hi = hgt.getContext("2d").createImageData(N, N);
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const wx = u + (fbm(u * 4, v * 4, 4, 4, 3, 3) - 0.5) * 0.12;           // kẽ nứt uốn lượn
    const n1 = fbm(wx * 14, v * 2, 14, 2, 11, 3);                              // giãn theo chiều dọc -> mảng vỏ dài
    const crack = sm(0.55, 0.9, 1 - Math.abs(2 * n1 - 1));                     // kẽ nứt dọc
    const n2 = vnoise(wx * 7, v * 10, 7, 10, 23);
    const cross = Math.pow(1 - Math.abs(2 * n2 - 1), 14) * sm(0.45, 0.7, vnoise(u * 12, v * 4, 12, 4, 5));   // nứt ngang ngắn
    const fine = fbm(u * 32, v * 16, 32, 16, 41, 3);                         // sần nhỏ trên mặt mảng vỏ
    let h = 0.78 - crack * 0.75 - cross * 0.45 + (fine - 0.5) * 0.3;
    h = Math.max(0, Math.min(1, h));
    const lichen = sm(0.66, 0.78, fbm(u * 12, v * 12, 12, 12, 77, 3)) * sm(0.5, 0.75, h);   // đốm địa y xám xanh trên mặt vỏ
    const tone = 0.85 + (vnoise(u * 5, v * 3, 5, 3, 91) - 0.5) * 0.3;
    // màu: đáy kẽ nâu đen, mặt mảng vỏ nâu xám
    let r = (28 + h * 62) * tone, g = (23 + h * 52) * tone, b = (18 + h * 42) * tone;
    r += (112 - r) * lichen * 0.3; g += (114 - g) * lichen * 0.3; b += (92 - b) * lichen * 0.3;
    const i = (y * N + x) * 4;
    ci.data[i] = r; ci.data[i + 1] = g; ci.data[i + 2] = b; ci.data[i + 3] = 255;
    hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = h * 255; hi.data[i + 3] = 255;
  }
  col.getContext("2d").putImageData(ci, 0, 0);
  hgt.getContext("2d").putImageData(hi, 0, 0);
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return (barkTex = { map: tex(col, true), bump: tex(hgt, false) });
}
function barkMaterial() {
  if (barkCache) return barkCache;
  const { map, bump } = barkTexture();
  barkCache = new THREE.MeshStandardMaterial({
    map, bumpMap: bump, bumpScale: 6,
    roughness: 0.95, metalness: 0, vertexColors: true,
  });
  return barkCache;
}

const BARK_TILE = 0.9;   // 1 ảnh vỏ phủ ~0,9 m bề mặt

// Màu đỉnh: sát đất bám đất nâu sẫm, phía bắc (-z) chân thân có rêu xanh
function shadeVertex(x, y, z, nx, ny, nz, s) {
  const dirt = Math.max(0, Math.min(1, (0.12 - y) / 0.25));
  const moss = Math.max(0, Math.min(1, (1.6 - y) / 1.6)) * Math.max(0, -nz * 0.8 + ny * 0.4) * (0.4 + vnoise(x * 2, y * 2 + z * 2, 1e9, 1e9, s) * 0.9);
  let r = 1, g = 1, b = 1;
  r += (0.55 - r) * dirt; g += (0.47 - g) * dirt; b += (0.38 - b) * dirt;
  const m = Math.min(1, moss) * 0.7;
  r += (0.55 - r) * m; g += (0.85 - g) * m; b += (0.35 - b) * m;
  return [r, g, b];
}

// Dựng lưới ống từ các vòng điểm: rings[i] = mảng (around + 1) điểm [x, y, z]; vRing[i] = toạ độ v
function ringsToGeometry(rings, vRing, uRep, s, capTop = false) {
  const around = rings[0].length - 1, pos = [], uv = [], idx = [];
  rings.forEach((ring, i) => ring.forEach((p, j) => { pos.push(...p); uv.push((j / around) * uRep, vRing[i]); }));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < around; j++) {
    const a = i * (around + 1) + j, b = a + around + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (capTop) {                       // nắp đỉnh (tạm thời, bước sau cành mọc ra che đi)
    const last = rings[rings.length - 1], c = [0, 0, 0];
    last.slice(0, around).forEach((p) => { c[0] += p[0] / around; c[1] += p[1] / around; c[2] += p[2] / around; });
    const ci = pos.length / 3, base = (rings.length - 1) * (around + 1);
    pos.push(...c); uv.push(0.5, vRing[vRing.length - 1]);
    for (let j = 0; j < around; j++) idx.push(base + j, ci, base + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal, col = [];
  for (let i = 0; i < n.count; i++) col.push(...shadeVertex(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], n.getX(i), n.getY(i), n.getZ(i), s));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// Ống cong theo đường cong (rễ, cành): radius(t) -> bán kính, bumpy: độ sần (lồi lõm) bề mặt, q: hệ số độ mịn (bản nhẹ < 1)
function tube(curve, radius, { seg = 24, around = 16, bumpy = 0.08, s = 1, q = 1 } = {}) {
  seg = Math.max(2, Math.round(seg * q)); around = Math.max(3, Math.round(around * q));
  const frames = curve.computeFrenetFrames(seg, false), len = curve.getLength();
  const rings = [], vRing = [];
  const rMean = radius(0.3), uRep = Math.max(1, Math.round((2 * Math.PI * rMean) / BARK_TILE));
  const vPerM = uRep / (2 * Math.PI * rMean);              // giữ đúng tỉ lệ ảnh vỏ trên cành nhỏ
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i], r = radius(t);
    const ring = [];
    for (let j = 0; j <= around; j++) {
      const a = -(j / around) * Math.PI * 2;          // quấn ngược chiều để mặt ngoài hướng ra
      const k = 1 + (vnoise((j % around) / around * 6, t * len * 1.5, 6, 1e9, s) - 0.5) * bumpy * 2;
      ring.push([c.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r * k, c.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r * k, c.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r * k]);
    }
    rings.push(ring); vRing.push(t * len * vPerM);
  }
  return ringsToGeometry(rings, vRing, uRep, s);
}

// ---------- Thân cây ----------
// Vòng nằm ngang theo chiều cao; bán kính đổi theo góc: gờ bạnh ở gốc theo hướng các rễ chính, vặn dần lên trên
// T: thông số thân của loài (xem TRUNK)
function trunkGeometry(rand, { R, H, roots, limbs, twist, lean, s, T, q = 1 }) {
  const around = Math.round(72 * Math.max(q, 0.3)), seg = Math.round(44 * Math.max(q, 0.3)), rings = [], vRing = [];
  const leanDir = rand() * Math.PI * 2;
  const center = (h) => {
    const k = lean * (h / H) ** 2 * H;
    return [Math.cos(leanDir) * k + Math.sin(h * 0.9 + s) * 0.06, Math.sin(leanDir) * k + Math.cos(h * 0.7 + s) * 0.06];
  };
  const flutes = T.flutes[0] + Math.floor(rand() * T.flutes[1]);
  const [forkA, forkB] = T.fork;
  for (let i = 0; i <= seg; i++) {
    const h = -0.4 + (H + 0.3) * (i / seg) ** 1.15;          // vòng dày hơn ở gốc; đoạn trên cùng khum tròn lại, nằm khuất trong gốc các cành chính
    const [cx, cz] = center(h);
    const flare = Math.exp(-Math.max(0, h) / 1.1);          // bạnh gốc mạnh sát đất
    const base = R * (1 + 0.12 * Math.exp(-Math.max(0, h) / 1.6) - T.taper * (h / H));
    const ring = [];
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      let k = 0;
      roots.forEach((r) => { k += Math.pow(Math.max(0, Math.cos(a - r.a - twist * h)), 18) * r.w; });
      const flute = (vnoise((a / (Math.PI * 2)) * flutes, h * 0.35, flutes, 1e9, s) - 0.5) * T.flute;   // gờ dọc thân
      const knob = (fbm((a / (Math.PI * 2)) * 10, h * 1.4, 10, 1e9, s + 5, 3) - 0.5) * 0.12;       // u bướu sần sùi
      const dome = h > H - T.dome ? Math.sqrt(Math.max(0.0001, 1 - ((h - H + T.dome) / (T.dome * 12 / 13)) ** 2)) : 1;
      let kl = 0;                                          // phần trên thân phình về phía từng cành chính -> thân chuyển dần thành cành
      limbs.forEach((l) => { kl += Math.pow(Math.max(0, Math.cos(a - l.az)), 4) * l.w; });
      const fork = Math.min(1, Math.max(0, (h - H + forkA) / forkB)) ** 2;
      const rr = base * (1 + fork * kl * 0.5) * dome * (1 + flare * 1.5 * k + flute + knob);
      ring.push([cx + Math.cos(a) * rr, h, cz + Math.sin(a) * rr]);
    }
    rings.push(ring); vRing.push(h / BARK_TILE);
  }
  const uRep = Math.max(1, Math.round((2 * Math.PI * R) / BARK_TILE));
  const [tx, tz] = center(H);
  const at = (h) => { const [x, z] = center(h); return new THREE.Vector3(x, h, z); };   // tâm thân ở độ cao h
  return { geo: ringsToGeometry(rings, vRing, uRep, s, true), top: new THREE.Vector3(tx, H, tz), at };
}

// ---------- Rễ nổi: bò ra từ gờ bạnh, uốn lượn trên mặt đất, nhỏ dần rồi chui xuống đất, có rễ con ----------
function rootGeometries(rand, { R, roots, s, q = 1 }) {
  const geos = [];
  const one = (x0, z0, y0, ang, len, r0, depth) => {
    const pts = [], n = 7;
    let a = ang, x = x0, z = z0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const r = r0 * (1 - t * 0.85);
      pts.push(new THREE.Vector3(x, y0 * (1 - t) ** 2 + r * 0.45 - Math.max(0, t - 0.65) * Math.min(0.9, len * 0.25), z));   // phần lớn nổi trên đất, cuối rễ chui xuống
      a += (rand() - 0.5) * 0.5;
      x += Math.cos(a) * len / n; z += Math.sin(a) * len / n;
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    geos.push(tube(curve, (t) => r0 * (1 - t * 0.85) * (1 + 0.25 * Math.exp(-t * 8)), { seg: 20, around: 14, bumpy: 0.12, s: s + geos.length, q }));
    if (depth > 0) {                                         // rễ con tách ra hai bên
      const kids = 1 + Math.floor(rand() * 2);
      for (let k = 0; k < kids; k++) {
        const t = 0.3 + rand() * 0.4, p = curve.getPointAt(t);
        const side = rand() < 0.5 ? -1 : 1;
        one(p.x, p.z, Math.max(0, p.y), ang + side * (0.6 + rand() * 0.6), len * (0.35 + rand() * 0.25), r0 * (1 - t * 0.85) * 0.55, depth - 1);
      }
    }
  };
  roots.forEach((r) => {
    const d = R * 0.55;                                    // đầu rễ giấu trong thân; thân mảnh thì rễ mọc thấp (không thành gai chọc lên)
    one(Math.cos(r.a) * d, Math.sin(r.a) * d, 0.9 * r.w * Math.min(1, R / 0.95), r.a, R * (2.5 + r.w * 2.0), R * 0.42 * r.w, 1);
  });
  return geos;
}

// ---------- Rễ phụ (cây đa): thả từ cành xuống - chùm rễ mảnh lơ lửng, vài rễ to chạm đất thành cột ----------
function aerialRoots(rand, { hangs, A, s, q = 1 }) {
  const geos = [];
  const cand = hangs.filter((h) => h.p.y > 3.5 && Math.hypot(h.p.x, h.p.z) > 2.5);
  if (!cand.length) return geos;
  const strand = (x, y0, z, y1, radius, seg, around, bumpy, wob) => {
    const pts = [], n = 6;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3(x + (rand() - 0.5) * wob * t, y0 + (y1 - y0) * t, z + (rand() - 0.5) * wob * t)); }
    geos.push(tube(new THREE.CatmullRomCurve3(pts), radius, { seg, around, bumpy, s: s + geos.length, q }));
  };
  const nP = A.pillars[0] + Math.floor(rand() * A.pillars[1]);
  for (let i = 0; i < nP; i++) {                           // rễ cột: to, chạm đất, chân loe ra, có rễ mảnh quấn quanh
    const h = cand[Math.floor(rand() * cand.length)], r = 0.14 + rand() * 0.16;
    strand(h.p.x, h.p.y, h.p.z, -0.3, (t) => r * (1 + 0.8 * Math.exp(-(1 - t) * 9)) * (1 + 0.4 * Math.exp(-t * 8)), 14, 12, 0.2, 0.25);
    for (let k = 0, nk = 2 + Math.floor(rand() * 4); k < nk; k++) {
      const a = rand() * Math.PI * 2, d = r * (1.1 + rand() * 0.8), rr = 0.025 + rand() * 0.03;
      strand(h.p.x + Math.cos(a) * d, h.p.y - 0.2, h.p.z + Math.sin(a) * d, -0.2, (t) => rr * (1 + 0.5 * t), 8, 5, 0.12, 0.15);
    }
  }
  for (let i = 0; i < A.thin; i++) {                       // chùm rễ mảnh: phần lớn lơ lửng, vài sợi chạm đất
    const h = cand[Math.floor(rand() * cand.length)];
    for (let k = 0, nk = 2 + Math.floor(rand() * 4); k < nk; k++) {
      const ground = rand() < 0.25, r0 = 0.018 + rand() * 0.025;
      const y1 = ground ? -0.2 : h.p.y * (0.25 + rand() * 0.5);
      strand(h.p.x + (rand() - 0.5) * 0.7, h.p.y - h.r * 0.5, h.p.z + (rand() - 0.5) * 0.7, y1, ground ? (t) => r0 * (1 + 0.4 * t) : (t) => r0 * (1 - t * 0.75), 8, 5, 0.12, 0.3);
    }
  }
  return geos;
}

// ---------- Bộ khung cành ----------
// Cành mọc đệ quy theo cấp: cành chính (từ đỉnh thân) -> cành cấp 1 -> cấp 2 -> cành nhỏ.
// Ngọn cành không vượt ra ngoài "bao tán" hình bầu dục (mép lồi lõm).
// Mỗi cấp: seg / around: độ mịn ống, pts: số điểm uốn, kids: số cành con, up: vươn lên, curl: độ cong queo, bumpy: độ sần;
//   tuỳ chọn: droop (rủ xuống dần), yPref (cành con thích hướng lên > 0 / nằm ngang 0 / chúc xuống < 0),
//   pend (cành thả thẳng xuống gần mặt đất như liễu), twigs (số chỗ mọc lá trên mỗi cành, mặc định 3)
const LEVELS = [
  { seg: 28, around: 22, pts: 6, kids: [5, 7], up: 0.3, curl: 0.18, bumpy: 0.1 },
  { seg: 18, around: 12, pts: 5, kids: [3, 5], up: 0.16, curl: 0.3, bumpy: 0.08 },
  { seg: 10, around: 8, pts: 4, kids: [3, 4], up: 0.1, curl: 0.28, bumpy: 0.05 },
  { seg: 6, around: 5, pts: 3, kids: [0, 0], up: 0.12, curl: 0.22, bumpy: 0 },
];

// q: độ mịn ống; skip: số cấp cành nhỏ nhất không dựng gỗ (vẫn tính chỗ mọc lá) - bản nhẹ, cành nhỏ khuất trong tán
function growBranches(rand, { R, top, at, limbs, s, sp, q = 1, skip = 0 }) {
  const geos = [], twigs = [], hangs = [], C = sp.crown, LV = sp.levels, LB = sp.limbs;
  const lift = C.onTop ? top.y : 0;             // onTop: tâm tán tính từ đỉnh thân (cây thân cao)
  const crown = { cy: pick(rand, C.cy) + lift, rx: pick(rand, C.rx), ry: pick(rand, C.ry), lift };   // bao tán (m)
  const bump = rand() * 100;
  const inside = (p) => {                       // < 1 là còn trong bao tán; mép bao lồi lõm thành từng cụm
    const az = Math.atan2(p.z, p.x), el = (p.y - crown.cy) / crown.ry;
    const k = 1 + (vnoise(az * 1.6 + bump, el * 2.5, 1e9, 1e9, s) - 0.5) * C.bump;
    return Math.hypot(p.x / crown.rx, p.z / crown.rx, el) / k;
  };
  const perp = (d) => {                         // 2 vector vuông góc với d
    const a = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const n = new THREE.Vector3().crossVectors(d, a).normalize();
    return [n, new THREE.Vector3().crossVectors(d, n).normalize()];
  };

  function branch(start, dir, len, r0, lv) {
    const L = LV[lv];
    if (L.pend) {                               // cành rủ: thả thẳng xuống, dài gần tới đất, không bị bao tán cắt
      dir = new THREE.Vector3(dir.x * 0.3, -1, dir.z * 0.3).normalize();
      len = Math.max(0.6, (start.y - 0.4) * (0.4 + rand() * 0.55));
    } else {                                    // rút ngắn để ngọn cành không chọc ra ngoài bao tán
      for (let i = 0; i < 8 && inside(start.clone().addScaledVector(dir, len)) > 1; i++) len *= 0.85;
    }
    if (len < 0.4) return;
    const pts = [start.clone()], p = start.clone(), d = dir.clone();
    if (lv === 0) {                                              // cành chính: mọc thẳng lên trong lòng thân rồi mới uốn ra -> chỗ chia cành liền mạch
      p.add(new THREE.Vector3(dir.x * 0.6, LB.rise, dir.z * 0.6));
      pts.push(p.clone());
    }
    for (let i = 1; i <= L.pts; i++) {
      d.x += (rand() - 0.5) * L.curl; d.z += (rand() - 0.5) * L.curl; d.y += (rand() - 0.5) * L.curl * 0.6;
      const out = Math.hypot(p.x, p.z) > 2 ? new THREE.Vector3(p.x, 0, p.z).normalize() : new THREE.Vector3();
      d.y += L.up / L.pts;                                       // vươn lên tìm nắng
      if (L.droop) d.y -= L.droop;                               // rủ xuống dần
      if (lv >= 1) d.addScaledVector(out, 0.04);                 // toả ra ngoài
      d.normalize();
      p.addScaledVector(d, len / L.pts);
      pts.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const last = lv === LV.length - 1;
    const rEnd = last ? 0.012 : r0 * 0.3;
    const radius = (t) => (r0 + (rEnd - r0) * Math.pow(t, 0.8)) * (1 + 0.35 * Math.exp(-t * 14));   // gốc cành loe ra ôm lấy cành mẹ
    if (lv < LV.length - skip) geos.push(tube(curve, radius, { seg: L.seg, around: L.around, bumpy: L.bumpy, s: s + geos.length, q }));
    if (lv >= 1) {                                               // chỗ mọc lá (cành cấp 1: nửa ngoài)
      const nt = L.twigs ?? 3;
      for (let k = 1; k <= nt; k++) { const t = lv === 1 ? 0.4 + k * 0.2 * (3 / nt) : k / nt; twigs.push({ p: curve.getPointAt(t), d: curve.getTangentAt(t), r: radius(t), lv }); }
    }
    if (sp.aerial && lv <= 1) for (let t = 0.3; t < 1; t += 0.1) hangs.push({ p: curve.getPointAt(t), r: radius(t), lv });   // chỗ thả rễ phụ
    const [lo, hi] = L.kids, n = lo + Math.floor(rand() * (hi - lo + 1));
    for (let i = 0; i < n; i++) {
      const t0 = lv === 0 ? 0.4 : 0.25, t = t0 + (0.95 - t0) * ((i + rand() * 0.8) / n);   // rải dọc cành (cành chính: bỏ đoạn nằm trong thân)
      const at = curve.getPointAt(t), T = curve.getTangentAt(t), [nA, nB] = perp(T);
      const out = new THREE.Vector3(at.x, 0, at.z).normalize();
      const side = new THREE.Vector3().crossVectors(T, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(i % 2 ? 1 : -1);   // xen kẽ trái / phải
      const yPref = L.yPref ?? (lv === 0 && t > 0.6 ? 0.7 : 0.3);
      let best = null, score = -1e9;                             // thử vài hướng, chọn hướng hướng ra ngoài / lên trên
      for (let k = 0; k < 6; k++) {
        const phi = rand() * Math.PI * 2, ang = 0.55 + rand() * 0.5;
        const c = T.clone().multiplyScalar(Math.cos(ang)).addScaledVector(nA, Math.sin(ang) * Math.cos(phi)).addScaledVector(nB, Math.sin(ang) * Math.sin(phi));
        const sc = c.dot(out) * 0.5 + c.dot(side) * 0.7 + c.y * yPref + rand() * 0.5;
        if (sc > score) { score = sc; best = c; }
      }
      const rc = radius(t) * (0.5 + rand() * 0.18);
      const lc = len * (0.55 + rand() * 0.2) * (1.15 - t * 0.4);
      branch(at.addScaledVector(best, -rc * 0.5), best.normalize(), lc, rc, lv + 1);
    }
    if (!last) {                                                 // ngọn cành mọc tiếp thành cành nhỏ hơn (không bị cụt)
      const T = curve.getTangentAt(1), [nA, nB] = perp(T), phi = rand() * Math.PI * 2;
      const d2 = T.clone().addScaledVector(nA, Math.cos(phi) * 0.25).addScaledVector(nB, Math.sin(phi) * 0.25).normalize();
      branch(curve.getPointAt(1).addScaledVector(T, -rEnd), d2, len * 0.5, rEnd * 1.05, lv + 1);
    }
  }

  // cành chính (đã chọn hướng trong makeBigTree): mọc ở đỉnh thân, hoặc ở độ cao h dọc thân (cành tầng); + 1 cành giữa vươn thẳng
  limbs.forEach(({ az, el, w, h, k = 1 }) => {
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const base = h === undefined ? top.clone().add(new THREE.Vector3(0, -LB.drop, 0)) : at(h);
    const start = base.add(new THREE.Vector3(Math.cos(az) * R * 0.3, 0, Math.sin(az) * R * 0.3));
    branch(start, dir, pick(rand, LB.len) * k, R * (0.5 + w * 0.15) * k, 0);
  });
  if (LB.leader) branch(top.clone().add(new THREE.Vector3(0, -LB.drop + 0.2, 0)), new THREE.Vector3((rand() - 0.5) * 0.5, 1, (rand() - 0.5) * 0.5).normalize(), pick(rand, LB.leader), R * (0.5 + rand() * 0.1), 0);   // cành giữa vươn lên, che đỉnh thân
  crown.inside = inside;
  return { geos, twigs, hangs, crown };
}

// ---------- Gió (dùng chung cho mọi cây to) ----------
// setTreeWind({ strength: 0..2, dir: góc (radian) gió thổi tới, trees: hệ số riêng cây to }) -> mọi cây cùng đổi; strength 0 là lặng gió
//   strength dùng chung cho cây to + bụi (shrubs.js); trees chỉ nhân thêm cho cây to (vd 0.3: cây to rung nhẹ như bụi)
const WIND = { uWT: { value: 0 }, uWS: { value: 1 }, uWD: { value: new THREE.Vector2(1, 0) }, uWTree: { value: 1 } };
export function setTreeWind({ strength, dir, trees } = {}) {
  if (strength !== undefined) WIND.uWS.value = strength;
  if (trees !== undefined) WIND.uWTree.value = trees;
  if (dir !== undefined) WIND.uWD.value.set(Math.cos(dir), Math.sin(dir));
}
export const treeWind = WIND;
// Mỗi tấm lá: tâm tấm (c) lấy từ instanceMatrix, nên cả tấm cùng nhịp với cụm lá quanh nó.
//   - cơn gió chạy qua tán theo hướng gió (lúc mạnh lúc yếu), ngọn tán ngả theo nhiều hơn phía dưới
//   - từng cụm lá rung lắc lệch nhịp nhau
//   - từng tấm phất phơ: các góc tấm lật lên xuống nhanh
//   - uFlex: tấm lá rủ (liễu) - mép dưới đung đưa mạnh; uFlexX: tàu lá (dừa) - càng ra ngọn tàu càng đung đưa mạnh
const WIND_GLSL = `
uniform float uWT, uWS, uWTree, uFlex, uFlexX; uniform vec2 uWD;
float windHash(vec3 c) { return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float windGust(vec3 c) {                       // 0..1: cơn gió đang qua chỗ c
  float along = dot(c.xz, uWD);
  return 0.5 + 0.3 * sin(uWT * 0.55 - along * 0.13) + 0.2 * sin(uWT * 1.17 - along * 0.31 + c.y * 0.2);
}
vec3 windOffset(vec3 c, vec3 lp, vec3 n) {
  float h = clamp((c.y - 4.0) / 16.0, 0.0, 1.0);
  float ph = windHash(c) * 6.2832, g = windGust(c);
  vec3 dir = vec3(uWD.x, 0.0, uWD.y);
  vec3 o = dir * (g * 0.22 + 0.05 * sin(uWT * 1.4 + ph)) * h * h;                              // cả tán ngả theo gió
  o += vec3(sin(uWT * 2.3 + ph), 0.6 * sin(uWT * 2.9 + ph * 1.7), cos(uWT * 2.1 + ph * 1.3)) * (0.03 + 0.05 * g);   // cụm lá rung
  o += n * sin(uWT * (7.0 + 3.0 * g) + ph * 3.0 + lp.x * 3.5 + lp.y * 2.5) * (0.04 + 0.1 * g) * length(lp.xy);    // tấm lá phất phơ
  float bend = uFlex * max(0.0, 0.5 - lp.y) + uFlexX * max(0.0, lp.x);                          // phần rủ / ngọn tàu đung đưa
  o += (dir * (0.2 + 0.6 * g) + vec3(sin(uWT * 1.6 + ph), 0.0, cos(uWT * 1.2 + ph * 1.4)) * 0.3) * bend;
  return o * uWS * uWTree;
}
`;
const WIND_PROJECT = THREE.ShaderChunk.project_vertex.replace("mvPosition = instanceMatrix * mvPosition;",
  "mvPosition = instanceMatrix * mvPosition;\n\tmvPosition.xyz += windOffset(instanceMatrix[3].xyz, position, normalize(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0)));");
function addWind(sh, { flex = 0, flexX = 0 } = {}) {
  Object.assign(sh.uniforms, WIND, { uFlex: { value: flex }, uFlexX: { value: flexX } });
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\n" + WIND_GLSL)
    .replace("#include <project_vertex>", WIND_PROJECT);
}

// ---------- Tán lá ----------
// Mỗi "tấm lá" là 1 mảnh vuông vẽ sẵn 1 chùm cành lá nhỏ (ảnh canvas, nền trong suốt).
// Hàng nghìn tấm vẽ bằng InstancedMesh (1 lần vẽ cho cả tán), xoay ngẫu nhiên, gom quanh ngọn cành -> tán bông xù từng cụm.
// Màu từng tấm: sâu trong tán / mặt dưới thì sẫm, mép ngoài phía trên xanh non sáng.

// Cách vẽ ảnh 1 tấm lá theo kiểu lá: LEAF_PAINT[kiểu](ctx, N, rand, leaf); leaf(...) vẽ 1 chiếc lá thuôn
const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
const LEAF_PAINT = {
  // lá thuôn mũi nhọn (long não / cổ thụ): 7 nhánh nhỏ toả ra từ giữa, lá mọc so le dọc nhánh, chồng lên nhau dày đặc
  oval(x, N, rand, leaf) {
    for (let b = 0; b < 7; b++) {
      const a0 = (b / 7) * Math.PI * 2 + rand() * 0.5, L = N * (0.3 + rand() * 0.14);
      x.strokeStyle = "#4a3b26"; x.lineWidth = 3;
      x.beginPath(); x.moveTo(N / 2, N / 2); x.lineTo(N / 2 + Math.cos(a0) * L, N / 2 + Math.sin(a0) * L); x.stroke();
      for (let k = 0; k < 9; k++) {
        const t = 0.15 + (k / 9) * 0.85, px = N / 2 + Math.cos(a0) * L * t, py = N / 2 + Math.sin(a0) * L * t;
        const side = k % 2 ? 1 : -1, len = N * (0.085 + rand() * 0.04);
        const h = 88 + rand() * 22, sat = 45 + rand() * 20, li = 30 + rand() * 22;
        leaf(px, py, a0 + side * (0.6 + rand() * 0.5), len, len * 0.27, `hsl(${h},${sat}%,${li}%)`);
      }
      leaf(N / 2 + Math.cos(a0) * L, N / 2 + Math.sin(a0) * L, a0 + (rand() - 0.5) * 0.4, N * 0.1, N * 0.028, `hsl(${85 + rand() * 15},60%,${42 + rand() * 12}%)`);   // lá ngọn non
    }
  },
  // lá bàng: lá to bản hình trứng ngược (rộng ở đầu), mọc thành vòng hoa thị ở ngọn cành, lác đác lá đỏ / vàng
  big(x, N, rand) {
    const ob = (px, py, ang, len, wid, col) => {
      x.save(); x.translate(px, py); x.rotate(ang);
      x.beginPath(); x.moveTo(0, 0);
      x.bezierCurveTo(len * 0.3, -wid * 0.35, len * 0.5, -wid, len * 0.82, -wid * 0.85);
      x.quadraticCurveTo(len * 1.04, 0, len * 0.82, wid * 0.85);
      x.bezierCurveTo(len * 0.5, wid, len * 0.3, wid * 0.35, 0, 0);
      x.fillStyle = col; x.fill();
      const g = x.createLinearGradient(0, -wid, 0, wid);
      g.addColorStop(0, "rgba(255,255,220,0.18)"); g.addColorStop(0.5, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.15)");
      x.fillStyle = g; x.fill();
      x.strokeStyle = "rgba(230,240,200,0.35)"; x.lineWidth = 2;   // gân giữa + gân bên
      x.beginPath(); x.moveTo(len * 0.04, 0); x.lineTo(len * 0.95, 0);
      for (let k = 1; k <= 6; k++) { const t = k / 7.5; x.moveTo(len * t, 0); x.lineTo(len * (t + 0.12), -wid * 0.7 * Math.min(1, t * 1.6)); x.moveTo(len * t, 0); x.lineTo(len * (t + 0.12), wid * 0.7 * Math.min(1, t * 1.6)); }
      x.stroke();
      x.restore();
    };
    [[0.27, 0.3, 0.2], [0.73, 0.7, 0.2], [0.72, 0.26, 0.15], [0.5, 0.5, 0.44]].forEach(([cx, cy, L]) => {   // hoa thị nhỏ trước, to giữa sau cùng
      const n = 6 + Math.floor(rand() * 3), a0 = rand() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const r = rand(), len = N * L * (0.75 + rand() * 0.3);
        const col = r < 0.04 ? hsl(8 + rand() * 14, 70, 38 + rand() * 10) : r < 0.07 ? hsl(45, 70, 48) : hsl(95 + rand() * 15, 45 + rand() * 15, 26 + rand() * 12);
        ob(N * cx, N * cy, a0 + (k / n) * Math.PI * 2 + (rand() - 0.5) * 0.3, len, len * 0.42, col);
      }
    });
  },
  // lá phượng: lá kép lông chim 2 lần, lá chét li ti xanh mướt
  fern(x, N, rand, leaf) {
    for (let b = 0; b < 6; b++) {
      const a0 = (b / 6) * Math.PI * 2 + rand() * 0.4, L = N * (0.36 + rand() * 0.1);
      x.strokeStyle = "#5a6a2a"; x.lineWidth = 2.5;
      x.beginPath(); x.moveTo(N / 2, N / 2); x.lineTo(N / 2 + Math.cos(a0) * L, N / 2 + Math.sin(a0) * L); x.stroke();
      for (let k = 1; k <= 9; k++) {
        const t = k / 10, px = N / 2 + Math.cos(a0) * L * t, py = N / 2 + Math.sin(a0) * L * t;
        for (const side of [-1, 1]) {
          const pa = a0 + side * (1.0 + rand() * 0.25), pl = N * (0.07 + 0.06 * Math.sin(t * Math.PI));
          x.strokeStyle = "#6a7a34"; x.lineWidth = 1;
          x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(pa) * pl, py + Math.sin(pa) * pl); x.stroke();
          for (let j = 1; j <= 9; j++) {
            const qx = px + Math.cos(pa) * pl * (j / 10), qy = py + Math.sin(pa) * pl * (j / 10), c = hsl(90 + rand() * 20, 50 + rand() * 15, 32 + rand() * 18);
            leaf(qx, qy, pa + 1.25, N * 0.022, N * 0.008, c);
            leaf(qx, qy, pa - 1.25, N * 0.022, N * 0.008, c);
          }
        }
      }
    }
  },
  // hoa phượng: chùm hoa đỏ cam, 5 cánh (1 cánh cờ trắng vàng có vân đỏ), nhị đỏ dài, vài nụ
  flame(x, N, rand) {
    for (let c = 0; c < 4; c++) {
      const cx = N * (0.28 + rand() * 0.44), cy = N * (0.28 + rand() * 0.44), cr = N * 0.17;
      for (let f = 0; f < 9; f++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * cr, fx = cx + Math.cos(a) * d, fy = cy + Math.sin(a) * d;
        const pr = N * (0.032 + rand() * 0.014), rot = rand() * Math.PI * 2;
        for (let k = 0; k < 5; k++) {
          const pa = rot + (k / 5) * Math.PI * 2, std = k === 0;
          x.fillStyle = std ? hsl(45, 85, 82) : hsl(3 + rand() * 12, 92, 44 + rand() * 10);
          x.beginPath(); x.ellipse(fx + Math.cos(pa) * pr * 0.75, fy + Math.sin(pa) * pr * 0.75, pr * 0.78, pr * 0.58, pa, 0, Math.PI * 2); x.fill();
          if (std) {
            x.strokeStyle = hsl(0, 80, 45); x.lineWidth = 1;
            for (let v = -2; v <= 2; v++) { x.beginPath(); x.moveTo(fx, fy); x.lineTo(fx + Math.cos(pa + v * 0.15) * pr * 1.3, fy + Math.sin(pa + v * 0.15) * pr * 1.3); x.stroke(); }
          }
        }
        x.strokeStyle = hsl(355, 85, 38); x.lineWidth = 1.4;   // nhị
        for (let k = 0; k < 6; k++) { const sa = rot + Math.PI + (rand() - 0.5) * 1.4; x.beginPath(); x.moveTo(fx, fy); x.lineTo(fx + Math.cos(sa) * pr * 1.5, fy + Math.sin(sa) * pr * 1.5); x.stroke(); }
      }
      for (let k = 0; k < 4; k++) {                          // nụ
        x.fillStyle = hsl(0, 70, 30 + rand() * 10);
        x.beginPath(); x.ellipse(cx + (rand() - 0.5) * cr * 2, cy + (rand() - 0.5) * cr * 2, N * 0.012, N * 0.018, rand() * 3, 0, Math.PI * 2); x.fill();
      }
    }
  },
  // lá liễu: các sợi cành mảnh thả thẳng xuống, lá dài hẹp mọc dọc sợi chúc xuống
  willow(x, N, rand, leaf) {
    for (let k = 0; k < 7; k++) {
      const x0 = N * (0.12 + k * 0.126 + (rand() - 0.5) * 0.05), bend = (rand() - 0.5) * N * 0.08, end = N * (0.75 + rand() * 0.24);
      const sx = (y) => x0 + Math.sin((y / N) * 2.2) * bend;
      x.strokeStyle = "#6b5a2e"; x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(sx(0), 0);
      for (let y = 0; y <= end; y += N * 0.05) x.lineTo(sx(y), y);
      x.stroke();
      let side = 1;
      for (let y = N * 0.02; y < end; y += N * 0.032) {
        side = -side;
        leaf(sx(y), y, Math.PI / 2 + side * (0.3 + rand() * 0.25), N * (0.07 + rand() * 0.03), N * 0.011, hsl(72 + rand() * 18, 45 + rand() * 15, 34 + rand() * 16));
      }
    }
  },
  // tàu dừa (ảnh trải dọc theo tàu: trái = cuống, phải = ngọn; giữa là sống tàu): lá chét dài hẹp chĩa về phía ngọn, ngắn dần ở gốc và ngọn, vài chỗ rách
  palm(x, N, rand, leaf) {
    for (const side of [-1, 1]) for (let i = 0; i < 70; i++) {
      const u = 0.1 + (i / 70) * 0.88 + rand() * 0.004;
      const prof = Math.max(0, Math.min(1, (u - 0.08) * 6)) * Math.max(0, 1 - ((u - 0.38) / 0.66) ** 2);
      const reach = prof * N * 0.47;
      if (reach < 6 || rand() < 0.05) continue;
      const dx = reach * (0.45 + rand() * 0.1), dy = side * reach;
      leaf(u * N, N / 2, Math.atan2(dy, dx), Math.hypot(dx, dy), N * 0.012, hsl(70 + rand() * 18, 45 + rand() * 15, 28 + rand() * 14));
    }
    for (let i = 0; i < 20; i++) {                         // sống tàu: to ở cuống, nhỏ dần ra ngọn
      x.strokeStyle = "#9a8a48"; x.lineWidth = 7 * (1 - i / 22);
      x.beginPath(); x.moveTo((i / 20) * N, N / 2); x.lineTo(((i + 1) / 20) * N, N / 2); x.stroke();
    }
  },
};
// Tuỳ chọn vật liệu theo kiểu lá: độ đung đưa trong gió, ánh sáng trong mờ (emissive)
const LEAF_OPT = {
  willow: { flex: 0.7 },
  palm: { flexX: 0.9 },
  flame: { emissive: 0x2a0804 },
};

const leafCache = {};
function leafMaterial(kind = "oval") {
  if (leafCache[kind]) return leafCache[kind];
  const N = 512, c = document.createElement("canvas");
  c.width = c.height = N;
  const x = c.getContext("2d"), rand = rng(4242);
  const leaf = (px, py, ang, len, wid, col) => {             // 1 chiếc lá: hình thoi bầu, mũi nhọn, có gân giữa
    x.save(); x.translate(px, py); x.rotate(ang);
    x.beginPath(); x.moveTo(0, 0);
    x.bezierCurveTo(len * 0.25, -wid, len * 0.7, -wid * 0.8, len, 0);
    x.bezierCurveTo(len * 0.7, wid * 0.8, len * 0.25, wid, 0, 0);
    x.fillStyle = col; x.fill();
    x.strokeStyle = "rgba(0,0,0,0.18)"; x.lineWidth = 1.2;
    x.beginPath(); x.moveTo(len * 0.05, 0); x.lineTo(len * 0.9, 0); x.stroke();
    const g = x.createLinearGradient(0, -wid, 0, wid);      // nửa lá hứng sáng hơn
    g.addColorStop(0, "rgba(255,255,220,0.16)"); g.addColorStop(0.5, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.12)");
    x.fillStyle = g; x.fill();
    x.restore();
  };
  LEAF_PAINT[kind](x, N, rand, leaf);
  const opt = LEAF_OPT[kind] ?? {};
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, metalness: 0, alphaToCoverage: true, emissive: opt.emissive ?? 0x13240a, envMapIntensity: 0.35 });
  // Pháp tuyến "khối tán": mỗi tấm lá được chiếu sáng như 1 điểm trên bề mặt cụm lá tròn (aBlob) chứ không như tấm phẳng,
  // 2 mặt tấm như nhau -> tán sáng phía nắng, tối dần sang phía khuất, cụm lá bông tròn; ánh xanh trong mờ (emissive) để phía khuất không đen kịt
  mat.onBeforeCompile = (sh) => {
    addWind(sh, opt);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aBlob;")
      .replace("#include <defaultnormal_vertex>", `#include <defaultnormal_vertex>
transformedNormal = normalize(mix(normalize(transformedNormal), normalize(normalMatrix * aBlob), 0.8));
{ vec3 c = instanceMatrix[3].xyz; float ph = windHash(c) * 6.2832, g = windGust(c);   // lá lật trong gió -> tán loé sáng lấp lánh
  transformedNormal = normalize(transformedNormal + normalMatrix * vec3(sin(uWT * 5.0 + ph), 0.5 * sin(uWT * 6.3 + ph * 2.0), cos(uWT * 4.4 + ph)) * (0.08 + 0.22 * g) * uWS * uWTree); }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
  };
  mat.customProgramCacheKey = () => "bigtree-leaf";
  keepAlphaFar(mat);                                         // ở xa lá không bị cắt mất (cây trơ cành)
  // bóng lá dưới đất cũng rung theo gió
  mat.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
  mat.userData.depth.onBeforeCompile = (sh) => addWind(sh, opt);
  mat.userData.depth.customProgramCacheKey = () => "bigtree-leaf-depth";
  return (leafCache[kind] = mat);
}

// ảnh 1 chùm lá (nền trong suốt) để cây khác dùng lại (oakforest.js: tấm lá phủ tán sồi)
export const leafCardTexture = (kind = "oval") => leafMaterial(kind).map;

// Gom các tấm lá { m: ma trận, c: màu, b: pháp tuyến khối } thành 1 InstancedMesh (geo: hình 1 tấm, mặc định mảnh vuông 1 x 1)
function leafMesh(items, kind, name, geo = new THREE.PlaneGeometry(1, 1)) {
  const blob = new Float32Array(items.length * 3);
  geo.setAttribute("aBlob", new THREE.InstancedBufferAttribute(blob, 3));
  const mat = leafMaterial(kind), mesh = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c); it.b.toArray(blob, i * 3); });
  mesh.customDepthMaterial = mat.userData.depth;
  mesh.castShadow = true;                                    // không nhận bóng: độ sáng tối trong tán đã tô bằng màu từng tấm (đỡ loang lổ)
  mesh.name = name;
  return mesh;
}

// Trả về mảng mesh: lá (+ hoa nếu loài có hoa)
// grow: phóng to tấm lá (bản nhẹ: ít tấm hơn, mỗi tấm to hơn để tán vẫn kín); số tấm lẻ thì làm tròn ngẫu nhiên
function makeFoliage(rand, { twigs, crown, density = 1, F, grow = 1 }) {
  const per = F.per;
  // lấp chỗ trống: rải điểm trên lớp vỏ ngoài của tán, điểm nào gần cành (< F.near m) thì thêm 1 cụm lá (lv 9)
  twigs = twigs.slice();
  const near = twigs.filter((t) => t.lv >= 2);
  for (let k = 0; k < F.fill * density; k++) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2, rr = Math.sqrt(1 - u * u), sh = 0.7 + rand() * 0.3;
    const p = new THREE.Vector3(Math.cos(a) * rr * crown.rx * sh, crown.cy + u * crown.ry * sh, Math.sin(a) * rr * crown.rx * sh);
    if (p.y < F.minY + crown.lift || crown.inside(p) > 1) continue;
    let best = 1e9;
    for (const t of near) { const d = t.p.distanceToSquared(p); if (d < best) best = d; }
    if (best < F.near * F.near) twigs.push({ p, lv: 9 });
  }
  const leaves = [], blooms = [];
  const q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1), yAxis = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const dark = new THREE.Color(F.dark), mid = new THREE.Color(F.mid), lime = new THREE.Color(F.lime);
  const center = new THREE.Vector3(0, crown.cy - crown.ry * 0.35, 0);
  twigs.forEach((tw) => {
    const want = (per[tw.lv] ?? 3) * density, n = grow > 1 ? Math.floor(want + rand()) : Math.round(want);
    for (let k = 0; k < n; k++) {
      const out = tw.p.clone().sub(center).normalize();
      let nrm;
      if (F.hang) {                                          // tấm lá rủ (liễu): đứng thẳng, mép trên treo ở cành, quay ra ngoài
        const size = pick(rand, F.size) * Math.sqrt(grow), hh = size * F.hang;
        pos.copy(tw.p).add(new THREE.Vector3(rand() - 0.5, rand() * 0.3, rand() - 0.5).multiplyScalar(F.spread));
        pos.y -= hh * 0.45;
        if (pos.y - hh * 0.5 < F.clear[0]) continue;
        nrm = new THREE.Vector3(out.x + (rand() - 0.5) * 1.2, 0, out.z + (rand() - 0.5) * 1.2).normalize();
        q.setFromAxisAngle(yAxis, Math.atan2(nrm.x, nrm.z));
        sc.set(size, hh, size);
      } else {
        pos.copy(tw.p).add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(F.spread)).addScaledVector(out, 0.25);
        const rh = Math.hypot(pos.x, pos.z);                 // dưới tán để trống: sát thân thấy rõ thân cây, mép ngoài tán rủ thấp hơn
        if (pos.y < F.clear[0] + crown.lift + F.clear[1] * Math.max(0, 1 - rh / F.clear[2]) + rand() * 0.6) continue;
        // mặt tấm lá: hướng ra ngoài tán + chếch lên trời + ngẫu nhiên (faceUp: lá xếp nằm ngang như bàng)
        nrm = out.clone().multiplyScalar(0.7).add(new THREE.Vector3(rand() - 0.5, rand() - 0.5 + 0.35, rand() - 0.5).multiplyScalar(1.4)).normalize();
        if (F.faceUp) { nrm.y += F.faceUp; nrm.normalize(); }
        q.setFromUnitVectors(zAxis, nrm);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, rand() * Math.PI * 2));
        const size = pick(rand, F.size) * grow;
        sc.set(size, size, size);
      }
      const m = new THREE.Matrix4().compose(pos, q, sc);
      // độ sáng: càng ra mép ngoài / càng cao / mặt hướng lên thì càng sáng
      const edge = Math.min(1, crown.inside(pos));
      const f = Math.max(0, Math.min(1, edge ** 2.2 * 0.85 + (pos.y - crown.cy) / crown.ry * 0.2 + nrm.y * 0.1 + (rand() - 0.5) * 0.15));
      const bloom = F.bloom && f > F.bloom.edge && rand() < F.bloom.share;   // hoa nở ở mép ngoài phía trên tán
      if (bloom) col.setRGB(1, 1, 1).multiplyScalar(0.7 + f * 0.3);
      else {
        col.copy(dark).lerp(mid, Math.min(1, f * 1.25));
        if (f > 0.75 && rand() < 0.6) col.lerp(lime, (f - 0.75) * 2.4);   // chồi non xanh nõn ở ngọn
      }
      const bn = F.hang ? nrm.clone().setY(0.7)                // tấm rủ: chiếu sáng như rèm hướng ra ngoài, hơi ngửa lên
        : pos.clone().sub(tw.p).normalize().multiplyScalar(0.6).add(pos.clone().sub(center).normalize());   // nửa theo cụm lá, nửa theo cả tán
      (bloom ? blooms : leaves).push({ m, c: col.clone(), b: bn.normalize() });
    }
  });
  const meshes = [leafMesh(leaves, F.tex, "leaves")];
  if (blooms.length) meshes.push(leafMesh(blooms, F.bloom.tex, "flowers"));
  return meshes;
}

// ---------- Cây dừa: thân cong có vân đốt, chùm tàu lá xếp xoắn ốc trên ngọn, buồng dừa ----------
// 1 tàu lá dài 1 (theo trục x): cuống cong lên rồi rủ xuống, 2 bên lá chét gập xuống thành hình chữ V
function frondGeometry() {
  const NS = 16, cols = [0, 0.25, 0.5, 0.75, 1], pos = [], uv = [], idx = [];
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    for (const v of cols) {
      const z = (v - 0.5) * 0.42, a = Math.abs(z);
      pos.push(t, 0.32 * t - 0.8 * t * t - a * (0.5 + 0.5 * t), z);
      uv.push(t, v);
    }
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, b = a + 5; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

let nutMat = null;
function makePalm(kind, sp, { seed, size, q = 1 }) {
  const rand = rng(seed * 7919 + 13), s = seed % 997;
  const H = pick(rand, sp.H), R = pick(rand, sp.R), lean = pick(rand, sp.lean), dir = rand() * Math.PI * 2;
  // thân: gốc ngả ra rồi cong dần lên thẳng đứng ở ngọn
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10, k = lean * H * (1 - (1 - u) ** 1.8);
    pts.push(new THREE.Vector3(Math.cos(dir) * k + (rand() - 0.5) * 0.06, -0.3 + (H + 0.3) * u, Math.sin(dir) * k + (rand() - 0.5) * 0.06));
  }
  const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
  // gốc phình to, thon dần lên; vân đốt (sẹo tàu lá cũ) cách nhau ~10 cm
  const radius = (t) => { const m = t * len; return R * (1 + 0.9 * Math.exp(-m / 0.5)) * (1 - 0.22 * t) * (1 + 0.06 * (1 - ((m / 0.1) % 1))); };
  const trunkGeo = tube(curve, radius, { seg: Math.round(len / 0.035), around: 14, bumpy: 0.03, s, q });
  const tc = trunkGeo.attributes.color;                       // thân dừa xám sáng hơn thân gỗ
  for (let i = 0; i < tc.count; i++) tc.setXYZ(i, tc.getX(i) * 2.3, tc.getY(i) * 2.2, tc.getZ(i) * 2.0);
  const top = curve.getPointAt(1);
  const bud = new THREE.SphereGeometry(R * 1.9, 12, 8);      // chùm bẹ lá ở ngọn
  bud.scale(1, 1.5, 1); bud.translate(top.x, top.y, top.z);
  bud.setAttribute("color", new THREE.Float32BufferAttribute(new Array(bud.attributes.position.count).fill([0.75, 0.62, 0.45]).flat(), 3));
  const wood = new THREE.Mesh(mergeGeometries([trunkGeo, bud]), barkMaterial());
  wood.castShadow = wood.receiveShadow = true;
  wood.name = "wood";
  // buồng dừa: quả xanh / vàng / nâu chụm dưới chùm tàu
  nutMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const nuts = [], NUT = [0x5f8a22, 0x7a9a2a, 0xc9a227, 0x6b4a2b];
  for (let i = 0, n = Math.floor(pick(rand, sp.nuts)); i < n; i++) {
    const a = rand() * Math.PI * 2, d = R * 1.8 + rand() * 0.15, g = new THREE.SphereGeometry(0.13, 10, 8);
    g.scale(1, 1.15, 1); g.translate(top.x + Math.cos(a) * d, top.y - 0.2 - rand() * 0.35, top.z + Math.sin(a) * d);
    const c = new THREE.Color(NUT[Math.floor(rand() * NUT.length)]);
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill([c.r, c.g, c.b]).flat(), 3));
    nuts.push(g);
  }
  const nut = new THREE.Mesh(mergeGeometries(nuts), nutMat);
  nut.castShadow = true; nut.name = "nuts";
  // tàu lá: xếp xoắn ốc theo góc vàng; tàu non ở giữa vươn lên, tàu già bên dưới rủ xuống, lác đác tàu khô
  const F = sp.leaves, items = [], dark = new THREE.Color(F.dark), mid = new THREE.Color(F.mid), col = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(0, 0, 1), xAxis = new THREE.Vector3(1, 0, 0);
  const nF = Math.round(pick(rand, sp.fronds));
  for (let i = 0; i < nF; i++) {
    const u = i / nF, az = i * 2.39996 + rand() * 0.3;
    const dead = u > 0.6 && rand() < 0.12;
    const pitch = dead ? -1.25 - rand() * 0.25 : 0.95 - u * 1.45 + (rand() - 0.5) * 0.25;
    const L = pick(rand, sp.frondLen) * (0.75 + 0.35 * u);
    const p = top.clone().add(new THREE.Vector3(Math.cos(az) * R * 1.2, R * 1.5 - 0.15 * u, Math.sin(az) * R * 1.2));
    const q = new THREE.Quaternion().setFromAxisAngle(yAxis, -az)
      .multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, pitch))
      .multiply(new THREE.Quaternion().setFromAxisAngle(xAxis, (rand() - 0.5) * 0.4));
    if (dead) col.setHex(0x8a6a3a); else col.copy(dark).lerp(mid, 0.35 + 0.65 * (1 - u) * (0.6 + rand() * 0.4));
    items.push({ m: new THREE.Matrix4().compose(p, q, new THREE.Vector3(L, L, L)), c: col.clone(), b: new THREE.Vector3(Math.cos(az), 1.2, Math.sin(az)).normalize() });
  }
  const g = new THREE.Group();
  g.add(wood, nut, leafMesh(items, F.tex, "leaves", frondGeometry()));
  g.scale.setScalar(size);
  g.userData = { kind: "plant", plant: kind, vi: sp.vi, en: sp.en, trunkTop: top, trunkRadius: R,
    update: (dt, t) => { WIND.uWT.value = t; } };
  return g;
}

// ---------- Bảng loài cây ----------
// Mỗi thông số dạng [a, b] nghĩa là ngẫu nhiên trong khoảng a .. a + b (theo seed).
//   R, H: bán kính thân / chiều cao thân tới chỗ chia cành chính (m); roots: số rễ nổi; twist, lean: thân vặn / nghiêng
//   trunk: dáng thân (xem TRUNK)
//   limbs: cành chính (n: số cành, el: góc nghiêng so với mặt đất, len: dài, drop: mọc từ dưới đỉnh thân bao nhiêu m,
//          rise: đoạn vươn thẳng lên trong lòng thân, leader: dài cành giữa vươn lên - null là không có,
//          tiers: cành mọc thành tầng dọc thân { n: số tầng, from: tầng thấp nhất ở (phần) chiều cao thân, per: số cành mỗi tầng })
//   crown: bao tán bầu dục (cy: tâm cao, rx: bán kính ngang, ry: bán kính dọc, bump: mép lồi lõm;
//          onTop: cy, leaves.minY, leaves.clear[0] tính từ đỉnh thân thay vì từ mặt đất)
//   levels: từng cấp cành (xem LEVELS); aerial: rễ phụ thả từ cành { thin: số chùm rễ mảnh, pillars: số rễ cột }
//   leaves: tán lá (tex: kiểu ảnh lá, per: số tấm lá mỗi chỗ mọc lá theo cấp cành,
//          fill: số điểm thử lấp chỗ trống, near: lấp khi gần cành < near m, minY: không lấp dưới độ cao này,
//          clear: dưới tán để trống [cao sát mép, cao thêm sát thân, bán kính], spread: độ toả tấm lá quanh chỗ mọc, size: cỡ tấm lá,
//          faceUp: lá nằm ngang, hang: tấm lá rủ đứng (tỉ lệ dài / rộng), bloom: hoa { tex, edge: độ ra mép tán, share: tỉ lệ },
//          dark / mid / lime: màu lá trong tán / mép ngoài / chồi non)
//   palm: true -> dựng kiểu cây dừa (H, R, lean, fronds: số tàu, frondLen: dài tàu, nuts: số quả)
// dome: đoạn đỉnh thân khum tròn, fork: [đoạn phình về phía cành chính, độ dài chuyển], taper: thon dần lên, flute / flutes: độ sâu / số gờ dọc
const TRUNK = { dome: 1.3, fork: [2.6, 1.8], taper: 0.08, flute: 0.16, flutes: [5, 4] };
export const SPECIES = {
  ancient: {
    vi: "Cây cổ thụ", en: "Ancient tree",
    R: [0.95, 0.25], H: [3.6, 1.0], roots: [6, 3], twist: [0.08, 0.08], lean: [0.03, 0.05],
    limbs: { n: [4, 3], el: [0.32, 0.38], len: [9, 3], drop: 2.4, rise: 1.0, leader: [8, 2] },
    crown: { cy: [11, 1.5], rx: [11.5, 2], ry: [8.5, 1.5], bump: 0.28 },
    levels: LEVELS,
    leaves: { tex: "oval", per: { 1: 3, 2: 5, 3: 6, 9: 4 }, fill: 1100, near: 3.2, minY: 5, clear: [4, 2, 8], spread: 1.6, size: [1.2, 0.8], dark: 0x24401a, mid: 0xbadc8c, lime: 0xe2ffa0 },
  },
  // cây đa: thân rất to nhiều múi như nhiều thân xoắn vào nhau, rễ nổi bò rộng, cành chính dài vươn ngang, tán rộng ~30 m, rễ phụ thả từ cành
  da: {
    vi: "Cây đa", en: "Banyan tree",
    R: [1.35, 0.35], H: [4, 1.2], roots: [9, 4], twist: [0.15, 0.1], lean: [0.02, 0.03],
    trunk: { flute: 0.42, flutes: [8, 5] },
    limbs: { n: [5, 3], el: [0.12, 0.25], len: [12, 3], drop: 2.6, rise: 1.0, leader: [7, 2] },
    crown: { cy: [10, 1.5], rx: [14, 2], ry: [7.5, 1.5], bump: 0.3 },
    levels: [{ ...LEVELS[0], up: 0.15 }, LEVELS[1], LEVELS[2], LEVELS[3]],
    aerial: { thin: 55, pillars: [3, 3] },
    leaves: { tex: "oval", per: { 1: 3, 2: 5, 3: 6, 9: 4 }, fill: 1500, near: 3.5, minY: 5, clear: [4.5, 2, 9], spread: 1.7, size: [1.3, 0.8], dark: 0x173010, mid: 0x8fba5e, lime: 0xbfe08a },
  },
  // cây sao / dầu (cây đường phố Sài Gòn): thân thẳng vút 15 - 19 m không cành, tán hẹp cao lởm chởm trên ngọn, cành chếch lên
  sao: {
    vi: "Cây sao", en: "Hopea tree",
    R: [0.42, 0.12], H: [15, 4], roots: [3, 3], twist: [0.02, 0.02], lean: [0.02, 0.04],
    limbs: { n: [4, 2], el: [0.8, 0.4], len: [6, 2.5], drop: 1.6, rise: 0.8, leader: [7, 2] },
    crown: { cy: [5, 1.5], rx: [4.2, 1.5], ry: [6.5, 1.5], bump: 0.6, onTop: true },
    levels: [
      { seg: 22, around: 14, pts: 5, kids: [3, 5], up: 0.35, curl: 0.22, bumpy: 0.08 },
      { seg: 14, around: 10, pts: 4, kids: [3, 4], up: 0.2, curl: 0.32, bumpy: 0.06 },
      { seg: 8, around: 6, pts: 3, kids: [2, 3], up: 0.12, curl: 0.3, bumpy: 0.04 },
      { seg: 5, around: 5, pts: 3, kids: [0, 0], up: 0.12, curl: 0.25, bumpy: 0 },
    ],
    leaves: { tex: "oval", per: { 1: 2, 2: 4, 3: 5, 9: 3 }, fill: 200, near: 1.6, minY: 0, clear: [-0.5, 0, 1], spread: 1.2, size: [1.0, 0.6], dark: 0x1b3313, mid: 0x9cc06e, lime: 0xc6e88a },
  },
  // cây bàng: thân thẳng, cành mọc ngang thành từng tầng (tầng dưới dài, lên trên ngắn dần), lá to xếp hoa thị nằm ngang ở ngọn cành
  bang: {
    vi: "Cây bàng", en: "Tropical almond",
    R: [0.36, 0.1], H: [8.5, 2], roots: [4, 3], twist: [0.03, 0.03], lean: [0.01, 0.03],
    trunk: { dome: 0.6, fork: [1, 1], taper: 0.45, flute: 0.1 },
    limbs: { n: [0, 1], el: [-0.02, 0.15], len: [6.5, 1.5], drop: 0.8, rise: 0.25, leader: [2.5, 1], tiers: { n: [3, 2], from: 0.35, per: [3, 2] } },
    crown: { cy: [7.5, 1], rx: [7, 1.5], ry: [6.2, 1], bump: 0.25 },
    levels: [
      { seg: 20, around: 12, pts: 5, kids: [3, 4], up: 0.12, curl: 0.12, bumpy: 0.06, yPref: 0.05 },
      { seg: 10, around: 6, pts: 4, kids: [2, 3], up: 0.08, curl: 0.2, bumpy: 0.03, yPref: 0.05 },
      { seg: 5, around: 4, pts: 3, kids: [0, 0], up: 0.18, curl: 0.2, bumpy: 0 },
    ],
    leaves: { tex: "big", per: { 1: 1, 2: 4, 9: 0 }, fill: 0, near: 0, minY: 0, clear: [1.5, 0, 1], spread: 0.6, size: [1.1, 0.5], faceUp: 0.9, dark: 0x2b4a18, mid: 0xbfe08a, lime: 0xe0f5a0 },
  },
  // cây phượng: thân thấp, vài cành chính toả rộng ra thấp, tán dù xoè rộng dẹt, lá kép li ti, hoa đỏ rực phủ mặt trên tán
  phuong: {
    vi: "Cây phượng", en: "Flame tree",
    R: [0.38, 0.12], H: [2.6, 1], roots: [4, 3], twist: [0.05, 0.05], lean: [0.03, 0.06],
    trunk: { dome: 0.7, fork: [1.4, 1.0], taper: 0.15 },
    limbs: { n: [3, 2], el: [0.22, 0.3], len: [8, 2.5], drop: 1.2, rise: 0.5, leader: null },
    crown: { cy: [6.2, 0.8], rx: [9, 2], ry: [3.4, 0.6], bump: 0.25 },
    levels: [
      { seg: 22, around: 14, pts: 6, kids: [4, 6], up: 0.25, curl: 0.18, bumpy: 0.08 },
      { seg: 14, around: 9, pts: 5, kids: [3, 4], up: 0.15, curl: 0.3, bumpy: 0.05, yPref: 0.5 },
      { seg: 8, around: 6, pts: 4, kids: [3, 4], up: 0.08, curl: 0.28, bumpy: 0.03 },
      { seg: 5, around: 4, pts: 3, kids: [0, 0], up: 0.1, curl: 0.22, bumpy: 0 },
    ],
    leaves: { tex: "fern", per: { 1: 2, 2: 4, 3: 5, 9: 4 }, fill: 1000, near: 3, minY: 4, clear: [3.6, 1, 6], spread: 1.5, size: [1.3, 0.7], faceUp: 0.5, dark: 0x2a4a14, mid: 0xb8dc70, lime: 0xd8f090, bloom: { tex: "flame", edge: 0.55, share: 0.45 } },
  },
  // cây liễu rủ: thân ngắn, cành chính vươn lên rồi cong rủ xuống, sợi cành mảnh thả thẳng gần chạm đất như mái tóc
  lieu: {
    vi: "Cây liễu rủ", en: "Weeping willow",
    R: [0.32, 0.1], H: [2.4, 0.8], roots: [4, 2], twist: [0.06, 0.06], lean: [0.03, 0.06],
    trunk: { dome: 0.7, fork: [1.4, 1.0], taper: 0.15 },
    limbs: { n: [4, 2], el: [0.85, 0.4], len: [5, 1.5], drop: 1.0, rise: 0.5, leader: [4, 1] },
    crown: { cy: [6, 0.8], rx: [5, 1.2], ry: [3.6, 0.8], bump: 0.3 },
    levels: [
      { seg: 18, around: 12, pts: 5, kids: [3, 4], up: 0.15, curl: 0.2, bumpy: 0.08 },
      { seg: 12, around: 7, pts: 5, kids: [3, 4], up: 0, droop: 0.1, curl: 0.25, bumpy: 0.04, yPref: 0.3 },
      { seg: 8, around: 5, pts: 4, kids: [3, 4], up: 0, droop: 0.16, curl: 0.2, bumpy: 0, yPref: -0.4 },
      { seg: 6, around: 3, pts: 4, kids: [0, 0], up: 0, curl: 0.05, bumpy: 0, pend: true, twigs: 5 },
    ],
    leaves: { tex: "willow", hang: 2.6, per: { 1: 0, 2: 1, 3: 2, 9: 0 }, fill: 0, near: 0, minY: 0, clear: [1.0, 0, 1], spread: 0.35, size: [0.65, 0.25], dark: 0x5a7f2a, mid: 0xd6ec8e, lime: 0xeef8b0 },
  },
  // cây non: thân mảnh, cao 5 - 7 m, tán bầu dục nhỏ, lá xanh non - trồng xen cho map đỡ đều
  non: {
    vi: "Cây non", en: "Young tree",
    R: [0.1, 0.05], H: [1.6, 0.8], roots: [0, 1], twist: [0.02, 0.03], lean: [0.02, 0.05],
    trunk: { dome: 0.35, fork: [0.7, 0.5], taper: 0.3 },
    limbs: { n: [3, 2], el: [0.75, 0.35], len: [2.6, 1], drop: 0.5, rise: 0.25, leader: [3, 1] },
    crown: { cy: [4.2, 0.8], rx: [2.1, 0.6], ry: [2.7, 0.6], bump: 0.3 },
    levels: [
      { seg: 12, around: 8, pts: 4, kids: [3, 4], up: 0.25, curl: 0.25, bumpy: 0.05 },
      { seg: 8, around: 6, pts: 3, kids: [3, 4], up: 0.15, curl: 0.3, bumpy: 0.03 },
      { seg: 5, around: 4, pts: 3, kids: [0, 0], up: 0.1, curl: 0.25, bumpy: 0 },
    ],
    leaves: { tex: "oval", per: { 1: 2, 2: 3, 9: 2 }, fill: 250, near: 1.2, minY: 2.2, clear: [1.9, 0.4, 2], spread: 0.8, size: [0.75, 0.4], dark: 0x2f5a1c, mid: 0xc4e88e, lime: 0xe6ffb0 },
  },
  // cây dừa: thân mảnh cong ngả, vân đốt, chùm 18 - 25 tàu lá xoè trên ngọn, buồng dừa
  dua: {
    vi: "Cây dừa", en: "Coconut palm", palm: true,
    H: [9, 5], R: [0.16, 0.04], lean: [0.1, 0.15], fronds: [18, 7], frondLen: [4.2, 1.2], nuts: [5, 9],
    leaves: { tex: "palm", dark: 0x3d5c1a, mid: 0xc2d66e },
  },
};

const pick = (rand, [a, b]) => a + rand() * b;

// ---------- Hàm gọi chung ----------
// Mức chi tiết: high - ngắm gần; low - đặt map (~1/10 tam giác: ống gỗ ít mặt, bỏ gỗ cành nhỏ nhất, lá ít tấm mà tấm to)
const DETAIL = { high: { q: 1, skip: 0, leaf: 1 }, low: { q: 0.3, skip: 1, leaf: 0.3 } };

// kind: tên loài trong SPECIES; size: tỉ lệ cả cây; seed: mỗi seed 1 dáng cây khác nhau; density: độ dày tán lá; detail: "high" | "low"
export function makeBigTree(kind = "ancient", { seed = 1, size = 1, density = 1, detail = "high" } = {}) {
  const sp = SPECIES[kind], D = DETAIL[detail];
  if (!sp) throw new Error(`Chưa có loài cây: ${kind}`);
  if (sp.palm) { const p = makePalm(kind, sp, { seed, size, q: D.q }); p.userData.skyTree = true; return p; }   // skyground.js: thú bay không xuyên
  const rand = rng(seed * 7919 + 13);
  const s = seed % 997;
  const T = { ...TRUNK, ...sp.trunk };
  const R = pick(rand, sp.R);                      // bán kính thân (m)
  const H = pick(rand, sp.H);                      // thân cao tới chỗ chia cành chính
  const nRoots = sp.roots[0] + Math.floor(rand() * sp.roots[1]), off = rand() * Math.PI * 2;
  const roots = [];
  for (let i = 0; i < nRoots; i++) roots.push({ a: off + (i / nRoots) * Math.PI * 2 + (rand() - 0.5) * 0.5, w: 0.55 + rand() * 0.6 });
  // cành chính toả đều quanh đỉnh thân
  const LB = sp.limbs, nl = LB.n[0] + Math.floor(rand() * LB.n[1]), offL = rand() * Math.PI * 2, limbs = [];
  for (let i = 0; i < nl; i++) limbs.push({ az: offL + (i / nl) * Math.PI * 2 + (rand() - 0.5) * 0.6, el: pick(rand, LB.el), w: 0.6 + rand() * 0.4 });
  if (LB.tiers) {                                  // cành tầng: mỗi tầng vài cành toả đều, tầng sau xoay lệch tầng trước, lên cao ngắn dần
    const TI = LB.tiers, nT = TI.n[0] + Math.floor(rand() * TI.n[1]);
    let az0 = rand() * Math.PI * 2;
    for (let i = 0; i < nT; i++) {
      const u = i / Math.max(1, nT - 1), np = TI.per[0] + Math.floor(rand() * TI.per[1]);
      for (let j = 0; j < np; j++) limbs.push({ az: az0 + (j / np) * Math.PI * 2 + (rand() - 0.5) * 0.5, el: pick(rand, LB.el), w: 0.6 + rand() * 0.4, h: H * (TI.from + (0.95 - TI.from) * u) + (rand() - 0.5) * 0.3, k: 1 - 0.55 * u });
      az0 += 2.4;
    }
  }
  const { q } = D, skip = D.skip && sp.levels.length >= 4 ? 2 : D.skip;
  const trunk = trunkGeometry(rand, { R, H, roots, limbs: limbs.filter((l) => l.h === undefined), twist: pick(rand, sp.twist), lean: pick(rand, sp.lean), s, T, q });
  const br = growBranches(rand, { R, top: trunk.top, at: trunk.at, limbs, s, sp, q, skip });
  const parts = [trunk.geo, ...rootGeometries(rand, { R, roots, s, q }), ...br.geos];
  const foliage = makeFoliage(rand, { twigs: br.twigs, crown: br.crown, density: density * D.leaf, F: sp.leaves, grow: 1 / Math.sqrt(D.leaf) });
  if (sp.aerial) parts.push(...aerialRoots(rand, { hangs: br.hangs, A: sp.aerial, s, q }));
  const wood = new THREE.Mesh(mergeGeometries(parts), barkMaterial());
  wood.castShadow = wood.receiveShadow = true;
  wood.name = "wood";
  const g = new THREE.Group();
  g.add(wood, ...foliage);
  g.scale.setScalar(size);
  g.userData = { kind: "plant", plant: kind, vi: sp.vi, en: sp.en, trunkTop: trunk.top, trunkRadius: R, twigs: br.twigs, crown: br.crown,
    update: (dt, t) => { WIND.uWT.value = t; } };   // gọi mỗi khung hình (t: giây) để lá chuyển động
  g.userData.skyTree = true;                                          // skyground.js: thú bay không xuyên
  return g;
}

// Tên cũ, vẫn dùng được
export const makeAncientTree = (opts) => makeBigTree("ancient", opts);
