// Thư viện cây cối, hoa, cỏ, đá. Gọi: makePlant("palm"), makePlant("flowers", { seed: 3 }), makeRock()...
// 10 loại cây trong PLANTS. Gốc cây ở (0, 0, 0). Cùng seed thì cây giống hệt nhau mỗi lần tải trang.
import { THREE, paint, cyl, cone, sphere, box, MAT, mergeStatic } from "./core.js";

// Số giả ngẫu nhiên theo seed
export function rng(seed = 1) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const mat = (c) => paint(c, { rough: 0.9, metal: 0 });
const leafSide = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide });
const GREENS = [0x4caf50, 0x43a047, 0x66bb6a];

// Lá dài (lá dừa, lá chuối, lá tre...): dài len, rộng wid, mọc theo trục +x.
// bend: độ cong - đầu lá rủ xuống (0 = lá thẳng). Xoay group quanh z để lá vươn lên / rủ xuống.
function leafMesh(len, wid, material, bend = 0) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(len * 0.35, wid / 2, len, 0);
  s.quadraticCurveTo(len * 0.35, -wid / 2, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 12);
  geo.rotateX(-Math.PI / 2);              // nằm ngang
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {   // uốn cong: càng xa gốc càng rủ xuống; mép lá hơi cụp
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, -bend * x * x - Math.abs(z) * 0.4);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// ---------- 10 loại cây ----------

// 1. Cây tán tròn
function round(rand) {
  const g = new THREE.Group();
  g.add(cyl(0.22, 2.2, MAT.wood, 0, 1.1, 0, { seg: 8, rTop: 0.16 }));
  g.add(sphere(1.6, mat(GREENS[0]), 0, 3.2, 0, 10));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rand();
    g.add(sphere(0.9 + rand() * 0.3, mat(GREENS[(i + 1) % 3]), Math.cos(a) * 1.1, 2.8 + rand() * 0.8, Math.sin(a) * 1.1, 8));
  }
  return g;
}

// 2. Cây thông: 4 tầng nón
function pine() {
  const g = new THREE.Group();
  const c = [0x2e7d32, 0x1b5e20, 0x388e3c];
  g.add(cyl(0.18, 1.4, MAT.wood, 0, 0.7, 0, { seg: 8 }));
  for (let i = 0; i < 4; i++) g.add(cone(1.5 - i * 0.3, 1.6, mat(c[i % 3]), 0, 1.6 + i * 0.95, 0, 9));
  return g;
}

// 3. Cây bạch dương: thân trắng có vằn đen
function birch(rand) {
  const g = new THREE.Group();
  const c = [0x9ccc65, 0x8bc34a, 0xaed581];
  g.add(cyl(0.12, 3.2, mat(0xeeeeee), 0, 1.6, 0, { seg: 8 }));
  for (let i = 0; i < 4; i++) g.add(cyl(0.125, 0.12, MAT.black, 0, 0.6 + i * 0.7, 0, { seg: 8 }));
  for (let i = 0; i < 5; i++) g.add(sphere(0.7 + rand() * 0.3, mat(c[i % 3]), (rand() - 0.5) * 1.2, 3.4 + rand() * 1.2, (rand() - 0.5) * 1.2, 8));
  return g;
}

// 4. Bụi cây thấp
function bush(rand) {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) g.add(sphere(0.45 + rand() * 0.25, mat(GREENS[i % 3]), (i - 1.5) * 0.4, 0.45, (rand() - 0.5) * 0.5, 8));
  return g;
}

// 5. Cây dừa: thân cong nhiều đốt, lá xoè rủ xuống, chùm trái dừa
function palm(rand) {
  const g = new THREE.Group();
  const trunk = mat(0x8d6e63), ring = mat(0x6d4c41);
  let x = 0, y = 0;
  const lean = 0.08 + rand() * 0.08;
  for (let i = 0; i < 9; i++) {                       // thân: 9 đốt, nghiêng dần
    g.add(cyl(0.2 - i * 0.008, 0.62, trunk, x, y + 0.31, 0, { seg: 8 }));
    g.add(cyl(0.21 - i * 0.008, 0.06, ring, x, y + 0.6, 0, { seg: 8 }));
    y += 0.6; x += lean * i * 0.12;
  }
  const top = new THREE.Group();
  top.position.set(x, y, 0);
  g.add(top);
  const fr = leafSide(0x43a047);
  for (let i = 0; i < 9; i++) {                       // 9 tàu lá: vươn lên rồi rủ xuống
    const f = leafMesh(3.0, 1.0, fr, 0.22);
    f.rotation.y = (i / 9) * Math.PI * 2 + rand() * 0.3;
    f.rotation.z = 0.45 + rand() * 0.25;
    top.add(f);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    top.add(sphere(0.16, mat(0x6d4c2f), Math.cos(a) * 0.22, -0.2, Math.sin(a) * 0.22, 8));
  }
  g.userData.sway = 0.03;
  return g;
}

