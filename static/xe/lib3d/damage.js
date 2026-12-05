// Hư hại xe 5 mức + hiệu ứng (bẩn xỉn, vỡ đèn, nghiêng xe, khói, tia lửa, đèn khẩn cấp) - dùng cho xe của người chơi.
//   const dmg = createDamage(car);              // car: kết quả createPlayerCar
//   dmg.hit(tốcĐộVaChạm m/s) -> số mức tăng thêm (0..3);  dmg.level (0..4);  dmg.repair(mức mới = 0);  dmg.update(dt, t) mỗi khung hình
//   DAMAGE[level] -> { vi, en, speed (hệ số tốc độ tối đa), cost (tiền sửa về mức 0) }
// Mức tăng theo tốc độ lúc đâm: < 10 km/h không sao, 10-30 +1, 30-60 +2, > 60 +3 (tối đa mức 4 - hỏng hẳn).
// Kèm createSmoke(parent, opts): khói bốc lên (dùng lại được cho ống khói nhà máy, cháy rừng...).
import { THREE, MAT } from "../../lib3d/core.js";

export const DAMAGE = [
  { vi: "Nguyên vẹn", en: "Like new", speed: 1, cost: 0, icon: "🟢" },
  { vi: "Trầy xước", en: "Scratched", speed: 1, cost: 1, icon: "🟡" },
  { vi: "Móp nhẹ", en: "Dented", speed: 0.8, cost: 3, icon: "🟠" },
  { vi: "Hư nặng", en: "Badly damaged", speed: 0.4, cost: 6, icon: "🔴" },
  { vi: "Hỏng hẳn", en: "Broken down", speed: 0, cost: 10, icon: "⚫" },
];
export function damageStep(speed) {
  const kmh = Math.abs(speed) * 3.6;
  return kmh < 10 ? 0 : kmh < 30 ? 1 : kmh < 60 ? 2 : 3;
}

// ---------- Khói: các hạt tròn mềm bốc lên, to dần, mờ dần ----------
let puffTex = null;
function puffTexture() {
  if (puffTex) return puffTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.6, "rgba(255,255,255,0.5)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}
export function createSmoke(parent, { color = 0x777777, count = 40, rate = 12, rise = 1.6, size = 1.2, life = 2.6, spread = 0.3 } = {}) {
  const pos = new Float32Array(count * 3), age = new Float32Array(count).fill(life + 1), vel = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, map: puffTexture(), transparent: true, opacity: 0.6, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  parent.add(pts);
  let acc = 0, next = 0;
  return {
    points: pts,
    set color(c) { mat.color.set(c); },
    on: true,
    update(dt) {
      acc += dt * rate * (this.on ? 1 : 0);
      while (acc > 1) { acc -= 1; const i = next++ % count; age[i] = 0; pos[i * 3] = (Math.random() - 0.5) * spread; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = (Math.random() - 0.5) * spread; vel[i * 3] = (Math.random() - 0.5) * 0.5; vel[i * 3 + 1] = rise * (0.7 + Math.random() * 0.6); vel[i * 3 + 2] = (Math.random() - 0.5) * 0.5; }
      let alive = 0;
      for (let i = 0; i < count; i++) {
        age[i] += dt;
        if (age[i] > life) { pos[i * 3 + 1] = -999; continue; }
        alive++;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      mat.size = size * (1.4 + 0.6 * Math.sin(performance.now() / 700));
      geo.attributes.position.needsUpdate = true;
      pts.visible = alive > 0;
    },
    dispose() { parent.remove(pts); geo.dispose(); mat.dispose(); },
  };
}

export function createDamage(car) {
  const v = car.v, L = car.state.L;
  // Vật liệu của xe dùng chung giữa các xe cùng màu -> nhân bản riêng cho xe này để làm bẩn / tối đi không ảnh hưởng xe khác
  const own = new Map(), base = new Map(), heads = [], indicators = [];
  v.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = list.map((m) => {
      if (m === MAT.headlight || m === MAT.taillight || m === MAT.glass) return m;   // đèn / kính xử lý riêng
      if (!own.has(m)) { const c = m.clone(); own.set(m, c); base.set(c, { color: c.color ? c.color.clone() : null, rough: c.roughness }); }
      return own.get(m);
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
    if (list.includes(MAT.headlight)) heads.push(o);
    if (list.some((m) => m.emissive && m.emissive.getHex() === 0xffa62b)) indicators.push(o);
  });
  const brokenLight = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.3, metalness: 0.4 });
  const hazard = new THREE.MeshStandardMaterial({ color: 0xffa62b, emissive: 0xffa62b, emissiveIntensity: 0 });
  // khói bốc từ nắp máy (đầu xe)
  const smokeAt = new THREE.Object3D(); smokeAt.position.set(L * 0.38, 1.6, 0); v.parent.add(smokeAt);
  const smoke = createSmoke(smokeAt, { color: 0x8a8a8a, rate: 0, size: 1.4 });
  // tia lửa: vài hạt vàng cam lóe lên
  const sparks = createSmoke(smokeAt, { color: 0xffb703, count: 20, rate: 0, rise: 3, size: 0.25, life: 0.5, spread: 0.6 });
  let level = 0, roll = 0;
  function apply() {
    const dirt = [0, 0.18, 0.32, 0.45, 0.55][level];
    base.forEach((b, m) => { if (b.color) m.color.copy(b.color).lerp(new THREE.Color(0x4a3f33), dirt); m.roughness = Math.min(1, b.rough + dirt); });
    heads.forEach((o) => { o.material = level >= 2 ? brokenLight : MAT.headlight; });
    roll = [0, 0, 0.025, 0.06, 0.09][level];
    smoke.on = level >= 3;
    smoke.color = level >= 4 ? 0x222222 : 0x8a8a8a;
    sparks.on = level >= 4;
    car.state.dmgSpeed = DAMAGE[level].speed;
  }
  apply();
  let blinkT = 0;
  return {
    get level() { return level; },
    get info() { return DAMAGE[level]; },
    hit(speed) {
      const n = damageStep(speed);
      if (!n) return 0;
      const old = level;
      level = Math.min(4, level + n);
      apply();
      return level - old;
    },
    repair(to = 0) { level = Math.max(0, Math.min(level, to)); apply(); },
    setLevel(n) { level = Math.max(0, Math.min(4, n | 0)); apply(); },   // (đi tiếp hành trình đã lưu)
    update(dt) {
      smoke.update(dt); sparks.update(dt);
      v.rotation.x = roll;                                        // xe hỏng nghiêng sang 1 bên
      // đèn khẩn cấp (xi nhan) nháy khi hỏng hẳn
      blinkT += dt;
      const on = level >= 4 && Math.floor(blinkT * 2) % 2 === 0;
      hazard.emissiveIntensity = on ? 2.5 : 0;
      indicators.forEach((o) => { o.material = level >= 4 ? hazard : o.userData.indMat || (o.userData.indMat = o.material); });
    },
    dispose() { smoke.dispose(); sparks.dispose(); v.parent.remove(smokeAt); },
  };
}
