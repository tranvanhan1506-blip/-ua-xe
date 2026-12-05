// MẶT SÀN CHO THÚ BAY: độ cao cao nhất dưới 1 điểm = max(đất, đỉnh lưới núi / vách / nhà...) -> rồng, phượng hoàng không bay xuyên núi
//   const sky = createSkyGround({ scene, groundAt, ignore: [land.group], skip: (o) => false });
//   mỗi khung sky.tick(dt) (quét + vẽ dần, ~3 ms) · sky.at(x, z)                        -> độ cao mặt trên cùng (bảng ô 3 m vẽ sẵn từ tam giác các lưới -> tra rất nhanh)
//   const F = sky.floor();  F.step(dt, x, z, fx, fz)   -> sàn mượt: nhìn trước theo hướng bay (fx, fz), lên nhanh xuống chậm
// Chỉ xét lưới đứng yên, to (núi, vách, tường, nhà ghép): bỏ lưới da (thú, người), lưới nhân bản (cỏ, cây, đá nhỏ), lưới trong suốt (sương, nước),
// mặt trời / bầu trời (mặt trong), đồ đánh dấu userData.skyIgnore và mọi thứ trong ignore. Tự quét lại cảnh mỗi vài giây (đồ dựng dần).
import { THREE } from "./core.js";

// ---------- SỔ CÂY dùng chung: rừng vẽ hàng loạt (chunkfield.js, purpletree.js) ghi [x, z, bán kính tán, độ cao ngọn] -> mọi sàn trời đóng dấu ----------
//   import { skySolid } from "./skyground.js";  skySolid(x, z, r, top)   (gọi lúc rải cây, trước hay sau khi có sàn trời đều được)
const SOLIDS = [], LIVE = new Set();
export function skySolid(x, z, r, top) { const s = [x, z, r, top]; SOLIDS.push(s); for (const f of LIVE) f(s); }

