// XE CHIẾN ĐẤU (map lái xe): súng nóc + món đặc biệt (phím Q) + quái đánh làm hư xe; số liệu theo đồ lắp ở gara (gara.js statsOf)
//   const cc = createCarCombat({ scene, mons, camera });     // mons: roadmonsters.js
//   cc.setCar(car, parts, stats, dmg)                        // mỗi lần đổi xe / đổi đồ (parts: carparts.js)
//   mỗi khung hình: cc.update(dt, { fire: giữ F / nút 🔫, auto: tự bắn khi có quái trong tầm (chế độ Tận thế), blast: bấm Q / nút đặc biệt })
//   cc.heat (0..1 súng nóng) · cc.overheat (đang quá nhiệt: ngừng bắn tới khi nguội 35%) · cc.fx (lib3d/vfx.js: hiệu ứng dùng chung, fx.shake rung máy quay)
//   cc.takeHit(sát thương)  -> quái vả vào xe: trừ "độ bền" (giáp giảm sát thương, khiên chặn hết), hết 1 nấc thì xe hư thêm 1 mức (damage.js)
//   cc.on("shot" | "hitMon" | "blast" | "armor" | "boom" | "special" | "shield", fn) - âm thanh / chữ nổi gắn ở ngoài
//   cc.blastReady (0..1, hồi chiêu món đặc biệt) · cc.specialKind · cc.coinK (nam châm: x xu khi diệt quái)
// Kiểu súng (S.gun.type): đạn thường (súng máy, 6 nòng) | shotgun bắn chùm nhiều con | cannon đạn pháo nổ lan | rocket tên lửa đuổi mục tiêu nổ lan
//   | flame phun lửa hình nón trúng mọi con | frost phun băng làm chậm | laser tia liền | tesla sét nhảy sang 2 con gần
// Món đặc biệt: blast nổ hất | shield khiên | smoke khói mù (quái mất dấu) | nitro tăng tốc | oil dầu loang (quái trượt ngã) | mine thả mìn | repair tự sửa | magnet (bị động)
import { THREE } from "../../lib3d/core.js";
import { createVfx } from "./vfx.js";

const SEG = 128;
const radial = (stops) => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

