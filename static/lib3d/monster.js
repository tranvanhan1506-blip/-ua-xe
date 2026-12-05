// QUÁI VẬT / NHÂN VẬT TẢI VỀ (Desktop/ảnh -> tools/quai_glb.py -> static/models/quai/<tên>_lod0/1/2.glb)
//   Mixamo (warrok, maw, skeleton, alien, mutant, zombiegirl): cùng bộ xương "mixamorig" với lính Paladin -> MƯỢN ĐỘNG TÁC Paladin
//     (Idle Walk Run Slash Stab Lunge Impact Death Block) theo tên xương; chỉ giữ dịch chuyển của xương Hips, co theo tỉ lệ chiều cao hông
//   Sketchfab (treeman, dragonbaby - khung xương riêng): dùng động tác đi kèm file + xoay / nhún bằng tay lúc đánh, trúng đòn, chết
//   THÚ Sketchfab (BEASTS: voi, gấu, nai - rig "named"): file đã có động tác đặt tên chuẩn (tools/quai_glb.py tham số dong_tac:
//     Idle Walk Trot Run Slash Stab Impact Death Eat Roar Lie). Xương gốc trôi về trước (root motion) bị khoá lại tại chỗ,
//     quãng trôi dùng để ĐO tốc độ bước thật (L.speed) -> chân không trượt khi đi / chạy (beastUnit)
//   import { loadMonsters, BEASTS } ...; await loadMonsters(["bear"]); beastUnit({ name: "bear", camera })
//   import { loadMonsters, monsterUnit, MONSTERS } from "./lib3d/monster.js";
//   await loadMonsters(["warrok", "alien"]);                 // 1 lần (mỗi loài 3 GLB + bộ động tác Paladin dùng chung)
//   const m = createMonster("warrok", { height: 2.8 });      // { group, play(name), once(name) -> giây, hit(), die(), update(dt, camPos) }
//   const root = monsterUnit({ name: "warrok", camera, scale }) -> units.add(root, { kind: "person", ... })   (userData như pigUnit / Paladin)
// 3 mức theo khoảng cách (feedback: gần / xa / rất xa): ~12k / 3k / 900 tam giác dùng CHUNG 1 bộ xương (1 bộ trộn động tác / con);
//   mức xa cập nhật xương cách 2 khung, rất xa cách 4 khung, ngoài tầm nhìn (> hideAt m) thì ẩn.
import { THREE } from "./core.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { createTreemanAnim } from "./treeman_anim.js";
// 2026-11-20: quái Mixamo mượn thêm ĐỘNG TÁC KIẾM CỦA ARISSA (cùng bộ xương mixamorig): NhayChem nhảy vồ, GiangThe nhảy đập, ChemNgang vả xoáy,
//   GongSuc gồng / vận, RaLenh gào / hô, LaoChem lao húc -> onSkill(loại chiêu) chọn động tác hợp (SKILL_CLIP) · Người cây: động tác code (treeman_anim.js)
//   Sửa hướng mặt: mô hình nhìn +Z, quân units.js đi theo +X -> monsterUnit xoay lưới 90° (trước đây quái đi ngang như cua)

