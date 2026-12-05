// SÚNG NÓC XE TỪ MÔ HÌNH GLB (tools/gun_glb.py làm sẵn: tách phần, 3 mức chi tiết, ảnh phát sáng xám để nhuộm màu)
//   const G = buildGlbGun(look)    // dựng ngay (khung + đầu nòng), mô hình nạp xong tự gắn vào
//   G: { base, yaw, pitch, spin, muzzles, kind: "glb", update(dt, st), kick(muzzle) }  - giống súng tự vẽ trong carparts.js
//   look:
//     model   "howitzer" (pháo 2 nòng - Oneironauticus) | "energy" (súng năng lượng - DailyArt)   · CC-BY-4.0, xem CREDITS.md
//     barrels (pháo) "both" | "one" (1 nòng giữa) · quad: true thêm 2 nòng tầng trên · shield: khiên trước · long: hệ số dài nòng
//     paint   màu sơn lại (bỏ ảnh màu gốc, giữ vân nổi) · metal / rough cho lớp sơn · ammo: hộp đạn bên hông
//     glow    (năng lượng) màu đèn · twin: 2 khẩu song song · coils: số vòng cuộn điện quanh nòng
//   st (mỗi khung hình): { firing, aimYaw, aimPitch }
// 3 mức xa gần: THREE.LOD từng phần (gần < 18 m, xa < 55 m, rất xa < 220 m, quá thì ẩn)
import { THREE } from "../../lib3d/core.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const URL = { howitzer: "static/models/guns/howitzer.glb", energy: "static/models/guns/energy.glb" };
// số đo in ra từ tools/gun_glb.py (toạ độ three, dài súng = 1)
const META = {
  howitzer: { pivot: [0, 0.3388, 0], breechX: -0.0806, muzzle: { R: [0.4775, 0.4844, 0.1115], L: [0.4775, 0.4844, -0.1305] }, yaw: ["base", "turret"], pitch: ["body", "shield", "barrelL", "barrelR"] },
  energy: { pivot: [-0.0271, 0.4304, 0], muzzle: { C: [0.6392, 0.4767, -0.0038] }, yaw: ["base"], pitch: ["gun"] },
};
const LOD_D = [0, 18, 55], HIDE_D = 220;
const cache = {};
export function loadGunModel(model) {
  return (cache[model] ??= new GLTFLoader().loadAsync(URL[model]).then((g) => {
    const parts = {};
    g.scene.traverse((o) => {
      const m = (o.isMesh || o.isGroup) && /^(.+)_L(\d)$/.exec(o.name);   // phần 2 vật liệu = nhóm nhiều lưới
      if (!m) return;
      (parts[m[1]] ??= [])[+m[2]] = o;
    });
    return parts;
  }));
}
export const preloadGuns = () => Promise.all(Object.keys(URL).map(loadGunModel));

// 1 phần (3 mức) -> THREE.LOD dùng chung lưới, vật liệu qua hàm đổi (sơn / nhuộm đèn)
function lodPart(levels, remat) {
  const lod = new THREE.LOD();
  levels.forEach((src, i) => {
    const one = (s) => {
      const m = new THREE.Mesh(s.geometry, remat(s.material));
      m.userData.sharedGeo = true; m.userData.own = !!m.material.userData.own; m.castShadow = i === 0;
      return m;
    };
    let o;
    if (src.isMesh) o = one(src);
    else { o = new THREE.Group(); src.children.forEach((c) => c.isMesh && o.add(one(c))); }
    lod.addLevel(o, LOD_D[i]);
  });
  lod.addLevel(new THREE.Object3D(), HIDE_D);
  return lod;
}

