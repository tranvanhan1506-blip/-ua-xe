// CẢNH DỰNG THEO VÙNG dọc con đường dài (roadworld.js): dựng khi xe sắp tới vùng, xoá khi đã đi qua xa
//   - làng cháy (ruins): vài làng bị đốt ven đường (ruins.js: nhà sập, lửa, khói), cách nhau ~0,6 km, 2 bên đổi lượt
//   - vùng đất chết (dead): rừng cây khô, xương thú, vũng bùn (deadland.js) + sương mù xám trôi sát mặt đất quanh xe
//   - thung lũng tím (dream): cổ thụ lá tím + linh thạch phát sáng + cánh hoa rơi + đom đóm (purpletree.js)
//   const sets = createRoadSets({ scene, land, camera });
//   mỗi khung hình: sets.update(dt, s, xe (Vector3), t) · sets.mood(s) -> { gloom 0..1 (u ám), dream 0..1 (mơ màng) } cho sky.mood
// Vật cản cứng (nhà, thân cây) đưa vào land.addSolids -> xe đâm vào là dừng như đâm cây ven đường.
import { THREE } from "../../lib3d/core.js";
import { ruinedVillage } from "../../lib3d/ruins.js";
import { deadLand } from "../../lib3d/deadland.js";
import { loadPurple } from "../../lib3d/purpletree.js";
import { createBuildQueue } from "../../lib3d/buildqueue.js";

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const AHEAD = 1600, BEHIND = 1400;                    // dựng trước khi tới vùng (m), xoá khi đã qua (m)

