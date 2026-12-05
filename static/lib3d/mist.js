// Thư viện sương mù thung lũng (vùng đèo): các dải sương mỏng trắng sữa nằm thấp trong thung lũng, trôi chậm theo gió
//   -> nhìn từ đường đèo xuống thấy các lớp núi xa mờ dần, có chiều sâu.
//   const mist = createValleyMist(scene);
//   mỗi khung hình: mist.update(dt, xe (Vector3), land.massifInfo, độ sáng 0..1 (ban đêm tối đi), gió { x, z })
//   createMist({ heightAt, size, density }) -> sương bám đất (xem cuối file)
//   land.massifInfo(x, z) -> null hoặc { w: mức núi 0..1, u: < 0 là phía thung lũng, h: độ cao mặt đất }
import { THREE } from "./core.js";
import { groundNoise } from "./terrain.js";

export function createValleyMist(scene, { count = 18, range = 900 } = {}) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(0.5, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const puffs = [];
  for (let i = 0; i < count; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xf4f2ec, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false;
    scene.add(m);
    puffs.push({ m, alive: false, op: 0, max: 0 });
  }
  // Tìm chỗ đặt 1 dải sương: điểm ngẫu nhiên quanh xe, nằm phía thung lũng (u < -60) của vùng đèo
  function spawn(p, at, info) {
    for (let t = 0; t < 6; t++) {
      const a = Math.random() * Math.PI * 2, r = 250 + Math.random() * (range - 250);
      const x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, q = info(x, z);
      if (!q || q.w < 0.5 || q.u > -60) continue;
      const w = 160 + Math.random() * 200;
      p.m.position.set(x, q.h + 10 + Math.random() * 25, z);
      p.m.scale.set(w, w * (0.18 + Math.random() * 0.1), 1);
      p.alive = true; p.op = 0; p.max = 0.12 + Math.random() * 0.14;
      p.m.visible = true;
      return;
    }
  }
  function update(dt, at, info, light = 1, wind = { x: 0, z: 0 }) {
    const here = info(at.x, at.z), want = here ? here.w : 0;   // chỉ có sương khi đang ở vùng đèo
    let k = 0;
    for (const p of puffs) {
      if (!p.alive) { if (want > 0.3 && k++ < 2) spawn(p, at, info); continue; }   // (mỗi khung hình dựng tối đa 2 dải)
      p.m.position.x += (wind.x * 0.3 + 0.6) * dt; p.m.position.z += wind.z * 0.3 * dt;
      const far = Math.hypot(p.m.position.x - at.x, p.m.position.z - at.z) > range + 200;
      p.op += ((far || want < 0.3 ? 0 : p.max * want) - p.op) * Math.min(1, dt * 0.4);   // hiện / tan dần
      if ((far || want < 0.3) && p.op < 0.01) { p.alive = false; p.m.visible = false; }
      p.m.material.opacity = p.op;
      p.m.material.color.setScalar(0.25 + 0.7 * light);
    }
  }
  return { update };
}

