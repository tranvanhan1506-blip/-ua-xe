// ĐỒ GẮN LÊN XE theo món đang lắp ở gara (garaitems.js: 7 ô x 20 món) - mỗi kiểu món 1 hàm vẽ, tham số look (màu, cỡ, số nòng, gai...)
//   const parts = buildCarParts(car, items)   // car: createPlayerCar; items: { roof: món | null, tires, armor, bumper, engine, special, rear } (đối tượng món)
//   parts.gun: { base, yaw, pitch, muzzles: [Object3D], spin } | null · parts.coil (lõi sáng chiêu Q) | null
//   parts.update(dt, { firing, aimYaw, aimPitch, blastReady (0..1), speed }) · parts.dispose()   (đổi món: dispose rồi dựng lại)
// Toạ độ theo thân xe (root): +x đầu xe, y lên, z ngang; đo hình dáng xe bằng hộp bao từng mảnh (bỏ tài xế, bánh) -> đặt đồ đúng nóc / sườn.
import { THREE } from "../../lib3d/core.js";
import { buildGlbGun } from "./gunglb.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const MC = new Map();                                           // vật liệu dùng chung theo (màu, kiểu)
const mat = (color, kind = "metal") => {
  const k = kind + color;
  if (!MC.has(k)) MC.set(k, kind === "glow" ? new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6, roughness: 0.3 })
    : kind === "flame" ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    : new THREE.MeshStandardMaterial({ color, metalness: kind === "shiny" ? 0.95 : kind === "matte" ? 0.05 : 0.35, roughness: kind === "shiny" ? 0.2 : kind === "matte" ? 0.85 : 0.5 }));
  return MC.get(k);
};
const SHINY = new Set([0xd8dde3, 0xf2b632]);
const M = (c, kind) => mat(c, kind ?? (SHINY.has(c) ? "shiny" : c === 0x7a5432 || c === 0xd9cfae ? "matte" : "metal"));
// gộp các mảnh con cùng vật liệu của 1 nhóm thành 1 lưới (đỡ lệnh vẽ: vd hub bánh xe 28 mảnh -> 2 - 4 lưới); shadow: có đổ bóng không
export function mergeByMat(grp, shadow = false) {
  const by = new Map();
  for (const o of [...grp.children]) {
    if (!o.isMesh || o.children.length) continue;
    o.updateMatrix();
    const g2 = o.geometry.clone().applyMatrix4(o.matrix);
    for (const k of Object.keys(g2.attributes)) if (!["position", "normal", "uv"].includes(k)) g2.deleteAttribute(k);
    if (!g2.index) { const n = g2.attributes.position.count; g2.setIndex([...Array(n).keys()]); }
    (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g2);
    grp.remove(o); o.geometry.dispose();
  }
  for (const [m, list] of by) {
    const geo = mergeGeometries(list.filter((g2) => g2.attributes.uv), false) || null;
    list.forEach((g2) => g2.dispose());
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = shadow; mesh.receiveShadow = false; grp.add(mesh);
  }
}
const DARK = 0x2b2f35, STEEL = 0x6b737c, CHROME = 0xd8dde3, RIVET = 0x9aa0a6, RUBBER = 0x1b1b1b;

