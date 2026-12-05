// GỘP VẬT CÓ KHỚP thành vài lưới có xương (dùng chung: người dựng bằng code, sau này thú / quái dựng code).
//   Vật dựng từ nhiều mảnh treo trên khớp (Group xoay được) tốn 1 lệnh vẽ / mảnh (người: ~66). Ở đây mỗi mảnh mang
//   1 xương (Bone con của chính mảnh đó, trùng vị trí) rồi mọi mảnh cùng vật liệu / cùng kiểu bề mặt gộp thành 1 SkinnedMesh,
//   mỗi đỉnh bám 100% vào xương của mảnh mình -> khớp xoay / mảnh co giãn (nháy mắt, thở) thì phần đó theo y như cũ.
//   Mảnh gốc vẫn ở nguyên chỗ nhưng không vẽ (vật liệu ẩn): code cũ giữ tham chiếu vẫn chạy, chọn quân bằng tia vẫn trúng mảnh gốc.
//   Không gộp: mảnh trong suốt, có shader riêng, có morph, đã là SkinnedMesh / InstancedMesh, userData.keep; nhóm chỉ 1 mảnh.
//   import { mergeRigid } from "../lib3d/rigidmerge.js";
//   const R = mergeRigid(root, { small: 0.09 });   // -> { big: [SkinnedMesh], small: [SkinnedMesh] } (small: mảnh bán kính < small, để ẩn khi ở xa)
//   Gắn thêm đồ SAU khi gộp (vũ khí, wearGear) thì đồ đó vẫn là lưới riêng như thường.
import { THREE, lookMat } from "./core.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const RIGID_HIDDEN = new THREE.MeshBasicMaterial({ visible: false });   // mảnh gốc đã gộp: renderer + bóng bỏ qua
const plainCompile = THREE.Material.prototype.onBeforeCompile;
const noRay = () => {};

export function mergeRigid(root, { small = 0.09 } = {}) {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const sets = new Map();                                    // khoá -> { mat, look, small, items: [mesh] }
  root.traverse((m) => {
    if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.userData.keep || Array.isArray(m.material) || m.morphTargetInfluences) return;
    const M = m.material;
    if (!M || M === RIGID_HIDDEN || M.transparent || M.opacity < 1 || M.onBeforeCompile !== plainCompile || M.userData.keep || !m.geometry.attributes.normal) return;
    for (let o = m; o; o = o.parent) if (!o.visible) return;   // mảnh đang ẩn (đồ thay đổi) giữ riêng
    const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    const lm = lookMat(M), isSmall = g.boundingSphere.radius < small;
    const key = (isSmall ? "s" : "b") + (lm ? "L" + lm.uuid : "M" + M.uuid);
    if (!sets.has(key)) sets.set(key, { mat: lm ?? M, look: !!lm, small: isSmall, items: [] });
    sets.get(key).items.push(m);
  });
  const bones = [], boneIdx = new Map(), out = { big: [], small: [] }, made = [];
  const boneFor = (m) => {
    if (!boneIdx.has(m)) { const b = new THREE.Bone(); b.name = "rig_" + bones.length; m.add(b); boneIdx.set(m, bones.length); bones.push(b); }
    return boneIdx.get(m);
  };
  const M4 = new THREE.Matrix4();
  for (const S of sets.values()) {
    if (S.items.length < 2) continue;
    const needUv = !!S.mat.map || S.items.some((m) => m.geometry.attributes.uv), keepCol = !S.look && S.mat.vertexColors;
    const geos = [];
    for (const m of S.items) {
      let g = m.geometry.clone();
      if (!g.index) { const n = g.attributes.position.count, idx = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
      g.applyMatrix4(M4.multiplyMatrices(rootInv, m.matrixWorld));
      const n = g.attributes.position.count;
      for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv", ...(keepCol ? ["color"] : [])].includes(a)) g.deleteAttribute(a);
      g.morphAttributes = {};
      if (needUv && !g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      if (!needUv && g.attributes.uv) g.deleteAttribute("uv");
      if (keepCol && !g.attributes.color) { const c = new Float32Array(n * 3).fill(1); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
      if (S.look) {                                          // màu mảnh ghi vào đỉnh (vật liệu chung trắng + vertexColors)
        const c = m.material.color, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      }
      const bi = boneFor(m), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
      g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
      g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
      geos.push(g);
    }
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const sm = new THREE.SkinnedMesh(merged, S.mat);
    sm.name = S.small ? "rigid_small" : "rigid";
    sm.castShadow = !S.small && S.items.some((m) => m.castShadow);
    sm.receiveShadow = S.items.some((m) => m.receiveShadow);
    sm.raycast = noRay;                                       // tia chọn quân trúng mảnh gốc (rẻ hơn tính xương từng đỉnh)
    merged.computeBoundingSphere();
    sm.boundingSphere = merged.boundingSphere.clone(); sm.boundingSphere.radius *= 1.3;   // khung cắt tầm nhìn: dư cho tay chân vung
    for (const m of S.items) { m.material = RIGID_HIDDEN; m.castShadow = false; m.receiveShadow = false; }
    root.add(sm);
    made.push(sm); (S.small ? out.small : out.big).push(sm);
  }
  if (!made.length) return out;
  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);                    // nghịch đảo xương lấy theo dáng lúc gộp
  for (const sm of made) sm.bind(skel, sm.matrixWorld.clone());
  return out;
}
