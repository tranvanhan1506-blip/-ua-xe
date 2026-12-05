// ĐÀN BƯỚM TẤN CÔNG: bung ra từ 1 điểm (vd trăng lưỡi liềm vỡ), toả rộng chốc lát rồi lượn bám địch gần nhất, chạm thì gây sát thương + tan.
// Không có địch trong tầm -> bay tiếp về trước, chập chờn rồi tan. Ảnh cánh: bướm Daria Danyliuk (CC-BY, CREDITS.md) - static/models/fauna/bf_*.png.
//   const S = await createButterflySwarm(scene, { tex: "static/models/fauna/bf_blue.png", color: 0x18181f });   // mặc định bướm đen
//   S.burst(pos, dir, n)                // bung n con ở pos, hướng chung dir
//   S.update(dt, targets)               // targets: [{ pos: Vector3 (tâm thân), radius, alive?, ... }] - con bướm chạm -> opts.onHit(target, pos)
//   S.setViewport(chiều cao khung vẽ px) - cỡ khói · S.clear() / S.dispose()
// Mỗi con kéo 1 vệt khói xanh đen liền (cụm khói lib3d/smokepuffs.js rải dọc đường bay, nở + tan) - không dùng bản sao rời; chạm địch / tan: bung khói.
// Vẽ: 1 InstancedMesh (2 tấm cánh / con, vỗ cánh trên card đồ hoạ - giống bướm trong fauna.js), cả đàn 1 lệnh vẽ.
import { THREE } from "./core.js";
import { createSmokePuffs } from "./smokepuffs.js";

