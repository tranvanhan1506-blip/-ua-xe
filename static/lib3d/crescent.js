// TRĂNG LƯỠI LIỀM KIẾM KHÍ: vệt chém hình trăng khuyết bay thẳng (mặc định xanh đen khói, 50 m).
//   const CW = createCrescentWaves(scene, { range: 50, speed: 42, upright: true });
//   CW.fire(origin, forward, swingDir)   // origin: điểm bắn (thế giới) · forward: hướng bay · swingDir: hướng vung kiếm -> W { pos, dir, dist, alive, radius }
//   CW.update(dt)                         // mỗi khung
//   opts.onMove(W) trả true = chạm địch -> trăng vỡ · opts.onEnd(W, "hit" | "range") lúc trăng vỡ / hết đường (vd bung đàn bướm)
//   CW.setViewport(chiều cao khung vẽ px) - cỡ cụm khói · CW.clear() / CW.dispose()
// Mỗi trăng gồm (2026-11-20 làm lại vì "lưỡi trăng kém, bóng mờ trông giả" - 5 bản sao rời):
//   - THÂN: lõi đen khói, mép trong rách như khói (pha trộn thường)
//   - LƯỠI: viền trước sáng xanh, cộng sáng (thấy rõ cả trên nền tối)
//   - VỆT KÉO: 1 tấm liền quét theo đường bay sau lưng trăng (dài tới smear m), mờ dần + khói trôi -> nhoè chuyển động thật thay cho bản sao
//   - KHÓI: cụm khói rơi dọc mép trăng, nở ra, bay lên, tan (dùng chung 1 đám điểm cho mọi trăng)
import { THREE } from "./core.js";
import { createSmokePuffs } from "./smokepuffs.js";