// ---------- Sương bám đất (rừng huyền bí) ----------
// Vài lớp sương mỏng trải theo mặt đất ở các độ cao khác nhau, trôi chậm, lốm đốm dày thưa
//   -> thân cây chìm dần vào sương, cảnh có chiều sâu (bớt cảm giác phẳng).
//   const mist = createMist({ heightAt: land.heightAt, size, density: (x, z) => 0..1 });   // density: chỗ nào có sương (vd vùng rừng)
//   scene.add(mist.group);  mỗi khung hình: mist.update(t, camera)
//   tuỳ chọn: layers (độ cao các lớp, m), step (ô lưới, m), tile (ô gom, m), color, opacity
// Chỉ dựng lưới ở chỗ có sương (gom thành 1 lần vẽ); lớp nào quá gần máy quay thì mờ đi (không thấy mặt phẳng).
export function createMist({
  heightAt, size, density: dens0, layers = [1.4, 4.2, 9], step = 10, tile = 200,
  color = 0xdfe6e4, opacity = 0.62, edge = 120,
} = {}) {
  const half = size / 2, n = Math.max(1, Math.round(tile / step)), P = [], A = [], L = [], I = [];
  // edge (m): sương mỏng dần về 0 sát mép khung size (không thì lưới sương dừng đột ngột ở ±size/2 -> vạch thẳng dài)
  const ss = (e) => { const t = Math.min(1, Math.max(0, e / edge)); return t * t * (3 - 2 * t); };
  const density = edge > 0 ? (x, z) => { const k = ss(half - Math.max(Math.abs(x), Math.abs(z))); return k > 0 ? dens0(x, z) * k : 0; } : dens0;
  step = tile / n;                                        // ô lưới chia khít ô gom (không thì mép 2 ô chồng nhau -> vạch sương sáng)
  for (let tx = -half; tx < half; tx += tile) for (let tz = -half; tz < half; tz += tile) {
    // ô này có sương không: thử ĐỦ mọi đỉnh lưới (trước thử thưa 9 điểm -> đám sương nhỏ lọt giữa các điểm thử bị bỏ cả ô,
    // sương ô bên cạnh dừng đột ngột ở mép ô -> vạch sương thẳng)
    const dens = [];
    let any = 0;
    for (let k = 0; k <= n; k++) for (let i = 0; i <= n; i++) { const d = density(tx + i * step, tz + k * step); dens.push(d); if (d > 0.005) any = 1; }
    if (!any) continue;
    const hs = [];
    for (let k = 0; k <= n; k++) for (let i = 0; i <= n; i++) hs.push(heightAt(tx + i * step, tz + k * step));
    layers.forEach((h, li) => {
      const base = P.length / 3;
      for (let k = 0, j = 0; k <= n; k++) for (let i = 0; i <= n; i++, j++) {
        P.push(tx + i * step, hs[j] + h, tz + k * step); A.push(dens[j]); L.push(li / Math.max(1, layers.length - 1));
      }
      for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
        const a = base + k * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
        if (dens[k * (n + 1) + i] + dens[k * (n + 1) + i + 1] + dens[(k + 1) * (n + 1) + i] + dens[(k + 1) * (n + 1) + i + 1] < 0.02) continue;   // ô trống: bỏ
        I.push(a, c, b, b, c, d);
      }
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("dens", new THREE.Float32BufferAttribute(A, 1));
  geo.setAttribute("layer", new THREE.Float32BufferAttribute(L, 1));
  geo.setIndex(I);
  geo.computeBoundingSphere();
  const U = { noiseMap: { value: groundNoise() }, uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uCam: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float dens, layer;
varying float vD, vL; varying vec3 vW;
void main() { vD = dens; vL = layer; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D noiseMap; uniform float uTime, uOpacity; uniform vec3 uColor, uCam;
varying float vD, vL; varying vec3 vW;
void main() {
  // 2 lớp nhiễu trôi ngược chiều nhau -> sương cuộn chậm; lớp cao thưa hơn
  vec2 p = vW.xz + vL * 37.0;
  float a = texture2D(noiseMap, p / 140.0 + vec2(uTime * 0.004, uTime * 0.0015)).r;
  float b = texture2D(noiseMap, p / 47.0 - vec2(uTime * 0.006, -uTime * 0.003)).g;
  float m = smoothstep(0.28, 0.78, a * 0.65 + b * 0.35 + 0.1 - vL * 0.14);
  float near = smoothstep(4.0, 22.0, distance(vW, uCam));   // sát máy quay thì mờ đi
  float alpha = m * vD * near * uOpacity * mix(1.0, 0.35, vL);   // dưới đặc, lên cao loãng dần
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * mix(0.92, 1.06, vL), alpha);
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 5;                                   // sau mặt đất, cây, lính
  mesh.frustumCulled = false;
  mesh.name = "mist";
  const group = new THREE.Group();
  if (I.length) group.add(mesh);
  return {
    group,
    tris: I.length / 3,
    update(t, camera) { U.uTime.value = t; if (camera) U.uCam.value.copy(camera.position); },
    // k: 1 = như thường, 0 = tắt hẳn (vd máy quay hạ sát đất: lớp sương phẳng cắt ngang thân cây thành vạch cứng)
    fade(k) { U.uOpacity.value = opacity * k; mesh.visible = k > 0.01; },
  };
}