const box = (w, h, d, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
const cyl = (r0, r1, h, m, x, y, z, p, axis = "y", seg = 12) => {
  const g = new THREE.CylinderGeometry(r0, r1, h, seg);
  if (axis === "x") g.rotateZ(-Math.PI / 2); else if (axis === "z") g.rotateX(Math.PI / 2);
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
};
const cone = (r, h, m, x, y, z, p, rx = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; p.add(o); return o; };
const ball = (r, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
// sọ nhỏ (trang trí giáp / cản / cờ)
function skull(p, x, y, z, s = 0.18, rotY = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; p.add(g);
  ball(s, M(0xd9cfae), 0, 0, 0, g).scale.set(1, 0.9, 0.95);
  box(s * 1.1, s * 0.5, s * 1.1, M(0xd9cfae), s * 0.15, -s * 0.6, 0, g);
  ball(s * 0.28, M(0x111111, "matte"), s * 0.75, s * 0.05, s * 0.38, g); ball(s * 0.28, M(0x111111, "matte"), s * 0.75, s * 0.05, -s * 0.38, g);
  return g;
}

// hình dáng xe: hộp bao từng mảnh trong toạ độ root (bỏ người lái, bánh xe)
function profile(car) {
  const root = car.root, v = car.v, inv = new THREE.Matrix4(), boxes = [], skip = new Set();
  root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  (v.userData.people || []).forEach((p) => p.traverse((o) => skip.add(o)));
  (v.userData.wheels || []).forEach((w) => w.traverse((o) => skip.add(o)));
  const m4 = new THREE.Matrix4(), meshes = [];
  v.traverse((o) => {
    if (!o.isMesh || skip.has(o) || !o.visible) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    boxes.push(o.geometry.boundingBox.clone().applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)));
    meshes.push(o);
  });
  const all = new THREE.Box3(); boxes.forEach((b) => all.union(b));
  const boxTop = (x, zw) => { let y = 0.5; for (const b of boxes) if (b.min.x <= x && b.max.x >= x && b.min.z < zw && b.max.z > -zw && b.max.y - b.min.y < 6) y = Math.max(y, b.max.y); return y; };
  // mặt nóc thật tại x: bắn tia từ trên xuống ở giữa + 2 bên (lấy trung vị). Không dùng hộp bao: xe đã gộp mảnh theo màu (mergeTree)
  // nên 1 lưới trải cả xe -> hộp bao cao bằng mảnh cao nhất ở chỗ khác (súng lơ lửng 0,2 - 0,9 m)
  const rc = new THREE.Raycaster(), oW = new THREE.Vector3(), dW = new THREE.Vector3(), cache = new Map();
  const topAt = (x, zw = all.max.z * 0.5) => {
    const key = x.toFixed(2) + "|" + zw.toFixed(2);
    if (cache.has(key)) return cache.get(key);
    const hs = [];
    for (const z of [0, zw * 0.4, -zw * 0.4]) {
      oW.set(x, all.max.y + 1, z).applyMatrix4(root.matrixWorld); dW.set(0, -1, 0).transformDirection(root.matrixWorld);
      rc.set(oW, dW);
      const h = rc.intersectObjects(meshes, false)[0];
      if (h) hs.push(h.point.clone().applyMatrix4(inv).y);
    }
    hs.sort((a, b) => a - b);
    const y = hs.length ? Math.max(0.5, hs[Math.floor(hs.length / 2)]) : boxTop(x, zw);
    cache.set(key, y);
    return y;
  };
  const sideAt = (x, y) => { let z = 0.3; for (const b of boxes) if (b.min.x <= x && b.max.x >= x && b.min.y <= y && b.max.y >= y) z = Math.max(z, b.max.z, -b.min.z); return z; };
  let wTop = 0;
  for (const w of v.userData.wheels || []) { const b = new THREE.Box3().setFromObject(w); wTop = Math.max(wTop, (b.max.y - root.position.y) / root.scale.y); }
  return { all, topAt, sideAt, wTop, L: all.max.x - all.min.x, W: all.max.z - all.min.z, x0: all.min.x, x1: all.max.x };
}

export function buildCarParts(car, items) {
  const wheels = car.v.userData.wheels || [];
  for (const w of wheels) { w.userData.base0 ??= w.scale.clone(); w.scale.copy(w.userData.base0); }   // đo xe với bánh cỡ gốc
  car.v.userData.lift0 ??= car.v.position.y; car.v.position.y = car.v.userData.lift0;
  const P = profile(car), g = new THREE.Group(), anim = [];
  g.name = "car-upgrades"; car.root.add(g);
  const { L, W, x0, x1 } = P, hw = W / 2, small = W < 1.4;
  const k = THREE.MathUtils.clamp(W / 2.4, 0.45, 1.15);
  const front = x1, cabX = x1 - Math.min(1.7, L * 0.22);
  const ctx = { P, g, anim, L, W, hw, x0, x1, small, k, front, cabX, car };
  const out = { group: g, gun: null, coil: null, profile: P };
  const it = items;
  if (it.armor && !small) buildArmor(ctx, it.armor.look);
  if (it.engine) buildEngine(ctx, it.engine.look);
  if (it.tires) buildTires(ctx, it.tires.look);
  if (it.rear) buildRear(ctx, it.rear.look);
  if (it.bumper) buildBumper(ctx, it.bumper.kind, it.bumper.look);
  if (it.roof) out.gun = buildGun(ctx, it.roof.kind, it.roof.look);
  if (it.special) out.coil = buildSpecial(ctx, it.special.kind, it.special.look, !!it.roof);
  return {
    ...out,
    update(dt, st = {}) { for (const f of anim) f(dt, st); },
    dispose() {
      g.removeFromParent();
      g.traverse((o) => { if (o.isMesh) { if (!o.userData.sharedGeo) o.geometry.dispose(); if (o.userData.own) o.material.dispose(); } });   // sharedGeo: lưới GLB dùng chung (gunglb.js)
      for (const w of wheels) {
        if (w.userData.base0) w.scale.copy(w.userData.base0);
        const hubs = []; w.traverse((o) => { if (o.name === "upg-hub") hubs.push(o); });
        hubs.forEach((h) => { h.removeFromParent(); h.traverse((o) => o.isMesh && o.geometry.dispose()); });
      }
      if (car.v.userData.lift0 !== undefined) car.v.position.y = car.v.userData.lift0;
    },
  };
}

