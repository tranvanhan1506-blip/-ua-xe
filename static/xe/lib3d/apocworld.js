// KHÔNG KHÍ TẬN THẾ dọc con đường dài (roadworld.js) - dùng cho chế độ ☢️ Tận thế của map lái xe
//   const ap = createApocWorld({ scene, land, camera, fx, seed });   mỗi khung hình: ap.update(dt, s (quãng đường xe), t)
//   - xác xe cháy (lật, nghiêng, gỉ sét), rào bê tông, bao cát, chồng lốp, thùng phuy cháy, cột đèn gãy chập chờn: dựng theo ô 100 m
//     trước / sau xe (cùng loại = 1 InstancedMesh -> vài lệnh vẽ cho cả đoạn đường), tránh trạm, giao lộ, sông, cầu, hầm
//   - tro bụi rơi quanh máy quay, tàn lửa lơ lửng, cột khói đen xa xa ở chân trời (embers.js)
//   - vật đang cháy gần xe: lửa + khói qua fx.trail (vfx.js)
//   ap.mood = 1 -> đưa vào sky.mood.apoc (trời đỏ cam, nắng đục, sương bụi)
//   thùng tiếp tế nằm trên làn đường (~1 thùng / 200 m): xe chạy qua là nhặt -> ap.onCrate(fn(x, z)) (cộng xu ở ngoài); đã nhặt thì nhớ, không hiện lại
import { THREE } from "../../lib3d/core.js";
import { createSmoke, createEmbers } from "../../lib3d/embers.js";

const CELL = 100, AHEAD = 9, BEHIND = 3;              // ô 100 m: dựng 900 m phía trước, giữ 300 m phía sau

