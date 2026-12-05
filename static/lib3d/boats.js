// Thư viện THUYỀN CỔ (biển kiểu tu tiên hải đảo): mũi thuyền hướng +x, mặt nước y = 0, đơn vị mét.
//   import { junk, sampan, towerShip, createFleet } from "./lib3d/boats.js";
//   junk({ len: 14, sail: "#8a3324", masts: 2, seed })   -> thuyền buồm cổ: thân gỗ cong, đuôi cao có lầu lái, buồm cánh dơi có nan ngang
//   sampan({ len: 6, seed })                               -> thuyền nan nhỏ có mui tre cong (đánh cá, đưa khách)
//   pier({ len: 30, w: 4, h: 1.8 })                       -> cầu tàu gỗ (gốc ở mép bờ, chạy ra +x), userData.deckY: cao sàn
//   towerShip({ len: 34, seed })                           -> lâu thuyền: thuyền lớn có nhà 2 tầng mái cong trên boong (kientruc.js), cờ đỏ
//   const fleet = createFleet({ level: -1.5 });  scene.add(fleet.group);  mỗi khung: fleet.update(dt)
//     fleet.moor(boat, x, z, yaw)          -> neo tại chỗ (nhấp nhô, chòng chành)
//     fleet.sail(boat, [[x, z], ...], { speed, loop })  -> chạy theo tuyến (đường cong khép kín nếu loop), mũi theo hướng đi, nghiêng khi rẽ
// Mỗi thuyền gộp còn 2-3 lệnh vẽ (thân gỗ màu đỉnh + buồm ảnh + nhà nếu có). Không đèn riêng.
import { THREE, mergeStatic } from "./core.js";
import { rng } from "./nature.js";
import { house } from "./kientruc.js";