export function createSkyGround({ scene, groundAt = () => 0, ignore = [], skip = null, minSize = 5, maxSize = 2500, cell = 3, rescan = 4, budget = 3 }) {
  const ign = new Set(ignore.filter(Boolean));
  const tops = new Map();                       // ô (cell m) -> độ cao đỉnh lưới cao nhất trong ô
  const done = new Set(), queue = [];
  let scanT = 1e9;
  const stat = { worst: 0 };                    // ms lâu nhất của 1 lần vẽ (xem có khựng không)
  const key = (i, j) => i * 100003 + j;
  const put = (x, z, y) => { const k = key(Math.round(x / cell), Math.round(z / cell)), o = tops.get(k); if (o === undefined || y > o) tops.set(k, y); };
  const stamp = ([x, z, r, top]) => {                                   // cây: đóng dấu cả tán tròn (ô 3 m) với độ cao ngọn
    const n = Math.ceil(r / cell);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if ((a * a + b * b) * cell * cell <= r * r + cell * cell) put(x + a * cell, z + b * cell, top);
  };
  SOLIDS.forEach(stamp); LIVE.add(stamp);
  const box = new THREE.Box3();
  function ok(o) {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return false;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.side === THREE.BackSide || m.depthWrite === false) return false;
    const g = o.geometry; if (!g?.attributes?.position) return false;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
    return s >= minSize && s <= maxSize;
  }
  function walk(o) {
    if (!o.visible || ign.has(o) || o.userData.skyIgnore || skip?.(o)) return;
    if (o.userData.skyTree) {                                          // cây dựng sẵn (realtree.js, bigtree.js): lá trong suốt / lưới nhỏ bị bỏ -> lấy hộp bao cả cây
      if (!done.has(o.id)) {
        done.add(o.id); box.setFromObject(o);
        if (!box.isEmpty() && box.max.y - box.min.y > 3) stamp([(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.4, box.max.y]);
      }
      return;
    }
    if (!done.has(o.id) && ok(o)) { done.add(o.id); queue.push({ o, t: 0 }); }
    for (const c of o.children) walk(c);
  }
  // vẽ 1 lưới vào bảng ô: mỗi tam giác lấy mẫu theo cạnh (bắt cả vách đứng) + tâm các ô bên trong (nội suy độ cao)
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E = new THREE.Vector3();
  function edge(p, q) {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / (cell * 0.5)));
    for (let i = 0; i <= n; i++) { E.lerpVectors(p, q, i / n); put(E.x, E.z, E.y); }
  }
  function raster(job, t1) {                    // vẽ tiếp lưới job.o tới hết giờ t1 (performance.now) -> trả true nếu xong
    const o = job.o;
    if (job.t === 0) o.updateWorldMatrix(true, false);
    const pos = o.geometry.attributes.position, idx = o.geometry.index, M = o.matrixWorld;
    const n = idx ? idx.count : pos.count;
    for (let t = job.t; t < n; t += 3) {
      if ((t % 384) === 0 && t > job.t && performance.now() > t1) { job.t = t; return false; }
      const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2;
      A.fromBufferAttribute(pos, ia).applyMatrix4(M); B.fromBufferAttribute(pos, ib).applyMatrix4(M); C.fromBufferAttribute(pos, ic).applyMatrix4(M);
      const top = Math.max(A.y, B.y, C.y);
      if (top < groundAt((A.x + B.x + C.x) / 3, (A.z + B.z + C.z) / 3) + 1.5) continue;   // sát mặt đất (đường, thảm, chân núi): bỏ
      edge(A, B); edge(B, C); edge(C, A);
      const x0 = Math.min(A.x, B.x, C.x), x1 = Math.max(A.x, B.x, C.x), z0 = Math.min(A.z, B.z, C.z), z1 = Math.max(A.z, B.z, C.z);
      if (x1 - x0 < cell && z1 - z0 < cell) continue;
      const d = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z); if (Math.abs(d) < 1e-6) continue;
      for (let i = Math.ceil(x0 / cell); i * cell <= x1; i++) for (let j = Math.ceil(z0 / cell); j * cell <= z1; j++) {
        const x = i * cell, z = j * cell;
        const u = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / d, v = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / d, w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        put(x, z, u * A.y + v * B.y + w * C.y);
      }
    }
    return true;
  }
  function work(ms) {                            // vẽ dần các lưới mới (mỗi lần tối đa ms mili giây)
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < ms) { const a = performance.now(); if (raster(queue[0], t0 + ms)) queue.shift(); stat.worst = Math.max(stat.worst, performance.now() - a); }
  }
  function scan() { scene.updateMatrixWorld(); walk(scene); scanT = 0; }
  // gọi mỗi khung (createParty tự gọi): quét cảnh mỗi rescan giây, vẽ dần lưới mới (budget ms / khung -> không khựng)
  function tick(dt) { if ((scanT += dt) > rescan) scan(); if (queue.length) work(budget); }
  function at(x, z) {
    const g = groundAt(x, z), i = Math.round(x / cell), j = Math.round(z / cell);
    let top = g;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const v = tops.get(key(i + a, j + b)); if (v !== undefined && v > top) top = v; }   // 3x3 ô: chừa lề, không sát vách
    return top;
  }
  // sàn mượt cho 1 con thú bay: nhìn trước 0 / 10 / 22 m, lên kịp (tới 30 m/s), xuống chậm (6 m/s) -> qua đỉnh núi không giật
  function floor() {
    let y = null;
    return {
      get y() { return y; },
      reset() { y = null; },
      step(dt, x, z, fx = 0, fz = 0) {
        let want = at(x, z);
        for (const d of [10, 22]) want = Math.max(want, at(x + fx * d, z + fz * d) - d * 0.15);
        const g = groundAt(x, z);
        if (y === null) y = want;
        y += THREE.MathUtils.clamp(want - y, -6 * dt, 30 * dt);
        return Math.max(y, g);
      },
    };
  }
  return { at, floor, tick, rescan: scan, get count() { return done.size; }, get pending() { return queue.length; }, get cells() { return tops.size; }, stat };
}
