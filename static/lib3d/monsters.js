// Thư viện quái vật. Gọi: makeMonster("dragon" | "kaiju" | "trex" | "giga" | "spino" | "raptor" | "trike" | "ankylo", { size, seed, color })
// -> group con quái vật (kaiju ở kaiju.js, khủng long ở dinosaurs.js).
// Quy ước giống thư viện thú: mét, đầu hướng +x, chân chạm đất y = 0, bên phải +z.
// Mỗi con có:
//   userData.en / userData.vi    - tên tiếng Anh / tiếng Việt
//   userData.update(dt, t)       - gọi mỗi khung hình: thở, ngó quanh, chớp mắt, vẫy đuôi...
//   userData.mode                - "idle" (đứng yên) | "walk" (đi bộ, userData.speed m/s) | "fly" (cất cánh rồi bay; đổi mode khác thì hạ cánh)
//   userData.velocity            - tốc độ đang đi / bay (đã nhân cỡ): chương trình gọi dời con quái vật theo hướng +x của nó
//   userData.altitude            - độ cao đang bay (đã nhân cỡ): chương trình gọi đặt position.y = mặt đất + altitude
//   userData.roar()              - gầm;  userData.breathe(giây) - phun lửa / lửa tím / băng tuỳ màu (userData.breath)
//   userData.sound = createSound() (sound.js) để có tiếng gầm, tiếng phun, tiếng đập cánh;  userData.dispose() khi bỏ con quái vật
//
// Cách dựng (chi tiết hơn thú thường):
//   - thân là MỘT lớp da liền dựng từ bộ xương + khối cơ (anatomy.js), da cử động theo xương
//   - vảy vẽ bằng shader từng chiếc (gờ nổi, kẽ tối, mỗi vảy đậm nhạt khác nhau), bụng có khoanh vảy to theo dọc thân
//     (nhìn xa thì vảy mờ dần, không bị nhiễu lấm tấm)
//   - sừng có ngấn, gai lưng, vuốt, răng là hình riêng sắc nét gắn vào xương
//   - mắt có tròng hổ phách vân tia, con ngươi dọc, giác mạc bóng, mí trên / dưới chớp được
import { THREE } from "./core.js";
import { buildCreature, fbm3, noise3, reportSkin, skinField } from "./anatomy.js";
import { dilate } from "./uvatlas.js";
import { cachedPixels } from "./texcache.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createBreath } from "./breath.js";
import { kaiju, KAIJU_COLORS } from "./kaiju.js";                     // quái vật khổng lồ kiểu Godzilla (file riêng)
import { dinosaur, DINOS, DINO_COLORS } from "./dinosaurs.js";       // khủng long (file riêng)

const C = (h) => new THREE.Color(h);
const mixc = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const V = (a) => new THREE.Vector3(...a);
const lerpTo = (o, k, v, f) => { o[k] += (v - o[k]) * f; };

// =====================================================================
// Vật liệu da vảy: thuộc tính đỉnh ext = [độ "bụng" 0..1, toạ độ khoanh bụng, số vảy / mét (0 = không vẽ vảy)]
// =====================================================================
const SCALE_VERT = /* glsl */ `
attribute vec3 ext;   // [độ "bụng" 0..1, toạ độ khoanh bụng, 1 + bậc cỡ vảy (12 * 2^bậc vảy / mét; 0 = không vẽ vảy)]
varying vec3 vExt;
varying vec3 vRest;
`;
const SCALE_FRAG = /* glsl */ `
uniform float uBump;
varying vec3 vExt;
varying vec3 vRest;
vec3 dgHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// Vảy: ô Voronoi 3D -> (độ cao 0..1: vảy lợp như ngói - mép phía đuôi nhô lên, kẽ vảy trũng; mã ngẫu nhiên của vảy)
vec2 dgScales(vec3 p) {
  vec3 i = floor(p), f = fract(p), id = vec3(0.0), nr = vec3(0.0);
  float d1 = 9.0, d2 = 9.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z)), r = g + dgHash(i + g) * 0.8 + 0.1 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = i + g; nr = r; } else if (d < d2) d2 = d;
  }
  d1 = sqrt(d1); d2 = sqrt(d2);
  float tilt = clamp(0.5 + 0.7 * nr.x, 0.0, 1.0);
  return vec2(smoothstep(0.0, 0.2, d2 - d1) * (0.4 + 0.6 * tilt), dgHash(id * 1.7).x);
}
// Vảy cỡ thay đổi mượt: hoà 2 bậc cỡ cố định gần nhất (đổi cỡ đột ngột sẽ thành đường nứt)
// trả (độ cao, mã vảy, độ cao tại điểm ảnh bên phải, độ cao tại điểm ảnh bên trên) - đã mờ dần khi vảy nhỏ hơn điểm ảnh
vec4 dgScaleLevel(vec3 p, vec3 px, vec3 py, float freq) {
  vec3 q = p * freq * vec3(0.85, 1.0, 1.0), qx = px * freq * vec3(0.85, 1.0, 1.0), qy = py * freq * vec3(0.85, 1.0, 1.0);
  float fade = 1.0 - smoothstep(0.15, 0.5, length(abs(qx) + abs(qy)));
  if (fade <= 0.0) return vec4(0.0, 0.5, 0.0, 0.0);
  vec2 sc = dgScales(q);
  return vec4(sc.x * fade, mix(0.5, sc.y, fade), dgScales(q + qx).x * fade, dgScales(q + qy).x * fade);
}
vec4 dgScaleMix(vec3 p, vec3 px, vec3 py, float level) {
  if (level < 0.5) return vec4(0.0, 0.5, 0.0, 0.0);
  float L = max(level - 1.0, 0.0), L0 = floor(L), t = smoothstep(0.15, 0.85, L - L0);
  vec4 a = t < 0.99 ? dgScaleLevel(p, px, py, 12.0 * exp2(L0)) : vec4(0.0);
  vec4 b = t > 0.01 ? dgScaleLevel(p, px, py, 12.0 * exp2(L0 + 1.0)) : vec4(0.0);
  return mix(a, b, t);
}
// Khoanh vảy bụng: độ cao theo toạ độ dọc thân
float dgPlate(float b) { float band = fract(b); return smoothstep(0.0, 0.13, band) * (1.0 - smoothstep(0.78, 1.0, band)) * (0.75 + 0.25 * sin(band * 3.1416)); }
// Làm lồi lõm pháp tuyến theo độ dốc của độ cao trên màn hình (giống bump map)
vec3 dgPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 sx = dFdx(surfPos), sy = dFdy(surfPos), r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;
export function scaleMaterial({ bump = 0.012, rough = 0.6, sheen = 0xffe2b0 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: rough, metalness: 0, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new THREE.Color(sheen), clearcoat: 0.18, clearcoatRoughness: 0.4 });
  m.userData.uBump = { value: bump };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBump = m.userData.uBump;
    sh.vertexShader = SCALE_VERT + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vRest = position; vExt = ext;");
    sh.fragmentShader = SCALE_FRAG + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
  float pu = vExt.y, pux = dFdx(pu), puy = dFdy(pu);
  float pFade = 1.0 - smoothstep(0.2, 0.6, abs(pux) + abs(puy));
  float pw = clamp(vExt.x, 0.0, 1.0);
  // độ cao tại điểm này và 2 điểm ảnh bên cạnh (tính thẳng, không dùng dFdx của độ cao -> không bị vỡ ô vuông)
  vec3 rx = dFdx(vRest), ry = dFdy(vRest);
  vec4 sc = pw < 0.99 ? dgScaleMix(vRest, rx, ry, vExt.z) : vec4(0.0, 0.5, 0.0, 0.0);
  float hP = pw > 0.01 ? dgPlate(pu) : 0.0;
  float gH = mix(sc.x, hP * pFade, pw);
  float gHx = mix(sc.z, pw > 0.01 ? dgPlate(pu + pux) * pFade : 0.0, pw);
  float gHy = mix(sc.w, pw > 0.01 ? dgPlate(pu + puy) * pFade : 0.0, pw);
  float sFade = step(0.5, vExt.z);
  float shS = mix(1.0, (0.55 + 0.45 * sc.x) * (0.86 + 0.28 * sc.y), sFade);   // kẽ vảy tối, mỗi vảy đậm nhạt khác nhau
  float shP = mix(1.0, 0.68 + 0.32 * hP, pFade);
  diffuseColor.rgb *= mix(shS, shP, pw);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + (0.5 - sc.x) * 0.4 * sFade * (1.0 - pw), 0.25, 1.0);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
  float depth = uBump * mix(clamp(1.15 / exp2(max(vExt.z - 1.0, 0.0)), 0.45, 1.3), 1.5, pw);
  normal = dgPerturb(-vViewPosition, normal, vec2(gHx - gH, gHy - gH) * depth, faceDirection);`);
  };
  m.customProgramCacheKey = () => "monster-scales";
  return m;
}

// ---------------------------------------------------------------------
// Vảy NƯỚNG SẴN thành ảnh (nhẹ hơn shader vảy ~3 lần khi quái che kín màn hình - đo kaiju: 23 -> 74 FPS):
// da phải dựng với buildCreature({ texture }) (có UV + ảnh màu nền). Card đồ hoạ vẽ lưới da trải phẳng theo UV bằng ĐÚNG
// công thức vảy ở trên -> ảnh màu (nền x kẽ vảy / khoanh bụng) + ảnh nổi; lúc chơi chỉ dùng MeshStandardMaterial đọc 2 ảnh.
// Ở xa (lod.js): da thô tô màu theo đỉnh, không vảy. Ảnh lưu file như da thú (tools/bake_skins.py): <skinKey>-s / -sn.
//   scaleSkin(mesh, { bump, rough }) -> vật liệu gần (thay cho mesh.material = scaleMaterial(...))
// ---------------------------------------------------------------------
let bakeGL = null;
const scaleCache = new Map();
function gpuBakeScales(geo, map, size, bump) {
  bakeGL ??= new THREE.WebGLRenderer({ antialias: false, alpha: true });
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uBump: { value: bump }, uMode: { value: 0 } },
    side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    vertexShader: SCALE_VERT + `varying vec2 vUv;
void main() { vRest = position; vExt = ext; vUv = uv; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`,
    fragmentShader: SCALE_FRAG + `uniform sampler2D uMap; uniform int uMode; varying vec2 vUv;
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  float pu = vExt.y, pux = dFdx(pu), puy = dFdy(pu);
  float pFade = 1.0 - smoothstep(0.2, 0.6, abs(pux) + abs(puy));
  float pw = clamp(vExt.x, 0.0, 1.0);
  vec3 rx = dFdx(vRest), ry = dFdy(vRest);
  vec4 sc = pw < 0.99 ? dgScaleMix(vRest, rx, ry, vExt.z) : vec4(0.0, 0.5, 0.0, 0.0);
  float hP = pw > 0.01 ? dgPlate(pu) : 0.0;
  float gH = mix(sc.x, hP * pFade, pw);
  float gHx = mix(sc.z, pw > 0.01 ? dgPlate(pu + pux) * pFade : 0.0, pw);
  float gHy = mix(sc.w, pw > 0.01 ? dgPlate(pu + puy) * pFade : 0.0, pw);
  float sFade = step(0.5, vExt.z);
  if (uMode == 0) {
    float shS = mix(1.0, (0.55 + 0.45 * sc.x) * (0.86 + 0.28 * sc.y), sFade);
    float shP = mix(1.0, 0.68 + 0.32 * hP, pFade);
    gl_FragColor = vec4(toSRGB(clamp(texture2D(uMap, vUv).rgb * mix(shS, shP, pw), 0.0, 1.0)), 1.0);
  } else {
    // độ dốc trên 1 điểm ảnh / cỡ 1 điểm ảnh (m) = độ nghiêng mặt da (giống dgPerturb trên màn hình)
    float depth = uBump * mix(clamp(1.15 / exp2(max(vExt.z - 1.0, 0.0)), 0.45, 1.3), 1.5, pw);
    vec2 sl = vec2((gHx - gH) / max(length(rx), 1e-5), (gHy - gH) / max(length(ry), 1e-5)) * depth;
    gl_FragColor = vec4(normalize(vec3(-sl, 1.0)) * 0.5 + 0.5, 1.0);
  }
}`,
  });
  const mesh = new THREE.Mesh(geo, mat), scene = new THREE.Scene(), cam = new THREE.Camera();
  mesh.frustumCulled = false; scene.add(mesh);
  const out = [];
  bakeGL.setClearColor(0x000000, 0);
  const rtN = new THREE.WebGLRenderTarget(size >> 1, size >> 1, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false });
  for (const mode of [0, 1]) {                                          // 0: ảnh màu (cỡ đủ) · 1: ảnh nổi (nửa cỡ - đủ nét, nhẹ 4 lần)
    const R = mode ? rtN : rt, n = mode ? size >> 1 : size;
    mat.uniforms.uMode.value = mode;
    bakeGL.setRenderTarget(R); bakeGL.clear(); bakeGL.render(scene, cam);
    const buf = new Uint8Array(n * n * 4);
    bakeGL.readRenderTargetPixels(R, 0, 0, n, n, buf);
    out.push(dilate(buf, n, 6));
  }
  bakeGL.setRenderTarget(null); rt.dispose(); rtN.dispose(); mat.dispose();
  return out;
}
const dataTex = (px, size, srgb) => {
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
};
export function scaleSkin(mesh, { bump = 0.012, rough = 0.7, sheen = 0xffe2b0 } = {}) {
  const geo = mesh.geometry, map = mesh.material.map, key = mesh.userData.skinKey;
  if (!geo.attributes.uv || !map || !geo.attributes.ext) { mesh.material = scaleMaterial({ bump, rough, sheen }); return mesh.material; }
  const size = map.userData.size ?? map.image.width, ck = key + "|" + bump;
  let S = scaleCache.get(ck);
  if (!S) {
    let col = key && cachedPixels(key + "-s"), nrm = key && cachedPixels(key + "-sn");
    if (!col || !nrm) {
      const t0 = performance.now();
      [col, nrm] = gpuBakeScales(geo, map, size, bump);
      if (key) { reportSkin(key + "-s", col, size); reportSkin(key + "-sn", nrm, size >> 1); }
      console.log(`[vảy nướng sẵn] ${key}: ${size}px, ${Math.round(performance.now() - t0)} ms`);
    }
    const near = new THREE.MeshStandardMaterial({ map: dataTex(col, size, true), normalMap: dataTex(nrm, Math.round(Math.sqrt(nrm.length / 4)), false), roughness: rough, metalness: 0 });
    const far = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
    S = { near, far };
    scaleCache.set(ck, S);
    map.dispose();                                                      // ảnh màu nền đã nằm trong ảnh vảy
  }
  mesh.material = S.near;
  mesh.userData.matHi = S.near;
  if (mesh.userData.geoLo) mesh.userData.matLo = S.far;
  return S.near;
}

