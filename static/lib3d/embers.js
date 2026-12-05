// Tàn lửa + khói (mỗi loại 1 khối điểm vẽ bằng shader = 1 lệnh vẽ). Dùng cho núi lửa, dung nham, đuốc, phượng hoàng...
//   import { createEmbers, createSmoke } from "./lib3d/embers.js";
//   const E = createEmbers({ count: 300, spawn: (v) => v.set(x, y, z) });   // spawn: đặt chỗ sinh ra cho 1 hạt (Vector3)
//   scene.add(E.points); mỗi khung: E.update(dt)
//   const S = createSmoke({ count: 60, spawn: (v) => v.set(...), size: [8, 55], life: [10, 18], rise: [5, 9], wind: [2, 0] })
// Tàn lửa: chấm sáng cam vàng cộng sáng, bay lên lượn xoáy, nhấp nháy, tắt dần. Khói: đốm mờ to dần, bay lên, trôi theo gió, chân khói ửng cam (lửa soi).
import { THREE } from "./core.js";

const rnd = (a, b) => a + Math.random() * (b - a);

function points(count, { additive, vertex, fragment, uniforms = {} }) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array(count), 1));
  geo.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(count), 1));
  geo.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: count }, () => Math.random()), 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
    uniforms: { scale: { value: 600 }, time: { value: 0 }, ...uniforms },
    vertexShader: `attribute float size, alpha, seed; uniform float scale, time; varying float vA, vS, vAge;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * scale / -mv.z, 1.0, 256.0); vA = alpha; vS = seed; ${vertex} }`,
    fragmentShader: fragment,
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

export function createEmbers({ count = 300, spawn, life = [1.5, 4.5], rise = [3, 9], size = [0.25, 0.6], swirl = 1.6, color = 0xffa040 } = {}) {
  const pts = points(count, {
    additive: true, uniforms: { col: { value: new THREE.Color(color) } }, vertex: "",
    fragment: `uniform vec3 col; uniform float time; varying float vA, vS;
      void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
        float f = 0.65 + 0.35 * sin(time * (9.0 + vS * 7.0) + vS * 40.0);
        vec3 c = mix(col, vec3(1.0, 0.95, 0.6), smoothstep(0.25, 0.0, d)) * (1.0 - d * 1.6);
        gl_FragColor = vec4(c * f * 2.2, vA * smoothstep(0.5, 0.15, d)); }`,
  });
  const P = pts.geometry.attributes.position.array, S = pts.geometry.attributes.size.array, A = pts.geometry.attributes.alpha.array;
  const st = Array.from({ length: count }, () => ({ age: 0, life: 0, vx: 0, vy: 0, vz: 0, s: 0, ph: 0 }));
  const v = new THREE.Vector3();
  const reset = (i, first) => {
    const q = st[i];
    spawn(v); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    q.life = rnd(...life); q.age = first ? Math.random() * q.life : 0;
    q.vx = rnd(-1, 1); q.vz = rnd(-1, 1); q.vy = rnd(...rise); q.s = rnd(...size); q.ph = Math.random() * 6.28;
  };
  for (let i = 0; i < count; i++) reset(i, true);
  let t = 0;
  return {
    points: pts,
    update(dt) {
      t += dt; pts.material.uniforms.time.value = t;
      for (let i = 0; i < count; i++) {
        const q = st[i];
        if ((q.age += dt) >= q.life) { reset(i, false); continue; }
        const k = q.age / q.life;
        P[i * 3] += (q.vx + Math.sin(t * 1.3 + q.ph) * swirl) * dt;
        P[i * 3 + 1] += q.vy * (1 - k * 0.6) * dt;
        P[i * 3 + 2] += (q.vz + Math.cos(t * 1.1 + q.ph) * swirl) * dt;
        S[i] = q.s * (1 - k * 0.5); A[i] = Math.min(1, k * 8) * (1 - k);
      }
      const g = pts.geometry.attributes; g.position.needsUpdate = g.size.needsUpdate = g.alpha.needsUpdate = true;
    },
  };
}

export function createSmoke({ count = 60, spawn, life = [10, 18], rise = [5, 9], size = [8, 55], wind = [2, 0], color = 0x3a3634, glow = 0xff6a20, opacity = 0.85 } = {}) {
  const pts = points(count, {
    additive: false, uniforms: { col: { value: new THREE.Color(color) }, glow: { value: new THREE.Color(glow) } },
    vertex: "vAge = alpha;",
    fragment: `uniform vec3 col, glow; uniform float time; varying float vA, vS, vAge;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { vec2 q = gl_PointCoord - 0.5; float d = length(q);
        float puff = n(q * 5.0 + vS * 20.0 + time * 0.05) * 0.5 + n(q * 11.0 - vS * 9.0) * 0.25;
        float a = smoothstep(0.5, 0.1, d + (puff - 0.35) * 0.35);
        if (a < 0.01) discard;
        vec3 c = col * (0.8 + puff * 0.6);
        gl_FragColor = vec4(c, a * vA); }`,
  });
  const P = pts.geometry.attributes.position.array, S = pts.geometry.attributes.size.array, A = pts.geometry.attributes.alpha.array;
  const st = Array.from({ length: count }, () => ({ age: 0, life: 1, vy: 0, s0: 0, ph: 0 }));
  const v = new THREE.Vector3();
  const reset = (i, first) => {
    const q = st[i];
    spawn(v); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    q.life = rnd(...life); q.age = first ? Math.random() * q.life : 0; q.vy = rnd(...rise); q.ph = Math.random() * 6.28;
    if (first) { const k = q.age; P[i * 3] += wind[0] * k; P[i * 3 + 1] += q.vy * k * 0.8; P[i * 3 + 2] += wind[1] * k; }
  };
  for (let i = 0; i < count; i++) reset(i, true);
  let t = 0;
  return {
    points: pts,
    update(dt) {
      t += dt; pts.material.uniforms.time.value = t;
      for (let i = 0; i < count; i++) {
        const q = st[i];
        if ((q.age += dt) >= q.life) { reset(i, false); continue; }
        const k = q.age / q.life;
        P[i * 3] += (wind[0] * k * 2 + Math.sin(t * 0.3 + q.ph) * 0.8) * dt;
        P[i * 3 + 1] += q.vy * (1 - k * 0.5) * dt;
        P[i * 3 + 2] += (wind[1] * k * 2 + Math.cos(t * 0.27 + q.ph) * 0.8) * dt;
        S[i] = size[0] + (size[1] - size[0]) * Math.sqrt(k); A[i] = Math.min(1, k * 5) * (1 - k) * opacity;
      }
      const g = pts.geometry.attributes; g.position.needsUpdate = g.size.needsUpdate = g.alpha.needsUpdate = true;
    },
  };
}
