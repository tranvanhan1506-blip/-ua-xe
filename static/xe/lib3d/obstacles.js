// Chướng ngại vật chặn đường ("trạm câu hỏi"): thú hoang đứng giữa đường, đàn vịt qua đường, cây đổ, đá lở, rào sửa đường.
//   const obs = createObstacles({ scene, road, every: 450, spread: 0.5, avoid: [s1, s2, ...], seed });   (khoảng cách = every ± every*spread/2)
//   obs.list -> [{ id, s, x, z, type, title, en, vi, cleared }]   (en / vi: câu đọc to bằng tiếng Anh / tiếng Việt)   (vị trí cố định theo seed: mở lại trang vẫn ở đúng chỗ cũ)
//   obs.near(x, z, r)  -> chướng ngại vật chưa dọn gần (x, z) nhất trong bán kính r, hoặc null
//   obs.clear(o)       -> chạy hiệu ứng dọn đường (thú đi vào rừng, cây / đá lăn ra lề...)
//   obs.markCleared(ids) -> dọn sẵn (không hiệu ứng), dùng khi khôi phục tiến độ đã lưu
//   obs.update(dt, t, xeX, xeZ) -> gọi mỗi khung hình;  obs.extend(s) -> đặt thêm trạm tới quãng đường s (đường nối dài)
//   zoneOf(s) -> tên vùng (forest, desert, mud, mountain...) để chọn thú hợp vùng
// Mỗi loại là 1 hàm vẽ trong OBSTACLES: make(rand, W) trả { group, title, emoji, leave(k: 0..1) }.
// Toạ độ trong group: trục x dọc theo đường (chiều xe chạy), trục z là bề ngang (+z = lề phải), gốc ở tim đường.
import { THREE, box, cyl, cone, sign } from "../../lib3d/core.js";
import { makeAnimal } from "../../lib3d/animals.js";
import { WILDLIFE } from "../../lib3d/wildlife.js";
import { yawOf } from "./player.js";
import { createMonster, BEASTS } from "../../lib3d/monster.js";

// THÚ TẢI VỀ (monster.js, có xương + động tác thật): gọi await loadMonsters(["bear", "elk", "elephant"]) trước createObstacles({ glb: [...] })
const GLB_EN = { bear: "bear", elk: "moose", elephant: "elephant" };
const camV = new THREE.Vector3();
function glbAnimal(type) {
  const m = createMonster(type, { near: 30, far: 90, hideAt: 600 });
  if (!m) return null;
  const a = m.group;
  a.userData.glb = m;
  a.userData.update = (dt) => { m.play(a.userData.move ? "Walk" : "Idle"); m.update(dt, camV); };
  return a;
}

const mat = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });
const shadow = (g) => { g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g; };
const ease = (k) => k * k * (3 - 2 * k);

// ---------- Thú hoang đứng chắn giữa đường; dọn = đi thong thả vào lề ----------
function animalBlock(rand, W, { types }) {
  const type = types[Math.floor(rand() * types.length)];
  const ga = BEASTS[type] ? glbAnimal(type) : null, B = ga && BEASTS[type];   // (chưa nạp thú tải về -> thú vẽ sẵn cùng tên)
  const info = B ? { emoji: B.icon, vi: B.vi, en: GLB_EN[type] ?? type } : WILDLIFE[type];
  const g = new THREE.Group();
  const a = ga || makeAnimal(type, { seed: 1 + Math.floor(rand() * 1000) });
  const side = rand() < 0.5 ? 1 : -1;
  a.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;             // quay ngang đường, đầu hướng về lề sẽ đi tới
  a.position.set((rand() - 0.5) * 2, 0, -side * 0.8);
  g.add(a);
  const z0 = a.position.z;
  return {
    group: g, emoji: info.emoji, animals: [a],
    title: `${info.emoji} ${info.vi} đang đứng giữa đường!`,
    en: `Stop! ${/^[aeiou]/i.test(info.en) ? "An" : "A"} ${info.en.toLowerCase()} is on the road.`, vi: `${info.vi} đang đứng giữa đường!`,
    leave(k) { a.userData.move = k < 1 ? 1 : 0; a.position.z = z0 + side * k * (W / 2 + 10); },
  };
}

