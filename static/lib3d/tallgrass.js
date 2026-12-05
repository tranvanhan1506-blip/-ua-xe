// Cỏ cao thảo nguyên: bụi cỏ 9 lá cong (gốc xanh sẫm, ngọn vàng nhạt), vẽ hàng loạt (InstancedMesh) theo ô, gió lay ngọn trên card đồ hoạ.
// Ô xa máy quay quá `far` m thì không vẽ -> rải dày cả vùng rộng vẫn nhẹ.
//   import { tallGrass } from "./lib3d/tallgrass.js";
//   const tg = tallGrass({ heightAt, area: [x0, x1, z0, z1], density: (x, z) => 0..1, perM2: 0.8, queue });
//   scene.add(tg.group); mỗi khung hình: tg.update(t, camera) · bóng vẽ sẵn: gs.apply(tg.material)
// density: tỉ lệ giữ lại tại (x, z) (0 = trơ, 1 = dày nhất perM2 bụi / m²); height: cao bụi [thấp, cao] (m)
// colors: [gốc, giữa, ngọn] màu tuyến tính (GRASS_GREEN mặc định, GRASS_DEAD: cỏ chết khô xám) · blades: số lá mỗi bụi
import { THREE } from "./core.js";
import { rng } from "./nature.js";

export const GRASS_GREEN = [[0.13, 0.22, 0.05], [0.3, 0.44, 0.1], [0.5, 0.56, 0.2]], GRASS_DEAD = [[0.12, 0.1, 0.06], [0.3, 0.26, 0.15], [0.46, 0.41, 0.27]];   // gốc, giữa, ngọn (màu tuyến tính)
function clumpGeometry(R, blades = 9, colors = GRASS_GREEN) {
  const pos = [], col = [], idx = [];
  const [base, mid, tip] = colors.map((c) => new THREE.Color(...c));
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + R() * 0.6, h = 0.75 + R() * 0.35, lean = 0.15 + R() * 0.4, w = 0.055 + R() * 0.03, r0 = R() * 0.25;
    const ca = Math.cos(a), sa = Math.sin(a), o = pos.length / 3;
    for (const [t, ww, c] of [[0, w, base], [0.5, w * 0.75, mid], [1, 0, tip]]) {
      const out = r0 + lean * h * Math.pow(t, 1.6), y = h * t * (1 - 0.15 * lean * t);
      const px = ca * out, pz = sa * out, nx = -sa * ww, nz = ca * ww;                  // ngang lá vuông góc hướng ngả
      if (ww > 0) { pos.push(px + nx, y, pz + nz, px - nx, y, pz - nz); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
      else { pos.push(px, y, pz); col.push(c.r, c.g, c.b); }
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));   // pháp tuyến hướng lên: sáng đều như thảm cỏ
  g.setIndex(idx);
  return g;
}

// BỘ CỎ dùng chung (map khác tự rải InstancedMesh): { geo, material, uTime } - mỗi khung uTime.value += dt (gió)
//   import { grassKit } from "./lib3d/tallgrass.js";  const K = grassKit({ seed, blades, colors });  new THREE.InstancedMesh(K.geo, K.material, n)
export function grassKit({ seed = 23, blades = 9, colors = GRASS_GREEN, R = rng(seed) } = {}) {
  const geo = clumpGeometry(R, blades, colors);
  const uTime = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = "uniform float uTime;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
vec4 gw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float sw = sin(uTime * 1.6 + gw.x * 0.21 + gw.z * 0.13) * 0.6 + sin(uTime * 2.7 + gw.x * 0.5) * 0.25;
transformed.xz += vec2(0.8, 0.45) * sw * 0.16 * position.y * position.y;`);
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);");   // mặt sau lá: không lật pháp tuyến xuống (tối thui)
  };
  material.customProgramCacheKey = () => "tallgrass";   // (màu nằm ở lưới đỉnh: nhiều bãi cỏ khác màu vẫn chung 1 chương trình vẽ)
  return { geo, material, uTime };
}

export function tallGrass({ heightAt, area, density = () => 1, perM2 = 0.8, tile = 40, far = 170, height = [0.7, 1.4], seed = 23, queue = null, colors = GRASS_GREEN, blades = 9 } = {}) {
  const R = rng(seed), group = new THREE.Group(), tiles = [];
  const { geo, material, uTime } = grassKit({ R, blades, colors });
  const [x0, x1, z0, z1] = area;
  const build = (tx, tz) => {
    const n = Math.round(tile * tile * perM2), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    const list = [];
    for (let i = 0; i < n; i++) {
      const x = tx + R() * tile, z = tz + R() * tile;
      if (R() > density(x, z)) continue;
      list.push([x, z]);
    }
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach(([x, z], i) => {
      const k = height[0] + R() * (height[1] - height[0]);
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      im.setMatrixAt(i, m4.compose(p.set(x, heightAt(x, z) - 0.05, z), q, s.set(k * (0.8 + R() * 0.4), k, k * (0.8 + R() * 0.4))));
      const dry = R();                                                                     // vạt xanh / vạt ngả vàng
      im.setColorAt(i, c.setRGB(0.9 + dry * 0.3, 1 + dry * 0.05, 0.8 - dry * 0.15));
    });
    im.userData.n = list.length;
    im.computeBoundingSphere();
    im.userData.noCast = true; im.castShadow = false; im.receiveShadow = false;
    im.userData.c = [tx + tile / 2, tz + tile / 2];
    group.add(im); tiles.push(im);
  };
  for (let tx = x0; tx < x1; tx += tile) for (let tz = z0; tz < z1; tz += tile) {
    if (queue) queue.add(() => build(tx, tz), tx + tile / 2, tz + tile / 2); else build(tx, tz);
  }
  return {
    group, material,
    get count() { return tiles.reduce((a, m) => a + m.count, 0); },
    update(t, camera) {
      uTime.value = t;
      const cx = camera.position.x, cz = camera.position.z;
      for (const m of tiles) {                                    // ô xa: thưa dần (vẽ bớt bụi - các bụi đã xáo trộn nên bớt đều), quá xa: bỏ
        const d = Math.hypot(m.userData.c[0] - cx, m.userData.c[1] - cz), lim = far + camera.position.y * 0.6;
        m.visible = d < lim;
        m.count = Math.ceil(m.userData.n * Math.max(0.25, Math.min(1, 1 - (d - 70) / (lim - 70) * 0.9)));
      }
    },
  };
}