// 6. Cây hoa (kiểu anh đào / phượng): tán hồng nhiều chùm, cánh hoa rụng quanh gốc
function blossom(rand) {
  const g = new THREE.Group();
  const pinks = [0xf8bbd0, 0xf48fb1, 0xfce4ec];
  g.add(cyl(0.2, 1.8, mat(0x5d4037), 0, 0.9, 0, { seg: 8, rTop: 0.15 }));
  [-1, 1].forEach((s) => {                            // 2 cành chẻ
    const b = cyl(0.09, 1.3, mat(0x5d4037), s * 0.35, 2.2, 0, { seg: 6 });
    b.rotation.z = -s * 0.5;
    g.add(b);
  });
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2, r = rand() * 1.3;
    g.add(sphere(0.6 + rand() * 0.35, mat(pinks[i % 3]), Math.cos(a) * r, 2.6 + rand() * 1.0, Math.sin(a) * r, 8));
  }
  const petal = mat(0xf8bbd0);
  for (let i = 0; i < 18; i++) {                      // cánh hoa rụng
    const a = rand() * Math.PI * 2, r = 0.6 + rand() * 1.6;
    g.add(cyl(0.07, 0.01, petal, Math.cos(a) * r, 0.02, Math.sin(a) * r, { seg: 5 }));
  }
  return g;
}

// 7. Bụi tre: nhiều thân có đốt, ngọn hơi nghiêng, chùm lá ở ngọn
function bamboo(rand) {
  const g = new THREE.Group();
  const stem = mat(0x7cb342), node = mat(0x558b2f), lf = leafSide(0x689f38);
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2, r = rand() * 0.6;
    const h = 4 + rand() * 2.5;
    const s = new THREE.Group();
    s.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    s.rotation.set((rand() - 0.5) * 0.15, 0, (rand() - 0.5) * 0.15);
    s.add(cyl(0.06, h, stem, 0, h / 2, 0, { seg: 6 }));
    for (let y = 0.6; y < h; y += 0.6) s.add(cyl(0.07, 0.05, node, 0, y, 0, { seg: 6 }));
    for (let k = 0; k < 6; k++) {
      const l = leafMesh(0.8, 0.18, lf, 0.5);
      l.position.y = h - 0.6 + rand() * 0.6;
      l.rotation.y = rand() * Math.PI * 2;
      l.rotation.z = -0.4;
      s.add(l);
    }
    mergeStatic(s);
    g.add(s);
  }
  g.userData.sway = 0.025;
  return g;
}

// 8. Cây chuối: thân giả xanh nâu, lá to dài cong ra ngoài, có buồng chuối
function banana(rand) {
  const g = new THREE.Group();
  g.add(cyl(0.22, 2.0, mat(0x8a9a5b), 0, 1.0, 0, { seg: 10, rTop: 0.17 }));
  const lf = leafSide(0x7cb342);
  for (let i = 0; i < 7; i++) {
    const l = leafMesh(2.6, 0.9, lf, 0.2);
    l.position.y = 1.9;
    l.rotation.y = (i / 7) * Math.PI * 2 + rand() * 0.3;
    l.rotation.z = 0.9 + rand() * 0.3;               // lá vươn lên rồi cong ra
    g.add(l);
  }
  const bunch = new THREE.Group();                    // buồng chuối
  bunch.position.set(0.35, 1.6, 0);
  for (let i = 0; i < 12; i++) {
    const b = cyl(0.04, 0.28, mat(i % 3 ? 0x9ccc65 : 0xd4e157), Math.cos(i) * 0.13, -i * 0.04, Math.sin(i) * 0.13, { seg: 5 });
    b.rotation.z = 0.6;
    bunch.add(b);
  }
  bunch.add(cone(0.1, 0.3, mat(0x880e4f), 0, -0.6, 0, 6));   // bắp chuối
  g.add(bunch);
  g.userData.sway = 0.02;
  return g;
}