// h: cao (m) · yaw: xoay lưới (rad) cho đầu hướng +x như units.js · rig: "mixamo" mượn động tác Paladin | "own" dùng động tác của file · speed: nhân tốc độ phát đi / chạy · yaw: xoay mặt về +Z
export const MONSTERS = {
  warrok:     { vi: "Warrok rừng sồi", h: 2.5, rig: "mixamo", icon: "👹", tint: null },
  maw:        { vi: "Maw canh ải", h: 3.1, rig: "mixamo", icon: "👺" },
  skeleton:   { vi: "Xác khô sương mù", h: 1.8, rig: "mixamo", icon: "💀" },
  alien:      { vi: "Dị thể sương mù", h: 2.3, rig: "mixamo", icon: "👽" },
  mutant:     { vi: "Đột biến bãi biển", h: 2.4, rig: "mixamo", icon: "🧟" },
  zombiegirl: { vi: "Xác sống làng cháy", h: 1.7, rig: "mixamo", icon: "🧟‍♀️" },
  treeman:    { vi: "Người cây cổ thụ", h: 4.4, rig: "own", icon: "🌳" },
  dragonbaby: { vi: "Rồng con", h: 1.3, rig: "own", icon: "🐉" },
};
// THÚ (static/models/thu/): h cao (m, tính cả sừng / đầu) · walk/trot/run: tốc độ (m/s) ứng với động tác khi file không có root motion
//   idles: động tác lúc đứng yên (xen kẽ ngẫu nhiên) · moves: động tác đánh · skill: chiêu
export const BEASTS = {
  elephant: { yaw: Math.PI / 2, vi: "Voi rừng", h: 3.1, rig: "named", dir: "static/models/thu/", icon: "🐘", walk: 1.4, run: 4.2, idles: ["Idle", "Idle", "Eat", "Roar"], moves: ["Slash", "Stab"], skill: "Roar" },
  bear:     { yaw: Math.PI / 2, vi: "Gấu nâu", h: 1.45, rig: "named", dir: "static/models/thu/", icon: "🐻", idles: ["Idle", "Eat", "Idle"], moves: ["Slash", "Stab"], skill: "Roar" },
  elk:      { yaw: Math.PI / 2, vi: "Nai sừng tấm", h: 2.3, rig: "named", dir: "static/models/thu/", icon: "🦌", idles: ["Idle", "Eat", "Eat"], moves: ["Slash"], skill: "Slash" },
};
const DEF = (n) => MONSTERS[n] ?? BEASTS[n];
const BASE = "static/models/quai/", PAL = "static/models/paladin/paladin_lod0.glb";
const KEEP = ["Idle", "Walk", "Run", "Slash", "Stab", "Lunge", "Impact", "Death", "Block"];
const ARI = "static/models/arissa_thu/arissa_lod0.glb", ARI_KEEP = ["NhayChem", "GiangThe", "ChemNgang", "GongSuc", "RaLenh", "LaoChem"];
const ONCE = new Set(["Slash", "Stab", "Lunge", "Impact", "Death", "Block", "Roar", ...ARI_KEEP]);
// loại chiêu (lairs.js / mskills.js) -> động tác quái Mixamo
export const SKILL_CLIP = { pounce: "NhayChem", leap: "GiangThe", slam: "GiangThe", spin: "ChemNgang", tail: "ChemNgang", roar: "RaLenh", call: "RaLenh", summon: "RaLenh",
  rally: "RaLenh", heal: "GongSuc", cloud: "GongSuc", eggs: "GongSuc", wave: "GongSuc", nova: "GongSuc", frenzy: "RaLenh", charge: "LaoChem", throw: "Slash", spit: "Stab",
  acid: "Stab", cleave: "Slash", shield: "Block", block: "Block", stealth: "Lunge", rain: "RaLenh", breath: "Stab" };
// Người cây (động tác code): loại chiêu -> động tác treeman_anim
const TREE_ACT = { slam: "slam", nova: "slam", leap: "slam", root: "root", line: "root", throw: "throw", seeds: "throw", rain: "throw", charge: "crouch", roar: "roar", summon: "roar", call: "roar", frenzy: "roar" };
const san = (n) => THREE.PropertyBinding.sanitizeNodeName(n);
const LIB = {}, PEND = {};
let bank = null;                                                  // động tác Paladin: { clips, hips }

async function loadBank(ld) {
  if (bank) return bank;
  bank = (async () => {
    const g = await ld.loadAsync(PAL);
    let hips = null; g.scene.traverse((o) => { if (!hips && o.isBone && o.name.endsWith("Hips")) hips = o.position.length(); });
    const out = { clips: g.animations.filter((c) => KEEP.includes(c.name)), hips, ari: [], ariHips: 1 };
    try {                                                         // động tác Arissa (lỗi tải thì quái chỉ có động tác Paladin)
      const a = await ld.loadAsync(ARI);
      a.scene.traverse((o) => { if (o.isBone && /Hips$/.test(o.name) && out.ariHips === 1) out.ariHips = o.position.length(); });
      out.ari = a.animations.filter((c) => ARI_KEEP.includes(c.name));
    } catch (e) { console.warn("Quái: không tải được động tác Arissa", e); }
    return out;
  })();
  return bank;
}
// đổi động tác Paladin sang xương của quái: bỏ rãnh xương không có, bỏ scale, dịch chuyển chỉ giữ Hips (co theo tỉ lệ hông)
const bkey = (n) => n.replace(/^mixamorig\d*:?/, "");
function retarget(clips, names, hipsName, k) {
  const byKey = new Map([...names].map((n) => [bkey(n), n]));     // tên xương khác tiền tố (mixamorig / mixamorig1 / mixamorig:) vẫn khớp
  return clips.map((c) => {
    const tr = [];
    for (const t of c.tracks) {
      const i = t.name.lastIndexOf("."), node0 = t.name.slice(0, i), prop = t.name.slice(i + 1), node = names.has(node0) ? node0 : byKey.get(bkey(node0));
      if (!node || prop === "scale") continue;
      if (prop === "position") {
        if (node !== hipsName) continue;
        const q = t.clone(); q.name = node + "." + prop; for (let i = 0; i < q.values.length; i++) q.values[i] *= k; tr.push(q);
      } else if (node !== node0) { const q = t.clone(); q.name = node + "." + prop; tr.push(q); } else tr.push(t);
    }
    return new THREE.AnimationClip(c.name, c.duration, tr);
  });
}

