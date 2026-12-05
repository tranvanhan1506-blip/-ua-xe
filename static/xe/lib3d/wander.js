// Cho con vật tự đi lang thang trong một vùng tròn quanh chỗ được thả.
//   const herd = createWander({ scene, avoid, heightAt });
//     avoid(x, z)   -> true nếu chỗ đó không được bước vào (nhà, ô phố, hàng rào, mặt đường...)
//     heightAt(x, z) -> độ cao mặt đất
//   herd.release(animal, x, z, { radius = 1000, at })  // thả con vật (makeAnimal), vùng lang thang quanh (x, z)
//     at = { x, z, h }: đặt con vật ở vị trí / hướng này thay vì ngay tâm vùng (khi mở lại bản đồ đã lưu)
//   herd.update(dt, t)                              // gọi mỗi khung hình
// Mỗi con: đứng nghỉ một lúc (ăn cỏ, ngó quanh) -> chọn điểm ngẫu nhiên trong vùng -> đi tới (đôi khi chạy)
// -> lại nghỉ. Gặp chỗ cấm hoặc con vật khác chắn thì quay sang hướng khác.
// Con vật có gait.self = true (quái vật ở creatures.js) thì tự lo tốc độ: wander chỉ đặt userData.move (muốn đi bao nhiêu),
// còn dời đi theo userData.velocity của nó và nhấc lên theo userData.altitude (đang bay).
import { THREE } from "../../lib3d/core.js";

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Tốc độ đi bộ (m/s) theo loại dáng đi; con nào có gait.speed thì dùng số đó
const BASE_SPEED = { quad: 1.4, biped: 2.5, hop: 2.2, crawl: 0.7 };

export function createWander({ scene, avoid = () => false, heightAt = () => 0 }) {
  const list = [];

  // Bán kính "thân" con vật (để không đi xuyên qua nhau)
  function sizeOf(a) {
    const s = new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3());
    return Math.max(0.3, Math.max(s.x, s.z) / 2);
  }

  function pickTarget(w) {
    for (let k = 0; k < 20; k++) {
      // điểm ngẫu nhiên: thường đi quanh quẩn gần chỗ đang đứng, thỉnh thoảng đi xa trong cả vùng
      const far = Math.random() < 0.25;
      const ang = Math.random() * Math.PI * 2, d = far ? Math.sqrt(Math.random()) * w.radius : 20 + Math.random() * 80;
      const cx = far ? w.home.x : w.a.position.x, cz = far ? w.home.z : w.a.position.z;
      const x = cx + Math.cos(ang) * d, z = cz + Math.sin(ang) * d;
      if (Math.hypot(x - w.home.x, z - w.home.z) > w.radius) continue;
      if (!avoid(x, z)) return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  function release(animal, x, z, { radius = 1000, at = null } = {}) {
    if (!animal.parent) scene.add(animal);
    const px = at ? at.x : x, pz = at ? at.z : z;
    animal.position.set(px, heightAt(px, pz), pz);
    animal.rotation.y = at ? at.h : Math.random() * Math.PI * 2;
    animal.userData.home = { x, z, radius };
    const gait = animal.userData.gait;
    const w = {
      a: animal, home: new THREE.Vector3(x, 0, z), radius, r: sizeOf(animal),
      speed: gait ? gait.speed : BASE_SPEED.quad,
      state: "rest", timer: 1 + Math.random() * 4, target: null, run: 1, cur: 0, ground: animal.position.y,
    };
    list.push(w);
    return animal;
  }

  function step(w, dt) {
    const a = w.a, ud = a.userData;
    w.timer -= dt;
    let want = 0;
    if (w.state === "rest") {
      if (w.timer <= 0) {
        w.target = pickTarget(w);
        if (w.target) { w.state = "walk"; w.run = Math.random() < 0.15 ? 2.2 : 1; w.timer = 120; }
        else w.timer = 2;
      }
    } else {
      const dx = w.target.x - a.position.x, dz = w.target.z - a.position.z, dist = Math.hypot(dx, dz);
      if (dist < 1 || w.timer <= 0) { w.state = "rest"; w.timer = 3 + Math.random() * 10; }
      else {
        const diff = wrap(Math.atan2(-dz, dx) - a.rotation.y);
        a.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.5);
        want = Math.abs(diff) > 1.2 ? 0.3 : Math.min(1, dist / 3);   // quay gần đúng hướng rồi mới đi nhanh
      }
    }
    // Tăng / giảm tốc từ từ
    w.cur += (want * w.run - w.cur) * Math.min(1, dt * 2);
    const self = ud.gait && ud.gait.self;
    const v = self ? ud.velocity || 0 : w.cur * w.speed;
    if (v > 0.01) {
      const nx = a.position.x + Math.cos(a.rotation.y) * v * dt, nz = a.position.z - Math.sin(a.rotation.y) * v * dt;
      const ahead = w.r + 0.5;
      const px = nx + Math.cos(a.rotation.y) * ahead, pz = nz - Math.sin(a.rotation.y) * ahead;
      // (đang đứng sẵn trong chỗ cấm - ví dụ được thả ngay trên đường - thì cho đi ra)
      const blocked = (avoid(px, pz) && !avoid(a.position.x, a.position.z)) || Math.hypot(nx - w.home.x, nz - w.home.z) > w.radius ||
        list.some((o) => o !== w && Math.hypot(o.a.position.x - nx, o.a.position.z - nz) < o.r + w.r &&
          Math.hypot(o.a.position.x - nx, o.a.position.z - nz) < Math.hypot(o.a.position.x - a.position.x, o.a.position.z - a.position.z));
      if (blocked) {                                   // gặp chỗ cấm / con khác: dừng lại, lát nữa chọn đường khác
        w.cur = 0;
        w.state = "rest";
        w.timer = 0.5 + Math.random();
        a.rotation.y += (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random());
      } else {
        a.position.x = nx;
        a.position.z = nz;
        w.ground += (heightAt(nx, nz) - w.ground) * Math.min(1, dt * 8);
      }
    }
    a.position.y = w.ground + (self ? ud.altitude || 0 : 0);
    ud.move = w.cur * (w.run > 1 ? 1.6 : 1);
  }

  return {
    release,
    get count() { return list.length; },
    update(dt, t) {
      const h = Math.min(dt, 0.05);
      list.forEach((w) => { step(w, h); w.a.userData.update(h, t); });
    },
  };
}