// =====================================================================
// Chi tiết sắc nét gắn vào xương (sừng, gai, vuốt, răng): dựng hình theo toạ độ con vật, gộp theo xương
// =====================================================================
const keratin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0 });
function paintY(geo, f, cBase, cTip, pow = 1.5) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), a = C(cBase), b = C(cTip);
  for (let i = 0; i < p.count; i++) { const c = mixc(a, b, Math.pow(Math.max(0, Math.min(1, f(i))), pow)); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
}
// Gai / răng nhọn dạng lưỡi: gốc ở base, mũi theo hướng dir, cong về phía back, dẹt theo bề ngang (flat < 1)
// GEO_K < 1: đang dựng bản nhẹ (rồng lite) -> gai, sừng, răng, mắt ít mặt hơn (chỉ trong lúc dựng, xong trả về 1)
let GEO_K = 1;
export function pointGeo(base, dir, back, h, w, { flat = 0.45, bend = 0.3, cBase = 0xb89464, cTip = 0x3e2c1c, seg = 8 } = {}) {
  const g = new THREE.ConeGeometry(w, h, GEO_K < 1 ? Math.max(3, Math.round(seg * GEO_K * 1.5)) : seg, GEO_K < 1 ? 2 : 5, true);
  g.translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = p.getY(i) / h; p.setXYZ(i, p.getX(i) - bend * h * f * f, p.getY(i), p.getZ(i) * flat); }
  paintY(g, (i) => p.getY(i) / h, cBase, cTip);
  const Y = V(dir).normalize(), B = V(back).normalize();
  const X = B.sub(Y.clone().multiplyScalar(B.dot(Y))).normalize().negate(), Z = new THREE.Vector3().crossVectors(X, Y);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(V(base)));
  g.computeVertexNormals();
  return g;
}
// Sừng / vuốt cong: ống thuôn nhọn qua các điểm, có ngấn (rings 0..1), màu từ gốc tới chóp
export function hornGeo(pts, r0, { tipR = 0, rings = 0, cBase = 0xd9c8a0, cTip = 0x3a2a18, seg = 28, rad = 10, pow = 1.6 } = {}) {
  if (GEO_K < 1) { seg = Math.max(5, Math.round(seg * GEO_K)); rad = Math.max(5, Math.round(rad * Math.sqrt(GEO_K))); }
  const curve = new THREE.CatmullRomCurve3(pts.map(V));
  const g = new THREE.TubeGeometry(curve, seg, r0, rad, false), p = g.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), f = i / seg;
    const k = (tipR + (1 - tipR) * Math.pow(1 - f, 0.8)) * (1 - rings * 0.12 * Math.pow(Math.abs(Math.sin(f * seg * 0.9)), 6) * (1 - f));   // gốc to, chóp nhọn sắc
    for (let j = 0; j <= rad; j++) { const v = i * (rad + 1) + j; p.setXYZ(v, c.x + (p.getX(v) - c.x) * k, c.y + (p.getY(v) - c.y) * k, c.z + (p.getZ(v) - c.z) * k); }
  }
  paintY(g, (v) => Math.floor(v / (rad + 1)) / seg, cBase, cTip, pow);
  g.computeVertexNormals();
  return g;
}
// Gộp các hình theo xương rồi gắn vào xương (hình đang ở toạ độ con vật -> đổi về toạ độ của xương)
function attachParts(parts, { attach, rest }) {
  const byBone = new Map();
  parts.forEach(([bone, geo]) => { if (!byBone.has(bone)) byBone.set(bone, []); byBone.get(bone).push(geo); });
  byBone.forEach((list, bone) => {
    const r = rest[bone];
    const geo = mergeGeometries(list.map((g) => g.translate(-r[0], -r[1], -r[2])));
    const m = new THREE.Mesh(geo, keratin);
    m.castShadow = true;
    attach(bone, m);
  });
}

// =====================================================================
// Mắt bò sát: tròng hổ phách vân tia, con ngươi dọc, giác mạc bóng, mí trên / dưới khép lại khi chớp
// =====================================================================
const irisTex = new Map();
function irisTexture(colors = ["#fff0a0", "#ffc23a", "#d9700e"]) {
  const key = colors.join();
  if (irisTex.has(key)) return irisTex.get(key);
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#2a1a0c"; g.fillRect(0, 0, 256, 256);
  const gr = g.createRadialGradient(128, 128, 8, 128, 128, 110);
  gr.addColorStop(0, colors[0]); gr.addColorStop(0.35, colors[1]); gr.addColorStop(0.75, colors[2]); gr.addColorStop(0.95, "#5a2606"); gr.addColorStop(1, "#2a1206");
  g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 140; i++) {                                         // vân tia toả ra từ con ngươi
    const a = Math.random() * Math.PI * 2, r0 = 20 + Math.random() * 30, r1 = 70 + Math.random() * 40;
    g.strokeStyle = Math.random() < 0.5 ? "rgba(120,50,0,0.35)" : "rgba(255,240,170,0.3)"; g.lineWidth = 1 + Math.random() * 1.5;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); g.lineTo(128 + Math.cos(a + 0.05) * r1, 128 + Math.sin(a + 0.05) * r1); g.stroke();
  }
  g.fillStyle = "#050302"; g.beginPath(); g.ellipse(128, 128, 13, 78, 0, 0, Math.PI * 2); g.fill();   // con ngươi dọc
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  irisTex.set(key, tex);
  return tex;
}
export function reptileEye(r, lidColor = 0x7a5630, iris = undefined, glow = 0xffa040) {
  const e = new THREE.Group();
  const geo = new THREE.SphereGeometry(r, GEO_K < 1 ? 12 : 24, GEO_K < 1 ? 8 : 16), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getZ(i) / r * 0.5, 0.5 + p.getY(i) / r * 0.5);   // ảnh tròng chiếu thẳng từ phía trước (+x)
  const tex = irisTexture(iris);
  e.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: tex, emissive: glow, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 })));
  const lm = new THREE.MeshStandardMaterial({ color: lidColor, roughness: 0.75 });
  const lid = (up) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, GEO_K < 1 ? 10 : 20, GEO_K < 1 ? 5 : 10, 0, Math.PI * 2, up ? 0 : Math.PI / 2, Math.PI / 2), lm); m.castShadow = true; e.add(m); return m; };
  const upper = lid(true), lower = lid(false);
  e.userData.setLid = (k) => { upper.rotation.z = 0.62 - 1.42 * k; lower.rotation.z = -0.95 + 1.75 * k; };   // k: 0 mở, 1 nhắm
  e.userData.setLid(0);
  return e;
}

// =====================================================================
// RỒNG (rồng phương Tây 4 chân, có cánh): dài ~10 m từ mũi tới chóp đuôi, cao tới đỉnh đầu ~3,4 m
// =====================================================================
// Đường giữa thân từ mũi tới chóp đuôi: [x, y, bán kính thân, xương điều khiển đoạn từ điểm này tới điểm sau]
const SPINE = [
  [4.06, 3.18, 0.13, "head"], [2.88, 3.3, 0.26, "neck2"], [2.42, 3.1, 0.31, "neck1"], [2.05, 2.72, 0.38, "neck0"], [1.75, 2.2, 0.47, "chest"],
  [1.1, 1.85, 0.68, "spine"], [0.15, 1.8, 0.64, "hips"], [-0.85, 1.8, 0.6, "hips"], [-1.55, 1.62, 0.47, "tail0"], [-2.2, 1.36, 0.39, "tail1"],
  [-2.85, 1.07, 0.32, "tail2"], [-3.5, 0.8, 0.255, "tail3"], [-4.15, 0.57, 0.2, "tail4"], [-4.8, 0.4, 0.155, "tail5"], [-5.45, 0.3, 0.115, "tail6"],
  [-6.05, 0.26, 0.085, "tail7"], [-6.6, 0.26, 0.035, null],
];
const SEGS = SPINE.slice(0, -1).map((a, i) => {
  const b = SPINE[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  return { a, b, len, T: [dx / len, dy / len], bone: a[3] };
});
let acc = 0; SEGS.forEach((s) => { s.u0 = acc; acc += s.len; });
const SPINE_LEN = acc;
// Đường giữa thân cong mượt (lấy mẫu dày): mỗi mẫu { x, y, u (m tính từ mũi), T (hướng về đuôi), r, bone }
const CURVE = (() => {
  const c = new THREE.CatmullRomCurve3(SPINE.map((q) => new THREE.Vector3(q[0], q[1], 0)), false, "centripetal"), n = 500, out = [];
  let u = 0, prev = null;
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n), t = c.getTangent(i / n);
    if (prev) u += p.distanceTo(prev);
    prev = p;
    const near = SEGS.reduce((b, s) => { const d = Math.hypot(p.x - s.a[0], p.y - s.a[1]); return d < b[0] ? [d, s] : b; }, [Infinity, null]);
    out.push({ x: p.x, y: p.y, u, T: [t.x, t.y], seg: near[1] });
  }
  return out;
})();
// Điểm trên đường giữa thân ứng với (x, y): trung bình mềm của các mẫu gần (không bị nhảy ở chỗ thân cong)
//   -> { u, T (hướng về đuôi), U (hướng lưng), c (điểm), r (bán kính thân), bone }
function spineAt(x, y) {
  let dmin = Infinity;
  const ds = CURVE.map((q) => { const d = Math.hypot(x - q.x, y - q.y); if (d < dmin) dmin = d; return d; });
  let w = 0, u = 0, tx = 0, ty = 0, cx = 0, cy = 0, bi = 0, bw = -1;
  ds.forEach((d, i) => {
    const k = Math.exp(-(d - dmin) / 0.06);
    if (k < 1e-3) return;
    const q = CURVE[i];
    w += k; u += q.u * k; tx += q.T[0] * k; ty += q.T[1] * k; cx += q.x * k; cy += q.y * k;
    if (k > bw) { bw = k; bi = i; }
  });
  u /= w; cx /= w; cy /= w;
  const tl = Math.hypot(tx, ty) || 1, T = [tx / tl, ty / tl];
  const U = T[0] < 0 ? [-T[1], T[0]] : [T[1], -T[0]];               // vuông góc với thân, hướng lên trên
  const s = CURVE[bi].seg, k = Math.max(0, Math.min(1, ((CURVE[bi].x - s.a[0]) * s.T[0] + (CURVE[bi].y - s.a[1]) * s.T[1]) / s.len));
  return { u, T, U: U[1] < 0 ? [-U[0], -U[1]] : U, c: [cx, cy], r: s.a[2] + (s.b[2] - s.a[2]) * k, bone: s.bone };
}
// Toạ độ khoanh vảy bụng: mỗi khoanh rộng ~ 0,22 x bán kính thân (đuôi nhỏ dần thì khoanh hẹp dần)
const CURVE_LEN = CURVE.at(-1).u;
const PLATE = (() => { const n = 600, out = new Float32Array(n + 1); let k = 0; for (let i = 0; i <= n; i++) { out[i] = k; const r = spineAtU((i / n) * SPINE_LEN); k += (CURVE_LEN / n) / Math.max(0.045, Math.min(0.13, r * 0.22)); } return out; })();
function spineAtU(u) { for (const s of SEGS) if (u <= s.u0 + s.len) { const t = (u - s.u0) / s.len; return s.a[2] + (s.b[2] - s.a[2]) * t; } return 0.035; }
const plateCoord = (u) => { const f = Math.max(0, Math.min(1, u / CURVE_LEN)) * (PLATE.length - 1), i = Math.min(PLATE.length - 2, Math.floor(f)); return PLATE[i] + (PLATE[i + 1] - PLATE[i]) * (f - i); };

