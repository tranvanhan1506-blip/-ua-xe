// Thư viện công trình giao thông: hầm chui dưới sông, cầu vượt, dải mặt đường theo đường gấp khúc, xe chạy trên đường ngang.
//   ribbon(points, w0, w1, dy, mat, vScale)   -> dải mặt phẳng dọc theo các điểm { x, y, z, dir:[dx,dz] } (từ lệch w0 tới w1 sang phải)
//   tunnel({ len, halfW, surface, groundColor, name }) -> hầm: gốc ở giữa hầm, mặt đường y = 0, chạy dọc +x; 2 cổng hầm ở x = ±len/2;
//                                       surface: mặt đất trên nóc hầm cao hơn mặt đường bao nhiêu mét (tường cổng hầm, nắp che),
//                                       1 số hoặc [cổng -x, cổng +x];
//                                       ramp: dài đường dẫn mỗi đầu (tường chữ U 2 bên, đỉnh tường ngang mặt đất), roadY(x) / surfaceAt(x): độ cao mặt đường / mặt đất
//   deck({ halfW, span, height, pierX, lampMat, name }) -> nhịp cầu vượt: gốc ở giữa, mặt đường y = 0, dọc +x, dài 2*span;
//                                       height: cao hơn mặt đất bên dưới bao nhiêu; pierX: vị trí 2 hàng trụ (±pierX)
//   createCrossTraffic({ scene, items, make }) -> xe chạy qua lại trên đường ngang (chỉ để trang trí, không va chạm)
//       .add(points)  thêm 1 đường ngang;  .update(dt, x, z) mỗi khung hình (chỉ có xe khi người chơi ở gần);  .clear()
import { THREE, paint, glow, box, cyl, sign, mergeStatic } from "../../lib3d/core.js";

const MAT = {
  concrete: paint(0xc9c5bd, { rough: 0.9, metal: 0 }),
  dark: paint(0xa8a39a, { rough: 0.9, metal: 0 }),
  tile: paint(0xf1f3f5, { rough: 0.35, metal: 0.05 }),
  band: paint(0x1971c2, { rough: 0.4, metal: 0.1 }),
  curb: paint(0xffd43b, { rough: 0.6, metal: 0 }),
  rail: paint(0xdee2e6, { rough: 0.3, metal: 0.8 }),
  pole: paint(0x8a9096, { rough: 0.6, metal: 0.4 }),
  light: glow(0xffd8a8, 1.6),
};