export function createRoadSets({ scene, land, camera, seed = 7 } = {}) {
  const road = land.road, built = new Map();          // zone -> { group, solids, update, dispose }
  let focus = { x: 0, z: 0 };
  const queue = createBuildQueue({ budget: 5, focus: () => focus });
  let PT = null, ptLoading = null;
  const fogTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,255,255,0.85)"); gr.addColorStop(0.55, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();

  // chỗ đứng ven đường tại quãng đường sv, cách tim đường off m (side: 1 phải, -1 trái)
  const beside = (sv, off, side) => { const p = road.at(sv); return { x: p.x - p.dir[1] * off * side, z: p.z + p.dir[0] * off * side, p }; };
  // tránh trạm ven đường, giao lộ, sông, cầu vượt
  const busy = (sv, gap = 150) => land.places.some((pl) => Math.abs(pl.s - sv) < gap) || land.junctions.some((j) => Math.abs(j.s - sv) < gap) ||
    land.rivers.some((rv) => sv > rv.s0 - gap && sv < rv.s1 + gap) || land.overs.some((o) => sv > o.s0 - gap && sv < o.s1 + gap);
  const rnd = (k) => { let s0 = (seed * 7919 + k * 104729) % 2147483647 || 1; return () => (s0 = (s0 * 16807) % 2147483647) / 2147483647; };

  // ---------- làng cháy ----------
  function buildRuins(zn, idx) {
    const R = rnd(idx + 11), group = new THREE.Group(), villages = [], solid = [], centers = [];
    group.name = "làng cháy";
    let side = R() < 0.5 ? 1 : -1;
    for (let sv = zn.from + 260 + R() * 200; sv < zn.to - 250; sv += 430 + R() * 220) {
      if (busy(sv, 110)) continue;
      const p = road.at(sv), off = p.halfW + 50 + R() * 15, q = beside(sv, off, side);
      const v = ruinedVillage({ heightAt: land.heightAt, x: q.x, z: q.z, radius: 24, count: 4 + Math.floor(R() * 3), fires: 2, seed: Math.floor(R() * 9999), queue });
      group.add(v.group); villages.push(v); centers.push([q.x, land.heightAt(q.x, q.z), q.z]);
      v.spots.forEach(([sx, sz, sr]) => solid.push([sx, sz, sr > 5 ? 6 : sr]));
      side = -side;
    }
    // cột khói đen bốc cao trên mỗi làng (nhìn từ xa đã thấy làng đang cháy): 7 cuộn khói nối nhau, nở to dần, trôi theo gió
    const cols = centers.map(([x, y, z]) => [...Array(7)].map((_, k) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogTex, color: 0x2e2a28, transparent: true, depthWrite: false, opacity: 0, fog: true }));
      group.add(m); return { m, x, y, z, k };
    })).flat();
    const smoke = (dt, t) => cols.forEach((c) => {
      const u = ((t * 0.06 + c.k / 7 + c.x * 0.01) % 1), s = 10 + u * 34;
      c.m.position.set(c.x + u * 22, c.y + 6 + u * 70, c.z + Math.sin(t * 0.3 + c.k) * 3);
      c.m.scale.set(s, s, 1); c.m.material.opacity = Math.sin(u * Math.PI) * 0.6;
    });
    scene.add(group);
    const h = land.addSolids(solid, "ruins" + idx);
    return { group, centers, update: (dt, t) => { villages.forEach((v) => v.update(t, dt)); smoke(dt, t); }, dispose: () => land.removeSolids(h) };
  }

  // ---------- vùng đất chết ----------
  function buildDead(zn, idx) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let sv = zn.from; sv <= zn.to; sv += 50) { const p = road.at(sv); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    const PAD = 230, inZone = (p) => p && p.s > zn.from - 120 && p.s < zn.to + 120;
    const depth = (x, z) => { const p = road.project(x, z, 400); return inZone(p) ? smooth(p.halfW + 6, p.halfW + 45, p.d) * (1 - smooth(170, 240, p.d)) * smooth(zn.from - 120, zn.from + 150, p.s) * (1 - smooth(zn.to - 150, zn.to + 120, p.s)) : 0; };
    const avoid = (x, z) => { const p = road.project(x, z, 400); return !p || p.d < p.halfW + 7 || busy(p.s, 60); };
    const len = (zn.to - zn.from) / 1000;
    const dl = deadLand({ heightAt: land.heightAt, area: [x0 - PAD, x1 + PAD, z0 - PAD, z1 + PAD], depth, avoid, seed: 31 + idx, trees: Math.round(115 * len), bones: Math.round(50 * len), mud: Math.round(16 * len), queue });
    scene.add(dl.group);
    const h = land.addSolids(dl.spots.map(([x, z, r]) => [x, z, Math.max(0.4, r)]), "dead" + idx);
    return { group: dl.group, update() {}, dispose: () => land.removeSolids(h) };
  }

  // ---------- thung lũng tím ----------
  function buildDream(zn, idx) {
    const R = rnd(idx + 23), group = new THREE.Group(), trees = [], cry = [];
    group.name = "thung lũng tím";
    for (let sv = zn.from + 80; sv < zn.to - 80; sv += 12 + R() * 16) {          // (thưa hơn trước ~35%: cây cổ thụ nặng)
      if (busy(sv, 80)) continue;
      const fade = smooth(zn.from, zn.from + 300, sv) * (1 - smooth(zn.to - 300, zn.to, sv));   // đầu / cuối vùng thưa dần
      for (const side of [1, -1]) {
        if (R() > 0.6 * fade + 0.1) continue;
        const p = road.at(sv), giant = R() < 0.06, off = p.halfW + (giant ? 40 + R() * 70 : 10 + Math.pow(R(), 2) * 160);
        const q = beside(sv, off, side), y = land.heightAt(q.x, q.z);
        if (y - p.y > 25 || y < land.sea + 1) continue;                             // không trồng trên vách / dưới nước
        trees.push({ x: q.x, y: y - 0.2, z: q.z, s: giant ? 30 + R() * 8 : 13 + R() * 9, rot: R() * 6.28 });
      }
      if (R() < 0.12 * fade) {                                                      // cụm linh thạch sát lề
        const side = R() < 0.5 ? 1 : -1, p = road.at(sv), q = beside(sv, p.halfW + 7 + R() * 22, side);
        for (let k = 0; k < 2 + Math.floor(R() * 3); k++) { const x = q.x + (R() - 0.5) * 4, z = q.z + (R() - 0.5) * 4; cry.push({ x, y: land.heightAt(x, z) - 0.2, z, s: 1.2 + R() * 2.6, rot: R() * 6.28, tilt: (R() - 0.5) * 0.6 }); }
      }
    }
    const forest = PT.forest(group, trees, { camera, near: 30, mid: 110, far: 300 });   // bản chi tiết ~28k tam giác chỉ trong 30 m
    const crystals = PT.crystals(group, cry, { camera });
    const pet = PT.petals(group, { sources: forest.list.filter((t) => t.s < 26).map((t) => ({ x: t.x, y: t.y + t.s * 0.75, z: t.z, r: t.crownR })), camera, n: 400 });
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    trees.forEach((t) => { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); });
    const ff = trees.length ? PT.fireflies(group, { area: [x0, x1, z0, z1], heightAt: land.heightAt, camera, n: 180 }) : null;
    scene.add(group);
    const h = land.addSolids(forest.list.map((t) => [t.x, t.z, Math.max(0.6, t.trunkR)]).concat(cry.map((c) => [c.x, c.z, c.s * 0.3])), "dream" + idx);
    return { group, update(dt) { forest.update(dt); crystals.update(dt); pet.update(dt); ff && ff.update(dt); }, dispose: () => land.removeSolids(h) };
  }

  // ---------- sương mù xám trôi sát mặt đất quanh xe (vùng đất chết) ----------
  const puffs = [...Array(26)].map(() => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogTex, color: 0x9aa39a, transparent: true, opacity: 0, depthWrite: false, fog: true }));
    m.visible = false; scene.add(m);
    return { m, life: 0, max: 0 };
  });
  function updateFog(dt, at, gloom) {
    for (const f of puffs) {
      f.life -= dt;
      if (f.life <= 0) {
        if (gloom < 0.05) { f.m.visible = false; continue; }
        const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 160, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = 30 + Math.random() * 45;
        f.m.position.set(x, land.heightAt(x, z) + 2 + Math.random() * 4, z); f.m.scale.set(s, s * 0.32, 1);
        f.max = 6 + Math.random() * 8; f.life = f.max; f.m.visible = true;
      }
      const k = f.life / f.max, op = Math.sin(k * Math.PI) * 0.55 * gloom;
      f.m.material.opacity = op;
      f.m.position.x += dt * 1.2;
      if (Math.hypot(f.m.position.x - at.x, f.m.position.z - at.z) > 260) f.life = 0;
    }
  }

  // độ "u ám" / "mơ màng" tại quãng đường s (theo đoạn chuyển tiếp giữa 2 vùng)
  function mood(s) {
    const b = land.biomeAt(s), w = (k) => (b.a === k ? 1 - b.t : 0) + (b.b === k ? b.t : 0);
    return { gloom: Math.min(1, w("dead") + 0.45 * w("ruins")), dream: w("dream") };
  }

  const MAKERS = { ruins: buildRuins, dead: buildDead, dream: buildDream };
  function update(dt, s, at, t) {
    focus = at;
    // nạp sẵn mô hình cây tím khi vùng tím còn cách ~6 km (trước: tới gần mới nạp -> cây chợt hiện)
    if (!PT && !ptLoading && land.zones.some((zn) => zn.key === "dream" && s > zn.from - 6000 && s < zn.to)) ptLoading = loadPurple().then((m) => (PT = m)).catch((e) => { console.warn("purple", e); ptLoading = "fail"; });
    land.zones.forEach((zn, i) => {
      const make = MAKERS[zn.key];
      if (!make) return;
      const want = s > zn.from - AHEAD && s < zn.to + BEHIND * 0.7;
      const b = built.get(zn);
      if (want && !b) {
        if (zn.key === "dream" && !PT) { ptLoading = ptLoading || loadPurple().then((m) => (PT = m)).catch((e) => { console.warn("purple", e); ptLoading = "fail"; }); return; }
        land.ensure(zn.to + 200);
        built.set(zn, make(zn, i));
      } else if (b && (s > zn.to + BEHIND || s < zn.from - AHEAD - 600)) {
        scene.remove(b.group);
        b.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh && o.geometry && o.name === "deadland") o.geometry.dispose(); });
        b.dispose(); built.delete(zn);
      }
    });
    built.forEach((b) => b.update(dt, t));
    if (PT) PT.update(dt);
    queue.update();
    updateFog(dt, at, mood(s).gloom);
  }
  return { update, mood, built, flush: () => queue.flush(), get left() { return queue.left; } };
}
