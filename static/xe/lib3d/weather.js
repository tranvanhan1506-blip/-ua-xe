// Thời tiết thêm cho cảnh có sky.js: gió (lá / bụi / cát / bọt nước bay theo gió), giông sét (tia sét zíc zắc nhiều nhánh có quầng sáng,
// mây sáng rực, nháy lại 1 - 2 lần, đôi khi đánh ngay phía trước xe; cả trời lóe sáng),
// lốc xoáy (phễu mây xám xoáy tròn cuốn mảnh vụn) và lốc cát nhỏ ở sa mạc.
//   const wx = createWeather({ scene });
//   wx.onLightning((dist, power) => ...)    -> mỗi lần sét đánh: khoảng cách tới điểm nhìn (m), độ mạnh 0..1 (để phát tiếng sấm)
//   wx.update(dt, { at, wind, storm, zone, ground, spawnTwister, ahead })   mỗi khung hình (ahead = [dx, dz] hướng xe: sét đôi khi đánh ngay phía trước)
//       at: điểm nhìn (Vector3); wind, storm: 0..1; zone: tên vùng (desert, coast...); ground(x, z) -> độ cao mặt đất
//       spawnTwister(kind) -> { x, z, dx, dz } chỗ xuất hiện + hướng đi (trang tự chọn chỗ xa đường) hoặc null
//   wx.windDir -> [dx, dz] hướng gió;  wx.twister -> { kind: "tornado" | "dust", x, z, r } đang có hoặc null
import { THREE } from "../../lib3d/core.js";

