// Xe tải về (GLB) làm XE NGƯỜI CHƠI (không thả ra đường): nạp trước rồi dùng như xe vẽ code - makeVehicle(key) / placeVehicle(item)
//   import { loadGlbCar, GLB_CARS, isGlbCar } from "./lib3d/glbcars.js";
//   await loadGlbCar("rx7");                // nạp 1 lần (đăng ký vào VEHICLE_MAKERS), sau đó makeVehicle("rx7") chạy đồng bộ
//   Quy ước giống xe vẽ code: đầu xe +x, bánh chạm đất y = 0, userData.wheels (bánh tách riêng thì lăn + đánh lái được)
//   Nguồn / giấy phép: CC-BY-4.0, xem CREDITS.md
import { THREE } from "../../lib3d/core.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VEHICLE_MAKERS } from "../../lib3d/vehicles.js";

// len: chiều dài xe ngoài đời (m) · yaw: xoay để đầu xe về +x (cả 2 mẫu gốc đầu xe hướng +z)
// wheels: tên nút bánh xe (tách riêng) · hide: nút bỏ đi (tấm nền đổ bóng...)
export const GLB_CARS = {
  zombie: { url: "static/models/cars/zombie_pickup.glb", len: 5.4, yaw: Math.PI / 2, wheels: null, hide: null },
  rx7: { url: "static/models/cars/rx7.glb", len: 4.3, yaw: Math.PI / 2, wheels: /^Circle/, hide: /^Plane/ },
};
export const isGlbCar = (key) => key in GLB_CARS;

const cache = {};
export function loadGlbCar(key) {
  const C = GLB_CARS[key];
  if (!C) return Promise.resolve(false);
  return (cache[key] ??= new GLTFLoader().loadAsync(C.url).then((g) => {
    const src = g.scene;
    if (C.hide) { const del = []; src.traverse((n) => { if (C.hide.test(n.name)) del.push(n); }); del.forEach((n) => n.parent.remove(n)); }
    src.traverse((n) => { if (n.isCamera || n.isLight) n.visible = false; });
    VEHICLE_MAKERS[key] = () => build(src, C);
    return true;
  }));
}

function build(src, C) {
  const v = new THREE.Group(), inner = new THREE.Group();
  v.name = "xe " + Object.keys(GLB_CARS).find((k) => GLB_CARS[k] === C);
  const model = src.clone(true);
  inner.add(model); v.add(inner);
  inner.rotation.y = C.yaw;
  v.updateMatrixWorld(true);
  const box = new THREE.Box3();
  model.traverse((m) => { if (m.isMesh && m.visible) box.expandByObject(m); });
  const size = box.getSize(new THREE.Vector3());
  const k = C.len / size.x;                                    // (đã xoay: chiều dài nằm theo x)
  inner.scale.setScalar(k);
  v.updateMatrixWorld(true);
  box.makeEmpty(); model.traverse((m) => { if (m.isMesh && m.visible) box.expandByObject(m); });
  const c = box.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -box.min.y, -c.z);                  // giữa xe ở gốc, bánh chạm đất
  v.updateMatrixWorld(true);
  model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.keep = true; } });   // keep: không gộp lưới tải về
  // bánh tách riêng: bọc trong trục quay (spin quanh z = trục bánh) + nhóm ngoài để đánh lái (rotation.y) như bánh vẽ code
  v.userData.wheels = [];
  if (C.wheels) {
    const found = [];
    model.traverse((n) => { if (C.wheels.test(n.name) && !found.some((f) => isUnder(n, f))) found.push(n); });
    for (const n of found) {
      const wb = new THREE.Box3().setFromObject(n), wc = v.worldToLocal(wb.getCenter(new THREE.Vector3()));
      const g = new THREE.Group(), spin = new THREE.Group();
      g.position.copy(wc); g.add(spin); v.add(g);
      v.updateMatrixWorld(true);
      spin.attach(n);                                          // giữ nguyên vị trí trên màn hình, đổi cha sang trục quay
      g.userData.spin = spin; g.userData.R = Math.max(0.2, (wb.max.y - wb.min.y) / 2);
      v.userData.wheels.push(g);
    }
  }
  v.userData.glb = true;
  return v;
}
const isUnder = (n, p) => { for (let q = n.parent; q; q = q.parent) if (q === p) return true; return false; };
