// =====================================================================
// uvatlas.js - Trải phẳng lưới da (UV) + nướng màu thành ảnh để dán
//   unwrap(pos, idx, { size, pad })   -> chia mặt thành mảnh theo hướng pháp tuyến (26 hướng),
//                                        chiếu phẳng từng mảnh, xếp kệ vào 1 ảnh vuông
//                                        trả { remap (đỉnh mới -> đỉnh cũ), uv, idx }
//   expand(arr, remap, k)              -> nhân bản thuộc tính theo đỉnh mới (đỉnh nằm trên đường nối mảnh bị tách đôi)
//   bake({ pos, nrm, idx, uv, size, shade, height? }) -> Uint8Array RGBA (sRGB) | { img, height } : mỗi điểm ảnh gọi shade(p, n, tri, w0, w1, w2)
//   normalFromHeight(H, size, density, strength) -> ảnh nổi RGBA (normal map) từ ảnh độ cao
//                                        rồi loang màu ra viền mảnh (chống lộ đường nối khi thu nhỏ ảnh)
// Dùng cho mọi lớp da dựng bằng code (thú, người, rồng...) - xem anatomy.js buildCreature({ texture })
// =====================================================================

const DIRS = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
  if (!x && !y && !z) continue;
  const l = Math.hypot(x, y, z);
  DIRS.push([x / l, y / l, z / l]);
}

export function unwrap(pos, idx, { size = 1024, pad = 3, minTris = 8 } = {}) {
  const nt = idx.length / 3, nv = pos.length / 3;
  // pháp tuyến + diện tích từng tam giác
  const tn = new Float32Array(nt * 3), area = new Float32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    tn[t * 3] = nx / l; tn[t * 3 + 1] = ny / l; tn[t * 3 + 2] = nz / l; area[t] = l / 2;
  }
  const dir = new Uint8Array(nt);
  const dot = (t, d) => tn[t * 3] * DIRS[d][0] + tn[t * 3 + 1] * DIRS[d][1] + tn[t * 3 + 2] * DIRS[d][2];
  for (let t = 0; t < nt; t++) { let bd = -2; for (let d = 0; d < 26; d++) { const v = dot(t, d); if (v > bd) { bd = v; dir[t] = d; } } }
  // tam giác kề nhau (chung cạnh)
  const edge = new Map(), nb = new Int32Array(nt * 3).fill(-1);
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
    const a = idx[t * 3 + e], b = idx[t * 3 + (e + 1) % 3], k = a < b ? a * nv + b : b * nv + a;
    const o = edge.get(k);
    if (o === undefined) edge.set(k, t * 3 + e);
    else { nb[t * 3 + e] = (o / 3) | 0; nb[o] = t; }
  }
  // gom mảnh liền cùng hướng; mảnh quá nhỏ -> nhập vào hướng của tam giác bên cạnh gần nhất
  const chart = new Int32Array(nt);
  let charts = [];
  const flood = () => {
    chart.fill(-1); charts = [];
    for (let s = 0; s < nt; s++) {
      if (chart[s] >= 0) continue;
      const id = charts.length, list = [s]; chart[s] = id;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        for (let e = 0; e < 3; e++) { const o = nb[t * 3 + e]; if (o >= 0 && chart[o] < 0 && dir[o] === dir[t]) { chart[o] = id; list.push(o); } }
      }
      charts.push(list);
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    flood();
    let moved = 0;
    for (const list of charts) {
      if (list.length >= minTris) continue;
      for (const t of list) {
        let bd = -2, best = dir[t];
        for (let e = 0; e < 3; e++) { const o = nb[t * 3 + e]; if (o >= 0 && dir[o] !== dir[t]) { const v = dot(t, dir[o]); if (v > bd) { bd = v; best = dir[o]; } } }
        if (best !== dir[t]) { dir[t] = best; moved++; }
      }
    }
    if (!moved) break;
  }
  flood();
  // chiếu phẳng từng mảnh lên mặt vuông góc hướng của nó
  const parts = charts.map((list, id) => {
    const d = DIRS[dir[list[0]]];
    const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
    const ul = Math.hypot(...u); u = u.map((x) => x / ul);
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const verts = new Map();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, ar = 0;
    for (const t of list) {
      ar += area[t];
      for (let e = 0; e < 3; e++) {
        const vi = idx[t * 3 + e];
        if (verts.has(vi)) continue;
        const p = vi * 3, px = pos[p] * u[0] + pos[p + 1] * u[1] + pos[p + 2] * u[2], py = pos[p] * v[0] + pos[p + 1] * v[1] + pos[p + 2] * v[2];
        verts.set(vi, [px, py]);
        x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
      }
    }
    return { id, list, verts, x0, y0, w: x1 - x0, h: y1 - y0, ar };
  });
  // xếp kệ: tìm mật độ (điểm ảnh / mét) lớn nhất mà vẫn vừa ảnh
  const order = [...parts].sort((a, b) => b.h - a.h);
  const pack = (s, place) => {
    let x = 0, y = 0, rowH = 0;
    for (const c of order) {
      const w = Math.ceil(c.w * s) + pad * 2, h = Math.ceil(c.h * s) + pad * 2;
      if (x + w > size) { x = 0; y += rowH; rowH = 0; }
      if (w > size) return false;
      if (place) { c.px = x + pad; c.py = y + pad; }
      x += w; rowH = Math.max(rowH, h);
    }
    return y + rowH <= size;
  };
  const totalA = parts.reduce((s, c) => s + c.ar, 0);
  let lo = 1, hi = Math.sqrt((size * size) / totalA) * 1.2;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (pack(m)) lo = m; else hi = m; }
  const s = lo;
  pack(s, true);
  // đỉnh mới: mỗi (mảnh, đỉnh cũ) một đỉnh
  const remap = [], uv = [], out = new Uint32Array(idx.length);
  for (const c of parts) {
    const local = new Map();
    for (const [vi, [px, py]] of c.verts) {
      local.set(vi, remap.length);
      remap.push(vi);
      uv.push((c.px + (px - c.x0) * s) / size, (c.py + (py - c.y0) * s) / size);
    }
    for (const t of c.list) for (let e = 0; e < 3; e++) out[t * 3 + e] = local.get(idx[t * 3 + e]);
  }
  return { remap: Uint32Array.from(remap), uv: Float32Array.from(uv), idx: out, charts: parts.length, density: s };
}

