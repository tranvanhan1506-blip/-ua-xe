// LỐC BƯỚM (tuyệt chiêu Vạn Điệp Táng của Quỷ Cơ - dùng chung được): vài trăm bướm đen xoáy thành phễu quanh 1 điểm
// (hẹp dưới, rộng trên tới `radius`), vừa xoay vừa cuộn lên, kéo khói xanh đen; địch trong lốc bị HÚT dần vào giữa,
// cứ `tick` giây trúng 1 nhịp; hết giờ lốc NỔ: bướm văng ra, bung vòng khói đen, gọi onBlast cho địch trong vùng.
//   const V = await createButterflyVortex(scene, { radius: 8, onTick: (tg) => ..., onBlast: (tg, dir) => ... });
//   V.start(center, { dur: 3 })   // center: tâm dưới đất · V.update(dt, targets[{ pos: Vector3, radius?, alive? }]) (pos bị dời khi hút)
//   V.active · V.setViewport(chiều cao khung vẽ px) · V.clear() · V.dispose()
import { THREE } from "./core.js";
import { butterflyMesh } from "./bfswarm.js";
import { createSmokePuffs } from "./smokepuffs.js";

export async function createButterflyVortex(scene, { max = 420, radius = 8, height = 6, span = 0.6, color = 0x18181f,
  pull = 3.2, keep = 1.0, tick = 0.5, onTick = null, onBlast = null, smokeRate = 420 } = {}) {
  const BM = await butterflyMesh(scene, { color, max }), { im, aFlap, uTime } = BM;
  const SP = createSmokePuffs(scene, { count: 5000, core: 0x04060b, rim: 0x2f6bd8, alpha: 0.6, drag: 1.5 });
  const C = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3();
  const bugs = [];
  let t = -1, dur = 3, acc = 0, tickAcc = 0, blasted = false, clock = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), P = new THREE.Vector3(), V = new THREE.Vector3(), D = new THREE.Vector3();
  const GROW = 0.7, BLAST = 0.9;
  const V2 = {
    get active() { return t >= 0; },
    get debug() { return `bướm ${bugs.length} vẽ ${im.count} t ${t.toFixed(2)} con0 ${bugs[0]?.p.toArray().map((v) => v.toFixed(1))} cỡ ${bugs[0]?.s.toFixed(2)}`; },
    start(center, { dur: d = 3 } = {}) {
      C.copy(center); t = 0; dur = d; acc = 0; tickAcc = 0; blasted = false; bugs.length = 0;
      for (let i = 0; i < max; i++) {
        const y = Math.random() * height;
        bugs.push({ th: Math.random() * Math.PI * 2, rr: radius * (i % 7 === 0 ? 0.3 + Math.random() * 0.5 : 0.82 + Math.random() * 0.18), y, ph: Math.random() * 50,   // rr: phần lớn trên VÁCH phễu, ít con bên trong
          w: 0.8 + Math.random() * 0.5, s: span * (0.75 + Math.random() * 0.5), wob: Math.random() * 10, p: new THREE.Vector3(), v: new THREE.Vector3(), out: 0 });
        aFlap.setXY(i, Math.random() * 50, 16 + Math.random() * 10);
      }
      aFlap.needsUpdate = true;
    },
    update(dt, targets = []) {
      if (dt <= 0) return;
      clock += dt; uTime.value = clock;
      if (t >= 0) {
        t += dt;
        const k = Math.min(1, t / GROW), kk = k * k * (3 - 2 * k), boom = t > dur;
        if (boom && !blasted) {                                         // NỔ
          blasted = true;
          for (const b of bugs) { D.set(b.p.x - C.x, 0, b.p.z - C.z).normalize(); b.v.copy(D).multiplyScalar(10 + Math.random() * 8).setY(2 + Math.random() * 4); }
          for (let i = 0; i < 90; i++) { const a = Math.random() * Math.PI * 2, r = Math.random() * radius * 0.6;
            SP.emit(P.set(C.x + Math.cos(a) * r, C.y + 0.3 + Math.random() * 2.5, C.z + Math.sin(a) * r), Math.cos(a) * 9, 0.6 + Math.random() * 2, Math.sin(a) * 9, 1.6 + Math.random() * 1.4, 1.2 + Math.random() * 0.8); }
          for (const tg of targets) { if (tg.alive === false) continue; D.set(tg.pos.x - C.x, 0, tg.pos.z - C.z); if (D.length() < radius + (tg.radius ?? 0.5)) onBlast?.(tg, D.normalize()); }
        }
        // bướm
        bugs.forEach((b, i) => {
          if (!boom) {
            const ry = b.y / height, r = b.rr * (0.25 + 0.75 * ry * ry) * kk;   // phễu: hẹp dưới (~2 m), loe rộng trên; lúc đầu toả từ tâm ra
            b.th += dt * (1.6 + 5.5 / (r + 1.2)) * b.w;                   // trong nhanh, ngoài chậm
            b.y += dt * (0.7 + 0.5 * b.w); if (b.y > height) b.y -= height;
            P.set(C.x + Math.cos(b.th) * r, C.y + 0.3 + b.y * (0.3 + 0.7 * kk) + Math.sin(clock * 5 + b.wob) * 0.2, C.z + Math.sin(b.th) * r);
            b.v.copy(P).sub(b.p).divideScalar(dt); b.p.copy(P);
          } else { b.v.multiplyScalar(1 - dt * 1.5); b.p.addScaledVector(b.v, dt); }
          V.copy(b.v); if (V.lengthSq() < 1e-6) V.set(0, 0, 1);
          m4.lookAt(V, O, up); q.setFromRotationMatrix(m4);
          const s = b.s * (boom ? Math.max(0, 1 - (t - dur) / BLAST) : Math.min(1, t / 0.25));
          m4.compose(b.p, q, sc.setScalar(s)); im.setMatrixAt(i, m4);
        });
        im.count = bugs.length; im.instanceMatrix.needsUpdate = true;
        // khói theo lốc (chỉ lúc đang xoáy)
        if (!boom) for (acc += dt * smokeRate; acc >= 1; acc--) {
          const b = bugs[(Math.random() * bugs.length) | 0], tx = -Math.sin(b.th), tz = Math.cos(b.th);
          SP.emit(b.p, tx * 3, 0.6 + Math.random() * 0.8, tz * 3, 0.9 + Math.random() * 1.1, 0.7 + Math.random() * 0.6);
        }
        // HÚT địch vào giữa (ngang) + nhịp sát thương
        if (!boom) {
          tickAcc += dt; const doTick = tickAcc >= tick; if (doTick) tickAcc -= tick;
          for (const tg of targets) {
            if (tg.alive === false) continue;
            D.set(C.x - tg.pos.x, 0, C.z - tg.pos.z); const d = D.length();
            if (d > radius + (tg.radius ?? 0.5)) continue;
            if (d > keep) { const sp = pull * (0.5 + 0.5 * kk) * Math.min(1, d / 2); tg.pos.addScaledVector(D.normalize(), Math.min(d - keep, sp * dt));
              tg.pos.addScaledVector(P.set(-D.z, 0, D.x), sp * 0.35 * dt); }         // xoáy theo chiều lốc
            if (doTick) onTick?.(tg);
          }
        }
        if (t > dur + BLAST) { t = -1; im.count = 0; }
      }
      SP.update(dt);
    },
    setViewport(h) { SP.setViewport(h); },
    clear() { t = -1; im.count = 0; bugs.length = 0; SP.clear(); },
    dispose() { BM.dispose(); SP.dispose(); },
  };
  return V2;
}