// mượn động tác Paladin + Arissa cho 1 cảnh có xương mixamorig bất kỳ (tướng thiếu Impact / Death...) -> [AnimationClip]
export async function borrowMixamoClips(scene) {
  const B = await loadBank(new GLTFLoader()), names = new Set(); let hipsName = null, hips = 1;
  scene.traverse((o) => { if (o.isBone) { names.add(o.name); if (!hipsName && o.name.endsWith("Hips")) { hipsName = o.name; hips = o.position.length(); } } });
  return [...retarget(B.clips, names, hipsName, hips / B.hips), ...retarget(B.ari, names, hipsName, hips / B.ariHips)];
}
export async function loadMonsters(names = Object.keys(MONSTERS)) {
  const ld = new GLTFLoader();
  await Promise.all(names.map((n) => (PEND[n] ??= loadOne(ld, n).then((x) => (LIB[n] = x)).catch((e) => { console.warn("Quái", n, "không tải được", e); return null; }))));
  return Object.fromEntries(names.map((n) => [n, LIB[n]]));
}
async function loadOne(ld, name) {
  const D = DEF(name);
  const gs = await Promise.all([0, 1, 2].map((i) => ld.loadAsync((D.dir ?? BASE) + `${name}_lod${i}.glb`)));
  const mats = new Map();
  gs[0].scene.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) { m.side = THREE.FrontSide; mats.set(m.name, m); } });
  const first = [...mats.values()][0];
  for (const g of gs.slice(1)) g.scene.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => mats.get(m.name) ?? first) : mats.get(o.material.name) ?? first; });
  // đo ở tư thế gốc: chiều cao, chân, tâm
  gs[0].scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gs[0].scene, true);
  let clips = gs[0].animations;
  if (D.rig === "mixamo") {
    const B = await loadBank(ld), names = new Set(); let hipsName = null, hips = 1;
    gs[0].scene.traverse((o) => { if (o.isBone) { names.add(o.name); if (!hipsName && o.name.endsWith("Hips")) { hipsName = o.name; hips = o.position.length(); } } });
    clips = [...retarget(B.clips, names, hipsName, hips / B.hips), ...retarget(B.ari, names, hipsName, hips / B.ariHips), ...clips.map((c) => { c.name = "Own"; return c; })];
  } else if (D.rig !== "named") clips = clips.map((c) => { c.name = "Own"; return c; });
  const speed = D.rig === "named" ? lockRoot(gs[0].scene, clips) : {};
  return { name, D, scenes: gs.map((g) => g.scene), clips: Object.fromEntries(clips.map((c) => [c.name, c])), speed, minY: box.min.y, h: box.max.y - box.min.y, c: box.getCenter(new THREE.Vector3()) };
}
// root motion: trong mỗi động tác, rãnh vị trí xương có quãng trôi ngang (khung đầu -> cuối) lớn nhất là xương gốc đang trôi
//   (xương khác chỉ đung đưa rồi về chỗ cũ) -> khoá x / z về khung đầu; trả { Walk: m/s trong toạ độ thế giới của file, ... }
//   (đo trước khi khoá) để phát động tác khớp tốc độ đi thật
function lockRoot(scene, clips) {
  const bone = new Map(); scene.traverse((o) => { if (o.isBone) bone.set(san(o.name), o); });
  const out = {};
  for (const c of clips) {
    let best = null, bd = 0;
    for (const t of c.tracks) {
      const [node, prop] = t.name.split(".");
      if (prop !== "position" || !bone.has(node)) continue;
      const v = t.values, n = v.length / 3, ws = bone.get(node).parent.getWorldScale(new THREE.Vector3()).x;
      const d = Math.hypot(v[(n - 1) * 3] - v[0], v[(n - 1) * 3 + 2] - v[2]) * ws;
      if (d > bd) { bd = d; best = t; }
    }
    if (!best || bd < 0.05) continue;
    if (c.duration > 0) out[c.name] = bd / c.duration;
    const v = best.values, n = v.length / 3;
    for (let i = 0; i < n; i++) { v[i * 3] = v[0]; v[i * 3 + 2] = v[2]; }
  }
  return out;
}