// ---------- 🛡️ giáp: tấm thép 2 sườn (trên bánh xe, không cao quá thân), đinh tán, gai, vảy, sọ, viền sáng, lưới che kính ----------
function buildArmor({ P, g, L, x0, front, cabX }, a) {
  const y0 = P.wTop > 0.2 && P.wTop < 1.8 ? P.wTop + 0.06 : 0.55, span = L - 1.2, n = Math.max(3, Math.round(span / 1.6)), m = M(a.color);
  for (const sd of [1, -1]) for (let i = 0; i < n; i++) {
    const w = span / n - 0.08, x = x0 + 0.6 + (i + 0.5) * (span / n), h = Math.min(a.h ?? 0.55, P.topAt(x, P.W) - y0 - 0.12);
    if (h < 0.18) continue;
    const z = (P.sideAt(x, y0 + h / 2) + 0.05) * sd;
    if (a.scales) {                                                   // vảy rồng: 2 hàng vảy chồng lên nhau
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { const s = box(w / 4 + 0.04, h / 2 + 0.05, 0.05, m, x - w / 2 + (c + 0.5 + r * 0.5) * (w / 4), y0 + h * (0.25 + r * 0.5), z, g); s.rotation.set(sd * 0.18, 0, 0.12); }
    } else box(w, h, 0.07, m, x, y0 + h / 2, z, g).rotation.x = sd * 0.04;
    if (a.rivets) for (const yy of a.rivets >= 2 ? [y0 + 0.1, y0 + h - 0.1] : [y0 + h - 0.1]) for (const xx of [x - w / 2 + 0.12, x + w / 2 - 0.12]) cyl(0.035, 0.035, 0.04, M(RIVET, "shiny"), xx, yy, z + sd * 0.045, g, "z", 6);
    if (a.spikes) for (let t = 0; t < a.spikes; t++) cone(0.06, 0.3, M(RIVET, "shiny"), x + (t - (a.spikes - 1) / 2) * (w / (a.spikes + 0.5)), y0 + h + 0.12, z, g);
    if (a.trim) box(w, 0.05, 0.08, mat(a.trim, "glow"), x, y0 + h, z, g);
    if (a.skulls && i % 2 === 0) skull(g, x, y0 + h / 2, z + sd * 0.12, 0.15, sd > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  if (a.grill) {                                                        // lưới thép che kính trước
    const y = P.topAt(cabX) - 0.5, zw = P.sideAt(front - 0.4, y) * 0.85;
    for (let i = -3; i <= 3; i++) box(0.05, 0.9, 0.05, M(DARK), front + 0.05, y - 0.1, (i / 3) * zw, g);
    box(0.06, 0.06, zw * 2, M(DARK), front + 0.05, y + 0.32, 0, g); box(0.06, 0.06, zw * 2, M(DARK), front + 0.05, y - 0.52, 0, g);
  }
}

// ---------- ⚙️ động cơ: hốc gió, máy nén (blower), turbo ốc, ống xả (số ống, màu), phun lửa, bình nitro, V8 lộ thiên, động cơ tên lửa ----------
function buildEngine({ P, g, anim, L, x0, small, k, front, cabX }, e) {
  const hx = front - Math.min(0.9, L * 0.12), hy = P.topAt(hx);
  if (e.scoop && !small) box(0.7 * k * e.scoop, 0.22, 0.55 * k, M(e.color ?? DARK), hx, hy + 0.11, 0, g);
  if (e.glow) box(0.5 * k, 0.05, 0.5 * k, mat(e.glow, "glow"), hx, hy + 0.24, 0, g);
  if (e.blower && !small) {                                             // máy nén trên nắp: hộp + 2 bướm gió
    box(0.55 * k, 0.32, 0.4 * k, M(e.pipe ?? STEEL), hx, hy + 0.16, 0, g);
    for (const z of [-0.1, 0.1]) cyl(0.1 * k, 0.12 * k, 0.22, M(CHROME, "shiny"), hx, hy + 0.42, z * k, g);
  }
  if (e.turbo && !small) for (let i = 0; i < (e.turbo === 2 ? 2 : 1); i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.16 * k, 0.07 * k, 8, 16), M(CHROME, "shiny")); t.position.set(hx - 0.3, hy + 0.12, (i ? -1 : 1) * 0.42 * k); t.castShadow = true; g.add(t);
  }
  if (e.v8 && !small) for (let i = 0; i < 4; i++) for (const sd of [1, -1]) cyl(0.07, 0.07, 0.18, M(CHROME, "shiny"), hx - 0.3 + i * 0.18, hy + 0.12, sd * 0.18 * k, g, "y", 8);
  if (e.nitro) for (let i = 0; i < e.nitro; i++) cyl(0.11 * k, 0.11 * k, 0.7 * k, M(0x1c7ed6), small ? x0 + 0.3 : cabX - 0.6, (small ? 0.7 : P.topAt(cabX - 0.6)) + 0.12, (i - (e.nitro - 1) / 2) * 0.3, g, "x", 10);
  if (e.rocket && !small) {                                             // động cơ tên lửa: ống to sau đuôi, lửa dài theo tốc độ
    cyl(0.25 * k, 0.32 * k, 0.8, M(DARK), x0 - 0.1, 0.9, 0, g, "x", 14);
    const f = cone(0.25 * k, 0.9, mat(0xff8c1a, "flame"), x0 - 0.9, 0.9, 0, g, 0, Math.PI / 2); f.castShadow = false;
    anim.push((dt, st) => { const v = Math.max(0, st.speed || 0) / 20; f.scale.set(0.6 + v, 0.5 + v * 1.4 + Math.random() * 0.3, 0.6 + v); f.visible = v > 0.05; });
  }
  if (e.stacks) {                                                       // ống xả đứng sau ca-bin
    const ex = cabX - 0.9, top = P.topAt(cabX) + 0.5, n = small ? 1 : e.stacks, h = top - 0.4;
    for (let i = 0; i < n; i++) {
      const sd = i % 2 ? -1 : 1, z = (small ? 0.25 : P.sideAt(ex, 1.2) - 0.05 - Math.floor(i / 2) * 0.22) * sd, x = ex - Math.floor(i / 2) * 0.05;
      cyl(0.075, 0.085, h, M(e.pipe ?? CHROME), x, 0.4 + h / 2, z, g, "y", 10);
      if (e.flame) {
        const f = cone(0.09, 0.5, mat(e.flame === true ? 0xffa03a : e.flame, "flame"), x, top + 0.2, z, g); f.castShadow = false;
        anim.push((dt, st) => { f.scale.setScalar(0.6 + Math.random() * 0.5 + Math.abs(st.speed || 0) / 40); f.visible = Math.random() > 0.15; });
      }
    }
  }
}