export function buildGlbGun(look = {}) {
  const model = look.model || "howitzer", M = META[model];
  const base = new THREE.Group(), yaw = new THREE.Group(), pitch = new THREE.Group(), spin = new THREE.Group();
  base.add(yaw); yaw.add(pitch); pitch.add(spin);
  pitch.position.fromArray(M.pivot);
  const P0 = new THREE.Vector3().fromArray(M.pivot);
  const rel = (a) => new THREE.Vector3().fromArray(a).sub(P0);                // toạ độ trong khung ngóc nòng
  const muzzles = [], kicks = [];                                             // kicks: { g (nhóm lùi khi bắn), t }
  const addMuzzle = (pos, g) => { const o = new THREE.Object3D(); o.position.copy(pos); (g || spin).add(o); muzzles.push(o); const k = { g, t: 0 }; o.userData.kick = k; kicks.push(k); return o; };
  const own = [];                                                             // vật liệu riêng của súng này (dispose khi tháo)
  const glowMats = [];
  const rm = new Map();
  const remat = (m0) => rm.get(m0) || (rm.set(m0, remat1(m0)), rm.get(m0));
  const remat1 = (m0) => {
    let m = m0;
    if (look.paint != null || (model === "energy" && m0.emissiveMap)) {
      m = m0.clone(); m.userData.own = true; own.push(m);
      if (look.paint != null) {
        m.map = null; m.color.setHex(look.paint); m.metalnessMap = m.roughnessMap = null;
        m.metalness = look.metal ?? 0.8; m.roughness = look.rough ?? 0.35;
      }
      if (model === "energy" && m0.emissiveMap) { m.emissive.setHex(look.glow ?? 0x63e6be); m.emissiveIntensity = 1.8; glowMats.push(m); }
    }
    return m;
  };
  const extra = [];                                                           // khối vẽ thêm (hộp đạn, cuộn điện...) - vật liệu riêng
  const mat = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.45, ...o }); m.userData.own = true; own.push(m); return m; };
  const mesh = (geo, m, p, parent) => { const o = new THREE.Mesh(geo, m); o.position.copy(p); o.castShadow = true; o.userData.own = true; parent.add(o); extra.push(o); return o; };

  // ---- dựng khung đầu nòng ngay (combat cần) ----
  const barrelGroups = {};                                                    // tên phần nòng -> nhóm (lùi khi bắn, dài ra)
  const long = look.long || 1;
  if (model === "howitzer") {
    const bx = M.breechX - M.pivot[0];
    const mk = (key, src, dy = 0, dz = 0) => {                                // nhóm nòng gốc tại khoá nòng, kéo dài theo x
      const g = new THREE.Group(); const b = rel(M.muzzle[src]), br = new THREE.Vector3(M.breechX, M.muzzle[src][1], M.muzzle[src][2]);
      g.position.set(bx, b.y + dy, b.z + dz);                                 // = khoá nòng (toạ độ khung ngóc) + dời
      const inner = new THREE.Group(); inner.position.copy(br).negate(); g.add(inner);
      g.scale.x = long; spin.add(g); barrelGroups[key] = { g, inner, src };
      addMuzzle(new THREE.Vector3(bx + (b.x - bx) * long + 0.02, b.y + dy, b.z + dz), null).userData.kick.g = g;
    };
    if (look.barrels === "one") mk("one", "L", 0, -(M.muzzle.L[2] - (M.muzzle.L[2] + M.muzzle.R[2]) / 2));
    else { mk("L", "L"); mk("R", "R"); }
    if (look.quad) { mk("L2", "L", 0.155, 0); mk("R2", "R", 0.155, 0); }
  } else {
    const offs = look.twin ? [-0.13, 0.13] : [0];
    offs.forEach((dz, i) => {
      const g = new THREE.Group(); g.position.z = dz; if (look.twin) g.scale.setScalar(0.82);
      spin.add(g); barrelGroups["gun" + i] = { g };
      const mp = rel(M.muzzle.C); mp.multiplyScalar(look.twin ? 0.82 : 1); mp.z += dz;
      addMuzzle(mp.add(new THREE.Vector3(0.02 + (look.coils ? 0.04 + look.coils * 0.04 : 0) * (look.twin ? 0.82 : 1), 0, 0)), null).userData.kick.g = g;
    });
  }
  base.userData.ready = loadGunModel(model).then((parts) => {
    for (const n of M.yaw) if (parts[n]) { const l = lodPart(parts[n], remat); yaw.add(l); }
    if (model === "howitzer") {
      for (const n of ["body", ...(look.shield ? ["shield"] : [])]) { const l = lodPart(parts[n], remat); l.position.sub(P0); spin.add(l); }
      for (const k in barrelGroups) { const bg = barrelGroups[k]; bg.inner.add(lodPart(parts["barrel" + bg.src], remat)); }
      if (look.quad) {                                                         // giá đỡ tầng trên
        const m = mat(look.paint ?? 0x2b2f35);
        const b = rel(M.muzzle.L);
        mesh(new THREE.BoxGeometry(0.18, 0.05, 0.3), m, new THREE.Vector3(0.02, b.y + 0.078, -0.01), spin);
        mesh(new THREE.BoxGeometry(0.08, 0.06, 0.26), m, new THREE.Vector3(0.25 * long, b.y + 0.078, -0.01), spin);
      }
      if (look.ammo) {                                                         // hộp đạn + dải đạn
        const m = mat(0x4b5a2a, { metalness: 0.3, roughness: 0.7 }), b = rel(M.muzzle.L);
        mesh(new THREE.BoxGeometry(0.2, 0.14, 0.12), m, new THREE.Vector3(-0.12, b.y - 0.05, -0.27), spin);
        const belt = mesh(new THREE.BoxGeometry(0.16, 0.03, 0.05), mat(0xd4a017, { metalness: 0.9, roughness: 0.3 }), new THREE.Vector3(-0.05, b.y + 0.0, -0.2), spin); belt.rotation.y = -0.5;
      }
    } else {
      for (const k in barrelGroups) {
        const bg = barrelGroups[k], l = lodPart(parts.gun, remat); l.position.sub(P0); bg.g.add(l);
        if (look.coils) {                                                      // vòng cuộn điện phát sáng quanh nửa trước nòng
          const gm = mat(look.glow ?? 0x63e6be, { emissive: look.glow ?? 0x63e6be, emissiveIntensity: 1.6, metalness: 0.3, roughness: 0.3 }); glowMats.push(gm);
          const cm = mat(0xb8733a, { metalness: 0.95, roughness: 0.25 });
          const mp = rel(M.muzzle.C);
          for (let i = 0; i < look.coils; i++) {                               // vòng nhỏ dần nhô ra trước đầu nòng
            const x = mp.x + 0.012 + i * 0.04, r = 0.062 - i * 0.009;
            const t = mesh(new THREE.TorusGeometry(r, 0.011, 6, 20), i % 2 ? cm : gm, new THREE.Vector3(x, mp.y, mp.z), bg.g); t.rotation.y = Math.PI / 2;
          }
          mesh(new THREE.SphereGeometry(0.022, 10, 8), gm, new THREE.Vector3(mp.x + 0.02 + look.coils * 0.04, mp.y, mp.z), bg.g);
        }
      }
      if (look.twin) {                                                         // thanh nối 2 khẩu
        const m = mat(look.paint ?? 0x3a3f45);
        mesh(new THREE.BoxGeometry(0.1, 0.05, 0.3), m, new THREE.Vector3(-0.02, -0.03, 0), spin);
      }
    }
    return base;
  });

  let glowK = 0;
  const G = {
    base, yaw, pitch, spin, muzzles, kind: "glb", model,
    kick(o) { const k = o && o.userData.kick; if (k) k.t = 1; glowK = 1; },
    update(dt, st = {}) {
      yaw.rotation.y += ((st.aimYaw ?? 0) - yaw.rotation.y) * Math.min(1, dt * 8);
      const p = THREE.MathUtils.clamp(st.aimPitch ?? 0, -0.15, 0.45);
      pitch.rotation.z += (p - pitch.rotation.z) * Math.min(1, dt * 8);
      for (const k of kicks) {                                                 // giật lùi rồi đẩy về
        if (!k.g) continue;
        k.t = Math.max(0, k.t - dt * (model === "howitzer" ? 3.5 : 7));
        const back = (model === "howitzer" ? 0.09 : 0.035) * Math.sin(Math.min(1, k.t) * Math.PI * 0.5);
        k.g.userData.x0 ??= k.g.position.x;
        k.g.position.x = k.g.userData.x0 - back;
      }
      glowK = Math.max(0, glowK - dt * 5);
      const pulse = 1.8 + Math.sin(performance.now() / 260) * 0.35 + glowK * 2.5 + (st.firing ? 0.6 : 0);
      for (const m of glowMats) m.emissiveIntensity = pulse;
    },
  };
  return G;
}
