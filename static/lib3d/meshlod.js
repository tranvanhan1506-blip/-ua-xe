// BẢN GẦN / XA / RẤT XA TỰ LÀM LÚC NẠP cho mọi mô hình (kể cả có xương + động tác) - không cần Blender.
//   const L = await addIndexLods(model, [0.14, 0.045, 0.012]);   // tỉ lệ tam giác so với bản gốc cho từng mức (mức 0 = gần)
//   mỗi khung: L.update(camera.position, worldPos, [near, far])  -> mức 0 (< near) · 1 (< far) · 2 rất xa
//   L.set(k) · L.level · L.tris -> số tam giác từng mức · L.bind(banSao) -> bộ đổi mức cho bản sao (SkeletonUtils.clone), không giảm lại
// Cách làm: meshoptimizer chỉ VIẾT LẠI DANH SÁCH TAM GIÁC trên cùng các đỉnh -> trọng số xương, ảnh, động tác giữ nguyên;
// các mức là BufferGeometry dùng chung thuộc tính đỉnh (GPU giữ 1 bản), đổi mức = đổi mesh.geometry.
// Chạy trong Worker (meshlod_worker.js); trình duyệt không cho Worker thì chạy luôn trên luồng chính.
import { THREE } from "./core.js";

let worker = null, seq = 0;
const waits = new Map();
function getWorker() {
  if (worker !== null) return worker;
  try {
    worker = new Worker(new URL("./meshlod_worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => { const w = waits.get(e.data.id); waits.delete(e.data.id); e.data.fail ? w.no(new Error(e.data.fail)) : w.ok(e.data); };
    worker.onerror = (e) => { console.warn("meshlod: Worker lỗi -> chạy trên luồng chính", e.message); worker = false; for (const w of waits.values()) w.no(new Error("worker")); waits.clear(); };
  } catch { worker = false; }
  return worker;
}
async function run(job) {
  const w = getWorker();
  if (w) {
    try {
      return await new Promise((ok, no) => { const id = ++seq; waits.set(id, { ok, no }); w.postMessage({ id, ...job }); });
    } catch { /* rơi xuống luồng chính */ }
  }
  const { simplifyLevels } = await import("./meshlod_worker.js");
  return simplifyLevels(job);
}

// đỉnh trùng vị trí -> chỉ số đỉnh đại diện (lưới GLTF tách đỉnh ở đường nối ảnh; không gộp thì không giảm qua được)
function weldMap(pos) {
  const n = pos.length / 3, map = new Uint32Array(n), seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos[i * 3] * 1e4) + "," + Math.round(pos[i * 3 + 1] * 1e4) + "," + Math.round(pos[i * 3 + 2] * 1e4);
    const j = seen.get(k); if (j === undefined) { seen.set(k, i); map[i] = i; } else map[i] = j;
  }
  return map;
}

export async function addIndexLods(model, ratios = [1, 0.35, 0.12], { error = 0.08, weld = true, minTris = 400 } = {}) {
  const meshes = [];
  model.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position && !Array.isArray(o.material)) meshes.push(o); });
  const geos = new Map(), tris = ratios.map(() => 0);
  await Promise.all(meshes.map(async (m) => {
    const g = m.geometry, P = g.attributes.position, n = P.count;
    const t0 = (g.index ? g.index.count : n) / 3;
    if (t0 < minTris) { geos.set(m, ratios.map(() => g)); ratios.forEach((_, i) => (tris[i] += t0)); return; }
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
    const index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
    const W = weld ? weldMap(pos) : null;
    const want = ratios.map((r) => (r >= 0.999 ? null : r)).filter((r) => r !== null);
    const res = want.length ? await run({ index, pos, weld: W, ratios: want, error }) : { out: [] };
    let wi = 0;
    const list = ratios.map((r) => {
      if (r >= 0.999) return g;
      let ix = res.out[wi++];
      // đã giảm trên đỉnh đại diện: mỗi tam giác lấy lại đỉnh gốc nào cũng được (đỉnh đại diện là 1 đỉnh gốc thật) -> giữ ảnh gần đúng
      const ng = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) ng.setAttribute(k, a);
      for (const [k, a] of Object.entries(g.morphAttributes)) ng.morphAttributes[k] = a;
      ng.setIndex(new THREE.BufferAttribute(ix, 1));
      ng.boundingSphere = g.boundingSphere?.clone() ?? null; ng.boundingBox = g.boundingBox?.clone() ?? null;
      if (!ng.boundingSphere) ng.computeBoundingSphere();
      return ng;
    });
    list.forEach((x, i) => (tris[i] += (x.index ? x.index.count : n) / 3));
    geos.set(m, list);
  }));
  // gắn vào 1 mô hình: chính mô hình gốc, hoặc bản sao (SkeletonUtils.clone - cùng thứ tự lưới) -> bộ đổi mức riêng
  function bind(target) {
    const own = [];
    target.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position && !Array.isArray(o.material)) own.push(o); });
    const pairs = own.map((o, i) => [o, geos.get(meshes[i])]).filter((p) => p[1]);
    let level = -1;
    const c = {
      get level() { return level; }, tris,
      set(k) {
        k = Math.max(0, Math.min(ratios.length - 1, k));
        if (k === level) return;
        level = k;
        for (const [m, list] of pairs) m.geometry = list[k];
      },
      update(camPos, worldPos, [near, far] = [30, 90]) {
        const d = camPos.distanceTo(worldPos);
        c.set(d < near ? 0 : d < far ? 1 : 2);
        return level;
      },
    };
    c.set(0);
    return c;
  }
  const api = bind(model);
  api.bind = bind;
  return api;
}
