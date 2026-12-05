// VÒNG KHÓI 360° (chém xoay vòng khổng lồ): vòng khói đen lan rộng từ tâm ra `maxR`, quét trúng mọi địch nó đi qua (mỗi địch 1 lần).
// 2026-11-20 người dùng: "vòng trăng hơi giả, bỏ viền xanh, chỉ là vòng tròn khói lan rộng" -> không viền sáng, không vách lưỡi đứng (wall: true để bật lại):
//   dải khói ngang mềm (nhiễu cuộn) + cụm khói (smokepuffs.js) rải dọc mép, cuộn bốc lên rồi tan.
//   const MR = createMoonRing(scene, { maxR: 12, onHit: (tg) => ... });
//   MR.fire(center, { y: 1.0 })   // center: tâm dưới đất · y: độ cao lưỡi so với đất
//   MR.update(dt, targets[{ pos, radius?, alive? }]) · MR.clear() · MR.dispose()
import { THREE } from "./core.js";
import { createSmokePuffs } from "./smokepuffs.js";

const NOISE = `float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.55 + n3(p * 2.1 + 3.7) * 0.3 + n3(p * 4.3 + 7.1) * 0.15; }`;
// tấm ngang: toạ độ thế giới tương đối tâm (vP), bán kính hiện tại uR
const FS_FLAT = `uniform float uR, uT, uO, uW; uniform vec3 uCore, uRim; varying vec3 vP; ${NOISE}
void main(){ float r = length(vP.xz), ang = atan(vP.z, vP.x);
  float d = uR - r;                                                   // >0: phía sau mép (đã quét qua)
  if (d < -0.05 || d > uW * 2.2) discard;
  float sm = fbm(vec3(ang * 4.0, r * 0.6 - uT * 2.0, uT));
  float body = smoothstep(uW * 2.2, uW * 0.4, d) * smoothstep(-0.05, 0.6, d + (sm - 0.5) * 0.6);   // mép trước mềm, sau loang
  float a = body * smoothstep(0.2, 0.75, sm) * 0.8 * uO;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uCore * (0.6 + 0.8 * sm), a); }`;
const VS_FLAT = `uniform vec3 uC; varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz - uC; gl_Position = projectionMatrix * viewMatrix * w; }`;
// vách đứng: uv.y 0..1 dọc cao, uv.x quanh vòng
const VS_WALL = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS_WALL = `uniform float uT, uO; uniform vec3 uCore, uRim; varying vec2 vUv; ${NOISE}
void main(){ float y = abs(vUv.y - 0.5) * 2.0;                        // 0 giữa (lưỡi) .. 1 mép trên / dưới
  float sm = fbm(vec3(vUv.x * 40.0, vUv.y * 3.0 - uT * 3.0, uT));
  float blade = smoothstep(0.18, 0.0, y), haze = smoothstep(1.0, 0.2, y) * sm * 0.5;
  float a = max(blade * 0.9, haze) * uO; if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uCore, uRim * 1.5, blade * 0.8), a); }`;

export function createMoonRing(scene, { maxR = 12, speed = 22, width = 2.0, wallH = 1.3, core = 0x0b0c10, rim = 0x3a7cff, onHit = null, max = 3, wall = false, puffRate = 260 } = {}) {
  const SP = createSmokePuffs(scene, { count: 2600, core, rim: 0x1a1d26, alpha: 0.6, drag: 2 });
  const pool = [];
  for (let i = 0; i < max; i++) {
    const U = { uR: { value: 0 }, uT: { value: 0 }, uO: { value: 0 }, uW: { value: width }, uC: { value: new THREE.Vector3() }, uCore: { value: new THREE.Color(core) }, uRim: { value: new THREE.Color(rim) } };
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ vertexShader: VS_FLAT, fragmentShader: FS_FLAT, uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const UW = { uT: U.uT, uO: U.uO, uCore: U.uCore, uRim: U.uRim };
    const wallOn = wall;
    const wallM = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true),
      new THREE.ShaderMaterial({ vertexShader: VS_WALL, fragmentShader: FS_WALL, uniforms: UW, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending }));
    const g = new THREE.Group(); g.add(flat, wallM); wallM.visible = wallOn; g.visible = false; flat.frustumCulled = wallM.frustumCulled = false; g.renderOrder = 5; scene.add(g);
    pool.push({ g, flat, wall: wallM, U, acc: 0, alive: false, r: 0, t: 0, hit: new Set() });
  }
  let next = 0; const _p = new THREE.Vector3();
  const MR = {
    fire(center, { y = 1.0 } = {}) {
      const R = pool[next]; next = (next + 1) % max;
      R.g.position.copy(center).setY(center.y + y); R.U.uC.value.copy(R.g.position); R.r = 0.3; R.t = 0; R.alive = true; R.hit.clear(); R.g.visible = true;
      return R;
    },
    update(dt, targets = []) {
      if (dt <= 0) return;
      for (const R of pool) {
        if (!R.alive) continue;
        R.t += dt; R.r = Math.min(maxR, R.r + speed * dt * (1.15 - 0.5 * R.r / maxR));   // chậm dần khi ra xa
        const fade = R.r >= maxR ? Math.max(0, 1 - (R.t - R.tEnd) / 0.6) : 1;
        if (R.r >= maxR && R.tEnd == null) R.tEnd = R.t;
        R.U.uR.value = R.r; R.U.uT.value = R.t; R.U.uO.value = Math.min(1, R.t / 0.05) * fade;
        const S = R.r + width * 2.4; R.flat.scale.set(S * 2, 1, S * 2);
        R.wall.scale.set(R.r, wallH, R.r);
        if (R.r < maxR) for (R.acc += dt * puffRate; R.acc >= 1; R.acc--) {      // cụm khói dọc mép, đẩy ra ngoài + cuộn lên
          const a = Math.random() * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), rr = R.r - Math.random() * 0.8;
          _p.set(R.g.position.x + c * rr, R.g.position.y - 0.6 + Math.random() * 1.2, R.g.position.z + sn * rr);
          SP.emit(_p, c * (3 + Math.random() * 3), 0.4 + Math.random() * 1.2, sn * (3 + Math.random() * 3), 1.3 + Math.random() * 1.3, 0.8 + Math.random() * 0.7);
        }
        for (const tg of targets) {
          if (tg.alive === false || R.hit.has(tg)) continue;
          const d = Math.hypot(tg.pos.x - R.g.position.x, tg.pos.z - R.g.position.z);
          if (d <= R.r + (tg.radius ?? 0.5)) { R.hit.add(tg); onHit?.(tg); }
        }
        if (fade <= 0) { R.alive = false; R.g.visible = false; R.tEnd = null; }
      }
      SP.update(dt);
    },
    setViewport(h) { SP.setViewport(h); },
    clear() { for (const R of pool) { R.alive = false; R.g.visible = false; R.tEnd = null; } SP.clear(); },
    dispose() { SP.dispose(); for (const R of pool) { R.g.removeFromParent(); for (const m of [R.flat, R.wall]) { m.geometry.dispose(); m.material.dispose(); } } },
  };
  return MR;
}
