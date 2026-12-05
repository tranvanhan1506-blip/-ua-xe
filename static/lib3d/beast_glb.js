// THÚ BAY TỪ FILE GLB (Sketchfab, có xương): Blue Dragon, Demon Dragon, rồng con... -> con thú dùng chung cách điều khiển với phượng hoàng
//   import { loadBeast, BEASTS } from "./lib3d/beast_glb.js";
//   const B = await loadBeast("blue");                    // nạp 1 lần (GLB + tự làm bản xa / rất xa bằng meshlod.js)
//   const d = B.create({ length: 14 });                   // dài từ mõm tới chóp đuôi (m) · scene.add(d.group) · d.group.rotation.y: đầu hướng +Z
//   d.pose("fly")                                         // fly · glide · dive · takeoff · perch (đậu đất) · walk (đi bộ) · roar (gầm / đe doạ)
//   d.bank = 0.3 · d.pitch = 0.2 (chúc đầu)  · d.hit()   · mỗi khung d.update(dt, camera.position) · d.dispose()
//   d.setLength(m)                                        // đổi cỡ (rồng con lớn dần)
//   d.mouth(out)                                          // vị trí miệng (thế giới) -> phun lửa
// Thú nào không có động tác vỗ cánh (Blue Dragon chỉ có tư thế đứng yên) -> VỖ CÁNH BẰNG CÁCH XOAY XƯƠNG CÁNH theo trục thân (spec.flap).
// Bản quyền: CC-BY 4.0 - ghi công trong CREDITS.md (BEASTS[k].credit).
import { THREE } from "./core.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { addIndexLods } from "./meshlod.js";

const M = "static/models/mounts/";
// head / tail: tên xương (đầu tên) để biết hướng đầu · clips: dáng -> [đầu tên động tác, tốc độ] · flap: xương cánh [đầu tên, bên(+1 trái / -1 phải), hệ số]
// lods: tỉ lệ tam giác 3 mức (gần / xa / rất xa) so với file gốc · seatZ: chỗ ngồi (phần dài thân tính từ giữa, + = về phía đầu)   (đo xương 2026-11-15: gốc cổ Lam Long ~0,33, Ma Long ~0,28 -> ngồi sát gốc cổ)
export const BEASTS = {
  blue: {
    name: "Băng Long Lam", url: M + "blue_src.glb", head: "upperJaw", tail: "tail8", lods: [1, 0.35, 0.12], seatZ: 0.30,
    credit: "Blue Dragon - GadgetHamster (sketchfab.com/dylanpmcdermott), CC-BY 4.0",
    clips: { fly: ["Fly"], glide: ["Fly"], dive: ["Fly"], takeoff: ["Fly"], perch: ["Ref3"], walk: ["Ref3"], roar: ["AirThreaten"] },
    flap: { bones: [["wing_upperArmL", 1, 1], ["wing_upperArmR", -1, 1], ["wing_forearmL", 1, -0.4], ["wing_forearmR", -1, -0.4]], amp: 0.3, rate: 2.6 },
    flapBy: { fly: 1, takeoff: 1.5, glide: 0.12, dive: 0, perch: 0, walk: 0, roar: 0.4 },
  },
  demon: {
    name: "Hắc Viêm Ma Long", url: M + "demon_src.glb", head: "head25", tail: "tail_10", rootBone: "pelvis5", lods: [0.14, 0.045, 0.014], seatZ: 0.25,
    credit: "Demon Dragon Full Texture - endlessvoidmc (sketchfab.com/endlessvoidmc), CC-BY 4.0",
    clips: { fly: ["flying", 1], glide: ["flying", 0.35], dive: ["flying", 0.2], takeoff: ["flying", 1.6], perch: ["idle", 1], walk: ["running", 1], roar: ["idle", 1.6] },
  },
  baby: {
    name: "Rồng Con", url: M + "baby_src.glb", head: "Bone011", tail: "Bone024", lods: [1, 0.35, 0.12], seatZ: 0.05,
    credit: "Cute Dragon - shakiller (sketchfab.com/shakiller), CC-BY 4.0",
    clips: { fly: ["Take 001", 0.6], glide: ["Take 001", 0.3], dive: ["Take 001", 0.3], takeoff: ["Take 001", 1.2], perch: ["Take 001", 0.25], walk: ["Take 001", 1.1], roar: ["Take 001", 2] },
    flap: { bones: [["Bone103", 1, 1], ["Bone104", 1, 0.6]], amp: 0.45, rate: 9, axis: "L" },
    flapBy: { fly: 1, takeoff: 1.3, glide: 0.5, dive: 0.2, perch: 0, walk: 0, roar: 0 },
  },
};