export function createCarCombat({ scene, mons, camera, ground = null }) {
  const fx = createVfx({ scene, camera, ground });
  let heat = 0, hot = false;                                                     // quá nhiệt: bắn liên tục ~7 s thì phải nghỉ
  let car = null, parts = null, S = null, dmg = null, cd = 0, spCd = 0, pool = 25, targetQ = null, flashT = 0, muzzleI = 0;
  let shieldT = 0, smokeT = 0, nitroT = 0, baseMods = null;
  const ev = {}, emit = (k, ...a) => (ev[k] || []).forEach((f) => f(...a));
  // tia đạn / sét: các đoạn thẳng (LineSegments chung)
  const tp = new Float32Array(SEG * 6), tlife = new Float32Array(SEG);
  const tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(tp, 3));
  const tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  tracers.frustumCulled = false; scene.add(tracers);
  let ti = 0;
  const glowTex = radial([[0, "rgba(255,255,230,1)"], [0.35, "rgba(255,190,80,0.8)"], [1, "rgba(255,120,0,0)"]]);
  const softTex = radial([[0, "rgba(255,255,255,1)"], [0.4, "rgba(255,255,255,0.6)"], [1, "rgba(255,255,255,0)"]]);
  const smokeTex = radial([[0, "rgba(200,200,200,0.9)"], [0.5, "rgba(160,160,160,0.5)"], [1, "rgba(120,120,120,0)"]]);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flash.visible = false; scene.add(flash);
  const sparks = [...Array(12)].map(() => { const s = new THREE.Sprite(flash.material.clone()); s.visible = false; scene.add(s); return { s, t: 0 }; });
  let si = 0;
  // hạt: lửa (cộng sáng) và khói (thường) - mỗi hạt 1 Sprite, dùng vòng
  const mkPool = (n, tex, add) => [...Array(n)].map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, transparent: true }));
    s.visible = false; scene.add(s); return { s, v: new THREE.Vector3(), t: 0, life: 1, s0: 1, s1: 1, rise: 0 };
  });
  const fireP = mkPool(140, softTex, true), smokeP = mkPool(90, smokeTex, false);
  let fi = 0, smi = 0;
  function emitP(isFire, pos, vel, life, s0, s1, color, rise = 0) {
    const p = isFire ? fireP[fi++ % fireP.length] : smokeP[smi++ % smokeP.length];
    p.s.position.copy(pos); p.v.copy(vel); p.t = 0; p.life = life; p.s0 = s0; p.s1 = s1; p.rise = rise;
    p.s.material.color.setHex(color); p.s.material.opacity = 1; p.s.scale.setScalar(s0); p.s.visible = true;
  }
  const fire = (pos, vel, life, s0, s1, color) => emitP(true, pos, vel, life, s0, s1, color);
  const smoke = (pos, vel, life, s0, s1, color = 0x9a9a9a, rise = 1) => emitP(false, pos, vel, life, s0, s1, color, rise);
  // vòng nổ: vành sáng lan ra + chớp
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.visible = false; scene.add(ring);
  const bflash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xaaf0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  bflash.visible = false; scene.add(bflash);
  let ringT = -1, ringR = 10;
  // tia laser: 2 ống trụ (lõi trắng + vầng màu) kéo dài từ nòng tới mục tiêu
  const beamG = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const beamO = new THREE.Mesh(beamG, new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  const beamI = new THREE.Mesh(beamG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  beamO.visible = beamI.visible = false; beamO.frustumCulled = beamI.frustumCulled = false; scene.add(beamO, beamI);
  // khiên: quả cầu trong suốt bọc xe
  const shieldM = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0x4dabf7, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  shieldM.visible = false; scene.add(shieldM);
  // đạn bay (pháo / tên lửa), vũng dầu, mìn
  const shots = [], oils = [], mines = [];
  const rocketG = new THREE.CylinderGeometry(0.07, 0.07, 0.6, 6).rotateZ(Math.PI / 2), shellG = new THREE.SphereGeometry(0.14, 8, 6);
  const rocketM = new THREE.MeshStandardMaterial({ color: 0xc92a2a, emissive: 0x551100 }), shellM = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x663300 });
  const oilG = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), oilM = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.9 });
  const mineG = new THREE.CylinderGeometry(0.35, 0.4, 0.16, 12), mineM = new THREE.MeshStandardMaterial({ color: 0x3d4a2a }), mineL = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const mineLG = new THREE.SphereGeometry(0.07, 6, 4);

  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), v6 = new THREE.Vector3(), inv = new THREE.Matrix4(), qt = new THREE.Quaternion(), X1 = new THREE.Vector3(1, 0, 0);
  function tracer(a, b, life = 0.06) { tp.set([a.x, a.y, a.z, b.x, b.y, b.z], ti * 6); tlife[ti] = life; ti = (ti + 1) % SEG; }
  function bolt(a, b) {                                                          // tia sét gấp khúc
    const n = 6; let p = a.clone();
    for (let i = 1; i <= n; i++) {
      const q = a.clone().lerp(b, i / n);
      if (i < n) q.add(v6.set((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2));
      tracer(p, q, 0.1); p = q;
    }
  }
  function spark(p, big = 1) { const k = sparks[si++ % sparks.length]; k.s.position.copy(p); k.s.scale.setScalar(0.9 * big); k.s.visible = true; k.t = 0.12; }
  const fwd = () => { const y = car.root.rotation.y; return new THREE.Vector3(Math.cos(y), 0, -Math.sin(y)); };
  const rearPos = (out) => { const f = fwd(), cp = car.root.position, b = car.state.L / 2 + 1; return out.set(cp.x - f.x * b, cp.y, cp.z - f.z * b); };
  const qPos = (q, out, h = 0.55) => out.set(q.x, q.y + q.m.height * h, q.z);
  const rnd = (k) => (Math.random() - 0.5) * k;

  function pickTarget(range) {
    const cp = car.root.position, y = car.root.rotation.y, fx = Math.cos(y), fz = -Math.sin(y);
    let best = null, bd = Infinity;
    for (const q of mons.near(cp.x, cp.z, range)) {
      const dx = q.x - cp.x, dz = q.z - cp.z, d = Math.hypot(dx, dz);
      if ((dx * fx + dz * fz) / (d || 1) < -0.25) continue;                     // sau lưng xe: không bắn
      const score = d - (q === targetQ ? 8 : 0);                                  // giữ mục tiêu cũ cho đỡ giật nòng
      if (score < bd) { bd = score; best = q; }
    }
    return best;
  }
  function hitQ(q, n, from, push = 0) {
    const dx = q.x - from.x, dz = q.z - from.z, d = Math.hypot(dx, dz) || 1;
    q.hit(n, dx / d, dz / d, push); emit("hitMon", q);
  }
  function explode(pos, r, n, push, color = 0xff9a3a) {                         // nổ lan: trừ máu giảm dần theo khoảng cách, hất văng
    for (const q of mons.near(pos.x, pos.z, r)) { const d = Math.hypot(q.x - pos.x, q.z - pos.z); hitQ(q, n * (1 - 0.5 * d / r), pos, push * (1 - 0.4 * d / r)); }
    fx.explosion(pos, { r, color });                                             // cầu lửa nhiều lớp + khói + mảnh vụn + sóng + vết cháy + rung
    emit("boom", r);
  }

  // ---- 1 phát súng theo kiểu ----
  function shoot(G, mz, type) {
    const cp = car.root.position, from = mz.getWorldPosition(new THREE.Vector3());
    const col = S.gun.color ?? 0xffe08a;
    const aim = targetQ && targetQ.alive ? qPos(targetQ, new THREE.Vector3()).sub(from).normalize() : X1.clone().applyQuaternion(G.spin.getWorldQuaternion(qt));
    if (type === "flame" || type === "frost") {                                  // phun: hạt lửa / băng bay theo nòng, trúng mọi con trong nón
      const ice = type === "frost", sp = S.gun.range / 0.55;
      for (let i = 0; i < 4; i++) fx.flame(v5.copy(from).addScaledVector(aim, 0.3), v4.copy(aim).multiplyScalar(sp * (0.75 + Math.random() * 0.35)).add(v6.set(rnd(3), rnd(2) + 0.4, rnd(3))), { ice });
      fx.muzzle(from, aim, { color: ice ? 0x9be7ff : 0xffa94d, kind: "flame", size: 0.6 });
      for (const q of mons.near(from.x, from.z, S.gun.range)) {
        qPos(q, v4).sub(from); const d = v4.length() || 1;
        if (v4.dot(aim) / d < 0.85) continue;
        hitQ(q, S.gun.dmg, cp, 0);
        if (type === "frost") { q.slowT = 2.5; fx.freeze(q, 2.5); } else { fx.burn(q, 2.5); q.burnT = 2.5; }
      }
      emit("shot", type); return;
    }
    fx.muzzle(from, aim, { color: type === "laser" || type === "tesla" ? col : 0xffc46b, kind: type === "cannon" ? "cannon" : type === "shotgun" ? "shotgun" : type === "laser" || type === "tesla" ? "energy" : "mg", size: type === "laser" ? 0.6 : 1 });
    if (type === "bullet" || type === "shotgun") eject(G);
    if (type === "cannon" || type === "rocket") {                               // đạn bay thật: pháo bay thẳng, tên lửa lượn theo mục tiêu
      const m = new THREE.Mesh(type === "rocket" ? rocketG : shellG, type === "rocket" ? rocketM : shellM);
      m.position.copy(from); scene.add(m);
      const vel = aim.clone().multiplyScalar(type === "rocket" ? 26 : 70);
      if (type === "rocket") vel.y += 4;
      shots.push({ m, vel, q: targetQ, type, life: 3, dmg: S.gun.dmg });
      emit("shot", type); return;
    }
    if (type === "shotgun") {                                                    // bắn chùm: tới 3 con trong nón trước mặt, hất nhẹ
      const hits = mons.near(cp.x, cp.z, S.gun.range).filter((q) => qPos(q, v4).sub(from).normalize().dot(aim) > 0.8).slice(0, 3);
      for (let i = 0; i < 7; i++) fx.bullet(from, v4.copy(from).addScaledVector(v6.copy(aim).add(v5.set(rnd(0.25), rnd(0.15), rnd(0.25))).normalize(), S.gun.range * 0.8), { color: 0xffcf7a, width: 0.06, speed: 240, len: 2.5 });
      for (const q of hits) { qPos(q, v4); fx.impact(v4, { color: 0xffa94d, n: 9, size: 1.2 }); hitQ(q, S.gun.dmg, cp, 3); }
      emit("shot", type); return;
    }
    if (type === "tesla") {                                                      // sét: trúng 1 con rồi nhảy sang tối đa 2 con gần đó
      fx.charge(from, { color: col });
      if (!targetQ || !targetQ.alive) { fx.lightning(from, v4.copy(from).addScaledVector(aim, 8), { color: col, branches: 1 }); emit("shot", type); return; }
      let a = from.clone(), cur = targetQ; const done = new Set();
      for (let j = 0; j < 3 && cur; j++) {
        done.add(cur); const to = qPos(cur, new THREE.Vector3());
        fx.lightning(a, to, { color: col, width: j ? 0.1 : 0.14 }); fx.impact(to, { color: col, n: 6, kind: "energy" }); hitQ(cur, S.gun.dmg * (j ? 0.7 : 1), a, 0); cur.slowT = Math.max(cur.slowT || 0, 0.4);
        a = to; cur = mons.near(to.x, to.z, 9).find((o) => !done.has(o));
      }
      emit("shot", type); return;
    }
    // đạn thường / laser (laser: chỉ trừ máu, tia vẽ ở update)
    if (targetQ && targetQ.alive) {
      v4.set(targetQ.x + rnd(0.4), targetQ.y + targetQ.m.height * (0.35 + Math.random() * 0.4), targetQ.z + rnd(0.4));
      if (type !== "laser") fx.bullet(from, v4, { color: col });
      fx.impact(v4, { color: type === "laser" ? col : 0xffb04a, n: type === "laser" ? 4 : 6, kind: type === "laser" ? "energy" : "hit" }); hitQ(targetQ, S.gun.dmg, cp, 0);
    } else if (type !== "laser") fx.bullet(from, v4.copy(from).addScaledVector(aim, 60), { color: col });
    emit("shot", type);
  }

  // ---- món đặc biệt (Q) ----
  function useSpecial() {
    const P = S.special, cp = car.root.position;
    if (P.kind === "magnet") return;
    if (P.kind === "repair" && (!dmg || dmg.level === 0)) { emit("special", "repairNone"); return; }
    spCd = P.cd;
    if (P.kind === "blast") {
      let n = 0;
      for (const q of mons.near(cp.x, cp.z, P.r + car.state.L / 2)) {
        const dx = q.x - cp.x, dz = q.z - cp.z, d = Math.hypot(dx, dz) || 1;
        q.hit(P.dmg * (1 - 0.4 * Math.min(1, d / (P.r + car.state.L / 2))), dx / d, dz / d, P.push); n++;
      }
      ringR = P.r + car.state.L / 2; ringT = 0;
      ring.position.set(cp.x, cp.y + 0.6, cp.z); ring.visible = true; fx.shake = Math.max(fx.shake, 0.6);
      bflash.position.set(cp.x, cp.y + 2.5, cp.z); bflash.visible = true;
      emit("blast", n);
    } else if (P.kind === "shield") { shieldT = P.t; shieldM.material.color.setHex(P.color ?? 0x4dabf7); }
    else if (P.kind === "smoke") { smokeT = P.t; mons.blind = P.t; }
    else if (P.kind === "nitro") {
      nitroT = P.t; baseMods ??= { ...car.state.mods };
      car.state.mods = { ...baseMods, top: baseMods.top * P.k, accel: baseMods.accel * P.k * 1.6 };
      car.state.speed += 5 * (Math.sign(car.state.speed) || 1);
    } else if (P.kind === "oil") {
      const m = new THREE.Mesh(oilG, oilM); rearPos(m.position); m.position.y += 0.06; m.scale.setScalar(P.r * 0.6); scene.add(m);
      oils.push({ m, r: P.r, t: P.t, grow: 0 });
    } else if (P.kind === "mine") {
      while (mines.length >= (P.n || 3)) { const o = mines.shift(); o.g.removeFromParent(); }
      const g = new THREE.Group(); rearPos(g.position); g.position.y += 0.08;
      g.add(new THREE.Mesh(mineG, mineM)); const l = new THREE.Mesh(mineLG, mineL); l.position.y = 0.12; g.add(l);
      scene.add(g); mines.push({ g, l, t: 60, arm: 0.6, dmg: P.dmg, r: P.r });
    } else if (P.kind === "repair") {
      dmg.repair(dmg.level - 1);
      for (let i = 0; i < 12; i++) fire(v4.copy(cp).add(v6.set(rnd(car.state.L), 1 + Math.random() * 2, rnd(2))), v5.set(0, 2, 0), 0.8, 0.6, 1.4, 0x8ce99a);
    }
    emit("special", P.kind);
  }

  // vỏ đạn văng ra bên phải bệ súng
  function eject(G) {
    G.base.getWorldPosition(v5); v5.y += 0.5 * G.base.scale.y;
    const y = car.root.rotation.y, rx = Math.sin(y), rz = Math.cos(y);
    fx.casing(v5, v6.set(rx * (2 + Math.random() * 1.5) + rnd(0.6), 2.5 + Math.random() * 1.5, rz * (2 + Math.random() * 1.5) + rnd(0.6)));
  }
  function update(dt, input = {}) {
    fx.update(dt);
    for (let i = 0; i < SEG; i++) if (tlife[i] > 0 && (tlife[i] -= dt) <= 0) tp.fill(0, i * 6, i * 6 + 6);
    tg.attributes.position.needsUpdate = true;
    for (const k of sparks) if (k.t > 0 && (k.t -= dt) <= 0) k.s.visible = false;
    for (const arr of [fireP, smokeP]) for (const p of arr) {
      if (!p.s.visible) continue;
      p.t += dt; const u = p.t / p.life;
      if (u >= 1) { p.s.visible = false; continue; }
      p.v.y += p.rise * dt; p.v.multiplyScalar(1 - Math.min(0.5, dt * 1.5));
      p.s.position.addScaledVector(p.v, dt); p.s.scale.setScalar(p.s0 + (p.s1 - p.s0) * u); p.s.material.opacity = arr === fireP ? 1 - u : (1 - u) * 0.7;
    }
    if ((flashT -= dt) <= 0) flash.visible = false;
    if (ringT >= 0) {
      ringT += dt; const u = ringT / 0.45;
      ring.scale.setScalar(1 + u * ringR); ring.material.opacity = Math.max(0, 1 - u) * 0.9;
      bflash.scale.setScalar(4 + u * ringR * 1.5); bflash.material.opacity = Math.max(0, 1 - u * 2);
      if (u >= 1) { ringT = -1; ring.visible = bflash.visible = false; }
    }
    // đạn bay
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.life -= dt;
      if (s.type === "rocket") {
        if (s.q && s.q.alive) { qPos(s.q, v4).sub(s.m.position).normalize().multiplyScalar(32); s.vel.lerp(v4, Math.min(1, dt * 4)); }
        fx.trail(s.m.position, { size: 0.45, fire: 0.55 });
      } else { s.vel.y -= 4 * dt; if (Math.random() < 0.6) fx.trail(s.m.position, { size: 0.22, color: 0x9a9a9a, fire: 0.25 }); }
      s.m.position.addScaledVector(s.vel, dt);
      s.m.lookAt(v4.copy(s.m.position).add(s.vel)); s.m.rotateY(-Math.PI / 2);
      const hit = mons.near(s.m.position.x, s.m.position.z, 1.6).find((q) => Math.abs(s.m.position.y - (q.y + q.m.height * 0.5)) < q.m.height * 0.8);
      const low = car && s.m.position.y < car.root.position.y - 3;
      if (hit || s.life <= 0 || low) {
        if (hit || s.life <= 0) explode(s.m.position, s.type === "rocket" ? 5 : 4, s.dmg, s.type === "rocket" ? 9 : 7);
        s.m.removeFromParent(); shots.splice(i, 1);
      }
    }
    // dầu loang: quái giẫm vào bị chậm, hay trượt ngã
    for (let i = oils.length - 1; i >= 0; i--) {
      const o = oils[i]; o.t -= dt; o.grow = Math.min(1, o.grow + dt * 2);
      o.m.scale.setScalar(o.r * (0.6 + 0.4 * o.grow));
      for (const q of mons.near(o.m.position.x, o.m.position.z, o.r)) { q.slowT = Math.max(q.slowT || 0, 0.6); if (!q.air && Math.random() < dt * 1.2) { const a = Math.random() * 6.28; q.hit(4, Math.cos(a), Math.sin(a), 4); } }
      if (o.t <= 0) { o.m.removeFromParent(); oils.splice(i, 1); }
    }
    // mìn: quái tới gần (sau 0,6 s gài) thì nổ
    for (let i = mines.length - 1; i >= 0; i--) {
      const o = mines[i]; o.t -= dt; o.arm -= dt;
      o.l.visible = Math.floor(performance.now() / 250) % 2 === 0;
      const trig = o.arm <= 0 && mons.near(o.g.position.x, o.g.position.z, 2.4).length > 0;
      if (trig || o.t <= 0) { if (trig) explode(o.g.position.clone().setY(o.g.position.y + 0.6), o.r, o.dmg, 12); o.g.removeFromParent(); mines.splice(i, 1); }
    }
    beamO.visible = beamI.visible = false;
    if (!car) return;
    spCd = Math.max(0, spCd - dt);
    cd -= dt;
    const cp = car.root.position;
    // khiên / khói / nitro đang chạy
    if (shieldT > 0) {
      shieldT -= dt; shieldM.visible = shieldT > 0 && (shieldT > 1 || Math.floor(shieldT * 8) % 2 === 0);
      shieldM.position.set(cp.x, cp.y + 1.2, cp.z); shieldM.scale.set(car.state.L * 0.65 + 0.8, 2.4, Math.max(2.2, car.state.L * 0.3)); shieldM.rotation.y = car.root.rotation.y;
      shieldM.material.opacity = 0.38 + Math.sin(performance.now() / 120) * 0.1;
    } else shieldM.visible = false;
    if (smokeT > 0) {
      smokeT -= dt;
      for (let i = 0; i < 2; i++) smoke(rearPos(v4).add(v6.set(rnd(3), 0.5, rnd(3))), v5.set(rnd(2), 0.6, rnd(2)), 3, 2, 7, 0xb0b0b0, 0.15);
    }
    if (nitroT > 0) {
      nitroT -= dt;
      fire(rearPos(v4).setY(cp.y + 0.7), fwd().multiplyScalar(-6), 0.25, 0.7, 0.2, 0x4dabf7);
      if (nitroT <= 0 && baseMods) { car.state.mods = baseMods; baseMods = null; }
    }
    const st = { firing: false, aimYaw: 0, aimPitch: 0, blastReady: S && S.special ? 1 - spCd / (S.special.cd || 1) : 0, speed: car.state.speed };
    // ---- súng ----
    if (S && S.gun && parts && parts.gun) {
      targetQ = pickTarget(S.gun.range);
      const G = parts.gun, type = S.gun.type || "bullet";
      car.root.updateMatrixWorld(true);
      if (targetQ) {                                                             // quay nòng về phía quái (toạ độ thân xe)
        inv.copy(car.root.matrixWorld).invert();
        v3.set(targetQ.x, targetQ.y + targetQ.m.height * 0.55, targetQ.z).applyMatrix4(inv);
        G.base.getWorldPosition(v4).applyMatrix4(inv);
        st.aimYaw = Math.atan2(-(v3.z - v4.z), v3.x - v4.x);
        st.aimPitch = Math.atan2(v3.y - v4.y - 0.5, Math.hypot(v3.x - v4.x, v3.z - v4.z));
      }
      const want = input.fire || (input.auto && targetQ && targetQ.alive);
      if (want && !hot) heat = Math.min(1, heat + dt / 7); else heat = Math.max(0, heat - dt / (hot ? 2.6 : 3.5));
      if (heat >= 1 && !hot) { hot = true; emit("overheat", true); }
      if (hot && heat < 0.35) { hot = false; emit("overheat", false); }
      if (want && !hot) {
        st.firing = true;
        let guard = 0;
        while (cd <= 0 && guard++ < 8) { cd += 1 / S.gun.rate; const mz = G.muzzles[muzzleI++ % G.muzzles.length]; shoot(G, mz, type); G.kick?.(mz); }   // kick: nòng giật lùi (súng GLB)
        if (type === "laser") {                                                  // tia laser liền từ nòng tới quái (hoặc xa 60 m)
          G.muzzles[(muzzleI + G.muzzles.length - 1) % G.muzzles.length].getWorldPosition(v3);   // tia từ nòng vừa bắn (súng đôi: luân phiên)
          if (targetQ && targetQ.alive) qPos(targetQ, v4); else v4.copy(v3).addScaledVector(X1.clone().applyQuaternion(G.spin.getWorldQuaternion(qt)), 60);
          fx.beam(1, v3, v4, { color: S.gun.color ?? 0xff3b3b, width: 0.1 });
          if (targetQ && Math.random() < 0.3) fx.burn(targetQ, 0.6);
        }
      } else cd = Math.max(cd, 0);
    }
    // ---- món đặc biệt ----
    if (input.blast && S && S.special && spCd <= 0) useSpecial();
    parts && parts.update(dt, st);
  }
  function clearFx() {
    for (const s of shots) s.m.removeFromParent(); shots.length = 0;
    for (const o of oils) o.m.removeFromParent(); oils.length = 0;
    for (const o of mines) o.g.removeFromParent(); mines.length = 0;
  }
  return {
    update,
    get blastReady() { return S && S.special ? Math.max(0, 1 - spCd / (S.special.cd || 1)) : 0; },
    fx, get heat() { return heat; }, get overheat() { return hot; },
    get hasGun() { return !!(S && S.gun); }, get hasBlast() { return !!(S && S.special && S.special.kind !== "magnet"); },
    get specialKind() { return S && S.special ? S.special.kind : null; },
    get coinK() { return S && S.special && S.special.kind === "magnet" ? S.special.k : 1; },
    get shieldOn() { return shieldT > 0; },
    setCar(c, p, stats, d) {
      if (baseMods && car) car.state.mods = baseMods;
      baseMods = null; nitroT = shieldT = smokeT = spCd = 0; clearFx();
      car = c; parts = p; S = stats; dmg = d;
      tracers.material.color.set((S && S.gun && S.gun.color) || 0xffe08a);
    },
    // quái vả vào xe: sát thương nhân giáp (khiên chặn hết); mỗi 25 điểm thì xe hư thêm 1 mức
    takeHit(n) {
      if (!dmg || !S) return;
      if (shieldT > 0) { emit("shield", n); return; }
      pool -= n * S.armor;
      emit("armor", n * S.armor);
      while (pool <= 0) { pool += 25; dmg.hit(5); }                              // (5 m/s ~ 18 km/h: đúng 1 mức hư)
    },
    on(k, fn) { (ev[k] = ev[k] || []).push(fn); },
  };
}