// ---------- Vịt mẹ dắt đàn vịt con qua đường ----------
function ducks(rand, W) {
  const g = new THREE.Group(), list = [];
  const side = rand() < 0.5 ? 1 : -1;
  for (let i = 0; i < 6; i++) {
    const d = makeAnimal("duck", { seed: 7 + i, size: i ? 1.1 : 1.6 });
    d.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    d.position.set((rand() - 0.5) * 0.6, 0, -side * (i * 0.9 - 2));
    d.userData.z0 = d.position.z;
    g.add(d); list.push(d);
  }
  return {
    group: g, emoji: "🦆", animals: list,
    title: "🦆 Vịt mẹ dắt đàn vịt con qua đường!",
    en: "Stop! Ducks are crossing the road.", vi: "Vịt mẹ dắt đàn vịt con qua đường!",
    leave(k) { list.forEach((d) => { d.userData.move = k < 1 ? 1 : 0; d.position.z = d.userData.z0 + side * k * (W / 2 + 9); }); },
  };
}

// ---------- Cây đổ chắn ngang đường; dọn = kéo cây ra lề ----------
function fallenTree(rand, W) {
  const g = new THREE.Group(), tree = new THREE.Group();
  const len = W + 7, bark = mat(0x6d4c2a), dark = mat(0x4e342e), leaf = [mat(0x2d6a4f), mat(0x40916c), mat(0x52b788)];
  const trunk = cyl(0.42, len, bark, 0, 0.42, 0, { axis: "z", seg: 10, rTop: 0.3 });
  tree.add(trunk);
  // gốc cây bật rễ ở 1 đầu
  const root = cyl(1.1, 0.5, dark, 0, 0.9, -len / 2, { axis: "z", seg: 9 });
  tree.add(root);
  for (let i = 0; i < 6; i++) {
    const r = cyl(0.07, 1.2, dark, Math.cos(i) * 0.7, 0.9 + Math.sin(i) * 0.7, -len / 2 - 0.3, { seg: 4 });
    r.rotation.set(rand() * 2, 0, rand() * 2);
    tree.add(r);
  }
  // cành + tán lá ở đầu kia
  for (let i = 0; i < 7; i++) {
    const z = len / 2 - 1 - rand() * len * 0.45, x = (rand() - 0.5) * 2.2;
    const br = cyl(0.08, 2.2, bark, x * 0.5, 0.8, z, { seg: 5 });
    br.rotation.set(rand() - 0.5, 0, (x > 0 ? -1 : 1) * (0.6 + rand() * 0.6));
    tree.add(br);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1 + rand() * 0.9, 0), leaf[i % 3]);
    crown.position.set(x * 1.2, 0.9 + rand() * 1.2, z + 0.5);
    tree.add(crown);
  }
  tree.rotation.y = (rand() - 0.5) * 0.3;
  g.add(tree);
  return {
    group: g, emoji: "🌳",
    title: "🌳 Cây đổ chắn ngang đường!",
    en: "Stop! A tree fell on the road.", vi: "Cây đổ chắn ngang đường!",
    leave(k) { tree.position.z = ease(k) * (W + 8); },                       // kéo thân cây ra lề
  };
}

// ---------- Đá lở trên đường đèo; dọn = đá lăn xuống lề ----------
function rockSlide(rand, W) {
  const g = new THREE.Group(), rocks = [];
  const grey = [mat(0x8d8a86), mat(0x9e9a94), mat(0x6f6a66)];
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x9c8462));
  mound.scale.set(3.2, 0.7, W / 2 + 1);
  g.add(mound);
  for (let i = 0; i < 11; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + rand() * 0.9, 0), grey[i % 3]);
    r.position.set((rand() - 0.5) * 5, 0.4 + rand() * 0.6, (rand() - 0.5) * (W + 1));
    r.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    r.userData.p0 = r.position.clone();
    rocks.push(r); g.add(r);
  }
  return {
    group: g, emoji: "⛰️",
    title: "⛰️ Đá lở chắn đường!",
    en: "Stop! Rocks are on the road.", vi: "Đá lở chắn đường!",
    leave(k) {
      const e = ease(k);
      mound.scale.y = 0.7 * (1 - e) + 0.001;
      rocks.forEach((r, i) => { r.position.z = r.userData.p0.z + e * (W + 4 + i * 0.5) * (i % 2 ? 1 : -1); r.position.y = r.userData.p0.y - e * 1.5; r.rotation.x += 0.05 * (1 - e); });
    },
  };
}

