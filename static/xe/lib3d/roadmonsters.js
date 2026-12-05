// QUÁI VẬT TRÊN ĐƯỜNG (map lái xe): bầy quái đứng / lảng vảng dọc đường ở vùng u ám, xe tới gần thì gầm lên lao vào xe
//   - đất chết: xác khô (skeleton), dị thể (alien), xác sống · làng cháy: xác sống, đột biến · hẻm núi: Warrok, Maw (to, khoẻ)
//   - bầy 2 - 5 con, cách nhau 250 - 450 m; chỉ dựng bầy trong khoảng 700 m phía trước, xoá khi đã qua 350 m (nhớ bầy đã diệt)
//   - quái 3 mức xa gần (monster.js: ~12k / 3k / 900 tam giác, xa thì cập nhật xương thưa hơn)
//   - xe đâm (tốc độ > 4 m/s): quái bị hất văng theo hướng xe + mất máu theo tốc độ, xe khựng lại 1 chút
//   const rm = createRoadMonsters({ scene, land, camera, seed });
//   mỗi khung hình: rm.update(dt, s (quãng đường của xe), car)
//   rm.list: quái đang có [{ x, z, y, hp, max, alive, hit(dmg, dirX, dirZ, push) }] · rm.near(x, z, r) -> quái còn sống trong bán kính
//   rm.blind = giây (khói mù: quái thôi đuổi) · quái.slowT = giây (chậm 35%)
//   sự kiện: rm.on("roar" | "attack" | "hit" | "die" | "ram", fn(quái, ...)) - âm thanh / trừ máu xe / tiền thưởng gắn ở ngoài
//   tận thế: quái có VAI (q.role) - runner chạy rất nhanh · charger to, lấy đà húc văng xe · jumper nhảy lên nóc xe cào (xe chạy nhanh / ngoặt gắt thì văng xuống)
//     · spitter đứng xa phun cục axit bay vòng cung · boss trùm cuối chặng (rm.boss(s, hp): to gấp 3, húc + phun axit to)
//     sự kiện thêm: "charge" (q, sát thương) · "acid" (q, sát thương) · "roof" (q) · rm.fx = thư viện vfx.js (vệt axit, toé)
import { THREE } from "../../lib3d/core.js";
import { loadMonsters, createMonster, MONSTERS } from "../../lib3d/monster.js";

const KINDS = {
  dead: [["skeleton", 4], ["alien", 2], ["zombiegirl", 2]],
  ruins: [["zombiegirl", 4], ["mutant", 2], ["skeleton", 1]],
  canyon: [["warrok", 3], ["maw", 1]],
};
const STATS = {   // máu, tốc độ chạy (m/s), sát thương 1 đòn, tầm nhìn thấy xe (m)
  skeleton: { hp: 60, run: 5.2, dmg: 4, sight: 55 },
  zombiegirl: { hp: 70, run: 4.6, dmg: 4, sight: 50 },
  alien: { hp: 90, run: 6.0, dmg: 6, sight: 65 },
  mutant: { hp: 120, run: 5.0, dmg: 7, sight: 55 },
  warrok: { hp: 160, run: 5.5, dmg: 8, sight: 70 },
  maw: { hp: 260, run: 4.8, dmg: 12, sight: 75 },
};
// vai: loài hợp, nhân máu / tốc độ / sát thương, cỡ, màu nhuộm
const ROLES = {
  runner: { names: ["skeleton", "zombiegirl"], hp: 0.6, run: 1.9, dmg: 0.8, size: 1, tint: 0xd9b48a },
  charger: { names: ["warrok", "maw", "mutant"], hp: 2.6, run: 1.05, dmg: 2.2, size: 1.55, tint: 0x9a5a48 },
  jumper: { names: ["alien", "skeleton"], hp: 0.8, run: 1.3, dmg: 0.8, size: 1, tint: 0xa8d6ff },
  spitter: { names: ["mutant", "zombiegirl", "alien"], hp: 1, run: 0.9, dmg: 1.4, size: 1.1, tint: 0x9cff6a },
  boss: { names: ["maw"], hp: 1, run: 1.15, dmg: 3, size: 3.2, tint: 0x6e2a2a },
};
const MIX = [["zombiegirl", 4], ["skeleton", 3], ["alien", 2], ["mutant", 2], ["warrok", 1]];   // tận thế: vùng nào cũng có quái
const NAMES = [...new Set([...Object.values(KINDS), MIX].flat().map(([n]) => n))];
const AHEAD = 700, BEHIND = 350;