// Nhân bản mảng thuộc tính (k số mỗi đỉnh) theo bảng đỉnh mới -> đỉnh cũ
export function expand(arr, remap, k) {
  if (!arr) return arr;
  const out = new arr.constructor(remap.length * k);
  for (let i = 0; i < remap.length; i++) for (let j = 0; j < k; j++) out[i * k + j] = arr[remap[i] * k + j];
  return out;
}

const toSRGB = (c) => {
  c = Math.max(0, Math.min(1, c));
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255);
};

// Nướng ảnh: tô từng tam giác trong không gian UV, mỗi điểm ảnh lấy vị trí / pháp tuyến 3D nội suy rồi gọi shade
export function bake({ pos, nrm, idx, uv, size, shade, height = null, bleed = 4 }) {
  const img = new Uint8Array(size * size * 4), fill = new Uint8Array(size * size), H = height ? new Float32Array(size * size) : null;
  const p = [0, 0, 0], n = [0, 0, 0];
  for (let t = 0; t < idx.length / 3; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const ax = uv[a * 2] * size, ay = uv[a * 2 + 1] * size, bx = uv[b * 2] * size, by = uv[b * 2 + 1] * size, cx = uv[c * 2] * size, cy = uv[c * 2 + 1] * size;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-12) continue;
    const X0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), X1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), Y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    const eps = -0.6 / Math.sqrt(Math.abs(den));                       // nới tam giác ra nửa điểm ảnh: không hở mép
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let w0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, w1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, w2 = 1 - w0 - w1;
      if (w0 < eps || w1 < eps || w2 < eps) continue;
      const o = y * size + x;
      if (fill[o] === 2) continue;
      const inside = w0 >= 0 && w1 >= 0 && w2 >= 0;
      if (!inside && fill[o]) continue;
      w0 = Math.max(0, w0); w1 = Math.max(0, w1); w2 = Math.max(0, w2);
      const ws = w0 + w1 + w2; w0 /= ws; w1 /= ws; w2 /= ws;
      for (let k = 0; k < 3; k++) {
        p[k] = pos[a * 3 + k] * w0 + pos[b * 3 + k] * w1 + pos[c * 3 + k] * w2;
        n[k] = nrm[a * 3 + k] * w0 + nrm[b * 3 + k] * w1 + nrm[c * 3 + k] * w2;
      }
      const nl = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= nl; n[1] /= nl; n[2] /= nl;
      const col = shade(p, n, t, w0, w1, w2);
      img[o * 4] = toSRGB(col[0]); img[o * 4 + 1] = toSRGB(col[1]); img[o * 4 + 2] = toSRGB(col[2]); img[o * 4 + 3] = 255;
      if (H) H[o] = height(p, n, t, w0, w1, w2);
      fill[o] = inside ? 2 : 1;
    }
  }
  // loang màu ra ô trống bên cạnh (vài vòng)
  for (let r = 0; r < bleed; r++) {
    const next = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = y * size + x;
      if (fill[o]) continue;
      let cnt = 0, R = 0, G = 0, B = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= size || Y >= size) continue;
        const q = Y * size + X;
        if (!fill[q]) continue;
        cnt++; R += img[q * 4]; G += img[q * 4 + 1]; B += img[q * 4 + 2];
      }
      if (cnt) next.push(o, R / cnt, G / cnt, B / cnt);
    }
    for (let i = 0; i < next.length; i += 4) {
      const o = next[i]; img[o * 4] = next[i + 1]; img[o * 4 + 1] = next[i + 2]; img[o * 4 + 2] = next[i + 3]; img[o * 4 + 3] = 255; fill[o] = 1;
      if (H) { const x = o % size, y = (o / size) | 0; let c = 0, h = 0; for (const q of [o - 1, o + 1, o - size, o + size]) if (q >= 0 && q < size * size && Math.abs((q % size) - x) <= 1 && fill[q] && H[q]) { h += H[q]; c++; } H[o] = c ? h / c : 0; }
    }
  }
  return H ? { img, height: H } : img;
}