// ---------- Rào chắn sửa đường + cọc giao thông; dọn = rào kéo sang lề ----------
function roadWork(rand, W) {
  const g = new THREE.Group(), orange = mat(0xff7b00, 0.6), white = mat(0xf8f9fa, 0.5);
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Group();
    c.add(box(0.5, 0.06, 0.5, mat(0x222222), 0, 0.03, 0));
    c.add(cone(0.24, 0.8, orange, 0, 0.45, 0, 10));
    c.add(cyl(0.17, 0.12, white, 0, 0.5, 0, { seg: 10, rTop: 0.13 }));
    c.position.set(-3, 0, (i / 5 - 0.5) * (W - 1));
    parts.push(c); g.add(c);
  }
  const bar = new THREE.Group();
  [-1, 1].forEach((s) => { bar.add(box(0.12, 1.1, 0.12, mat(0x444444), 0, 0.55, s * (W / 2 - 1))); bar.add(box(0.8, 0.06, 0.4, mat(0x444444), 0, 0.03, s * (W / 2 - 1))); });
  const board = sign("ĐƯỜNG ĐANG SỬA", W - 1.5, 0.7, { bg: "#ff7b00", color: "#fff", font: "bold 64px Segoe UI, sans-serif" });
  board.position.set(0.07, 1.05, 0); board.rotation.y = -Math.PI / 2;
  const back = board.clone(); back.position.x = -0.07; back.rotation.y = Math.PI / 2;
  bar.add(board, back);
  g.add(bar);
  parts.push(bar);
  parts.forEach((p) => (p.userData.z0 = p.position.z));
  return {
    group: g, emoji: "🚧",
    title: "🚧 Đường đang sửa, có rào chắn!",
    en: "Stop! Road work ahead.", vi: "Đường đang sửa, có rào chắn!",
    leave(k) { const e = ease(k); parts.forEach((p, i) => { p.position.z = p.userData.z0 + e * (W / 2 + 3 + i * 0.3) * (i % 2 ? 1 : -1); }); },
  };
}

