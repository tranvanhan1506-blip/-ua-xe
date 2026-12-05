// =====================================================================
// impostor.js - Mức "RẤT XA" cho thú / quái vật: mỗi con thay bằng 1 tấm ảnh phẳng quay về camera,
// ảnh chụp sẵn từ `views` hướng quanh con vật (chọn ảnh theo hướng con vật đang quay mặt),
// cả loài vẽ 1 lệnh (InstancedMesh), mỗi con 2 tam giác.
//   const imp = createImpostors(renderer, scene, { views: 8, frame: 128 });
//   imp.add(obj)   -> chụp (lần đầu của loài: obj.userData.impostorKey) rồi hiện tấm ảnh thay cho obj
//   imp.remove(obj) · imp.update() mỗi khung hình (chép vị trí / hướng / cỡ từ obj.matrixWorld)
//   imp.tint.set(r, g, b) -> nhân màu (đêm tối đi...)
// Dùng qua lod.js (createLod(..., { renderer, scene, veryFar })): xa hơn veryFar thì đổi sang tấm ảnh.
// Ảnh chụp bằng chính renderer của map vào ảnh nền card đồ hoạ (half float) - không đọc ra, không lưu file (~vài ms / loài).
// Quy ước: con vật mặt hướng +x, gốc ở chân, xoay quanh trục y (rotation.y).
// =====================================================================
import { THREE } from "./core.js";

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iYS;              // hướng (rotation.y), cỡ
uniform float uHalf, uCy, uViews;
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vec2 t = cameraPosition.xz - iPos.xz;
  float tl = length(t);
  t = tl > 1e-4 ? t / tl : vec2(1.0, 0.0);
  vec3 right = vec3(t.y, 0.0, -t.x);
  float c = cos(iYS.x), s = sin(iYS.x);
  float a = atan(s * t.x + c * t.y, c * t.x - s * t.y);       // hướng camera nhìn từ phía con vật (toạ độ của con vật)
  float idx = mod(floor(a / (6.2831853 / uViews) + 0.5), uViews);
  vUv = vec2((idx + uv.x) / uViews, uv.y);
  vec3 wp = iPos + right * (position.x * 2.0 * uHalf * iYS.y) + vec3(0.0, (uCy + position.y * 2.0 * uHalf) * iYS.y, 0.0);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uTint;
varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 c = texture2D(uMap, vUv);
  if (c.a < 0.5) discard;
  gl_FragColor = vec4(c.rgb / max(c.a, 0.5) * uTint, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createImpostors(renderer, scene, { views = 8, frame = 128, elev = 0.12 } = {}) {
  const kinds = new Map(), of = new Map();                  // key -> loại; obj -> loại
  const tint = new THREE.Color(1, 1, 1);
  const group = new THREE.Group();
  group.name = "impostors";
  scene.add(group);
  // cảnh chụp riêng: trời + 1 đèn đi theo camera chụp (mọi hướng sáng đều nhau)
  const bakeScene = new THREE.Scene(), hemi = new THREE.HemisphereLight(0xdfe8f0, 0x6a6250, 2.0), sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
  bakeScene.add(hemi, sun, sun.target);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  const box = new THREE.Box3(), size = new THREE.Vector3();

  function bake(obj, key) {
    // tạm đưa con vật về gốc toạ độ, không xoay, cỡ 1 (ảnh dùng chung cho mọi cỡ / hướng)
    const parent = obj.parent, P = obj.position.clone(), Q = obj.quaternion.clone(), S = obj.scale.clone(), vis = obj.visible;
    bakeScene.add(obj);
    obj.position.set(0, 0, 0); obj.quaternion.identity(); obj.scale.set(1, 1, 1); obj.visible = true;
    obj.updateMatrixWorld(true);
    box.setFromObject(obj); box.getSize(size);
    const r = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
    const half = Math.max(size.y / 2, r) * 1.06, cy = (box.min.y + box.max.y) / 2, D = half * 4 + 2;
    const rt = new THREE.WebGLRenderTarget(frame * views, frame, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near: 0.01, far: D * 2 });
    cam.updateProjectionMatrix();
    const old = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadow: renderer.shadowMap.enabled };
    renderer.autoClear = false; renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
    rt.scissorTest = true;
    for (let i = 0; i < views; i++) {
      const a = (i / views) * Math.PI * 2;
      cam.position.set(Math.cos(a) * Math.cos(elev) * D, cy + Math.sin(elev) * D, Math.sin(a) * Math.cos(elev) * D);
      cam.lookAt(0, cy, 0);
      sun.position.copy(cam.position).add(new THREE.Vector3(0, D, 0)); sun.target.position.set(0, cy, 0);
      rt.viewport.set(i * frame, 0, frame, frame); rt.scissor.set(i * frame, 0, frame, frame);
      renderer.setRenderTarget(rt);
      renderer.render(bakeScene, cam);
    }
    rt.scissorTest = false;
    renderer.setRenderTarget(old.rt); renderer.autoClear = old.auto; renderer.setClearColor(old.color, old.alpha); renderer.shadowMap.enabled = old.shadow;
    // trả con vật về chỗ cũ
    if (parent) parent.add(obj); else bakeScene.remove(obj);
    obj.position.copy(P); obj.quaternion.copy(Q); obj.scale.copy(S); obj.visible = vis;
    obj.updateMatrixWorld(true);

    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null }, uTint: { value: tint }, uHalf: { value: half }, uCy: { value: cy }, uViews: { value: views } }]),
      vertexShader: VERT, fragmentShader: FRAG, fog: true,
    });
    mat.uniforms.uMap.value = rt.texture;
    mat.uniforms.uTint.value = tint;
    const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
    const k = { key, rt, mat, geo, list: [], cap: 0, mesh: null };
    grow(k, 32);
    k.mesh = new THREE.Mesh(geo, mat);
    k.mesh.frustumCulled = false;
    group.add(k.mesh);
    kinds.set(key, k);
    return k;
  }
  function grow(k, cap) {
    k.cap = cap;
    const pos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), ys = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    pos.setUsage(THREE.DynamicDrawUsage); ys.setUsage(THREE.DynamicDrawUsage);
    k.geo.setAttribute("iPos", pos); k.geo.setAttribute("iYS", ys);
  }

  function add(obj) {
    if (of.has(obj)) return true;
    const key = obj.userData.impostorKey;
    if (!key) return false;
    const k = kinds.get(key) ?? bake(obj, key);
    k.list.push(obj); of.set(obj, k);
    if (k.list.length > k.cap) grow(k, k.cap * 2);
    return true;
  }
  function remove(obj) {
    const k = of.get(obj);
    if (!k) return;
    const i = k.list.indexOf(obj);
    if (i >= 0) { k.list[i] = k.list[k.list.length - 1]; k.list.pop(); }
    of.delete(obj);
  }
  function update() {
    for (const k of kinds.values()) {
      const n = k.list.length, P = k.geo.attributes.iPos, Y = k.geo.attributes.iYS;
      for (let i = 0; i < n; i++) {
        const e = k.list[i].matrixWorld.elements, s = Math.hypot(e[0], e[1], e[2]);
        P.array[i * 3] = e[12]; P.array[i * 3 + 1] = e[13]; P.array[i * 3 + 2] = e[14];
        Y.array[i * 2] = Math.atan2(-e[2], e[0]); Y.array[i * 2 + 1] = s;
      }
      k.geo.instanceCount = n;
      k.mesh.visible = n > 0;
      if (n) { P.needsUpdate = true; Y.needsUpdate = true; }
    }
  }
  return { add, remove, update, tint, group, has: (obj) => of.has(obj), stats: () => [...kinds.values()].map((k) => `${k.key}:${k.list.length}`) };
}
