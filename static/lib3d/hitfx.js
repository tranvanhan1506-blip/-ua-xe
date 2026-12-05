// HIỆU ỨNG TRÚNG ĐÒN dùng chung (đòn thường + chiêu, mọi tướng / quái) - 2026-11-20 người dùng: "chém trúng toé lửa hay máu".
//   const HF = createHitFx(scene, { groundY: 0 });
//   HF.hit(p, dir, { kinds: ["slash", "blood"], power: 1, slashColor: 0xbfd8ff })   // p: điểm trúng, dir: hướng đòn (vd vận tốc mũi kiếm)
//     kinds: "slash" vệt chém loé cong ngang mục tiêu · "blood" giọt máu bắn theo hướng chém, rơi đất thành vết loang
//            "spark" tia lửa kim loại (chém giáp / máy) · "fire" đốm lửa bùng + bốc lên · "smoke" khói đen xanh (kiểu Quỷ Cơ)
//   HF.update(dt) · HF.setViewport(chiều cao khung vẽ px) · HF.clear() · HF.dispose()
// Nhẹ: hạt = 2 Points (cộng sáng / thường), tia lửa = 1 LineSegments, vết chém + vết máu = InstancedMesh; số lượng cố định (vòng quay).
import { THREE } from "./core.js";
import { createSmokePuffs } from "./smokepuffs.js";