const cache = new Map();
export async function loadBeast(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const p = (async () => {
    const S = BEASTS[kind]; if (!S) throw new Error("không có thú " + kind);
    const g = await new GLTFLoader().loadAsync(S.url);
    const tpl = g.scene;
    tpl.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; if (o.material) { o.material.side = THREE.FrontSide; if (o.material.transparent && o.material.opacity >= 0.99) o.material.transparent = false; } } });
    // xương gốc (spec.rootBone): mỗi động tác có độ cao thân riêng (bay cao hơn đứng) -> dời về cùng chỗ với động tác đậu (giữ nhịp nhún)
    if (S.rootBone) {
      const ref = g.animations.find((c) => c.name.includes(S.clips.perch[0]));
      const mean = (t) => { const v = t.values, n = v.length / 3, m = [0, 0, 0]; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) m[j] += v[i * 3 + j] / n; return m; };
      const rt = ref?.tracks.find((t) => t.name.startsWith(S.rootBone) && t.name.endsWith(".position"));
      if (rt) {
        const m0 = mean(rt);
        for (const c of g.animations) for (const t of c.tracks) if (t.name.startsWith(S.rootBone) && t.name.endsWith(".position") && t !== rt) {
          const m = mean(t), v = t.values;
          for (let i = 0; i < v.length; i += 3) for (let j = 0; j < 3; j++) v[i + j] += m0[j] - m[j];
        }
      }
    }
    const L = await addIndexLods(tpl, S.lods, { error: 0.6 });
    console.log(`PROBE beast ${kind} tam giác ${L.tris.map(Math.round).join(" / ")}`);
    const clip = (pre) => g.animations.find((c) => c.name.includes(pre)) ?? g.animations[0];
    return { kind, spec: S, tpl, L, clip, animations: g.animations, create: (o) => makeBeast(kind, S, tpl, L, clip, o) };
  })();
  cache.set(kind, p);
  p.catch(() => cache.delete(kind));
  return p;
}