const THETA = 1.75, THICK = 0.45, BOW = 0.45;                         // nửa góc cung, bề dày giữa, độ vồng về trước (đơn vị bán kính)
function gridGeometry(seg, rows) {                                     // lưới uv; hình do shader tính
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { pos.push(0, 0, 0); uv.push(i / seg, j / rows); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}
const NOISE = `float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.55 + n3(p * 2.1 + 3.7) * 0.3 + n3(p * 4.3 + 7.1) * 0.15; }`;
const ARC = `const float TH = ${THETA.toFixed(3)}, TK = ${THICK.toFixed(3)}; uniform float uBow;
vec3 arcPt(float u, float across){ float t = u * 2.0 - 1.0, a = t * TH, w = TK * (1.0 - t * t), r = 1.0 - w * across;
  return vec3(cos(a) * r - 0.4, sin(a) * r, uBow * (1.0 - t * t)); }`;

// thân + lưỡi: uv.x dọc cung, uv.y ngang (0 lưng .. 1 mép trong)
// vFace: tấm trăng quay mặt về camera bao nhiêu (0 = nhìn đúng cạnh -> tấm mỏng thành vạch sáng -> làm mờ đi)
const VS_BODY = `${ARC}
varying vec2 vUv; varying float vFace;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(arcPt(uv.x, uv.y), 1.0);
  vFace = abs(dot(normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)), normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS_BODY = `uniform vec3 uCore, uRim; uniform float uOpacity, uTime, uSeed, uGlow; varying vec2 vUv; varying float vFace; ${NOISE}
void main(){
  float face = mix(0.35, 1.0, smoothstep(0.08, 0.45, vFace));          // nhìn đúng cạnh: còn đường sáng mảnh như lưỡi dao thật (không biến mất)
  float along = vUv.x * 2.0 - 1.0, across = vUv.y;
  float sm = fbm(vec3(vUv.x * 9.0 + uSeed, across * 3.0 - uTime * 4.0, uTime * 1.7));
  float ends = 1.0 - smoothstep(0.5 + 0.25 * sm, 1.0, abs(along));
  if (uGlow > 0.5) {                                                    // LƯỠI: dải sáng mảnh sát lưng, lõi trắng xanh
    float edge = exp(-across * 14.0) + 0.35 * exp(-across * 4.0);
    float a = edge * ends * uOpacity * (0.75 + 0.5 * sm) * face;
    gl_FragColor = vec4(mix(uRim, vec3(0.85, 0.95, 1.0), exp(-across * 30.0)) * a, a);   // cộng sáng
    return;
  }
  float body = smoothstep(1.0, 0.35 + sm * 0.45, across);              // THÂN: mép trong rách như khói
  float a = body * ends * (0.45 + 0.55 * sm) * uOpacity * face;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uCore, uRim * 0.5, smoothstep(0.4, 0.0, across) * sm), a);
}`;
// vệt kéo: uv.x dọc cung, uv.y dọc đường bay (0 = sát trăng .. 1 = đuôi)
const VS_SMEAR = `${ARC} uniform float uLen; uniform vec3 uBack;
varying vec2 vUv; void main(){ vUv = uv; vec3 p = arcPt(uv.x, 0.35) + uBack * (uv.y * uLen); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const FS_SMEAR = `uniform vec3 uCore, uRim; uniform float uOpacity, uTime, uSeed, uLen; varying vec2 vUv; ${NOISE}
void main(){
  float along = vUv.x * 2.0 - 1.0, back = vUv.y;
  float sm = fbm(vec3(vUv.x * 7.0 + uSeed, back * uLen * 0.9 + uTime * 6.0, uTime * 1.3));
  float ends = 1.0 - smoothstep(0.35 + 0.3 * sm, 0.95, abs(along));
  float fade = pow(1.0 - back, 1.6);
  float a = fade * ends * smoothstep(0.25, 0.75, sm + fade * 0.35) * 0.6 * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uCore, uRim * 0.6, exp(-back * 6.0) * 0.6), a);
}`;
export function createCrescentWaves(scene, { range = 50, speed = 42, size = 2.2, grow = 1.8, core = 0x05070c, rim = 0x3a7cff,
  smear = 7, max = 10, puffs = 900, puffRate = 120, onMove = null, onEnd = null, upright = false, orient = null, groundY = null, cross = false, crossOpacity = 0.85 } = {}) {
  // orient: "along" = trăng ĐỨNG trong mặt phẳng chứa hướng bay, lưng cong đi trước (nhìn ngang thấy lưỡi liềm, nhìn sau / trước chỉ 1 vệt thẳng - như nhát chém dọc bay đi)
  //         "facing" = trăng đứng quay mặt về hướng bay (nhìn sau thấy lưỡi liềm) · "swing" = nằm theo hướng vung kiếm. upright: true cũ = "facing"
  const mode = orient ?? (upright ? "facing" : "swing");
  // cross (mặc định TẮT - 2026-11-20 người dùng chọn nhìn như vật thật: 1 trăng, nhìn ngang thấy cạnh mỏng): thêm 2 trăng phụ nằm DỌC hướng bay (1 đứng, 1 nằm, lưng cong đi trước) -> nhìn ngang hông / từ trên cao cũng thấy hình lưỡi liềm
  //   (trăng chính đứng vuông góc hướng bay: chỉ thấy rõ từ sau lưng / phía trước)
  // groundY: độ cao mặt đất (số hoặc hàm (x, z) -> y) - trăng tự nâng để đầu dưới không cắm đất (không thì đất cắt thành đường thẳng)
  // upright: trăng luôn DỰNG ĐỨNG (hình ")"), chỉ nghiêng nhẹ theo nhát chém; false = nằm theo hướng vung
  const C = new THREE.Color(core), R = new THREE.Color(rim), up = new THREE.Vector3(0, 1, 0);
  const gBody = gridGeometry(48, 8), gSmear = gridGeometry(36, 10);
  const uni = (seed, extra = {}) => ({ uCore: { value: C }, uRim: { value: R }, uOpacity: { value: 1 }, uTime: { value: 0 }, uSeed: { value: seed }, uBow: { value: BOW }, ...extra });
  const bodyPair = (seed, bow) => {
    const mk = (glow) => new THREE.Mesh(gBody, new THREE.ShaderMaterial({ vertexShader: VS_BODY, fragmentShader: FS_BODY, uniforms: uni(seed, { uGlow: { value: glow }, uBow: { value: bow } }),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
    const b = mk(0), g = mk(1); b.renderOrder = 6; g.renderOrder = 7; b.frustumCulled = g.frustumCulled = false; return [b, g];
  };
  // trăng phụ: khung con trong khung trăng chính (X ngang, Y lên, Z = hướng bay): lưng (X con) = hướng bay
  const SIDE_ROT = [new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)),   // đứng, nhìn ngang thấy
                    new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))];   // nằm, nhìn trên xuống thấy
  const pool = [];
  for (let k = 0; k < max; k++) {
    const seed = k * 3.7;
    const [body, glow] = bodyPair(seed, mode === "along" ? 0 : BOW);    // "along": lưng trăng (X) đã là hướng bay -> không cần vồng
    const trail = new THREE.Mesh(gSmear, new THREE.ShaderMaterial({ vertexShader: VS_SMEAR, fragmentShader: FS_SMEAR,
      uniforms: uni(seed, { uLen: { value: 0 }, uBack: { value: mode === "along" ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1) }, uBow: { value: mode === "along" ? 0 : BOW } }),
      transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    trail.frustumCulled = false; trail.renderOrder = 5;
    const g = new THREE.Group(); g.add(trail, body, glow); g.visible = false; scene.add(g);
    const mats = [body.material, glow.material, trail.material], side = [];
    if (cross) SIDE_ROT.forEach((M, i) => {
      const sg = new THREE.Group(); sg.quaternion.setFromRotationMatrix(M);
      const pair = bodyPair(seed + 11 + i * 5, 0); sg.add(...pair); g.add(sg);
      for (const m of pair) { mats.push(m.material); side.push(m.material); }
    });
    pool.push({ alive: false, g, mats, side, trailU: trail.material.uniforms,
      pos: new THREE.Vector3(), o: new THREE.Vector3(), dir: new THREE.Vector3(), q: new THREE.Quaternion(), dist: 0, t: 0, radius: size, acc: 0 });
  }
  const SP = createSmokePuffs(scene, { count: puffs, core, rim });          // khói chung (lib3d/smokepuffs.js)
  const _a = new THREE.Vector3();
  function puff(W, s) {                                                 // 1 cụm khói ở điểm ngẫu nhiên trên lưng / thân trăng
    const t = Math.random() * 2 - 1, a = t * THETA, r = 1 - THICK * (1 - t * t) * Math.random() * 0.8;
    _a.set(Math.cos(a) * r - 0.4, Math.sin(a) * r, mode === "along" ? 0 : BOW * (1 - t * t)).multiplyScalar(s).applyQuaternion(W.q).add(W.pos);
    SP.emit(_a, (Math.random() - 0.5) * 1.2 + W.dir.x * speed * 0.06, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.2 + W.dir.z * speed * 0.06,
      s * (0.45 + Math.random() * 0.5), 0.6 + Math.random() * 0.6);
  }

  let next = 0;
  const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();
  const CW = {
    fire(origin, forward, swingDir = up) {
      const W = pool[next]; next = (next + 1) % max;
      _z.copy(forward).normalize();
      if (mode === "along") {
        _x.copy(_z);                                                        // lưng trăng = hướng bay
        // nghiêng THEO ĐƯỜNG KIẾM: trục dọc trăng = hướng vung kiếm bỏ phần dọc hướng bay (chém chéo -> trăng chéo, chém dọc -> trăng đứng)
        _y.copy(swingDir).addScaledVector(_x, -swingDir.dot(_x));
        if (_y.lengthSq() < 1e-4) _y.copy(up).addScaledVector(_x, -_x.y);   // vung đúng theo hướng bay: dựng đứng
        _y.normalize(); if (_y.y < 0) _y.negate();                          // trăng đối xứng trên dưới: luôn lấy chiều hướng lên
        _z.crossVectors(_x, _y);
        W.lean = Math.atan2(_w.crossVectors(up, _x).normalize().dot(_y) * -1, _y.y);   // góc nghiêng so với đứng (rad, để ghi / thử)
      } else if (mode === "facing") {
        _y.copy(up).addScaledVector(_z, -_z.y).normalize(); _x.crossVectors(_y, _z);
        const side = swingDir.dot(_x), lean = Math.max(-0.35, Math.min(0.35, side * 0.5));
        _y.applyAxisAngle(_z, -lean); _x.crossVectors(_y, _z);
        if (side < 0) { _x.negate(); _y.negate(); }                         // lưng trăng về phía kiếm vung tới (hình đối xứng trên dưới)
      } else {
        _y.copy(swingDir).addScaledVector(_z, -swingDir.dot(_z));
        if (_y.lengthSq() < 1e-4) _y.crossVectors(up, _z);
        _y.normalize(); _x.crossVectors(_y, _z);
        if (_x.y < -0.05) { _x.negate(); _y.negate(); }
      }
      W.q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      W.o.copy(origin); W.pos.copy(origin); W.dir.copy(forward).normalize(); W.dist = 0; W.t = 0; W.acc = 0; W.alive = true;
      W.g.quaternion.copy(W.q); W.g.position.copy(origin); W.g.visible = true;
      return W;
    },
    update(dt) {
      if (dt <= 0) return;
      for (const W of pool) {
        if (!W.alive) continue;
        W.t += dt; W.dist = Math.min(range, W.dist + speed * dt); W.pos.copy(W.o).addScaledVector(W.dir, W.dist);
        const k = W.dist / range, s = size * (1 + (grow - 1) * Math.min(1, k * 1.5)); W.radius = s;
        if (groundY != null) {
          const gy = typeof groundY === "function" ? groundY(W.pos.x, W.pos.z) : groundY;
          _y.set(0, 1, 0).applyQuaternion(W.q); const reach = s * (Math.abs(_y.y) * 0.98 + 0.1);   // nửa chiều cao trăng theo phương đứng
          W.pos.y = Math.max(W.pos.y, gy + reach + 0.15);
        }
        const op = Math.min(1, W.t / 0.06) * (1 - Math.max(0, (k - 0.8) / 0.2));
        W.g.position.copy(W.pos); W.g.scale.setScalar(s);
        for (const m of W.mats) { m.uniforms.uTime.value = W.t; m.uniforms.uOpacity.value = op; }
        for (const m of W.side) m.uniforms.uOpacity.value = op * crossOpacity;
        W.trailU.uLen.value = Math.min(W.dist, smear) / s;                  // đơn vị bán kính (nhóm đã phóng s)
        for (W.acc += dt * puffRate; W.acc >= 1; W.acc--) puff(W, s);
        const hit = onMove?.(W) === true;
        if (hit || W.dist >= range) {
          W.alive = false; W.g.visible = false;
          for (let i = 0; i < 14; i++) puff(W, s * 1.2);                    // vỡ: bung khói
          onEnd?.(W, hit ? "hit" : "range");
        }
      }
      SP.update(dt);
    },
    setViewport(heightPx) { SP.setViewport(heightPx); },
    get puffs() { return SP.live; },
    clear() { for (const W of pool) { W.alive = false; W.g.visible = false; } SP.clear(); },
    dispose() { for (const W of pool) { for (const m of W.mats) m.dispose(); W.g.removeFromParent(); } gBody.dispose(); gSmear.dispose(); SP.dispose(); pool.length = 0; },
  };
  return CW;
}