// Ảnh nổi (normal map, không gian tiếp tuyến theo UV) từ ảnh độ cao H (m): density = điểm ảnh / mét (unwrap trả về)
export function normalFromHeight(H, size, density, strength = 1) {
  const out = new Uint8Array(size * size * 4), k = density * 0.5 * strength;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = y * size + x;
    const hx = (H[y * size + Math.min(size - 1, x + 1)] - H[y * size + Math.max(0, x - 1)]) * k;
    const hy = (H[Math.min(size - 1, y + 1) * size + x] - H[Math.max(0, y - 1) * size + x]) * k;
    const l = Math.hypot(hx, hy, 1);
    out[o * 4] = Math.round((-hx / l * 0.5 + 0.5) * 255); out[o * 4 + 1] = Math.round((-hy / l * 0.5 + 0.5) * 255); out[o * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255); out[o * 4 + 3] = 255;
  }
  return out;
}

// Loang màu ảnh RGBA ra các ô trống (alpha = 0) quanh mảnh, `rounds` vòng - dùng cho ảnh nướng bằng card đồ hoạ (monsters.js)
export function dilate(img, size, rounds = 4) {
  const fill = new Uint8Array(size * size);
  for (let o = 0; o < size * size; o++) fill[o] = img[o * 4 + 3] > 0 ? 1 : 0;
  for (let r = 0; r < rounds; r++) {
    const next = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = y * size + x;
      if (fill[o]) continue;
      let cnt = 0, R = 0, G = 0, B = 0;
      if (x > 0 && fill[o - 1]) { cnt++; R += img[o * 4 - 4]; G += img[o * 4 - 3]; B += img[o * 4 - 2]; }
      if (x < size - 1 && fill[o + 1]) { cnt++; R += img[o * 4 + 4]; G += img[o * 4 + 5]; B += img[o * 4 + 6]; }
      if (y > 0 && fill[o - size]) { const q = (o - size) * 4; cnt++; R += img[q]; G += img[q + 1]; B += img[q + 2]; }
      if (y < size - 1 && fill[o + size]) { const q = (o + size) * 4; cnt++; R += img[q]; G += img[q + 1]; B += img[q + 2]; }
      if (cnt) next.push(o, R / cnt, G / cnt, B / cnt);
    }
    for (let i = 0; i < next.length; i += 4) { const o = next[i]; img[o * 4] = next[i + 1]; img[o * 4 + 1] = next[i + 2]; img[o * 4 + 2] = next[i + 3]; img[o * 4 + 3] = 255; fill[o] = 1; }
  }
  for (let o = 0; o < size * size; o++) img[o * 4 + 3] = 255;
  return img;
}

// Thu nhỏ ảnh RGBA còn một nửa (trung bình 2x2) - ảnh nổi không cần sắc bằng ảnh màu
export function halfSize(img, size) {
  const h = size >> 1, out = new Uint8Array(h * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let k = 0; k < 4; k++) {
    const a = ((y * 2) * size + x * 2) * 4 + k;
    out[(y * h + x) * 4 + k] = (img[a] + img[a + 4] + img[a + size * 4] + img[a + size * 4 + 4] + 2) >> 2;
  }
  return out;
}
