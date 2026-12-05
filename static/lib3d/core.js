// Thư viện lõi 3D: vật liệu và khối cơ bản dùng chung cho xe, nhà, cây, đường.
// Đơn vị: mét. Mặt đất ở y = 0.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export { THREE };

// ---------- Chặn kính trong suốt thật (transmission) cho MỌI chất liệu, cả mô hình GLB ----------
// three.js: hễ 1 vật có transmission > 0 trên màn hình -> mỗi khung vẽ lại TOÀN BỘ cảnh thêm 1 lần (ảnh nền cho kính)
// -> Quỷ Cơ (oni_mat_shpere_cover), rồng con, xe rx7: map Vương quốc ~30 -> ~10 FPS (2026-11-21). Đổi thành kính trong suốt thường.
{
  const P = THREE.MeshPhysicalMaterial.prototype;
  Object.defineProperty(P, "transmission", {
    configurable: true,
    get() { return 0; },
    set(v) {
      if (!(v > 0)) return;
      this.transparent = true; this.depthWrite = false;
      this.opacity = Math.min(this.opacity ?? 1, 0.35);           // GLTFLoader đặt opacity (màu gốc) trước rồi mới tới transmission
    },
  });
}

// ---------- Vật liệu ----------

const paintCache = new Map();
// Sơn bóng theo màu (dùng lại vật liệu nếu cùng màu)
export function paint(color, { rough = 0.4, metal = 0.2 } = {}) {
  const key = `${color}-${rough}-${metal}`;
  if (!paintCache.has(key)) {
    paintCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  }
  return paintCache.get(key);
}

// Vật liệu phát sáng (đèn, biển hiệu)
export function glow(color, intensity = 1) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });
}

export const MAT = {
  chrome:   new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.15, metalness: 0.95 }),
  rubber:   new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.95 }),
  dark:     new THREE.MeshStandardMaterial({ color: 0x343a40, roughness: 0.7 }),
  black:    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 }),
  white:    new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.5 }),
  glass:    new THREE.MeshStandardMaterial({ color: 0x9fd8ef, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.55 }),
  asphalt:  new THREE.MeshStandardMaterial({ color: 0x3d4248, roughness: 0.95 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xc9c5bd, roughness: 0.9 }),
  grass:    new THREE.MeshStandardMaterial({ color: 0x7cb342, roughness: 1 }),
  dirt:     new THREE.MeshStandardMaterial({ color: 0xc8a97e, roughness: 1 }),
  wood:     new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.9 }),
  sidewall: new THREE.MeshStandardMaterial({ color: 0x6b6f76, roughness: 0.9 }),
  line:     new THREE.MeshBasicMaterial({ color: 0xffd166 }),
  stripe:   new THREE.MeshBasicMaterial({ color: 0xf1f3f5 }),
  headlight: glow(0xfff3b0, 0.9),
  taillight: glow(0xe63946, 0.6),
  indicator: glow(0xffa62b, 0.6),
};

// ---------- Khối cơ bản ----------

function finish(mesh, x, y, z) {
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Hộp: dài (x) x cao (y) x rộng (z), tâm tại (x, y, z)
export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  return finish(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z);
}

// Hộp bo góc (thân xe, cabin...)
export function rbox(w, h, d, mat, x = 0, y = 0, z = 0, radius = 0.12) {
  const r = Math.min(radius, w / 2, h / 2, d / 2);
  return finish(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat), x, y, z);
}

// Hình trụ. axis: "y" đứng, "z" nằm ngang ngang xe (bánh), "x" nằm dọc xe
export function cyl(r, len, mat, x = 0, y = 0, z = 0, { axis = "y", seg = 24, rTop = r } = {}) {
  const mesh = finish(new THREE.Mesh(new THREE.CylinderGeometry(rTop, r, len, seg), mat), x, y, z);
  if (axis === "z") mesh.rotation.x = Math.PI / 2;
  if (axis === "x") mesh.rotation.z = Math.PI / 2;
  return mesh;
}

export function sphere(r, mat, x = 0, y = 0, z = 0, seg = 16) {
  return finish(new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat), x, y, z);
}

export function cone(r, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  return finish(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat), x, y, z);
}

