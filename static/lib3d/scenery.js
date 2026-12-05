// Thư viện vật đứng yên kiểu núi non cổ trang: vách núi đá, cổng gỗ mái ngói cong, cầu gỗ cũ, bụi dương xỉ.
// Chi tiết nằm ở ảnh dán (surfaces.js), khối ít -> mỗi vật gộp còn vài lệnh vẽ (mergeStatic).
//   import { cliff, gate, bridge } from "./lib3d/scenery.js";
//   const g = new THREE.Group(); g.add(cliff({ r: 10, h: 45, seed: 3 })); ... mergeStatic(g);   // nhiều vách -> 1 lệnh vẽ
//   scene.add(gate({ span: 10 }));        // cổng quay mặt về +z, chân cột ở y = 0
//   scene.add(bridge({ len: 22 }));       // cầu dọc trục z, mặt cầu 2 đầu ở y = 0, giữa võng xuống `sag`
//   scene.add(ferns({ count: 600, place: (i, R) => ({ x, y, z, s: 1, k: 0.8 }) }));   // cả đám dương xỉ = 1 lệnh vẽ (k: độ sáng 0..1)
import { THREE, box, cyl, cone, textTexture, mergeStatic, keepAlphaFar } from "./core.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeNoise } from "./terrain.js";
import { rng } from "./nature.js";
import { surface, topCover, SCALE } from "./surfaces.js";

const named = (g, en, vi) => { g.userData.en = en; g.userData.vi = vi; return g; };
const shade = (g) => { g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return g; };

// UV theo mét cho khối hộp / trụ: mỗi mặt chiếu theo trục pháp tuyến lớn nhất -> ảnh không bị kéo giãn trên khối dài.
// swap: đổi u <-> v (vân gỗ chạy ngang thay vì dọc, dùng cho xà ngang, ván cầu)
export function meterUV(geo, size, swap = false) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    if (swap) [u, v] = [v, u];
    uv.setXY(i, u / size, v / size);
  }
  uv.needsUpdate = true;
  return geo;
}

// ---------- Vách núi đá dựng đứng (kiểu núi đá vôi) ----------
// Trụ đá thon dần lên trên, mặt lồi lõm theo nhiễu, có gờ đá xếp tầng ngang. lean: nghiêng đỉnh ra (mét). moss: rêu phủ gờ + đỉnh
// seg: số cạnh quanh trụ, step: cao mỗi tầng lưới (m) - ít hơn cho vách ở xa / hàng sau (đỡ tam giác)
export function cliff({ r = 10, h = 40, seed = 1, lean = [0, 0], moss = true, seg = 28, step = 3 } = {}) {
  const N = makeNoise(seed), geo = new THREE.CylinderGeometry(r * 0.55, r, h, seg, Math.max(6, Math.round(h / step)), false);
  geo.translate(0, h / 2, 0);
  const p = geo.attributes.position, uv = geo.attributes.uv, nrm = geo.attributes.normal;
  const around = Math.max(1, Math.round((Math.PI * 2 * r * 0.8) / SCALE.rock));   // số lần lặp ảnh quanh trụ (số nguyên -> khớp đường nối)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const ca = Math.cos(a) * 1.3, sa = Math.sin(a) * 1.3, t = y / h;
    const k = 1 + 0.32 * N.fbm(ca + y * 0.03, sa - y * 0.025, 4) + 0.12 * N.fbm(ca * 4 + y * 0.12, sa * 4, 2)
      + 0.05 * Math.sin(y * 0.9 + N.n2(ca, sa) * 3);                                 // gờ đá ngang
    const cap = Math.abs(nrm.getY(i)) > 0.9;
    p.setXYZ(i, x * k + lean[0] * t * t, y, z * k + lean[1] * t * t);
    if (cap) uv.setXY(i, x / SCALE.rock, z / SCALE.rock);
    else uv.setXY(i, uv.getX(i) * around, y / SCALE.rock);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, moss ? topCover(surface("rock"), "moss") : surface("rock"));
  m.castShadow = m.receiveShadow = true;
  return named(m, "cliff", "vách núi");
}