// Đầu: gốc toạ độ của đầu (khớp đầu - cổ); H(dx, dy, dz) = điểm trên đầu
const HO = [2.88, 3.3];
const H = (dx, dy, dz = 0) => [HO[0] + dx, HO[1] + dy, dz];
const mouthY = (dx) => -0.215 - (dx - 0.6) * 0.1;                    // đường miệng (so với gốc đầu) - miệng rộng xẻ tới sau mắt
const snoutW = (dx) => (dx < 0.6 ? 0.17 : 0.17 - (dx - 0.6) * 0.12);  // nửa bề ngang mép miệng

// Bảng màu rồng (phối đồng bộ da - bụng - cánh - sừng - gai - mắt). makeMonster("dragon", { color: "red" })
//   vi / en: tên màu tiếng Việt / tên con rồng tiếng Anh
//   da: back (sống lưng), base (thân), side (sườn), belly (khoanh bụng), leg, foot, head, muzzle (mõm), brow (gờ mày, quanh mắt),
//       nose (lỗ mũi), gum (lợi), dark (vằn sẫm); horn / spike / claw: [màu gốc, màu chóp];
//   wing: màng cánh [gốc, giữa, sáng nhất, mép sau], vein: màu gân "r,g,b", wingGlow: ánh sáng xuyên màng;
//   iris: tròng mắt [giữa, vòng giữa, vòng ngoài], eyeGlow: mắt phát sáng; sheen: ánh bóng trên vảy;
//   breath: kiểu phun ("fire" lửa, "darkfire" lửa tím, "ice" băng - xem breath.js); roarPitch: độ cao tiếng gầm (nhỏ = trầm)
export const DRAGON_COLORS = {
  gold: { vi: "Vàng đồng", en: "Golden dragon", back: 0x4a2c12, base: 0xb07a30, side: 0xe0ae58, belly: 0xf2e6c4, leg: 0x946628, foot: 0x3a2614, head: 0xa06e36, muzzle: 0xcaa060, brow: 0x3e2612, nose: 0x1e140a, gum: 0x5e1e1c, dark: 0x3a2410,
    horn: [0xa08458, 0x140c06], spike: [0xc29a5c, 0x221408], claw: [0x2a2018, 0xe0d4b4], wing: ["#3e200c", "#8e5222", "#b8783a", "#5a3014"], vein: "70,24,8", wingGlow: 0x5a2a08,
    iris: ["#fff0a0", "#ffc23a", "#d9700e"], eyeGlow: 0xffa040, sheen: 0xffd890, breath: "fire", roarPitch: 1 },
  red: { vi: "Đỏ lửa", en: "Red dragon", back: 0x3a0806, base: 0x8e1a10, side: 0xc2361a, belly: 0xf0b45a, leg: 0x6e140c, foot: 0x220806, head: 0x84180e, muzzle: 0xb2341c, brow: 0x2a0604, nose: 0x120404, gum: 0x4a0e0c, dark: 0x240604,
    horn: [0x4a403a, 0x080606], spike: [0x3a1c14, 0x050303], claw: [0x1a1210, 0x8a7a70], wing: ["#2a0604", "#8e1a10", "#d0441c", "#4a0c06"], vein: "40,4,2", wingGlow: 0x6a1004,
    iris: ["#fff4b0", "#ffd23a", "#ff7a0e"], eyeGlow: 0xffb040, sheen: 0xff8a60, breath: "fire", roarPitch: 0.95 },
  green: { vi: "Xanh rêu", en: "Green dragon", back: 0x15260f, base: 0x3b6326, side: 0x76a044, belly: 0xe0dca0, leg: 0x2f4e1e, foot: 0x121a0a, head: 0x36592a, muzzle: 0x5e8a3a, brow: 0x0e1a08, nose: 0x080c04, gum: 0x4a1a16, dark: 0x0c1808,
    horn: [0xbfb48a, 0x1e1a0c], spike: [0x6a8a3a, 0x16200a], claw: [0x1c1a10, 0xcfc8a0], wing: ["#14220c", "#3f6424", "#6e9038", "#22380f"], vein: "20,36,8", wingGlow: 0x1c3008,
    iris: ["#fbffb0", "#d8f040", "#7a9a10"], eyeGlow: 0xd0ff40, sheen: 0xd8ff90, breath: "fire", roarPitch: 1.05 },
  black: { vi: "Đen ánh tím", en: "Black dragon", back: 0x0a080e, base: 0x1e1a26, side: 0x353046, belly: 0x5a4c66, leg: 0x18141e, foot: 0x08060a, head: 0x1c1824, muzzle: 0x2e283a, brow: 0x060408, nose: 0x020203, gum: 0x3a0c14, dark: 0x050407,
    horn: [0xb8b0c4, 0x08080a], spike: [0x2a2434, 0x040306], claw: [0x0c0a0e, 0x9a90a6], wing: ["#0c0810", "#3a2048", "#62346e", "#140c18"], vein: "130,40,170", wingGlow: 0x2a0a3a,
    iris: ["#ffd0d0", "#ff4a3a", "#a00a0a"], eyeGlow: 0xff3020, sheen: 0xa080ff, breath: "darkfire", roarPitch: 0.85 },
  white: { vi: "Trắng băng", en: "White dragon", back: 0x7d97ac, base: 0xbfcfdc, side: 0xdfe9f0, belly: 0xf7f9fb, leg: 0x9fb3c4, foot: 0x4e5e6c, head: 0xb4c4d2, muzzle: 0xd4e0e8, brow: 0x5e7486, nose: 0x2a3440, gum: 0x6a2a34, dark: 0x50687a,
    horn: [0xf6f8fa, 0x5a7a96], spike: [0xd8e6f0, 0x4a6a88], claw: [0x3a4856, 0xf0f4f8], wing: ["#56748e", "#a8c8e0", "#d4e8f6", "#6a88a2"], vein: "60,90,130", wingGlow: 0x6a9ac0,
    iris: ["#ffffff", "#8ae0ff", "#1a7ac0"], eyeGlow: 0x60c0ff, sheen: 0xe8f4ff, breath: "ice", roarPitch: 1.15 },
};
// Bảng màu đang dùng để dựng (màu da tính 1 lần lúc dựng rồi lưu lại theo tên bảng màu)
let PAL = null;
function usePalette(name) {
  const d = DRAGON_COLORS[name] ? name : "gold";
  PAL = { name: d, ...Object.fromEntries(Object.entries(DRAGON_COLORS[d]).map(([k, v]) => [k, typeof v === "number" && !["wingGlow", "eyeGlow", "sheen", "roarPitch"].includes(k) ? C(v) : v])) };
  return PAL;
}
usePalette("gold");
const FREQ = { head: 30, brow: 34, muzzle: 36, jaw: 30, neck: 18, body: 12, leg: 16, legfoot: 24, foot: 26, toe: 34, nose: 40 };   // số vảy / mét

function dragonColor(p, n, tag) {
  const [x, y, z] = p, sp = spineAt(x, y);
  const onTrunk = tag === "body" || tag === "neck" || tag === "tail" || tag === "jaw";
  const dors = n[0] * sp.U[0] + n[1] * sp.U[1];                      // > 0: mặt hướng lên lưng, < 0: hướng xuống bụng
  let col = PAL.base.clone(), pw = 0, freq = FREQ[tag] ?? 14;
  if (tag === "tail") freq = 12 * Math.min(2.6, Math.pow(0.62 / Math.max(0.05, sp.r), 0.6));
  if (tag.startsWith("leg") || tag === "foot" || tag === "toe") {
    col = mixc(PAL.leg, PAL.back, sstep(0.3, 0.9, n[1]) * 0.5);
    col = mixc(col, PAL.foot, sstep(0.9, 0.08, y));
    col = mixc(col, PAL.side, sstep(0.0, -0.8, n[1]) * sstep(0.6, 1.2, y) * 0.6);
  } else {
    col = mixc(col, PAL.side, sstep(0.2, 0.9, Math.abs(n[2])) * 0.5);
    col = mixc(col, PAL.back, sstep(0.35, 0.95, dors));
    if (tag === "head" || tag === "brow" || tag === "muzzle") col = mixc(col, PAL.head, 0.5);
    if (tag === "nose") col = mixc(PAL.muzzle, PAL.brow, 0.3);
    if (tag === "muzzle") col = mixc(col, PAL.muzzle, sstep(0.2, -0.6, n[1]) * 0.6);
    if (tag === "brow") col = mixc(col, PAL.brow, 0.55);
    if (onTrunk) { pw = sstep(0.38, 0.72, -dors) * (tag === "jaw" ? 0.85 : 1); col = mixc(col, PAL.belly, pw); }
    if (onTrunk && tag !== "jaw" && pw < 0.6) {
      const b = Math.sin(sp.u * 4.2 + fbm3(x * 2, y * 2, z * 2) * 3);    // vằn ngang sẫm vắt qua lưng, nhạt dần xuống sườn
      col = mixc(col, PAL.dark, sstep(0.5, 0.92, b) * 0.38 * sstep(-0.1, 0.6, dors) * (1 - pw));
      col = mixc(col, PAL.side, sstep(0.78, 0.9, noise3(x * 14, y * 14, z * 14)) * 0.35 * sstep(0.5, -0.2, dors));   // đốm sáng ở sườn
      col = mixc(col, PAL.dark, Math.max(0, 1 - Math.abs(pw - 0.25) * 6) * 0.3);                                  // viền giữa bụng và sườn
    }
    const dx = x - HO[0];                                             // quanh mắt sẫm, trong miệng đỏ thẫm
    if (dx > 0 && dx < 1.3) {
      const ey = Math.hypot(dx - 0.45, y - HO[1] - 0.04, Math.abs(z) - 0.2);
      col = mixc(col, PAL.brow, sstep(0.13, 0.05, ey) * 0.7);
      col = mixc(col, PAL.nose, sstep(0.05, 0.025, Math.hypot(dx - 1.15, y - HO[1] + 0.03, Math.abs(z) - 0.07)));   // lỗ mũi
      if (dx > 0.1 && Math.abs(y - HO[1] - mouthY(dx)) < 0.036 && Math.abs(z) < snoutW(dx) * 0.8) return [...PAL.gum.toArray(), 0, 0, 0];
    }
  }
  // loang lổ nhẹ + sẫm dần ở dọc sống lưng
  const f = 0.86 + 0.28 * fbm3(x * 2.5, y * 2.5, z * 2.5) + 0.06 * (noise3(x * 9, y * 9, z * 9) - 0.5);
  if (!onTrunk || pw < 0.5) col.multiplyScalar(f);
  if (onTrunk && Math.abs(z) < 0.12) col = mixc(col, PAL.dark, sstep(0.75, 0.98, dors) * 0.35);
  return [col.r, col.g, col.b, pw, plateCoord(sp.u), 1 + Math.log2(freq / 12)];
}