let woodMat = null;
const sailMats = new Map();
function wood() {
  return (woodMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
}
function sailMat(color) {                                                // buồm vải dầu: nan tre ngang sẫm, vân vải, mép sờn
  if (sailMats.has(color)) return sailMats.get(color);
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d");
  g.fillStyle = color; g.fillRect(0, 0, S, S);
  const R = rng(7);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${R() < 0.5 ? "0,0,0" : "255,240,220"},${0.03 + R() * 0.05})`; g.fillRect(R() * S, R() * S, 1 + R() * 3, 1); }   // vân vải
  for (let k = 1; k < 7; k++) {                                         // nan tre + vệt bóng dưới nan
    const y = (k / 7) * S;
    g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, y + 3, S, 6);
    g.fillStyle = "#3a2516"; g.fillRect(0, y - 2, S, 4);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide });
  sailMats.set(color, m);
  return m;
}
// tô màu đỉnh cho 1 geometry (mergeStatic gộp theo vật liệu -> mọi mảnh gỗ chung 1 lệnh vẽ)
function paint(geo, color, fn = null) {
  const n = geo.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color(color), t = new THREE.Color(), p = geo.attributes.position;
  for (let i = 0; i < n; i++) { t.copy(c); if (fn) fn(t, p.getX(i), p.getY(i), p.getZ(i)); col.set([t.r, t.g, t.b], i * 3); }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}
function addUV(geo) {                                                    // mergeStatic chỉ gộp mảnh có uv
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 0.1; uv[i * 2 + 1] = p.getY(i) * 0.1; }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return geo;
}
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
const woodBox = (w, h, d, color, x, y, z) => mesh(paint(new THREE.BoxGeometry(w, h, d), color, (t, px, py) => t.multiplyScalar(0.9 + 0.1 * Math.sin(py * 9 + px * 3))), wood(), x, y, z);
const woodCyl = (r0, r1, h, color, x, y, z, seg = 7) => mesh(paint(new THREE.CylinderGeometry(r0, r1, h, seg), color), wood(), x, y, z);

// ---------- thân thuyền: các mặt cắt ngang từ đuôi (t = -1) tới mũi (t = 1) ----------
// width(t) nửa bề ngang, top(t) mép mạn (cong lên ở mũi / đuôi), keel(t) độ sâu đáy
function hullGeo({ L, B, D, bowUp = 0.6, sternUp = 1.4, transom = 0.55, band = 0x9b2a1f, body = 0x4a3423, bottom = 0x2e1d14 }) {
  const N = 22, M = 10, pos = [], idx = [];
  const half = (t) => (t >= 0 ? Math.pow(Math.max(0, 1 - t * t), 0.62) : Math.pow(Math.max(0, 1 - Math.pow(-t, 3)), 0.5) * (1 - (1 - transom) * Math.pow(-t, 6)));
  const top = (t) => (t >= 0 ? bowUp * t * t * t : sternUp * t * t) + 0.9;
  const keel = (t) => -D * (1 - 0.55 * Math.pow(Math.abs(t), 3));
  const T0 = -0.94;                                                     // đuôi phẳng (lầu lái)
  for (let i = 0; i <= N; i++) {
    const t = T0 + (1 - T0) * (i / N), x = (t * L) / 2, w = (B / 2) * Math.max(0.02, half(t)), y1 = top(t), y0 = keel(t);
    for (let k = 0; k <= M; k++) {
      const phi = -Math.PI / 2 + (Math.PI * k) / M, s = Math.sin(phi), c = Math.cos(phi);
      pos.push(x, y1 - (y1 - y0) * Math.pow(c, 1.4), Math.sign(s) * Math.pow(Math.abs(s), 0.75) * w);
    }
  }
  const row = M + 1;
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) { const a = i * row + k, b = a + row; idx.push(a, b, a + 1, b, b + 1, a + 1); }   // mặt quay ra ngoài
  const s0 = pos.length / 3;                                             // ván đuôi (khép mặt cắt đầu)
  pos.push((T0 * L) / 2, top(T0) - 0.2, 0);
  for (let k = 0; k < M; k++) idx.push(s0, k, k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); addUV(g);
  paint(g, body, (c, x, y) => {
    const ty = THREE.MathUtils.clamp((x / L) * 2, -1, 1), gun = top(ty);
    if (y < 0.05) c.set(bottom);                                         // dưới nước: sẫm
    else if (y > gun - 0.45) c.set(band);                                // dải sơn mép mạn
    c.multiplyScalar(0.88 + 0.12 * Math.sin(y * 14));                    // vân ván ghép dọc
  });
  // boong: mặt phẳng nối 2 mép mạn, hạ 0,3 m
  const dp = [], di = [];
  for (let i = 0; i <= N; i++) { const t = T0 + (1 - T0) * (i / N), x = (t * L) / 2, w = (B / 2) * Math.max(0.02, half(t)) * 0.94, y = top(t) - 0.3; dp.push(x, y, -w, x, y, w); }
  for (let i = 0; i < N; i++) { const a = i * 2; di.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }   // mặt boong quay lên
  const deck = new THREE.BufferGeometry(); deck.setAttribute("position", new THREE.Float32BufferAttribute(dp, 3)); deck.setIndex(di); deck.computeVertexNormals(); addUV(deck);
  paint(deck, 0x8a6a45, (c, x, y, z) => c.multiplyScalar(0.85 + 0.15 * Math.sin(z * 18)));
  return { hull: g, deck, top, half, T0 };
}

// buồm cánh dơi: mặt phẳng dọc thân (x lùi về sau, y lên), mép sau phình cong, đỉnh xiên
function battenSail(w, h, color) {
  const sh = new THREE.Shape();
  sh.moveTo(0.18 * w, 0); sh.lineTo(-0.82 * w, 0);
  sh.quadraticCurveTo(-1.18 * w, 0.55 * h, -0.95 * w, 0.92 * h);
  sh.lineTo(-0.25 * w, 1.08 * h); sh.lineTo(0.22 * w, 0.96 * h); sh.lineTo(0.18 * w, 0);
  const g = new THREE.ShapeGeometry(sh, 10), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 1.2 * w) / (1.45 * w), p.getY(i) / (1.1 * h));
  return mesh(g, sailMat(color));
}

export function junk({ len = 14, sail = "#8a3324", masts = 2, seed = 1, band = 0x9b2a1f } = {}) {
  const R = rng(seed), g = new THREE.Group(), L = len, B = len * 0.3, D = len * 0.1;
  const H = hullGeo({ L, B, D, band, bowUp: L * 0.05, sternUp: L * 0.11 });
  g.add(mesh(H.hull, wood()), mesh(H.deck, wood()));
  // lầu lái ở đuôi: buồng gỗ + mái 2 dốc + đèn lồng
  const xs = (-0.72 * L) / 2, ys = H.top(-0.72) - 0.3;
  g.add(woodBox(L * 0.2, 1.6, B * 0.62, 0x5a3b26, xs, ys + 0.8, 0));
  const roof = paint(new THREE.CylinderGeometry(B * 0.42, B * 0.42, L * 0.24, 3, 1), 0x3a2418); roof.rotateZ(Math.PI / 2); roof.rotateX(Math.PI / 6);
  g.add(mesh(roof, wood(), xs, ys + 1.85, 0));
  g.add(mesh(paint(new THREE.SphereGeometry(0.22, 8, 6), 0xd8322a), wood(), xs + L * 0.11, ys + 1.3, B * 0.25));
  // cột buồm + buồm (cột trước nghiêng tới trước)
  const mastX = masts === 3 ? [0.55, 0.12, -0.38] : [0.38, -0.15];
  mastX.forEach((mx, i) => {
    const hM = L * (i === mastX.length - 2 || masts === 2 && i === 1 ? 0.75 : 0.62) * (0.95 + R() * 0.1), x = (mx * L) / 2, yb = H.top(mx) - 0.3;
    const m = woodCyl(0.09 * (L / 14), 0.14 * (L / 14), hM, 0x3b2a1c, x, yb + hM / 2, 0);
    if (i === 0) m.rotation.z = -0.08;
    g.add(m);
    const sw = L * (i === 0 ? 0.26 : 0.32), sh = hM * 0.78;
    const s = battenSail(sw, sh, sail); s.position.set(x + 0.05, yb + hM * 0.16, 0.12); s.rotation.y = 0.18 + R() * 0.15; g.add(s);
    g.add(mesh(paint(new THREE.ConeGeometry(0.35, 1.4, 3), 0xc0281f), wood(), x, yb + hM + 0.4, 0));   // cờ đuôi nheo (tam giác) đầu cột
  });
  mergeStatic(g); g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  g.userData = { en: "junk", vi: "thuyền buồm", len: L, draft: D * 0.55 };
  return g;
}

export function sampan({ len = 6, seed = 1 } = {}) {
  const R = rng(seed), g = new THREE.Group(), L = len, B = len * 0.27;
  const H = hullGeo({ L, B, D: 0.45, bowUp: 0.5, sternUp: 0.7, transom: 0.3, band: 0x6b4a2a, body: 0x7a5a36, bottom: 0x3a2a1a });
  g.add(mesh(H.hull, wood()), mesh(H.deck, wood()));
  // mui tre cong (nửa ống) giữa thuyền
  const mui = paint(new THREE.CylinderGeometry(B * 0.48, B * 0.48, L * 0.36, 10, 1, true, -Math.PI / 2, Math.PI), 0xb08a4e, (c, x, y, z) => c.multiplyScalar(0.8 + 0.2 * Math.sin(z * 20)));
  mui.rotateZ(Math.PI / 2);
  g.add(mesh(mui, wood(), -L * 0.05, H.top(0) - 0.2, 0));
  const oar = woodBox(L * 0.55, 0.06, 0.12, 0x5a4026, -L * 0.42, H.top(-0.8) + 0.1, 0); oar.rotation.set(0, 0.35, -0.25); g.add(oar);
  if (R() < 0.6) g.add(mesh(paint(new THREE.ConeGeometry(0.42, 0.3, 10), 0xc9a45c), wood(), L * 0.25, H.top(0.5) + 0.25, 0));   // nón lá người chèo
  mergeStatic(g); g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  g.userData = { en: "sampan", vi: "thuyền nan", len: L, draft: 0.2 };
  return g;
}

export function towerShip({ len = 34, seed = 1 } = {}) {
  const R = rng(seed), g = new THREE.Group(), L = len, B = len * 0.28, D = len * 0.09;
  const H = hullGeo({ L, B, D, band: 0x8f1f1a, bowUp: L * 0.035, sternUp: L * 0.07, transom: 0.7 });
  g.add(mesh(H.hull, wood()), mesh(H.deck, wood()));
  const yd = H.top(0) - 0.3;
  // mạn có lan can sơn son
  for (const s of [-1, 1]) for (let x = -L * 0.38; x <= L * 0.42; x += 1.6) g.add(woodBox(0.12, 1, 0.12, 0x9b2a1f, x, H.top((2 * x) / L) - 0.3 + 0.5, s * (B / 2) * Math.max(0.1, H.half((2 * x) / L)) * 0.9));
  const hs = house({ bays: 3, floors: 2, base: 0.25, seed: seed + 3 }); hs.rotation.y = Math.PI / 2; hs.scale.setScalar(Math.min(1.1, B / 9)); hs.position.set(-L * 0.08, yd, 0); g.add(hs);
  for (const [mx, hm] of [[0.32, 0.62], [-0.48, 0.45]]) {
    const x = (mx * L) / 2, yb = H.top(mx) - 0.3, hM = L * hm;
    g.add(woodCyl(0.16, 0.24, hM, 0x3b2a1c, x, yb + hM / 2, 0));
    const s = battenSail(L * 0.2, hM * 0.7, "#6e2a20"); s.position.set(x + 0.08, yb + hM * 0.25, 0.2); s.rotation.y = 0.15 + R() * 0.1; g.add(s);
    g.add(mesh(paint(new THREE.ConeGeometry(0.6, 2.4, 3), 0xc0281f), wood(), x, yb + hM + 0.8, 0));
  }
  mergeStatic(g); g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  g.userData = { en: "towerShip", vi: "lâu thuyền", len: L, draft: D * 0.55 };
  return g;
}

// ---------- cầu tàu gỗ: chạy từ gốc (0, 0, 0 = mép bờ, mặt nước y = 0) ra +x dài len, sàn cao h trên mặt nước ----------
// cọc gỗ 2 hàng mỗi 3 m (cắm xuống sâu dưới nước), ván ngang lệch màu, gờ thấp 2 mép, cột đèn lồng đỏ mỗi 9 m, bậc gỗ xuống nước ở đầu ngoài
export function pier({ len = 30, w = 4, h = 1.8, seed = 1, lamps = true } = {}) {
  const R = rng(seed), g = new THREE.Group(), hw = w / 2;
  for (let x = 0.5; x < len; x += 0.62) {                                // ván sàn
    const pl = paint(new THREE.BoxGeometry(0.58, 0.12, w), 0x7a5a3a, (c) => c.multiplyScalar(0.8 + R() * 0.3));
    g.add(mesh(pl, wood(), x, h, 0));
  }
  for (const s of [-1, 1]) {
    g.add(woodBox(len, 0.22, 0.24, 0x4e3624, len / 2, h + 0.17, s * (hw - 0.12)));        // gờ mép
    g.add(woodBox(len, 0.3, 0.3, 0x3e2a1c, len / 2, h - 0.2, s * (hw - 0.3)));             // dầm dọc
    for (let x = 1; x <= len; x += 3) g.add(woodCyl(0.17, 0.2, h + 6, 0x3a2a1e, x, h - (h + 6) / 2 + 0.35, s * (hw - 0.15), 6));   // cọc
    if (lamps) for (let x = 6; x <= len; x += 9) {
      g.add(woodCyl(0.07, 0.09, 2.4, 0x2e2018, x, h + 1.2, s * (hw - 0.12), 5));
      g.add(mesh(paint(new THREE.SphereGeometry(0.26, 8, 6).scale(1, 1.25, 1), 0xd8322a), wood(), x, h + 2.2, s * (hw - 0.12)));
    }
  }
  for (let k = 0; k < 4; k++) g.add(woodBox(0.5, 0.1, w * 0.6, 0x6a4c30, len + 0.3 + k * 0.5, h - 0.45 * (k + 1), 0));   // bậc xuống nước
  mergeStatic(g); g.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
  g.userData = { en: "pier", vi: "cầu tàu", len, deckY: h, width: w };
  return g;
}

// ---------- đội thuyền: neo / chạy tuyến, nhấp nhô theo sóng ----------
export function createFleet({ level = 0 } = {}) {
  const group = new THREE.Group(), boats = [];
  let T = 0;
  function moor(b, x, z, yaw = 0) {
    b.position.set(x, level, z); b.rotation.set(0, yaw, 0, "YXZ"); group.add(b);
    boats.push({ b, ph: Math.random() * 6.3, yaw, roll: 0, moving: false });
    return b;
  }
  function sail(b, pts, { speed = 4, loop = true, start = 0 } = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), loop, "centripetal");
    const len = curve.getLength(); group.add(b);
    boats.push({ b, ph: Math.random() * 6.3, curve, len, s: start * len, speed, loop, dir: 1, yaw: 0, roll: 0, moving: true });
    return b;
  }
  const P = new THREE.Vector3(), Tg = new THREE.Vector3();
  function update(dt) {
    T += dt;
    for (const e of boats) {
      const k = Math.min(1.5, 14 / (e.b.userData.len ?? 10));            // thuyền nhỏ chòng chành mạnh hơn
      let turn = 0;
      if (e.moving) {
        e.s += e.speed * dt * e.dir;
        if (e.loop) e.s = ((e.s % e.len) + e.len) % e.len;
        else if (e.s > e.len || e.s < 0) { e.dir *= -1; e.s = THREE.MathUtils.clamp(e.s, 0, e.len); }   // tuyến hở: tới đầu kia thì quay lại
        const u = e.s / e.len;
        e.curve.getPointAt(u, P); e.curve.getTangentAt(u, Tg); if (e.dir < 0) Tg.negate();
        const want = Math.atan2(-Tg.z, Tg.x), d = Math.atan2(Math.sin(want - e.yaw), Math.cos(want - e.yaw));
        e.yaw += d * Math.min(1, dt * 1.5); turn = d;
        e.b.position.x = P.x; e.b.position.z = P.z;
      }
      e.roll += (THREE.MathUtils.clamp(-turn * 0.6, -0.12, 0.12) - e.roll) * Math.min(1, dt * 2);
      e.b.position.y = level + Math.sin(T * 1.1 + e.ph) * 0.12 * k;
      e.b.rotation.set(Math.sin(T * 0.9 + e.ph * 2) * 0.035 * k + e.roll, e.yaw, Math.sin(T * 1.3 + e.ph) * 0.02 * k, "YXZ");
    }
  }
  return { group, boats, moor, sail, update };
}