// ---------- 🛞 lốp: cỡ, bề rộng, vành (gắn vào phần quay của bánh), gai vành, xích, vành sáng neon, gai lốp ----------
function buildTires({ car }, t) {
  const wheels = car.v.userData.wheels || [];
  let R = 0.5;
  for (const w of wheels) {
    const bb0 = new THREE.Box3().setFromObject(w), r0 = (bb0.max.y - bb0.min.y) / 2 / car.root.scale.y / Math.max(1e-3, w.userData.base0.y);   // bán kính trong hệ toạ độ bánh
    w.scale.set(w.userData.base0.x * t.s, w.userData.base0.y * t.s, w.userData.base0.z * t.w);
    R = r0 * w.userData.base0.y;
    const spin = w.children[0] || w, sd = Math.sign(w.position.z) || 1, hub = new THREE.Group(); hub.name = "upg-hub";
    cyl(r0 * 0.42, r0 * 0.42, 0.05, M(t.rim), 0, 0, sd * 0.22, hub, "z", 14);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(0.05, r0 * 0.36, 0.04, M(t.rim), Math.cos(a) * r0 * 0.2, Math.sin(a) * r0 * 0.2, sd * 0.24, hub).rotation.z = a + Math.PI / 2; }
    if (t.glow) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r0 * 0.46, 0.025, 6, 24), mat(t.glow, "glow")); ring.position.z = sd * 0.23; hub.add(ring); }
    if (t.spikes) cone(0.05, 0.1 + t.spikes, M(RIVET, "shiny"), 0, 0, sd * (0.3 + t.spikes / 2), hub, sd * Math.PI / 2);
    if (t.chains) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; box(0.06, 0.04, 0.45, M(STEEL, "shiny"), Math.cos(a) * r0 * 0.98, Math.sin(a) * r0 * 0.98, 0, hub).rotation.z = a; }
    if (t.lugs) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; box(0.1, 0.07, 0.36, M(RUBBER, "matte"), Math.cos(a) * r0, Math.sin(a) * r0, 0, hub).rotation.z = a; }
    mergeByMat(hub, false);                                               // (vành / gai / xích nhỏ: không đổ bóng, gộp theo vật liệu)
    spin.add(hub);
  }
  car.v.position.y = car.v.userData.lift0 + R * (t.s - 1);              // lốp to: thân xe cao lên
}

