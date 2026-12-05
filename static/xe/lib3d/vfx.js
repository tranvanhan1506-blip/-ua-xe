// THƯ VIỆN HIỆU ỨNG (đạn, chớp nòng, tia lửa, vỏ đạn, khói, nổ, lửa, băng, tia sét...) - dùng chung mọi map
//   const fx = createVfx({ scene, camera, ground: (x, z) => y });   mỗi khung hình: fx.update(dt)
//   Bắn:   fx.muzzle(pos, dir, { color, size, kind: "mg" | "shotgun" | "cannon" | "energy" | "flame" })
//          fx.bullet(from, to, { color, width, speed })     vệt đạn sáng bay từ nòng tới đích (đầu trắng, đuôi mờ)
//          fx.casing(pos, vel)                               vỏ đạn đồng văng ra, rơi xuống đất nảy rồi nằm im, mờ dần
//          fx.impact(pos, { color, n, kind: "hit" | "ground" | "energy" })   tia lửa toả ra rơi theo trọng lực + bụi
//   Nổ:    fx.explosion(pos, { r, color, debris, scorch })  cầu lửa nhiều lớp, khói đen, mảnh vụn, vòng sóng, vết cháy, loé sáng, rung
//          fx.trail(pos, { color, size, fire })             1 hạt vệt khói / lửa sau đạn pháo, tên lửa
//   Lửa / băng / điện / tia:
//          fx.flame(pos, vel, { ice })                      1 hạt phun lửa (trắng -> vàng -> cam -> đỏ -> khói) / phun băng (tinh thể + sương)
//          fx.burn(obj, sec) / fx.freeze(obj, sec)          lửa cháy bám / băng bám trên quái (obj: { x, y, z, h })
//          fx.lightning(a, b, { color, width, branches })   tia sét gấp khúc dày, có nhánh, nhấp nháy
//          fx.beam(id, a, b, { color, width })              tia laser liền có vân chạy (gọi mỗi khung hình khi đang bắn)
//          fx.charge(pos, { color, size })                  tụ sáng đầu nòng (súng năng lượng)
//   fx.shake: độ rung màn hình hiện tại (0..1, tự giảm) - nơi điều khiển máy quay tự cộng vào
// Cách vẽ: mỗi loại hạt dồn vào 1 lưới động (4 đỉnh / hạt, quay mặt về máy quay, tính trên CPU) -> 1 lệnh vẽ / loại; số hạt có trần.
import { THREE } from "../../lib3d/core.js";

