// Luồng phụ cho meshlod.js: giảm tam giác bằng meshoptimizer (MIT - static/vendor/meshopt_simplifier.module.js), không làm khựng game.
//   nhận { id, index: Uint32Array, pos: Float32Array, weld: Uint32Array|null, ratios: [..], error } -> trả { id, out: [Uint32Array, ...], err: [..] }
import { MeshoptSimplifier as S } from "../vendor/meshopt_simplifier.module.js";

export async function simplifyLevels({ index, pos, weld, ratios, error }) {
  await S.ready;
  S.useExperimentalFeatures = true;                 // cờ Prune: bỏ mảnh rời quá nhỏ (gai, vảy) ở mức xa -> giảm được sâu hơn
  // weld: đỉnh trùng vị trí (đường nối ảnh) -> dùng đỉnh đại diện để giảm qua được đường nối; xong trả lại đỉnh gốc theo tam giác
  const src = weld ? index.map((i) => weld[i]) : index;
  const out = [], err = [];
  for (const r of ratios) {
    const target = Math.max(3, Math.floor((index.length * r) / 3) * 3);
    let [ix, e] = S.simplify(src, pos, 3, target, error, []);
    if (ix.length > target * 1.5) [ix, e] = S.simplify(src, pos, 3, target, error, ["Prune"]);
    out.push(ix); err.push(e);
  }
  return { out, err };
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) self.onmessage = async (e) => {
  const { id } = e.data;
  try {
    const { out, err } = await simplifyLevels(e.data);
    self.postMessage({ id, out, err }, out.map((x) => x.buffer));
  } catch (x) { self.postMessage({ id, fail: String(x) }); }
};
