// Lái xe tới một điểm trên mặt đất, tránh vật cản (dùng cho mọi xe tạo bằng placeVehicle).
//   const traffic = createTraffic({ scene, nav, cars });   // nav: createNavGrid (nav.js), cars: mọi xe có thể chạy
//   traffic.driveTo(v, point, { onArrive, onFail })        // tìm đường vòng qua vật cản rồi chạy theo
//   traffic.update(dt)                                     // gọi mỗi khung hình
//   makeMarker()                                           // cờ đánh dấu điểm đến
// Xe chạy bằng "group bọc" (v.parent): vị trí = tâm xe, góc quay y = hướng đầu xe (+x của xe).
// Xe bám theo độ cao mặt đất trong nav (vỉa hè, bãi xe...), gặp xe khác chắn đường thì dừng rồi tìm đường khác.
import { THREE, glow, cone } from "./core.js";
import { rollWheels } from "./vehicles.js";

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Kích thước xe đo theo trục của chính xe (dài theo x, rộng theo z), không phụ thuộc xe đang quay hướng nào
export function localSize(v) {
  v.updateWorldMatrix(true, true);
  const inv = v.matrixWorld.clone().invert(), box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4();
  v.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(b.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
  });
  return box.getSize(new THREE.Vector3());
}

export function createTraffic({ scene, nav, cars }) {
  // Kích thước + trạng thái lái của từng xe
  function state(v) {
    if (!v.userData.drive) {
      const size = localSize(v);
      const L = size.x, W = size.z;
      v.userData.drive = {
        L, W,
        path: null, idx: 0, goal: null, speed: 0, rev: false, wait: 0, onArrive: null, onFail: null,
        maxSpeed: L > 9 ? 9 : L > 6 ? 11 : 14,       // xe dài chạy chậm hơn (m/s)
        radius: Math.max(4.5, L * 0.55),             // bán kính quay vòng nhỏ nhất
        clear: W / 2 + 0.7,                           // đường đi phải cách vật cản chừng này
      };
    }
    return v.userData.drive;
  }
  cars.forEach(state);

  // Đưa xe ra ngoài scene (giữ nguyên chỗ đứng) để chạy tự do
  function free(v) {
    const root = v.parent;
    if (root.parent === scene) return root;
    scene.attach(root);
    const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(root.quaternion);
    root.rotation.set(0, Math.atan2(-fwd.z, fwd.x), 0);   // chỉ còn xoay quanh trục y
    return root;
  }
  const centerOf = (v) => v.parent.getWorldPosition(new THREE.Vector3());

  // Các vòng tròn phủ thân xe (đầu, giữa, đuôi) - dùng để tránh va chạm giữa các xe
  function circles(v) {
    const st = state(v), p = centerOf(v), h = headingOf(v);
    const n = Math.max(2, Math.ceil(st.L / st.W)), r = st.W / 2 + 0.2;
    const out = [];
    for (let i = 0; i < n; i++) {
      const off = (i / (n - 1) - 0.5) * (st.L - st.W);
      out.push({ x: p.x + Math.cos(h) * off, z: p.z - Math.sin(h) * off, r });
    }
    return out;
  }
  function headingOf(v) {
    const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(v.parent.getWorldQuaternion(new THREE.Quaternion()));
    return Math.atan2(-fwd.z, fwd.x);
  }

  // first = true: lần tìm đầu (khi bấm) được tìm kỹ; tìm lại lúc bị chắn thì tìm nhanh cho khỏi giật
  function plan(v, first = false) {
    const st = state(v);
    const others = cars.filter((o) => o !== v).flatMap((o) => circles(o).map((c) => ({ ...c, r: c.r + 0.3 })));
    // Tìm đường có tính hướng + thân xe (xe dài phải chạy tới chỗ rộng mới quay đầu được);
    // không ra thì dùng cách tìm đường đơn giản (coi xe như chấm tròn)
    let path = nav.findRoute(centerOf(v), headingOf(v), st.goal, { L: st.L, W: st.W, turnR: st.radius * 1.15, dynamic: others, maxSteps: first ? 60000 : 12000 });
    if (!path) {
      const simple = nav.findPath(centerOf(v), st.goal, st.clear, { dynamic: others, escape: st.L / 2 + 3 });
      path = simple && simple.map((p) => Object.assign(p, { rev: false }));
    }
    st.path = path;
    st.idx = 0;
    return !!path;
  }

  function driveTo(v, point, { onArrive, onFail } = {}) {
    free(v);
    const st = state(v);
    st.goal = new THREE.Vector3(point.x, 0, point.z);
    st.onArrive = onArrive || null;
    st.onFail = onFail || null;
    st.wait = 0;
    st.backs = 0;
    st.best = Infinity; st.bestT = 0; st.stalls = 0;
    if (!plan(v, true)) { st.goal = null; onFail && onFail(v); return null; }
    return st.path[st.path.length - 1];          // điểm cuối thật sự (có thể lệch nếu chỗ bấm bị chặn)
  }

  // Khoảng hở nhỏ nhất giữa 2 bộ vòng tròn thân xe (âm = đang chồng lên nhau)
  function gap(A, B) {
    let m = Infinity;
    A.forEach((a) => B.forEach((b) => { m = Math.min(m, Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r); }));
    return m;
  }
  const shift = (cs, h, d) => cs.map((c) => ({ x: c.x + Math.cos(h) * d, z: c.z - Math.sin(h) * d, r: c.r }));
  // Đang chạy (có đường đi và không đứng chờ nhường) - xe đứng chờ được coi như vật cản đứng yên
  const moving = (o) => !!(o.userData.drive && o.userData.drive.path && !o.userData.drive.hold);

  // Chạy thêm một đoạn theo hướng dir thì thân xe có sắp chạm xe khác / vật cản cố định không?
  // limit: chỉ xét vật cản cố định trong khoảng này (gần tới đích thì không coi lề phía trước là chắn)
  // Trả về: null (đường trống) | "static" (tường, cây...) | xe đang chắn
  function blockedAhead(v, dir, limit = Infinity) {
    const st = state(v), p = centerOf(v), h = headingOf(v);
    const rs = Math.min(st.L / 2 + 1.5 + Math.abs(st.speed) * 0.6, limit);
    if (nav.isBlocked(p.x + Math.cos(h) * rs * dir, p.z - Math.sin(h) * rs * dir) && !nav.isBlocked(p.x, p.z)) return "static";   // tường, cây, cột đèn...
    const now = circles(v), look = 1.2 + Math.abs(st.speed) * 0.7;
    const later = [0.5, 1].flatMap((k) => shift(now, h, look * k * dir));
    return cars.find((o) => {
      if (o === v) return false;
      const oc = circles(o);
      const g1 = gap(later, oc);
      // Xe được ưu tiên đang chạy ở phía trước mình: giữ khoảng cách xa hơn (xếp hàng nối đuôi, không chen ngang)
      const op = centerOf(o), ahead = ((op.x - p.x) * Math.cos(h) - (op.z - p.z) * Math.sin(h)) * dir > 0;
      // (vòng tròn thân xe đã rộng hơn thân thật: tính cả gương + 0,2m, nên cho phép hở tới -0,9m khi lướt qua nhau: thân thật vẫn cách nhau)
      const margin = ahead && moving(o) && cars.indexOf(o) < cars.indexOf(v) ? 5 : -0.9;
      return g1 < margin && g1 < gap(now, oc) - 0.01;               // sắp chạm và đang xích lại gần
    }) || null;
  }

  function step(v, dt) {
    const st = v.userData.drive;
    const root = v.parent;
    if (root.parent !== scene) return;
    const ACC = 4, BRAKE = 6;
    let want = 0, yawRate = 0;
    if (st.path) {
      // Đi tới gần điểm mốc thì chuyển sang điểm mốc kế tiếp (chỗ đổi tiến <-> lùi thì phải tới sát mới chuyển)
      const path = st.path, last = path.length - 1;
      const pos = root.position;
      const look = Math.max(2, st.radius * 0.25);
      while (st.idx < last) {
        const p = path[st.idx], gearChange = path[st.idx + 1].rev !== p.rev;
        if (Math.hypot(p.x - pos.x, p.z - pos.z) < (gearChange ? 1.2 : look)) st.idx++;
        else break;
      }
      const target = path[st.idx], final = st.idx === last;
      const dx = target.x - pos.x, dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);
      const h = root.rotation.y;
      const diff = wrap(Math.atan2(-dz, dx) - h);
      st.backTime = Math.max(0, (st.backTime || 0) - dt);
      const lim = Math.max(Math.abs(st.speed), 0.5) / st.radius;
      // Quãng còn lại tới chỗ phải dừng (cuối đường hoặc chỗ đổi tiến <-> lùi) - để phanh kịp
      let remain = dist;
      for (let j = st.idx; j < last && path[j + 1].rev === target.rev; j++) remain += path[j].distanceTo(path[j + 1]);

      // Chốt an toàn: quãng đường còn lại tới đích (theo đường đi) 12 giây không giảm thêm được 2m
      // -> tìm đường kỹ lại 1 lần; vẫn vậy thì dừng (gần đích thì coi như tới nơi)
      let total = dist;
      for (let j = st.idx; j < last; j++) total += path[j].distanceTo(path[j + 1]);
      if (total < st.best - 2) { st.best = total; st.bestT = 0; }
      else st.bestT += dt;
      if (st.bestT > 12) {
        st.bestT = 0;
        st.stalls = (st.stalls || 0) + 1;
        const toGoal = Math.hypot(st.goal.x - pos.x, st.goal.z - pos.z);
        if (st.stalls >= 2 || !plan(v, true)) {
          const cb = toGoal < st.L ? st.onArrive : st.onFail;
          st.path = null; st.goal = null; st.speed = 0;
          cb && cb(v);
        }
        return;
      }
      // Đã tới gần đích mà bị xe khác / lề chắn (hoặc đứng chờ lâu) -> coi như đã tới nơi
      const nearEnd = final && dist < Math.max(2.5, st.L * 0.35) && (st.wait > 1 || blockedAhead(v, target.rev ? -1 : 1, dist));

      if ((final && dist < 0.8) || nearEnd) {
        st.path = null;
        st.goal = null;
        st.onArrive && st.onArrive(v);
      } else if (st.backTime > 0) {                       // đang lùi nhường đường
        want = -2.5;
      } else if (target.rev) {                            // đoạn lùi: lái cho đuôi xe hướng về điểm mốc
        const back = wrap(diff + Math.PI);
        want = -Math.min(3, Math.sqrt(2 * BRAKE * 0.6 * Math.max(0, remain - 0.3)) + 0.3);
        yawRate = THREE.MathUtils.clamp(back * 2.5, -lim, lim);
      } else {
        want = Math.min(st.maxSpeed, Math.sqrt(2 * BRAKE * 0.8 * Math.max(0, remain - 0.3)) + 0.4);
        if (Math.abs(diff) > 0.6) want = Math.min(want, st.maxSpeed * 0.45);
        yawRate = THREE.MathUtils.clamp(diff * 2.5, -lim, lim);
      }
      // Bị chắn: xe được ưu tiên (đứng trước trong danh sách) chỉ đứng chờ; xe phải nhường thì lùi lại
      // một đoạn nếu phía sau trống; kẹt lâu thì tìm đường khác
      const blocker = want ? blockedAhead(v, Math.sign(want), dist) : null;
      if (blocker) {
        const yieldTo = blocker === "static" || !moving(blocker) || cars.indexOf(blocker) < cars.indexOf(v);
        // Mình được ưu tiên: bảo xe kia lùi ra nhường lối
        if (!yieldTo) blocker.userData.drive.makeWay = { t: 1.8, by: v };
        // lùi tối đa 2 lần, sau đó đứng chờ rồi tìm đường khác
        if (want > 0 && yieldTo && (st.backs || 0) < 2 && !blockedAhead(v, -1)) { st.backTime = 1.6; st.backs = (st.backs || 0) + 1; want = 0; }
        else {
          want = 0;
          st.backTime = 0;
          st.wait += dt;
          if (st.wait > (st.retry || 1.5)) {
            st.wait = 0;
            const keep = st.path, keepIdx = st.idx;
            if (plan(v)) { st.retry = 1.5; st.backs = 0; }
            else { st.path = keep; st.idx = keepIdx; st.retry = Math.min(6, (st.retry || 1.5) * 2); }   // chưa có đường khác: giữ đường cũ, chờ lâu hơn rồi thử lại
          }
        }
      } else st.wait = 0;
    }
    // Đứng chờ: đang ở gần (dưới 15m) một xe được ưu tiên đang chạy -> dừng hẳn, để xe kia đi trước / vòng qua
    if (st.path) {
      const now = circles(v);
      st.hold = cars.some((o) => o !== v && moving(o) && cars.indexOf(o) < cars.indexOf(v) && gap(now, circles(o)) < 15);   // xếp hàng: đợi xe ưu tiên đi xa 15m
      if (st.hold) { want = 0; yawRate = 0; }
    } else st.hold = false;
    // Đang được xe ưu tiên nhờ nhường đường: lùi thẳng ra (nếu phía sau trống), không đi tiếp
    if (st.makeWay && st.makeWay.t > 0) {
      st.makeWay.t -= dt;
      // đi tới hay lùi: chọn hướng làm khoảng hở với xe kia rộng ra
      const by = circles(st.makeWay.by), h = root.rotation.y, now = circles(v);
      const fwd = gap(shift(now, h, 1), by), back = gap(shift(now, h, -1), by);
      const dirs = (fwd > back ? [1, -1] : [-1, 1]).filter((d) => (d > 0 ? fwd : back) > gap(now, by) && !blockedAhead(v, d));
      if (dirs.length) { want = dirs[0] * 2.5; yawRate = 0; }   // không hướng nào nới rộng được thì cứ lái bình thường
    }
    // Tăng tốc / phanh từ từ
    const dv = want - st.speed;
    st.speed += Math.sign(dv) * Math.min(Math.abs(dv), (Math.abs(want) < Math.abs(st.speed) ? BRAKE * 1.5 : ACC) * dt);
    if (Math.abs(st.speed) < 0.05 && !want) st.speed = 0;

    // Chặn cứng: bước này làm thân xe chồng lên xe khác thì huỷ bước, dừng lại
    const others = cars.filter((o) => o !== v);
    const before = others.length ? Math.min(...others.map((o) => gap(circles(v), circles(o)))) : Infinity;
    const oldX = root.position.x, oldZ = root.position.z, oldYaw = root.rotation.y;
    root.rotation.y += yawRate * dt * Math.min(1, Math.abs(st.speed) / 1.5);
    let d = st.speed * dt;
    root.position.x += Math.cos(root.rotation.y) * d;
    root.position.z -= Math.sin(root.rotation.y) * d;
    if (others.length) {
      const after = Math.min(...others.map((o) => gap(circles(v), circles(o))));
      if (after < -1.0 && after < before - 1e-4) {
        root.position.x = oldX; root.position.z = oldZ; root.rotation.y = oldYaw;
        st.speed = 0;
        d = 0;
      }
    }
    // Bám độ cao mặt đất (lấy chỗ cao nhất dưới đầu / đuôi xe để bánh không lún)
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), half = st.L / 2 - 0.5;
    const ground = Math.max(nav.heightAt(root.position.x, root.position.z),
      nav.heightAt(root.position.x + c * half, root.position.z - s * half),
      nav.heightAt(root.position.x - c * half, root.position.z + s * half));
    root.position.y += (ground - root.position.y) * Math.min(1, dt * 10);
    rollWheels(v, d);
    // Xe khớp nối: toa sau bẻ góc theo độ cua
    if ("bend" in v.userData) {
      const bend = THREE.MathUtils.clamp(yawRate * Math.sign(st.speed || 1) * 1.2, -0.5, 0.5);
      v.userData.bend += (bend - v.userData.bend) * Math.min(1, dt * 2);
    }
  }

  // Đặt xe tại vị trí / hướng đã lưu (khi mở lại bản đồ)
  function place(v, x, z, h) {
    const root = free(v);
    root.position.set(x, nav.heightAt(x, z), z);
    root.rotation.set(0, h, 0);
  }
  // Trạng thái để lưu: vị trí, hướng, điểm đến nếu đang chạy dở. Xe chưa rời chỗ đậu thì trả về null
  function snapshot(v) {
    const root = v.parent;
    if (root.parent !== scene) return null;
    const st = v.userData.drive, g = st && st.goal;
    return { x: +root.position.x.toFixed(2), z: +root.position.z.toFixed(2), h: +root.rotation.y.toFixed(3), goal: g ? { x: +g.x.toFixed(2), z: +g.z.toFixed(2) } : null };
  }

  return {
    driveTo,
    place,
    snapshot,
    update(dt) { const h = Math.min(dt, 0.05); cars.forEach((v) => v.userData.drive && step(v, h)); },
    // Xem xe đang bị gì chắn (để kiểm tra)
    debug(v) {
      const name = (b) => (b === null ? "-" : b === "static" ? "static" : "car" + cars.indexOf(b));
      const st = state(v);
      const gaps = cars.filter((o) => o !== v).map((o) => [cars.indexOf(o), +gap(circles(v), circles(o)).toFixed(2)]).filter(([, g]) => g < 3);
      return { gaps, fwd: name(blockedAhead(v, 1)), back: name(blockedAhead(v, -1)), makeWay: st.makeWay ? +st.makeWay.t.toFixed(2) : 0, backTime: +(st.backTime || 0).toFixed(2) };
    },
    isDriving: (v) => !!(v.userData.drive && (v.userData.drive.path || Math.abs(v.userData.drive.speed) > 0.05)),
  };
}

// Cờ đánh dấu điểm đến: vòng tròn phát sáng nhấp nháy + mũi tên chỉ xuống. marker.userData.update(t)
export function makeMarker(color = 0xffd166) {
  const g = new THREE.Group();
  const mat = glow(color, 1.5);
  mat.transparent = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.9, 40), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.35;
  const arrow = cone(0.7, 1.4, mat, 0, 3, 0, 4);
  arrow.rotation.x = Math.PI;
  g.add(ring, arrow);
  g.visible = false;
  g.userData.update = (t) => {
    const k = 1 + Math.sin(t * 5) * 0.15;
    ring.scale.set(k, k, 1);
    mat.opacity = 0.65 + Math.sin(t * 5) * 0.3;
    arrow.position.y = 3 + Math.sin(t * 4) * 0.5;
    arrow.rotation.y = t * 2;
  };
  return g;
}
