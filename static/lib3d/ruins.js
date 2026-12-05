// Làng hoang bị đốt phá: nhà cổ trang (kientruc.js) sập mái, tường vỡ, gỗ cháy đen; xà gãy, đống gạch đá vụn, đất cháy sém,
// vài đám lửa còn cháy + khói bốc. Lửa / khói là tấm vẽ quay theo máy quay (Sprite) - nhẹ, không thêm đèn.
//   import { ruinify, ruinedVillage } from "./lib3d/ruins.js";
//   ruinify(house({ seed: 3 }), { seed: 3, keep: 0.4 })           // biến 1 vật dựng sẵn thành đống đổ nát (sửa tại chỗ)
//   const rv = ruinedVillage({ heightAt, x, z, radius: 45, count: 8, queue, onBuilt });
//   scene.add(rv.group); mỗi khung hình: rv.update(t, dt) · rv.near(x, z): khoảng cách tới nhà / đống đổ gần nhất (cây cỏ tránh)
import { THREE, mergeStatic } from "./core.js";
import { makeNoise } from "./terrain.js";
import { rng } from "./nature.js";
import { surface } from "./surfaces.js";
import { house } from "./kientruc.js";
import { rockGeometry } from "./rocks.js";

const CHAR = new THREE.Color(0x2a2420);                           // màu gỗ / vách cháy
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Phá 1 vật dựng sẵn (nhà gộp theo vật liệu): mặt cắt gãy theo nhiễu, 1 phía sập nhiều hơn.
//  - mái ngói, vách cửa: bỏ các mảng nằm trên mặt cắt (lỗ thủng); 1 phần mảng mái rơi xuống nằm bẹp trong nhà
//  - cột, xà, nền đá: kéo đỉnh xuống mặt cắt (cột gãy cụt, xà sụp nghiêng)
//  - càng gần chỗ gãy càng cháy đen (màu đỉnh)
// keep: phần còn đứng (0 sập hết .. 1 gần nguyên), char: mức cháy
export function ruinify(obj, { seed = 1, keep = 0.45, char = 0.8, floor = null } = {}) {
  const R = rng(seed), N = makeNoise(seed + 31);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), H = box.max.y, W = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const base = floor ?? box.min.y + 0.9;
  const ang = R() * Math.PI * 2, tx = Math.cos(ang), tz = Math.sin(ang), o = R() * 50;
  const cut = (x, z) => base + (H - base) * Math.max(0.05, keep + 0.45 * N.fbm(x / 4 + o, z / 4, 3) + 0.7 * (x * tx + z * tz) / W);
  // mép mái thấp nhất: mọi thứ cao hơn (ngói, viền mái, con sơn) là "phần mái" - sập theo vách bên dưới, không bị kéo xuống thành khung dây
  let eave = H;
  obj.traverse((m) => { if (m.isMesh && m.material.side === THREE.DoubleSide) { const p = m.geometry.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) eave = Math.min(eave, v.fromBufferAttribute(p, i).applyMatrix4(m.matrix).y); } });
  obj.traverse((m) => {
    if (!m.isMesh) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    const p = g.attributes.position, n = p.count;
    if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const col = g.attributes.color, keepTri = new Uint8Array(n / 3).fill(1), down = new Uint8Array(n);
    const panel = !!m.material.emissiveMap, tiles = m.material.side === THREE.DoubleSide;
    for (let t = 0; t < n / 3; t++) {
      let low = Infinity, minY = Infinity, above = false;
      for (let j = t * 3; j < t * 3 + 3; j++) { const c = cut(p.getX(j), p.getZ(j)); low = Math.min(low, c); minY = Math.min(minY, p.getY(j)); if (p.getY(j) > c + 0.3) above = true; }
      if (tiles || minY > eave - 0.3) {                          // phần mái: vách dưới gãy thấp thì sập
        if (low > eave + 0.2) continue;
        const cx = (p.getX(t * 3) + p.getX(t * 3 + 1) + p.getX(t * 3 + 2)) / 3, cz = (p.getZ(t * 3) + p.getZ(t * 3 + 1) + p.getZ(t * 3 + 2)) / 3;
        if (N.fbm(cx / 1.8 - o, cz / 1.8 + o, 2) > 0.05) {          // mảng mái rơi (cả tấm liền) nằm bẹp trong nhà, xô lệch
          const dy = 0.3 + R() * 0.7;
          for (let j = t * 3; j < t * 3 + 3; j++) { p.setY(j, base + dy + (p.getY(j) - eave) * 0.15 + N.fbm(p.getX(j) / 2, p.getZ(j) / 2, 2) * 0.6); down[j] = 1; }
        } else keepTri[t] = 0;
      } else if (panel) { if (above) keepTri[t] = 0; }           // vách cửa giấy: thủng cả mảng
      else for (let j = t * 3; j < t * 3 + 3; j++) { const c = cut(p.getX(j), p.getZ(j)); if (p.getY(j) > c) p.setY(j, c + (p.getY(j) - c) * 0.04); }   // cột / xà: gãy cụt, sụp nghiêng
    }
    for (let j = 0; j < n; j++) {                                // cháy đen: gần mặt gãy + loang
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j), d = cut(x, z) - y;
      const k = down[j] ? char * 0.85 : char * Math.min(1, Math.max(1 - smooth(0, 2.2, d), smooth(-0.1, 0.4, N.fbm(x / 2.5 - o, y / 2 + z / 2.5, 3))));
      col.setXYZ(j, col.getX(j) + (CHAR.r - col.getX(j)) * k, col.getY(j) + (CHAR.g - col.getY(j)) * k, col.getZ(j) + (CHAR.b - col.getZ(j)) * k);
    }
    if (keepTri.includes(0)) {                                   // bỏ tam giác đã sập
      const out = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) {
        const s = a.itemSize, arr = new a.array.constructor(keepTri.reduce((c, v) => c + v, 0) * 3 * s);
        let w = 0;
        for (let t = 0; t < n / 3; t++) if (keepTri[t]) for (let j = t * 3 * s; j < (t * 3 + 3) * s; j++) arr[w++] = a.array[j];
        out.setAttribute(name, new THREE.BufferAttribute(arr, s));
      }
      g = out;
    }
    g.computeVertexNormals();
    g.setIndex([...Array(g.attributes.position.count).keys()]);   // có chỉ số -> gộp được
    m.geometry = g;
  });
  obj.userData.ruin = true;
  return obj;
}