function dragonBody() {
  const B = [], P = [], toes = [];
  const b = (name, parent, at) => B.push({ name, parent, at });
  const ell = (bone, c, r, tag, k = 0.06, rotZ = 0) => P.push({ bone, c, r, tag, k, rotZ });
  const cone = (bone, a, bb, ra, rb, tag, k = 0.06) => P.push({ bone, a, b: bb, ra, rb, tag, k });

  // ---- xương sống, cổ, đầu, hàm, đuôi ----
  b("hips", null, [-0.85, 1.8, 0]); b("spine", "hips", [0.15, 1.8, 0]); b("chest", "spine", [1.1, 1.85, 0]);
  b("neck0", "chest", [1.75, 2.2, 0]); b("neck1", "neck0", [2.05, 2.72, 0]); b("neck2", "neck1", [2.42, 3.1, 0]);
  b("head", "neck2", H(0, 0)); b("jaw", "head", H(0.1, -0.2));
  const tail = SPINE.slice(8);
  tail.slice(0, -1).forEach((q, i) => b("tail" + i, i ? "tail" + (i - 1) : "hips", [q[0], q[1], 0]));

  // ---- thân: ngực nở, bụng, hông, cơ ngực, u vai, gốc cánh ----
  ell("chest", [0.95, 1.9, 0], [0.9, 0.8, 0.63], "body", 0.16);
  ell("spine", [0.1, 1.85, 0], [0.95, 0.66, 0.57], "body", 0.16);     // eo thon
  ell("hips", [-0.8, 1.88, 0], [0.72, 0.6, 0.54], "body", 0.16);
  [-1, 1].forEach((sd) => {
    ell("chest", [1.45, 1.5, sd * 0.27], [0.36, 0.42, 0.28], "body", 0.12);          // cơ ngực
    ell("chest", [1.15, 2.3, sd * 0.42], [0.42, 0.25, 0.18], "body", 0.12, -0.4);   // bả vai
    ell("chest", [1.0, 2.55, sd * 0.36], [0.3, 0.2, 0.2], "body", 0.1, -0.3);   // u gốc cánh
  });
  // ---- cổ (cong chữ S) + đầu ----
  cone("chest", [1.4, 1.98, 0], [1.75, 2.2, 0], 0.6, 0.47, "neck", 0.14);
  cone("neck0", [1.75, 2.2, 0], [2.05, 2.72, 0], 0.47, 0.38, "neck", 0.12);
  cone("neck1", [2.05, 2.72, 0], [2.42, 3.1, 0], 0.38, 0.31, "neck", 0.1);
  cone("neck2", [2.42, 3.1, 0], H(0, 0), 0.31, 0.26, "neck", 0.08);
  ell("head", H(0.22, 0.02), [0.36, 0.22, 0.26], "head", 0.07);       // sọ bè
  ell("head", H(0, 0.02), [0.22, 0.22, 0.22], "head", 0.07);          // gáy
  ell("head", H(0.38, 0.12), [0.35, 0.08, 0.18], "head", 0.05, -0.12);    // đỉnh đầu phẳng
  ell("head", H(0.78, -0.1), [0.42, 0.13, 0.17], "muzzle", 0.06, -0.1);   // mõm rộng
  ell("head", H(0.75, 0.02), [0.36, 0.05, 0.08], "muzzle", 0.04, -0.16);  // sống mũi
  ell("head", H(1.1, -0.14), [0.1, 0.1, 0.13], "muzzle", 0.04);           // đầu mõm tù
  [-1, 1].forEach((sd) => {
    ell("head", H(0.42, 0.13, sd * 0.15), [0.2, 0.07, 0.08], "brow", 0.03, -0.2);     // gờ mày dày
    ell("head", H(0.3, -0.1, sd * 0.2), [0.3, 0.1, 0.08], "head", 0.05, 0.15);         // gò má nhô
    ell("head", H(0.68, -0.19, sd * 0.12), [0.45, 0.05, 0.05], "muzzle", 0.03, -0.1);  // môi trên dày
    ell("head", H(1.1, -0.04, sd * 0.07), [0.07, 0.045, 0.05], "nose", 0.03);          // lỗ mũi gồ
    ell("jaw", H(0.15, -0.27, sd * 0.17), [0.2, 0.12, 0.08], "jaw", 0.04);             // cơ hàm
    ell("jaw", H(0.62, -0.25, sd * 0.11), [0.45, 0.04, 0.045], "jaw", 0.02, -0.06);    // môi dưới
  });
  ell("jaw", H(0.62, -0.33), [0.52, 0.1, 0.15], "jaw", 0.03, -0.06);     // hàm dưới sâu
  ell("jaw", H(1.05, -0.33), [0.09, 0.06, 0.09], "jaw", 0.02);           // cằm
  // ---- đuôi ----
  cone("hips", [-1.0, 1.84, 0], [-1.55, 1.62, 0], 0.54, 0.47, "tail", 0.14);
  tail.slice(0, -1).forEach((q, i) => cone("tail" + i, [q[0], q[1], 0], [tail[i + 1][0], tail[i + 1][1], 0], q[2], tail[i + 1][2], "tail", 0.06));

  // ---- chân: trước 4 ngón, sau 3 ngón + 1 ngón cựa ----
  [-1, 1].forEach((sd) => {
    const s = sd < 0 ? "L" : "R", Z = (z) => sd * z;
    b("fU" + s, "chest", [1.22, 1.5, Z(0.58)]); b("fL" + s, "fU" + s, [0.98, 0.92, Z(0.72)]); b("fW" + s, "fL" + s, [1.28, 0.32, Z(0.7)]); b("fF" + s, "fW" + s, [1.4, 0.1, Z(0.7)]);
    ell("fU" + s, [1.2, 1.42, Z(0.55)], [0.34, 0.46, 0.25], "leg", 0.12, 0.3);
    cone("fU" + s, [1.22, 1.5, Z(0.58)], [0.98, 0.92, Z(0.72)], 0.28, 0.17, "leg", 0.1);
    ell("fL" + s, [0.94, 0.93, Z(0.73)], [0.09, 0.09, 0.08], "leg", 0.04);
    cone("fL" + s, [0.98, 0.92, Z(0.72)], [1.28, 0.32, Z(0.7)], 0.16, 0.1, "leg", 0.05);
    ell("fL" + s, [1.08, 0.72, Z(0.71)], [0.21, 0.11, 0.12], "leg", 0.05, -1.1);
    cone("fW" + s, [1.28, 0.32, Z(0.7)], [1.4, 0.1, Z(0.7)], 0.1, 0.09, "legfoot", 0.04);
    ell("fF" + s, [1.45, 0.075, Z(0.7)], [0.19, 0.075, 0.16], "foot", 0.04);
    [-0.45, -0.15, 0.15, 0.45].forEach((a) => {
      const b0 = [1.5, 0.08, Z(0.7) + Math.sin(a) * 0.07], tip = [b0[0] + Math.cos(a) * 0.25, 0.05, b0[2] + Math.sin(a) * 0.25];
      cone("fF" + s, b0, tip, 0.055, 0.032, "toe", 0.025); toes.push(["fF" + s, tip, [Math.cos(a), 0, Math.sin(a)]]);
    });
    b("hU" + s, "hips", [-0.82, 1.48, Z(0.62)]); b("hK" + s, "hU" + s, [-0.38, 0.92, Z(0.82)]); b("hH" + s, "hK" + s, [-0.98, 0.44, Z(0.8)]); b("hF" + s, "hH" + s, [-0.8, 0.1, Z(0.78)]);
    ell("hU" + s, [-0.85, 1.56, Z(0.5)], [0.52, 0.44, 0.3], "leg", 0.14);          // mông
    ell("hU" + s, [-0.62, 1.22, Z(0.64)], [0.54, 0.34, 0.29], "leg", 0.12, -0.9);    // đùi
    cone("hU" + s, [-0.82, 1.48, Z(0.62)], [-0.38, 0.92, Z(0.82)], 0.36, 0.19, "leg", 0.1);
    cone("hK" + s, [-0.38, 0.92, Z(0.82)], [-0.98, 0.44, Z(0.8)], 0.18, 0.1, "leg", 0.05);
    ell("hK" + s, [-0.6, 0.76, Z(0.81)], [0.32, 0.14, 0.13], "leg", 0.05, 0.69);     // bắp chân
    ell("hH" + s, [-1.0, 0.45, Z(0.8)], [0.08, 0.08, 0.07], "leg", 0.03);
    cone("hH" + s, [-0.98, 0.44, Z(0.8)], [-0.8, 0.1, Z(0.78)], 0.1, 0.09, "legfoot", 0.04);
    ell("hF" + s, [-0.68, 0.075, Z(0.78)], [0.21, 0.075, 0.17], "foot", 0.04);
    [-0.35, 0, 0.35].forEach((a) => {
      const b0 = [-0.58, 0.08, Z(0.78) + Math.sin(a) * 0.07], tip = [b0[0] + Math.cos(a) * 0.27, 0.05, b0[2] + Math.sin(a) * 0.27];
      cone("hF" + s, b0, tip, 0.06, 0.034, "toe", 0.025); toes.push(["hF" + s, tip, [Math.cos(a), 0, Math.sin(a)]]);
    });
    const dc = [-0.98, 0.065, Z(0.76)];
    cone("hF" + s, [-0.8, 0.1, Z(0.78)], dc, 0.055, 0.032, "toe", 0.02); toes.push(["hF" + s, dc, [-1, 0, 0]]);
  });

  // ---- khoét: khe miệng, hốc mắt, lỗ mũi (phải đặt sau cùng) ----
  P.push({ bone: "head", c: H(0.65, -0.222), r: [0.6, 0.022, 0.24], rotZ: -0.1, sub: true, tag: "jaw" });
  [-1, 1].forEach((sd) => {
    P.push({ bone: "head", c: H(0.45, 0.04, sd * 0.2), r: [0.06, 0.05, 0.055], sub: true, tag: "head" });
    P.push({ bone: "head", c: H(1.15, -0.03, sd * 0.07), r: [0.035, 0.022, 0.025], sub: true, tag: "nose" });
  });
  return { B, P, toes };
}

// Hàng gai dọc sống lưng: tìm đỉnh lưng thật trên lớp da rồi cắm gai vào đó
function spineSpikes(pos, parts, saddle = null, prims = null) {   // prims: tìm đỉnh lưng theo hình khối gốc (bản nhẹ - lưới đã gọt ít đỉnh)                     // saddle: [x0, x1] (toạ độ cỡ 1) - bỏ gai chỗ đặt yên người cưỡi
  const tops = [];
  const height = (u) => {
    const uh = SEGS[1].u0, uc = SEGS[5].u0, ut = SEGS[8].u0;          // gáy, ngực, gốc đuôi
    if (u < uc) return 0.1 + 0.16 * sstep(uh, uc, u);
    if (u < ut) return 0.26 + 0.04 * Math.sin(((u - uc) / (ut - uc)) * Math.PI);
    return 0.05 + 0.21 * Math.pow(1 - (u - ut) / (SPINE_LEN - ut), 1.3);
  };
  for (let u = SEGS[1].u0 + 0.12; u < SPINE_LEN - 0.12;) {
    const h = height(u);
    const s = SEGS.find((q) => u <= q.u0 + q.len) ?? SEGS.at(-1);
    const t = (u - s.u0) / s.len, cx = s.a[0] + s.T[0] * s.len * t, cy = s.a[1] + s.T[1] * s.len * t;
    const { U, T, bone } = spineAt(cx, cy);
    let best = -1e9, top = null;
    if (prims) {                                                        // dò từ đường giữa thân ra phía lưng tới mặt da (trường khoảng cách)
      let lo = 0, hi = 2.5 * (spineAt(cx, cy).r + 0.2);
      for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (skinField(prims, [cx + U[0] * m, cy + U[1] * m, 0]) < 0) lo = m; else hi = m; }
      top = [cx + U[0] * lo, cy + U[1] * lo, 0]; best = 0;
    }
    for (let v = 0; v < (prims ? 0 : pos.length); v += 3) {
      const dx = pos[v] - cx, dy = pos[v + 1] - cy;
      if (Math.abs(pos[v + 2]) > 0.06 || Math.abs(dx * T[0] + dy * T[1]) > 0.04) continue;
      const d = dx * U[0] + dy * U[1];
      if (d > best) { best = d; top = [pos[v], pos[v + 1], 0]; }
    }
    if (top && saddle && top[0] > saddle[0] && top[0] < saddle[1]) top = null;
    if (top) {
      const base = [top[0] - U[0] * h * 0.25, top[1] - U[1] * h * 0.25, 0];
      parts.push([bone, pointGeo(base, [U[0], U[1], 0], [T[0], T[1], 0], h * 1.3, h * 0.3, { bend: 0.45, flat: 0.35, cBase: PAL.spike[0], cTip: PAL.spike[1] })]);
      tops.push(top);
    }
    u += h * 0.62 + 0.05;
  }
  return tops;
}