// Mặt phẳng nằm trên mặt đất (vạch kẻ, sân...)
export function flat(w, d, mat, x = 0, y = 0.01, z = 0) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- Chữ / biển hiệu ----------

// Tạo texture có chữ (biển hiệu, số lô, biển số xe)
export function textTexture(text, { w = 512, h = 128, bg = "#1d3557", color = "#fff", font = "bold 72px Segoe UI, sans-serif" } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Tấm biển phẳng đứng, mặt hướng về +z
export function sign(text, w, h, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ map: textTexture(text, opts), roughness: 0.6 });
  if (opts.glow) {
    mat.emissive = new THREE.Color(0xffffff);
    mat.emissiveMap = mat.map;
    mat.emissiveIntensity = opts.glow;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return mesh;
}

// ---------- Tiện ích ----------

// Gom nhiều mesh vào một group
export function group(...children) {
  const g = new THREE.Group();
  children.flat().forEach((c) => c && g.add(c));
  return g;
}

// Bật/tắt hiệu ứng sáng lên khi rê chuột (dùng cho nhà, xe...)
export function setHighlight(obj, on) {
  obj.traverse((m) => {
    if (!m.isMesh || !m.material || !m.material.emissive) return;
    if (!m.userData.baseMat) m.userData.baseMat = m.material;
    if (on) {
      const base = m.userData.baseMat, hl = base.clone();
      hl.onBeforeCompile = base.onBeforeCompile;               // giữ shader riêng (vảy, lông...) - clone() không chép
      if (base.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) hl.customProgramCacheKey = base.customProgramCacheKey;
      hl.emissive = new THREE.Color(0xffd166);
      hl.emissiveIntensity = 0.25;
      m.material = hl;
    } else {
      m.material = m.userData.baseMat;
    }
  });
}

// Gộp các mảnh con đứng yên cùng vật liệu thành 1 mesh -> máy vẽ nhanh hơn nhiều.
// Chỉ gộp mesh là con TRỰC TIẾP của group; group con (bộ phận chuyển động) giữ nguyên.
// Mesh nào cần giữ riêng (để di chuyển / đổi kích thước) thì đặt userData.keep = true.
export function mergeStatic(group) {
  const byMat = new Map();
  group.children.forEach((m) => {
    if (!m.isMesh || m.userData.keep || !m.geometry.index || m.morphTargetInfluences) return;
    if (!byMat.has(m.material)) byMat.set(m.material, []);
    byMat.get(m.material).push(m);
  });
  byMat.forEach((meshes, mat) => {
    if (meshes.length < 2) return;
    const geos = meshes.map((m) => {
      m.updateMatrix();
      const g = m.geometry.clone().applyMatrix4(m.matrix);
      if (!g.attributes.uv) return null;
      return g;
    });
    if (geos.includes(null)) return;
    const merged = mergeGeometries(geos);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = meshes.some((m) => m.castShadow);
    mesh.receiveShadow = meshes.some((m) => m.receiveShadow);
    meshes.forEach((m) => group.remove(m));
    group.add(mesh);
  });
  return group;
}