// ---------- Ảnh vẽ: lửa, khói, đất cháy ----------
let tex = null;
function textures() {
  if (tex) return tex;
  const make = (S, draw) => { const c = Object.assign(document.createElement("canvas"), { width: S, height: S }); draw(c.getContext("2d"), S); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const R = rng(41);
  tex = {
    flame: make(128, (g, S) => {                                  // ngọn lửa: lõi vàng, viền cam đỏ, đầu nhọn
      for (const [w, h, c] of [[0.42, 0.85, "255,90,20"], [0.3, 0.7, "255,150,40"], [0.17, 0.45, "255,230,150"]]) {
        g.save(); g.translate(S / 2, S * 0.92); g.scale(w, h);
        const q = g.createRadialGradient(0, -S * 0.35, 0, 0, -S * 0.35, S * 0.55);
        q.addColorStop(0, `rgba(${c},0.95)`); q.addColorStop(0.6, `rgba(${c},0.45)`); q.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = q; g.beginPath(); g.moveTo(0, -S); g.quadraticCurveTo(S * 0.55, -S * 0.3, 0, 0); g.quadraticCurveTo(-S * 0.55, -S * 0.3, 0, -S); g.fill(); g.restore();
      }
    }),
    smoke: make(128, (g, S) => {                                  // cuộn khói loang lổ
      for (let k = 0; k < 14; k++) {
        const x = S / 2 + (R() - 0.5) * S * 0.4, y = S / 2 + (R() - 0.5) * S * 0.4, r = S * (0.15 + R() * 0.2), q = g.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, "rgba(255,255,255,0.32)"); q.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = q; g.fillRect(0, 0, S, S);
      }
    }),
    scorch: make(256, (g, S) => {                                 // vệt đất cháy: nhiều đốm mờ chồng nhau -> mép loang lổ, tro xám li ti
      for (let k = 0; k < 90; k++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * S * 0.3, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, r = S * (0.08 + R() * 0.14);
        const q = g.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, "rgba(20,16,13,0.38)"); q.addColorStop(1, "rgba(20,16,13,0)"); g.fillStyle = q; g.fillRect(0, 0, S, S);
      }
      for (let k = 0; k < 900; k++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * S * 0.36, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
        g.fillStyle = R() < 0.4 ? `rgba(140,134,124,${0.1 + R() * 0.2})` : `rgba(12,10,8,${0.1 + R() * 0.25})`;
        g.fillRect(x, y, 1 + R() * 2, 1 + R() * 2);
      }
    }),
  };
  return tex;
}

