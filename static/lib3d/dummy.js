// Thư viện HÌNH NỘM tập chém (cọc gỗ + thân rơm + đầu bao bố) - mục tiêu thử đòn cho tướng / lính.
//   const d = makeDummy(); scene.add(d); d.position.set(x, 0, z);
//   d.userData.target = { radius, h0, h1 }      -> trụ trúng đòn (từ h0 tới h1 m trên mặt đất), dùng cho hero_arissa.js targets
//   d.userData.hit(dir, power, tint)             -> bị chém: nghiêng lắc như lò xo theo hướng đòn dir (Vector3 thế giới), nháy đỏ (tint "poison": nháy tím nhạt)
//   mỗi khung: d.userData.update(dt)
// Nhẹ: ~20 khối đơn giản, không đèn riêng.
import { THREE } from "./core.js";

export function makeDummy({ straw = 0xc8a85a, cloth = 0x8a7a5e } = {}) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);       // body nghiêng quanh chân cọc
  const M = (color, rough = 1) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const wood = M(0x6b4a2b, 0.9), rope = M(0x5a4630), mStraw = M(straw), mCloth = M(cloth);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  add(new THREE.BoxGeometry(0.9, 0.08, 0.12), wood, 0, 0.04, 0, g); add(new THREE.BoxGeometry(0.12, 0.08, 0.9), wood, 0, 0.04, 0, g);   // đế chữ thập
  add(new THREE.CylinderGeometry(0.05, 0.06, 1.75, 8), wood, 0, 0.875, 0);                                        // cọc
  add(new THREE.CylinderGeometry(0.2, 0.24, 0.72, 12), mStraw, 0, 1.15, 0);                                       // thân rơm
  for (const y of [0.88, 1.15, 1.42]) add(new THREE.TorusGeometry(0.225, 0.018, 6, 18).rotateX(Math.PI / 2), rope, 0, y, 0);
  add(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6).rotateZ(Math.PI / 2), wood, 0, 1.38, 0);                  // tay ngang
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.085, 0.32, 8).rotateZ(Math.PI / 2), mStraw, s * 0.42, 1.38, 0);
  add(new THREE.TorusGeometry(0.075, 0.02, 6, 12).rotateX(Math.PI / 2), rope, 0, 1.53, 0);                      // dây buộc cổ
  add(new THREE.SphereGeometry(0.15, 12, 10), mCloth, 0, 1.66, 0);                                              // đầu bao bố
  const flashMats = [mStraw, mCloth];
  // nghiêng = véc tơ trục * góc (2 thành phần x, z), lò xo tắt dần
  const tilt = new THREE.Vector2(), vel = new THREE.Vector2(), ax = new THREE.Vector3();
  let flash = 0, tint = [6, 0.6, 0.4];
  g.userData.target = { radius: 0.27, h0: 0.75, h1: 1.82 };
  g.userData.hit = (dir, power = 1, kind = null) => {
    const d = new THREE.Vector3(dir.x, 0, dir.z); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize();
    vel.x += d.z * 4.5 * power; vel.y += -d.x * 4.5 * power;            // trục quay = lên × hướng đòn -> đỉnh ngả theo hướng đòn
    tint = kind === "poison" ? [0.6, 0.12, 1.3] : [6, 0.6, 0.4]; flash = kind === "poison" ? 0.2 : 0.14;
  };
  g.userData.update = (dt) => {
    vel.x += (-60 * tilt.x - 7 * vel.x) * dt; vel.y += (-60 * tilt.y - 7 * vel.y) * dt;
    tilt.addScaledVector(vel, dt); tilt.clampLength(0, 0.45);
    const a = tilt.length(); if (a > 1e-5) body.quaternion.setFromAxisAngle(ax.set(tilt.x / a, 0, tilt.y / a), a); else body.quaternion.identity();
    flash = Math.max(0, flash - dt);
    for (const m of flashMats) m.emissive.setRGB(flash * tint[0], flash * tint[1], flash * tint[2]);
  };
  return g;
}
