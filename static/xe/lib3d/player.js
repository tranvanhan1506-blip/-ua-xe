// Xe do người chơi tự lái trên địa hình (kiểu trò chơi, không cần mô phỏng vật lý thật).
//   const car = createPlayerCar({ scene, land, item, x, z, yaw });
//   mỗi khung hình: car.update(dt, { throttle: -1..1, steer: -1..1, brake })   (steer +1 = rẽ trái; brake: phanh đứng lại, không lùi, giữ xe trên dốc)
//   car.state -> { speed (m/s), onRoad, road (kết quả land.road.project), bumped, wet (0..1: trời mưa, đặt từ ngoài),
//                  storm (0..1: bão lớn, đặt từ ngoài -> đường trơn hơn + gió giật đẩy xe lệch nhẹ), gust (cơn gió giật đang thổi hoặc null) }
//   car.onBump(fn)  -> fn({ type: "tree" | "car" | "water" | "edge", x, z, speed: tốc độ lúc đâm }) khi xe đâm vào cây / đá, xe khác, nước, mép bản đồ
//   others: () => [{ circles: [[x, z, r], ...] }, ...]  -> các xe khác trên đường (để không đi xuyên qua nhau)
//   car.stop() / car.teleport(x, z, yaw) / car.dispose();  car.state.fuel (0..1), car.state.range (m / bình)
// Kèm chaseCamera(stage, car): camera bám sau xe, lăn chuột để kéo gần / xa.
// Quy ước xe: đầu xe là trục +x của xe, root.rotation.y = góc hướng (yaw): đi tới = (cos yaw, -sin yaw).
import { THREE } from "../../lib3d/core.js";
import { placeVehicle, rollWheels } from "../../lib3d/vehicles.js";
import { localSize } from "../../lib3d/drive.js";
import { addDriver } from "../../lib3d/characters.js";

export const yawOf = (dx, dz) => Math.atan2(-dz, dx);

