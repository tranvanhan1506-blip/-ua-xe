// Biển + bờ cát theo 1 đường bờ chạy dọc trục z (biển ở phía +x): mặt biển có sóng (seaside.js: màu nước theo khoảng cách tới bờ,
// xanh ngọc sát bờ -> xanh đậm ngoài khơi), dải bọt sóng xô vào bờ trong đoạn foam [z0, z1].
//   import { createCoast } from "./lib3d/coast.js";
//   const coast = createCoast({ shoreX: (z) => 1520 + 20 * Math.sin(z / 90), level: -1.5, x0: 1240, foam: [-150, 150] });
//   scene.add(coast.group); mỗi khung hình: coast.update(dt, t, camera.position)
//   coast.isSea(x, z) -> true nếu là nước (chặn đường đi; thuyền sau)
import { THREE } from "./core.js";
import { createSeaside } from "../xe/lib3d/seaside.js";

export function createCoast({ shoreX, level = -1.5, x0 = 1240, far = 3200, half = 3200, step = 25, foam = [-150, 150], foamStep = 3 } = {}) {
  const sea = createSeaside(), group = new THREE.Group();
  // mặt biển: lưới x0 .. x0 + far, z ±half; màu theo khoảng cách tới mép nước
  const nx = Math.ceil(far / step), nz = Math.ceil((2 * half) / step), pos = [], col = [], idx = [];
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) {
    const x = x0 + (i / nx) * far, z = -half + (k / nz) * 2 * half;
    pos.push(x, level, z);
    const c = sea.seaColor(x - shoreX(z)); col.push(c.r, c.g, c.b);
  }
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const a = k * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const water = new THREE.Mesh(g, sea.seaMat);
  water.name = "sea"; water.userData.noCast = true;
  group.add(water);
  // bọt sóng: dải từ 10 m trên cát (sóng xô lên) ra 28 m ngoài khơi, uv.x = khoảng cách tới mép nước, uv.y = dọc bờ
  if (foam) {
    const D = [-10, -2, 4, 12, 28], fp = [], fu = [], fi = [], n = Math.ceil((foam[1] - foam[0]) / foamStep);
    for (let k = 0; k <= n; k++) {
      const z = foam[0] + (k / n) * (foam[1] - foam[0]), sx = shoreX(z);
      for (const d of D) { fp.push(sx + d, level + 0.05, z); fu.push(d, z); }
    }
    for (let k = 0; k < n; k++) for (let j = 0; j < D.length - 1; j++) { const a = k * D.length + j, b = a + D.length; fi.push(a, b, a + 1, a + 1, b, b + 1); }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
    fg.setAttribute("uv", new THREE.Float32BufferAttribute(fu, 2));
    fg.setIndex(fi);
    const fm = new THREE.Mesh(fg, sea.foamMat);
    fm.name = "foam"; fm.renderOrder = 2; fm.userData.noCast = true;
    group.add(fm);
  }
  return {
    group, sea, level,
    isSea: (x, z) => x > shoreX(z),
    update(dt, t, at) { sea.update(dt, t, at, false); },
  };
}