// Mảng đất cháy bám theo mặt đất (lưới nhỏ nâng theo heightAt)
function scorchDecal(heightAt, x, z, r) {
  const geo = new THREE.PlaneGeometry(r * 2, r * 2, 8, 8).rotateX(-Math.PI / 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(x + p.getX(i), z + p.getZ(i)) + 0.07);
  geo.translate(x, 0, z);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: textures().scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: true }));
  m.renderOrder = 1; m.userData.noCast = true;
  return m;
}

// Cây chết cháy: thân đen trơ + vài cành gãy
function deadTree(R, h) {
  const M = surface("wood", { vertexColors: true }), g = new THREE.Group();
  const piece = (r0, r1, len, x, y, z, rx, rz) => {
    const geo = new THREE.CylinderGeometry(r1, r0, len, 6).translate(0, len / 2, 0).rotateX(rx).rotateZ(rz).translate(x, y, z);
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.22), 3));
    g.add(new THREE.Mesh(geo, M));
  };
  piece(h * 0.06, h * 0.025, h, 0, -0.3, 0, (R() - 0.5) * 0.15, (R() - 0.5) * 0.15);
  for (let k = 0; k < 4; k++) { const y = h * (0.4 + R() * 0.45), a = R() * Math.PI * 2; piece(h * 0.025, h * 0.008, h * (0.2 + R() * 0.25), 0, y, 0, Math.cos(a) * (0.7 + R() * 0.5), Math.sin(a) * (0.7 + R() * 0.5)); }
  mergeStatic(g);
  return g;
}

