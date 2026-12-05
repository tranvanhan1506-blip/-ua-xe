// Thư viện GỌT LƯỚI (QEM - sai số mặt phẳng bậc 2): giảm tam giác mà giữ hình khối - chỗ phẳng gọt nhiều, chỗ cong gắt giữ lại.
//   const r = simplifyMesh(pos, idx, soTamGiacMuon, { weight: (x, y, z) => 1 })
//     pos: Float32Array / mảng [x,y,z,...], idx: mảng chỉ số tam giác (lưới kín, mỗi cạnh 2 mặt - như lưới da anatomy.js)
//     weight: hệ số ưu tiên giữ chi tiết theo vùng (vd đầu rồng 6 -> đầu giữ nhiều tam giác hơn)
//   -> { pos: Float32Array, idx: Uint32Array, keep: Int32Array (đỉnh mới -> chỉ số đỉnh cũ, để lấy pháp tuyến / thuộc tính) }
// Cách gộp: gộp 1 đỉnh vào đỉnh kề (không sinh điểm mới) -> đỉnh còn lại nằm đúng trên mặt lưới mịn, thuộc tính đỉnh lấy nguyên.
// Không gộp khi: mặt bị lật (> ~70°), mặt suy biến, hoặc phá lưới kín (2 đỉnh có hơn 2 đỉnh kề chung).
// Cạnh biên (chỉ 1 mặt) khoá cả 2 đầu.
export function simplifyMesh(pos, idx, target, { weight = null, maxFlip = 0.35 } = {}) {
  const nv = pos.length / 3, nf = idx.length / 3;
  const F = Int32Array.from(idx), alive = new Uint8Array(nf).fill(1);
  const Q = new Float64Array(nv * 10), ver = new Uint32Array(nv), lock = new Uint8Array(nv), dead = new Uint8Array(nv);
  const vf = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) vf[F[f * 3 + k]].push(f);
  const P = (v, o) => { o[0] = pos[v * 3]; o[1] = pos[v * 3 + 1]; o[2] = pos[v * 3 + 2]; return o; };
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  function faceN(i0, i1, i2, out) {                                    // pháp tuyến chưa chuẩn hoá (độ dài = 2 x diện tích)
    P(i0, a); P(i1, b); P(i2, c);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx; return out;
  }
  // ---- sai số bậc 2 mỗi đỉnh: tổng mặt phẳng các mặt quanh đỉnh (theo diện tích) x hệ số vùng ----
  const n = [0, 0, 0];
  for (let f = 0; f < nf; f++) {
    faceN(F[f * 3], F[f * 3 + 1], F[f * 3 + 2], n);
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-12) continue;
    const A = n[0] / l, B = n[1] / l, C = n[2] / l, D = -(A * a[0] + B * a[1] + C * a[2]), w = l * 0.5;
    const q = [A * A, A * B, A * C, A * D, B * B, B * C, B * D, C * C, C * D, D * D];
    for (let k = 0; k < 3; k++) { const v = F[f * 3 + k]; for (let j = 0; j < 10; j++) Q[v * 10 + j] += q[j] * w; }
  }
  if (weight) for (let v = 0; v < nv; v++) { const w = weight(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); for (let j = 0; j < 10; j++) Q[v * 10 + j] *= w; }
  // ---- cạnh biên -> khoá ----
  const ek = (u, v) => (u < v ? u * nv + v : v * nv + u);
  const ecount = new Map();
  for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) { const e = ek(F[f * 3 + k], F[f * 3 + (k + 1) % 3]); ecount.set(e, (ecount.get(e) || 0) + 1); }
  for (const [e, cnt] of ecount) if (cnt !== 2) { lock[Math.floor(e / nv)] = 1; lock[e % nv] = 1; }
  const err = (q, v) => {                                              // vᵀ Q v tại vị trí đỉnh v
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    return q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  };
  const qs = new Float64Array(10);
  function cost(u, v) {                                                // gộp u -> v: sai số (Qu + Qv) tại v
    for (let j = 0; j < 10; j++) qs[j] = Q[u * 10 + j] + Q[v * 10 + j];
    return err(qs, v);
  }
  // ---- đống ưu tiên (heap nhị phân) các lần gộp ----
  const hc = [], hu = [], hv = [], hvu = [], hvv = [];
  function push(cst, u, v) {
    let i = hc.length; hc.push(cst); hu.push(u); hv.push(v); hvu.push(ver[u]); hvv.push(ver[v]);
    while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= hc[i]) break; swap(i, p); i = p; }
  }
  function swap(i, j) { for (const A_ of [hc, hu, hv, hvu, hvv]) { const t = A_[i]; A_[i] = A_[j]; A_[j] = t; } }
  function pop() {
    const last = hc.length - 1; swap(0, last);
    const r = [hc.pop(), hu.pop(), hv.pop(), hvu.pop(), hvv.pop()];
    let i = 0; const m = hc.length;
    for (;;) { const l = 2 * i + 1, rr = l + 1; let s = i; if (l < m && hc[l] < hc[s]) s = l; if (rr < m && hc[rr] < hc[s]) s = rr; if (s === i) break; swap(i, s); i = s; }
    return r;
  }
  function pushEdge(u, v) {
    if (dead[u] || dead[v]) return;
    if (!lock[u]) push(cost(u, v), u, v);
    if (!lock[v]) push(cost(v, u), v, u);
  }
  for (const e of ecount.keys()) pushEdge(Math.floor(e / nv), e % nv);
  // ---- gộp dần ----
  const nbr = (v, out) => { out.clear(); for (const f of vf[v]) if (alive[f]) for (let k = 0; k < 3; k++) { const w = F[f * 3 + k]; if (w !== v) out.add(w); } return out; };
  const Nu = new Set(), Nv = new Set(), n0 = [0, 0, 0], n1 = [0, 0, 0];
  let faces = nf;
  while (faces > target && hc.length) {
    const [, u, v, vu, vv] = pop();
    if (dead[u] || dead[v] || ver[u] !== vu || ver[v] !== vv) continue;
    nbr(u, Nu); if (!Nu.has(v)) continue;
    nbr(v, Nv); let common = 0; for (const w of Nu) if (Nv.has(w)) common++;
    if (common !== 2) continue;                                        // giữ lưới kín (điều kiện liên kết)
    let ok = true;
    for (const f of vf[u]) {                                           // mặt quanh u (không chứa v): thay u bằng v, không được lật / suy biến
      if (!alive[f]) continue;
      const i0 = F[f * 3], i1 = F[f * 3 + 1], i2 = F[f * 3 + 2];
      if (i0 === v || i1 === v || i2 === v) continue;
      faceN(i0, i1, i2, n0); faceN(i0 === u ? v : i0, i1 === u ? v : i1, i2 === u ? v : i2, n1);
      const l0 = Math.hypot(...n0), l1 = Math.hypot(...n1);
      if (l1 < l0 * 0.02 || (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) < maxFlip * l0 * l1) { ok = false; break; }
    }
    if (!ok) continue;
    for (const f of vf[u]) {
      if (!alive[f]) continue;
      const has = F[f * 3] === v || F[f * 3 + 1] === v || F[f * 3 + 2] === v;
      if (has) { alive[f] = 0; faces--; continue; }
      for (let k = 0; k < 3; k++) if (F[f * 3 + k] === u) F[f * 3 + k] = v;
      vf[v].push(f);
    }
    dead[u] = 1; vf[u] = [];
    for (let j = 0; j < 10; j++) Q[v * 10 + j] += Q[u * 10 + j];
    vf[v] = vf[v].filter((f) => alive[f]);
    ver[v]++; nbr(v, Nv);                                              // chỉ sai số của v đổi -> tính lại các cạnh quanh v
    for (const w of Nv) pushEdge(v, w);
  }
  // ---- gom lại ----
  const map = new Int32Array(nv).fill(-1), keep = [];
  const outIdx = [];
  for (let f = 0; f < nf; f++) {
    if (!alive[f]) continue;
    for (let k = 0; k < 3; k++) { const v = F[f * 3 + k]; if (map[v] < 0) { map[v] = keep.length; keep.push(v); } outIdx.push(map[v]); }
  }
  const outPos = new Float32Array(keep.length * 3);
  keep.forEach((v, i) => { outPos[i * 3] = pos[v * 3]; outPos[i * 3 + 1] = pos[v * 3 + 1]; outPos[i * 3 + 2] = pos[v * 3 + 2]; });
  return { pos: outPos, idx: Uint32Array.from(outIdx), keep: Int32Array.from(keep) };
}