export function createPlayerCar({ scene, land, item, x = 0, z = 0, yaw = 0, bounds = null, others = null }) {
  const v = placeVehicle(item, scene);
  const root = v.parent;
  addDriver(v, { seed: 11 });                  // tài xế / người cưỡi xe máy
  root.rotation.order = "YZX";               // hướng -> chúc / ngóc đầu -> nghiêng ngang
  const size = localSize(v);
  const L = size.x, W = size.z;
  const wheelbase = Math.max(2.2, L * 0.6);
  const top = L > 11 ? 22 : L > 7 ? 25 : 28;   // tốc độ tối đa trên đường (m/s, ~80-100 km/h): xe dài chạy chậm hơn
  // Bánh trước (để quay khi đánh lái): các bánh nằm ở nửa đầu xe
  const fronts = (v.userData.wheels || []).filter((w) => {
    const p = w.getWorldPosition(new THREE.Vector3());
    return root.worldToLocal(p).x > L * 0.15;
  });
  // fuel: 0..1 (đầy bình = 1); range: quãng đường chạy được với 1 bình (m) - xe to hao xăng hơn
  const st = { speed: 0, steer: 0, onRoad: true, road: null, bumped: 0, L, W, top, fuel: 1, range: L > 7 ? 18000 : 25000, mods: { top: 1, accel: 1, grip: 1 } };   // mods: nâng cấp gara (động cơ, lốp)
  const listeners = [];
  let pitch = 0, roll = 0;

  function teleport(nx, nz, nyaw) {
    root.position.set(nx, land.surfaceAt(nx, nz), nz);
    root.rotation.set(0, nyaw, 0);
    st.speed = 0; st.steer = 0; pitch = roll = 0;
  }
  teleport(x, z, yaw);

  // Các vòng tròn phủ thân xe (theo chiều dài) để xét va chạm với thân cây / đá
  function bodyHits(px, pz, yw) {
    const c = Math.cos(yw), s = -Math.sin(yw), n = Math.max(2, Math.ceil(L / W) + 1), r = W / 2;
    for (let i = 0; i < n; i++) {
      const off = (i / (n - 1) - 0.5) * (L - W), cx = px + c * off, cz = pz + s * off;
      for (const [tx, tz, tr] of land.solidsNear(cx, cz, r + 2)) if (Math.hypot(tx - cx, tz - cz) < r + tr * 0.8) return { x: tx, z: tz, type: "tree" };
      if (others) for (const o of others()) for (const [tx, tz, tr] of o.circles) if (Math.hypot(tx - cx, tz - cz) < r + tr) return { x: tx, z: tz, type: "car", car: o };
    }
    return null;
  }
  // Đầu / đuôi xe có chạm nước không (đang trên mặt đường, cầu thì không tính)
  function wet(px, pz, yw) {
    const c = Math.cos(yw), s = -Math.sin(yw);
    for (const k of [0.5, -0.5]) {
      const qx = px + c * L * k, qz = pz + s * L * k;
      if (!land.isWater(qx, qz)) continue;
      const p = land.roadAt ? land.roadAt(qx, qz) : land.road && land.road.project(qx, qz);
      if (!(p && p.d < (p.halfW ?? land.road.width / 2) + 0.8)) return true;   // mặt đường / cầu luôn khô
    }
    return false;
  }
  function bump(type, at) {
    const impact = Math.abs(st.speed);                                        // tốc độ lúc đâm (để tính hư hại)
    st.speed = -Math.sign(st.speed) * Math.min(2, Math.abs(st.speed) * 0.25);   // nảy lùi nhẹ
    st.bumped = 0.6;
    listeners.forEach((fn) => fn({ type, ...at, speed: impact }));
  }

  function update(dt, { throttle = 0, steer = 0, brake = false } = {}) {
    if (brake) throttle = 0;
    if ((st.fuel <= 0 || st.dmgSpeed === 0) && (throttle > 0 || (throttle < 0 && st.speed <= 0.2))) throttle = 0;   // hết xăng / hỏng hẳn: chỉ phanh được   // hết xăng: không tăng tốc / lùi được, chỉ phanh
    const yaw0 = root.rotation.y, x0 = root.position.x, z0 = root.position.z;
    // Đường hay ngoài đường
    st.road = land.roadAt ? land.roadAt(x0, z0) : land.road ? land.road.project(x0, z0) : null;   // (roadAt: tính cả đường phụ ở ngã 3, ngã 4)
    st.onRoad = !st.road || st.road.d < (st.road.halfW ?? land.road.width / 2) + 1.5;
    // loại mặt đường: đường lớn chạy nhanh hơn, đường đất sình lầy chậm và trơn
    const info = (st.road && land.roadInfo && land.roadInfo(st.road.type)) || { speed: 1, grip: 1 };
    st.surface = st.onRoad ? info : { speed: 1, grip: 1 };
    const vmax = (st.onRoad ? top * info.speed * st.mods.top : 9 * Math.sqrt(st.mods.grip)) * (st.dmgSpeed ?? 1);       // xe hư: chạy chậm hơn
    // Dốc: lên dốc chậm lại, xuống dốc trôi nhanh hơn
    const fx = Math.cos(yaw0), fz = -Math.sin(yaw0);
    const grade = (land.surfaceAt(x0 + fx * 2, z0 + fz * 2) - land.surfaceAt(x0 - fx * 2, z0 - fz * 2)) / 4;
    let acc = -grade * 9.8 * 0.6;
    const grip = Math.min(1.25, st.surface.grip * st.mods.grip * (1 - 0.3 * (st.wet || 0) / st.mods.grip) * (1 - 0.3 * (st.storm || 0) / st.mods.grip));   // đường trơn / trời mưa / bão: tăng tốc, phanh, lái yếu hơn
    if (brake) acc = -Math.sign(st.speed) * Math.min(Math.abs(st.speed) / Math.max(dt, 1e-3), 14 * (0.4 + 0.6 * grip));   // phanh: dừng hẳn, không trôi dốc
    else if (throttle > 0) acc += (st.speed < -0.2 ? 12 : (st.speed < 12 ? 7 : 4.5) * throttle * st.mods.accel) * grip;              // đang lùi mà bấm tiến thì phanh trước
    else if (throttle < 0) acc += (st.speed > 0.2 ? -12 : 3.5 * throttle) * (0.4 + 0.6 * grip);     // phanh, đứng hẳn rồi thì lùi
    else acc += -Math.sign(st.speed) * Math.min(Math.abs(st.speed) / Math.max(dt, 1e-3), 2.2);   // nhả ga: xe chậm dần
    st.speed += acc * dt;
    if (st.speed > vmax) st.speed = Math.max(vmax, st.speed - 8 * dt);         // ra khỏi đường: giảm tốc từ từ
    st.speed = Math.max(-5, st.speed);
    if (!throttle && Math.abs(st.speed) < 0.15 && (brake || Math.abs(grade) < 0.12)) st.speed = 0;
    // Đánh lái: chạy nhanh thì góc lái nhỏ lại cho dễ điều khiển - giới hạn theo lực ly tâm (gia tốc ngang tối đa ~7 m/s²)
    // nên xe nào cũng quay chậm vừa phải ở tốc độ cao; tay lái cũng xoay từ từ hơn khi chạy nhanh (bấm nhanh qua lại không bị lạng)
    const spd = Math.abs(st.speed), maxSteer = Math.min(0.6, Math.atan(wheelbase * 7 / Math.max(1, spd * spd)));
    st.steer += (steer * maxSteer - st.steer) * Math.min(1, dt * (6 / (1 + spd / 20)) * grip);
    let yaw = yaw0 + (st.speed / wheelbase) * Math.tan(st.steer) * dt;
    // đường bùn trơn (slide): đuôi xe lắc qua lại, chạy càng nhanh càng lắc (tự đánh lái giữ xe)
    if (st.surface.slide && spd > 1) {
      st.slipT = (st.slipT || 0) + dt * (0.6 + spd * 0.06);
      yaw += st.surface.slide * Math.sin(st.slipT * 2.3) * Math.sin(st.slipT * 0.7 + 1) * Math.min(1, spd / 8) * 0.14 * dt * Math.sign(st.speed);
    }
    // bão: cứ 5 - 9 giây 1 cơn gió giật 1,5 - 3 giây đẩy xe lệch ngang (mạnh dần rồi yếu dần, tối đa ~1,2 m/s) và hơi xoay đầu xe
    //   -> phải giữ tay lái; xe đứng yên thì không bị đẩy
    const storm = st.storm || 0;
    if (storm > 0.05 && !st.gust && (st.gustT = (st.gustT ?? 4) - dt) <= 0) {
      const dur = 1.5 + Math.random() * 1.5;
      st.gust = { t: 0, dur, sign: Math.random() < 0.5 ? -1 : 1, p: 0.7 + Math.random() * 0.5 };
      st.gustT = 5 + Math.random() * 4;
    }
    let push = 0;
    if (st.gust) {
      const g = st.gust;
      g.t += dt;
      push = g.sign * g.p * Math.sin(Math.PI * Math.min(1, g.t / g.dur)) * storm * Math.min(1, spd / 5);
      yaw += push * 0.035 * dt;
      if (g.t >= g.dur) st.gust = null;
    }
    const d = st.speed * dt;
    let nx = x0 + Math.cos(yaw) * d + Math.sin(yaw) * push * dt, nz = z0 - Math.sin(yaw) * d + Math.cos(yaw) * push * dt;
    // Va chạm
    st.bumped = Math.max(0, st.bumped - dt);
    const lim = bounds ?? Infinity;
    if (Math.abs(nx) > lim || Math.abs(nz) > lim) { nx = x0; nz = z0; bump("edge", { x: nx, z: nz }); }
    else if (d) {
      const hit = bodyHits(nx, nz, yaw);
      if (hit) { nx = x0; nz = z0; bump(hit.type, hit); }
      else if (wet(nx, nz, yaw)) { nx = x0; nz = z0; bump("water", { x: nx, z: nz }); }
    }
    const moved = Math.hypot(nx - x0, nz - z0) * Math.sign(d);
    st.fuel = Math.max(0, st.fuel - Math.abs(moved) / st.range * (st.onRoad ? 1 : 1.3));
    root.position.x = nx; root.position.z = nz;
    if (moved || !d) root.rotation.y = yaw;
    // Bám mặt đất: chúc / ngóc theo đầu - đuôi, nghiêng theo 2 bên
    const c = Math.cos(yaw), s = -Math.sin(yaw), hl = L * 0.42, hw = W * 0.45;
    const hf = land.surfaceAt(nx + c * hl, nz + s * hl), hr = land.surfaceAt(nx - c * hl, nz - s * hl);
    const hL = land.surfaceAt(nx + s * hw, nz - c * hw), hR = land.surfaceAt(nx - s * hw, nz + c * hw);
    const k = Math.min(1, dt * 8);
    pitch += (Math.atan2(hf - hr, hl * 2) - pitch) * k;
    roll += (Math.atan2(hR - hL, hw * 2) - roll) * k;
    root.rotation.z = pitch; root.rotation.x = roll;
    const y = Math.max((hf + hr) / 2, (hL + hR) / 2);
    root.position.y += (y - root.position.y) * Math.min(1, dt * 12);
    // Bánh lăn, bánh trước quay theo tay lái, xe khớp nối bẻ toa
    rollWheels(v, moved);
    fronts.forEach((w) => { w.rotation.y = st.steer; });
    if ("bend" in v.userData) v.userData.bend += (THREE.MathUtils.clamp(-st.steer * 1.4 * Math.sign(st.speed || 1), -0.5, 0.5) - v.userData.bend) * Math.min(1, dt * 2);
    const now = performance.now() / 1000;
    v.userData.update && v.userData.update(dt, now);
    (v.userData.people || []).forEach((p) => p.userData.update(dt, now));
  }

  // Các vòng tròn phủ thân xe hiện tại (để xe khác tránh): [[x, z, r], ...]
  function circles() {
    const yw = root.rotation.y, c = Math.cos(yw), sn = -Math.sin(yw), n = Math.max(2, Math.ceil(L / W) + 1), out = [];
    for (let i = 0; i < n; i++) { const off = (i / (n - 1) - 0.5) * (L - W); out.push([root.position.x + c * off, root.position.z + sn * off, W / 2]); }
    return out;
  }

  return {
    v, root, state: st, update, teleport, circles,
    onBump: (fn) => listeners.push(fn),
    stop() { st.speed = 0; },
    get yaw() { return root.rotation.y; },
    dispose() { scene.remove(root); },
  };
}