// ---------- Cả làng hoang ----------
// (x, z): tâm làng, radius: bán kính, count: số nhà; fires: số đám lửa còn cháy; queue / onBuilt như kingdomvillage (nhà dựng dần, gọi onBuilt(nhà))
export function ruinedVillage({ heightAt, x = 0, z = 0, radius = 45, count = 8, fires = 4, seed = 9, queue = null, onBuilt = () => {} } = {}) {
  const R = rng(seed), group = new THREE.Group(), spots = [], fx = [];
  const T = textures();
  // chỗ đặt nhà: rải quanh tâm, không chồng nhau, quay mặt về giữa làng (như 1 khoảnh sân chung)
  const plots = [];
  for (let tries = 0; plots.length < count && tries < 400; tries++) {
    const a = R() * Math.PI * 2, d = radius * (0.3 + 0.7 * Math.sqrt(R())), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (plots.some((q) => Math.hypot(q.x - px, q.z - pz) < 17)) continue;
    plots.push({ x: px, z: pz, ry: Math.atan2(x - px, z - pz) + (R() - 0.5) * 0.5, seed: Math.floor(R() * 1e4), keep: 0.15 + R() * 0.5, floors: R() < 0.25 ? 2 : 1, bays: 3 + (R() < 0.4 ? 1 : 0) });
  }
  const yAt = (px, pz, r) => Math.min(heightAt(px, pz), heightAt(px + r, pz), heightAt(px - r, pz), heightAt(px, pz + r), heightAt(px, pz - r));
  const debris = new THREE.Group();
  const wood = surface("wood", { vertexColors: true }), stone = surface("rock", { vertexColors: true });
  const tinted = (geo, k) => { geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(k), 3)); return geo; };
  const beam = (px, pz, len, y) => {                              // xà cháy nằm / chống nghiêng
    const m = new THREE.Mesh(tinted(new THREE.BoxGeometry(0.28, 0.28, len), 0.25 + R() * 0.15), wood);
    const lean = R() < 0.35 ? 0.3 + R() * 0.5 : 0;
    m.position.set(px, y + 0.14 + Math.sin(lean) * len * 0.5, pz); m.rotation.set(lean, R() * Math.PI * 2, (R() - 0.5) * 0.1, "YXZ");
    debris.add(m);
  };
  const rubble = (px, pz, s) => {                                 // đống gạch đá vụn: vài hòn đá nhỏ chất lên nhau
    for (let k = 0; k < 4 + Math.floor(R() * 4); k++) {
      const geo = rockGeometry({ kind: R() < 0.5 ? "block" : "slab", volume: s * (0.05 + R() * 0.25), seed: Math.floor(R() * 1e5) });
      const c = geo.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.75, c.getY(i) * 0.72, c.getZ(i) * 0.68);
      const m = new THREE.Mesh(geo, stone), ox = px + (R() - 0.5) * s, oz = pz + (R() - 0.5) * s;
      m.position.set(ox, heightAt(ox, oz) - 0.1, oz); m.rotation.set((R() - 0.5) * 0.4, R() * Math.PI * 2, (R() - 0.5) * 0.4);
      debris.add(m);
    }
  };
  const buildings = plots.map((q, i) => {
    const slot = new THREE.Group(), y = yAt(q.x, q.z, 6);
    slot.position.set(q.x, y - 0.2, q.z); slot.rotation.y = q.ry;
    group.add(slot);
    spots.push([q.x, q.z, 9]);
    const make = () => {
      const h = house({ bays: q.bays, floors: q.floors, base: 0.7, seed: q.seed });
      ruinify(h, { seed: q.seed, keep: q.keep });
      slot.add(...h.children); Object.assign(slot.userData, h.userData, { ruin: true });
      slot.updateMatrixWorld(true);
      onBuilt(slot);
    };
    if (queue) queue.add(make, q.x, q.z); else make();
    // quanh nhà: đất cháy, xà rơi, gạch đá vụn
    group.add(scorchDecal(heightAt, q.x + (R() - 0.5) * 4, q.z + (R() - 0.5) * 4, 9 + R() * 5));
    for (let k = 0; k < 3 + Math.floor(R() * 4); k++) { const a = R() * Math.PI * 2, d = 5 + R() * 6, bx = q.x + Math.cos(a) * d, bz = q.z + Math.sin(a) * d; beam(bx, bz, 2 + R() * 3.5, heightAt(bx, bz)); }
    for (let k = 0; k < 2; k++) { const a = R() * Math.PI * 2, d = 5 + R() * 4; rubble(q.x + Math.cos(a) * d, q.z + Math.sin(a) * d, 1.5 + R() * 2); }
    // lửa còn cháy ở vài nhà, khói ở hầu hết (nhà nào cũng còn khói âm ỉ)
    const fy = y + 1.2, pf = [q.x + (R() - 0.5) * 3, fy, q.z + (R() - 0.5) * 3];
    if (i < fires) fx.push({ p: pf, fire: true, size: 1.3 + R() * 1 });
    else if (R() < 0.75) fx.push({ p: pf, fire: false, size: 0.8 + R() * 0.6 });
    return slot;
  });
  // cây chết cháy rải quanh làng
  for (let k = 0; k < 7; k++) {
    const a = R() * Math.PI * 2, d = radius * (0.6 + R() * 0.6), tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
    if (plots.some((q) => Math.hypot(q.x - tx, q.z - tz) < 9)) continue;
    const t = deadTree(R, 6 + R() * 6); t.position.set(tx, heightAt(tx, tz), tz); t.rotation.y = R() * 6;
    debris.add(...t.children.map((m) => { m.position.add(t.position); m.rotation.y = t.rotation.y; return m; }));
    spots.push([tx, tz, 1.5]);
  }
  mergeStatic(debris);
  debris.children.forEach((m) => { m.castShadow = m.receiveShadow = true; });
  group.add(debris);

  // ---------- lửa + khói (tấm vẽ quay theo máy quay) ----------
  const fireMat = new THREE.SpriteMaterial({ map: T.flame, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: true });
  const glowMat = new THREE.SpriteMaterial({ map: T.smoke, color: 0xff7a2a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.35, fog: true });
  const flames = [], puffs = [];
  for (const f of fx) {
    if (f.fire) {
      for (let k = 0; k < 4; k++) {
        const s = new THREE.Sprite(fireMat); s.center.set(0.5, 0.05);
        const ox = (R() - 0.5) * f.size * 1.4, oz = (R() - 0.5) * f.size * 1.4;
        s.position.set(f.p[0] + ox, f.p[1] - 0.9, f.p[2] + oz); s.userData.noCast = true;
        group.add(s); flames.push({ s, w: f.size * (0.7 + R() * 0.6), h: f.size * (1.6 + R() * 1.4), ph: R() * 10 });
      }
      const gl = new THREE.Sprite(glowMat); gl.position.set(f.p[0], f.p[1] - 0.2, f.p[2]); gl.scale.setScalar(f.size * 6); gl.userData.noCast = true; group.add(gl);
      flames.push({ s: gl, glow: true, w: f.size * 6, ph: R() * 10 });
    }
    const n = f.fire ? 8 : 5;
    for (let k = 0; k < n; k++) {                                 // khói: mỗi cuộn bốc lên, nở to, mờ dần rồi quay lại chân
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.smoke, color: f.fire ? 0x3a3632 : 0x6a6660, transparent: true, depthWrite: false, opacity: 0, fog: true }));
      s.userData.noCast = true; s.material.rotation = R() * 6;
      group.add(s); puffs.push({ s, f, life: 9 + R() * 5, age: (k / n) * 12, spin: (R() - 0.5) * 0.3 });
    }
  }
  const wind = new THREE.Vector2(0.7, -0.35);
  const update = (t, dt = 1 / 60) => {
    for (const q of flames) {
      const k = 0.75 + 0.25 * Math.sin(t * 13 + q.ph) * Math.sin(t * 7.3 + q.ph * 2);
      if (q.glow) { q.s.material.opacity = 0.25 + 0.12 * k; continue; }
      q.s.scale.set(q.w * (0.85 + 0.15 * Math.sin(t * 9 + q.ph)), q.h * k, 1);
    }
    for (const q of puffs) {
      q.age += dt;
      if (q.age > q.life) q.age -= q.life;
      const a = q.age / q.life, y = a * 22 * (q.f.fire ? 1 : 0.7), size = q.f.size * (2 + a * 7);
      q.s.position.set(q.f.p[0] + wind.x * y * 0.8, q.f.p[1] + 1 + y, q.f.p[2] + wind.y * y * 0.8);
      q.s.scale.set(size, size, 1);
      q.s.material.opacity = (q.f.fire ? 0.55 : 0.38) * smooth(0, 0.12, a) * (1 - smooth(0.45, 1, a));
      q.s.material.rotation += q.spin * dt;
    }
  };
  const near = (px, pz) => { let d = Infinity; for (const [sx, sz, sr] of spots) d = Math.min(d, Math.hypot(px - sx, pz - sz) - sr); return d; };
  group.userData.spots = spots;
  return { group, buildings, debris, spots, near, update, fires: fx };
}
