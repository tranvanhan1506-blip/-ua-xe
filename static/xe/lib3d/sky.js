// Bầu trời, ngày đêm và mưa (dùng chung cho mọi cảnh có createStage).
//   const sky = createSky(stage, { start: 0.3, daySeconds: 700, nightSeconds: 240 });   (bắt đầu 7 giờ sáng, ~10 phút sau trời tối)
//   mỗi khung hình: sky.update(dt, điểmNhìn (Vector3), mưa 0..1)
//   sky.warm = 0..1 (đặt từ ngoài, vd vùng đèo): nắng vàng ấm hơn, không khí hơi mờ (xa xa nhạt dần) cho có chiều sâu
//   sky.night (0 = ban ngày .. 1 = đêm hẳn), sky.rain, sky.clock() -> "08:30", sky.phase -> "day" | "dusk" | "night" | "dawn"
//   mưa truyền vào update có thể tới 5 (bão lớn): sky.rain vẫn 0..1 (mưa thường), sky.heavy 0..1 = phần bão (mưa 1 -> 5):
//   mưa dày gấp 5, hạt dài xiên theo gió, trời tối sầm, tầm nhìn còn ~250 m
//   sky.headlight(xe) -> gắn đèn pha chiếu sáng cho 1 xe (tự bật khi trời tối)
//   sky.wind = { x, z } (m/s) -> hạt mưa trôi + rơi nghiêng theo gió
// Giờ trong ngày tod: 0 = nửa đêm, 0.25 = bình minh, 0.5 = trưa, 0.75 = hoàng hôn.
// Ban ngày trôi chậm (daySeconds cho nửa ngày sáng), ban đêm nhanh hơn (nightSeconds) để bé không phải lái tối quá lâu.
// Đèn xe (MAT.headlight, MAT.taillight) sáng hơn khi trời tối; đèn đường dùng chung vật liệu sky.lampMat.
import { THREE, MAT } from "../../lib3d/core.js";

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SKY = [[0.0, 0x070b1e], [0.2, 0x141c3e], [0.25, 0xf4a07a], [0.3, 0xbfe0f0], [0.4, 0xa8d8f0], [0.62, 0xa8d8f0], [0.71, 0xf2b07a], [0.75, 0xe0705a], [0.8, 0x1b2448], [1.0, 0x070b1e]];
function skyColor(t, out) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [a, ca] = SKY[i], [b, cb] = SKY[i + 1];
    if (t >= a && t <= b) return out.set(ca).lerp(new THREE.Color(cb), (t - a) / (b - a));
  }
  return out.set(SKY[0][1]);
}