// Bản nhẹ (lite: true): dựng da mịn rồi gọt (simplify.js) còn ~LITE.body tam giác thân, LITE.wing mỗi cánh; đầu giữ chi tiết gấp 8, bàn chân gấp 3
const LITE = { body: 12000, wing: 1600 };
const liteWeight = (x, y) => (x > 2.15 && y > 2.3 ? 8 : 1) * (y < 0.35 ? 3 : 1);
function dragon({ seed = 1, color = "gold", saddle = null, lite = false } = {}) {
  usePalette(color);
  const { B, P, toes } = dragonBody();
  GEO_K = lite ? 0.3 : 1;
  const { mesh, bones: bn, rest, attach } = buildCreature({ key: "dragon-" + PAL.name + (lite ? "-lite" : ""), salt: dragonColor.toString() + spineAt.toString() + JSON.stringify(SPINE) + JSON.stringify(DRAGON_COLORS[PAL.name]), bones: B, prims: P, color: dragonColor, cell: 0.022, simplify: lite ? { tris: LITE.body, weight: liteWeight } : null, soft: 0.05, texture: { size: 2048, cellK: 1.3 } });
  scaleSkin(mesh, { bump: 0.012, sheen: PAL.sheen });
  const geo = mesh.geometry, pos = geo.attributes.position.array;

  // Hàm dưới cử động riêng: da phía dưới đường miệng theo hẳn xương hàm, phía trên theo hẳn xương đầu
  const names = B.map((q) => q.name), iJaw = names.indexOf("jaw"), iHead = names.indexOf("head");
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  for (let v = 0; v < si.count; v++) {
    const dx = pos[v * 3] - HO[0], dy = pos[v * 3 + 1] - HO[1], z = pos[v * 3 + 2];
    if (dx < 0.05 || Math.abs(z) > 0.34 || dy < -0.5 || dy > 0.35) continue;
    const k = sstep(0.05, 0.25, dx);
    const want = dy < mouthY(dx) ? iJaw : iHead;
    const w = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)].map((b, j) => [b, sw.getComponent(v, j) * (1 - k)]);
    const hit = w.find(([b]) => b === want);
    if (hit) hit[1] += k; else { w.sort((a, b2) => a[1] - b2[1]); w[0] = [want, k]; }
    si.setXYZW(v, ...w.map((q) => q[0])); sw.setXYZW(v, ...w.map((q) => q[1]));
  }

  // ---- sừng, gai, vuốt, răng ----
  const parts = [];
  [-1, 1].forEach((sd) => {
    const Z = (q) => [q[0], q[1], q[2] * sd];
    const HC = { cBase: PAL.horn[0], cTip: PAL.horn[1] }, SC = { cBase: PAL.spike[0], cTip: PAL.spike[1] };
    // 2 sừng lớn sau gáy cong ra sau rồi vểnh lên, 2 sừng phụ chĩa ngang, 1 hàng sừng nhỏ dưới tai
    parts.push(["head", hornGeo([H(0.02, 0.16, 0.12), H(-0.3, 0.34, 0.17), H(-0.7, 0.4, 0.23), H(-1.05, 0.34, 0.27), H(-1.32, 0.46, 0.3)].map(Z), 0.11, { rings: 1, seg: 40, pow: 1, ...HC })]);
    parts.push(["head", hornGeo([H(0.08, 0.02, 0.22), H(-0.22, 0.06, 0.33), H(-0.52, 0.02, 0.41), H(-0.72, 0.1, 0.46)].map(Z), 0.065, { rings: 1, pow: 1, ...HC })]);
    parts.push(["head", hornGeo([H(-0.05, -0.1, 0.2), H(-0.3, -0.12, 0.3), H(-0.5, -0.2, 0.36)].map(Z), 0.045, { pow: 1, ...HC })]);
    // hàng gai trên gờ mày chạy về gáy
    [[0.58, 0.14, 0.15, 0.07], [0.45, 0.19, 0.16, 0.09], [0.32, 0.22, 0.17, 0.11], [0.19, 0.23, 0.17, 0.13], [0.06, 0.21, 0.16, 0.15]].forEach(([dx, dy, dz, h]) =>
      parts.push(["head", pointGeo(H(dx, dy - 0.03, sd * dz), [-0.55, 0.8, sd * 0.25], [-1, 0, 0], h, h * 0.35, { flat: 0.6, bend: 0.3, ...HC })]));
    // chùm gai ở gò má toả về sau
    for (let i = 0; i < 4; i++) {
      const b0 = H(0.25 - i * 0.08, -0.13 - i * 0.025, 0.24);
      parts.push(["head", hornGeo([b0, [b0[0] - 0.15, b0[1] - 0.02 - 0.02 * i, b0[2] + 0.08], [b0[0] - 0.34 + i * 0.03, b0[1] - 0.06 - 0.05 * i, b0[2] + 0.13]].map(Z), 0.036 - i * 0.005, { pow: 1, ...SC })]);
    }
    // hàng gai dưới hàm (râu gai) chĩa xuống - ra sau
    for (let dx = 0.95; dx > 0.12; dx -= 0.11) {
      const yb = -0.33 - 0.1 * Math.sqrt(Math.max(0, 1 - ((dx - 0.62) / 0.52) ** 2)) + 0.025, h = 0.06 + (0.95 - dx) * 0.16;
      parts.push(["jaw", pointGeo(H(dx, yb, sd * 0.09), [-0.5, -0.7, sd * 0.45], [-1, 0, 0], h, h * 0.3, { flat: 0.5, bend: 0.25, ...SC })]);
    }
    // gờ u nhỏ dọc sống mũi
    for (let dx = 0.5; dx < 1.05; dx += 0.11) parts.push(["head", pointGeo(H(dx, 0.04 - (dx - 0.75) * 0.17, sd * 0.06), [-0.3, 1, sd * 0.2], [-1, 0, 0], 0.045, 0.02, { flat: 0.7, bend: 0.2, ...SC })]);
    // răng to lởm chởm: hàm trên chĩa xuống, hàm dưới chĩa lên, nanh dài ở trước
    const hr = (i) => { const v = Math.sin(i * 127.1 + sd * 311.7) * 43758.5453; return v - Math.floor(v); };
    let ti = 0;
    for (let dx = 0.2; dx < 1.13; dx += 0.05) {
      const w = snoutW(dx), y = mouthY(dx), fang = Math.abs(dx - 0.98) < 0.025 ? 0.15 : Math.abs(dx - 0.62) < 0.025 ? 0.1 : 0;
      const h = fang || 0.045 + 0.045 * hr(ti++);
      parts.push(["head", pointGeo(H(dx, y + 0.035, sd * w * 0.85), [0.05 * (hr(ti) - 0.5), -1, sd * 0.12], [-1, 0, 0], h, 0.012 + h * 0.13, { flat: 1, bend: 0.15, cBase: 0xe8dcbc, cTip: 0xfffbf0, seg: 6 })]);
      const lx = dx + 0.025, lfang = Math.abs(lx - 0.9) < 0.025 ? 0.13 : 0, lh = lfang || 0.04 + 0.04 * hr(ti++);
      if (lx < 1.1) parts.push(["jaw", pointGeo(H(lx, mouthY(lx) - 0.035, sd * snoutW(lx) * 0.78), [0.05 * (hr(ti) - 0.5), 1, sd * 0.1], [-1, 0, 0], lh, 0.011 + lh * 0.13, { flat: 1, bend: 0.15, cBase: 0xe8dcbc, cTip: 0xfffbf0, seg: 6 })]);
    }
    // gai ở khuỷu tay, gót chân sau
    parts.push(["fL" + (sd < 0 ? "L" : "R"), pointGeo([0.88, 0.95, sd * 0.74], [-1, 0.25, sd * 0.3], [0, -1, 0], 0.17, 0.05, { bend: 0.2, cBase: PAL.spike[0], cTip: PAL.spike[1] })]);
    parts.push(["hH" + (sd < 0 ? "L" : "R"), pointGeo([-1.06, 0.47, sd * 0.8], [-1, 0.15, sd * 0.15], [0, -1, 0], 0.15, 0.045, { bend: 0.2, cBase: PAL.spike[0], cTip: PAL.spike[1] })]);
  });
  parts.push(["tail7", pointGeo([-6.55, 0.26, 0], [-1, 0.05, 0], [0, 0, 1], 0.22, 0.07, { bend: 0, flat: 0.25, cBase: PAL.spike[0], cTip: PAL.spike[1] })]);   // mũi đuôi nhọn
  toes.forEach(([bone, tip, d]) => parts.push([bone, hornGeo([[tip[0] - d[0] * 0.03, tip[1] + 0.005, tip[2] - d[2] * 0.03], [tip[0] + d[0] * 0.05, tip[1] + 0.012, tip[2] + d[2] * 0.05], [tip[0] + d[0] * 0.14, 0.004, tip[2] + d[2] * 0.14]], 0.032, { cBase: PAL.claw[0], cTip: PAL.claw[1], seg: 12, rad: 8, tipR: 0.08, pow: 2.5 })]));
  spineSpikes(pos, parts, saddle, lite ? P : null);
  attachParts(parts, { attach, rest });

  // ---- mắt, lưỡi ----
  const eyes = [-1, 1].map((sd) => { const e = reptileEye(0.058, PAL.brow.getHex(), PAL.iris, PAL.eyeGlow); e.rotation.y = -sd * 1.2; attach("head", e, H(0.46, 0.04, sd * 0.19)); return e; });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, GEO_K < 1 ? 8 : 16, GEO_K < 1 ? 5 : 10), new THREE.MeshStandardMaterial({ color: 0x7a2424, roughness: 0.35 }));
  tongue.scale.set(0.42, 0.025, 0.1); attach("jaw", tongue, H(0.62, -0.25));

  // ---- đôi cánh (gắn ở u vai) ----
  const wings = [-1, 1].map((sd) => { const w = dragonWing(sd, lite); w.side = sd; attach("chest", w.group, [1.0, 2.55, sd * 0.4]); return w; });
  GEO_K = 1;
  const anchor = new THREE.Vector3();

  const g = new THREE.Group();
  g.add(mesh);
  g.userData.en = "Dragon"; g.userData.vi = "Con rồng";
  g.userData.bones = bn;

  // ---- chân: IK 2 đốt (vai - khuỷu - cổ tay / hông - gối - khuỷu sau) để bàn chân đặt đúng chỗ trên mặt đất ----
  //   bàn chân đang chống thì đứng yên trên đất (con rồng tiến lên bằng đúng tốc độ userData.velocity);
  //   khuỷu chân trước gập về sau, gối chân sau gập về trước như lúc đứng; cổ tay / bàn chân giữ thẳng theo thân
  const restAt = Object.fromEntries(B.map((q) => [q.name, V(q.at)]));
  const LEGS = [["h", "L", 0], ["f", "L", 0.25], ["h", "R", 0.5], ["f", "R", 0.75]].map(([fh, s, ph]) => {   // thứ tự bước: sau trái, trước trái, sau phải, trước phải
    const [u, m, l, f] = (fh === "f" ? ["fU", "fL", "fW", "fF"] : ["hU", "hK", "hH", "hF"]).map((n) => n + s);
    const R = restAt[u], J = restAt[m], W = restAt[l], F = restAt[f];
    const dir = W.clone().sub(R).normalize(), jr = J.clone().sub(R);
    return { front: fh === "f", u, m, l, f, ph, a: J.distanceTo(R), b: W.distanceTo(J), off: W.clone().sub(F), F, pole: jr.sub(dir.multiplyScalar(jr.dot(dir))).normalize(), upRest: bn[u].position.clone() };
  });
  const gq = new THREE.Quaternion(), qp = new THREE.Quaternion(), qd = new THREE.Quaternion(), ZA = new THREE.Vector3(0, 0, 1);
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), Rl = new THREE.Vector3(), Jl = new THREE.Vector3(), Wl = new THREE.Vector3(), Tl = new THREE.Vector3(), dv = new THREE.Vector3(), perp = new THREE.Vector3();
  // quay xương sao cho đoạn tới xương con hướng từ from tới to (toạ độ con rồng)
  function aim(bone, child, from, to) {
    bone.parent.getWorldQuaternion(qp);
    v0.copy(child.position).normalize().applyQuaternion(qp);
    v1.copy(to).sub(from).normalize().applyQuaternion(gq);
    qd.setFromUnitVectors(v0, v1);
    bone.quaternion.copy(qp).invert().multiply(qd).multiply(qp);
    bone.updateMatrixWorld(true);
  }
  function legIK(L, target, tilt, toe) {
    const up = bn[L.u];
    g.worldToLocal(up.getWorldPosition(Rl));
    Tl.copy(target).add(L.off);
    dv.copy(Tl).sub(Rl);
    const d = Math.min(dv.length(), (L.a + L.b) * 0.999);
    dv.normalize();
    const ca = Math.max(-1, Math.min(1, (L.a * L.a + d * d - L.b * L.b) / (2 * L.a * d))), sa = Math.sqrt(1 - ca * ca);
    perp.copy(L.pole).addScaledVector(dv, -L.pole.dot(dv)).normalize();
    Jl.copy(Rl).addScaledVector(dv, L.a * ca).addScaledVector(perp, L.a * sa);
    Wl.copy(Rl).addScaledVector(dv, d);
    aim(up, bn[L.m], Rl, Jl);
    aim(bn[L.m], bn[L.l], Jl, Wl);
    bn[L.m].getWorldQuaternion(qp);                                    // cổ tay / khuỷu sau: thẳng theo thân, gập khi nhấc chân
    bn[L.l].quaternion.copy(qp.invert()).multiply(gq).multiply(qd.setFromAxisAngle(ZA, tilt));
    bn[L.f].rotation.set(0, 0, toe);
  }

  // ---- chuyển động: đứng yên (thở, ngó quanh, chớp mắt, há hàm, đuôi lắc lư), đi bộ, bay ----
  //   userData.mode = "idle" | "walk" | "fly";  userData.speed: tốc độ đi (m/s theo cỡ gốc, mặc định 1); userData.flySpeed (mặc định 7);
  //   userData.flyHeight: độ cao bay (m theo cỡ gốc, mặc định 14)
  //   userData.velocity: tốc độ tiến hiện tại (đã nhân cỡ) - chương trình gọi dùng số này để dời con rồng về phía trước (+x của nó)
  //   userData.altitude: độ cao so với mặt đất (đã nhân cỡ) - chương trình gọi đặt position.y = mặt đất + altitude
  //   userData.flight: "ground" | "takeoff" | "air" | "landing" | "touchdown"
  let rnd = seed * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  const look = { yaw: 0, pitch: 0, ty: 0, tp: 0, next: 1 };
  let blinkT = 2 + rand() * 3, blink = 0, jawT = 4 + rand() * 6, jaw = 0, jawOpen = 0;
  let wingOpen = 0, stretchT = 6 + rand() * 6, stretch = 0;
  let vel = 0, gait = 0;
  // bay: trạng thái, thời gian trong trạng thái, độ cao, tốc độ lên xuống, nhịp đập cánh
  let fstate = "ground", ft = 0, alt = 0, vy = 0, leapt = false, flapPh = 0, flapAmp = 0, glideT = 5, gliding = false;
  const fly = { air: 0, tuck: 0, crouch: 0, pitch: 0, open: 0, lift: 0, sweep: 0, finger: 0 };   // các giá trị chuyển mượt
  const hipsRest = bn.hips.position.clone(), foot = new THREE.Vector3(), hp = new THREE.Vector3();
  const neck = ["neck0", "neck1", "neck2", "head"], share = [0.15, 0.25, 0.3, 0.3], neckFly = [-0.3, -0.2, -0.1, 0.55];
  const ease = (x) => x * x * (3 - 2 * x);
  // gầm / phun (lửa hoặc băng tuỳ bảng màu): userData.roar(), userData.breathe(số giây phun); userData.sound = createSound() để có tiếng
  const pal = PAL;
  let act = null, breathFx = null, flapPrev = 0;
  const mouth = new THREE.Vector3(), mdir = new THREE.Vector3(), qh = new THREE.Quaternion(), wp = new THREE.Vector3();
  const neckYaw = [0.1, 0.25, 0.3, 0.35];
  g.userData.roar = () => { if (!act) act = { type: "roar", t: 0, dur: 3.2 }; };
  g.userData.breathe = (sec = 2.5) => { if (!act) act = { type: "breath", t: 0, dur: sec + 1.1 }; };
  g.userData.breath = pal.breath;
  g.userData.dispose = () => { breathFx?.dispose(); breathFx = null; };
  function update(dt, t) {
    dt = Math.min(dt, 0.1);
    const f = 1 - Math.exp(-dt * 2.2), ud = g.userData;
    const cruise = ud.flyHeight ?? 14, flySpeed = ud.flySpeed ?? 7;

    // ---- trạng thái bay ----
    const wantFly = ud.mode === "fly";
    if (fstate === "ground" && wantFly) { fstate = "takeoff"; ft = 0; leapt = false; }
    if ((fstate === "takeoff" && ft > 0.75 || fstate === "air") && !wantFly) { fstate = "landing"; ft = 0; }
    if (fstate === "takeoff" && ft <= 0.75 && !wantFly) { fstate = "ground"; ft = 0; }
    if ((fstate === "landing" || fstate === "touchdown") && wantFly) { fstate = "air"; ft = 0; }
    ft += dt;
    let want = { air: 0, tuck: 0, crouch: 0, pitch: 0, open: 0, lift: 0, sweep: 0, finger: 0 }, vTarget = 0, flapRate = 0, k = 1.5;
    if (fstate === "takeoff") {
      if (ft < 0.75) {                                                // thụp xuống, giương cánh cao
        want = { ...want, crouch: 1, pitch: -0.08, open: 1, lift: 0.95, sweep: -0.1, air: 0.3 };
        flapPh = 0.0;
      } else {                                                        // bật lên + đập cánh mạnh
        if (!leapt) { vy = 6.5; leapt = true; }
        want = { ...want, air: 1, tuck: sstep(0.9, 1.6, ft), pitch: 0.3, open: 1 };
        flapRate = 1.5; vTarget = 3.5; k = 0.8;
        if (alt > 3 && ft > 1.8) { fstate = "air"; ft = 0; }
      }
    } else if (fstate === "air") {
      const climb = Math.max(-3, Math.min(4, (cruise - alt) * 0.8));
      vy += (climb - vy) * (1 - Math.exp(-dt * 1.2));
      if ((glideT -= dt) < 0) { gliding = !gliding && alt > cruise * 0.8; glideT = gliding ? 3 + rand() * 3 : 4 + rand() * 4; }   // xen kẽ đập cánh / lượn
      if (alt < cruise * 0.7) gliding = false;
      flapRate = gliding ? 0 : alt < cruise - 1 ? 1.25 : 1.0;
      want = { ...want, air: 1, tuck: 1, pitch: Math.max(-0.25, Math.min(0.3, vy * 0.07)), open: 1 };
      vTarget = flySpeed; k = 0.6;
    } else if (fstate === "landing") {                                // giảm tốc, hạ dần; gần đất thì ngửa thân, khum cánh ra trước hãm lại
      const near = sstep(5, 1.5, alt);
      vy += ((alt > 5 ? -3 : -1.2 - alt * 0.25) - vy) * (1 - Math.exp(-dt * 1.5));
      flapRate = near > 0.3 ? 1.6 : alt > 6 ? 0 : 1.0;
      want = { ...want, air: 1, tuck: 1 - near, pitch: -0.12 + near * 0.5, open: 1, sweep: near * 0.35 };
      vTarget = 2.5 * (1 - near) + 0.6 * near; k = 0.7;
      if (alt <= 0) { alt = 0; vy = 0; fstate = "touchdown"; ft = 0; }
    } else if (fstate === "touchdown") {                              // khuỵu chân đỡ rồi đứng lên, cánh xếp lại
      want = { ...want, crouch: Math.sin(Math.min(1, ft / 0.9) * Math.PI) * 0.8, open: ft < 0.6 ? 1 : 0, lift: 0.4 };
      if (ft > 1.6) { fstate = "ground"; ft = 0; }
    }
    if (fstate === "takeoff" || fstate === "air" || fstate === "landing") {
      if (fstate !== "takeoff" || ft >= 0.75) vy -= (fstate === "takeoff" ? 4 : 0) * dt;   // lúc bật lên: trọng lực kéo dần lại
      alt = Math.max(0, alt + vy * dt);
    }
    for (const key in fly) fly[key] += (want[key] - fly[key]) * (1 - Math.exp(-dt * (key === "crouch" || key === "lift" ? 5 : 2.5)));
    const onGround = fstate === "ground";
    ud.flight = fstate;
    ud.altitude = alt * g.scale.x;

    // ---- tốc độ tiến (đi bộ / bay) ----
    const walking = onGround && ud.mode === "walk";
    if (onGround || fstate === "touchdown") vTarget = walking ? ud.speed ?? 1 : 0;
    vel += (vTarget - vel) * (1 - Math.exp(-dt * k));
    if (vTarget === 0 && vel < 0.005) vel = 0;
    const amt = onGround ? Math.min(1, vel / 0.35) : 0, stride = Math.min(1.5, 0.6 + 0.6 * vel), beta = 0.68;   // stride: quãng thân tiến mỗi chu kỳ; beta: phần chu kỳ chân chống
    if (onGround) gait = (gait + dt * (vel / stride)) % 1;
    ud.velocity = vel * g.scale.x;
    const w = 2 * Math.PI * gait;

    // ---- nhịp đập cánh: đập xuống (55%) cánh xoè căng, thân nhô lên; vẫy lên cánh khép bớt, mũi cánh trễ lại ----
    flapAmp += ((flapRate > 0 ? 1 : 0) - flapAmp) * (1 - Math.exp(-dt * 2));
    flapPh = (flapPh + dt * Math.max(flapRate, flapAmp > 0.05 ? 0.8 : 0)) % 1;
    if (flapPh < flapPrev && flapAmp > 0.3 && fly.air > 0.5) ud.sound?.flap?.(flapAmp * g.scale.x);   // bắt đầu nhịp đập xuống
    flapPrev = flapPh;
    let fLift, fOpen = 1, fSweep = 0;
    if (flapPh < 0.55) fLift = 0.95 - 1.5 * ease(flapPh / 0.55);
    else { const u = (flapPh - 0.55) / 0.45; fLift = -0.55 + 1.5 * ease(u); fOpen = 1 - 0.22 * Math.sin(Math.PI * u); fSweep = -0.15 * Math.sin(Math.PI * u); }
    const glideLift = 0.12 + Math.sin(t * 0.8) * 0.04;
    const bob = -Math.cos(2 * Math.PI * flapPh) * 0.12 * flapAmp * fly.air;

    if ((look.next -= dt) < 0) { look.next = 2.5 + rand() * 4; look.ty = (rand() - 0.5) * 1.1 * (1 - 0.7 * Math.max(amt, fly.air)); look.tp = (rand() - 0.6) * 0.45 * (1 - 0.5 * amt); }
    // ---- gầm: lấy đà (cổ rụt, đầu cúi) rồi ngóc cổ, há to, đầu rung, cánh giương cao, thân chồm lên;
    //      phun: hít hơi (ngửa đầu) rồi vươn cổ, há miệng phun, đầu quét chậm qua lại ----
    let aj = 0, aNeck = [0, 0, 0, 0], aYaw = 0, aHips = 0, aWing = 0, aWingLift = 0, aTail = 0, emit = 0;
    if (act) {
      act.t += dt;
      const T = act.t;
      if (act.type === "roar") {
        const wind = sstep(0, 0.4, T) * (1 - sstep(0.4, 0.75, T)), main = sstep(0.4, 0.75, T) * (1 - sstep(2.6, 3.1, T));
        if (!act.snd && T > 0.45) { act.snd = true; ud.sound?.roar?.(1, pal.roarPitch ?? 1, 2.4); }
        aj = 0.65 * main + 0.04 * wind;
        aNeck = [-0.12 * wind + 0.12 * main, 0.12 * main, 0.08 * main, -0.2 * wind + 0.18 * main - 0.12 * main * sstep(1.2, 2.4, T)];
        aYaw = Math.sin(T * 40) * 0.03 * main;
        aHips = 0.06 * main; aWing = main; aWingLift = 0.75 * main; aTail = -0.12 * main;
      } else {
        const wind = sstep(0, 0.45, T) * (1 - sstep(0.45, 0.65, T)), main = sstep(0.45, 0.65, T) * (1 - sstep(act.dur - 0.45, act.dur - 0.1, T));
        if (!act.snd && T > 0.5) { act.snd = true; ud.sound?.breath?.(pal.breath, act.dur - 0.95); }
        aj = 0.45 * main;
        aNeck = [0.1 * wind - 0.04 * main, 0.08 * wind - 0.1 * main, -0.1 * main, 0.15 * wind - 0.12 * main];
        aYaw = Math.sin((T - 0.6) * 1.1) * 0.6 * main;
        aHips = 0.04 * wind;
        emit = sstep(0.55, 0.7, T) * (1 - sstep(act.dur - 0.5, act.dur - 0.3, T));
      }
      look.ty = look.tp = 0;
      if (act.t >= act.dur) act = null;
    }
    look.yaw += (look.ty - look.yaw) * f; look.pitch += (look.tp - look.pitch) * f;
    const breath = Math.sin(t * 1.3);
    // thân: khi đi hông nhún 2 lần mỗi chu kỳ, lắc ngang, ngực vặn ngược; khi bay thân ngóc / chúc theo hướng bay, nhô lên theo nhịp đập cánh
    bn.hips.position.set(hipsRest.x, hipsRest.y + (Math.cos(2 * w) * 0.035 - 0.03) * amt - fly.crouch * 0.38 + bob, hipsRest.z);
    bn.hips.rotation.set(Math.sin(w) * 0.025 * amt, Math.sin(w) * 0.05 * amt, fly.pitch + aHips * (1 - fly.air));
    bn.spine.rotation.set(0, -Math.sin(w) * 0.04 * amt, breath * 0.006 * (1 - fly.air));
    bn.chest.rotation.set(-Math.sin(w) * 0.02 * amt, -Math.sin(w) * 0.04 * amt, fly.crouch * 0.12);
    // cổ: bay thì duỗi thẳng ra trước, đầu giữ ngang
    neck.forEach((n, i) => {
      bn[n].rotation.y = look.yaw * share[i] + Math.sin(t * 0.5 + i) * 0.015 + Math.sin(w) * 0.035 * amt * (i < 2 ? 1 : 0) + aYaw * neckYaw[i];
      bn[n].rotation.z = look.pitch * share[i] + breath * 0.012 * (i ? 1 : 0.5) + (i === 3 ? -Math.cos(2 * w) * 0.03 * amt : 0)
        + neckFly[i] * fly.air * fly.tuck + (i === 3 ? -fly.pitch * 0.8 : 0) + (i === 0 ? fly.crouch * 0.15 : 0) + aNeck[i];
    });
    // đuôi: đi thì quẫy theo nhịp; bay thì duỗi thẳng ra sau, uốn nhẹ như bánh lái
    for (let i = 0; i < 8; i++) {
      const tb = bn["tail" + i], ground = 1 - fly.air;
      tb.rotation.y = (0.04 * (1 - amt) + Math.sin(t * 0.7 - i * 0.55) * (0.035 + i * 0.012) * (1 - 0.6 * amt)) * ground + Math.sin(w - 1 - i * 0.55) * (0.05 + i * 0.012) * amt
        + Math.sin(t * 0.9 - i * 0.6) * 0.03 * fly.air;
      tb.rotation.z = (Math.sin(t * 0.45 - i * 0.4) * 0.012 * i + (i < 2 ? 0.03 * amt : 0)) * ground
        + fly.air * fly.tuck * (i === 0 ? -0.36 : -0.02) + Math.sin(2 * Math.PI * flapPh - i * 0.7) * 0.03 * flapAmp * fly.air - (i === 0 ? fly.pitch * 0.6 : 0) + (i === 0 ? aTail : 0);
    }
    // chớp mắt
    if ((blinkT -= dt) < 0) { blink = 1; blinkT = 2.5 + rand() * 4; }
    blink = Math.max(0, blink - dt * 6);
    eyes.forEach((e) => e.userData.setLid(Math.sin(blink * Math.PI)));
    // thỉnh thoảng hé hàm thở phì / nhe nanh
    if ((jawT -= dt) < 0) { jaw = 1.6; jawT = 5 + rand() * 8; jawOpen = rand() < 0.3 ? 0.4 + rand() * 0.15 : 0.08 + rand() * 0.14; }   // thỉnh thoảng nhe nanh há rộng
    jaw = Math.max(0, jaw - dt);
    const jawWant = ud.jawOpen ?? Math.max(aj, act ? 0 : jaw > 0 ? jawOpen * Math.sin(Math.min(1, jaw / 1.6) * Math.PI) : 0);   // userData.jawOpen (radian) để giữ cố định
    lerpTo(bn.jaw.rotation, "z", -jawWant, Math.min(1, dt * 8));

    // ---- chân: dưới đất thì chống (lùi về sau đúng bằng quãng thân tiến = beta x sải bước) rồi nhấc lên đưa ra trước;
    //      trên không thì chân trước co sát ngực, chân sau duỗi ra sau; lúc hạ cánh duỗi thẳng xuống đón đất ----
    LEGS.forEach((L) => {
      const p = (gait + L.ph) % 1;
      let fx, lift = 0;
      if (p < beta) fx = 0.5 - p / beta;
      else { const s = (p - beta) / (1 - beta); fx = -0.5 + (1 - Math.cos(Math.PI * s)) / 2; lift = Math.sin(Math.PI * s); }
      bn[L.u].position.copy(L.upRest);
      bn[L.u].position.x += fx * (L.front ? 0.2 : 0.06) * amt;         // bả vai trượt theo chân trước -> bước dài hơn
      L.fx = fx; L.lift = lift;
    });
    g.updateMatrixWorld(true);
    g.getWorldQuaternion(gq);
    hp.set(hipsRest.x, hipsRest.y - fly.crouch * 0.38 + bob, 0);
    LEGS.forEach((L) => {
      foot.set(L.F.x + L.fx * stride * beta * amt, L.F.y + L.lift * 0.24 * amt - alt, L.F.z);   // điểm đặt chân trên mặt đất
      const tuck = fly.air * fly.tuck;
      if (tuck > 0) {                                                 // co chân khi bay (xoay theo độ ngóc của thân)
        const tx = L.front ? L.F.x - 0.25 : L.F.x - 0.85, ty = L.front ? 1.05 : 0.95, tz = L.F.z * (L.front ? 0.85 : 0.92);
        const c = Math.cos(fly.pitch), s = Math.sin(fly.pitch), dx = tx - hp.x, dy = ty - hp.y;
        foot.lerp(Rl.set(hp.x + dx * c - dy * s, hp.y + dx * s + dy * c, tz), tuck);
      }
      legIK(L, foot, -L.lift * (L.front ? 0.7 : 0.5) * amt - tuck * (L.front ? 1.1 : -0.6) - fly.crouch * (L.front ? 0.2 : -0.3), L.lift * (L.front ? -0.5 : 0.4) * amt + tuck * (L.front ? -0.6 : 0.5));
    });

    // ---- cánh: dưới đất thường xếp gọn, thỉnh thoảng vươn xoè ra, vẫy vài cái rồi xếp lại (userData.wingOpen = số 0..1 để giữ cố định);
    //      trên không: đập cánh / lượn ----
    if ((stretchT -= dt) < 0) { stretch = onGround && !walking ? 6 : 0; stretchT = 14 + rand() * 12; }
    stretch = Math.max(0, stretch - dt);
    const wantOpen = ud.wingOpen ?? (fstate !== "ground" ? fly.open : Math.max(aWing, stretch > 1.8 ? 0.9 : 0));
    wingOpen += (wantOpen - wingOpen) * (1 - Math.exp(-dt * (fstate === "ground" ? 1.6 : 4)));
    const flap = stretch > 1.8 && stretch < 4.6 ? Math.sin((4.6 - stretch) * 4.5) * wingOpen : 0;
    const air = Math.max(fly.air, fstate === "touchdown" ? 0.5 : 0);
    const lift = (wingOpen * 0.5 + flap * 0.3 + breath * 0.01 + Math.sin(2 * w) * 0.03 * amt) * (1 - air)
      + air * (flapAmp * fLift + (1 - flapAmp) * glideLift) + fly.lift * (1 - air) * 0.6 + aWingLift * (1 - air);
    const open = wingOpen * (1 - air * flapAmp * (1 - fOpen));
    const finger = flap * 0.5 * (1 - air) + air * flapAmp * Math.cos(2 * Math.PI * flapPh) * 0.6;
    wings.forEach((wg) => wg.pose(open, lift, finger, air * (flapAmp * fSweep + fly.sweep)));
    g.updateMatrixWorld(true);
    wings.forEach((wg) => wg.updateMembrane(bn.hips.localToWorld(anchor.set(-0.45, 0.42, wg.side * 0.42))));
    // hơi thở phun ra từ giữa 2 hàm, theo hướng đầu (hơi chúc xuống); hạt bay trong cảnh (không dính theo con rồng)
    if (emit > 0.01 && !breathFx) { let root = g; while (root.parent) root = root.parent; if (root !== g) breathFx = createBreath(root, { style: ud.breath ?? pal.breath }); }
    if (breathFx) {
      if (emit > 0.01) {
        bn.head.localToWorld(mouth.set(1.22, -0.24, 0));
        bn.head.getWorldQuaternion(qh);
        mdir.set(1, -0.2, 0).normalize().applyQuaternion(qh);
        breathFx.emit(mouth, mdir, dt, emit, g.scale.x, g.getWorldPosition(wp).y - (ud.altitude || 0));
      }
      breathFx.update(dt);
    }
  }
  g.userData.mode = "idle";
  g.userData.modes = ["idle", "walk", "fly"];
  g.userData.speed = 1;
  g.userData.velocity = 0;
  g.userData.altitude = 0;
  g.userData.flight = "ground";
  g.userData.update = update;
  return g;
}