// ---------- 1 con ----------
// lod1 / lod2: lưới riêng nhưng gắn vào bộ xương của lod0 (theo tên xương) -> 1 bộ trộn động tác cho cả 3 mức
function bindTo(srcScene, skelOf) {
  const out = [];
  srcScene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const bones = o.skeleton.bones.map((b) => skelOf.get(b.name));
    if (bones.some((b) => !b)) return;
    const m = new THREE.SkinnedMesh(o.geometry, o.material);
    m.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix);
    m.frustumCulled = false;
    out.push([m, o]);
  });
  return out;
}
export function createMonster(name, { height, near = 16, far = 45, hideAt = 260, tint = null, glow = null } = {}) {
  const L = LIB[name];
  if (!L) return null;
  const D = L.D; height ??= D.h;
  const group = new THREE.Group(), body = new THREE.Group(), k = height / L.h; group.name = "quái " + name;
  group.add(body);
  const pivot = new THREE.Group(); body.add(pivot);
  pivot.scale.setScalar(k); pivot.position.set(-L.c.x * k, -L.minY * k, -L.c.z * k);
  if (D.yaw) { pivot.rotation.y = D.yaw; pivot.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), D.yaw); }   // thú Sketchfab đầu hướng +Z -> xoay về +x (units.js)
  const root = cloneSkinned(L.scenes[0]); pivot.add(root);
  const skel = new Map(); root.traverse((o) => { if (o.isBone) skel.set(o.name, o); });
  const lv = [[]];
  root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; lv[0].push(o); } });
  for (const i of [1, 2]) {
    lv[i] = bindTo(L.scenes[i], skel).map(([m, src]) => {
      const par = src.parent?.name ? root.getObjectByName(src.parent.name) ?? root : root;
      m.position.copy(src.position); m.quaternion.copy(src.quaternion); m.scale.copy(src.scale);
      m.castShadow = i === 1; m.visible = false; par.add(m); return m;
    });
  }
  if (tint) {                                                    // nhuộm màu (biến thể tinh anh / trùm): 1 bộ vật liệu / màu dùng chung
    const T = (L.tinted ??= new Map()), key = tint + ":" + glow, map = T.get(key) ?? new Map(); T.set(key, map);   // glow: phát sáng nhẹ (quái tinh anh)
    const tm = (m) => { if (!map.has(m.name)) { const c = m.clone(); c.color.setHex(tint); if (glow && c.emissive) { c.emissive.setHex(glow); c.emissiveIntensity = 0.55; } map.set(m.name, c); } return map.get(m.name); };
    for (const m of lv.flat()) m.material = Array.isArray(m.material) ? m.material.map(tm) : tm(m.material);
  }
  const mixer = new THREE.AnimationMixer(root), acts = {};
  for (const [n, c] of Object.entries(L.clips)) { const a = mixer.clipAction(c); if (ONCE.has(n)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } acts[n] = a; }
  const own = D.rig === "own";
  let cur = null, once = null, onceT = 0, level = 0, frame = 0, acc = 0, dead = false, hitW = 0, lunge = 0;
  const _v = new THREE.Vector3(), t0 = Math.random() * 3;
  const fadeTo = (n, f = 0.25) => {
    const a = acts[n]; if (!a) return;
    a.reset().setEffectiveWeight(1).play();
    const prev = once ?? cur;
    if (prev && acts[prev] && prev !== n) acts[prev].crossFadeTo(a, f, false); else if (!prev) a.time = t0 % a.getClip().duration;
  };
  // tên động tác nền: Idle / Walk / Run (rig riêng: cùng 1 động tác "Own", phát nhanh / chậm)
  const self = {
    group, body, name, height,
    get level() { return level; }, get alive() { return !dead; },
    play(n, { speed = 1 } = {}) {
      if (own) { if (!cur) { fadeTo("Own"); cur = "Own"; } acts.Own.timeScale = n === "Idle" ? 0.45 : n === "Run" ? 1.5 * speed : speed; return; }
      if (!acts[n] || n === cur) { if (acts[n]) acts[n].timeScale = speed; return; }
      if (!once) fadeTo(n);
      cur = n; acts[n].timeScale = speed;
    },
    once(n, { speed = 1 } = {}) {                             // đánh / trúng đòn: chạy 1 lần rồi về động tác nền -> trả số giây
      if (dead) return 0;
      if (own) { lunge = 1; return 0.7; }
      const a = acts[n]; if (!a) return 0;
      a.timeScale = speed; fadeTo(n, 0.12); once = n; onceT = a.getClip().duration / speed;
      return onceT;
    },
    hit() { if (dead) return; hitW = 1; },
    has: (n) => !!acts[n],
    die() {
      if (dead) return; dead = true;
      if (!own && acts.Death) { fadeTo("Death", 0.15); once = "Death"; onceT = Infinity; }
    },
    revive() {                                                // sống lại (xác khô): đứng dậy về động tác nền
      if (!dead) return; dead = false; mixer.timeScale = 1; body.rotation.x = 0; body.position.z = 0;
      if (once && acts[once]) acts[once].stop(); once = null; const c = cur; cur = null; if (c) self.play(c); else self.play("Idle");
    },
    update(dt, cam) {
      frame++;
      const d = cam ? group.getWorldPosition(_v).distanceTo(cam) : 0;
      const nl = d < near ? 0 : d < far ? 1 : 2;
      if (nl !== level) { for (const m of lv[level]) m.visible = false; for (const m of lv[nl]) m.visible = true; level = nl; }
      group.visible = d < hideAt;
      if (once && (onceT -= dt) <= 0 && !dead) { const a = acts[once]; once = null; if (cur) { const b = acts[cur]; b.reset().play(); a.crossFadeTo(b, 0.25, false); } }
      // rig riêng: vồ tới (nghiêng + nhún), giật khi trúng đòn, ngã nghiêng khi chết
      hitW = Math.max(0, hitW - dt * 3.5);
      if (own) {
        lunge = Math.max(0, lunge - dt * 1.6);
        const s = Math.sin(lunge * Math.PI);
        body.rotation.x = dead ? Math.min(1.45, body.rotation.x + dt * 2.2) : s * 0.32 - hitW * 0.18;
        body.position.z = dead ? 0 : s * 0.25 * height;
        if (dead) mixer.timeScale = Math.max(0, mixer.timeScale - dt);
      } else if (D.yaw) body.rotation.z = Math.sin(hitW * Math.PI) * (once === "Impact" ? 0 : 0.08);   // thú (đầu +x): ngẩng giật
      else body.rotation.x = -Math.sin(hitW * Math.PI) * (once === "Impact" ? 0 : 0.12);
      acc += dt;
      if (!group.visible) return;
      if (level === 0 || frame % (level === 1 ? 2 : 4) === 0) { mixer.update(acc); acc = 0; }
    },
    dispose() { mixer.stopAllAction(); group.removeFromParent(); },
  };
  self.play("Idle");
  return self;
}