const AXV = { F: new THREE.Vector3(0, 0, 1), U: new THREE.Vector3(0, 1, 0), L: new THREE.Vector3(1, 0, 0) };
function makeBeast(kind, S, tpl, LT, clip, { length = 12 } = {}) {
  const model = cloneSkinned(tpl);
  const lods = LT.bind(model);
  const group = new THREE.Group(); group.name = "beast:" + kind;
  const body = new THREE.Group(); group.add(body);
  const holder = new THREE.Group(); body.add(holder); holder.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const bones = []; model.traverse((o) => { if (o.isBone) bones.push(o); });
  const bone = (pre) => bones.find((b) => b.name.startsWith(pre));
  const acts = {};
  for (const [pose, [pre, ts = 1]] of Object.entries(S.clips)) {
    const c = clip(pre); if (!acts[c.name]) acts[c.name] = mixer.clipAction(c);
  }
  const actOf = (pose) => acts[clip(S.clips[pose]?.[0] ?? "").name];
  const tsOf = (pose) => S.clips[pose]?.[1] ?? 1;
  // ---- đo hướng + cỡ ở dáng đậu ----
  let cur = null, curAct = null;
  function playPose(pose, fade = 0.35) {
    const a = actOf(pose); if (!a) return;
    a.setEffectiveTimeScale(tsOf(pose));
    if (a === curAct) return;
    a.reset().play();
    if (curAct) curAct.crossFadeTo(a, fade, false);
    curAct = a;
  }
  playPose("perch", 0); mixer.update(0.01);
  model.updateMatrixWorld(true);
  const hp = bone(S.head).getWorldPosition(new THREE.Vector3()), tp = bone(S.tail).getWorldPosition(new THREE.Vector3());
  const yawOff = Math.atan2(hp.x - tp.x, hp.z - tp.z);
  model.rotation.y = -yawOff;                                            // đầu hướng +Z của thân
  model.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (const b of bones) box.expandByPoint(b.getWorldPosition(v));
  const ext = box.max.z - box.min.z, cz = (box.max.z + box.min.z) / 2, cx = (box.max.x + box.min.x) / 2;
  const base = { minY: box.min.y, cx, cz, ext };
  const self = {
    kind, group, body, model, spec: S, bank: 0, pitch: 0, length, lods, mixer,
    get span() { return self.length; },
    get current() { return cur; },
    seatMeshes: [],
    pose(name) { if (S.clips[name] && name !== cur) { cur = name; playPose(name); } },
    hit() { hitT = 1; },
    setLength(m) { self.length = m; const k = m / base.ext; holder.scale.setScalar(k); holder.position.set(-base.cx * k, -base.minY * k, -base.cz * k); },
    mouth(out = new THREE.Vector3()) { return (bone(S.head) ?? model).getWorldPosition(out); },
    update, dispose() { mixer.stopAllAction(); group.removeFromParent(); },
  };
  model.traverse((o) => { if (o.isSkinnedMesh) self.seatMeshes.push(o); });
  self.setLength(length);
  // ---- vỗ cánh bằng xương: xoay quanh trục thân (F: hướng đầu, L: sang trái) trong khung của xương cha ----
  const flap = S.flap ? S.flap.bones.map(([pre, side, k]) => ({ b: bone(pre), side, k })).filter((x) => x.b) : [];
  flap.sort((a, b) => depth(a.b) - depth(b.b));
  let ph = 0, hitT = 0, fw = 0;
  const qa = new THREE.Quaternion(), qp = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
  function update(dt, camPos) {
    for (const f of flap) if (f.q0) f.b.quaternion.copy(f.q0);          // trả góc gốc (động tác không ghi xương này thì góc cũ còn đó -> khỏi cộng dồn)
    mixer.update(dt);
    for (const f of flap) (f.q0 ??= new THREE.Quaternion()).copy(f.b.quaternion);
    body.rotation.set(self.pitch, 0, self.bank, "YXZ");
    if (flap.length) {
      const want = S.flapBy?.[cur] ?? 1;
      fw += (want - fw) * Math.min(1, dt * 3);
      ph += dt * S.flap.rate * (0.6 + 0.4 * Math.max(fw, 0.3)) * (cur === "takeoff" ? 1.4 : 1);
      if (fw > 0.01) {
        group.updateMatrixWorld(true);
        body.getWorldQuaternion(qb);
        const s = Math.sin(ph * Math.PI * 2);
        for (const f of flap) {
          ax.copy(AXV[S.flap.axis ?? "F"]).applyQuaternion(qb);
          const ang = s * S.flap.amp * f.k * fw * (S.flap.axis === "L" ? 1 : f.side);
          f.b.parent.getWorldQuaternion(qp);
          qa.setFromAxisAngle(ax, ang);
          // local' = Wp⁻¹ · Q · Wp · local
          f.b.quaternion.premultiply(qp).premultiply(qa).premultiply(qp.invert());
          f.b.updateMatrixWorld(true);
        }
      }
    }
    if (hitT > 0) { hitT = Math.max(0, hitT - dt * 4); body.rotation.z += Math.sin(hitT * 20) * 0.05 * hitT; }
    if (camPos) { group.getWorldPosition(v); lods.update(camPos, v, [20 + self.length * 2.5, 60 + self.length * 7]); }
  }
  return self;
}
const depth = (b) => { let d = 0; for (let x = b; x; x = x.parent) d++; return d; };
