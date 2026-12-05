// Thư viện hơi thở phun ra (rồng phun lửa / phun băng, súng phun lửa..., quái vật khổng lồ phun tia nguyên tử - createBeam ở cuối file):
// hạt bay theo hướng phun, nở to dần, chạm đất thì loang ra,
// có đèn lập loè chiếu sáng xung quanh. Kiểu (style):
//   "fire"     lửa: trắng vàng -> cam -> đỏ, bốc lên, tàn thành khói đen
//   "darkfire" lửa tím: trắng hồng -> tím -> tím đen, tàn thành khói đen tím
//   "umbral"   LỬA ĐEN VIỀN TÍM (Ám Viêm - rồng Nyx): lõi đen phủ màu + lớp viền tím cộng sáng to hơn vẽ phía sau -> mép lửa ánh tím
//   "ice"      băng giá: trắng xanh -> xanh băng, hơi lạnh chìm xuống, tan thành sương trắng
//   const fire = createBreath(scene, { style: "fire", max: 700 });
//   mỗi khung hình: fire.emit(gốc (Vector3, toạ độ thế giới), hướng (Vector3 đã chuẩn hoá), dt, độ mạnh 0..1, cỡ (mét / đơn vị), mặt đất y)
//                   fire.update(dt)   (gọi cả khi đã thôi phun để hạt cháy nốt rồi tắt)
import { THREE } from "./core.js";

let spriteTex = null;
function puffTexture() {
  if (spriteTex) return spriteTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,0.75)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 40; i++) {                                          // vệt loang cho lửa không tròn trịa
    const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 18;
    g.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.1})`;
    g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.arc(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 3 + Math.random() * 6, 0, Math.PI * 2); g.fill();
  }
  spriteTex = new THREE.CanvasTexture(c);
  return spriteTex;
}

// 1 đám hạt (lửa: cộng sáng; khói: che phủ bình thường)
function particleCloud(max, additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("col", new THREE.BufferAttribute(col, 4));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: puffTexture() }, uPx: { value: 800 } },
    vertexShader: `attribute float size; attribute vec4 col; varying vec4 vCol; uniform float uPx;
      void main() { vCol = col; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uPx / max(0.1, -mv.z); }`,
    fragmentShader: `uniform sampler2D map; varying vec4 vCol;
      void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vCol.rgb, vCol.a * t.a); if (gl_FragColor.a < 0.01) discard; }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = additive ? 11 : 10;
  pts.onBeforeRender = (renderer, scene, camera) => {                   // cỡ hạt theo mét: đổi ra điểm ảnh theo góc nhìn camera
    mat.uniforms.uPx.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov ?? 50) / 2));
  };
  const P = Array.from({ length: max }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, s0: 1, s1: 1 }));
  return { pts, geo, pos, col, size, P, max, next: 0 };
}

