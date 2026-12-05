// Thư viện động vật. Gọi: makeAnimal("dog") -> group con vật.
// Đơn vị mét, đầu con vật hướng +x, đứng trên mặt đất y = 0.
// Mỗi con có:
//   userData.en / userData.vi  - tên tiếng Anh / tiếng Việt (để bấm vào thì đọc tên)
//   userData.update(dt, t)     - gọi mỗi khung hình: vẫy đuôi, gật đầu, mổ thóc, nhảy...
import { THREE, paint, box, rbox, cyl, sphere, cone, mergeTree } from "./core.js";

export const mat = (c) => paint(c, { rough: 0.8, metal: 0 });
export const BLACK = mat(0x111111), WHITE = mat(0xffffff), PINK = mat(0xf4a6b8);

// ---------- Bộ phận dùng chung ----------

// Khối bầu dục (thân, đầu, mõm...): bán kính theo 3 trục
export function ell(rx, ry, rz, material, x = 0, y = 0, z = 0) {
  const m = sphere(1, material, x, y, z, 14);
  m.scale.set(rx, ry, rz);
  return m;
}

// Đôi mắt (lòng trắng + con ngươi) nhìn về phía +x
export function eyes(parent, x, y, spread, r = 0.03) {
  [-1, 1].forEach((s) => {
    parent.add(sphere(r, WHITE, x, y, s * spread, 8));
    parent.add(sphere(r * 0.6, BLACK, x + r * 0.55, y, s * spread, 8));
  });
}

// 4 chân: mỗi chân là 1 group xoay ở hông (để sau này làm bước đi). hoof: màu móng/bàn chân
export function legs4(parent, { fx, bx, half, top, len, r, color, hoof }) {
  const out = [];
  [fx, bx].forEach((x) => [-1, 1].forEach((s) => {
    const g = new THREE.Group();
    g.position.set(x, top, s * half);
    g.add(cyl(r, len, mat(color), 0, -len / 2, 0, { seg: 8 }));
    if (hoof) g.add(cyl(r * 1.1, 0.06, mat(hoof), 0, -len + 0.03, 0, { seg: 8 }));
    parent.add(g);
    out.push(g);
  }));
  return out;
}

// Ống cong mềm đi qua các điểm [x, y, z] (đuôi, cổ...)
export function tube(points, r, material) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, r, 6, false), material);
  m.castShadow = true;
  return m;
}