// Ảnh hạt tròn mờ dần ra mép (cho hạt bụi, mây lốc trông mềm, không bị vuông)
let puffTex = null;
function puff() {
  if (puffTex) return puffTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PARTICLE = { desert: [0xd9c08a, 0.35], coast: [0xf1f3f5, 0.22], mud: [0x6d5a3a, 0.3], mountain: [0x8a8f6a, 0.28] };
// Lốc: chiều cao, bán kính đáy / đỉnh, màu, cỡ hạt, tốc độ xoáy, thời gian sống (giây)
const TWISTER = {
  tornado: { h: 95, r0: 3, r1: 28, color: 0x4f535b, debris: 0x6b5a45, size: 7, spin: 2.6, life: 75, speed: 5, n: 2600, cap: 0x3d4148 },
  dust: { h: 28, r0: 1.4, r1: 8, color: 0xc9a46a, debris: 0xb08d57, size: 3.2, spin: 4, life: 40, speed: 4, n: 1200, cap: null },
};

export function createWeather({ scene }) {
  const listeners = [];
  let t = 0, windAng = Math.random() * Math.PI * 2;

  // ---------- Gió: hạt bay trong hộp quanh điểm nhìn ----------
  const WN = 420, BOX = [90, 26, 90], wp = new Float32Array(WN * 3), wv = new Float32Array(WN);
  for (let i = 0; i < WN; i++) { wp.set([(Math.random() - 0.5) * BOX[0], Math.random() * BOX[1], (Math.random() - 0.5) * BOX[2]], i * 3); wv[i] = 0.6 + Math.random() * 0.8; }
  const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.BufferAttribute(wp, 3));
  const windMat = new THREE.PointsMaterial({ color: 0x6a8f3a, size: 0.3, map: puff(), transparent: true, opacity: 0, depthWrite: false });
  const windPts = new THREE.Points(wg, windMat);
  windPts.frustumCulled = false;
  scene.add(windPts);

  // ---------- Sét: tia sét (ống mảnh nhiều khúc + nhánh) + đèn lóe sáng cả cảnh ----------
  const flash = new THREE.AmbientLight(0xdfe8ff, 0);
  scene.add(flash);
  // Tia sét: lõi trắng + quầng sáng xanh (cộng sáng) + mây sáng rực ở đỉnh tia + đèn tại chỗ chiếu xuống mặt đất
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, fog: false, transparent: true, opacity: 1 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x4fa3ff, fog: false, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const cloudMat = new THREE.SpriteMaterial({ map: puff(), color: 0x9fd0ff, fog: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const cloudGlow = new THREE.Sprite(cloudMat);
  cloudGlow.visible = false;
  scene.add(cloudGlow);
  const boltLight = new THREE.PointLight(0xb8d6ff, 0, 900, 1);
  scene.add(boltLight);
  let bolt = null, flashT = 9, nextStrike = 4, power = 0, restrikes = 0, reT = 0;
  // đường gấp khúc từ trên xuống; (ddx, ddz): mỗi bước dạt thêm sang ngang (nhánh sét toả xiên ra 2 bên)
  function jagged(x, y, z, yEnd, step, spread, ddx = 0, ddz = 0) {
    const pts = [new THREE.Vector3(x, y, z)];
    for (let yy = y - step; yy > yEnd; yy -= step) { x += (Math.random() - 0.5) * spread + ddx; z += (Math.random() - 0.5) * spread + ddz; pts.push(new THREE.Vector3(x, yy, z)); }
    pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * spread * 0.5, yEnd, z + (Math.random() - 0.5) * spread * 0.5));
    return pts;
  }
  // 1 nhánh sét: lõi + quầng; nhánh lớn tự rẽ thêm nhánh con (depth)
  function addBranch(pts, r, depth) {
    const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0), seg = pts.length * 3;
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, 4), boltMat));
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r * 3, 5), glowMat));
    if (!depth) return;
    const n = depth > 1 ? 4 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
    for (let b = 0; b < n; b++) {
      const from = pts[1 + Math.floor(Math.random() * Math.max(1, pts.length * 0.75 - 1))];
      const len = (depth > 1 ? 30 : 14) + Math.random() * (depth > 1 ? 45 : 18);
      const a = Math.random() * Math.PI * 2, out = depth > 1 ? 5 + Math.random() * 5 : 3 + Math.random() * 3;
      addBranch(jagged(from.x, from.y, from.z, from.y - len, depth > 1 ? 6 : 4, depth > 1 ? 10 : 7, Math.cos(a) * out, Math.sin(a) * out), r * 0.5, depth - 1);
    }
  }
  // near: đánh gần ngay phía trước xe (ahead = hướng xe) - sấm nổ to, gần như cùng lúc
  function strike(at, ground, near = false, ahead = null) {
    let ang = Math.random() * Math.PI * 2, dist = 140 + Math.random() * 560;
    if (near && ahead) { ang = Math.atan2(ahead[1], ahead[0]) + (Math.random() - 0.5) * 1.6; dist = 80 + Math.random() * 120; }
    const x = at.x + Math.cos(ang) * dist, z = at.z + Math.sin(ang) * dist, gy = ground ? ground(x, z) : at.y - 2, top = gy + 210;
    if (bolt) { scene.remove(bolt); bolt.traverse((o) => o.geometry && o.geometry.dispose()); }
    bolt = new THREE.Group();
    addBranch(jagged(x, top, z, gy, 9, 16), 0.9, 2);
    scene.add(bolt);
    cloudGlow.position.set(x, top + 5, z); cloudGlow.scale.setScalar(260 + Math.random() * 120); cloudGlow.visible = true;
    boltLight.position.set(x, gy + 45, z);
    flashT = 0;
    power = Math.max(0.2, 1 - dist / 800);
    restrikes = Math.random() < 0.55 ? 1 + Math.floor(Math.random() * 2) : 0;   // sét hay nháy lại 1 - 2 lần theo cùng đường
    reT = 0.25 + Math.random() * 0.3;
    listeners.forEach((fn) => fn(dist, power));
  }
  // độ sáng lóe theo thời gian sau khi sét đánh: lóe - tắt - lóe lại - tắt dần
  const flashAt = (k) => (k < 0.06 ? 1 : k < 0.12 ? 0.25 : k < 0.2 ? 0.85 : Math.max(0, 0.85 - (k - 0.2) * 3));

  // ---------- Lốc xoáy / lốc cát: các hạt xếp theo hình phễu, quay quanh trục ----------
  let tw = null, twCool = 20;
  function makeTwister(kind, at) {
    const C = TWISTER[kind], N = C.n, D = 300;
    const g = new THREE.Group();
    const P = new Float32Array(N * 3), H = new Float32Array(N), A = new Float32Array(N), J = new Float32Array(N);
    for (let i = 0; i < N; i++) { H[i] = Math.pow(Math.random(), 0.8); A[i] = Math.random() * Math.PI * 2; J[i] = 0.75 + Math.random() * 0.5; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
    const mat = new THREE.PointsMaterial({ color: C.color, size: C.size, map: puff(), transparent: true, opacity: 0, depthWrite: false });
    const funnel = new THREE.Points(geo, mat); funnel.frustumCulled = false; g.add(funnel);
    // mây đen vần vũ trên đỉnh phễu (lốc xoáy)
    let cap = null;
    if (C.cap) {
      const CN = 700, CP = new Float32Array(CN * 3);
      for (let i = 0; i < CN; i++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * C.r1 * 3; CP.set([Math.cos(a) * r, C.h + (Math.random() - 0.3) * 10, Math.sin(a) * r], i * 3); }
      const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.BufferAttribute(CP, 3));
      cap = new THREE.Points(cg, new THREE.PointsMaterial({ color: C.cap, size: 22, map: puff(), transparent: true, opacity: 0, depthWrite: false }));
      cap.frustumCulled = false; g.add(cap);
    }
    // mảnh vụn + bụi cuộn quanh chân lốc
    const DP = new Float32Array(D * 3), DA = new Float32Array(D), DR = new Float32Array(D), DH = new Float32Array(D);
    for (let i = 0; i < D; i++) { DA[i] = Math.random() * Math.PI * 2; DR[i] = C.r0 * 2 + Math.random() * C.r1 * 0.6; DH[i] = Math.random() * C.h * 0.18; }
    const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute("position", new THREE.BufferAttribute(DP, 3));
    const dmat = new THREE.PointsMaterial({ color: C.debris, size: C.size * 0.6, map: puff(), transparent: true, opacity: 0, depthWrite: false });
    const debris = new THREE.Points(dgeo, dmat); debris.frustumCulled = false; g.add(debris);
    g.position.set(at.x, at.y, at.z);
    scene.add(g);
    return { kind, C, g, geo, mat, dgeo, dmat, cap, H, A, J, DA, DR, DH, N, D, age: 0, dx: at.dx, dz: at.dz, get x() { return g.position.x; }, get z() { return g.position.z; }, r: C.r1 };
  }
  function updateTwister(dt, ground) {
    const w = tw, C = w.C;
    w.age += dt;
    const fade = smooth(0, 4, w.age) * (1 - smooth(C.life - 6, C.life, w.age));
    w.mat.opacity = 0.8 * fade; w.dmat.opacity = 0.75 * fade;
    if (w.cap) { w.cap.material.opacity = 0.85 * fade; w.cap.rotation.y += dt * 0.25; }
    w.g.position.x += w.dx * C.speed * dt; w.g.position.z += w.dz * C.speed * dt;
    if (ground) w.g.position.y = ground(w.g.position.x, w.g.position.z);
    const P = w.geo.attributes.position.array, sway = Math.sin(t * 0.5) * C.h * 0.06;
    for (let i = 0; i < w.N; i++) {
      const h = w.H[i], r = (C.r0 + (C.r1 - C.r0) * h * h) * w.J[i];
      w.A[i] += dt * C.spin * (1.6 - h);
      P[i * 3] = Math.cos(w.A[i]) * r + sway * h * h; P[i * 3 + 1] = h * C.h; P[i * 3 + 2] = Math.sin(w.A[i]) * r;
    }
    w.geo.attributes.position.needsUpdate = true;
    const DP = w.dgeo.attributes.position.array;
    for (let i = 0; i < w.D; i++) {
      w.DA[i] += dt * C.spin * 1.4;
      w.DH[i] = (w.DH[i] + dt * C.h * 0.05) % (C.h * 0.2);
      DP[i * 3] = Math.cos(w.DA[i]) * w.DR[i]; DP[i * 3 + 1] = w.DH[i]; DP[i * 3 + 2] = Math.sin(w.DA[i]) * w.DR[i];
    }
    w.dgeo.attributes.position.needsUpdate = true;
    if (w.age > C.life) { scene.remove(w.g); w.g.traverse((o) => o.geometry && o.geometry.dispose()); tw = null; }
  }

  const api = {
    windDir: [1, 0],
    get twister() { return tw ? { kind: tw.kind, x: tw.x, z: tw.z, r: tw.r } : null; },
    onLightning: (fn) => listeners.push(fn),
    update(dt, { at, wind = 0, storm = 0, zone = "", ground = null, spawnTwister = null, ahead = null }) {
      t += dt;
      windAng += Math.sin(t * 0.05) * dt * 0.05;
      const dx = Math.cos(windAng), dz = Math.sin(windAng);
      api.windDir = [dx, dz];
      // hạt bay theo gió
      const [col, size] = PARTICLE[zone] || [0x6a8f3a, 0.3];
      windMat.color.setHex(col); windMat.size = size;
      windMat.opacity = smooth(0.25, 0.6, wind) * 0.85;
      windPts.visible = windMat.opacity > 0.01;
      if (windPts.visible) {
        const p = wg.attributes.position.array, v = wind * 22;
        for (let i = 0; i < WN; i++) {
          const k = i * 3, s = v * wv[i] * dt;
          p[k] += dx * s; p[k + 2] += dz * s;
          p[k + 1] += Math.sin(t * 3 + i) * dt * 1.5 - dt * (zone === "desert" ? 0.2 : 0.6);
          if (p[k] > BOX[0] / 2) p[k] -= BOX[0]; else if (p[k] < -BOX[0] / 2) p[k] += BOX[0];
          if (p[k + 2] > BOX[2] / 2) p[k + 2] -= BOX[2]; else if (p[k + 2] < -BOX[2] / 2) p[k + 2] += BOX[2];
          if (p[k + 1] < 0) p[k + 1] += BOX[1]; else if (p[k + 1] > BOX[1]) p[k + 1] -= BOX[1];
        }
        wg.attributes.position.needsUpdate = true;
        windPts.position.set(at.x, at.y - 4, at.z);
      }
      // giông: sét đánh ngẫu nhiên, càng giông to càng dày
      //   (giông to: 1/4 số lần đánh gần ngay phía trước xe)
      if (storm > 0.45 && (nextStrike -= dt) <= 0) { strike(at, ground, storm > 0.7 && Math.random() < 0.25, ahead); nextStrike = (3 + Math.random() * 8) / Math.max(0.5, storm); }
      if (restrikes && (reT -= dt) <= 0) { restrikes--; flashT = 0; reT = 0.2 + Math.random() * 0.35; }   // nháy lại
      flashT += dt;
      const f = flashAt(flashT);
      flash.intensity = f * (2.6 + 2.4 * power);
      boltLight.intensity = f * 900 * power;
      cloudMat.opacity = f * 0.85;
      cloudGlow.visible = f > 0.02;
      if (bolt) { bolt.visible = f > 0.15; boltMat.opacity = Math.min(1, f * 1.3); glowMat.opacity = Math.min(0.42, f * 0.5); }
      // lốc xoáy (giông) / lốc cát (sa mạc có gió)
      twCool -= dt;
      if (!tw && twCool <= 0 && spawnTwister) {
        const kind = storm > 0.6 && ["meadow", "country", "highway"].includes(zone) ? "tornado" : zone === "desert" && wind > 0.35 ? "dust" : null;
        const at2 = kind && spawnTwister(kind);
        if (at2) { tw = makeTwister(kind, at2); twCool = kind === "tornado" ? 120 : 70; }
        else twCool = 5;
      }
      if (tw) updateTwister(dt, ground);
    },
  };
  return api;
}