// additive: cộng sáng (lửa, mặc định) / phủ màu (băng); màu hạt theo tuổi [tuổi 0..1, r, g, b], độ đậm, lực bốc lên (âm = chìm xuống), màu / độ đậm / lực bốc của khói, màu đèn
export const BREATH_STYLES = {
  fire: { color: [[0, 1, 0.97, 0.8], [0.15, 1, 0.75, 0.25], [0.45, 1, 0.38, 0.06], [0.8, 0.55, 0.1, 0.03], [1, 0.2, 0.05, 0.02]], alpha: 0.3, rise: 3.5,
    smoke: [0.13, 0.11, 0.1], smokeAlpha: 0.42, smokeRise: 1.2, light: 0xff7a20 },
  darkfire: { color: [[0, 1, 0.85, 1], [0.15, 0.9, 0.45, 1], [0.45, 0.6, 0.12, 0.85], [0.8, 0.3, 0.03, 0.45], [1, 0.1, 0.0, 0.15]], alpha: 0.3, rise: 3,
    smoke: [0.1, 0.05, 0.12], smokeAlpha: 0.45, smokeRise: 1, light: 0xb050ff },
  ice: { additive: false, color: [[0, 0.92, 0.98, 1], [0.2, 0.72, 0.9, 1], [0.55, 0.62, 0.84, 0.98], [1, 0.8, 0.9, 0.98]], alpha: 0.45, rise: -1.5,
    smoke: [0.85, 0.93, 1], smokeAlpha: 0.35, smokeRise: 0.25, light: 0x9fd8ff },
  umbral: { additive: false, color: [[0, 0.16, 0.03, 0.22], [0.2, 0.06, 0.0, 0.1], [0.6, 0.03, 0.0, 0.05], [1, 0.02, 0.0, 0.03]], alpha: 0.62, rise: 2.2,
    rim: [0.6, 0.12, 1.0], rimAlpha: 0.2, rimSize: 1.3, smoke: [0.06, 0.02, 0.09], smokeAlpha: 0.5, smokeRise: 1, light: 0x9030ff },
};
// Đèn chớp DÙNG CHUNG: mọi luồng lửa / tia chỉ có 1 đèn điểm thật trong cảnh (đặt ở luồng sáng nhất lúc đó).
// Mỗi đèn điểm thêm vào cảnh làm mọi điểm ảnh của cả map tính thêm 1 đèn + đổi số đèn thì mọi vật liệu dịch lại shader (khựng).
const vlights = new Set();
let realLight = null;
function sharedLight(scene, color) {
  if (!realLight) { realLight = new THREE.PointLight(0xffffff, 0, 30, 1.5); realLight.castShadow = false; }
  if (realLight.parent !== scene) scene.add(realLight);
  const v = { position: new THREE.Vector3(), color: new THREE.Color(color), distance: 30, _i: 0,
    get intensity() { return this._i; },
    set intensity(x) { this._i = x; pickLight(); },
    removeFromParent() { vlights.delete(this); pickLight(); } };
  vlights.add(v);
  return v;
}
function pickLight() {
  let best = null;
  for (const v of vlights) if (v._i > 0 && (!best || v._i > best._i)) best = v;
  if (!best) { realLight.intensity = 0; return; }
  realLight.position.copy(best.position); realLight.color.copy(best.color); realLight.distance = best.distance; realLight.intensity = best._i;
}