// Nhóm có thể chuyển động (đầu, đuôi, tai...): xoay quanh điểm (x, y, z)
export function joint(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// ---------- 10 con vật ----------

// 1. Chó: tai cụp, mõm dài, đuôi vẫy nhanh
function dog(rand) {
  const g = new THREE.Group(), fur = mat(0xc68642), dark = mat(0x8d5524);
  g.add(ell(0.42, 0.2, 0.19, fur, 0, 0.5, 0));
  legs4(g, { fx: 0.26, bx: -0.26, half: 0.11, top: 0.42, len: 0.4, r: 0.045, color: 0xc68642, hoof: 0x8d5524 });
  const head = joint(g, 0.42, 0.66, 0);
  head.add(sphere(0.16, fur, 0, 0, 0, 12));
  head.add(ell(0.11, 0.07, 0.08, mat(0xe0b080), 0.15, -0.05, 0));
  head.add(sphere(0.03, BLACK, 0.26, -0.03, 0, 8));
  eyes(head, 0.12, 0.05, 0.07);
  [-1, 1].forEach((s) => { const e = ell(0.05, 0.11, 0.03, dark, -0.02, -0.02, s * 0.15); e.rotation.x = s * 0.3; head.add(e); });
  const tail = joint(g, -0.4, 0.58, 0);
  const t = cyl(0.025, 0.3, fur, 0, 0.15, 0, { seg: 6 });
  tail.add(t);
  tail.rotation.z = 0.7;
  return { g, update: (dt, tm) => { tail.rotation.x = Math.sin(tm * 12) * 0.5; head.rotation.z = Math.sin(tm * 1.5) * 0.08; } };
}

// 2. Mèo: tai nhọn, đuôi dài cong, ngoe nguẩy chậm
function cat(rand) {
  const g = new THREE.Group(), fur = mat(0xf4a261), stripe = mat(0xd9822b);
  g.add(ell(0.28, 0.13, 0.12, fur, 0, 0.3, 0));
  [-0.1, 0, 0.1].forEach((x) => g.add(ell(0.02, 0.1, 0.122, stripe, x, 0.33, 0)));
  legs4(g, { fx: 0.17, bx: -0.17, half: 0.07, top: 0.26, len: 0.26, r: 0.038, color: 0xf4a261, hoof: 0xffffff });
  const head = joint(g, 0.3, 0.44, 0);
  head.add(sphere(0.11, fur, 0, 0, 0, 12));
  head.add(ell(0.05, 0.04, 0.06, mat(0xfff1e0), 0.08, -0.03, 0));
  head.add(sphere(0.015, PINK, 0.12, -0.01, 0, 6));
  eyes(head, 0.08, 0.03, 0.05, 0.025);
  [-1, 1].forEach((s) => { const e = cone(0.04, 0.08, fur, 0, 0.1, s * 0.06, 6); e.rotation.x = s * 0.25; head.add(e); });
  const tail = joint(g, -0.26, 0.32, 0);
  tail.add(tube([[0, 0, 0], [-0.1, 0.06, 0], [-0.16, 0.2, 0], [-0.12, 0.34, 0], [-0.04, 0.4, 0]], 0.022, fur));
  return { g, update: (dt, tm) => { tail.rotation.x = Math.sin(tm * 2) * 0.35; head.rotation.y = Math.sin(tm * 0.7) * 0.25; } };
}

// 3. Gà: mào đỏ, mỏ vàng, đuôi đen; cúi đầu mổ thóc
function chicken(rand) {
  const g = new THREE.Group(), body = mat(0xf8f4e3);
  g.add(ell(0.17, 0.15, 0.13, body, 0, 0.32, 0));
  [-1, 1].forEach((s) => g.add(ell(0.12, 0.08, 0.02, mat(0xe9e2cc), -0.01, 0.33, s * 0.13)));   // cánh
  [-1, 1].forEach((s) => {
    g.add(cyl(0.012, 0.18, mat(0xf4a300), 0.02, 0.09, s * 0.05, { seg: 5 }));
    g.add(box(0.08, 0.01, 0.04, mat(0xf4a300), 0.05, 0.005, s * 0.05));
  });
  const tail = joint(g, -0.15, 0.38, 0);
  for (let i = 0; i < 4; i++) { const f = ell(0.03, 0.11, 0.015, mat(0x263238), -0.03, 0.08, (i - 1.5) * 0.03); f.rotation.z = 0.5; tail.add(f); }
  const head = joint(g, 0.12, 0.45, 0);
  head.add(sphere(0.075, body, 0.03, 0.03, 0, 10));
  head.add(cone(0.025, 0.06, mat(0xf4a300), 0.12, 0.02, 0, 6).rotateZ(-Math.PI / 2));
  for (let i = 0; i < 3; i++) head.add(sphere(0.022, mat(0xe63946), 0.0 + i * 0.03, 0.1 + (i === 1 ? 0.01 : 0), 0, 6));   // mào
  head.add(ell(0.015, 0.03, 0.01, mat(0xe63946), 0.08, -0.03, 0));                                       // yếm
  eyes(head, 0.07, 0.05, 0.045, 0.015);
  return {
    g, update: (dt, tm) => {
      const peck = Math.max(0, Math.sin(tm * 2.2)) ** 6;   // thỉnh thoảng cúi xuống mổ
      head.rotation.z = -peck * 1.1;
      tail.rotation.z = Math.sin(tm * 3) * 0.08;
    },
  };
}

// 4. Vịt: đầu xanh, mỏ dẹt cam, đi lạch bạch
function duck(rand) {
  const g = new THREE.Group(), body = mat(0xd7ccc8);
  const bodyG = joint(g, 0, 0, 0);
  bodyG.add(ell(0.2, 0.11, 0.12, body, 0, 0.2, 0));
  bodyG.add(ell(0.06, 0.04, 0.08, mat(0x5d4037), -0.18, 0.25, 0).rotateZ(0.6));
  [-1, 1].forEach((s) => bodyG.add(ell(0.13, 0.06, 0.02, mat(0x8d6e63), -0.02, 0.22, s * 0.115)));
  [-1, 1].forEach((s) => g.add(box(0.07, 0.01, 0.05, mat(0xff8f00), 0.03, 0.005, s * 0.05)));
  [-1, 1].forEach((s) => g.add(cyl(0.012, 0.1, mat(0xff8f00), 0.02, 0.05, s * 0.05, { seg: 5 })));
  const head = joint(bodyG, 0.16, 0.33, 0);
  head.add(cyl(0.04, 0.12, body, 0, -0.04, 0, { seg: 8 }));
  head.add(sphere(0.07, mat(0x2e7d32), 0.02, 0.04, 0, 10));
  head.add(box(0.09, 0.02, 0.06, mat(0xff8f00), 0.1, 0.02, 0));
  eyes(head, 0.06, 0.06, 0.045, 0.014);
  return { g, update: (dt, tm) => { bodyG.rotation.x = Math.sin(tm * 6) * 0.08; head.rotation.z = Math.sin(tm * 2) * 0.1; } };
}

// 5. Heo: hồng, mõm tròn có 2 lỗ mũi, đuôi xoắn
function pig(rand) {
  const g = new THREE.Group(), skin = mat(0xf4a6b8), dark = mat(0xe57f97);
  g.add(ell(0.45, 0.28, 0.27, skin, 0, 0.48, 0));
  legs4(g, { fx: 0.26, bx: -0.26, half: 0.15, top: 0.3, len: 0.28, r: 0.06, color: 0xf4a6b8, hoof: 0x8d6e63 });
  const head = joint(g, 0.42, 0.55, 0);
  head.add(sphere(0.2, skin, 0, 0, 0, 12));
  head.add(cyl(0.08, 0.1, dark, 0.2, -0.03, 0, { axis: "x", seg: 12 }));
  [-1, 1].forEach((s) => head.add(sphere(0.018, mat(0x6d2b3d), 0.25, -0.03, s * 0.03, 6)));
  eyes(head, 0.15, 0.08, 0.09, 0.025);
  [-1, 1].forEach((s) => { const e = cone(0.07, 0.12, dark, 0.02, 0.17, s * 0.11, 4); e.rotation.set(s * 0.4, 0, -0.5); head.add(e); });
  const tail = joint(g, -0.45, 0.55, 0);
  const curl = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 16, Math.PI * 1.6), dark);
  curl.position.x = -0.04;
  tail.add(curl);
  return { g, update: (dt, tm) => { tail.rotation.x = Math.sin(tm * 8) * 0.6; head.rotation.y = Math.sin(tm * 0.9) * 0.15; } };
}