// ---------- Cổng trại tiếp tế (chế độ tận thế): tường tôn + bao cát 2 bên, 2 tháp canh, cổng sắt; dọn = 2 cánh cổng trượt ra 2 bên ----------
function campGate(rand, W) {
  const g = new THREE.Group(), tin = mat(0x6d6a63, 0.7), rust = mat(0x7a4026, 0.8), sand = mat(0x8f7d5c, 1), wood = mat(0x5c4128, 0.9), dark = mat(0x2b2b2b, 0.6);
  // tường 2 bên đường (ngoài lòng đường) + tháp canh
  [-1, 1].forEach((sd) => {
    const z0 = sd * (W / 2 + 0.6);
    for (let i = 0; i < 5; i++) { const p = box(0.12, 2.4 + (i % 2) * 0.3, 1.9, i % 2 ? rust : tin, 0, 1.25, z0 + sd * i * 1.85); p.rotation.x = (rand() - 0.5) * 0.08; g.add(p); }
    for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 5), sand); b.scale.set(0.42, 0.32, 0.75); b.position.set(-0.6, 0.16 + r * 0.29, z0 + sd * (0.4 + j * 0.68 + (r % 2) * 0.3)); g.add(b); }
    const t = new THREE.Group();
    [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].forEach(([x, z]) => t.add(box(0.16, 4.6, 0.16, wood, x, 2.3, z)));
    t.add(box(2.2, 0.14, 2.2, wood, 0, 3.6, 0));
    t.add(box(2.2, 0.9, 0.08, tin, 0, 4.1, 1.08), box(2.2, 0.9, 0.08, tin, 0, 4.1, -1.08), box(0.08, 0.9, 2.2, tin, -1.08, 4.1, 0));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 0.9, 4), rust); roof.rotation.y = Math.PI / 4; roof.position.y = 5.1; t.add(roof);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc070, emissiveIntensity: 2.5 })); lamp.position.set(-1.0, 4.7, 0); t.add(lamp);
    t.position.set(0.6, 0, sd * (W / 2 + 3.4)); g.add(t);
  });
  // 2 cánh cổng (khung sắt + tôn + thanh chéo), biển "TRẠI TIẾP TẾ" trên xà ngang
  const leaves = [-1, 1].map((sd) => {
    const L = new THREE.Group(), w = W / 2;
    L.add(box(0.16, 2.8, w, tin, 0, 1.45, sd * w / 2));
    L.add(box(0.22, 0.16, w, dark, 0, 2.85, sd * w / 2), box(0.22, 0.16, w, dark, 0, 0.12, sd * w / 2));
    const d = box(0.2, 0.14, Math.hypot(w, 2.6), dark, 0.03, 1.45, sd * w / 2); d.rotation.x = sd * Math.atan2(2.6, w); L.add(d);
    L.add(box(0.2, 2.8, 0.14, dark, 0, 1.45, sd * (w - 0.07)), box(0.2, 2.8, 0.14, dark, 0, 1.45, sd * 0.07));
    g.add(L); L.userData.sd = sd; return L;
  });
  [-1, 1].forEach((sd) => g.add(box(0.3, 4.4, 0.3, dark, 0, 2.2, sd * (W / 2 + 0.25))));
  g.add(box(0.3, 0.3, W + 0.8, dark, 0, 4.3, 0));
  const board = sign("🏕️ TRẠI TIẾP TẾ", Math.min(W, 6), 0.9, { bg: "#7a2e1a", color: "#ffe8a3", font: "bold 60px Segoe UI Emoji, Segoe UI, sans-serif", glow: 0.25 });
  board.position.set(-0.17, 3.7, 0); board.rotation.y = -Math.PI / 2; g.add(board);
  return {
    group: g, emoji: "🏕️",
    title: "🏕️ Trại tiếp tế! Trả lời câu hỏi để mở cổng trại",
    en: "Supply camp! Answer the questions to open the gate.", vi: "Trại tiếp tế! Trả lời câu hỏi để mở cổng trại.",
    leave(k) { const e = ease(k); leaves.forEach((L) => { L.position.z = L.userData.sd * e * (W / 2 + 0.4); }); },
    keep: true,                                                               // dọn xong vẫn giữ tường + tháp (chỉ cổng mở)
  };
}

export const OBSTACLES = {
  camp: { vi: "Cổng trại tiếp tế", make: campGate },
  animal: { vi: "Thú hoang", make: animalBlock },
  ducks: { vi: "Đàn vịt", make: ducks },
  tree: { vi: "Cây đổ", make: fallenTree },
  rocks: { vi: "Đá lở", make: rockSlide },
  work: { vi: "Rào sửa đường", make: roadWork },
};

// Thú hợp với từng vùng: rừng / núi, ven hồ - sông, đồng cỏ
const FOREST = ["bear", "wolf", "fox", "deer", "boar", "monkey", "panda", "tiger", "leopard"];
const WATER = ["hippo", "crocodile", "elephant", "rhino"];
const DESERT = ["camel", "ostrich", "kangaroo"];
const PLAIN = ["zebra", "giraffe", "antelope", "kangaroo", "camel", "ostrich", "lion", "elephant", "rhino"];