// Camera bám sau xe: mượt, không chui xuống đất; lăn chuột để kéo gần / xa
// ceilingAt(x, z): trần (vd trong hầm) -> camera không vượt lên trên trần; ngoài hầm trả Infinity
export function chaseCamera(stage, car, { heightAt = null, ceilingAt = null, orbitOff = () => false } = {}) {   // orbitOff(): true thì chuột trái không xoay camera (vd đang mở gara)
  const c = stage.controls;
  c.enabled = false;
  let zoom = 1;
  stage.renderer.domElement.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom = THREE.MathUtils.clamp(zoom * (e.deltaY > 0 ? 1.12 : 0.89), 0.45, 4);
  }, { passive: false });
  // giữ chuột trái + kéo: xoay camera nhìn quanh xe (thả ra 1,5 s thì tự quay về sau xe)
  let orbit = 0, tilt = 0, drag = null, idle = 0;
  const cv = stage.renderer.domElement;
  cv.addEventListener("pointerdown", (e) => { if (e.button === 0 && !orbitOff()) { drag = { x: e.clientX, y: e.clientY, o: orbit, t: tilt }; idle = 0; } });
  addEventListener("pointermove", (e) => {
    if (!drag) return;
    orbit = drag.o - (e.clientX - drag.x) * 0.008;
    tilt = THREE.MathUtils.clamp(drag.t + (e.clientY - drag.y) * 0.005, -0.25, 0.9);
  });
  addEventListener("pointerup", () => { drag = null; });
  const want = new THREE.Vector3(), look = new THREE.Vector3();
  let first = true;
  function update(dt) {
    const r = car.root, L = car.state.L;
    if (!drag && (idle += dt) > 1.5) {                                          // tự quay về sau xe
      const k = 1 - Math.exp(-dt * 2.5);
      orbit = Math.atan2(Math.sin(orbit), Math.cos(orbit)) * (1 - k); tilt *= 1 - k;
    }
    const yaw = r.rotation.y + orbit, fx = Math.cos(yaw), fz = -Math.sin(yaw);
    // gần xe: ~13 m (xe con) -> ~19 m (xe dài) tính từ giữa xe; lăn chuột vẫn kéo gần / xa
    const dist = (L * 0.5 + 13) * zoom, hgt = (2.6 + L * 0.25) * zoom ** 0.8 + 1.2 + tilt * dist * 0.6;
    want.set(r.position.x - fx * dist, r.position.y + hgt, r.position.z - fz * dist);
    const ahead = 4 * Math.max(0, Math.cos(orbit));                            // nhìn quanh: ngắm vào xe thay vì phía trước
    look.set(r.position.x + Math.cos(r.rotation.y) * ahead, r.position.y + 1.6, r.position.z - Math.sin(r.rotation.y) * ahead);
    if (heightAt) {
      want.y = Math.max(want.y, heightAt(want.x, want.z) + 2.5);
      // đường ngắm từ camera tới xe không được xuyên qua sườn núi (cua tay áo ở đèo): đất chắn thì nâng camera lên cho nhìn qua được
      for (let t = 0.2; t < 1; t += 0.1) {
        const gx = look.x + (want.x - look.x) * t, gz = look.z + (want.z - look.z) * t, g = heightAt(gx, gz) + 1.2;
        if (look.y + (want.y - look.y) * t < g) want.y = Math.min(look.y + (g - look.y) / t, r.position.y + hgt + 30);
      }
    }
    if (ceilingAt) want.y = Math.min(want.y, ceilingAt(want.x, want.z), ceilingAt(r.position.x, r.position.z));
    const k = first ? 1 : 1 - Math.exp(-dt * 3.5);
    stage.camera.position.lerp(want, k);
    if (heightAt) { const p = stage.camera.position; p.y = Math.max(p.y, heightAt(p.x, p.z) + 1.5); }   // đang lượn theo xe cũng không chui vào núi
    if (ceilingAt) stage.camera.position.y = Math.min(stage.camera.position.y, ceilingAt(stage.camera.position.x, stage.camera.position.z));
    c.target.lerp(look, first ? 1 : 1 - Math.exp(-dt * 8));
    stage.camera.lookAt(c.target);
    first = false;
  }
  return { update, snap: () => { first = true; } };
}