// 6. Bò sữa: trắng đốm đen, sừng nhỏ, bầu vú hồng, đuôi có chùm lông
function cow(rand) {
  const g = new THREE.Group(), white = mat(0xf5f5f5);
  g.add(rbox(1.3, 0.62, 0.58, white, 0, 1.05, 0, 0.22));
  for (let i = 0; i < 7; i++) {                      // đốm đen trên lưng và hông
    const s = ell(0.12 + rand() * 0.1, 0.09 + rand() * 0.06, 0.02, BLACK, -0.45 + rand() * 0.9, 0.9 + rand() * 0.35, (i % 2 ? 1 : -1) * 0.292);
    g.add(s);
  }
  g.add(ell(0.12, 0.07, 0.1, PINK, -0.3, 0.72, 0));
  legs4(g, { fx: 0.48, bx: -0.48, half: 0.2, top: 0.8, len: 0.78, r: 0.07, color: 0xf5f5f5, hoof: 0x3e2723 });
  const head = joint(g, 0.72, 1.25, 0);
  head.add(rbox(0.36, 0.34, 0.3, white, 0.08, -0.02, 0, 0.1));
  head.add(rbox(0.14, 0.18, 0.28, PINK, 0.27, -0.1, 0, 0.06));
  [-1, 1].forEach((s) => head.add(sphere(0.02, mat(0x6d2b3d), 0.34, -0.08, s * 0.06, 6)));
  eyes(head, 0.2, 0.06, 0.13, 0.03);
  [-1, 1].forEach((s) => {
    const horn = cone(0.03, 0.14, mat(0xe0d6c2), 0.0, 0.2, s * 0.12, 6);
    horn.rotation.x = s * 0.5;
    head.add(horn);
    head.add(ell(0.06, 0.03, 0.09, white, -0.02, 0.07, s * 0.2));
  });
  const tail = joint(g, -0.65, 1.2, 0);
  tail.add(cyl(0.02, 0.6, white, 0, -0.3, 0, { seg: 6 }));
  tail.add(ell(0.04, 0.08, 0.04, BLACK, 0, -0.62, 0));
  return { g, update: (dt, tm) => { tail.rotation.x = Math.sin(tm * 2.5) * 0.35; head.rotation.z = -0.15 + Math.sin(tm * 0.8) * 0.12; } };
}