export function createSky(stage, { start = 0.3, daySeconds = 700, nightSeconds = 240, fogFar = 1300 } = {}) {
  const { scene, sun, hemi, renderer } = stage;
  let tod = start, rain = 0, heavy = 0;
  const sky = new THREE.Color(), tmp = new THREE.Color(), gray = new THREE.Color(0x6b7480);
  if (!(scene.background instanceof THREE.Color)) scene.background = new THREE.Color();
  // Sao: điểm sáng trên mặt cầu lớn, đi theo camera
  const N = 1500, sp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 2800, h = Math.abs(u) * 0.9 + 0.1;
    sp.set([Math.cos(a) * Math.sqrt(1 - h * h) * r, h * r, Math.sin(a) * Math.sqrt(1 - h * h) * r], i * 3);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf4f1de, fog: false, transparent: true, opacity: 0 }));
  scene.add(moon);
  // Mưa: các vệt nước rơi trong hộp quanh camera
  const R = 2600, RMAX = R * 5, rp = new Float32Array(RMAX * 6), BOX = [70, 34, 70];   // (RMAX: đủ hạt cho bão lớn)
  for (let i = 0; i < RMAX; i++) { const x = (Math.random() - 0.5) * BOX[0], y = Math.random() * BOX[1], z = (Math.random() - 0.5) * BOX[2]; rp.set([x, y, z, x + 0.05, y - 0.7, z], i * 6); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(rp, 3));
  const drops = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xc8d6e5, transparent: true, opacity: 0, depthWrite: false }));
  drops.frustumCulled = false;
  scene.add(drops);
  // Đèn đường dùng chung (bóng đèn tự sáng + vũng sáng trên mặt đường)
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xffd27a, emissiveIntensity: 0 });
  // vũng sáng: ảnh tròn sáng ở giữa, mờ dần ra mép (cộng sáng lên mặt đường)
  const pc = document.createElement("canvas"); pc.width = pc.height = 64;
  { const g = pc.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.5, "#7a7a7a"); gr.addColorStop(1, "#000000"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const poolMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, map: new THREE.CanvasTexture(pc), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
  const lights = [];
  let first = true, envT = 0, warmNow = 0, gNow = 0, dNow = 0, aNow = 0;
  // Ánh sáng phản chiếu môi trường (scene.environment) phải tối theo trời, không thì ban đêm mặt đất vẫn sáng
  const dimEnv = (k) => scene.traverse((o) => { if (!o.material) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if ("envMapIntensity" in m) m.envMapIntensity = k; }); });
  const api = {
    lampMat, poolMat, wind: { x: 0, z: 0 }, warm: 0,
    // tâm trạng vùng (đặt từ ngoài mỗi khung hình, 0..1): gloom = u ám (trời xám xanh tối, sương dày, nắng yếu), dream = mơ màng (trời ánh tím)
    mood: { gloom: 0, dream: 0, apoc: 0 },   // apoc: tận thế (trời đỏ cam đục khói bụi)
    get night() { return 1 - smooth(-0.08, 0.15, Math.sin((tod - 0.25) * Math.PI * 2)); },
    get rain() { return rain; },
    get heavy() { return heavy; },
    get tod() { return tod; },
    set tod(v) { tod = ((v % 1) + 1) % 1; },
    get phase() { return tod < 0.22 || tod > 0.8 ? "night" : tod < 0.32 ? "dawn" : tod > 0.68 ? "dusk" : "day"; },
    clock() { const m = Math.floor(tod * 24 * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; },
    // Đèn pha cho 1 xe: 2 luồng sáng chiếu xuống đường phía trước (chỉ dùng cho xe của bé - đỡ nặng máy)
    headlight(root, length) {
      const spot = new THREE.SpotLight(0xfff3d0, 0, 90, 0.55, 0.5, 1.2);
      spot.position.set(length / 2, 1.1, 0);
      spot.target.position.set(length / 2 + 30, 0, 0);
      root.add(spot, spot.target);
      lights.push(spot);
      return spot;
    },
    update(dt, at, rainTarget = 0) {
      const day = tod > 0.22 && tod < 0.78;
      tod = (tod + dt * (day ? 0.56 / daySeconds : 0.44 / nightSeconds)) % 1;          // ngày: 0,22 -> 0,78; đêm: phần còn lại
      const hv = Math.max(0, Math.min(1, (rainTarget - 1) / 4));
      rainTarget = Math.min(1, rainTarget);
      rain = first ? rainTarget : rain + (rainTarget - rain) * Math.min(1, dt * 0.4);
      heavy = first ? hv : heavy + (hv - heavy) * Math.min(1, dt * 0.3);
      const night = api.night, elev = Math.sin((tod - 0.25) * Math.PI * 2), az = (tod - 0.25) * Math.PI * 2;
      // màu trời + sương mù (mưa: xám và tầm nhìn ngắn)
      skyColor(tod, sky).lerp(tmp.copy(gray).multiplyScalar(1 - night * 0.8), rain * 0.75).multiplyScalar(1 - heavy * 0.5);   // bão: trời tối sầm
      scene.background.copy(sky);
      warmNow += (api.warm - warmNow) * Math.min(1, dt * 0.5);
      const wk = warmNow * (1 - night) * (1 - rain);
      sky.lerp(tmp.set(0xf6e7c4), wk * 0.08);                                           // trời ngả vàng rất nhẹ
      scene.background.copy(sky);
      gNow += (api.mood.gloom - gNow) * Math.min(1, dt * 0.6); dNow += (api.mood.dream - dNow) * Math.min(1, dt * 0.6);
      aNow = first ? (api.mood.apoc || 0) : aNow + ((api.mood.apoc || 0) - aNow) * Math.min(1, dt * 0.6);
      sky.lerp(tmp.set(0x4a5248).multiplyScalar(1 - night * 0.7), gNow * 0.78).lerp(tmp.set(0xd6c2ec).multiplyScalar(1 - night * 0.75), dNow * 0.45);
      sky.lerp(tmp.set(0xb0562c).multiplyScalar(1 - night * 0.72), aNow * 0.85);                                   // tận thế: trời đỏ cam
      scene.background.copy(sky);
      if (scene.fog) { scene.fog.color.copy(sky); scene.fog.far = fogFar * (1 - rain * 0.62) * (1 - night * 0.35) * (1 - wk * 0.05) * (1 - heavy * 0.45) * (1 - gNow * 0.68) * (1 - aNow * 0.4); scene.fog.near = scene.fog.far * (0.35 - wk * 0.08 - heavy * 0.2 - gNow * 0.3); }
      // mặt trời / mặt trăng
      const moonUp = elev < 0;
      const dir = moonUp ? [-Math.cos(az), -elev, 0.4] : [Math.cos(az), elev, 0.4];
      stage.sunOffset.set(dir[0] * 120, Math.max(0.15, dir[1]) * 140 + 20, dir[2] * 120);
      sun.intensity = moonUp ? 0.35 * (1 - rain * 0.5) : 2.1 * smooth(-0.02, 0.2, elev) * (1 - rain * 0.55) * (1 - heavy * 0.4) + 0.05;
      sun.color.set(moonUp ? 0x9db4ff : 0xfff4e0).lerp(tmp.set(0xffa060), moonUp ? 0 : 1 - smooth(0.05, 0.35, elev));
      if (!moonUp) { sun.color.lerp(tmp.set(0xffd48a), wk * 0.45); sun.intensity *= 1 + wk * 0.15; }   // nắng ấm vùng đèo
      sun.intensity *= (1 - gNow * 0.6) * (1 - aNow * 0.3); sun.color.lerp(tmp.set(0xff7a3a), aNow * 0.7); sun.color.lerp(tmp.set(0xb8c4b0), gNow * 0.6).lerp(tmp.set(0xffd8f4), dNow * 0.35);   // u ám: nắng nhợt yếu · mơ màng: nắng hồng tím
      if (hemi) { hemi.intensity = 0.12 + 0.5 * (1 - night) * (1 - rain * 0.3) * (1 - heavy * 0.35); hemi.color.set(0xffffff).lerp(tmp.set(0x3a4a7a), night).lerp(tmp.set(0xc0703e), aNow * 0.6); }
      renderer.toneMappingExposure = (1 - night * 0.15) * (1 - heavy * 0.3);
      if (first || (envT -= dt) < 0) { envT = 0.5; dimEnv(Math.max(0.08, 1 - night * 0.92) * (1 - rain * 0.35) * (1 - heavy * 0.5)); }
      first = false;
      // sao, trăng
      stars.position.copy(at);
      stars.material.opacity = night * (1 - rain);
      moon.material.opacity = (moonUp ? smooth(0, 0.2, -elev) : 0) * (1 - rain);
      moon.position.set(at.x - Math.cos(az) * 2200, at.y + Math.max(-elev, 0.05) * 2000, at.z + 600);
      // đèn xe, đèn đường
      MAT.headlight.emissiveIntensity = 0.9 + night * 3;
      MAT.taillight.emissiveIntensity = 0.6 + night * 2.2;
      lampMat.emissiveIntensity = night * 3.5;
      poolMat.opacity = night * 0.55;
      lights.forEach((l) => { l.intensity = (night > 0.15 || rain > 0.5 ? 1 : 0) * (150 + night * 900); });
      // mưa rơi quanh camera
      drops.visible = rain > 0.03;
      if (drops.visible) {
        // bão: dày gấp 5 (vẽ thêm hạt), hạt dài hơn, rơi nhanh hơn, xiên theo gió nhiều hơn
        const n = Math.round(R * (1 + 4 * heavy)), len = 0.7 + 1.3 * heavy, slant = 0.027 * (1 + 2 * heavy);
        rg.setDrawRange(0, n * 2);
        drops.material.opacity = rain * 0.55 + heavy * 0.2;
        drops.material.color.setHex(0xc8d6e5).multiplyScalar(1 - heavy * 0.35 - night * 0.3);   // bão / đêm: hạt mưa xám đi, không trắng gắt
        const p = rg.attributes.position.array, fall = dt * (26 + 14 * heavy), wx = api.wind.x, wz = api.wind.z;
        for (let i = 0; i < n; i++) {
          const k = i * 6;
          p[k + 1] -= fall;
          p[k] += wx * dt; p[k + 2] += wz * dt;                                         // trôi theo gió, vệt mưa nghiêng
          if (p[k] > BOX[0] / 2) p[k] -= BOX[0]; else if (p[k] < -BOX[0] / 2) p[k] += BOX[0];
          if (p[k + 2] > BOX[2] / 2) p[k + 2] -= BOX[2]; else if (p[k + 2] < -BOX[2] / 2) p[k + 2] += BOX[2];
          if (p[k + 1] < 0) { p[k] = (Math.random() - 0.5) * BOX[0]; p[k + 2] = (Math.random() - 0.5) * BOX[2]; p[k + 1] = BOX[1]; }
          p[k + 3] = p[k] + 0.05 + wx * slant; p[k + 4] = p[k + 1] - len; p[k + 5] = p[k + 2] + wz * slant;
        }
        rg.attributes.position.needsUpdate = true;
        drops.position.set(at.x, at.y - 6, at.z);
      }
    },
  };
  return api;
}