// ---------- ⛽ sau xe: can xăng, bình phụ, thùng đạn, lốp dự phòng, hộp đồ, giá hàng, cờ, ăng-ten, tượng sọ, đèn pha nóc ----------
function buildRear({ P, g, anim, x0, small, k, cabX }, r) {
  if (r.cans) for (let i = 0; i < Math.min(4, r.cans); i++) {
    const sd = i % 2 ? -1 : 1, x = x0 + 0.5 + Math.floor(i / 2) * 0.55, z = (small ? 0.3 : P.sideAt(x, 0.9) + 0.14) * sd;
    box(0.45 * k + 0.1, 0.55 * k + 0.1, 0.18, M(0xc92a2a), x, 0.75, z, g);
    cyl(0.04, 0.04, 0.1, M(DARK), x + 0.1, 0.75 + (0.55 * k + 0.1) / 2 + 0.04, z, g, "y", 6);
  }
  const rx = small ? x0 + 0.3 : Math.max(x0 + 1.2, cabX - 2.4), ry = P.topAt(rx);
  if (r.tank && !small) {                                              // bình phụ nằm ngang + 2 chân đỡ xuống khung xe (không lơ lửng)
    cyl(0.32 * k * r.tank, 0.32 * k * r.tank, 1.4 * k, M(0x4b5a2a), rx, ry + 0.32 * k * r.tank, 0, g, "x", 14);
    const yb = P.wTop > 0.2 ? P.wTop : 0.5;
    if (ry - yb > 0.15) for (const dx of [-0.45 * k, 0.45 * k]) box(0.08, ry - yb + 0.05, 0.6 * k, M(DARK), rx + dx, (ry + yb) / 2, 0, g);
  }
  if (r.ammo) for (let i = 0; i < r.ammo; i++) box(0.5 * k, 0.32 * k, 0.32 * k, M(r.color ?? 0x5d6b3a), x0 + 0.4 + i * 0.55 * k, small ? 0.8 : ry + 0.16 * k + (r.tank ? 0.7 : 0), small ? 0 : -0.45 * k, g);
  if (r.spare) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.32 * k, 0.12 * k, 8, 18), M(RUBBER, "matte")); t.position.set(x0 - 0.12, 0.9, 0); t.rotation.y = Math.PI / 2; t.castShadow = true; g.add(t); }
  if (r.tools) box(0.6 * k, 0.3 * k, 0.35 * k, M(0xc92a2a), x0 + 0.45, small ? 0.75 : ry + 0.15 * k, small ? 0 : 0.45 * k, g);
  if (r.cargo && !small) {                                             // giá hàng trên nóc + vài thùng gỗ
    const cx = cabX - 0.2, cy = P.topAt(cabX);
    box(1.2 * k, 0.05, 1.0 * k, M(DARK), cx, cy + 0.1, 0, g);
    for (let i = 0; i < 3; i++) box(0.35 * k, 0.3 * k, 0.35 * k, M(0x7a5432, "matte"), cx - 0.35 * k + i * 0.35 * k, cy + 0.27, (i % 2 ? -1 : 1) * 0.2 * k, g);
  }
  if (r.flag) {                                                         // cờ: cán + lá cờ phấp phới (bay mạnh hơn khi xe chạy nhanh)
    const fx = x0 + 0.25, fy = small ? 0.9 : P.topAt(x0 + 0.25), fz = small ? -0.25 : -P.W * 0.35;
    cyl(0.025, 0.025, 2, M(STEEL), fx, fy + 1, fz, g, "y", 6);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55, 8, 1), new THREE.MeshStandardMaterial({ color: r.flag, side: THREE.DoubleSide, roughness: 0.9 }));
    cloth.userData.own = true; cloth.position.set(fx - 0.45, fy + 1.7, fz); g.add(cloth);
    if (r.skull) skull(g, fx - 0.45, fy + 1.7, fz + 0.06, 0.12, -Math.PI / 2);
    const pos = cloth.geometry.attributes.position, base = pos.array.slice();
    anim.push((dt, st) => { const t = performance.now() / 1000, v = 0.4 + Math.min(1, Math.abs(st.speed || 0) / 15); for (let i = 0; i < pos.count; i++) { const x = base[i * 3]; pos.setZ(i, Math.sin(t * 8 + x * 6) * 0.08 * v * (0.45 - x)); } pos.needsUpdate = true; });
  }
  if (r.antenna) cyl(0.012, 0.02, 2.6, M(DARK), cabX - 0.4, P.topAt(cabX - 0.4) + 1.3, P.W * 0.3, g, "y", 5);
  if (r.totem && !small) { const tx = cabX - 0.4, ty = P.topAt(tx); cyl(0.05, 0.05, 0.6, M(0x7a5432, "matte"), tx, ty + 0.3, 0, g); skull(g, tx, ty + 0.75, 0, 0.22); for (const sd of [1, -1]) cone(0.04, 0.35, M(0xd9cfae), tx, ty + 0.95, sd * 0.15, g, 0, sd * 0.5); }
  if (r.lights && !small) { const lx = Math.max(x0 + 0.6, cabX), ly = P.topAt(lx); box(0.12, 0.06, P.W * 0.8, M(DARK), lx, ly + 0.1, 0, g); for (let i = -2; i <= 2; i++) { cyl(0.08, 0.08, 0.08, M(DARK), lx + 0.05, ly + 0.22, i * P.W * 0.16, g, "x", 10); cyl(0.065, 0.065, 0.02, mat(0xfff3bf, "glow"), lx + 0.1, ly + 0.22, i * P.W * 0.16, g, "x", 10); } }
}