// 7. Trâu: xám đen, sừng cong to
function buffalo(rand) {
  const g = new THREE.Group(), skin = mat(0x4a4e52);
  g.add(rbox(1.45, 0.72, 0.68, skin, 0, 1.05, 0, 0.25));
  legs4(g, { fx: 0.52, bx: -0.52, half: 0.24, top: 0.8, len: 0.78, r: 0.08, color: 0x4a4e52, hoof: 0x212121 });
  const head = joint(g, 0.78, 1.15, 0);
  head.add(rbox(0.42, 0.36, 0.34, skin, 0.1, -0.05, 0, 0.12));
  head.add(rbox(0.12, 0.2, 0.3, mat(0x2f3235), 0.32, -0.12, 0, 0.06));
  eyes(head, 0.22, 0.05, 0.15, 0.028);
  // Sừng hình lưỡi liềm: nửa vòng tròn chữ U ngang qua đỉnh đầu, 2 đầu sừng cong vểnh lên
  const horn = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 28, Math.PI), mat(0xb0a99f));
  horn.rotation.set(0, Math.PI / 2, Math.PI);
  horn.position.set(-0.02, 0.5, 0);
  horn.scale.set(1, 1.1, 1);
  horn.castShadow = true;
  head.add(horn);
  const tail = joint(g, -0.72, 1.2, 0);
  tail.add(cyl(0.02, 0.6, skin, 0, -0.3, 0, { seg: 6 }));
  tail.add(ell(0.04, 0.08, 0.04, BLACK, 0, -0.62, 0));
  return { g, update: (dt, tm) => { tail.rotation.x = Math.sin(tm * 2) * 0.3; head.rotation.z = -0.2 + Math.sin(tm * 0.6) * 0.1; } };
}

// 8. Ngựa: chân dài, cổ cao, bờm và đuôi đen
function horse(rand) {
  const g = new THREE.Group(), coat = mat(0x8b5a2b), hair = mat(0x2b1a10);
  g.add(ell(0.68, 0.3, 0.26, coat, 0, 1.3, 0));
  legs4(g, { fx: 0.45, bx: -0.45, half: 0.15, top: 1.15, len: 1.1, r: 0.065, color: 0x8b5a2b, hoof: 0x2b1a10 });
  const neck = joint(g, 0.55, 1.45, 0);
  const n = cyl(0.13, 0.65, coat, 0, 0.28, 0, { seg: 10, rTop: 0.1 });
  neck.add(n);
  neck.rotation.z = -0.55;
  for (let i = 0; i < 5; i++) neck.add(box(0.06, 0.12, 0.05, hair, -0.1, 0.1 + i * 0.12, 0));   // bờm
  const head = joint(neck, 0, 0.62, 0);
  const skull = joint(head, 0, 0, 0);
  skull.rotation.z = -1.0;                         // đầu cúi chéo xuống phía trước
  skull.add(rbox(0.32, 0.26, 0.22, coat, 0.1, 0, 0, 0.1));
  skull.add(rbox(0.32, 0.2, 0.18, coat, 0.36, -0.02, 0, 0.08));
  skull.add(rbox(0.1, 0.18, 0.17, mat(0x5d3a1a), 0.52, -0.02, 0, 0.06));
  [-1, 1].forEach((s) => skull.add(sphere(0.022, BLACK, 0.57, 0.03, s * 0.05, 6)));
  eyes(skull, 0.12, 0.08, 0.11, 0.028);
  [-1, 1].forEach((s) => head.add(cone(0.035, 0.12, coat, -0.02, 0.15, s * 0.06, 6)));
  const tail = joint(g, -0.66, 1.4, 0);
  const tl = ell(0.06, 0.38, 0.05, hair, -0.06, -0.33, 0);
  tl.rotation.z = -0.25;
  tail.add(tl);
  return { g, update: (dt, tm) => { tail.rotation.x = Math.sin(tm * 1.8) * 0.3; neck.rotation.z = -0.55 + Math.sin(tm * 0.9) * 0.08; } };
}