// 9. Khóm hoa nhiều màu: cuống xanh, mỗi bông có nhuỵ vàng và 5 cánh
function flowers(rand) {
  const g = new THREE.Group();
  const colors = [0xe63946, 0xf72585, 0xffd166, 0x9d4edd, 0xffffff, 0xff8c42];
  const stem = mat(0x2e7d32), center = mat(0xffb703);
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2, r = rand() * 0.75;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.35 + rand() * 0.4;
    g.add(cyl(0.015, h, stem, x, h / 2, z, { seg: 4 }));
    g.add(sphere(0.05, center, x, h, z, 6));
    const petal = mat(colors[Math.floor(rand() * colors.length)]);
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * Math.PI * 2;
      g.add(sphere(0.065, petal, x + Math.cos(b) * 0.09, h, z + Math.sin(b) * 0.09, 6));
    }
  }
  for (let i = 0; i < 6; i++) g.add(sphere(0.18, mat(GREENS[i % 3]), (rand() - 0.5) * 1.2, 0.08, (rand() - 0.5) * 1.2, 6));   // lá nền
  return g;
}

// 10. Bụi cỏ: nhiều lá cỏ mảnh vểnh ra các hướng
function grass(rand) {
  const g = new THREE.Group();
  const c = [0x7cb342, 0x8bc34a, 0x689f38];
  for (let i = 0; i < 24; i++) {
    const h = 0.5 + rand() * 0.5;
    const blade = cone(0.045, h, mat(c[i % 3]), 0, h / 2, 0, 4);
    const tilt = new THREE.Group();
    tilt.rotation.set((rand() - 0.5) * 0.9, rand() * Math.PI * 2, (rand() - 0.5) * 0.9);
    tilt.position.set((rand() - 0.5) * 0.45, 0, (rand() - 0.5) * 0.45);
    tilt.add(blade);
    g.add(tilt);
  }
  g.userData.sway = 0.06;
  return g;
}

// ---------- Danh sách cây + hàm gọi chung ----------

export const PLANTS = {
  round:   { vi: "Cây tán tròn",  en: "Tree",           make: round },
  pine:    { vi: "Cây thông",     en: "Pine tree",      make: pine },
  birch:   { vi: "Cây bạch dương", en: "Birch tree",    make: birch },
  bush:    { vi: "Bụi cây",       en: "Bush",           make: bush },
  palm:    { vi: "Cây dừa",       en: "Coconut palm",   make: palm },
  blossom: { vi: "Cây hoa",       en: "Blossom tree",   make: blossom },
  bamboo:  { vi: "Bụi tre",       en: "Bamboo",         make: bamboo },
  banana:  { vi: "Cây chuối",     en: "Banana tree",    make: banana },
  flowers: { vi: "Khóm hoa",      en: "Flowers",        make: flowers },
  grass:   { vi: "Bụi cỏ",        en: "Grass",          make: grass },
};

// Tạo cây theo tên. size: tỉ lệ (1 = cỡ chuẩn). Cây được gộp mesh cho nhẹ.
export function makePlant(type = "round", { size = 1, seed = 1 } = {}) {
  const p = PLANTS[type];
  if (!p) throw new Error(`Chưa có mẫu cây: ${type}`);
  const rand = rng(seed);
  const g = p.make(rand);
  mergeStatic(g);
  g.scale.setScalar(size * (0.9 + rand() * 0.2));
  g.rotation.y = rand() * Math.PI * 2;
  g.userData.plant = type;
  g.userData.kind = "plant";
  g.userData.en = p.en;                    // tên để bấm vào thì đọc
  g.userData.vi = p.vi;
  g.userData.phase = rand() * 10;
  return g;
}

// Tên cũ, vẫn dùng được
export const makeTree = (type = "round", opts) => makePlant(type, opts);
export const makeBush = (opts) => makePlant("bush", opts);

// Cây đung đưa trong gió: gọi mỗi khung hình với root chứa cây
export function swayPlants(root, t) {
  root.traverse((o) => {
    const a = o.userData.sway;
    if (a) o.rotation.z = Math.sin(t * 1.3 + o.userData.phase) * a;
  });
}

// Hòn đá
export function makeRock({ size = 1, seed = 1 } = {}) {
  const rand = rng(seed);
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), mat(0x9e9e9e));
  m.scale.set(size * (1 + rand() * 0.5), size * (0.6 + rand() * 0.3), size);
  m.position.y = 0.25 * size;
  m.rotation.y = rand() * 3;
  m.castShadow = m.receiveShadow = true;
  return m;
}

// Hàng cây dọc một đoạn thẳng từ (x1,z1) tới (x2,z2)
export function treeRow(x1, z1, x2, z2, count, { type = "round", seed = 1, size = 1 } = {}) {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const tree = makePlant(type, { seed: seed + i * 7, size });
    tree.position.set(x1 + (x2 - x1) * t, 0, z1 + (z2 - z1) * t);
    g.add(tree);
  }
  return g;
}