// =====================================================================
// CÁNH MÀNG (kiểu cánh dơi): xương cánh (cánh tay, cẳng tay, cổ tay, 4 ngón dài, ngón cái có vuốt) là da liền dựng theo xương;
// màng cánh căng giữa các ngón và từ ngón cuối về tới hông, mép sau lõm vòng cung giữa 2 mũi ngón.
// Toạ độ cánh phải lúc xoè hẳn: gốc = khớp vai, x hướng trước, y lên, z ra ngoài (cánh trái lật gương theo z).
// =====================================================================
const WJ = { S: [0, 0, 0], E: [-0.5, 0.15, 1.7], W: [0.3, 0.3, 3.6], TH: [0.62, 0.3, 3.62] };
const WF = [                                                        // 4 ngón: [khớp giữa ngón, mũi ngón]
  [[0.25, 0.32, 4.9], [-0.1, 0.28, 6.3]],
  [[-0.5, 0.25, 4.6], [-1.6, 0.18, 5.7]],
  [[-1.0, 0.2, 4.0], [-2.7, 0.08, 4.6]],
  [[-1.1, 0.15, 3.4], [-2.9, 0.02, 2.9]],
];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// Quay 1 đốt xương từ hướng lúc xoè (d0, mặt cánh n0) sang hướng mới (d1, n1) - tính trong khung gốc cánh
const qFrame = (d, n) => {
  const D = V(d).normalize(), N = V(n); N.sub(D.clone().multiplyScalar(N.dot(D))).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(D, N, new THREE.Vector3().crossVectors(D, N)));
};
const qTurn = (d0, d1, n1, n0 = [0, 1, 0]) => qFrame(d1, n1).multiply(qFrame(d0, n0).invert());
// Dáng cánh xếp: cánh tay ngả ra sau - lên, cẳng tay gập về trước - lên (cổ tay nhô cao trên vai), các ngón úp xuôi về sau dọc sườn
const FOLD_N = [0.2, 0.05, 1];
const FOLD = (() => {
  const q = { wS: qTurn(sub3(WJ.E, WJ.S), [-0.9, 0.3, 0.3], FOLD_N), wE: qTurn(sub3(WJ.W, WJ.E), [0.55, 0.8, -0.2], FOLD_N) };
  q.wW = q.wE;
  const meta = [[-0.44, -0.87, 0.22], [-0.47, -0.86, 0.2], [-0.5, -0.85, 0.18], [-0.53, -0.83, 0.16]];   // các ngón khép sát như quạt gấp
  const phal = [[-0.72, -0.66, 0.2], [-0.75, -0.63, 0.18], [-0.78, -0.6, 0.16], [-0.81, -0.57, 0.14]];
  WF.forEach(([K, T], i) => { q["wM" + i] = qTurn(sub3(K, WJ.W), meta[i], FOLD_N); q["wP" + i] = qTurn(sub3(T, K), phal[i], FOLD_N); });
  return q;
})();
const WING_PARENT = { wS: null, wE: "wS", wW: "wE", wM0: "wW", wM1: "wW", wM2: "wW", wM3: "wW", wP0: "wM0", wP1: "wM1", wP2: "wM2", wP3: "wM3" };