function wingGeo(aspect) {                                              // sải 1 (x -0.5..0.5), dài aspect (z), đầu +z; 2 tấm chia giữa thân
  const h = aspect / 2, P = [], UV = [], I = [];
  for (const [x0, x1, u0, u1] of [[-0.5, 0, 0, 0.5], [0, 0.5, 0.5, 1]]) {
    const k = P.length / 3;
    P.push(x0, 0, -h, x1, 0, -h, x1, 0, h, x0, 0, h); UV.push(u0, 0, u1, 0, u1, 1, u0, 1);
    I.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  return g;
}

// Lưới bướm dùng chung (đàn bướm, lốc bướm...): 1 InstancedMesh, cánh vỗ trên card đồ hoạ (aFlap = pha, tần số), màu nhân ảnh cánh + viền ánh nhẹ.
export async function butterflyMesh(scene, { tex = "static/models/fauna/bf_blue.png", color = 0x18181f, max = 96, aspect = 320 / 512, glow = 0x16306e } = {}) {
  const map = await new THREE.TextureLoader().loadAsync(tex); map.colorSpace = THREE.SRGBColorSpace;
  const uTime = { value: 0 };
  // màu: nhân ảnh cánh với color (mặc định ĐEN - người dùng 2026-11-20) + viền ánh xanh rất nhẹ (vẫn thấy dáng cánh trên nền tối)
  const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, color });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uGlow = { value: new THREE.Color(glow) };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;\nattribute vec2 aFlap;\nvarying float vEdge;").replace("#include <begin_vertex>", `#include <begin_vertex>
  float wa = mix(-0.35, 1.2, 0.5 + 0.5 * sin(uTime * aFlap.y + aFlap.x));
  float sx = sign(transformed.x), ax = abs(transformed.x); vEdge = ax * 2.0;
  transformed.x = sx * ax * cos(wa); transformed.y = ax * sin(wa);`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uGlow;\nvarying float vEdge;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n gl_FragColor.rgb += uGlow * smoothstep(0.5, 1.0, vEdge) * 0.9;");
  };
  const geo = wingGeo(aspect);
  const aFlap = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); geo.setAttribute("aFlap", aFlap);
  const im = new THREE.InstancedMesh(geo, mat, max); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.userData.noCast = true; im.renderOrder = 7; scene.add(im);
  return { im, aFlap, uTime, dispose() { im.removeFromParent(); geo.dispose(); mat.dispose(); map.dispose(); } };
}

export async function createButterflySwarm(scene, { tex = "static/models/fauna/bf_blue.png", color = 0x18181f, max = 96, span = 0.95, aspect = 320 / 512,
  speed = 12, turn = 4, scatter = 0.4, life = 5, seek = 35, onHit = null, glow = 0x16306e,
  smoke = true, smokeRate = 90, smokeCore = 0x05070c, smokeRim = 0x2f6bd8 } = {}) {
  const BM = await butterflyMesh(scene, { tex, color, max, aspect, glow }), { im, aFlap, uTime } = BM;
  const SP = smoke ? createSmokePuffs(scene, { count: 4000, core: smokeCore, rim: smokeRim, alpha: 0.42 }) : null;
  const puffAt = (b, n, big = 1) => { for (let i = 0; i < n; i++) SP?.emit(b.p, -b.v.x * 0.08 + (Math.random() - 0.5) * 0.6 * big, 0.25 + Math.random() * 0.4, -b.v.z * 0.08 + (Math.random() - 0.5) * 0.6 * big,
    b.s * (1.0 + Math.random() * 0.7) * big, 0.5 + Math.random() * 0.4); };
  const bugs = [];                                                       // { p, v, t, ph, flap, tg, s, dying }
  const up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _w = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), O = new THREE.Vector3();
  let t = 0;
  const S = {
    burst(pos, dir, n = 8) {
      const f = _d.copy(dir).normalize();
      for (let i = 0; i < n && bugs.length < max; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.6, side = new THREE.Vector3().crossVectors(f, up).normalize(), u2 = new THREE.Vector3().crossVectors(side, f);
        const v = f.clone().multiplyScalar(0.4).addScaledVector(side, Math.cos(a)).addScaledVector(u2, Math.sin(a) * 0.8 + 0.2).normalize().multiplyScalar(speed * (0.6 + Math.random() * 0.4));
        bugs.push({ p: pos.clone(), v, t: 0, acc: Math.random(), ph: Math.random() * 50, flap: 16 + Math.random() * 8, tg: null, s: span * (0.85 + Math.random() * 0.3), dying: 0, wob: Math.random() * 10 });
      }
    },
    update(dt, targets = []) {
      if (dt <= 0) return;
      t += dt; uTime.value = t;
      // chia mục tiêu: mỗi con chọn địch gần nhất còn sống, ưu tiên địch ít bướm đang bám (đàn toả ra đánh nhiều địch)
      const load = new Map();
      for (const b of bugs) if (b.tg) load.set(b.tg, (load.get(b.tg) ?? 0) + 1);
      for (let i = bugs.length - 1; i >= 0; i--) {
        const b = bugs[i]; b.t += dt;
        if (b.dying) { b.dying -= dt; if (b.dying <= 0) { bugs.splice(i, 1); continue; } b.v.multiplyScalar(1 - dt * 3); b.p.addScaledVector(b.v, dt); continue; }
        if (b.tg && (b.tg.alive === false)) b.tg = null;
        if (!b.tg && b.t > scatter) {
          let best = null, bs = Infinity;
          for (const tg of targets) {
            if (tg.alive === false) continue;
            const d = tg.pos.distanceTo(b.p) + (load.get(tg) ?? 0) * 2.5;
            if (d < seek && d < bs) { bs = d; best = tg; }
          }
          if (best) { b.tg = best; load.set(best, (load.get(best) ?? 0) + 1); }
        }
        // lái: toả ra lúc đầu (giữ hướng bung), rồi quay dần về mục tiêu; luôn chập chờn ngang
        if (b.tg) {
          _d.copy(b.tg.pos).sub(b.p); const dist = _d.length();
          if (dist < (b.tg.radius ?? 0.5) + 0.25) { onHit?.(b.tg, b.p); b.dying = 0.18; b.v.multiplyScalar(0.2); puffAt(b, 6, 1.6); continue; }
          _d.multiplyScalar(speed / Math.max(1e-3, dist));
          b.v.lerp(_d, Math.min(1, turn * dt * (b.t < scatter + 0.4 ? 0.5 : 1)));
        } else if (b.t > scatter) b.v.multiplyScalar(1 - dt * 0.6);           // không có địch: chậm dần, trôi
        _w.crossVectors(b.v, up); if (_w.lengthSq() > 1e-6) _w.normalize();
        const wob = Math.sin(t * 9 + b.wob) * 2.2;
        b.p.addScaledVector(b.v, dt).addScaledVector(_w, wob * dt); b.p.y += Math.sin(t * 6.3 + b.wob) * 0.8 * dt;
        if (SP) for (b.acc += dt * smokeRate; b.acc >= 1; b.acc--) puffAt(b, 1);   // vệt khói sau lưng
        if (b.t > life) { b.dying = 0.25; puffAt(b, 4, 1.3); }
      }
      SP?.update(dt);
      im.count = bugs.length;
      bugs.forEach((b, n) => {
        const k = b.dying ? Math.max(0, b.dying / 0.25) : Math.min(1, b.t / 0.12);   // mới bung: lớn dần · tan: nhỏ dần
        _d.copy(b.v); if (_d.lengthSq() < 1e-6) _d.set(0, 0, 1);
        m4.lookAt(_d, O, up); q.setFromRotationMatrix(m4);                    // đầu bướm (+Z) theo hướng bay
        m4.compose(b.p, q, sc.setScalar(b.s * k));
        im.setMatrixAt(n, m4); aFlap.setXY(n, b.ph, b.flap);
      });
      im.instanceMatrix.needsUpdate = true; aFlap.needsUpdate = true;
    },
    get count() { return bugs.length; },
    setViewport(h) { SP?.setViewport(h); },
    clear() { bugs.length = 0; im.count = 0; SP?.clear(); },
    dispose() { SP?.dispose(); BM.dispose(); },
  };
  return S;
}
