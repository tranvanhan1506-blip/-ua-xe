// Thư viện nhà cửa. Gọi: makeBuilding("showroom"). Mặt tiền hướng về +z, tâm ở gốc toạ độ.
import { THREE, MAT, paint, glow, box, rbox, cyl, flat, sign, group, mergeStatic } from "../../lib3d/core.js";

// Cửa hàng xe: rộng 16m (x), sâu 12m (z), cao ~7m
function showroom({ name = "THẾ GIỚI XE", color = 0xe63946 } = {}) {
  const W = 16, D = 12, H = 6;
  const wall = paint(0xf1f3f5, { rough: 0.8, metal: 0 });
  const accent = paint(color, { rough: 0.5, metal: 0.1 });
  const g = new THREE.Group();

  // Nền, sàn bóng bên trong
  g.add(box(W + 0.6, 0.3, D + 0.6, MAT.concrete, 0, 0.15, 0));
  g.add(flat(W - 0.4, D - 0.4, paint(0xdee2e6, { rough: 0.15, metal: 0.3 }), 0, 0.31, 0));

  // Tường sau và 2 tường bên (nửa sau đặc, nửa trước kính)
  g.add(box(W, H, 0.3, wall, 0, 0.3 + H / 2, -D / 2 + 0.15));
  [-1, 1].forEach((s) => {
    g.add(box(0.3, H, D / 2, wall, s * (W / 2 - 0.15), 0.3 + H / 2, -D / 4));
    g.add(box(0.12, H, D / 2, MAT.glass, s * (W / 2 - 0.15), 0.3 + H / 2, D / 4));
  });

  // Mặt tiền kính + khung nhôm
  g.add(box(W, H, 0.12, MAT.glass, 0, 0.3 + H / 2, D / 2 - 0.1));
  for (let i = 0; i <= 8; i++) {
    g.add(box(0.12, H, 0.2, MAT.chrome, -W / 2 + i * (W / 8), 0.3 + H / 2, D / 2 - 0.05));
  }
  g.add(box(W, 0.15, 0.22, MAT.chrome, 0, 0.3 + H * 0.55, D / 2 - 0.05));
  // Cửa ra vào (2 cánh) + mái hiên
  g.add(box(3, 3, 0.16, paint(0x0b525b, { rough: 0.2, metal: 0.5 }), 0, 1.8, D / 2));
  g.add(box(0.06, 2.6, 0.2, MAT.chrome, 0, 1.6, D / 2 + 0.02));
  g.add(box(4.5, 0.2, 2, accent, 0, 3.5, D / 2 + 1));

  // Mái + viền màu
  g.add(rbox(W + 1.4, 0.6, D + 1.4, wall, 0, 0.3 + H + 0.3, 0, 0.15));
  g.add(box(W + 1.45, 0.3, D + 1.45, accent, 0, 0.3 + H + 0.15, 0));

  // Biển hiệu phát sáng trên mái
  g.add(box(10, 2, 0.3, MAT.dark, 0, H + 2.1, D / 2 - 0.3));
  const board = sign(name, 9.6, 1.7, { w: 1024, h: 180, bg: "#1d3557", color: "#ffd166", font: "bold 120px Segoe UI, sans-serif", glow: 0.6 });
  board.position.set(0, H + 2.1, D / 2 - 0.13);
  g.add(board);

  // Đèn trần bên trong
  for (let i = -1; i <= 1; i++) g.add(box(3, 0.08, 1, glow(0xfffbe6, 0.8), i * 5, H + 0.2, 0));

  // Bệ xoay trưng bày bên trong (xe thật sẽ đặt ở trang cửa hàng)
  [-4.5, 0, 4.5].forEach((x, i) => {
    g.add(cyl(1.8, 0.2, MAT.chrome, x, 0.4, -1, { seg: 32 }));
    g.add(rbox(3, 1.1, 1.5, paint([0x4361ee, 0xf77f00, 0x2a9d8f][i]), x, 1.1, -1, 0.35));
    g.add(rbox(1.7, 0.6, 1.3, MAT.glass, x + 0.2, 1.85, -1, 0.25));
  });

  // Cột cờ 2 bên
  [-1, 1].forEach((s) => {
    g.add(cyl(0.07, 8, MAT.chrome, s * (W / 2 + 1.5), 4, D / 2 + 1.5, { seg: 8 }));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.4), new THREE.MeshStandardMaterial({ color: s < 0 ? 0xffd166 : color, side: THREE.DoubleSide }));
    flag.position.set(s * (W / 2 + 1.5) + 0.6, 6.6, D / 2 + 1.5);
    flag.userData.wave = true;
    g.add(flag);
  });

  // Sân trước có vạch đỗ xe
  g.add(flat(W + 4, 5, MAT.asphalt, 0, 0.02, D / 2 + 2.8));
  for (let i = -3; i <= 3; i++) g.add(flat(0.12, 3.5, MAT.stripe, i * 2.6, 0.03, D / 2 + 3.2));

  Object.assign(g.userData, { kind: "showroom", en: "Car showroom", vi: "Cửa hàng xe" });
  return mergeStatic(g);
}