function wingColor(p, n, tag) {
  let col = mixc(PAL.leg, PAL.back, sstep(0.0, 0.8, n[1]) * 0.7);
  col = mixc(col, PAL.side, sstep(0.0, -0.8, n[1]) * 0.5);
  if (tag === "finger") col = mixc(col, PAL.foot, sstep(0.3, 1, p[2] / 6.3) * 0.6);
  col.multiplyScalar(0.88 + 0.24 * fbm3(p[0] * 3, p[1] * 3, p[2] * 3));
  return [col.r, col.g, col.b, 0, 0, 1 + Math.log2((tag === "finger" ? 26 : 17) / 12)];
}
function wingSkeleton() {
  const B = [], P = [];
  const b = (name, parent, at) => B.push({ name, parent, at });
  const ell = (bone, c, r, tag, k = 0.04) => P.push({ bone, c, r, tag, k });
  const cone = (bone, a, bb, ra, rb, tag, k = 0.04) => P.push({ bone, a, b: bb, ra, rb, tag, k });
  const { S, E, W, TH } = WJ;
  b("wS", null, S); b("wE", "wS", E); b("wW", "wE", W);
  ell("wS", S, [0.22, 0.18, 0.24], "arm", 0.06);
  cone("wS", S, E, 0.19, 0.11, "arm", 0.05);
  ell("wS", [-0.2, 0.07, 0.68], [0.15, 0.12, 0.5], "arm", 0.06);       // bắp cánh tay
  ell("wE", E, [0.1, 0.09, 0.1], "arm", 0.03);
  cone("wE", E, W, 0.11, 0.07, "arm", 0.04);
  ell("wE", [-0.26, 0.2, 2.27], [0.14, 0.09, 0.42], "arm", 0.05);      // bắp cẳng tay
  ell("wW", W, [0.1, 0.08, 0.09], "arm", 0.03);
  cone("wW", W, TH, 0.06, 0.035, "finger", 0.02);                      // ngón cái
  WF.forEach(([K, T], i) => {
    b("wM" + i, "wW", W); b("wP" + i, "wM" + i, K);
    cone("wM" + i, W, K, 0.065, 0.045, "finger", 0.03);
    ell("wP" + i, K, [0.05, 0.05, 0.05], "finger", 0.02);
    cone("wP" + i, K, T, 0.045, 0.02, "finger", 0.015);
  });
  return { B, P };
}
// Ảnh màng cánh: nâu cam, sẫm dần về gốc, gân máu toả từ cổ tay ra mép sau, viền sẫm dọc xương
const membraneTex = new Map();
function membraneTexture(pal) {
  if (membraneTex.has(pal.name)) return membraneTex.get(pal.name);
  const [c0, c1, c2, c3] = pal.wing;
  const W = 512, Hh = 512, c = document.createElement("canvas"); c.width = W; c.height = Hh;
  const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, Hh, 0, 0);                      // dưới (v = 0) là cổ tay, trên (v = 1) là mép sau
  gr.addColorStop(0, c0); gr.addColorStop(0.3, c1); gr.addColorStop(0.8, c2); gr.addColorStop(1, c3);
  g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "60,30,10" : "230,180,120"},0.05)`; g.fillRect(Math.random() * W, Math.random() * Hh, 3 + Math.random() * 8, 3 + Math.random() * 8); }
  const vein = (x, y, a, w, depth) => {                               // gân chạy lên trên, rẽ nhánh
    let px = x, py = y;
    g.strokeStyle = `rgba(${pal.vein},${0.55 - depth * 0.1})`; g.lineWidth = w; g.lineCap = "round";
    g.beginPath(); g.moveTo(px, py);
    const n = 6 + Math.random() * 6;
    for (let k = 0; k < n; k++) {
      a += (Math.random() - 0.5) * 0.5; px += Math.sin(a) * 18; py -= Math.cos(a) * 18; g.lineTo(px, py);
      if (depth < 3 && Math.random() < 0.18) { g.stroke(); vein(px, py, a + (Math.random() < 0.5 ? -0.6 : 0.6), w * 0.6, depth + 1); g.beginPath(); g.moveTo(px, py); }
    }
    g.stroke();
  };
  for (let i = 0; i < 9; i++) vein(30 + Math.random() * (W - 60), Hh - Math.random() * 60, (Math.random() - 0.5) * 0.4, 3.5, 0);
  const edge = (x0, x1) => { const e = g.createLinearGradient(x0, 0, x1, 0); e.addColorStop(0, `rgba(${pal.vein},0.75)`); e.addColorStop(1, `rgba(${pal.vein},0)`); g.fillStyle = e; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), Hh); };
  edge(0, 26); edge(W, W - 26);                                       // sẫm sát xương ngón
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  membraneTex.set(pal.name, tex);
  return tex;
}
const membraneMat = (pal) => new THREE.MeshStandardMaterial({ map: membraneTexture(pal), side: THREE.DoubleSide, roughness: 0.72, emissive: pal.wingGlow, emissiveIntensity: 0.3 });

// 1 cánh: { group (gắn ở vai, cánh trái scale.z = -1), bones, update(open 0..1, lift, flap, anchor) }
function dragonWing(side, lite = 0) {
  const { B, P } = wingSkeleton();
  const { mesh, bones, rest, attach } = buildCreature({ key: "dragonWing-" + PAL.name + (lite ? "-lite" : ""), salt: wingColor.toString() + JSON.stringify(WF) + JSON.stringify(WJ) + JSON.stringify(DRAGON_COLORS[PAL.name]), bones: B, prims: P, color: wingColor, cell: 0.018, simplify: lite ? { tris: LITE.wing } : null, soft: 0.04, texture: { size: 1024, cellK: 1.3 } });
  scaleSkin(mesh, { bump: 0.01, sheen: PAL.sheen });
  const group = new THREE.Group();
  group.scale.z = side;
  group.add(mesh);
  // vuốt ngón cái, mũi nhọn ở đầu các ngón
  const parts = [["wW", hornGeo([WJ.W, WJ.TH, [WJ.TH[0] + 0.1, WJ.TH[1] + 0.01, WJ.TH[2]], [WJ.TH[0] + 0.17, WJ.TH[1] - 0.07, WJ.TH[2]]], 0.045, { cBase: PAL.claw[0], cTip: PAL.claw[1], pow: 2.5 })]];
  WF.forEach(([K, T], i) => parts.push(["wP" + i, pointGeo(lerp3(K, T, 0.97), sub3(T, K), [0, -1, 0], 0.22, 0.025, { flat: 1, bend: 0.1, cBase: PAL.claw[0], cTip: PAL.claw[1], seg: 6 })]));
  attachParts(parts, { attach, rest });

  // màng cánh: các mảnh lưới (A, B là 2 đường biên, đi từ gốc ra mép; sc = độ lõm mép sau)
  const SECT = [{ sc: 0 }, { sc: 0.2 }, { sc: 0.2 }, { sc: 0.2 }, { sc: 0.14 }];
  const NS = lite ? 12 : 22, NV = lite ? 6 : 12, per = (NS + 1) * (NV + 1);   // bản nhẹ: màng cánh thưa hơn
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(per * SECT.length * 3), uv = new Float32Array(per * SECT.length * 2), idx = [];
  SECT.forEach((_, k) => {
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NV; j++) {
      const v = k * per + i * (NV + 1) + j;
      uv[v * 2] = j / NV; uv[v * 2 + 1] = i / NS;
      if (i < NS && j < NV) idx.push(v, v + NV + 1, v + 1, v + 1, v + NV + 1, v + NV + 2);
    }
  });
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const membrane = new THREE.Mesh(geo, membraneMat(PAL));
  membrane.castShadow = true; membrane.receiveShadow = true; membrane.frustumCulled = false;
  membrane.userData.lodKeep = true;                                 // màng cánh đổi hình mỗi khung (lúc xếp thì nhỏ xíu) -> lod.js đừng coi là chi tiết vụn mà ẩn
  group.add(membrane);

  // điểm theo đường gấp khúc pts tại vị trí s (0..1 theo chiều dài)
  const along = (pts, s) => {
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(...sub3(pts[i], pts[i - 1])));
    const d = s * L.at(-1); let i = 1; while (i < pts.length - 1 && L[i] < d) i++;
    return lerp3(pts[i - 1], pts[i], (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1));
  };
  const tmp = new THREE.Vector3();
  const at = (bone, off = [0, 0, 0]) => group.worldToLocal(bones[bone].localToWorld(tmp.set(...off))).toArray();
  const tipOff = WF.map(([K, T]) => sub3(T, K));
  const qa = new THREE.Quaternion(), qLift = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), qInv = new THREE.Quaternion();
  const total = {};
  // open: 0 xếp gọn .. 1 xoè hẳn; lift: nâng cả cánh lên (radian); flap: uốn các ngón (mũi cánh trễ theo nhịp đập);
  // sweep: đưa cả cánh ra trước (+) / ra sau (-) (radian)
  const Y = new THREE.Vector3(0, 1, 0), qSweep = new THREE.Quaternion();
  function pose(open, lift = 0, flap = 0, sweep = 0) {
    for (const name in WING_PARENT) {
      total[name] = (total[name] ?? new THREE.Quaternion()).identity().slerp(FOLD[name], 1 - open);
      if (flap && name.startsWith("wP")) total[name].premultiply(qa.setFromAxisAngle(X, -flap * 0.4));
    }
    for (const name in WING_PARENT) {
      const par = WING_PARENT[name], q = bones[name].quaternion;
      if (par) q.copy(qInv.copy(total[par]).invert().multiply(total[name]));
      else q.copy(qSweep.setFromAxisAngle(Y, sweep)).multiply(qLift.setFromAxisAngle(X, -lift)).multiply(total[name]);
    }
  }
  // dựng lại màng theo vị trí xương hiện tại; anchor = điểm bám ở hông (toạ độ thế giới)
  function updateMembrane(anchorWorld) {
    const S = at("wS"), E = at("wE"), Wr = at("wW"), K = WF.map((_, i) => at("wP" + i)), T = WF.map((_, i) => at("wP" + i, tipOff[i]));
    const A = group.worldToLocal(tmp.copy(anchorWorld)).toArray();
    const F = WF.map((_, i) => [Wr, K[i], T[i]]);
    const lead = lerp3(lerp3(S, Wr, 0.5), E, -0.12);                    // mép trước hơi lõm vào
    const edges = [[[S, lead, Wr], [S, E, Wr]], [F[0], F[1]], [F[1], F[2]], [F[2], F[3]], [F[3], [Wr, E, S, A]]];
    edges.forEach(([ea, eb], k) => {
      const sc = SECT[k].sc;
      for (let i = 0; i <= NS; i++) for (let j = 0; j <= NV; j++) {
        const v = j / NV, s = (i / NS) * (1 - sc * Math.sin(Math.PI * v));
        const p = lerp3(along(ea, s), along(eb, s), v);
        pos.set(p, (k * per + i * (NV + 1) + j) * 3);
      }
    });
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return { group, bones, pose, updateMembrane };
}

// =====================================================================
// Danh sách quái vật
// =====================================================================
export const MONSTERS = { dragon, kaiju, ...Object.fromEntries(DINOS.map((k) => [k, (o) => dinosaur(k, o)])) };
export const MONSTER_COLORS = { dragon: DRAGON_COLORS, kaiju: KAIJU_COLORS, ...Object.fromEntries(DINOS.map((k) => [k, { [k]: DINO_COLORS[k] }])) };   // bảng màu của từng loài
export function makeMonster(type, { size = 1, seed = 1, color, saddle, lite } = {}) {   // saddle (rồng): [x0, x1] bỏ gai lưng chỗ yên cưỡi
  const make = MONSTERS[type];
  if (!make) throw new Error("Không có quái vật: " + type);
  const g = make({ seed, color, saddle, lite });
  g.scale.setScalar(size);
  g.traverse((o) => { if (o.material?.userData?.uBump) o.material.userData.uBump.value *= size; });
  g.userData.type = type;
  g.userData.impostorKey = `${type}:${color ?? ""}`;                // mức rất xa (lod.js -> impostor.js): ảnh chụp dùng chung theo loài + bảng màu
  return g;
}
export function updateMonsters(root, dt, t) { root.traverse((o) => o.userData?.type && o.userData.update?.(dt, t)); }