// ---------- 🔩 cản trước: thanh cản, bull bar, khung gạt trâu, lưỡi ủi (răng / gai / răng cá mập), lưỡi cưa xoay, mũi khoan, khúc gỗ / đầu húc ----------
function buildBumper({ P, g, anim, small, front }, kind, b) {
  const y = 0.55, zw = Math.max(0.35, P.sideAt(front - 0.3, y)) * (small ? 0.8 : 1), fx = front + 0.12, m = M(b.color);
  if (kind === "bar" || kind === "bullbar") {
    box(0.12, 0.14, zw * 2, m, fx, y, 0, g);
    if (b.glow) box(0.04, 0.04, zw * 2, mat(b.glow, "glow"), fx + 0.07, y, 0, g);
  }
  if (kind === "bullbar") {
    for (const z of [-zw * 0.6, 0, zw * 0.6]) box(0.08, 0.7, 0.08, m, fx + 0.05, y + 0.25, z, g);
    box(0.08, 0.08, zw * 1.6, m, fx + 0.05, y + 0.58, 0, g);
    if (b.skulls) for (const z of [-zw * 0.6, zw * 0.6]) skull(g, fx + 0.2, y + 0.7, z, 0.16);
  }
  if (kind === "catcher") { box(0.1, 0.12, zw * 2, m, fx, y, 0, g); for (let i = -3; i <= 3; i++) { const s = box(0.06, 0.06, 0.9, m, fx + 0.3, 0.38, i * zw / 3.2, g); s.rotation.set(0, Math.PI / 2, 0.55); } }
  if (kind === "plow") {
    if (small) { box(0.1, 0.4, zw * 2, m, fx + 0.2, 0.4, 0, g); return; }
    const blade = box(0.1, 0.75, zw * 2.25, m, fx + 0.35, 0.42, 0, g); blade.rotation.z = -0.35;
    if (b.teeth) for (let i = -4; i <= 4; i++) cone(0.07, b.shark ? 0.42 : 0.3, M(b.shark ? 0xf1f3f5 : RIVET, "shiny"), fx + 0.55, 0.14, (i / 4) * zw * 1.05, g, 0, -Math.PI / 2);
    if (b.spikes) for (let i = -2; i <= 2; i++) cone(0.08, 0.5, M(RIVET, "shiny"), fx + 0.5, 0.62, (i / 2) * zw * 0.9, g, 0, -Math.PI / 2 - 0.35);
    box(0.08, 0.08, zw * 1.4, M(DARK), fx + 0.05, y, 0, g);
  }
  if (kind === "saw") for (const z of b.twin && !small ? [-zw * 0.5, zw * 0.5] : [0]) {   // lưỡi cưa tròn quay
    const s = new THREE.Group(); s.position.set(fx + 0.55, 0.65, z); if (small) s.scale.setScalar(0.6); g.add(s);
    cyl(0.6, 0.6, 0.04, m, 0, 0, 0, s, "z", 24);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; cone(0.07, 0.18, M(RIVET, "shiny"), Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0, s).rotation.z = a - Math.PI / 2; }
    box(0.5, 0.1, 0.1, M(DARK), -0.3, 0, 0, s);
    anim.push((dt, st) => { s.rotation.z -= dt * (6 + Math.abs(st.speed || 0)); });
  }
  if (kind === "drill") {                                               // mũi khoan xoắn quay
    const d = new THREE.Group(); d.position.set(fx + 0.2, 0.7, 0); if (small) d.scale.setScalar(0.6); g.add(d);
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 10).rotateZ(-Math.PI / 2).translate(0.75, 0, 0), m); c.castShadow = true; d.add(c);
    for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.36 - i * 0.07, 0.035, 5, 14), M(DARK)); t.rotation.y = Math.PI / 2; t.position.x = 0.15 + i * 0.27; d.add(t); }
    box(0.3, 0.4, 0.4, M(DARK), -0.1, 0, 0, d);
    anim.push((dt, st) => { d.rotation.x += dt * (5 + Math.abs(st.speed || 0) * 0.6); });
  }
  if (kind === "ram") {
    cyl(0.28, 0.28, 1.4, m, fx + 0.6, 0.75, 0, g, "x", 12);
    for (const z of [-zw * 0.6, zw * 0.6]) box(0.5, 0.08, 0.08, M(DARK), fx + 0.1, 0.75, z, g).rotation.y = z > 0 ? -0.5 : 0.5;
    if (b.cap) cyl(0.34, 0.34, 0.2, M(STEEL, "shiny"), fx + 1.3, 0.75, 0, g, "x", 12);
    if (b.spikes) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; cone(0.06, 0.35, M(RIVET, "shiny"), fx + 1.45, 0.75 + Math.cos(a) * 0.2, Math.sin(a) * 0.2, g, 0, -Math.PI / 2); }
  }
}