const PVS = `attribute float aSize, aAlpha; attribute vec3 aColor; varying float vA; varying vec3 vC; uniform float uScale;
void main(){ vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aAlpha <= 0.0 ? 0.0 : aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const PFS = `varying float vA; varying vec3 vC; uniform float uSoft;
void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = mix(step(r, 1.0), smoothstep(1.0, 0.0, r), uSoft) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`;

function pointPool(scene, n, additive, soft) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1)); g.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({ vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uScale: { value: 600 }, uSoft: { value: soft } } });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 6; scene.add(pts);
  const P = [];
  for (let i = 0; i < n; i++) P.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0, s0: 0, s1: 0, c0: new THREE.Color(), c1: new THREE.Color(), g: 0, drag: 0, a0: 1, ground: null });
  let next = 0;
  return {
    mat, g,
    emit(o) { const q = P[next]; next = (next + 1) % n; Object.assign(q, o); q.t = 0; return q; },
    update(dt, onGround) {
      for (let i = 0; i < n; i++) {
        const q = P[i];
        if (q.life <= 0) { alpha[i] = 0; continue; }
        q.t += dt; if (q.t >= q.life) { q.life = 0; alpha[i] = 0; continue; }
        const d = Math.exp(-dt * q.drag); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.g * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.ground != null && q.y <= q.ground) { onGround?.(q); q.life = 0; alpha[i] = 0; continue; }
        const k = q.t / q.life;
        pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
        _c.copy(q.c0).lerp(q.c1, k); col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
        size[i] = q.s0 + (q.s1 - q.s0) * k; alpha[i] = q.a0 * (1 - k * k);
      }
      for (const a of ["position", "aColor", "aSize", "aAlpha"]) g.attributes[a].needsUpdate = true;
    },
    clear() { for (const q of P) q.life = 0; alpha.fill(0); g.attributes.aAlpha.needsUpdate = true; },
    dispose() { pts.removeFromParent(); g.dispose(); mat.dispose(); },
  };
}
const _c = new THREE.Color();

// vệt chém: tấm cong (cung 140°) mỏng, sáng giữa, loé nở rồi tắt trong ~0,18 s
const SVS = `attribute float aK; varying vec2 vUv; varying float vK; void main(){ vUv = uv; vK = aK; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const SFS = `uniform vec3 uCol; varying vec2 vUv; varying float vK;
void main(){ float x = vUv.x, y = abs(vUv.y - 0.5) * 2.0;
  float w = 1.0 - pow(abs(x - 0.5) * 2.0, 2.0);                       // dày giữa, nhọn 2 đầu
  float core = smoothstep(0.35 * w + 0.02, 0.0, y), glow = smoothstep(1.0 * w + 0.05, 0.0, y) * 0.45;
  float head = smoothstep(vK * 1.4 - 0.4, vK * 1.4, x);              // lan dọc vệt theo thời gian
  float a = (core + glow) * (1.0 - smoothstep(0.55, 1.0, vK)) * (1.0 - head * 0.0) * step(x, vK * 1.6);
  if (a < 0.01) discard; gl_FragColor = vec4(mix(uCol, vec3(1.0), core * 0.6), a); }`;
function arcGeo(seg = 24, ang = 2.4, r = 1, th = 0.24) {
  const P = [], UV = [], I = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, a = -ang / 2 + ang * t;
    for (const [rr, v] of [[r - th / 2, 0], [r + th / 2, 1]]) { P.push(Math.sin(a) * rr, Math.cos(a) * rr - r, 0); UV.push(t, v); }
    if (i < seg) { const k = i * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); return g;
}
// vết máu loang dưới đất
const DVS = `attribute float aK, aSeed; varying vec2 vUv; varying float vK, vS; void main(){ vUv = uv; vK = aK; vS = aSeed; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const DFS = `varying vec2 vUv; varying float vK, vS;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + vS) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
// vết máu thật: mảng méo (nhiễu) lệch về phía sau + đuôi kéo theo hướng bay (+x) + vài giọt nhỏ văng xa phía trước
void main(){ vec2 c = vUv - 0.5; c.x += 0.12;
  float nz = n2(c * 7.0 + vS) * 0.6 + n2(c * 15.0 + vS * 1.7) * 0.4;
  float blob = 0.26 + (nz - 0.5) * 0.16 - length(c * vec2(1.0, 1.15));
  float tail = 0.07 * (1.0 - smoothstep(0.0, 0.32, c.x)) - abs(c.y + (nz - 0.5) * 0.04) - max(0.0, -c.x) * 0.5;   // đuôi nhọn ra trước
  float m = max(blob, tail * step(0.0, c.x));
  for (int i = 0; i < 4; i++) { float fi = float(i);                    // giọt văng
    vec2 q = vec2(0.22 + fi * 0.06 + h(vec2(fi, 1.0)) * 0.05, (h(vec2(fi, 2.0)) - 0.5) * 0.18);
    m = max(m, (0.035 - fi * 0.006) - length(c - q)); }
  float a = smoothstep(0.0, 0.012, m) * vK; if (a < 0.01) discard;
  float rim = smoothstep(0.05, 0.0, m);                                 // mép sẫm hơn
  vec3 col = mix(vec3(0.36, 0.0, 0.03), vec3(0.16, 0.0, 0.01), rim * 0.8 + nz * 0.25);
  col += vec3(0.25, 0.05, 0.06) * smoothstep(0.55, 0.85, n2(c * 10.0 + 4.0)) * (1.0 - rim);   // bóng ướt
  gl_FragColor = vec4(col, a * 0.92); }`;

export function createHitFx(scene, { groundY = 0, maxSlash = 24, maxSplat = 80 } = {}) {
  const ADD = pointPool(scene, 600, true, 1), NRM = pointPool(scene, 900, false, 0.2);   // giọt máu: viền gọn (không mờ như bụi)
  const SP = createSmokePuffs(scene, { count: 700, core: 0x05070c, rim: 0x3a7cff, alpha: 0.55, drag: 3 });
  // tia lửa: đoạn thẳng kéo theo vận tốc
  const NS = 300, sPos = new Float32Array(NS * 6), sCol = new Float32Array(NS * 6), sp = [];
  for (let i = 0; i < NS; i++) sp.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0 });
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sPos, 3)); sg.setAttribute("color", new THREE.BufferAttribute(sCol, 3));
  const sparks = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false; sparks.renderOrder = 6; scene.add(sparks);
  let sNext = 0;
  // vệt chém
  const slashU = { uCol: { value: new THREE.Color(0xbfd8ff) } };
  const sgeo = arcGeo(), aK = new THREE.InstancedBufferAttribute(new Float32Array(maxSlash), 1); sgeo.setAttribute("aK", aK);
  const slashMat = new THREE.ShaderMaterial({ vertexShader: SVS, fragmentShader: SFS, uniforms: slashU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const slashes = new THREE.InstancedMesh(sgeo, slashMat, maxSlash); slashes.count = 0; slashes.frustumCulled = false; slashes.renderOrder = 7; scene.add(slashes);
  const SL = []; let slNext = 0;
  for (let i = 0; i < maxSlash; i++) SL.push({ m: new THREE.Matrix4(), t: 0, life: 0 });
  // vết máu
  const dgeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dK = new THREE.InstancedBufferAttribute(new Float32Array(maxSplat), 1), dS = new THREE.InstancedBufferAttribute(new Float32Array(maxSplat), 1);
  dgeo.setAttribute("aK", dK); dgeo.setAttribute("aSeed", dS);
  const splats = new THREE.InstancedMesh(dgeo, new THREE.ShaderMaterial({ vertexShader: DVS, fragmentShader: DFS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), maxSplat);
  splats.count = maxSplat; splats.frustumCulled = false; splats.renderOrder = 2; scene.add(splats);
  const SPL = []; let spNext = 0;
  for (let i = 0; i < maxSplat; i++) { SPL.push({ t: 0, life: 0 }); splats.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), V = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const splatAt = (x, z, s, vx = 0, vz = 0) => {                         // kéo dài theo hướng giọt bay (nhanh -> dài)
    const i = spNext; spNext = (spNext + 1) % maxSplat; SPL[i].t = 0; SPL[i].life = 8;
    const hv = Math.hypot(vx, vz), th = hv > 0.05 ? Math.atan2(-vz, vx) : Math.random() * 6.3, L = 1 + Math.min(1.6, hv / 3);
    splats.setMatrixAt(i, m4.compose(V.set(x, groundY + 0.012, z), q.setFromAxisAngle(up, th), X.set(s * L, 1, s)));
    dS.setX(i, Math.random() * 30); splats.instanceMatrix.needsUpdate = true; dS.needsUpdate = true;
  };
  const HF = {
    hit(p, dir, { kinds = ["slash", "blood"], power = 1, slashColor = null } = {}) {
      const d = V.copy(dir ?? up); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize();
      const D = d.clone(), side = new THREE.Vector3().crossVectors(D, up); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
      for (const k of kinds) {
        if (k === "slash") {
          const i = slNext; slNext = (slNext + 1) % maxSlash; const S = SL[i]; S.t = 0; S.life = 0.2;
          // mặt phẳng vệt: chứa hướng đòn (X) + nghiêng ngẫu nhiên; nhìn về máy quay do DoubleSide
          X.copy(D); Y.copy(up).addScaledVector(X, -X.y).normalize().applyAxisAngle(X, rnd(-0.9, 0.9)); Z.crossVectors(X, Y);
          const s = rnd(0.45, 0.6) * Math.sqrt(power);                         // cung bán kính ~0,5 m: vệt dài ~1 m ngay chỗ trúng
          S.m.makeBasis(X, Y, Z).scale(Y.set(s, s, s)).setPosition(p.x, p.y, p.z);
          if (slashColor != null) slashU.uCol.value.set(slashColor);
        } else if (k === "blood") {
          const n = Math.round(36 * power);
          for (let j = 0; j < n; j++) {
            const sv = rnd(2, 6.5) * Math.sqrt(power);
            const v = D.clone().multiplyScalar(sv).addScaledVector(side, rnd(-2, 2)).add(V.set(0, rnd(0.5, 3), 0));
            NRM.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: rnd(0.5, 1.1), s0: rnd(0.07, 0.14), s1: 0.05, g: 13, drag: 1.2, a0: 1, ground: groundY,
              c0: NRM_C0, c1: NRM_C1 });
          }
          for (let j = 0; j < Math.round(5 * power); j++) NRM.emit({ x: p.x, y: p.y, z: p.z, vx: D.x * rnd(0.5, 1.5), vy: rnd(-0.2, 0.6), vz: D.z * rnd(0.5, 1.5), life: 0.35, s0: 0.18, s1: 0.45, g: 0, drag: 4, a0: 0.55, ground: null, c0: NRM_C0, c1: NRM_C1 });   // phụt máu mù
        } else if (k === "spark") {
          for (let j = 0; j < Math.round(28 * power); j++) {
            const i = sNext; sNext = (sNext + 1) % NS; const s = sp[i];
            const v = D.clone().multiplyScalar(rnd(3, 11)).addScaledVector(side, rnd(-5, 5)).add(V.set(0, rnd(-1, 5), 0));
            Object.assign(s, { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, t: 0, life: rnd(0.2, 0.45) });
          }
          ADD.emit({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, life: 0.09, s0: 0.9 * power, s1: 1.4 * power, g: 0, drag: 0, a0: 1, ground: null, c0: SPK_C0, c1: SPK_C1 });   // chớp
        } else if (k === "fire") {
          for (let j = 0; j < Math.round(22 * power); j++) {
            const v = D.clone().multiplyScalar(rnd(0.5, 3)).addScaledVector(side, rnd(-1.5, 1.5)).add(V.set(0, rnd(0.8, 3), 0));
            ADD.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: rnd(0.3, 0.6), s0: rnd(0.25, 0.45) * power, s1: 0.05, g: -2, drag: 2.5, a0: 0.9, ground: null, c0: FIRE_C0, c1: FIRE_C1 });
          }
          for (let j = 0; j < Math.round(12 * power); j++) {
            const v = D.clone().multiplyScalar(rnd(2, 6)).addScaledVector(side, rnd(-3, 3)).add(V.set(0, rnd(1, 4), 0));
            ADD.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: rnd(0.5, 1), s0: 0.06, s1: 0.03, g: 4, drag: 1, a0: 1, ground: null, c0: EMB_C0, c1: EMB_C1 });   // tàn lửa
          }
        } else if (k === "smoke") {
          for (let j = 0; j < Math.round(10 * power); j++) SP.emit(p, D.x * rnd(0.5, 2.5) + rnd(-1, 1), rnd(0.3, 1.2), D.z * rnd(0.5, 2.5) + rnd(-1, 1), rnd(0.5, 0.9) * power, rnd(0.5, 0.9));
        }
      }
    },
    update(dt) {
      if (dt <= 0) return;
      ADD.update(dt); NRM.update(dt, (q) => { if (q.s0 < 0.15 && Math.random() < 0.6) splatAt(q.x, q.z, rnd(0.1, 0.32) * (Math.random() < 0.12 ? 1.8 : 1), q.vx, q.vz); });
      SP.update(dt);
      for (let i = 0; i < NS; i++) {
        const s = sp[i];
        if (s.life <= 0) { sPos.fill(0, i * 6, i * 6 + 6); continue; }
        s.t += dt; if (s.t >= s.life) { s.life = 0; continue; }
        s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        if (s.y < groundY) { s.y = groundY; s.vy *= -0.35; s.vx *= 0.6; s.vz *= 0.6; }
        const k = 1 - s.t / s.life, L = 0.035;
        sPos.set([s.x, s.y, s.z, s.x - s.vx * L, s.y - s.vy * L, s.z - s.vz * L], i * 6);
        sCol.set([1 * k, 0.75 * k, 0.3 * k, 0.6 * k, 0.2 * k, 0.02 * k], i * 6);
      }
      sg.attributes.position.needsUpdate = true; sg.attributes.color.needsUpdate = true;
      let n = 0;
      for (const S of SL) {
        if (S.life <= 0) continue;
        S.t += dt; if (S.t >= S.life) { S.life = 0; continue; }
        slashes.setMatrixAt(n, S.m); aK.setX(n, S.t / S.life); n++;
      }
      slashes.count = n; slashes.instanceMatrix.needsUpdate = true; aK.needsUpdate = true;
      for (let i = 0; i < maxSplat; i++) { const s = SPL[i]; if (s.life <= 0) { dK.setX(i, 0); continue; } s.t += dt; if (s.t >= s.life) s.life = 0; dK.setX(i, Math.min(1, s.t / 0.08) * Math.min(1, (s.life - s.t) / 2)); }
      dK.needsUpdate = true;
    },
    setViewport(h) { ADD.mat.uniforms.uScale.value = NRM.mat.uniforms.uScale.value = h * 0.9; SP.setViewport(h); },
    clear() { ADD.clear(); NRM.clear(); SP.clear(); for (const s of sp) s.life = 0; for (const S of SL) S.life = 0; for (const s of SPL) s.life = 0; },
    dispose() { ADD.dispose(); NRM.dispose(); SP.dispose(); for (const o of [sparks, slashes, splats]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); } },
  };
  return HF;
}
const NRM_C0 = new THREE.Color(0xd01020), NRM_C1 = new THREE.Color(0x7a0010);
const SPK_C0 = new THREE.Color(0xfff2c0), SPK_C1 = new THREE.Color(0xff8a20);
const FIRE_C0 = new THREE.Color(0xffd070), FIRE_C1 = new THREE.Color(0xc02800);
const EMB_C0 = new THREE.Color(0xffc060), EMB_C1 = new THREE.Color(0xff4000);