// ---------- Mái ngói cong: 2 mái dốc lõm, 4 góc vểnh lên ----------
// Dài L theo x, sâu D theo z, cao h từ mép mái tới nóc, curl: độ vểnh góc (mét)
function roofGeo(L, D, h, curl) {
  const geo = new THREE.PlaneGeometry(L, D, 24, 12), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = -p.getY(i), t = Math.min(1, Math.abs(z) / (D / 2)), e = Math.min(1, Math.abs(x) / (L / 2));
    const y = h * Math.pow(1 - t, 1.6) + curl * Math.pow(e, 3) * (0.4 + 0.6 * t);
    p.setXYZ(i, x, y, z);
    uv.setXY(i, x / SCALE.tiles, (Math.abs(z) * 1.15) / SCALE.tiles);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- Cổng núi (sơn môn): 2 cột gỗ trên đế đá, 2 xà, biển tên, hàng con sơn đỡ mái, mái ngói cong ----------
export function gate({ span = 10, height = 7, text = "山 門" } = {}) {
  const g = new THREE.Group(), W = surface("wood"), R = surface("rock"), T = surface("tiles", { side: THREE.DoubleSide });
  const add = (m, size, swap) => { meterUV(m.geometry, size, swap); g.add(m); return m; };
  const hx = span / 2, base = 1.2, top = base + height;
  for (const sx of [-1, 1]) {
    add(box(1.8, base, 1.8, R, sx * hx, base / 2, 0), SCALE.rock);                      // đế đá
    add(cyl(0.42, height, W, sx * hx, base + height / 2, 0, { seg: 14 }), SCALE.wood);    // cột
    for (const sz of [-1, 1]) {                                                          // thanh chống chéo trước / sau
      const b = add(box(0.24, 3.4, 0.24, W, sx * hx, base + 1.3, sz * 0.75), SCALE.wood);
      b.rotation.x = sz * 0.38;
    }
  }
  add(box(span + 2.2, 0.55, 0.55, W, 0, top - 2.1, 0), SCALE.wood, true);                // xà dưới
  add(box(span + 3, 0.65, 0.65, W, 0, top - 0.5, 0), SCALE.wood, true);                  // xà trên
  for (const sx of [-1, 1]) add(box(0.3, 1.1, 0.3, W, sx * 1.9, top - 1.3, 0), SCALE.wood);   // trụ nhỏ kẹp biển
  for (let x = -hx - 1; x <= hx + 1.01; x += 1) add(box(0.34, 0.34, 1.5, W, x, top, 0), SCALE.wood);  // con sơn đỡ mái
  const roof = new THREE.Mesh(roofGeo(span + 5, 4.4, 1.7, 1), T);
  roof.position.y = top + 0.15;
  g.add(roof);
  add(box(span + 3.4, 0.4, 0.45, T, 0, top + 1.95, 0), SCALE.tiles, true);              // nóc mái
  for (const sx of [-1, 1]) {                                                            // 2 đầu nóc vểnh lên
    const c = cone(0.28, 1.1, T, sx * (span / 2 + 1.9), top + 2.25, 0, 8);
    c.rotation.z = -sx * 0.6;
    g.add(c);
  }
  mergeStatic(g);
  // Biển tên: ảnh chữ riêng (1 lệnh vẽ), gắn sau khi gộp
  const plaque = new THREE.MeshStandardMaterial({ map: textTexture(text, { w: 256, h: 128, bg: "#1b1410", color: "#c9a24a", font: "bold 80px serif" }), roughness: 0.8 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 0.16), [W, W, W, W, plaque, plaque]);
  sign.position.set(0, top - 1.3, 0);
  g.add(sign);
  return named(shade(g), "mountain gate", "cổng núi");
}

// ---------- Cầu gỗ cũ: ván ngang lệch lạc (có chỗ mất ván), 2 dầm dọc, cột lan can nghiêng, tay vịn, chân chống ----------
// Dọc theo trục z, dài len, rộng width, giữa võng xuống sag. legs: chiều dài chân chống xuống khe (mét)
export function bridge({ len = 22, width = 3.2, sag = 0.5, legs = 9, seed = 4 } = {}) {
  const R = rng(seed), g = new THREE.Group(), W = surface("wood");
  const yAt = (z) => -sag * Math.cos((z / len) * Math.PI);
  const add = (m, swap) => { meterUV(m.geometry, SCALE.wood, swap); g.add(m); return m; };
  const beam = (a, b, s) => {                                     // thanh gỗ nối 2 điểm (lookAt quay trục z của khối về điểm b)
    const d = a.distanceTo(b), m = add(box(s, s, d, W));
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (let z = -len / 2 + 0.25; z < len / 2; z += 0.48) {        // ván mặt cầu
    if (R() < 0.05) continue;
    const m = add(box(width + (R() - 0.5) * 0.4, 0.12, 0.42, W, (R() - 0.5) * 0.2, yAt(z) - R() * 0.05, z), true);
    m.rotation.set((R() - 0.5) * 0.05, (R() - 0.5) * 0.08, (R() - 0.5) * 0.05);
  }
  const seg = 6, hw = width / 2;
  const inner = Math.max(0, Math.round(width / 2.6) - 1);              // cầu rộng: thêm dầm dọc + cột chống ở giữa (cầu hẹp: không có)
  for (let k = 1; k <= inner; k++) {
    const x = -hw + 0.4 + ((width - 0.8) * k) / (inner + 1);
    for (let i = 0; i < seg; i++) { const z0 = -len / 2 + (len * i) / seg, z1 = z0 + len / seg; beam(V(x, yAt(z0) - 0.25, z0), V(x, yAt(z1) - 0.25, z1), 0.3); }
    for (const z of [-len / 4, len / 4]) beam(V(x, yAt(z) - 0.3, z), V(x, yAt(z) - legs, z), 0.34);
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < seg; i++) {                               // dầm dọc dưới mặt cầu
      const z0 = -len / 2 + (len * i) / seg, z1 = z0 + len / seg;
      beam(V(sx * (hw - 0.4), yAt(z0) - 0.25, z0), V(sx * (hw - 0.4), yAt(z1) - 0.25, z1), 0.32);
    }
    let prev = null;
    for (let z = -len / 2; z <= len / 2 + 0.01; z += len / 8) {    // cột lan can + tay vịn
      const tilt = (R() - 0.5) * 0.12, topP = V(sx * hw + tilt, yAt(z) + 1.15, z);
      beam(V(sx * hw, yAt(z) - 0.2, z), topP, 0.18);
      if (prev) beam(prev, topP, 0.13);
      prev = topP;
    }
  }
  for (const z of [-len / 4, len / 4]) {                          // chân chống xuống khe
    for (const sx of [-1, 1]) beam(V(sx * (hw - 0.4), yAt(z) - 0.3, z), V(sx * (hw + 0.6), yAt(z) - legs, z), 0.36);
    beam(V(-hw - 0.2, yAt(z) - legs * 0.55, z), V(hw + 0.2, yAt(z) - legs * 0.55, z), 0.24);
  }
  mergeStatic(g);
  return named(shade(g), "old bridge", "cầu gỗ cũ");
}

// ---------- Bụi dương xỉ: mỗi bụi 7 lá cong toả tròn (tấm ảnh lá có lỗ trong suốt), cả đám vẽ hàng loạt 1 lệnh ----------
let fernTex = null;
function fernTexture() {
  if (fernTex) return fernTex;
  const c = document.createElement("canvas"); c.width = 128; c.height = 256;
  const g = c.getContext("2d");
  g.strokeStyle = "#3c5a22"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(64, 256); g.quadraticCurveTo(60, 128, 64, 4); g.stroke();
  for (let i = 0; i < 24; i++) {                                  // lá chét 2 bên cọng, nhỏ dần lên ngọn
    const t = i / 24, y = 250 - t * 240, len = 54 * (1 - t * 0.85);
    for (const sd of [-1, 1]) {
      g.fillStyle = i % 2 ? "#4f7a2a" : "#628f34";
      g.beginPath();
      g.ellipse(64 + sd * len * 0.5, y - len * 0.12, len * 0.5, 5.5 * (1 - t * 0.5), sd * -0.3, 0, Math.PI * 2);
      g.fill();
    }
  }
  fernTex = new THREE.CanvasTexture(c);
  fernTex.colorSpace = THREE.SRGBColorSpace;
  return fernTex;
}

// place(i, R) -> { x, y, z, s (cỡ), k (độ sáng 0..1, vd lấy từ bóng vẽ sẵn của mặt đất) } hoặc null (bỏ chỗ đó)
export function ferns({ count = 400, place, seed = 9, fronds = 7 } = {}) {
  const R = rng(seed), parts = [];
  for (let f = 0; f < fronds; f++) {
    const g = new THREE.PlaneGeometry(0.55, 1.5, 1, 5).translate(0, 0.75, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 1.5; p.setZ(i, t * t * 0.7); }   // lá cong vồng ra ngoài
    g.computeVertexNormals();
    g.rotateX(0.55 + R() * 0.35).rotateY((f / fronds) * Math.PI * 2 + R() * 0.5);
    parts.push(g);
  }
  const mat = keepAlphaFar(new THREE.MeshStandardMaterial({ map: fernTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }));
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts), mat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < count; i++) {
    const at = place(i, R);
    if (!at) continue;
    const s = at.s ?? 1;
    m4.compose(new THREE.Vector3(at.x, at.y, at.z), q.setFromAxisAngle(up, R() * Math.PI * 2), new THREE.Vector3(s, s * (0.8 + R() * 0.4), s));
    mesh.setMatrixAt(n, m4);
    const k = (at.k ?? 1) * (0.75 + R() * 0.25);
    mesh.setColorAt(n, c.setRGB(k, k * (0.95 + R() * 0.1), k * 0.9));
    n++;
  }
  mesh.count = n;
  mesh.computeBoundingSphere();
  return named(mesh, "ferns", "dương xỉ");
}