export function ribbon(points, w0, w1, dy, mat, vScale = 14) {
  const P = [], UV = [], I = [];
  let along = 0;
  points.forEach((p, i) => {
    const nx = -p.dir[1], nz = p.dir[0];
    if (i) along += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    P.push(p.x + nx * w0, p.y + dy, p.z + nz * w0, p.x + nx * w1, p.y + dy, p.z + nz * w1);
    UV.push(0, along / vScale, 1, along / vScale);
    if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
  geo.setIndex(I); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
  return m;
}

// ---------- Hầm ----------
export function tunnel({ len, halfW, surface = 15, ramp = 0, roadY = () => 0, surfaceAt = null, groundColor = 0x7aa84a, name = "HẦM · TUNNEL" }) {
  const g = new THREE.Group(), H = 6.6, WZ = halfW + 1.6, half = len / 2, lid = paint(groundColor, { rough: 1, metal: 0 });
  // vách 2 bên (ốp gạch men trắng, viền xanh, bó vỉa vàng) + trần
  [-1, 1].forEach((s) => {
    g.add(box(len, H, 0.6, MAT.concrete, 0, H / 2, s * WZ));
    g.add(box(len, 2.2, 0.06, MAT.tile, 0, 1.4, s * (WZ - 0.32)));
    g.add(box(len, 0.25, 0.07, MAT.band, 0, 2.6, s * (WZ - 0.32)));
    g.add(box(len, 0.25, 0.3, MAT.curb, 0, 0.12, s * (WZ - 0.4)));
  });
  g.add(box(len, 1.0, WZ * 2 + 0.6, MAT.dark, 0, H + 0.5, 0));
  // đèn trần: 2 hàng đèn vàng, 8 m một bóng
  for (let x = -half + 4; x < half; x += 8) [-1, 1].forEach((s) => g.add(box(1.4, 0.12, 0.35, MAT.light, x, H - 0.06, s * halfW * 0.55)));
  // 2 cổng hầm: tường chắn đầu hầm, 2 vách cánh dọc đường dẫn, nắp che quanh miệng hầm, sàn dưới đường dẫn
  const R = halfW + 16;
  [-1, 1].forEach((k) => {
    const x0 = k * half, sf = Array.isArray(surface) ? surface[k < 0 ? 0 : 1] : surface, top = Math.max(sf, H + 1.5) + 0.6;
    g.add(box(1.6, top - H, R * 2, MAT.concrete, x0 + k * 0.8, H + (top - H) / 2, 0));               // tường trên miệng hầm
    [-1, 1].forEach((s) => g.add(box(1.6, H, R - WZ - 0.3, MAT.concrete, x0 + k * 0.8, H / 2, s * (WZ + 0.3 + (R - WZ - 0.3) / 2))));
    g.add(box(1.8, 0.6, R * 2 + 0.4, MAT.dark, x0 + k * 0.8, top + 0.3, 0));                        // gờ trên đỉnh
    g.add(box(16, 1, R * 2, lid, x0 - k * 8, top - 0.9, 0));                                   // nắp trên nóc hầm (sát cổng)
    // đường dẫn: từng đoạn 4 m: tường chữ U 2 bên (đỉnh ngang mặt đất), dải đất phẳng che chỗ khoét ngoài tường, sàn dưới lòng đường
    const SEG = 4;
    for (let d = 0; d < ramp + SEG; d += SEG) {
      const x = x0 + k * (d + SEG / 2), ry = roadY(x), sfx = surfaceAt ? surfaceAt(x) : sf, hgt = Math.max(sfx, ry + 0.4) + 0.5 - (ry - 1.2);
      [-1, 1].forEach((s) => {
        g.add(box(SEG + 0.05, hgt, 0.8, MAT.concrete, x, ry - 1.2 + hgt / 2, s * (halfW + 3.5)));
        g.add(box(SEG + 0.05, 1, R - halfW - 4, lid, x, Math.max(sfx, ry + 0.4) - 0.3, s * (halfW + 4 + (R - halfW - 4) / 2)));
      });
      g.add(box(SEG + 0.05, 0.4, (halfW + 4) * 2, MAT.dark, x, ry - 0.45, 0));
    }
  });
  mergeStatic(g);
  // biển tên hầm trên miệng hầm (2 đầu, quay ra ngoài)
  [-1, 1].forEach((k) => {
    const b = sign(name, 8, 1.4, { w: 768, h: 134, bg: "#2b2d31", color: "#ffd43b", font: "bold 72px Segoe UI, sans-serif", glow: 0.4 });
    b.position.set(k * (half + 1.65), H + 1.2, 0); b.rotation.y = k * Math.PI / 2;
    g.add(b);
  });
  return g;
}

// ---------- Nhịp cầu vượt ----------
export function deck({ halfW, span = 24, height = 8, pierX = 12, lampMat = null, name = "CẦU VƯỢT · OVERPASS" }) {
  const g = new THREE.Group(), W2 = halfW + 2.6, len = span * 2;
  g.add(box(len, 0.9, W2 * 2, MAT.concrete, 0, -0.5, 0));
  g.add(box(len, 1.4, halfW * 1.6, MAT.dark, 0, -1.6, 0));
  [-1, 1].forEach((s) => {
    g.add(box(len, 0.85, 0.35, MAT.concrete, 0, 0.38, s * (W2 - 0.17)));
    g.add(box(len, 0.1, 0.14, MAT.rail, 0, 1.05, s * (W2 - 0.17)));
    g.add(box(len, 0.35, 0.1, MAT.curb, 0, -0.75, s * (W2 + 0.02)));                                 // viền vàng mép cầu
  });
  // trụ: 2 hàng (mỗi hàng 2 cột + xà mũ), mố cầu 2 đầu
  [-1, 1].forEach((k) => {
    [-1, 1].forEach((s) => g.add(cyl(0.7, height - 2.3 + 1, MAT.dark, k * pierX, -2.3 - (height - 2.3 + 1) / 2, s * halfW * 0.55, { seg: 12 })));
    g.add(box(1.8, 0.8, W2 * 1.7, MAT.dark, k * pierX, -2.6, 0));
    g.add(box(14, height + 1, W2 * 2, MAT.concrete, k * (span + 1), -(height + 1) / 2, 0));        // mố cầu (che cả chỗ mặt đất dốc lên dốc cầu)
  });
  if (lampMat) [-1, 1].forEach((k) => {
    g.add(cyl(0.1, 7, MAT.pole, k * span * 0.5, 3.5, k * (W2 - 0.2), { seg: 8 }));
    g.add(box(0.12, 0.12, 2.2, MAT.pole, k * span * 0.5, 6.95, k * (W2 - 1.3)));
    g.add(box(0.8, 0.18, 0.5, lampMat, k * span * 0.5, 6.8, k * (W2 - 2.3)));
  });
  mergeStatic(g);
  // biển tên trên lan can 2 bên (nhìn thấy từ đường bên dưới)
  [-1, 1].forEach((s) => {
    const b = sign(name, 7, 0.9, { w: 768, h: 99, bg: "#1565c0", color: "#ffffff", font: "bold 60px Segoe UI, sans-serif" });
    b.position.set(0, -0.6, s * (W2 + 0.09)); b.rotation.y = s > 0 ? 0 : Math.PI;
    g.add(b);
  });
  return g;
}

// ---------- Xe chạy trên đường ngang (trang trí) ----------
export function createCrossTraffic({ scene, items, make, speed = 13, range = 900 }) {
  const lines = [], cars = [];
  let seed = 11;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function add(points) {
    const acc = [0];
    for (let i = 1; i < points.length; i++) acc.push(acc[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
    const ln = { points, acc, len: acc[acc.length - 1], cx: points[points.length >> 1].x, cz: points[points.length >> 1].z, cars: [] };
    lines.push(ln);
  }
  // vị trí trên đường ngang ở quãng d, làn bên phải theo chiều đi (dir = ±1)
  function place(ln, d, dirn, root) {
    const P = ln.points, A = ln.acc;
    let i = 1;
    while (i < A.length - 1 && A[i] < d) i++;
    const a = P[i - 1], b = P[i], u = Math.max(0, Math.min(1, (d - A[i - 1]) / (A[i] - A[i - 1] || 1)));
    const dx = (b.x - a.x) * dirn, dz = (b.z - a.z) * dirn, l = Math.hypot(dx, dz) || 1, lane = 2;
    root.position.set(a.x + (b.x - a.x) * u - dz / l * lane, a.y + (b.y - a.y) * u + 0.1, a.z + (b.z - a.z) * u + dx / l * lane);
    root.rotation.y = Math.atan2(-dz / l, dx / l);
  }
  function update(dt, x, z) {
    for (const ln of lines) {
      const near = Math.hypot(ln.cx - x, ln.cz - z) < range;
      if (near && !ln.cars.length) for (let k = 0; k < 3; k++) {
        const v = make(items[Math.floor(R() * items.length)], scene);
        ln.cars.push({ v, root: v.parent, d: R() * ln.len, dirn: k % 2 ? -1 : 1, sp: speed * (0.8 + R() * 0.4) });
      }
      if (!near && ln.cars.length) { ln.cars.forEach((c) => scene.remove(c.root)); ln.cars = []; }
      for (const c of ln.cars) {
        c.d = (c.d + c.sp * dt) % ln.len;
        place(ln, c.dirn > 0 ? c.d : ln.len - c.d, c.dirn, c.root);
      }
    }
  }
  return { add, update, clear: () => { lines.forEach((ln) => ln.cars.forEach((c) => scene.remove(c.root))); lines.length = 0; }, lines };
}