// 9. Cừu: lông xoăn trắng bông (nhiều cục tròn), mặt và chân màu tối
function sheep(rand) {
  const g = new THREE.Group(), wool = mat(0xf5f3ee), face = mat(0x3e3a36);
  const fluff = joint(g, 0, 0.62, 0);
  fluff.add(ell(0.38, 0.24, 0.24, wool, 0, 0, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    fluff.add(sphere(0.13 + rand() * 0.04, wool, Math.cos(a) * 0.3, 0.05 + rand() * 0.12, Math.sin(a) * 0.18, 8));
  }
  legs4(g, { fx: 0.2, bx: -0.2, half: 0.11, top: 0.45, len: 0.45, r: 0.035, color: 0x3e3a36, hoof: 0x111111 });
  const head = joint(g, 0.4, 0.72, 0);
  head.add(ell(0.13, 0.1, 0.09, face, 0.05, 0, 0));
  head.add(sphere(0.09, wool, -0.02, 0.07, 0, 8));
  eyes(head, 0.12, 0.03, 0.06, 0.02);
  [-1, 1].forEach((s) => { const e = ell(0.03, 0.07, 0.02, face, 0, 0, s * 0.11); e.rotation.x = s * 1.1; head.add(e); });
  return { g, update: (dt, tm) => { fluff.scale.setScalar(1 + Math.sin(tm * 2) * 0.015); head.rotation.z = -0.1 + Math.sin(tm * 1.1) * 0.12; } };
}

// 10. Thỏ: tai dài, đuôi bông tròn, thỉnh thoảng nhảy lên
function rabbit(rand) {
  const g = new THREE.Group(), fur = mat(0xeeeeee), inner = PINK;
  const hop = joint(g, 0, 0, 0);
  hop.add(ell(0.17, 0.14, 0.13, fur, 0, 0.16, 0));
  hop.add(ell(0.1, 0.06, 0.06, fur, -0.05, 0.05, 0.08), ell(0.1, 0.06, 0.06, fur, -0.05, 0.05, -0.08));   // chân sau
  hop.add(sphere(0.05, WHITE, -0.17, 0.2, 0, 8));                                                          // đuôi bông
  const head = joint(hop, 0.15, 0.28, 0);
  head.add(sphere(0.095, fur, 0, 0, 0, 12));
  head.add(sphere(0.015, PINK, 0.095, -0.01, 0, 6));
  eyes(head, 0.07, 0.03, 0.05, 0.018);
  const ears = [-1, 1].map((s) => {
    const e = joint(head, -0.01, 0.07, s * 0.035);
    e.add(ell(0.03, 0.12, 0.015, fur, 0, 0.11, 0), ell(0.018, 0.09, 0.016, inner, 0.005, 0.11, 0));
    e.rotation.x = s * 0.2;
    return e;
  });
  return {
    g, update: (dt, tm) => {
      const p = (tm * 0.8) % 2;                       // nhảy 1 lần mỗi 2,5 giây
      hop.position.y = p < 0.4 ? Math.sin((p / 0.4) * Math.PI) * 0.12 : 0;
      ears.forEach((e, i) => { e.rotation.z = Math.sin(tm * 3 + i) * 0.15; });
    },
  };
}

// ---------- Danh sách + hàm gọi chung ----------

export const ANIMALS = {
  dog:     { vi: "Con chó",  en: "Dog",     make: dog },
  cat:     { vi: "Con mèo",  en: "Cat",     make: cat },
  chicken: { vi: "Con gà",   en: "Chicken", make: chicken },
  duck:    { vi: "Con vịt",  en: "Duck",    make: duck },
  pig:     { vi: "Con heo",  en: "Pig",     make: pig },
  cow:     { vi: "Con bò",   en: "Cow",     make: cow },
  buffalo: { vi: "Con trâu", en: "Buffalo", make: buffalo },
  horse:   { vi: "Con ngựa", en: "Horse",   make: horse },
  sheep:   { vi: "Con cừu",  en: "Sheep",   make: sheep },
  rabbit:  { vi: "Con thỏ",  en: "Rabbit",  make: rabbit },
};

// Tạo con vật theo tên. seed khác nhau thì động tác lệch nhịp nhau (không con nào giống hệt con nào)
export function makeAnimal(type, { size = 1, seed = 1, age = "adult", sex = "m" } = {}) {   // age / sex: thú hoang (wildlife.js ageSpec)
  const a = ANIMALS[type];
  if (!a) throw new Error(`Chưa có con vật: ${type}`);
  let s = seed % 2147483647 || 1;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const { g, update, gait } = a.make(rand, { age, sex });
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // Gộp mảnh cho nhẹ: thân + từng bộ phận cử động (đầu, đuôi, chân...) gộp riêng, bộ phận vẫn cử động được
  g.traverse((o) => { if (o.isGroup && o !== g) o.userData.static = true; });
  mergeTree(g);
  g.scale.setScalar(size * (a.ageScale?.({ age, sex }) ?? 1));
  const offset = rand() * 10;
  // move: 0 = đứng yên, 1 = đang đi (bộ điều khiển đi lang thang đặt giá trị này); gait: cách bước chân (thú hoang)
  g.userData = { kind: "animal", type, en: a.en, vi: a.vi, gait, move: 0, phase: 0, age, sex, impostorKey: `${type}:${age}:${sex}` };   // impostorKey: mức rất xa (lod.js)
  g.userData.update = (dt, t) => update(dt, t + offset, g.userData);
  return g;
}

// Cho tất cả con vật trong root cử động: gọi mỗi khung hình
export function updateAnimals(root, dt, t) {
  root.traverse((o) => { if (o.userData.kind === "animal") o.userData.update(dt, t); });
}