// ---------- 🔫 nóc xe: súng (nòng máy / 6 nòng quay / súng săn / pháo / phun lửa / tên lửa / laser / Tesla / phun băng) ----------
function buildGun({ P, g, anim, x0, small, k, cabX }, kind, l) {
  const gx = small ? x0 + 0.35 : cabX - 0.1, gy = small ? P.topAt(x0 + 0.35) : P.topAt(cabX), s = small ? 0.55 : k;
  if (kind === "glb") {                                                   // súng mô hình thật (pháo / súng năng lượng) - lib3d/gunglb.js
    const G = buildGlbGun(l);
    G.base.position.set(gx, gy, 0); G.base.scale.setScalar(s * (l.size ?? 1.45)); g.add(G.base);
    anim.push((dt, st) => G.update(dt, st));
    return G;
  }
  const base = new THREE.Group(); base.position.set(gx, gy, 0); base.scale.setScalar(s); g.add(base);
  const mC = M(l.color ?? DARK);
  cyl(0.4, 0.45, 0.16, M(DARK), 0, 0.08, 0, base, "y", 16);
  const yaw = new THREE.Group(); yaw.position.y = 0.16; base.add(yaw);
  box(0.5, 0.3, 0.5, M(STEEL), 0, 0.2, 0, yaw);
  const pitch = new THREE.Group(); pitch.position.set(0.1, 0.38, 0); yaw.add(pitch);
  const spin = new THREE.Group(); spin.position.x = 0.4; pitch.add(spin);
  const muzzles = [];
  const mz = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); spin.add(o); muzzles.push(o); };
  let spinRate = 0;
  if (kind === "mg" || kind === "gatling" || kind === "shotgun") {
    box(0.55, 0.26, 0.34, mC, -0.25, 0, 0, spin);
    const n = l.barrels, len = l.len, r = l.r, ring = kind === "gatling" || n === 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, rr = n === 4 ? 0.07 : 0.09;
      const oy = ring ? Math.cos(a) * rr : 0, oz = ring ? Math.sin(a) * rr : n === 2 ? (i ? 0.09 : -0.09) : 0;
      cyl(r, r, len, kind === "shotgun" ? M(DARK) : mC, len / 2, oy, oz, spin, "x", 8); mz(len + 0.05, oy, oz);
    }
    if (kind === "shotgun") box(0.5, 0.12, 0.22, M(0x7a5432, "matte"), -0.2, -0.12, 0, spin);
    if (kind === "gatling") { cyl(0.16, 0.16, 0.08, M(STEEL), 0.2, 0, 0, spin, "x", 12); cyl(0.16, 0.16, 0.06, M(STEEL), len - 0.1, 0, 0, spin, "x", 12); spinRate = 30; }
  } else if (kind === "cannon") {
    box(0.7, 0.4, 0.55, mC, -0.3, 0, 0, spin);
    cyl(l.r, l.r * 1.1, l.len, mC, l.len / 2, 0, 0, spin, "x", 14); cyl(l.r * 1.35, l.r * 1.35, 0.18, M(DARK), l.len - 0.05, 0, 0, spin, "x", 14); mz(l.len + 0.1, 0, 0);
  } else if (kind === "flame") {
    for (let i = 0; i < l.tanks; i++) cyl(0.13, 0.13, 0.6, mC, -0.25, 0, (i - (l.tanks - 1) / 2) * 0.3, spin, "x", 12);
    cyl(0.05, 0.08, 0.9, M(DARK), 0.4, 0.05, 0, spin, "x", 10); cone(0.11, 0.2, M(l.ice ? 0x74c0fc : CHROME, "shiny"), 0.9, 0.05, 0, spin, 0, -Math.PI / 2);
    const pilot = ball(0.04, mat(l.ice ? 0x99e9f2 : 0xff8c1a, "flame"), 1.0, 0.05, 0, spin); pilot.castShadow = false;   // ngọn lửa mồi
    anim.push(() => pilot.scale.setScalar(0.8 + Math.random() * 0.6));
    mz(1.05, 0.05, 0);
  } else if (kind === "rocket") {
    const rows = l.tubes === 9 ? 3 : 2, cols = rows;
    box(0.9, rows * 0.17 + 0.08, cols * 0.17 + 0.08, mC, 0.2, 0, 0, spin);
    for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) { const y = (a - (rows - 1) / 2) * 0.17, z = (b - (cols - 1) / 2) * 0.17; cyl(0.065, 0.065, 0.06, M(0x111111, "matte"), 0.66, y, z, spin, "x", 10); cone(0.05, 0.12, M(0xc92a2a), 0.62, y, z, spin, 0, -Math.PI / 2); mz(0.7, y, z); }
  } else if (kind === "laser") {
    box(0.6, 0.24, 0.3, mC, -0.05, 0, 0, spin);
    cyl(0.06, 0.09, 0.9, M(DARK), 0.6, 0, 0, spin, "x", 12);
    for (let i = 0; i < 3; i++) cyl(0.11, 0.11, 0.04, M(CHROME, "shiny"), 0.35 + i * 0.22, 0, 0, spin, "x", 14);
    const lens = ball(0.07, mat(l.glow, "glow").clone(), 1.06, 0, 0, spin); lens.castShadow = false; lens.userData.own = true; mz(1.1, 0, 0);
    anim.push((dt, st) => { lens.material.emissiveIntensity = st.firing ? 3 + Math.random() : 1.4; });
  } else if (kind === "tesla") {
    cyl(0.18, 0.24, 0.5, mC, 0.1, 0.1, 0, spin, "y", 12);
    for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.2 - i * 0.025, 0.03, 6, 16), M(0xb8733a, "shiny")); t.rotation.x = Math.PI / 2; t.position.set(0.1, 0.02 + i * 0.12, 0); spin.add(t); }
    const orb = ball(0.16, mat(l.glow, "glow").clone(), 0.1, 0.55, 0, spin); orb.castShadow = false; orb.userData.own = true; mz(0.1, 0.55, 0);
    anim.push((dt, st) => { orb.material.emissiveIntensity = (st.firing ? 2.5 : 1.2) + Math.sin(performance.now() / 90) * 0.6; });
  }
  if (l.ammo) box(0.3, 0.25, 0.22, M(0x4b5a2a), -0.05, -0.05, 0.3, pitch);
  if (l.shield) box(0.06, 0.6, 0.8, M(STEEL), 0.42, 0.45, 0, yaw);
  let spinV = 0;
  anim.push((dt, st) => {
    yaw.rotation.y += ((st.aimYaw ?? 0) - yaw.rotation.y) * Math.min(1, dt * 8);
    pitch.rotation.z += ((st.aimPitch ?? 0) - pitch.rotation.z) * Math.min(1, dt * 8);
    spinV += ((st.firing ? spinRate : 0) - spinV) * Math.min(1, dt * 4);
    spin.rotation.x += spinV * dt;
  });
  return { base, yaw, pitch, muzzles, spin, kind };
}