// ---------- ảnh dán vẽ bằng canvas ----------
function canvasTex(size, draw) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const radialTex = (stops, size = 64) => canvasTex(size, (g, n) => {
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  stops.forEach(([o, c]) => r.addColorStop(o, c)); g.fillStyle = r; g.fillRect(0, 0, n, n);
});
let TEX = null;
function textures() {
  if (TEX) return TEX;
  TEX = {
    glow: radialTex([[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,0.75)"], [0.6, "rgba(255,255,255,0.18)"], [1, "rgba(255,255,255,0)"]]),
    // ngôi sao chớp nòng: tâm sáng + 6 tia nhọn
    star: canvasTex(128, (g, n) => {
      const c = n / 2;
      g.translate(c, c);
      for (let i = 0; i < 6; i++) {
        g.rotate(Math.PI / 3);
        const gr = g.createLinearGradient(0, 0, c, 0); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr; g.beginPath(); g.moveTo(0, -c * 0.09); g.lineTo(c * (i % 2 ? 0.7 : 1), 0); g.lineTo(0, c * 0.09); g.fill();
      }
      const r = g.createRadialGradient(0, 0, 0, 0, 0, c * 0.45); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(-c, -c, n, n);
    }),
    // khói / bụi: đám mây lốm đốm (nhiều chấm mờ chồng nhau)
    smoke: canvasTex(128, (g, n) => {
      let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 26; i++) {
        const a = R() * 6.28, d = R() * n * 0.22, x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, r = n * (0.12 + R() * 0.16);
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.35 + R() * 0.25})`); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr; g.fillRect(0, 0, n, n);
      }
    }),
    // lửa: lưỡi lửa thuôn lên (đốm sáng kéo dài + vân)
    flame: canvasTex(128, (g, n) => {
      let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 18; i++) {
        const x = n / 2 + (R() - 0.5) * n * 0.3, y = n * (0.45 + R() * 0.25), r = n * (0.1 + R() * 0.2);
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.4 + R() * 0.3})`); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.save(); g.translate(x, y); g.scale(0.7, 1.4); g.translate(-x, -y); g.fillStyle = gr; g.fillRect(0, 0, n, n); g.restore();
      }
    }),
    // vệt: sáng ở đầu (u = 1), mờ dần về đuôi; mép trên dưới mềm
    streak: canvasTex(64, (g, n) => {
      const h = g.createLinearGradient(0, 0, n, 0); h.addColorStop(0, "rgba(255,255,255,0)"); h.addColorStop(0.75, "rgba(255,255,255,0.7)"); h.addColorStop(1, "rgba(255,255,255,1)");
      g.fillStyle = h; g.fillRect(0, 0, n, n);
      g.globalCompositeOperation = "destination-in";
      const v = g.createLinearGradient(0, 0, 0, n); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.5, "rgba(0,0,0,1)"); v.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = v; g.fillRect(0, 0, n, n);
    }),
    // tia (laser / sét): lõi sáng giữa, vân ngang chạy
    beam: canvasTex(64, (g, n) => {
      for (let x = 0; x < n; x++) { const k = 0.65 + 0.35 * Math.sin(x / n * Math.PI * 6) * Math.sin(x / n * Math.PI * 2 + 1); g.fillStyle = `rgba(255,255,255,${k})`; g.fillRect(x, 0, 1, n); }
      g.globalCompositeOperation = "destination-in";
      const v = g.createLinearGradient(0, 0, 0, n); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.35, "rgba(0,0,0,0.6)"); v.addColorStop(0.5, "rgba(0,0,0,1)"); v.addColorStop(0.65, "rgba(0,0,0,0.6)"); v.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = v; g.fillRect(0, 0, n, n);
    }),
    // tinh thể băng: hình thoi sắc
    shard: canvasTex(64, (g, n) => {
      const c = n / 2, gr = g.createLinearGradient(0, 0, n, n); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0.35)");
      g.fillStyle = gr; g.beginPath(); g.moveTo(c, 2); g.lineTo(c + n * 0.18, c); g.lineTo(c, n - 2); g.lineTo(c - n * 0.18, c); g.fill();
    }),
    // vết cháy trên đất
    scorch: canvasTex(128, (g, n) => {
      let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 30; i++) {
        const a = R() * 6.28, d = R() * n * 0.28, x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, r = n * (0.08 + R() * 0.18);
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(0,0,0,${0.35 + R() * 0.3})`); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr; g.fillRect(0, 0, n, n);
      }
    }),
    ring: canvasTex(128, (g, n) => {
      const r = g.createRadialGradient(n / 2, n / 2, n * 0.3, n / 2, n / 2, n / 2);
      r.addColorStop(0, "rgba(255,255,255,0)"); r.addColorStop(0.75, "rgba(255,255,255,0.9)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, n, n);
    }),
  };
  return TEX;
}

// ---------- lô tấm quay mặt về máy quay (mỗi hạt: vị trí, cỡ, xoay, màu đầu -> cuối, độ mờ đầu -> cuối) ----------
function billboardBatch(scene, tex, max, { additive = true, fog = true, order = 0 } = {}) {
  const pos = new Float32Array(max * 12), col = new Float32Array(max * 16), uv = new Float32Array(max * 8), idx = new Uint16Array(max * 6);
  for (let i = 0; i < max; i++) {
    uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, fog, toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh);
  const P = [...Array(max)].map(() => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1, s0: 1, s1: 1, r: 0, rv: 0,
    c0: new THREE.Color(), c1: new THREE.Color(), c2: null, a0: 1, a1: 0, drag: 0, g: 0, stretch: 0 }));
  let n = 0;
  const cc = new THREE.Color(), right = new THREE.Vector3(), up = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  return {
    mesh,
    add(o) {
      const q = P[n++ % max];
      q.on = true; q.p.copy(o.pos); o.vel ? q.v.copy(o.vel) : q.v.set(0, 0, 0); q.t = 0; q.life = o.life ?? 0.5;
      q.s0 = o.size ?? 1; q.s1 = o.size1 ?? q.s0; q.r = o.rot ?? Math.random() * 6.28; q.rv = o.spin ?? 0;
      q.c0.set(o.color ?? 0xffffff); q.c1.set(o.color1 ?? o.color ?? 0xffffff); q.c2 = o.color2 != null ? new THREE.Color(o.color2) : null;
      q.a0 = o.alpha ?? 1; q.a1 = o.alpha1 ?? 0; q.drag = o.drag ?? 0; q.g = o.grav ?? 0; q.stretch = o.stretch ?? 0;
      return q;
    },
    update(dt, cam) {
      const e = cam.matrixWorld.elements;
      right.set(e[0], e[1], e[2]); up.set(e[4], e[5], e[6]);
      let k = 0;
      for (const q of P) {
        if (!q.on) continue;
        q.t += dt; const u = q.t / q.life;
        if (u >= 1) { q.on = false; continue; }
        q.v.y -= q.g * dt; if (q.drag) q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
        q.p.addScaledVector(q.v, dt); q.r += q.rv * dt;
        const s = (q.s0 + (q.s1 - q.s0) * u) * 0.5, al = q.a0 + (q.a1 - q.a0) * u;
        if (q.c2) { if (u < 0.5) cc.copy(q.c0).lerp(q.c1, u * 2); else cc.copy(q.c1).lerp(q.c2, u * 2 - 1); } else cc.copy(q.c0).lerp(q.c1, u);
        const cs = Math.cos(q.r) * s, sn = Math.sin(q.r) * s;
        a.copy(right).multiplyScalar(cs).addScaledVector(up, sn);           // trục ngang đã xoay
        b.copy(up).multiplyScalar(cs).addScaledVector(right, -sn);          // trục dọc đã xoay
        if (q.stretch) { d.copy(q.v).multiplyScalar(q.stretch); b.add(d); }  // kéo dài theo hướng bay (tia lửa)
        const o = k * 12;
        pos[o] = q.p.x - a.x - b.x; pos[o + 1] = q.p.y - a.y - b.y; pos[o + 2] = q.p.z - a.z - b.z;
        pos[o + 3] = q.p.x + a.x - b.x; pos[o + 4] = q.p.y + a.y - b.y; pos[o + 5] = q.p.z + a.z - b.z;
        pos[o + 6] = q.p.x + a.x + b.x; pos[o + 7] = q.p.y + a.y + b.y; pos[o + 8] = q.p.z + a.z + b.z;
        pos[o + 9] = q.p.x - a.x + b.x; pos[o + 10] = q.p.y - a.y + b.y; pos[o + 11] = q.p.z - a.z + b.z;
        for (let j = 0; j < 4; j++) col.set([cc.r, cc.g, cc.b, Math.max(0, al)], k * 16 + j * 4);
        k++;
      }
      geo.setDrawRange(0, k * 6);
      if (k) { geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; }
      mesh.visible = k > 0;
    },
  };
}

// ---------- lô vệt (đoạn thẳng có bề rộng, luôn quay bề mặt về máy quay): vệt đạn, tia sét, tia laser ----------
function streakBatch(scene, tex, max, { additive = true } = {}) {
  const pos = new Float32Array(max * 12), col = new Float32Array(max * 16), uv = new Float32Array(max * 8), idx = new Uint16Array(max * 6);
  for (let i = 0; i < max; i++) { uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
  // s: { a, b (đầu / cuối hiện tại), from, to, speed, len, w, t, life, color, alpha, scroll }
  const S = [...Array(max)].map(() => ({ on: false, a: new THREE.Vector3(), b: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), dist: 0, speed: 0, len: 0, w: 0.1, t: 0, life: 0.1, c: new THREE.Color(), al: 1, sc: 0, fade: true }));
  let n = 0;
  const cp = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), m = new THREE.Vector3();
  return {
    mesh,
    // vệt bay: đầu đi từ from tới to với tốc độ speed, dài len
    fly(from, to, { speed = 300, len = 4, width = 0.08, color = 0xffe08a, alpha = 1 } = {}) {
      const s = S[n++ % max];
      s.on = true; s.from.copy(from); s.to.copy(to); s.dist = from.distanceTo(to); s.speed = speed; s.len = len; s.w = width;
      s.t = 0; s.life = s.dist / speed + len / speed; s.c.set(color); s.al = alpha; s.sc = 0; s.fade = false;
    },
    // đoạn đứng yên, mờ dần trong life giây (sét, laser từng khung hình)
    seg(a, b, { width = 0.1, color = 0xffffff, life = 0.06, alpha = 1, scroll = 0 } = {}) {
      const s = S[n++ % max];
      s.on = true; s.from.copy(a); s.to.copy(b); s.dist = a.distanceTo(b); s.speed = 0; s.len = 0; s.w = width;
      s.t = 0; s.life = life; s.c.set(color); s.al = alpha; s.sc = scroll; s.fade = true;
    },
    update(dt, cam) {
      cam.getWorldPosition(cp);
      let k = 0;
      for (const s of S) {
        if (!s.on) continue;
        s.t += dt;
        if (s.t >= s.life) { s.on = false; continue; }
        let al = s.al, u0 = 0, u1 = 1;
        if (s.speed) {                                                        // đầu = from + speed * t, đuôi = đầu - len (kẹp trong đoạn)
          const h = Math.min(s.dist, s.speed * s.t), tl = Math.max(0, h - s.len);
          d.copy(s.to).sub(s.from).normalize();
          s.b.copy(s.from).addScaledVector(d, h); s.a.copy(s.from).addScaledVector(d, tl);
          if (h - tl < 0.05) continue;
        } else { s.a.copy(s.from); s.b.copy(s.to); al *= 1 - s.t / s.life; u0 = s.sc * s.t; u1 = u0 + Math.max(1, s.dist / 3); }
        d.copy(s.b).sub(s.a); m.copy(s.a).add(s.b).multiplyScalar(0.5).sub(cp);
        side.crossVectors(d, m).normalize().multiplyScalar(s.w / 2);
        const o = k * 12;
        pos[o] = s.a.x - side.x; pos[o + 1] = s.a.y - side.y; pos[o + 2] = s.a.z - side.z;
        pos[o + 3] = s.b.x - side.x; pos[o + 4] = s.b.y - side.y; pos[o + 5] = s.b.z - side.z;
        pos[o + 6] = s.b.x + side.x; pos[o + 7] = s.b.y + side.y; pos[o + 8] = s.b.z + side.z;
        pos[o + 9] = s.a.x + side.x; pos[o + 10] = s.a.y + side.y; pos[o + 11] = s.a.z + side.z;
        uv.set([u0, 0, u1, 0, u1, 1, u0, 1], k * 8);
        for (let j = 0; j < 4; j++) col.set([s.c.r, s.c.g, s.c.b, al], k * 16 + j * 4);
        k++;
      }
      geo.setDrawRange(0, k * 6);
      if (k) { geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.attributes.uv.needsUpdate = true; }
      mesh.visible = k > 0;
    },
  };
}

export function createVfx({ scene, camera, ground = null, quality = 1 } = {}) {
  const T = textures(), Q = (n) => Math.max(8, Math.round(n * quality));
  const glowB = billboardBatch(scene, T.glow, Q(500), { order: 3 });             // tia lửa, chớp, lõi lửa (cộng sáng)
  const starB = billboardBatch(scene, T.star, Q(60), { order: 4 });              // ngôi sao chớp nòng
  const flameB = billboardBatch(scene, T.flame, Q(420), { order: 3 });           // lửa
  const smokeB = billboardBatch(scene, T.smoke, Q(320), { additive: false, order: 1 });   // khói, bụi (thường)
  const shardB = billboardBatch(scene, T.shard, Q(160), { order: 3 });           // tinh thể băng
  const ringB = billboardBatch(scene, T.ring, Q(16), { order: 2 });              // vòng sóng nổ (quay mặt máy quay)
  const bulletS = streakBatch(scene, T.streak, Q(160));
  const boltS = streakBatch(scene, T.beam, Q(260));
  // vỏ đạn: lưới lặp (InstancedMesh) ống đồng nhỏ, rơi + nảy
  const CAS = Q(90);
  const casM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.075, 6), new THREE.MeshStandardMaterial({ color: 0xd4a23c, metalness: 0.9, roughness: 0.3 }), CAS);
  casM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); casM.frustumCulled = false; casM.count = 0; scene.add(casM);
  const cas = [...Array(CAS)].map(() => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), rv: new THREE.Vector3(), t: 0, gy: 0, rest: false }));
  let ci = 0;
  // mảnh vụn nổ: đá / sắt vụn
  const DEB = Q(120);
  const debM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.95 }), DEB);
  debM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); debM.frustumCulled = false; debM.count = 0; debM.castShadow = true; scene.add(debM);
  const deb = [...Array(DEB)].map(() => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), rv: new THREE.Vector3(), s: 1, t: 0, gy: 0 }));
  let di = 0;
  // vết cháy trên đất (tấm nằm, mờ dần trong 25 s)
  const SC = Q(24), scorchGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const scorches = [...Array(SC)].map(() => {
    const m = new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ map: T.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0 }));
    m.visible = false; m.renderOrder = 1; scene.add(m); return { m, t: 0 };
  });
  let sci = 0;
  // loé sáng: 1 đèn điểm dùng chung (số đèn trong cảnh không đổi -> không phải dựng lại shader)
  const light = new THREE.PointLight(0xffa04a, 0, 30, 2); scene.add(light);
  let lightT = 0, lightI = 0;
  // tia laser liền theo id
  const beams = new Map();
  // lửa / băng bám trên quái
  const stuck = [];
  const api = { shake: 0 };
  const v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const rnd = (k) => (Math.random() - 0.5) * k;
  const gy = (p) => (ground ? ground(p.x, p.z) : p.y - 1.2);
  const flashLight = (p, color, power, sec) => { light.position.copy(p); light.color.set(color); lightI = Math.max(lightI * (lightT > 0 ? 1 : 0), power); lightT = sec; light.intensity = lightI; };

  // ---- bắn ----
  api.muzzle = (pos, dir, { color = 0xffc46b, size = 1, kind = "mg" } = {}) => {
    const big = kind === "cannon" ? 2.6 : kind === "shotgun" ? 1.6 : 1;
    starB.add({ pos, size: 0.9 * size * big, size1: 1.3 * size * big, life: 0.06, color: 0xffffff, color1: color, alpha: 1, alpha1: 0 });
    glowB.add({ pos: v.copy(pos).addScaledVector(dir, 0.25 * size * big), size: 1.1 * size * big, size1: 0.4, life: 0.07, color, alpha: 0.9 });
    for (let i = 0; i < (kind === "cannon" ? 6 : 2); i++)                    // lưỡi lửa phụt dọc nòng
      flameB.add({ pos: v.copy(pos).addScaledVector(dir, (0.3 + i * 0.25) * size * big), vel: w.copy(dir).multiplyScalar(6 + i * 3), size: (0.5 - i * 0.05) * size * big, size1: 0.1, life: 0.08, color: 0xfff1c4, color1: color, alpha: 0.9 });
    if (kind === "cannon" || kind === "shotgun") for (let i = 0; i < (kind === "cannon" ? 8 : 3); i++)
      smokeB.add({ pos, vel: w.copy(dir).multiplyScalar(3 + Math.random() * 4).add(v.set(rnd(2), 0.5 + Math.random(), rnd(2))), size: 0.6 * big, size1: 2.2 * big, life: 1 + Math.random(), color: 0x8a8a8a, alpha: 0.55, drag: 1.8, spin: rnd(1) });
    flashLight(pos, color, kind === "cannon" ? 9 : 3, kind === "cannon" ? 0.12 : 0.05);
  };
  api.bullet = (from, to, { color = 0xffe08a, width = 0.09, speed = 320, len } = {}) => {
    bulletS.fly(from, to, { speed, len: len ?? Math.min(7, 2 + from.distanceTo(to) * 0.06), width, color });
  };
  api.casing = (pos, vel) => {
    const c = cas[ci++ % CAS];
    c.on = true; c.rest = false; c.p.copy(pos); c.v.copy(vel); c.t = 0; c.gy = gy(pos);
    c.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); c.rv.set(rnd(30), rnd(30), rnd(30));
  };
  api.impact = (pos, { color = 0xffc46b, n = 7, kind = "hit", size = 1 } = {}) => {
    for (let i = 0; i < n; i++)
      glowB.add({ pos, vel: v.set(rnd(10), 2 + Math.random() * 6, rnd(10)).multiplyScalar(size), size: 0.13 * size, life: 0.25 + Math.random() * 0.3, color: 0xfff4d6, color1: color, alpha: 1, grav: 14, stretch: 0.035, drag: 1 });
    glowB.add({ pos, size: 1.0 * size, size1: 0.3, life: 0.1, color, alpha: 1 });
    if (kind === "ground") for (let i = 0; i < 3; i++)
      smokeB.add({ pos: v.copy(pos).setY(pos.y + 0.1), vel: w.set(rnd(2), 1.5 + Math.random() * 2, rnd(2)), size: 0.4, size1: 1.6, life: 0.8 + Math.random() * 0.5, color: 0x9c8a70, alpha: 0.6, drag: 2, grav: 2 });
    else if (kind === "hit") smokeB.add({ pos, vel: w.set(rnd(1), 0.8, rnd(1)), size: 0.5 * size, size1: 1.4 * size, life: 0.6, color: 0x6b6258, alpha: 0.45, drag: 2 });
    else if (kind === "energy") ringB.add({ pos, size: 0.3 * size, size1: 2.2 * size, life: 0.25, color, alpha: 0.9 });
  };

  // ---- nổ ----
  api.explosion = (pos, { r = 4, color = 0xff8a2a, debris = true, scorch = true, light: lp = 1 } = {}) => {
    const k = r / 4;
    glowB.add({ pos, size: 2 * k, size1: 7 * k, life: 0.18, color: 0xffffff, color1: 0xffe2a8, alpha: 1 });   // chớp
    for (let i = 0; i < 18; i++) {                                           // cầu lửa: nhiều cụm lửa nở ra rồi bốc lên
      const dv = v.set(rnd(2), Math.random() * 1.2, rnd(2)).normalize().multiplyScalar((3 + Math.random() * 5) * k);
      flameB.add({ pos, vel: dv, size: (1.4 + Math.random()) * k, size1: (3 + Math.random() * 2) * k, life: 0.45 + Math.random() * 0.35,
        color: 0xffffff, color1: 0xffb347, color2: color, alpha: 1, alpha1: 0, drag: 3.5, spin: rnd(2) });
    }
    for (let i = 0; i < 14; i++)                                             // khói đen cuồn cuộn bốc cao
      smokeB.add({ pos: v.copy(pos).add(w.set(rnd(2 * k), Math.random() * k, rnd(2 * k))), vel: w.set(rnd(4), 2 + Math.random() * 4, rnd(4)).multiplyScalar(k),
        size: 1.5 * k, size1: (5 + Math.random() * 3) * k, life: 1.8 + Math.random() * 1.6, color: 0x3a3330, color1: 0x5c5650, alpha: 0.8, alpha1: 0, drag: 1.2, grav: -0.6, spin: rnd(0.8) });
    for (let i = 0; i < 26; i++)                                             // tia lửa văng xa
      glowB.add({ pos, vel: v.set(rnd(2), Math.random() * 1.3, rnd(2)).normalize().multiplyScalar((10 + Math.random() * 16) * k), size: 0.14 * k, life: 0.5 + Math.random() * 0.6, color: 0xfff1c4, color1: 0xff7a1a, alpha: 1, grav: 12, stretch: 0.03, drag: 0.6 });
    ringB.add({ pos: v.copy(pos).setY(Math.max(gy(pos) + 0.3, pos.y - r * 0.5)), size: r * 0.4, size1: r * 3.4, life: 0.4, color: 0xffd8a0, alpha: 0.7 });
    if (debris) for (let i = 0; i < Math.round(8 * k + 4); i++) {
      const d = deb[di++ % DEB];
      d.on = true; d.p.copy(pos); d.v.set(rnd(2), 0.6 + Math.random(), rnd(2)).normalize().multiplyScalar((7 + Math.random() * 9) * Math.sqrt(k));
      d.r.set(Math.random() * 6, Math.random() * 6, 0); d.rv.set(rnd(14), rnd(14), rnd(14)); d.s = 0.5 + Math.random() * 1.1; d.t = 0; d.gy = gy(pos);
    }
    if (scorch) {
      const s = scorches[sci++ % SC], g = gy(pos);
      if (pos.y - g < r * 0.9) { s.m.position.set(pos.x, g + 0.06, pos.z); s.m.scale.setScalar(r * 1.6); s.m.rotation.y = Math.random() * 6; s.m.visible = true; s.t = 25; s.m.material.opacity = 0.85; }
    }
    flashLight(pos, 0xff9a4a, 26 * k * lp, 0.35);
    if (camera) { const dist = camera.position.distanceTo(pos); api.shake = Math.min(1, Math.max(api.shake, (1.2 * k) / Math.max(1, dist / 8))); }
  };
  api.trail = (pos, { color = 0xcfcfcf, size = 0.5, fire = 0 } = {}) => {
    smokeB.add({ pos: v.copy(pos).add(w.set(rnd(0.15), rnd(0.15), rnd(0.15))), vel: w.set(rnd(0.5), 0.4, rnd(0.5)), size, size1: size * 4, life: 1.2 + Math.random() * 0.6, color, alpha: 0.6, drag: 1, spin: rnd(1) });
    if (fire) flameB.add({ pos, size: fire, size1: fire * 0.3, life: 0.12, color: 0xffffff, color1: 0xff9a3a, alpha: 1 });
  };

  // ---- lửa / băng ----
  api.flame = (pos, vel, { ice = false, size = 1 } = {}) => {
    if (ice) {
      shardB.add({ pos, vel, size: (0.18 + Math.random() * 0.18) * size, size1: 0.05, life: 0.6 + Math.random() * 0.3, color: 0xffffff, color1: 0x74c0fc, alpha: 1, drag: 1.2, spin: rnd(12), grav: 2 });
      smokeB.add({ pos, vel: w.copy(vel).multiplyScalar(0.8), size: 0.4 * size, size1: 2.6 * size, life: 0.7 + Math.random() * 0.4, color: 0xdff3ff, alpha: 0.55, drag: 1.6, spin: rnd(1) });
      return;
    }
    flameB.add({ pos, vel, size: (0.35 + Math.random() * 0.2) * size, size1: (1.5 + Math.random()) * size, life: 0.45 + Math.random() * 0.25,
      color: 0xfff6d8, color1: 0xffa02a, color2: 0xc4301a, alpha: 1, alpha1: 0, drag: 1.4, grav: -3, spin: rnd(4) });
    if (Math.random() < 0.35) smokeB.add({ pos: v.copy(pos).addScaledVector(vel, 0.4), vel: w.copy(vel).multiplyScalar(0.5).setY(1.5), size: 0.6 * size, size1: 2.4 * size, life: 1.1, color: 0x3d3632, alpha: 0.45, drag: 1.2, grav: -1 });
  };
  api.burn = (obj, sec = 3) => { const s = stuck.find((o) => o.obj === obj && o.kind === "burn"); if (s) s.t = Math.max(s.t, sec); else stuck.push({ obj, t: sec, kind: "burn", acc: 0 }); };
  api.freeze = (obj, sec = 2.5) => { const s = stuck.find((o) => o.obj === obj && o.kind === "ice"); if (s) s.t = Math.max(s.t, sec); else stuck.push({ obj, t: sec, kind: "ice", acc: 0 }); };

  // ---- điện / tia ----
  api.lightning = (a, b, { color = 0xb197fc, width = 0.14, branches = 2, jag = 1 } = {}) => {
    const seg = (p, q, wd, depth) => {
      const n = Math.max(3, Math.round(p.distanceTo(q) / 2.2)); let prev = p.clone();
      for (let i = 1; i <= n; i++) {
        const c = p.clone().lerp(q, i / n);
        if (i < n) c.add(w.set(rnd(1.4 * jag), rnd(1.4 * jag), rnd(1.4 * jag)));
        boltS.seg(prev, c, { width: wd * 3, color, life: 0.09, alpha: 0.55 });
        boltS.seg(prev, c, { width: wd, color: 0xffffff, life: 0.09, alpha: 1 });
        if (depth < 1 && i < n && Math.random() < branches / n) seg(c, c.clone().add(w.set(rnd(5), rnd(3), rnd(5))), wd * 0.6, depth + 1);
        prev = c;
      }
    };
    seg(a, b, width, 0);
    glowB.add({ pos: b, size: 1.6, size1: 0.6, life: 0.12, color, alpha: 1 });
    glowB.add({ pos: a, size: 0.9, size1: 0.3, life: 0.1, color, alpha: 1 });
    flashLight(b, color, 4, 0.08);
  };
  api.beam = (id, a, b, { color = 0xff3b3b, width = 0.12 } = {}) => {
    boltS.seg(a, b, { width: width * 3.2, color, life: 0.034, alpha: 0.55, scroll: -6 });
    boltS.seg(a, b, { width: width * (0.9 + Math.random() * 0.3), color: 0xffffff, life: 0.034, alpha: 1, scroll: -9 });
    beams.set(id, 0.05);
    glowB.add({ pos: a, size: width * 9, size1: width * 6, life: 0.04, color, alpha: 1 });
    glowB.add({ pos: b, size: width * 14 * (0.8 + Math.random() * 0.4), size1: width * 8, life: 0.05, color, alpha: 1 });
    if (Math.random() < 0.5) glowB.add({ pos: b, vel: v.set(rnd(6), 2 + Math.random() * 4, rnd(6)), size: 0.07, life: 0.3, color: 0xffffff, color1: color, alpha: 1, grav: 10, stretch: 0.03 });
  };
  api.charge = (pos, { color = 0x63e6be, size = 1 } = {}) => {
    glowB.add({ pos, size: 0.2 * size, size1: 0.9 * size, life: 0.12, color, alpha: 0.9 });
    const a = Math.random() * 6.28, r = 0.5 * size;
    glowB.add({ pos: v.copy(pos).add(w.set(Math.cos(a) * r, rnd(r), Math.sin(a) * r)), vel: w.multiplyScalar(-1 / 0.15), size: 0.06 * size, life: 0.15, color: 0xffffff, color1: color, alpha: 1 });
  };

  api.update = (dt) => {
    const cam = camera;
    if (!cam) return;
    // lửa / băng bám quái
    for (let i = stuck.length - 1; i >= 0; i--) {
      const s = stuck[i], o = s.obj; s.t -= dt;
      if (s.t <= 0 || o.alive === false && s.kind === "ice") { stuck.splice(i, 1); continue; }
      s.acc += dt;
      const h = o.h ?? (o.m && o.m.height) ?? 2, rate = s.kind === "burn" ? 0.03 : 0.08;
      while (s.acc > rate) {
        s.acc -= rate;
        v.set(o.x + rnd(0.8), (o.y ?? 0) + Math.random() * h, o.z + rnd(0.8));
        if (s.kind === "burn") flameB.add({ pos: v, vel: w.set(rnd(0.6), 2 + Math.random() * 2, rnd(0.6)), size: 0.5, size1: 0.15, life: 0.45, color: 0xfff1c4, color1: 0xff7a1a, color2: 0xb02a1e, alpha: 1, spin: rnd(3) });
        else shardB.add({ pos: v, vel: w.set(0, -0.3, 0), size: 0.22 + Math.random() * 0.15, size1: 0.2, life: 0.5, color: 0xe7f5ff, color1: 0x74c0fc, alpha: 0.9, rot: Math.random() * 6 });
      }
    }
    glowB.update(dt, cam); starB.update(dt, cam); flameB.update(dt, cam); smokeB.update(dt, cam); shardB.update(dt, cam); ringB.update(dt, cam);
    bulletS.update(dt, cam); boltS.update(dt, cam);
    // vỏ đạn
    let n = 0;
    for (const c of cas) {
      if (!c.on) continue;
      c.t += dt;
      if (c.t > 6) { c.on = false; continue; }
      if (!c.rest) {
        c.v.y -= 14 * dt; c.p.addScaledVector(c.v, dt); c.r.x += c.rv.x * dt; c.r.y += c.rv.y * dt; c.r.z += c.rv.z * dt;
        if (c.p.y < c.gy + 0.02) { c.p.y = c.gy + 0.02; if (Math.abs(c.v.y) < 1.2) { c.rest = true; c.r.x = Math.PI / 2; } else { c.v.y *= -0.35; c.v.x *= 0.5; c.v.z *= 0.5; c.rv.multiplyScalar(0.5); } }
      }
      const sc = c.t > 5 ? (6 - c.t) : 1;
      m4.compose(c.p, qq.setFromEuler(c.r), v.set(sc, sc, sc)); casM.setMatrixAt(n++, m4);
    }
    casM.count = n; if (n) casM.instanceMatrix.needsUpdate = true;
    // mảnh vụn
    n = 0;
    for (const d of deb) {
      if (!d.on) continue;
      d.t += dt;
      if (d.t > 4) { d.on = false; continue; }
      if (d.p.y > d.gy + 0.08 || d.v.y > 0) {
        d.v.y -= 16 * dt; d.p.addScaledVector(d.v, dt); d.r.x += d.rv.x * dt; d.r.y += d.rv.y * dt;
        if (d.p.y < d.gy + 0.08) { d.p.y = d.gy + 0.08; d.v.multiplyScalar(0.3); d.v.y = Math.abs(d.v.y) > 1.5 ? -d.v.y * 0.6 : 0; }
        else if (Math.random() < dt * 8) smokeB.add({ pos: d.p, size: 0.25, size1: 0.9, life: 0.6, color: 0x4a4440, alpha: 0.45 });
      }
      const sc = d.s * (d.t > 3 ? 4 - d.t : 1);
      m4.compose(d.p, qq.setFromEuler(d.r), v.set(sc, sc * 0.7, sc)); debM.setMatrixAt(n++, m4);
    }
    debM.count = n; if (n) debM.instanceMatrix.needsUpdate = true;
    // vết cháy mờ dần
    for (const s of scorches) if (s.m.visible) { s.t -= dt; s.m.material.opacity = Math.min(0.85, s.t / 8); if (s.t <= 0) s.m.visible = false; }
    // loé sáng + rung
    if (lightT > 0) { lightT -= dt; light.intensity = lightT > 0 ? lightI * Math.min(1, lightT * 8) : 0; }
    api.shake = Math.max(0, api.shake - dt * 2.2);
  };
  return api;
}