// Gộp theo "kiểu bề mặt": các mảnh khác màu nhưng cùng độ nhám / kim loại gộp thành 1 lưới, màu từng mảnh ghi vào màu đỉnh (vertex color).
// Chỉ gộp vật liệu MeshStandardMaterial thường: không phát sáng, không trong suốt, không ảnh dán, không shader riêng
// (đèn, kính, còi hú... đổi độ sáng lúc chạy nên giữ riêng). Vật liệu gộp dùng chung giữa mọi vật cùng kiểu.
const LOOK_MATS = new Map(), plainCompile = THREE.Material.prototype.onBeforeCompile;
function lookKey(m) {
  if (m.type !== "MeshStandardMaterial" || m.map || m.transparent || m.opacity < 1 || m.alphaTest || m.vertexColors || m.userData.keep) return null;
  if (m.emissive.getHex() !== 0 || m.onBeforeCompile !== plainCompile || m.normalMap || m.roughnessMap || m.envMap || m.wireframe) return null;
  // chia thô: kim loại / không × 3 mức nhám (mảnh nhỏ lệch nhám chút mắt không thấy, đổi lại ít lệnh vẽ hơn hẳn)
  const metal = m.metalness >= 0.5 ? 1 : 0, rough = m.roughness < 0.35 ? 0 : m.roughness < 0.65 ? 1 : 2;
  return `${metal}|${rough}|${m.side}|${m.flatShading ? 1 : 0}`;
}
const LOOK_ROUGH = [0.25, 0.5, 0.85], LOOK_METAL = [0.15, 0.8];
// vật liệu gộp dùng chung theo kiểu bề mặt của m (null: m không gộp theo kiểu được) - mergeByLook / rigidmerge.js
export function lookMat(m) {
  const k = lookKey(m); if (!k) return null;
  if (!LOOK_MATS.has(k)) LOOK_MATS.set(k, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: LOOK_ROUGH[+k.split("|")[1]], metalness: LOOK_METAL[+k[0]], side: m.side, flatShading: m.flatShading }));
  return LOOK_MATS.get(k);
}
export function mergeByLook(group) {
  const byKey = new Map();
  group.children.forEach((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.userData.keep || Array.isArray(m.material) || m.morphTargetInfluences) return;
    const k = lookKey(m.material);
    if (!k) return;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(m);
  });
  byKey.forEach((meshes, k) => {
    if (meshes.length < 2) return;
    const geos = [];
    for (const m of meshes) {
      m.updateMatrix();
      let g = m.geometry.index ? m.geometry.clone() : m.geometry.clone();
      g.applyMatrix4(m.matrix);
      if (!g.attributes.uv || !g.attributes.normal) return;
      for (const n of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(n)) g.deleteAttribute(n);
      if (!g.index) { const idx = []; for (let i = 0; i < g.attributes.position.count; i++) idx.push(i); g.setIndex(idx); }
      const c = m.material.color, n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.morphAttributes = {};
      geos.push(g);
    }
    const merged = mergeGeometries(geos);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, lookMat(meshes[0].material));
    mesh.castShadow = meshes.some((m) => m.castShadow);
    mesh.receiveShadow = meshes.some((m) => m.receiveShadow);
    meshes.forEach((m) => group.remove(m));
    group.add(mesh);
  });
  return group;
}

// Gộp cho cả cây: group gốc + mọi group con có userData.static = true
//   byLook: gộp tiếp các mảnh khác màu cùng kiểu bề mặt (ít lệnh vẽ hơn nhiều, dùng cho xe)
export function mergeTree(root, { byLook = false } = {}) {
  const groups = [root];
  root.traverse((o) => { if (o !== root && o.isGroup && o.userData.static) groups.push(o); });
  groups.forEach(mergeStatic);
  if (byLook) {                                         // cả các nhóm chuyển động (thang, thùng ben...): nhóm vẫn xoay / dời, chỉ gộp mảnh bên trong
    const all = [];
    root.traverse((o) => { if (o.isGroup || o === root) all.push(o); });
    all.forEach(mergeByLook);
  }
  return root;
}

// ---------- Lá / tấm ảnh cắt (alphaTest) không biến mất khi ở xa ----------
// Ở xa card đồ hoạ đọc ảnh thu nhỏ (mipmap): độ đặc của lá bị trung bình với chỗ trống -> tụt dưới ngưỡng alphaTest -> lá bị cắt hết, cây trơ cành.
// Bù lại: nhân độ đặc theo mức thu nhỏ đang đọc (mỗi mức x2 thì +k), tán lá ở xa giữ độ dày như gần. Gọi sau khi đã gán onBeforeCompile (nối tiếp được).
//   keepAlphaFar(mat)          // mat có map + alphaTest
export function keepAlphaFar(mat, k = 0.28) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
{ vec2 tp = vMapUv * vec2(textureSize(map, 0)); vec2 ex = dFdx(tp), ey = dFdy(tp);
  float lod = max(0.0, 0.5 * log2(max(dot(ex, ex), dot(ey, ey))));
  diffuseColor.a *= 1.0 + lod * ${k.toFixed(3)}; }
#endif`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : "") + "|alphaFar";
  return mat;
}