// ---------- ✨ đặc biệt: cuộn xung (nổ), máy phát khiên, ống khói, bình nitro, thùng dầu, giàn mìn, tay robot sửa xe, nam châm ----------
function buildSpecial({ P, g, anim, x0, small, k, cabX }, kind, l, hasGun) {
  const bx = small ? x0 + 0.2 : Math.max(x0 + 0.8, cabX - 1.6 - (hasGun ? 0.5 : 0)), by = P.topAt(bx), s = (small ? 0.5 : k) * (l.size ?? 1);
  const c = new THREE.Group(); c.position.set(bx, by, 0); c.scale.setScalar(s); g.add(c);
  let glow = null;
  if (kind === "blast") {
    cyl(0.32, 0.38, 0.14, M(DARK), 0, 0.07, 0, c, "y", 14);
    for (let i = 0; i < l.rings; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 20), M(CHROME, "shiny")); t.rotation.x = Math.PI / 2; t.position.y = 0.22 + i * 0.16; c.add(t); }
    glow = ball(0.15 + l.rings * 0.03, mat(0x29c6ff, "glow").clone(), 0, 0.3 + (l.rings - 1) * 0.08, 0, c);
    if (l.rods) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; cyl(0.03, 0.03, 0.4, M(CHROME, "shiny"), Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3, c, "y", 6); }
  } else if (kind === "shield") {
    cyl(0.1, 0.25, 0.3, M(DARK), 0, 0.15, 0, c); cyl(0.03, 0.03, 0.6, M(CHROME, "shiny"), 0, 0.6, 0, c);
    glow = ball(0.12, mat(l.color ?? 0x4dabf7, "glow").clone(), 0, 0.95, 0, c);
  } else if (kind === "smoke") for (let i = 0; i < l.n; i++) cyl(0.08, 0.08, 0.35, M(0x495057), (i % 2) * 0.2 - 0.1, 0.18, (Math.floor(i / 2) - 0.5) * 0.25, c, "y", 10);
  else if (kind === "nitro") for (let i = 0; i < l.n; i++) cyl(0.12, 0.12, 0.6, M(0x1c7ed6), 0, 0.15, (i - (l.n - 1) / 2) * 0.28, c, "x", 12);
  else if (kind === "oil") for (let i = 0; i < l.n; i++) cyl(0.2, 0.2, 0.5, M(0x212529), (i - (l.n - 1) / 2) * 0.45, 0.25, 0, c, "y", 14);
  else if (kind === "mine") { box(0.8, 0.12, 0.6, M(DARK), 0, 0.06, 0, c); for (let i = 0; i < l.n; i++) cyl(0.11, 0.11, 0.07, M(0x5d6b3a), (i % 3 - 1) * 0.25, 0.16, (Math.floor(i / 3) - 0.5) * 0.25, c, "y", 10); }
  else if (kind === "repair") { box(0.4, 0.2, 0.4, M(0xf08c00), 0, 0.1, 0, c); const arm = cyl(0.04, 0.04, 0.6, M(STEEL), 0.15, 0.45, 0, c); arm.rotation.z = -0.5; const w = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12, Math.PI * 1.4), M(CHROME, "shiny")); w.position.set(0.35, 0.72, 0); c.add(w); anim.push(() => { w.rotation.z = Math.sin(performance.now() / 300) * 0.6; }); }
  else if (kind === "magnet") { const t = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.08, 8, 16, Math.PI), M(l.gold ? 0xf2b632 : 0xc92a2a)); t.rotation.z = Math.PI; t.position.y = 0.4; c.add(t); for (const x of [-0.25, 0.25]) cyl(0.08, 0.08, 0.12, M(CHROME, "shiny"), x, 0.38, 0, c); }
  if (glow) {
    glow.castShadow = false; glow.userData.own = true;
    anim.push((dt, st) => { const r = st.blastReady ?? 1; glow.material.emissiveIntensity = r >= 1 ? 1.6 + Math.sin(performance.now() / 180) * 0.8 : 0.2 + r * 0.6; });
  }
  return glow;
}