// ---------- Quái / thú làm quân (units.js / combat.js / lairs.js) ----------
//   const root = monsterUnit({ name: "warrok", camera, scale }) -> userData: setPose, update, onAttack, onHit, onDie, onSkill (như pigUnit)
//   moves: động tác đánh xoay vòng (Mixamo: Slash / Stab / Lunge) · runAt: m/s bắt đầu chạy
//   THÚ (BEASTS, rig "named"): beastUnit({ name: "bear", camera, scale }) - chọn Walk / Trot / Run theo tốc độ thật, tốc độ phát = v / tốc độ bước
//     của động tác (đo từ root motion, hoặc walk / run trong BEASTS) -> chân bám đất; đứng yên thì xen kẽ D.idles (gặm cỏ, gầm...)
export function monsterUnit({ name, camera, scale = 1, moves, skillMove, runAt = 3.1, walkRef = 1.6, runRef = 4.2, tint = null } = {}) {
  const D = DEF(name), L = LIB[name];
  const m = createMonster(name, { height: D.h * scale, tint });
  if (!m) return null;
  moves ??= D.moves ?? ["Slash", "Stab"]; skillMove ??= D.skill ?? "Lunge";
  const named = D.rig === "named", k = (D.h * scale) / L.h;
  // tốc độ bước (m/s) của từng động tác đi ở cỡ con này
  const ref = (c, def) => (L.speed[c] > 0.05 ? L.speed[c] * k : def * scale);
  const G = named ? [["Walk", ref("Walk", D.walk ?? 1.4)], ...(L.clips.Trot ? [["Trot", ref("Trot", D.trot ?? 3)]] : []), ["Run", ref("Run", D.run ?? 5)]] : null;
  const root = new THREE.Group(); root.name = "monster:" + name; root.add(m.group);
  if (!D.yaw) m.group.rotation.y = Math.PI / 2;                   // mô hình nhìn +Z -> quân units.js nhìn +X
  const TA = name === "treeman" ? createTreemanAnim(m, { height: m.height }) : null;   // Người cây: động tác bằng code
  const last = new THREE.Vector3(), now = new THREE.Vector3();
  let first = true, v = 0, lock = 0, dead = false, n = 0, idle = "Idle", idleT = 2 + Math.random() * 6;
  const ud = root.userData;
  Object.assign(ud, {
    monster: m, kind: "monster", legLen: 0.9 * scale, poseName: "stand", arms: null, gaits: G,
    weapon: { kind: "claw", hand: 1, vi: "Vuốt", icon: "🩸", ready() {} },
    setPose(s) { ud.poseName = s; },
    onAttack() { if (dead) return; if (TA) { TA.act("swipe"); lock = 1; return; } lock = m.once(moves[n++ % moves.length], { speed: 1.25 }) * 0.8; },
    onHit() { if (!dead) { m.hit(); if (TA) { if (lock <= 0) TA.act("flinch"); return; } if (lock <= 0 && Math.random() < 0.3) lock = m.once("Impact", { speed: 1.4 }) * 0.7; } },
    onDie() { dead = true; if (TA) { TA.act(null); TA.hold("dead"); } else m.die(); },
    onRevive() { dead = false; lock = 0; if (TA) TA.hold(null); else m.revive(); },
    // chiêu: type = loại chiêu -> động tác hợp (Mixamo: SKILL_CLIP, Người cây: TREE_ACT); trả số giây động tác (mskills.js canh lúc chiêu nổ)
    onSkill(type, { speed = 1.1 } = {}) {
      if (dead) return 0;
      if (TA) { const a = TREE_ACT[type]; if (type === "heal") { TA.hold("heal"); setTimeout(() => TA.hold(null), 2000); return (lock = 2); } TA.act(a ?? "roar"); return (lock = a === "slam" || a === "throw" ? 1.9 : a === "crouch" ? 0.85 : 1.4); }
      const c = (SKILL_CLIP[type] && m.has?.(SKILL_CLIP[type])) ? SKILL_CLIP[type] : skillMove;
      lock = m.once(c, { speed }) * 0.9; return lock;
    },
    hideBody(v) { m.group.visible = !v; },
    update(dt) {
      root.getWorldPosition(now);
      if (first) { last.copy(now); first = false; }
      const d = Math.hypot(now.x - last.x, now.z - last.z); last.copy(now);
      v += ((dt > 0 ? d / dt : 0) - v) * Math.min(1, dt * 8);
      if (!dead && (lock -= dt) <= 0) {
        if (named) {
          if (v > 0.25) {
            // dáng có tốc độ bước gần v nhất (so theo tỉ lệ), phát nhanh / chậm cho khớp -> chân không trượt
            let g = G[0], bd = Infinity; for (const x of G) { const e = Math.abs(Math.log(v / x[1])); if (e < bd) { bd = e; g = x; } }
            m.play(g[0], { speed: THREE.MathUtils.clamp(v / g[1], 0.5, 2) }); idleT = 1 + Math.random() * 3;
          } else {
            if ((idleT -= dt) <= 0) { const ids = D.idles ?? ["Idle"]; idle = ids[Math.floor(Math.random() * ids.length)]; idleT = 5 + Math.random() * 9; }
            if (idle === "Roar") { lock = m.once("Roar"); idle = "Idle"; } else m.play(L.clips[idle] ? idle : "Idle");
          }
        } else if (TA) { TA.move(v); m.play(v > 0.3 ? "Walk" : "Idle"); }
        else if (v > runAt) m.play("Run", { speed: THREE.MathUtils.clamp(v / runRef / scale, 0.7, 1.6) });
        else if (v > 0.3) m.play("Walk", { speed: THREE.MathUtils.clamp(v / walkRef / scale, 0.6, 2.1) });
        else m.play("Idle");
      }
      m.update(dt, camera.position);
      if (TA && m.group.visible !== false) TA.update(dt);
    },
  });
  return root;
}
export const beastUnit = monsterUnit;