// apoc: true -> chế độ tận thế: mọi vùng đều có quái, bầy nhỏ 2 - 4 con dày hơn (150 - 260 m); rm.horde(s) gọi 1 đợt quái tràn ra từ 2 bên đường
export function createRoadMonsters({ scene, land, camera, seed = 5, every = null, apoc = false } = {}) {
  every = every || (apoc ? [260, 420] : [250, 450]);   // tận thế: bầy 2 - 4 con mỗi 260 - 420 m (dày hơn thì đông nghẹt, nặng máy)
  const road = land.road, packs = [], list = [], ev = {};
  let ready = false, loading = null, planned = 0;
  const emit = (k, ...a) => (ev[k] || []).forEach((f) => f(...a));
  let s0 = (seed * 4513) % 2147483647 || 1;
  const R = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  const pick = (arr) => { const tot = arr.reduce((t, [, w]) => t + w, 0); let r = R() * tot; for (const [n, w] of arr) if ((r -= w) < 0) return n; return arr[0][0]; };
  const zoneAt = (s) => { const b = land.biomeAt(s); return b.t < 0.5 ? b.a : b.b; };
  const busy = (sv) => land.places.some((pl) => Math.abs(pl.s - sv) < 120) || land.junctions.some((j) => Math.abs(j.s - sv) < 80) ||
    land.rivers.some((rv) => sv > rv.s0 - 60 && sv < rv.s1 + 60) || land.overs.some((o) => sv > o.s0 - 60 && sv < o.s1 + 60);

  // lên lịch bầy quái tới quãng đường upto (chỉ vị trí + loài, chưa dựng)
  function plan(upto) {
    while (planned < upto) {
      const ev = api.level?.every || every;
      planned += ev[0] + R() * (ev[1] - ev[0]);
      const k = zoneAt(planned), kinds = KINDS[k] || (apoc ? MIX : null);
      if (!kinds || busy(planned) || planned < 250) continue;
      const b = land.biomeAt(planned);
      if (!apoc && ((b.a !== k && b.t < 0.85) || (b.b !== k && b.t > 0.15))) continue;    // (đầu / cuối vùng: chưa có quái)
      const n = apoc ? 2 + Math.floor(R() * 3) : 2 + Math.floor(R() * 4), names = [...Array(n)].map(() => pick(kinds));
      packs.push({ s: planned, names, seed: Math.floor(R() * 1e6), mons: null, cleared: false });
    }
  }

  function spawn(pk) {
    let r0 = pk.seed;
    const r = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
    const p = road.at(pk.s);
    pk.mons = pk.names.map((name0, i) => {
      // tận thế: bốc vai cho từng con (cố định theo seed bầy)
      const rr = r(), role = pk.boss ? "boss" : !apoc ? null : rr < 0.16 ? "runner" : rr < 0.25 ? "charger" : rr < 0.36 ? "jumper" : rr < 0.48 ? "spitter" : null;
      const RO = role && ROLES[role], name = RO && !RO.names.includes(name0) ? RO.names[Math.floor(r() * RO.names.length)] : name0;
      const big = role === "boss";
      // tận thế: chiến lực tăng dần theo chặng (pr 0 đầu chặng -> 1 cuối chặng) + 1/10 là quái tinh anh
      const pr = Math.min(1, Math.max(0, pk.s / (api.trip || 20000)));
      const LV = api.level;                                                     // ải tận thế (setLevel): máu / sát thương / tỉ lệ tinh anh
      const elite = apoc && !big && r() < (LV ? LV.elite : 0.1);
      const hpK = apoc && !big ? (LV ? LV.hp * (0.8 + 0.5 * pr) : 2.5 + 3.5 * pr) * (elite ? 2 : 1) : 1, dmgK = apoc ? (LV ? LV.dmg * (1 + 0.4 * pr) : 1 + 0.8 * pr) * (elite ? 1.3 : 1) : 1;
      const szK = apoc ? (big ? 1.25 : 1.4) * (elite ? 1.25 : 1) : 1;
      const m = createMonster(name, { height: (MONSTERS[name]?.h ?? 2) * 1.25 * (RO ? RO.size : 1) * szK, near: big ? 80 : 22, far: big ? 240 : 60, hideAt: big ? 900 : 320, tint: elite ? 0xff4a3a : RO ? RO.tint : null, glow: elite ? 0x8a1400 : null });   // (to hơn 25%: nhìn từ ca-bin xe tải vẫn rõ)
      if (!m) return null;
      // đứng rải trên đường + 2 bên lề (người chơi phải lách / đâm / bắn)
      const along = pk.horde ? (r() - 0.5) * 50 : (i - pk.names.length / 2) * 4 + (r() - 0.5) * 6;
      const off = pk.boss ? 0 : pk.horde ? (i % 2 ? 1 : -1) * (p.halfW + 16 + r() * 22) : (r() - 0.5) * 2 * (p.halfW + 7);   // đợt tràn: từ 2 bên đồng
      const x = p.x + p.dir[0] * along - p.dir[1] * off, z = p.z + p.dir[1] * along + p.dir[0] * off;
      m.group.rotation.y = r() * Math.PI * 2;
      scene.add(m.group);
      const b0 = STATS[name], st0 = RO ? { hp: Math.round(pk.bossHp && big ? pk.bossHp : b0.hp * RO.hp), run: b0.run * RO.run, dmg: Math.round(b0.dmg * RO.dmg), sight: big ? 120 : b0.sight * 1.2 } : b0;
      const st = apoc ? { ...st0, hp: Math.round(st0.hp * hpK), dmg: Math.round(st0.dmg * dmgK) } : st0;
      const q = { m, name, pack: pk, x, z, y: land.surfaceAt(x, z), home: [x, z], hp: st.hp, max: st.hp, st, alive: true, state: pk.horde ? "chase" : "idle",
        vx: 0, vz: 0, vy: 0, air: false, cd: r() * 2, wander: r() * 4, yaw: m.group.rotation.y, gone: 0,
        role, elite, heavy: role === "charger" || big, rad: big ? 3.2 : role === "charger" ? 0.9 : 0, spitT: 1 + r() * 2,
        hit(dmg, dx = 0, dz = 0, push = 0) {
          if (!q.alive) return;
          q.hp -= dmg; q.state = "chase"; m.hit();
          if (q.heavy) push = big ? 0 : push * 0.25;                                  // quái to: hất ít / trùm không hất
          if (q.roof && push) q.roof = null;                                         // đang trên nóc: trúng đòn hất thì văng xuống
          if (push) { q.vx += dx * push; q.vz += dz * push; q.vy = Math.min(9, push * 0.45); q.air = true; }
          emit("hit", q, dmg);
          if (q.hp <= 0) { q.alive = false; m.die(); emit("die", q); if (pk.mons.every((o) => !o || !o.alive)) pk.cleared = true; }
          else if (!push && !(q.impT > 0)) { m.once("Impact"); q.impT = 0.7; }   // (súng bắn liên tục: không giật mãi)
        } };
      list.push(q);
      return q;
    }).filter(Boolean);
  }
  function despawn(pk) {
    for (const q of pk.mons) { q.m.dispose(); const i = list.indexOf(q); if (i >= 0) list.splice(i, 1); }
    pk.mons = null;
  }

  function update(dt, s, car) {
    plan(s + AHEAD + 200);
    if (!ready) {
      if (!loading && packs.some((pk) => pk.s > s - BEHIND && pk.s < s + AHEAD + 600)) loading = loadMonsters(NAMES).then(() => { ready = true; }).catch((e) => console.warn("roadmonsters", e));
      return;
    }
    for (const pk of packs) {
      const want = pk.s > s - BEHIND && pk.s < s + AHEAD && !pk.cleared;
      if (want && !pk.mons) spawn(pk);
      else if (pk.mons && (pk.s < s - BEHIND || pk.s > s + AHEAD + 300)) despawn(pk);
    }
    const cp = car.root.position, speed = car.state.speed, cy = car.yaw ?? car.root.rotation.y, cdx = Math.cos(cy), cdz = -Math.sin(cy);
    const L = car.state.L || 6, cam = camera.position;
    api.blind = Math.max(0, api.blind - dt);                                // khói mù (xe chiến đấu): quái mất dấu xe
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i], m = q.m, dx = cp.x - q.x, dz = cp.z - q.z, d = Math.hypot(dx, dz);
      q.impT = (q.impT || 0) - dt; q.slowT = Math.max(0, (q.slowT || 0) - dt);   // slowT: bị băng / dầu làm chậm
      if (q.burnT > 0 && q.alive) { q.burnT -= dt; q.burnAcc = (q.burnAcc || 0) + dt; if (q.burnAcc > 0.5) { q.burnAcc = 0; q.hit(Math.ceil(q.max * 0.025), 0, 0, 0); } }   // đang cháy: mất máu dần
      if (api.blind > 0 && q.state === "chase") { q.state = "idle"; q.home = [q.x, q.z]; q.wander = 0; }
      if (!q.alive && (q.roof || q.leap)) { q.roof = q.leap = null; q.air = true; q.vx = -cdz * 4; q.vz = cdx * 4; q.vy = 3; }
      if (!q.alive) {                                                       // xác nằm lại 6 s rồi chìm xuống đất
        q.gone += dt;
        if (q.air) physics(q, dt);
        if (q.gone > 6) m.group.position.y -= dt * 0.6;
        if (q.gone > 9) { m.dispose(); list.splice(i, 1); q.pack.mons = q.pack.mons.filter((o) => o !== q); }
        else m.group.position.set(q.x, m.group.position.y, q.z);
        m.update(dt, cam);
        continue;
      }
      // xe đâm: khoảng cách từ quái tới trục dọc thân xe
      if (q.roof || q.leap) { roofTick(q, dt, car, cp, cdx, cdz, L, speed); m.update(dt, cam); continue; }
      const along = -(dx * cdx + dz * cdz), side = Math.abs(-dx * cdz + dz * cdx) - q.rad;
      if (Math.abs(along) < L / 2 + 0.8 + q.rad && side < 1.9 && Math.abs(speed) > 4 && !q.air) {
        const sp = Math.abs(speed), sg = Math.sign(speed), push = 4 + sp * 0.9;
        const ox = cdx * sg + (side > 0.2 ? Math.sign(-dx * cdz + dz * cdx) * cdz * -0.6 : 0), oz = cdz * sg;
        // tận thế: tông không còn hạ ngay - sát thương tông còn 1/2, quái to / tinh anh chịu tông tốt hơn, tông quái to thì xe khựng mạnh
        const rk = !apoc ? 1 : 0.5 * (q.role === "boss" ? 0.2 : q.heavy ? 0.35 : 1) * (q.elite ? 0.6 : 1);
        q.hit(Math.round(sp * 6 * api.ram.k * rk), ox, oz, push * Math.min(1.6, api.ram.k));
        car.state.speed *= api.ram.slow * (apoc && (q.heavy || q.elite) ? 0.7 : 1);
        emit("ram", q, sp);
      } else if (Math.abs(along) < L / 2 + 0.8 + q.rad && side < 1.9 && !q.air) {   // chạy chậm: quái là vật cản - đẩy ra mép thân xe (không đi xuyên)
        const lat = -dx * cdz + dz * cdx, pl = 1.9 - side, pa = L / 2 + 0.8 + q.rad - Math.abs(along);
        if (pl < pa) { const k = Math.sign(lat || 1) * pl; q.x += cdz * k; q.z -= cdx * k; }        // dồn sang bên
        else {                                                                                       // trước / sau xe: ủi quái đi theo, xe chậm lại
          const k = Math.sign(along || 1) * pa; q.x += cdx * k; q.z += cdz * k;
          if (Math.sign(along) === Math.sign(speed)) car.state.speed *= 0.85;
        }
      }
      if (q.air) { physics(q, dt); m.play("Idle"); }
      else if (q.state !== "chase") {                                      // lảng vảng quanh chỗ đứng, thấy xe thì gầm lên đuổi
        if (d < q.st.sight && !(api.blind > 0)) { q.state = "chase"; emit("roar", q); m.once("Lunge"); }
        q.wander -= dt;
        if (q.wander < 0) { q.wander = 3 + Math.random() * 4; q.tx = q.home[0] + (Math.random() - 0.5) * 10; q.tz = q.home[1] + (Math.random() - 0.5) * 10; }
        if (q.tx !== undefined && Math.hypot(q.tx - q.x, q.tz - q.z) > 0.6) { move(q, q.tx, q.tz, 1.1, dt); m.play("Walk", { speed: 0.8 }); } else m.play("Idle");
      } else {
        q.cd -= dt;
        if (api.calm) {                                                     // đang trả lời câu hỏi / ở gara: quái đứng gầm gừ cách xe, không đánh
          q.cd = Math.max(q.cd, 0.8);
          if (d > 9 + L * 0.5) { move(q, cp.x, cp.z, q.st.run * 0.5, dt); m.play("Walk"); }
          else { q.yaw = Math.atan2(dx, dz); m.play("Idle"); }
        } else if (q.role && roleTick(q, dt, car, cp, d, dx, dz, L)) { /* vai riêng đã lo */ }
        else if (d > 3.2 + L * 0.35 + q.rad) { move(q, cp.x, cp.z, q.st.run, dt); m.play("Run", q.role === "runner" ? { speed: 1.5 } : undefined); }
        else {                                                              // sát xe: quay mặt vào xe, vả / cào
          q.yaw = Math.atan2(dx, dz); m.play("Idle");
          if (q.cd <= 0) { q.cd = 1.3 + Math.random() * 0.6; m.once(Math.random() < 0.5 ? "Slash" : "Stab"); emit("attack", q, q.st.dmg); }
        }
        if (d > 160) { q.state = "idle"; q.home = [q.x, q.z]; }              // bỏ xa quá thì thôi đuổi
      }
      m.group.position.set(q.x, q.y, q.z);
      m.group.rotation.y = q.yaw;
      m.update(dt, cam);
    }
    separate();
    blobTick(dt, car, cp, L);
  }
  // ---------- quái không lồng vào nhau: 2 con đứng sát thì đẩy ra theo cỡ thân (con to / trùm nặng, ít bị đẩy) ----------
  function separate() {
    const a = list.filter((q) => q.alive && !q.air && !q.roof && !q.leap);
    for (const q of a) q.br ??= Math.max(0.45, q.m.height * 0.2);              // bán kính thân ~ 1/5 chiều cao
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const p = a[i], q = a[j], dx = q.x - p.x, dz = q.z - p.z, need = p.br + q.br;
      if (Math.abs(dx) > need || Math.abs(dz) > need) continue;
      const d = Math.hypot(dx, dz);
      if (d >= need) continue;
      const nx = d > 1e-4 ? dx / d : Math.random() - 0.5, nz = d > 1e-4 ? dz / d : Math.random() - 0.5;
      const wp = p.role === "boss" ? 0.05 : p.heavy ? 0.3 : 1, wq = q.role === "boss" ? 0.05 : q.heavy ? 0.3 : 1, k = (need - d) / (wp + wq);
      p.x -= nx * k * wp; p.z -= nz * k * wp; q.x += nx * k * wq; q.z += nz * k * wq;
      p.moved = q.moved = true;
    }
    for (const q of a) if (q.moved) { q.moved = false; q.y = land.surfaceAt(q.x, q.z); q.m.group.position.set(q.x, q.y, q.z); }
  }
  // ---------- vai riêng (tận thế): trả true nếu đã điều khiển con quái khung hình này ----------
  function roleTick(q, dt, car, cp, d, dx, dz, L) {
    const m = q.m;
    if (q.stun > 0) { q.stun -= dt; m.play("Idle"); return true; }
    // húc: lấy đà lao thẳng 1 hướng thật nhanh, chạm xe thì húc văng, trượt thì đứng thở
    if (q.role === "charger" || q.role === "boss") {
      if (q.chg) {
        q.chg.t -= dt; const v = q.role === "boss" ? 13 : 16;
        q.x += q.chg.x * v * dt; q.z += q.chg.z * v * dt; q.y = land.surfaceAt(q.x, q.z); q.yaw = Math.atan2(q.chg.x, q.chg.z);
        m.play("Run", { speed: 1.7 });
        if (d < L / 2 + 1.2 + q.rad) { emit("charge", q, q.st.dmg); q.chg = null; q.stun = 1.4; m.once("Slash"); }
        else if (q.chg.t <= 0) { q.chg = null; q.stun = 1.1; }
        return true;
      }
      if (q.cd <= 0 && d > 9 + q.rad && d < 34 + q.rad * 3) { q.chg = { x: dx / d, z: dz / d, t: 2.4 }; q.cd = q.role === "boss" ? 4 : 5.5; emit("roar", q); m.once("Lunge"); return true; }
    }
    // phun axit: giữ khoảng cách 14 - 30 m, cứ 2 - 3 giây phun 1 cục
    if (q.role === "spitter" || q.role === "boss") {
      q.spitT -= dt;
      if (q.spitT <= 0 && d < 38 + q.rad * 2 && d > 6) { q.spitT = q.role === "boss" ? 1.8 : 2.2 + Math.random(); spit(q, car); m.once("Stab"); }
      if (q.role === "spitter") {
        if (d < 14) { move(q, q.x - dx, q.z - dz, q.st.run * 0.8, dt); m.play("Walk"); return true; }
        if (d < 30) { q.yaw = Math.atan2(dx, dz); m.play("Idle"); return true; }
      }
    }
    // nhảy nóc: tới gần thì bật nhảy vòng cung lên nóc xe
    if (q.role === "jumper" && q.cd <= 0 && d < 9 + L * 0.3 && d > 2.5) {
      q.leap = { t: 0, x0: q.x, y0: q.y, z0: q.z, ox: (Math.random() - 0.5) * L * 0.45 }; q.cd = 1.2; m.once("Lunge"); return true;
    }
    return false;
  }
  const roofH = (car) => (car.state.L > 9 ? 3.4 : car.state.L > 6 ? 2.9 : 1.55);
  function roofTick(q, dt, car, cp, cdx, cdz, L, speed) {
    const m = q.m, top = cp.y + roofH(car);
    if (q.leap) {                                                             // đang bay lên nóc
      const lp = q.leap; lp.t += dt / 0.6; const k = Math.min(1, lp.t);
      const tx = cp.x + cdx * lp.ox, tz = cp.z + cdz * lp.ox;
      q.x = lp.x0 + (tx - lp.x0) * k; q.z = lp.z0 + (tz - lp.z0) * k; q.y = lp.y0 + (top - lp.y0) * k + Math.sin(k * Math.PI) * 2.6;
      if (k >= 1) { q.roof = { ox: lp.ox }; q.leap = null; emit("roof", q); }
    } else {                                                                  // đứng trên nóc cào xe
      const r = q.roof; q.x = cp.x + cdx * r.ox; q.z = cp.z + cdz * r.ox; q.y = top;
      q.yaw = Math.atan2(cdx, cdz) + Math.PI; q.cd -= dt;
      if (!api.calm && q.cd <= 0) { q.cd = 1.1; m.once(Math.random() < 0.5 ? "Slash" : "Stab"); emit("attack", q, q.st.dmg); } else m.play("Idle");
      const yawRate = Math.abs((car.root.rotation.y - (q.lastYaw ?? car.root.rotation.y)) / Math.max(dt, 1e-3)); q.lastYaw = car.root.rotation.y;
      if ((Math.abs(speed) > 15 && Math.random() < dt * 0.5) || (yawRate > 0.7 && Math.random() < dt * 2.5)) {   // xe chạy nhanh / ngoặt gắt: văng xuống
        q.roof = null; q.air = true; const sd = Math.random() < 0.5 ? 1 : -1;
        q.vx = -cdz * 7 * sd + cdx * speed * 0.5; q.vz = cdx * 7 * sd + cdz * speed * 0.5; q.vy = 4; q.hit(Math.round(q.max * 0.3), 0, 0, 0);
      }
    }
    m.group.position.set(q.x, q.y, q.z); m.group.rotation.y = q.yaw;
  }
  // ---------- cục axit bay vòng cung tới chỗ xe sắp tới ----------
  const blobG = new THREE.SphereGeometry(0.3, 10, 8), blobM = new THREE.MeshStandardMaterial({ color: 0x5cff3a, emissive: 0x3cff1a, emissiveIntensity: 1.6, roughness: 0.3 });
  const blobs = [], tv = new THREE.Vector3();
  function spit(q, car) {
    const big = q.role === "boss" ? 2.4 : 1, T = 1.1, sp = car.state.speed, cy = car.root.rotation.y;
    const tx = car.root.position.x + Math.cos(cy) * sp * T * 0.8, tz = car.root.position.z - Math.sin(cy) * sp * T * 0.8, ty = car.root.position.y + 1;
    const x0 = q.x, z0 = q.z, y0 = q.y + q.m.height * 0.75, G = 14;
    const mesh = new THREE.Mesh(blobG, blobM); mesh.scale.setScalar(big); mesh.position.set(x0, y0, z0); scene.add(mesh);
    blobs.push({ mesh, vx: (tx - x0) / T, vz: (tz - z0) / T, vy: (ty - y0) / T + G * T / 2, G, dmg: q.st.dmg, big, q, t: 0 });
    emit("spit", q);
  }
  function blobTick(dt, car, cp, L) {
    for (let i = blobs.length - 1; i >= 0; i--) {
      const b = blobs[i], p = b.mesh.position; b.t += dt;
      p.x += b.vx * dt; p.z += b.vz * dt; p.y += b.vy * dt; b.vy -= b.G * dt;
      if (api.fx && Math.random() < 0.7) api.fx.trail(p, { color: 0x6aff3a, size: 0.22 * b.big });
      const g = land.surfaceAt(p.x, p.z), dc = Math.hypot(p.x - cp.x, p.z - cp.z);
      const hitCar = dc < L / 2 + 0.6 * b.big && p.y < cp.y + 3.2 && p.y > cp.y - 0.5;
      if (hitCar || p.y < g || b.t > 4) {
        if (api.fx) { tv.copy(p); if (!hitCar) tv.y = g + 0.2; api.fx.impact(tv, { color: 0x7cff4a, n: 12, kind: "energy", size: 1.3 * b.big }); }
        if (!api.calm && (hitCar || dc < L / 2 + 1.6 * b.big)) emit("acid", b.q, b.dmg);
        scene.remove(b.mesh); blobs.splice(i, 1);
      }
    }
  }
  function move(q, tx, tz, v, dt) {
    if (q.slowT > 0) v *= 0.35;
    const dx = tx - q.x, dz = tz - q.z, d = Math.hypot(dx, dz) || 1, st = Math.min(d, v * dt);
    q.x += (dx / d) * st; q.z += (dz / d) * st;
    q.yaw = Math.atan2(dx, dz);
    q.y = land.surfaceAt(q.x, q.z);
  }
  function physics(q, dt) {                                               // bay văng: trôi theo đà, rơi xuống, lăn trên đất
    q.x += q.vx * dt; q.z += q.vz * dt; q.vy -= 20 * dt;
    const g = land.surfaceAt(q.x, q.z);
    q.y += q.vy * dt;
    q.m.body.rotation.x = Math.min(1.4, q.m.body.rotation.x + dt * 4);
    if (q.y <= g) { q.y = g; q.vy = 0; q.vx *= 0.6; q.vz *= 0.6; if (Math.hypot(q.vx, q.vz) < 0.5) { q.air = false; q.vx = q.vz = 0; if (q.alive) q.m.body.rotation.x = 0; } }
    q.m.group.position.set(q.x, q.y, q.z);
  }
  const api = {
    level: null,                                                                  // ải tận thế: { hp, dmg, elite, every }
    // đặt ải: bỏ hết bầy đã lên lịch / đã dựng (trước khi xuất phát) rồi lên lịch lại theo mật độ của ải
    setLevel(L) { api.level = L; for (const pk of packs) if (pk.mons) despawn(pk); packs.length = 0; planned = 0; },
    ram: { k: 1, slow: 0.82 }, blind: 0, calm: false, trip: 20000,             // trip: dài chặng (m) - tận thế: quái mạnh dần về cuối chặng                             // calm: tạm ngừng đánh (câu hỏi, gara)                                           // cản trước (gara): sát thương / hất khi đâm, xe khựng ít hơn
    update, list, packs,
    on(k, fn) { (ev[k] = ev[k] || []).push(fn); },
    // trùm cuối chặng: 1 con khổng lồ đứng giữa đường tại sv (máu hp)
    boss(sv, hp = 2500) { const pk = { s: sv, names: ["maw"], seed: 4242, mons: null, cleared: false, boss: true, bossHp: hp }; packs.push(pk); return pk; },
    get bossQ() { return list.find((q) => q.role === "boss"); },
    fx: null,
    // đợt quái tràn: n con ùa ra từ 2 bên đường tại quãng đường sv (đuổi xe ngay)
    horde(sv, n = 8) {
      const kinds = KINDS[zoneAt(sv)] || MIX, names = [...Array(n)].map(() => pick(kinds));
      const pk = { s: sv, names, seed: Math.floor(R() * 1e6), mons: null, cleared: false, horde: true }; packs.push(pk); return pk;
    },
    near(x, z, r) { return list.filter((q) => q.alive && Math.hypot(q.x - x, q.z - z) < r); },
    get ready() { return ready; },
  };
  return api;
}