export function createBreath(scene, { style = "fire", max = 700 } = {}) {
  const S = BREATH_STYLES[style] ?? BREATH_STYLES.fire;
  const flame = particleCloud(max, S.additive ?? true), smoke = particleCloud(Math.floor(max / 2), false);
  const rim = S.rim ? particleCloud(max, true) : null;                    // viền cộng sáng (kiểu umbral)
  if (rim) { rim.pts.renderOrder = (flame.pts.renderOrder || 0) - 1; scene.add(rim.pts); }
  scene.add(smoke.pts, flame.pts);
  const light = sharedLight(scene, S.light);
  let carry = 0, glow = 0, ground = 0, scale = 1;
  const spawn = (cl) => { for (let k = 0; k < cl.max; k++) { const i = (cl.next + k) % cl.max; if (!cl.P[i].alive) { cl.next = i + 1; return cl.P[i]; } } return null; };

  function emit(origin, dir, dt, power = 1, s = 1, groundY = 0) {
    scale = s; ground = groundY;
    glow = Math.max(glow, power);
    carry += dt * 260 * power;
    while (carry >= 1) {
      carry -= 1;
      const p = spawn(flame);
      if (!p) break;
      const sp = 0.07 + Math.random() * 0.13, spd = (14 + Math.random() * 7) * s;   // nón phun, tốc độ hơi khác nhau
      const rx = (Math.random() - 0.5) * 2 * sp, ry = (Math.random() - 0.5) * 2 * sp, rz = (Math.random() - 0.5) * 2 * sp;
      const j = Math.random() * dt;                                     // rải đều trong khung hình -> luồng lửa liền, không thành cục
      p.alive = true; p.age = j - dt; p.life = 0.7 + Math.random() * 0.45;
      p.vx = (dir.x + rx) * spd; p.vy = (dir.y + ry) * spd; p.vz = (dir.z + rz) * spd;
      p.x = origin.x + p.vx * (j - dt); p.y = origin.y + p.vy * (j - dt); p.z = origin.z + p.vz * (j - dt);   // update() ngay sau sẽ đẩy tới đúng chỗ
      p.s0 = (0.5 + Math.random() * 0.3) * s; p.s1 = (2.2 + Math.random() * 1.3) * s;
    }
  }
  const FL = S.color;
  const flameColor = (t) => { let i = 1; while (i < FL.length - 1 && FL[i][0] < t) i++; const a = FL[i - 1], b = FL[i], k = (t - a[0]) / (b[0] - a[0] || 1); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k]; };

  function step(cl, dt, isFlame) {
    let lx = 0, ly = 0, lz = 0, ln = 0;
    for (let i = 0; i < cl.max; i++) {
      const p = cl.P[i];
      if (!p.alive) { cl.col[i * 4 + 3] = 0; cl.size[i] = 0; continue; }
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.alive = false; cl.col[i * 4 + 3] = 0; cl.size[i] = 0;
        if (isFlame && rim) { rim.col[i * 4 + 3] = 0; rim.size[i] = 0; }
        if (isFlame && Math.random() < 0.35) {                          // lửa tàn thành khói / băng tan thành sương
          const q = spawn(smoke);
          if (q) Object.assign(q, { alive: true, x: p.x, y: p.y, z: p.z, vx: p.vx * 0.15, vy: S.smokeRise * scale, vz: p.vz * 0.15, age: 0, life: 1.6 + Math.random(), s0: p.s1 * 0.8, s1: p.s1 * 2 });
        }
        continue;
      }
      const drag = Math.exp(-dt * (isFlame ? 1.3 : 0.8)), turb = (isFlame ? 9 : 2) * scale * dt;
      p.vx += (Math.random() - 0.5) * turb * 2; p.vy += (Math.random() - 0.5) * turb * 2; p.vz += (Math.random() - 0.5) * turb * 2;   // cuộn xoáy
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + (isFlame ? S.rise : S.smokeRise) * scale * dt;   // lửa nóng bốc lên, hơi băng lạnh chìm xuống
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < ground + p.s1 * 0.15) {                                 // chạm đất: loang ra 2 bên
        p.y = ground + p.s1 * 0.15;
        if (p.vy < 0) { const h = Math.hypot(p.vx, p.vz) || 1, sp = -p.vy * 0.6; p.vx += (p.vx / h) * sp; p.vz += (p.vz / h) * sp; p.vy = 0; }
      }
      cl.pos.set([p.x, p.y, p.z], i * 3);
      cl.size[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
      if (isFlame) {
        const c = flameColor(t);
        const al = Math.min(1, t * 30) * Math.pow(1 - t, 1.3);
        cl.col.set([c[0], c[1], c[2], al * S.alpha], i * 4);
        if (rim) { rim.pos.set([p.x, p.y, p.z], i * 3); rim.size[i] = cl.size[i] * S.rimSize; rim.col.set([...S.rim, al * S.rimAlpha * (1 - 0.5 * t)], i * 4); }
        if (t < 0.5) { lx += p.x; ly += p.y; lz += p.z; ln++; }
      } else cl.col.set([...S.smoke, Math.min(1, t * 5) * (1 - t) * S.smokeAlpha], i * 4);
    }
    ["position", "col", "size"].forEach((a) => (cl.geo.attributes[a].needsUpdate = true));
    if (isFlame && rim) ["position", "col", "size"].forEach((a) => (rim.geo.attributes[a].needsUpdate = true));
    return ln ? [lx / ln, ly / ln, lz / ln, ln] : null;
  }
  function update(dt) {
    const c = step(flame, dt, true);
    step(smoke, dt, false);
    glow = Math.max(0, glow - dt * 3);
    if (c) light.position.set(c[0], c[1], c[2]);
    light.intensity = (c ? Math.min(1, c[3] / 60) : 0) * (60 + 25 * Math.sin(performance.now() * 0.03) + 15 * Math.random()) * scale * scale;   // lập loè
    light.distance = 32 * scale;
  }
  function dispose() { [flame, smoke, rim].filter(Boolean).forEach((cl) => { scene.remove(cl.pts); cl.geo.dispose(); cl.pts.material.dispose(); }); light.removeFromParent(); }
  return { emit, update, dispose, light };
}

