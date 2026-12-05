// Xe chạy ngược chiều trên con đường dài (cho đường sinh động). Xe máy tự lái bám làn bên phải theo chiều của nó.
//   const traffic = createRoadTraffic({ scene, road, items, max: 3 });
//   mỗi khung hình: traffic.update(dt, t, { s: quãng đường của xe người chơi, x, z, player: [[x, z, r], ...] (thân xe người chơi), blockedAt })
//   traffic.others() -> [{ circles }] để xe người chơi không đi xuyên qua (truyền vào createPlayerCar({ others }))
//   traffic.onHonk(fn) -> fn() khi xe ngược chiều phải dừng vì xe người chơi lấn làn
//   redAt(sĐầuXe) -> true nếu trước đầu xe (chạy theo chiều s giảm) có đèn đỏ -> xe dừng chờ
// Xe mới xuất hiện phía trước xe người chơi (cách ít nhất 170m), chạy về phía người chơi rồi biến mất sau lưng.
// Gặp chướng ngại vật chưa dọn thì xe không xuất hiện ở đoạn đó; lỡ gặp thì dừng lại chờ.
import { THREE } from "../../lib3d/core.js";
import { placeVehicle, rollWheels } from "../../lib3d/vehicles.js";
import { localSize } from "../../lib3d/drive.js";
import { yawOf } from "./player.js";
import { addDriver } from "../../lib3d/characters.js";

