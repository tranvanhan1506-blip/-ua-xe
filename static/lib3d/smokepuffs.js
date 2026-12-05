// CỤM KHÓI MỀM dùng chung (trăng lưỡi liềm, đàn bướm, ...): mỗi cụm là 1 điểm vẽ tròn mềm, mép rách (nhiễu), nở ra, trôi, tan.
// Cả đám 1 lệnh vẽ (THREE.Points), số cụm cố định (vòng quay).
//   const SP = createSmokePuffs(scene, { count: 1500, core: 0x05070c, rim: 0x3a7cff });
//   SP.emit(pos, vx, vy, vz, size, life)   // 1 cụm: vận tốc ban đầu (m/s, ngang chậm dần), cỡ (m), sống (s)
//   SP.update(dt) · SP.setViewport(chiều cao khung vẽ px) · SP.clear() · SP.dispose() · SP.live
// Màu: mới sinh ngả rim (xanh), già dần về core (đen).
//   { glow: độ sáng màu rim lúc mới sinh (0,45), fade: tới đâu của đời thì hết màu rim (0,35), additive: cộng sáng (lửa, axit sáng) }
import { THREE } from "./core.js";

const NOISE = `float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.55 + n3(p * 2.1 + 3.7) * 0.3 + n3(p * 4.3 + 7.1) * 0.15; }`;
const VS = `attribute float aAge, aLife, aSize, aSeed; varying float vK, vSeed; uniform float uScale;
void main(){ vK = clamp(aAge / max(aLife, 1e-3), 0.0, 1.0); vSeed = aSeed; vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aLife <= 0.0 ? 0.0 : aSize * (0.5 + vK * 1.3) * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const FS = `uniform vec3 uCore, uRim; uniform float uAlpha, uGlow, uFade; varying float vK, vSeed; ${NOISE}
void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0;
  float sm = fbm(vec3(c * 3.5 + vSeed, vK * 1.5 + vSeed));
  float a = smoothstep(1.0, 0.2, r + (1.0 - sm) * 0.55) * (1.0 - vK) * (1.0 - vK) * uAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uRim * uGlow, uCore, smoothstep(0.0, uFade, vK)), a); }`;

export function createSmokePuffs(scene, { count = 1500, core = 0x05070c, rim = 0x3a7cff, alpha = 0.55, drag = 2.5, glow = 0.45, fade = 0.35, additive = false } = {}) {
  const pos = new Float32Array(count * 3), vel = new Float32Array(count * 3), age = new Float32Array(count), life = new Float32Array(count), size = new Float32Array(count), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) seed[i] = Math.random() * 50;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aAge", new THREE.BufferAttribute(age, 1));
  g.setAttribute("aLife", new THREE.BufferAttribute(life, 1)); g.setAttribute("aSize", new THREE.BufferAttribute(size, 1)); g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uCore: { value: new THREE.Color(core) }, uRim: { value: new THREE.Color(rim) }, uScale: { value: 600 }, uAlpha: { value: alpha }, uGlow: { value: glow }, uFade: { value: fade } } });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 4; scene.add(pts);
  let next = 0;
  const SP = {
    live: 0, points: pts,
    emit(p, vx, vy, vz, s, l) {
      const i = next; next = (next + 1) % count;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; age[i] = 0; life[i] = l; size[i] = s;
    },
    update(dt) {
      if (dt <= 0) return;
      let n = 0; const d = Math.exp(-dt * drag);
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        age[i] += dt; if (age[i] >= life[i]) { life[i] = 0; continue; }
        n++;
        vel[i * 3] *= d; vel[i * 3 + 2] *= d;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      SP.live = n;
      for (const k of ["position", "aAge", "aLife", "aSize"]) g.attributes[k].needsUpdate = true;
    },
    setViewport(heightPx) { mat.uniforms.uScale.value = heightPx * 0.9; },
    clear() { life.fill(0); g.attributes.aLife.needsUpdate = true; },
    dispose() { pts.removeFromParent(); g.dispose(); mat.dispose(); },
  };
  return SP;
}