// =====================================================================
// Tia nguyên tử (quái vật khổng lồ): tia sáng thẳng bắn vụt ra từ miệng - lõi trắng chói, vầng sáng màu bao quanh, năng lượng chảy cuồn cuộn
// dọc tia; hạt sáng xoắn quanh tia; chạm đất thì nổ bung (chớp sáng, tia lửa văng, khói đen bốc lên); đèn chiếu sáng dọc tia và chỗ nổ.
//   const beam = createBeam(scene, { color: 0x6ad0ff });
//   mỗi khung hình: beam.emit(gốc, hướng (đã chuẩn hoá), dt, độ mạnh 0..1, cỡ (mét / đơn vị), mặt đất y)
//                   beam.update(dt)   (gọi cả khi đã thôi phun để tia tắt dần, hạt tắt nốt)
// =====================================================================
function beamMaterial(color, core) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: color }, uTime: { value: 0 }, uPow: { value: 0 }, uLen: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uTime, uPow, uLen; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));             // giữa tia sáng, mép tia mờ dần
        float a = pow(f, ${core ? "1.2" : "2.2"});
        float flow = 0.7 + 0.3 * sin(vUv.y * uLen * 2.5 - uTime * 38.0 + vUv.x * 12.566) * sin(vUv.y * uLen * 0.9 - uTime * 23.0);   // năng lượng chảy dọc tia
        float ends = smoothstep(0.0, 0.03, vUv.y) * (1.0 - smoothstep(0.96, 1.0, vUv.y));
        gl_FragColor = vec4(uCol * ${core ? "1.6" : "1.3"} * flow, a * uPow * ends * ${core ? "1.0" : "0.75"});
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
export function createBeam(scene, { color = 0x6ad0ff, max = 900 } = {}) {
  const col = new THREE.Color(color), white = new THREE.Color(1, 1, 1).lerp(col, 0.12);
  const geo = new THREE.CylinderGeometry(1, 0.45, 1, 28, 1, true).translate(0, 0.5, 0);   // gốc ở miệng (nhỏ hơn), dọc trục y
  const outer = new THREE.Mesh(geo, beamMaterial(col, false)), inner = new THREE.Mesh(geo, beamMaterial(white, true));
  [outer, inner].forEach((m) => { m.frustumCulled = false; m.renderOrder = 12; m.visible = false; scene.add(m); });
  const sparks = particleCloud(max, true), smoke = particleCloud(Math.floor(max / 3), false);
  scene.add(smoke.pts, sparks.pts);
  const light = sharedLight(scene, color), hitLight = sharedLight(scene, color);
  const O = new THREE.Vector3(), D = new THREE.Vector3(0, 1, 0), HIT = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), Bv = new THREE.Vector3();
  let pow = 0, want = 0, len = 0, target = 0, hit = false, scale = 1, ground = 0, time = 0, carry = 0, carryHit = 0;
  const spawn = (cl) => { for (let k = 0; k < cl.max; k++) { const i = (cl.next + k) % cl.max; if (!cl.P[i].alive) { cl.next = i + 1; return cl.P[i]; } } return null; };

  function emit(origin, dir, dt, power = 1, s = 1, groundY = 0) {
    O.copy(origin); D.copy(dir); scale = s; ground = groundY; want = Math.max(want, power);
    const maxL = 70 * s, toGround = dir.y < -0.01 ? (origin.y - groundY) / -dir.y : Infinity;
    target = Math.min(maxL, toGround); hit = toGround <= maxL;
  }
  function update(dt) {
    time += dt;
    pow += (want - pow) * (1 - Math.exp(-dt * (want > pow ? 12 : 5)));
    if (want <= 0.01) len = Math.max(0, len - dt * 40 * scale); else len = Math.min(target, len + dt * 130 * scale);   // tia bắn vụt ra, tắt thì co lại
    const on = pow > 0.02 && len > 0.05, s = scale, fl = 0.85 + 0.15 * Math.sin(time * 61) * Math.sin(time * 23);   // tia rung lập loè
    // ---- thân tia ----
    [outer, inner].forEach((m, k) => {
      m.visible = on;
      if (!on) return;
      m.position.copy(O);
      m.quaternion.setFromUnitVectors(UP, D);
      const r = (k ? 0.34 : 0.95) * s * (0.4 + 0.6 * pow) * fl;
      m.scale.set(r, len, r);
      const u = m.material.uniforms;
      u.uTime.value = time; u.uPow.value = pow; u.uLen.value = len / s;
    });
    // ---- hạt sáng xoắn quanh tia, tia lửa + khói ở chỗ chạm đất ----
    const reached = hit && len >= target - 0.01;
    if (on) {
      A.set(1, 0, 0).cross(D); if (A.lengthSq() < 1e-4) A.set(0, 0, 1).cross(D); A.normalize(); Bv.crossVectors(D, A);
      carry += dt * 420 * pow;
      while (carry >= 1) {
        carry -= 1;
        const p = spawn(sparks); if (!p) break;
        const u = Math.random() * len, ang = Math.random() * Math.PI * 2, rr = (0.4 + Math.random() * 0.7) * s, sw = (4 + Math.random() * 5) * s;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        Object.assign(p, { alive: true, age: 0, life: 0.25 + Math.random() * 0.35, s0: (0.25 + Math.random() * 0.3) * s, s1: 0.05 * s, kind: 0,
          x: O.x + D.x * u + (A.x * ca + Bv.x * sa) * rr, y: O.y + D.y * u + (A.y * ca + Bv.y * sa) * rr, z: O.z + D.z * u + (A.z * ca + Bv.z * sa) * rr,
          vx: (-A.x * sa + Bv.x * ca) * sw + D.x * 8 * s, vy: (-A.y * sa + Bv.y * ca) * sw + D.y * 8 * s, vz: (-A.z * sa + Bv.z * ca) * sw + D.z * 8 * s });
      }
      if (reached) {
        HIT.copy(O).addScaledVector(D, len);
        carryHit += dt * 360 * pow;
        while (carryHit >= 1) {
          carryHit -= 1;
          const p = spawn(sparks); if (!p) break;
          const a = Math.random() * Math.PI * 2, up = 0.3 + Math.random() * 0.9, sp = (6 + Math.random() * 12) * s;
          Object.assign(p, { alive: true, age: 0, life: 0.5 + Math.random() * 0.7, s0: (1 + Math.random() * 1.6) * s, s1: (0.2 + Math.random() * 0.4) * s, kind: 1,
            x: HIT.x, y: ground + 0.2 * s, z: HIT.z, vx: Math.cos(a) * sp * (1 - up * 0.5) - D.x * 3 * s, vy: up * sp, vz: Math.sin(a) * sp * (1 - up * 0.5) - D.z * 3 * s });
          if (Math.random() < 0.18) {
            const q = spawn(smoke);
            if (q) Object.assign(q, { alive: true, age: 0, life: 2 + Math.random() * 1.5, s0: 2 * s, s1: (6 + Math.random() * 4) * s, kind: 2,
              x: HIT.x + (Math.random() - 0.5) * 2 * s, y: ground + s, z: HIT.z + (Math.random() - 0.5) * 2 * s, vx: (Math.random() - 0.5) * 3 * s, vy: (2 + Math.random() * 2) * s, vz: (Math.random() - 0.5) * 3 * s });
          }
        }
      }
    }
    const stepCloud = (cl, add) => {
      for (let i = 0; i < cl.max; i++) {
        const p = cl.P[i];
        if (!p.alive) { cl.col[i * 4 + 3] = 0; cl.size[i] = 0; continue; }
        p.age += dt;
        const t = p.age / p.life;
        if (t >= 1) { p.alive = false; cl.col[i * 4 + 3] = 0; cl.size[i] = 0; continue; }
        const drag = Math.exp(-dt * (p.kind === 2 ? 0.6 : 2.2));
        p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - (p.kind === 1 ? 9 * scale * dt : 0);   // tia lửa văng rơi xuống, khói bốc lên chậm dần
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < ground) { p.y = ground; p.vy = Math.abs(p.vy) * 0.3; }
        cl.pos.set([p.x, p.y, p.z], i * 3);
        cl.size[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
        if (add) {                                                       // trắng chói -> màu tia -> tắt
          const k = Math.min(1, t * 2.2), r = 1 + (col.r - 1) * k, g = 1 + (col.g - 1) * k, b = 1 + (col.b - 1) * k;
          cl.col.set([r, g, b, Math.min(1, t * 20) * Math.pow(1 - t, 1.5) * (p.kind === 1 ? 0.5 : 0.7)], i * 4);
        } else cl.col.set([0.09, 0.09, 0.1, Math.min(1, t * 4) * (1 - t) * 0.5], i * 4);
      }
      ["position", "col", "size"].forEach((a) => (cl.geo.attributes[a].needsUpdate = true));
    };
    stepCloud(sparks, true); stepCloud(smoke, false);
    // ---- đèn ----
    light.position.copy(O).addScaledVector(D, Math.min(len, 12 * s) * 0.5);
    light.intensity = on ? 90 * pow * fl * s * s : 0; light.distance = 45 * s;
    hitLight.position.set(HIT.x, ground + 2 * s, HIT.z);
    hitLight.intensity = on && reached ? 160 * pow * fl * s * s : Math.max(0, hitLight.intensity - dt * 400 * s * s); hitLight.distance = 50 * s;
    want = 0;
  }
  function dispose() {
    [outer, inner].forEach((m) => { scene.remove(m); m.material.dispose(); }); geo.dispose();
    [sparks, smoke].forEach((cl) => { scene.remove(cl.pts); cl.geo.dispose(); cl.pts.material.dispose(); });
    light.removeFromParent(); hitLight.removeFromParent();
  }
  return { emit, update, dispose, light, get power() { return pow; }, get length() { return len; } };
}