export function createRoadTraffic({ scene, road, items, max = 3, spawnAhead = [170, 650], gapMin = 4, gapMax = 12 }) {
  const cars = [];
  const honk = [];
  let timer = 3;

  function spawn(s) {
    const item = items[Math.floor(Math.random() * items.length)];
    const v = placeVehicle(item, scene);
    const root = v.parent;
    addDriver(v, { seed: 1 + Math.floor(Math.random() * 1000) });
    root.rotation.order = "YZX";
    const size = localSize(v);
    const L = size.x, W = size.z;
    const top = (L > 11 ? 13 : L > 7 ? 15 : 18) * (0.8 + Math.random() * 0.3);
    const car = { v, root, s, L, W, speed: top, top, wait: 0, circles: [] };
    place(car);
    cars.push(car);
  }
  // Đặt xe theo s: chạy theo chiều s giảm, ở làn bên phải của nó (= làn bên trái theo chiều s tăng)
  function place(c) {
    const p = road.at(c.s), [dx, dz] = p.dir, hw = p.halfW ?? road.width / 2;
    const base = Math.max(1.9, hw / 2), lane = base + (c.pull || 0) * Math.max(0, hw + 1.4 - c.W / 2 - base);   // pull: nép vào lề nhường đường
    const ox = dz * lane, oz = -dx * lane;            // bên trái theo chiều s tăng
    c.root.position.set(p.x + ox, p.y + 0.12, p.z + oz);
    c.root.rotation.y = yawOf(-dx, -dz);
    const f = road.at(c.s - c.L * 0.42), b = road.at(c.s + c.L * 0.42);
    c.root.rotation.z = Math.atan2(f.y - b.y, c.L * 0.84);
    c.root.rotation.x = 0;
    // các vòng tròn phủ thân xe
    const n = Math.max(2, Math.ceil(c.L / c.W) + 1);
    c.circles = [];
    for (let i = 0; i < n; i++) {
      const q = road.at(c.s + (i / (n - 1) - 0.5) * (c.L - c.W));
      c.circles.push([q.x + q.dir[1] * lane, q.z - q.dir[0] * lane, c.W / 2]);
    }
  }
  // 2 nhóm vòng tròn có chồng lên nhau không (chừa khe 0,3m)
  const touching = (A, B) => A.some(([ax, az, ar]) => B.some(([bx, bz, br]) => Math.hypot(ax - bx, az - bz) < ar + br + 0.3));
  function remove(c) { scene.remove(c.root); cars.splice(cars.indexOf(c), 1); }

  function update(dt, t, { s: ps, x: px, z: pz, player = [], blockedAt = () => false, redAt = () => false }) {
    // Sinh xe mới phía trước người chơi
    if ((timer -= dt) <= 0) {
      timer = gapMin + Math.random() * (gapMax - gapMin);
      // chỉ sinh trong đoạn trống giữa người chơi và chướng ngại vật kế tiếp (xe không đi xuyên chướng ngại vật)
      let end = Math.min(ps + spawnAhead[1], road.length - 20);
      for (let a = ps + 20; a < end; a += 10) if (blockedAt(a, a + 10)) { end = a - 30; break; }
      if (end - (ps + spawnAhead[0]) > 40) {
        const s = ps + spawnAhead[0] + Math.random() * (end - ps - spawnAhead[0]);
        if (cars.length < max && cars.every((c) => Math.abs(c.s - s) > 60)) spawn(s);
      } else timer = 1;
    }
    for (const c of [...cars]) {
      // Dừng lại nếu phía trước (theo chiều xe chạy) có chướng ngại vật, xe khác, hoặc xe người chơi lấn làn
      const ahead = c.s - c.L / 2;
      let want = c.top;
      if (blockedAt(ahead - 18, ahead) || redAt(ahead)) want = 0;                // chướng ngại vật / đèn đỏ phía trước
      for (const o of cars) if (o !== c && o.s < c.s && c.s - o.s < (c.L + o.L) / 2 + 8) want = 0;
      const front = c.circles.reduce((a, q) => (Math.hypot(q[0] - px, q[1] - pz) < Math.hypot(a[0] - px, a[1] - pz) ? q : a), c.circles[0]);
      const dp = Math.hypot(front[0] - px, front[1] - pz);
      const playerAhead = road.project(px, pz);
      const lanePlayer = player.some(([x, z, r]) => { const q = road.project(x, z); return q && q.off - r < 0.3 && q.s < c.s && c.s - q.s < c.L / 2 + 25; });
      if (lanePlayer || (playerAhead && playerAhead.s < c.s && c.s - playerAhead.s < c.L / 2 + 22 && playerAhead.off < 0.5 && dp < 20)) {
        if (!c.honked) { c.honked = true; honk.forEach((fn) => fn(c)); }   // bóp còi 1 lần
        want = c.pull > 0.9 ? 1.5 : 0;                     // người chơi lấn làn: dừng, nép vào lề rồi bò chậm qua
        c.yieldT = 2;
      }
      // nép vào lề khi bị lấn làn, đi qua rồi thì từ từ trở lại làn
      const oldPull = c.pull || 0;
      c.yieldT = Math.max(0, (c.yieldT || 0) - dt);
      c.pull = Math.max(0, Math.min(1, oldPull + (c.yieldT > 0 ? 1 : -0.5) * dt * 0.8));
      c.speed += Math.sign(want - c.speed) * Math.min(Math.abs(want - c.speed), (want < c.speed ? 9 : 3) * dt);
      let d = c.speed * dt;
      c.s -= d;
      place(c);
      // Chặn cứng: bước này làm thân xe chạm xe người chơi / xe khác thì lùi lại chỗ cũ và dừng hẳn
      if ((d > 0 || c.pull !== oldPull) && (touching(c.circles, player) || cars.some((o) => o !== c && touching(c.circles, o.circles)))) {
        c.s += d; c.pull = oldPull; place(c); c.speed = 0; d = 0;
      }
      rollWheels(c.v, d);
      c.v.userData.update && c.v.userData.update(dt, t);
      (c.v.userData.people || []).forEach((p) => p.userData.update(dt, t));
      // Đi qua sau lưng người chơi đủ xa / hết đường -> biến mất
      if (c.s < 5 || c.s < ps - 250 || c.s > ps + 900) remove(c);
    }
  }
  return {
    update, spawn,
    others: () => cars,
    onHonk: (fn) => honk.push(fn),
    clear() { [...cars].forEach(remove); },
    get count() { return cars.length; },
  };
}
