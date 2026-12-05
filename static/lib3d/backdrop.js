// Dãy núi tuyết xa làm phông nền chân trời (kiểu ảnh thung lũng núi Alps): 1 vòng núi đi theo máy quay, luôn ở xa,
// màu vẽ sẵn theo độ cao (chân núi lẫn vào sương, sườn đá xám xanh, đỉnh tuyết trắng) -> không cần đèn, không bị sương che.
// Rất nhẹ: 1 lệnh vẽ, ~2 nghìn tam giác, vẽ trước mọi thứ (mặt đất / cây vẽ đè lên chỗ thấp hơn).
//   const back = createBackdrop(scene, { radius: 2400, haze: 0xd2dde4, seed: 3 });
//   mỗi khung hình: back.update(camera)  ·  back.setHaze(màu) khi đổi màu sương (ngày / đêm)
import { THREE } from "./core.js";
import { makeNoise } from "./terrain.js";

export function createBackdrop(scene, { radius = 2400, haze = 0xd2dde4, rock = 0x7d8a99, snow = 0xf4f7fa, seed = 3, cols = 360, low = 120, high = 430 } = {}) {
  const N = makeNoise(seed);
  // mỗi cột: chân (dưới chân trời), sườn, gờ tuyết, đỉnh; độ cao đỉnh theo nhiễu răng cưa -> các đỉnh nhọn nối nhau
  const ROWS = [[-0.25, "haze"], [0.45, "rock"], [0.78, "snow"], [1, "snow"]];
  const pos = [], col = [], idx = [], hz = new THREE.Color(haze), rk = new THREE.Color(rock), sn = new THREE.Color(snow), c = new THREE.Color();
  const peak = [];
  for (let i = 0; i <= cols; i++) {
    const a = (i / cols) * Math.PI * 2, u = Math.cos(a) * 3, v = Math.sin(a) * 3;
    peak.push(low + (high - low) * Math.pow(N.ridged(u + 7, v - 2, 5), 1.6) * (0.7 + 0.3 * N.fbm(u * 0.5, v * 0.5)));
  }
  for (let i = 0; i <= cols; i++) {
    const a = (i / cols) * Math.PI * 2, h = peak[i], snowy = THREE.MathUtils.smoothstep(h, low + 60, high * 0.8);
    ROWS.forEach(([k, kind]) => {
      // xa hơn một chút ở hàng thấp cho có lớp; tuyết chỉ trên núi đủ cao, mép tuyết lởm chởm theo nhiễu
      const r = radius * (1 + (1 - k) * 0.04), y = k * h;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      if (kind === "haze") c.copy(hz);
      else if (kind === "rock") c.copy(rk).lerp(hz, 0.45);
      else c.copy(rk).lerp(sn, snowy * (k === 1 ? 1 : 0.55 + 0.4 * N.n2(i * 0.37, 1))).lerp(hz, 0.18);
      col.push(c.r, c.g, c.b);
    });
  }
  const R = ROWS.length;
  for (let i = 0; i < cols; i++) for (let k = 0; k < R - 1; k++) {
    const a = i * R + k, b = (i + 1) * R + k;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;                                                 // vẽ ngay sau nền trời
  mesh.frustumCulled = false;
  scene.add(mesh);
  const base = hz.clone();
  return {
    mesh, radius,
    update(camera) { mesh.position.set(camera.position.x, Math.min(0, camera.position.y - 60), camera.position.z); },
    // đổi màu sương: nhân cả vòng núi theo tỉ lệ màu mới / màu cũ (ngày -> đêm tối dần)
    setHaze(color) { const k = new THREE.Color(color); mat.color.setRGB(k.r / base.r, k.g / base.g, k.b / base.b); },
  };
}