function flakeTex() {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(255,255,255,0.5)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createApocWorld({ scene, land, camera, fx = null, seed = 7 } = {}) {
  const road = land.road, group = new THREE.Group(); group.name = "apoc"; scene.add(group);
  const rng = (k) => { let s0 = (seed * 7919 + k * 104729) % 2147483647 || 1; return () => (s0 = (s0 * 16807) % 2147483647) / 2147483647; };
  const busy = (sv, gap = 70) => land.places.some((pl) => Math.abs(pl.s - sv) < gap + 40) || land.junctions.some((j) => Math.abs(j.s - sv) < gap) ||
    land.rivers.some((rv) => sv > rv.s0 - gap && sv < rv.s1 + gap) || land.overs.some((o) => sv > o.s0 - gap && sv < o.s1 + gap);

  // ---------- hình + vật liệu dùng chung ----------
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.15, ...o });
  const M = {
    shell: std({ color: 0xffffff, roughness: 0.85, metalness: 0.35 }),     // màu theo từng xác xe (instanceColor)
    dark: std({ color: 0x141210 }),
    concrete: std({ color: 0x8d8880 }),
    stripe: std({ color: 0xb8402c }),
    sand: std({ color: 0x8f7d5c, roughness: 1 }),
    tire: std({ color: 0x1b1b1b, roughness: 0.95 }),
    rust: std({ color: 0x6b3b22, metalness: 0.4 }),
    pole: std({ color: 0x3c3a38, metalness: 0.5 }),
    bulb: new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc070, emissiveIntensity: 2 }),
    bulb2: new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xff8a50, emissiveIntensity: 2 }),
  };
  // xác xe: thân dưới + ca-bin vát + bánh (gỉ, cháy đen)
  const cabG = (() => { const g = new THREE.CylinderGeometry(0.62, 0.86, 1, 4, 1).rotateY(Math.PI / 4); g.scale(1.6, 0.62, 1.3); return g.translate(-0.2, 1.31, 0); })();
  const G = {
    body: new THREE.BoxGeometry(4.2, 0.75, 1.8).translate(0, 0.62, 0),
    cab: cabG,
    wheel: new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10).rotateX(Math.PI / 2),
    barrier: (() => { const g = new THREE.CylinderGeometry(0.22, 0.42, 0.85, 4, 1).rotateY(Math.PI / 4); g.scale(4.6, 1, 1); return g.translate(0, 0.425, 0); })(),
    stripe: new THREE.BoxGeometry(2.1, 0.14, 0.5).translate(0, 0.62, 0),
    bag: new THREE.SphereGeometry(0.5, 8, 5).scale(0.75, 0.32, 0.42),
    tire: new THREE.TorusGeometry(0.38, 0.15, 6, 12).rotateX(Math.PI / 2),
    barrel: new THREE.CylinderGeometry(0.3, 0.3, 0.92, 10).translate(0, 0.46, 0),
    pole: new THREE.CylinderGeometry(0.07, 0.1, 5.5, 6).translate(0, 2.75, 0),
    arm: new THREE.BoxGeometry(1.4, 0.08, 0.08).translate(0.65, 5.4, 0),
    bulb: new THREE.SphereGeometry(0.16, 8, 6).translate(1.3, 5.3, 0),
    crate: new THREE.BoxGeometry(0.9, 0.75, 0.9).translate(0, 0.375, 0),
    band: new THREE.BoxGeometry(0.94, 0.16, 0.94).translate(0, 0.42, 0),
    beacon: new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.86, 0),
  };
  M.crate = std({ color: 0x8a6a3c }); M.band = std({ color: 0x3f6b3a }); M.beacon = new THREE.MeshStandardMaterial({ color: 0x113311, emissive: 0x4cff6a, emissiveIntensity: 2.5 });
  const IM = (g, m, n, color) => { const x = new THREE.InstancedMesh(g, m, n); x.count = 0; x.castShadow = false; x.frustumCulled = false; if (color) x.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); group.add(x); return x; };
  const I = {
    body: IM(G.body, M.shell, 160, true), cab: IM(G.cab, M.shell, 160, true), wheel: IM(G.wheel, M.dark, 640),
    barrier: IM(G.barrier, M.concrete, 260), stripe: IM(G.stripe, M.stripe, 260), bag: IM(G.bag, M.sand, 600), tire: IM(G.tire, M.tire, 400),
    barrel: IM(G.barrel, M.rust, 220), pole: IM(G.pole, M.pole, 90), arm: IM(G.arm, M.pole, 90), bulb: IM(G.bulb, M.bulb, 50), bulb2: IM(G.bulb, M.bulb2, 50),
    crate: IM(G.crate, M.crate, 40), band: IM(G.band, M.band, 40), beacon: IM(G.beacon, M.beacon, 40),
  };
  const taken = new Set(), crateFns = [];   // thùng đã nhặt: id "ô:số" 
  const PAINT = [0x2a2420, 0x3b2a20, 0x5a2e22, 0x2f3a44, 0x4a4436, 0x6b5a3a, 0x1d1d1d];

  // ---------- 1 ô 100 m: danh sách vật (chỉ số liệu, dựng vào InstancedMesh khi tập ô thay đổi) ----------
  const cells = new Map();   // idx -> { items: [{ k, m (Matrix4), c? }], fires: [{ x, y, z, big }] }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();
  const local = new THREE.Matrix4();
  function makeCell(idx) {
    const s0 = idx * CELL, R = rng(idx), items = [], fires = [], crates = [];
    if (s0 < 120 || busy(s0 + CELL / 2) || land.tunnelAt(s0 + CELL / 2, 30)) return { items, fires, crates };
    const put = (k, base, lx, ly, lz, ry = 0, rx = 0, rz = 0, s = 1, c) => {
      local.compose(v.set(lx, ly, lz), q.setFromEuler(e.set(rx, ry, rz)), sc.set(s, s, s));
      items.push({ k, m: base.clone().multiply(local), c });
    };
    const spot = (sv, side, off) => {
      const p = road.at(sv), x = p.x - p.dir[1] * off * side, z = p.z + p.dir[0] * off * side;
      return { x, z, y: land.surfaceAt(x, z), yaw: Math.atan2(-p.dir[1], p.dir[0]), p };
    };
    const baseAt = (o, yaw, tilt = 0, roll = 0) => new THREE.Matrix4().compose(v.set(o.x, o.y, o.z), q.setFromEuler(e.set(roll, yaw, tilt, "YXZ")), one);
    // xác xe cháy: 1 - 3 chiếc / ô, nằm lệch lề đường, có chiếc lật ngửa
    const nw = R() < 0.25 ? 0 : 1 + Math.floor(R() * 2.4);
    for (let i = 0; i < nw; i++) {
      const side = R() < 0.5 ? 1 : -1, sv = s0 + R() * CELL, o = spot(sv, side, road.at(sv).halfW + 2.2 + R() * 9);
      const flip = R() < 0.22, yaw = o.yaw + (R() - 0.5) * 2.2, c = new THREE.Color(PAINT[Math.floor(R() * PAINT.length)]);
      const b = baseAt(o, yaw, (R() - 0.5) * 0.12, flip ? Math.PI : (R() - 0.5) * 0.18);
      if (flip) b.multiply(local.makeTranslation(0, -1.75, 0));
      put("body", b, 0, 0, 0, 0, 0, 0, 1, c); put("cab", b, 0, 0, 0, 0, 0, 0, 1, c.clone().multiplyScalar(0.7));
      const lost = Math.floor(R() * 4);   // mất 1 bánh
      [[1.35, 0.92], [1.35, -0.92], [-1.35, 0.92], [-1.35, -0.92]].forEach(([wx, wz], j) => { if (j !== lost || R() < 0.4) put("wheel", b, wx, 0.36, wz); });
      if (R() < 0.45) fires.push({ x: o.x, y: o.y + (flip ? 0.4 : 1.3), z: o.z, big: 1 });
    }
    // rào chắn: bê tông + bao cát + lốp chồng (chặn 1 bên lề như trạm gác bỏ hoang)
    if (R() < 0.55) {
      const side = R() < 0.5 ? 1 : -1, sv = s0 + R() * CELL, hw = road.at(sv).halfW;
      for (let i = 0; i < 2 + Math.floor(R() * 3); i++) {
        const o = spot(sv + i * 2.3, side, hw + 1.6 + R() * 0.6), b = baseAt(o, o.yaw + (R() - 0.5) * 0.25);
        put("barrier", b, 0, 0, 0); if (i % 2 === 0) put("stripe", b, 0, 0, 0);
      }
      const o = spot(sv - 4, side, hw + 2.6), b = baseAt(o, o.yaw);
      for (let r = 0; r < 3; r++) for (let j = 0; j < 4 - r; j++) put("bag", b, (j - (3 - r) / 2) * 0.68, 0.16 + r * 0.28, 0, (R() - 0.5) * 0.4);
      const o2 = spot(sv + 12, side, hw + 3.4), b2 = baseAt(o2, 0);
      for (let r = 0; r < 2 + Math.floor(R() * 3); r++) put("tire", b2, (R() - 0.5) * 0.1, 0.15 + r * 0.3, (R() - 0.5) * 0.1);
    }
    // thùng phuy (có cái đang cháy)
    for (let i = 0; i < (R() < 0.5 ? 1 : 3); i++) {
      const side = R() < 0.5 ? 1 : -1, sv = s0 + R() * CELL, o = spot(sv, side, road.at(sv).halfW + 2 + R() * 6);
      const down = R() < 0.25, b = baseAt(o, R() * 6, down ? Math.PI / 2 : 0);
      put("barrel", b, 0, down ? 0.3 : 0, 0);
      if (!down && R() < 0.5) fires.push({ x: o.x, y: o.y + 1.0, z: o.z, big: 0.55 });
    }
    // cột đèn gãy nghiêng, bóng chập chờn
    if (R() < 0.6) {
      const side = R() < 0.5 ? 1 : -1, sv = s0 + R() * CELL, o = spot(sv, side, road.at(sv).halfW + 1.2);
      const b = baseAt(o, o.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0, (R() - 0.5) * 0.35);
      put("pole", b, 0, 0, 0); put("arm", b, 0, 0, 0); if (R() < 0.7) put(R() < 0.5 ? "bulb" : "bulb2", b, 0, 0, 0);
    }
    // thùng tiếp tế trên làn đường (khoảng 1 thùng / 2 ô)
    if (R() < 0.5 && s0 > 300) {
      const sv = s0 + 20 + R() * 60, p = road.at(sv), lat = (R() - 0.5) * 2 * Math.max(0.5, p.halfW - 1.4), id = idx + ":0";
      const x = p.x - p.dir[1] * lat, z = p.z + p.dir[0] * lat, b = baseAt({ x, y: land.surfaceAt(x, z), z }, R() * 6);
      crates.push({ id, x, z, items: [{ k: "crate", m: b.clone() }, { k: "band", m: b.clone() }, { k: "beacon", m: b.clone() }] });
    }
    return { items, fires, crates };
  }
  function rebuild() {
    const n = {}; for (const k in I) n[k] = 0;
    const add = (it) => { const im = I[it.k]; if (n[it.k] >= im.instanceMatrix.count) return; im.setMatrixAt(n[it.k], it.m); if (it.c && im.instanceColor) im.setColorAt(n[it.k], it.c); n[it.k]++; };
    cells.forEach((c) => { c.items.forEach(add); c.crates.forEach((cr) => { if (!taken.has(cr.id)) cr.items.forEach(add); }); });
    for (const k in I) { I[k].count = n[k]; I[k].instanceMatrix.needsUpdate = true; if (I[k].instanceColor) I[k].instanceColor.needsUpdate = true; }
  }

  // ---------- tro rơi + tàn lửa quanh máy quay ----------
  const AN = 700, ash = new THREE.BufferGeometry(), AP = new Float32Array(AN * 3), AV = new Float32Array(AN * 2);
  for (let i = 0; i < AN; i++) { AP[i * 3] = (Math.random() - 0.5) * 70; AP[i * 3 + 1] = Math.random() * 30; AP[i * 3 + 2] = (Math.random() - 0.5) * 70; AV[i * 2] = 0.4 + Math.random() * 0.8; AV[i * 2 + 1] = Math.random() * 6.28; }
  ash.setAttribute("position", new THREE.BufferAttribute(AP, 3));
  const ashP = new THREE.Points(ash, new THREE.PointsMaterial({ map: flakeTex(), color: 0xd8cfc4, size: 0.22, transparent: true, opacity: 0.8, depthWrite: false }));
  ashP.frustumCulled = false; group.add(ashP);
  const cam = camera.position;
  const emb = createEmbers({ count: 90, life: [3, 6], rise: [0.6, 2], size: [0.12, 0.3], swirl: 1.2, spawn: (o) => o.set(cam.x + (Math.random() - 0.5) * 60, cam.y - 2 + Math.random() * 8, cam.z + (Math.random() - 0.5) * 60) });
  group.add(emb.points);
  // ---------- cột khói đen xa ----------
  const cols = [];
  const smoke = createSmoke({ count: 110, size: [14, 60], life: [14, 22], rise: [6, 10], wind: [2.5, 0.8], opacity: 0.8,
    spawn: (o) => { const c = cols[Math.floor(Math.random() * cols.length)]; if (!c) return o.set(cam.x, -500, cam.z); o.set(c.x + (Math.random() - 0.5) * 10, c.y, c.z + (Math.random() - 0.5) * 10); } });
  group.add(smoke.points);
  let colS = -1e9;
  function placeColumns(s) {
    cols.length = 0; const R = rng(Math.floor(s / 300) + 999);
    for (let i = 0; i < 6; i++) {
      const sv = s + 150 + i * 260 + R() * 120, p = road.at(Math.min(sv, road.length - 1)), side = R() < 0.5 ? 1 : -1, off = 110 + R() * 260;
      const x = p.x - p.dir[1] * off * side, z = p.z + p.dir[0] * off * side; cols.push({ x, z, y: land.heightAt(x, z) });
    }
  }

  // ---------- cập nhật ----------
  let lastKey = "", fireT = 0; const lastCam = cam.clone();
  const api = {
    group, mood: 1, taken,
    onCrate(fn) { crateFns.push(fn); },
    get crates() { const out = []; cells.forEach((c) => c.crates.forEach((cr) => { if (!taken.has(cr.id)) out.push(cr); })); return out; },
    // car: { x, z, L } xe của người chơi (nhặt thùng khi chạm)
    update(dt, s, t, car = null) {
      // ô trước / sau xe
      const c0 = Math.floor(s / CELL) - BEHIND, c1 = Math.floor(s / CELL) + AHEAD, key = c0 + ":" + c1;
      if (key !== lastKey) {
        lastKey = key; land.ensure && land.ensure((c1 + 1) * CELL + 50);
        for (const k of [...cells.keys()]) if (k < c0 || k > c1) cells.delete(k);
        for (let i = c0; i <= c1; i++) if (!cells.has(i)) cells.set(i, makeCell(i));
        rebuild();
      }
      if (car) {
        let hit = false;
        cells.forEach((c) => c.crates.forEach((cr) => {
          if (taken.has(cr.id) || Math.hypot(cr.x - car.x, cr.z - car.z) > car.L / 2 + 1.3) return;
          taken.add(cr.id); hit = true;
          if (fx) { v.set(cr.x, land.surfaceAt(cr.x, cr.z) + 0.5, cr.z); fx.impact(v, { kind: "ground", n: 12, color: 0xd8a85a, size: 1.4 }); }
          crateFns.forEach((f) => f(cr.x, cr.z));
        }));
        if (hit) rebuild();
      }
      M.beacon.emissiveIntensity = 1.5 + Math.sin(t * 6) * 1.2;
      if (Math.abs(s - colS) > 300) { colS = s; placeColumns(s); }
      // bóng đèn chập chờn
      const f1 = Math.sin(t * 23) + Math.sin(t * 7.3) > 1.2 ? 0.15 : 2.2, f2 = Math.sin(t * 17 + 2) * Math.sin(t * 3.1) > 0.55 ? 0.1 : 1.8;
      M.bulb.emissiveIntensity = f1; M.bulb2.emissiveIntensity = f2;
      // tro rơi: hạt đứng yên theo thế giới (trừ đi quãng máy quay vừa đi), bọc vòng trong hộp 70 x 30 x 70 m quanh máy quay
      const mx = cam.x - lastCam.x, mz = cam.z - lastCam.z; lastCam.copy(cam);
      for (let i = 0; i < AN; i++) {
        const k = i * 3, ph = AV[i * 2 + 1] + t * 0.8;
        AP[k] += (Math.sin(ph) * 0.35 + 0.6) * dt - mx; AP[k + 1] -= AV[i * 2] * dt; AP[k + 2] += Math.cos(ph * 0.7) * 0.35 * dt - mz;
        if (AP[k + 1] < -6) AP[k + 1] += 30;
        if (AP[k] > 35) AP[k] -= 70; else if (AP[k] < -35) AP[k] += 70;
        if (AP[k + 2] > 35) AP[k + 2] -= 70; else if (AP[k + 2] < -35) AP[k + 2] += 70;
      }
      ashP.position.set(cam.x, cam.y - 8, cam.z);
      ash.attributes.position.needsUpdate = true;
      emb.update(dt); smoke.update(dt);
      // lửa trên xác xe / thùng phuy gần xe
      if (fx && (fireT -= dt) <= 0) {
        fireT = 0.07; let n = 0;
        for (const c of cells.values()) for (const f of c.fires) {
          if (n >= 7) break;
          const d = Math.hypot(f.x - cam.x, f.z - cam.z); if (d > 140) continue;
          n++; v.set(f.x + (Math.random() - 0.5) * 0.6 * f.big, f.y, f.z + (Math.random() - 0.5) * 0.6 * f.big);
          fx.trail(v, { size: 0.5 * f.big, color: 0x2d2826, fire: 0.9 * f.big });
        }
      }
    },
    dispose() { scene.remove(group); for (const k in I) I[k].dispose(); },
  };
  return api;
}