// Bên trong phòng trưng bày xe: sàn bóng kẻ ô, tường kính, đèn trần, cột, chậu cây và các bệ xoay.
// Trả về { group, spots }: spots[i] = { x, z, face, ring, table } - nơi đặt xe thứ i
export function showroomHall({ perRow = 5, gap = 14, rowZ = 8, tableR = 6, name = "THẾ GIỚI XE · SHOWROOM", plants = [] } = {}) {
  const g = new THREE.Group();
  const LX = perRow * gap + 8, LZ = rowZ * 2 + 18, H = 10;
  const noShadow = (m) => { m.castShadow = false; return m; };

  // Sàn bóng kẻ ô (vẽ bằng texture để nhẹ)
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#eef0f2";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#cfd4da";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(LX / 4, LZ / 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  g.add(flat(LX, LZ, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.12, metalness: 0.25 }), 0, 0, 0));

  // Tường: sau (có bảng tên), 2 bên, mặt trước bằng kính
  const wall = paint(0xf8f9fa, { rough: 0.8, metal: 0 });
  g.add(noShadow(box(LX, H, 0.4, wall, 0, H / 2, -LZ / 2)));
  [-1, 1].forEach((s) => g.add(noShadow(box(0.4, H, LZ, wall, s * LX / 2, H / 2, 0))));
  g.add(noShadow(box(LX, H - 3, 0.1, MAT.glass, 0, 3 + (H - 3) / 2, LZ / 2)));
  g.add(noShadow(box(LX, 3, 0.4, paint(0x1d3557), 0, 1.5, LZ / 2)));
  for (let x = -LX / 2; x <= LX / 2; x += 6) g.add(noShadow(box(0.2, H, 0.3, MAT.chrome, x, H / 2, LZ / 2)));
  g.add(noShadow(box(LX - 6, 2.2, 0.2, paint(0xe63946), 0, H - 2.4, -LZ / 2 + 0.3)));
  const banner = sign(name, LX - 7, 1.8, { w: 2048, h: 120, bg: "#e63946", color: "#ffffff", font: "bold 90px Segoe UI, sans-serif", glow: 0.3 });
  banner.position.set(0, H - 2.4, -LZ / 2 + 0.41);
  g.add(banner);

  // Trần + dải đèn
  g.add(noShadow(box(LX, 0.3, LZ, paint(0xdee2e6, { rough: 0.9, metal: 0 }), 0, H, 0)));
  for (let x = -LX / 2 + 6; x < LX / 2; x += 8) {
    [-rowZ, 0, rowZ].forEach((z) => g.add(noShadow(box(5, 0.1, 1.2, glow(0xfffbe6, 1.2), x, H - 0.2, z))));
  }
  // Cột
  for (let x = -LX / 2 + gap; x < LX / 2 - 1; x += gap * 2) {
    [-1, 1].forEach((s) => g.add(cyl(0.45, H, paint(0xced4da, { rough: 0.4, metal: 0.3 }), x - gap / 2, H / 2, s * (LZ / 2 - 2.5), { seg: 20 })));
  }

  // Bệ xoay: 2 hàng, hàng sau quay mặt ra, hàng trước quay mặt vào
  const spots = [];
  [-rowZ, rowZ].forEach((z) => {
    for (let i = 0; i < perRow; i++) {
      const x = (i - (perRow - 1) / 2) * gap;
      const table = new THREE.Group();
      table.position.set(x, 0, z);
      table.add(cyl(tableR, 0.3, paint(0x343a40, { rough: 0.25, metal: 0.6 }), 0, 0.15, 0, { seg: 64 }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(tableR, 0.07, 8, 96), glow(0x90e0ef, 0.4));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.3;
      table.add(ring);
      g.add(table);
      spots.push({ x, z, face: z < 0 ? 1 : -1, ring, table });
    }
  });

  // Chậu cây (truyền vào từ ngoài để thư viện nhà không phụ thuộc thư viện cây)
  plants.forEach((p, i) => {
    const x = (i % 2 ? 1 : -1) * (LX / 2 - 2.5), z = -LZ / 2 + 3 + Math.floor(i / 2) * (LZ - 6) / Math.max(1, Math.ceil(plants.length / 2) - 1);
    g.add(cyl(0.6, 0.9, paint(0x8d6e63), x, 0.45, z, { seg: 16, rTop: 0.75 }));
    p.position.set(x, 0.9, z);
    g.add(p);
  });

  spots.forEach((s) => mergeStatic(s.table));
  mergeStatic(g);
  return { group: g, spots, size: [LX, LZ, H] };
}

export const BUILDINGS = { showroom };

// Tạo nhà theo tên. Thêm loại nhà mới: viết hàm rồi thêm vào BUILDINGS.
export function makeBuilding(type, opts) {
  const make = BUILDINGS[type];
  if (!make) throw new Error(`Chưa có mẫu nhà: ${type}`);
  return make(opts);
}

// Cờ bay phấp phới: gọi mỗi khung hình
export function waveFlags(root, time) {
  root.traverse((m) => {
    if (m.userData.wave) m.rotation.y = Math.sin(time * 3 + m.position.x) * 0.35;
  });
}
