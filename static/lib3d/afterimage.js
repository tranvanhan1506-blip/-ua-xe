// BÓNG MỜ (tàn ảnh) khi chém / lướt: chụp dáng nhân vật (cả lưới có xương) thành bóng màu trong suốt, mờ dần.
// Dùng chung cho mọi tướng / quái (three r160: SkinnedMesh tự skinning, không cần cờ material).
//   const AI = createAfterimage(scene, { color: 0xff2040 });
//   AI.on(root, 0.15)                 // phát bóng từ nhân vật root trong 0,15 s (gọi lại để kéo dài)
//   AI.watch(root, probe, { minSpeed: 5, tipLocal })   // tự phát khi điểm tipLocal của probe (vd xương lưỡi kiếm) chạy nhanh hơn minSpeed m/s
//   AI.update(dt)                     // mỗi khung
//   AI.clear() / AI.dispose()
// Mỗi bóng dùng lại geometry gốc + 1 bản chụp ma trận xương (ảnh xương riêng) -> không tốn bộ nhớ lưới; số bóng cố định (vòng quay).
import { THREE } from "./core.js";

export function createAfterimage(scene, { color = 0xb0102c, count = 6, life = 0.3, every = 0.04, opacity = 0.32, additive = false, smoke = false } = {}) {
  // smoke: bóng loang lổ như khói (nhiễu theo vị trí thế giới, trôi lên, càng mờ càng rách) - vd đen khói { color: 0x0b0b12, opacity: 0.55, smoke: true }
  const uT = { value: 0 };
  // additive: cộng sáng (đẹp trên nền tối, nền trời sáng thì trắng bệch) -> mặc định bóng đỏ thẫm trong suốt
  const slots = [];                                                       // mỗi ô: { t, mat, ghosts: Map(nguồn -> bóng), group }
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 });             // đẩy bóng ra sau 1 chút: chỗ trùng người thật -> người thật nằm trên (không phủ đỏ cả người)
    if (smoke) {
      mat.userData.uK = { value: 1 };
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uT = uT; sh.uniforms.uK = mat.userData.uK;
        sh.vertexShader = `varying vec3 vAiW;
` + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
 vAiW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
        sh.fragmentShader = `varying vec3 vAiW; uniform float uT, uK;
float aiH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float aiN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(aiH(i), aiH(i + vec3(1,0,0)), f.x), mix(aiH(i + vec3(0,1,0)), aiH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(aiH(i + vec3(0,0,1)), aiH(i + vec3(1,0,1)), f.x), mix(aiH(i + vec3(0,1,1)), aiH(i + vec3(1,1,1)), f.x), f.y), f.z); }
` + sh.fragmentShader.replace("#include <dithering_fragment>", `#include <dithering_fragment>
  vec3 sp = vAiW * 5.0 - vec3(0.0, uT * 1.5, 0.0);
  float sm = aiN(sp) * 0.6 + aiN(sp * 2.7 + 3.1) * 0.4;
  gl_FragColor.a *= smoothstep(1.0 - uK * 0.9, 1.15 - uK * 0.9, sm + 0.25);`);   // uK 1 (mới) -> gần đặc; 0 (sắp tan) -> chỉ còn sợi khói
      };
    }
    const group = new THREE.Group(); group.visible = false; scene.add(group);
    slots.push({ t: 1e9, mat, ghosts: new Map(), group });
  }
  let next = 0;
  const emitters = new Map();                                             // root -> { left, acc }
  const watchers = [];
  const _p = new THREE.Vector3();

  function ghostOf(slot, src) {
    let g = slot.ghosts.get(src);
    if (g) return g;
    if (src.isSkinnedMesh) {
      const s0 = src.skeleton, sk = new THREE.Skeleton(s0.bones, s0.boneInverses);
      sk.computeBoneTexture(); sk.update = () => {};                      // bản chụp đứng yên: renderer gọi update mỗi khung -> bỏ qua
      g = new THREE.SkinnedMesh(src.geometry, slot.mat);
      g.bindMode = src.bindMode; g.bindMatrix.copy(src.bindMatrix); g.bindMatrixInverse.copy(src.bindMatrixInverse); g.skeleton = sk;
    } else g = new THREE.Mesh(src.geometry, slot.mat);
    g.matrixAutoUpdate = false; g.frustumCulled = false; g.renderOrder = 4; g.castShadow = false;
    slot.group.add(g); slot.ghosts.set(src, g);
    return g;
  }

  function snap(root) {
    const slot = slots[next]; next = (next + 1) % count;
    for (const g of slot.ghosts.values()) g.visible = false;
    root.updateWorldMatrix(true, true);
    root.traverseVisible((o) => {
      if (!o.isMesh || o.userData.noAfterimage || !(o.layers.mask & 1)) return;   // lưới ẩn bằng lớp vẽ (vd kiếm đang cất) -> không chụp
      const g = ghostOf(slot, o); g.visible = true;
      g.matrix.copy(o.matrixWorld); g.matrixWorld.copy(o.matrixWorld);
      if (o.isSkinnedMesh) {
        o.skeleton.update();                                              // ma trận xương chỉ được tính lúc vẽ -> tính lại theo dáng hiện tại (không thì chụp dáng khung trước)
        const n = o.skeleton.bones.length * 16, sk = g.skeleton;
        sk.boneMatrices.set(o.skeleton.boneMatrices.subarray(0, n)); sk.boneTexture.needsUpdate = true;
        g.bindMatrixInverse.copy(o.bindMatrixInverse);
      }
    });
    slot.t = 0; slot.group.visible = true;
  }

  const AI = {
    on(root, sec = 0.15) { const e = emitters.get(root); if (e) e.left = Math.max(e.left, sec); else emitters.set(root, { left: sec, acc: every }); },
    watch(root, probe, { minSpeed = 5, tipLocal = new THREE.Vector3(), hold = 0.08 } = {}) {
      const w = { root, probe, minSpeed, tipLocal: tipLocal.clone(), hold, last: null, enabled: true }; watchers.push(w); return w;
    },
    update(dt) {
      if (dt <= 0) return;
      uT.value += dt;
      for (const w of watchers) {
        if (!w.enabled || !w.probe) continue;
        w.probe.updateWorldMatrix(true, false); w.probe.localToWorld(_p.copy(w.tipLocal));
        if (w.last && _p.distanceTo(w.last) / dt > w.minSpeed) AI.on(w.root, w.hold);
        (w.last ??= new THREE.Vector3()).copy(_p);
      }
      for (const [root, e] of emitters) {
        e.acc += dt;
        if (e.acc >= every) { e.acc = 0; snap(root); }
        if ((e.left -= dt) <= 0) emitters.delete(root);
      }
      for (const s of slots) {
        if (!s.group.visible) continue;
        s.t += dt; const k = 1 - s.t / life;
        if (k <= 0) { s.group.visible = false; continue; }
        s.mat.opacity = opacity * (smoke ? k : k * k); if (smoke) s.mat.userData.uK.value = k;
      }
    },
    setColor(c) { for (const s of slots) s.mat.color.set(c); },
    clear() { emitters.clear(); for (const s of slots) { s.group.visible = false; s.t = 1e9; } for (const w of watchers) w.last = null; },
    dispose() {
      for (const s of slots) { for (const g of s.ghosts.values()) g.skeleton?.boneTexture?.dispose(); s.mat.dispose(); s.group.removeFromParent(); }
      slots.length = 0; emitters.clear(); watchers.length = 0;
    },
  };
  return AI;
}