// only: chỉ dùng 1 loại (vd "camp" cho chế độ tận thế) · boardText: chữ trên biển báo trước 150 m
export function createObstacles({ scene, road, land, every = 450, spread = 0.5, start = 250, avoid = [], avoidGap = 80, seed = 3, zoneOf = null, glb = [], only = null, boardText = "❓ TRẠM CÂU HỎI" }) {
  const has = (n) => glb.includes(n);
  const G = (list, add) => { const g = add.filter(has); return g.length ? g : list; };   // có thú tải về: chỉ dùng thú tải về hợp vùng
  const GF = G(FOREST, ["bear", "elk"]), GW = G(WATER, ["elephant"]), GP = G(PLAIN, ["elephant", "elk"]);
  let s0 = seed;
  const rand = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  const list = [];
  let id = 0, next = start;
  // Đặt thêm trạm câu hỏi tới quãng đường "upto" (đường nối dài: gọi lại khi đường dài thêm)
  function extend(upto = road.length - 60) {
    while (next < Math.min(upto, road.length - 60)) {
      const s = next;
      const p = road.at(s), W = (p.halfW ?? road.width / 2) * 2;
      // sát giao lộ / trên cầu: dời lên trước 150 m rồi thử lại (không bỏ hẳn trạm)
      if (avoid.some((a) => Math.abs(a - s) < avoidGap) || land.isWater(p.x, p.z)) { next += 150; continue; }
      next += every * (1 - spread / 2 + rand() * spread);
      const zone = zoneOf ? zoneOf(s) : null;
      const nearWater = zone === "mud" || [-40, 40].some((k) => land.isWater(p.x + p.dir[1] * k, p.z - p.dir[0] * k));
      const r = rand(), high = zone ? zone === "mountain" : p.y > 25;
      const type = high ? (r < 0.45 ? "rocks" : r < 0.75 ? "animal" : r < 0.9 ? "tree" : "work")
        : zone === "desert" ? (r < 0.6 ? "animal" : r < 0.8 ? "work" : "rocks")
        : r < 0.45 ? "animal" : r < 0.6 ? "tree" : r < 0.72 ? "ducks" : r < 0.86 ? "work" : "rocks";
      const forest = zone ? zone === "forest" : land.solidsNear(p.x, p.z, 25).length > 6;
      const types = nearWater ? GW : zone === "desert" ? DESERT : forest || high ? GF : GP;
      const made = OBSTACLES[only || type].make(rand, W, { types });
      const g = shadow(made.group);
      g.position.set(p.x, p.y + 0.12, p.z);
      g.rotation.y = yawOf(p.dir[0], p.dir[1]);
      scene.add(g);
      // biển vàng "Trạm câu hỏi" bên phải đường, trước trạm 150 m
      const sp = road.at(Math.max(0, s - 150)), board = new THREE.Group();
      board.add(box(0.14, 2.6, 0.14, mat(0x495057), 0, 1.3, 0));
      const plate = sign(boardText, 2.6, 1.3, { bg: "#ffc107", color: "#3d2b00", font: "bold 60px Segoe UI Emoji, Segoe UI, sans-serif", glow: 0.35 });
      plate.position.set(-0.08, 3, 0); plate.rotation.y = -Math.PI / 2;            // mặt biển quay về phía xe tới
      board.add(plate, box(0.06, 1.4, 2.7, mat(0x343a40), 0, 3, 0));
      board.position.set(sp.x, sp.y, sp.z); board.rotation.y = yawOf(sp.dir[0], sp.dir[1]);
      board.children.forEach((c) => (c.position.z += (sp.halfW ?? road.width / 2) + 2.5));   // lề phải (+z)
      scene.add(shadow(board));
      list.push({ id: id++, s, x: p.x, z: p.z, type: only || type, board, title: made.title, en: made.en, vi: made.vi, emoji: made.emoji, cleared: false, made, k: 0, leaving: false });
    }
  }
  extend();

  function near(x, z, r) {
    let best = null, bd = r;
    for (const o of list) {
      if (o.cleared) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  function clear(o) { o.cleared = true; o.leaving = true; if (o.board) o.board.visible = false; }
  function markCleared(ids) {
    list.forEach((o) => { if (ids.includes(o.id)) { o.cleared = true; if (o.made.keep) o.made.leave(1); else o.made.group.visible = false; if (o.board) o.board.visible = false; } });
  }
  // cx, cz: vị trí xe - thú ở xa (ngoài tầm nhìn) thì không cần cử động
  function update(dt, t, cx = 0, cz = 0, cam = null) {
    if (cam) camV.copy(cam); else camV.set(cx, 2, cz);
    for (const o of list) {
      if (!o.made.group.visible || Math.abs(o.x - cx) + Math.abs(o.z - cz) > 500) continue;
      if (o.leaving) {
        o.k = Math.min(1, o.k + dt / 3);
        o.made.leave(o.k);
        if (o.k >= 1) { o.leaving = false; if (!o.made.keep) o.made.group.visible = false; }
      }
      (o.made.animals || []).forEach((a) => a.userData.update(dt, t));
    }
  }
  return { list, near, clear, markCleared, update, extend };
}
