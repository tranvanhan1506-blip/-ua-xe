// Thư viện nhà phố: cửa hàng tiện lợi, cây xăng, chung cư, trạm sửa xe. Import file này là các mẫu nhà tự đăng ký vào makeBuilding().
// Quy ước giống buildings.js: mét, mặt tiền hướng +z, tâm ở gốc toạ độ, mặt đất y = 0.
// Mỗi nhà có userData.en / userData.vi (tên tiếng Anh / Việt) và userData.update(dt, t) cho chuyển động nhỏ.
import { THREE, MAT, paint, glow, box, rbox, cyl, flat, sign, mergeStatic } from "../../lib3d/core.js";
import { BUILDINGS } from "./buildings.js";
import { makePerson, standAt } from "../../lib3d/characters.js";

// ---------- Bộ phận dùng chung ----------

// Mái hiên sọc 2 màu (tấm nghiêng phía trên cửa). w: dài, d: vươn ra
const awningCache = new Map();
export function awning(w, d, c1 = "#e63946", c2 = "#ffffff") {
  const key = c1 + c2;
  if (!awningCache.has(key)) {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 8;
    const ctx = c.getContext("2d");
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? c2 : c1; ctx.fillRect(i * 16, 0, 16, 8); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    awningCache.set(key, tex);
  }
  const tex = awningCache.get(key).clone();
  tex.repeat.set(w / 2, 1);
  tex.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(w, Math.hypot(d, 0.8)), mat);
  slope.rotation.x = -Math.PI / 2 + Math.atan2(0.8, d);
  slope.position.set(0, -0.4, d / 2);
  slope.castShadow = true;
  const valance = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.35), mat);   // diềm rủ phía trước
  valance.position.set(0, -0.98, d);
  g.add(slope, valance);
  return g;
}

// Cục nóng máy lạnh (gắn tường / đặt trên mái)
export function acUnit(x, y, z, ry = 0) {
  const g = new THREE.Group();
  g.add(box(0.8, 0.55, 0.3, MAT.white, 0, 0, 0));
  g.add(cyl(0.2, 0.02, MAT.dark, 0.12, 0, 0.16, { axis: "z", seg: 16 }));
  for (let i = 0; i < 4; i++) g.add(box(0.02, 0.4, 0.02, MAT.dark, -0.28 + i * 0.05, 0, 0.16));
  g.position.set(x, y, z);
  g.rotation.y = ry;
  return g;
}

// Kệ hàng có các hộp nhiều màu (nhìn qua kính)
function shelf(g, x, z, len, seed = 1) {
  const colors = [0xe63946, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b, 0x8338ec, 0xffffff];
  g.add(box(len, 1.8, 0.5, paint(0xdee2e6, { rough: 0.5, metal: 0.4 }), x, 1.2, z));
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < Math.floor(len / 0.35); i++) {
      const c = colors[(i * 3 + row * 5 + seed) % colors.length];
      const h = 0.22 + ((i + row + seed) % 3) * 0.06;
      g.add(box(0.28, h, 0.42, paint(c, { rough: 0.6, metal: 0 }), x - len / 2 + 0.2 + i * 0.35, 0.55 + row * 0.55 + h / 2, z + 0.02));
    }
  }
}

// Ô cửa sổ có khung (phát sáng nếu lit). face +1: mặt nhìn +z
function windowPane(g, x, y, z, w, h, { lit = false, ry = 0, frame = MAT.white } = {}) {
  const pane = box(w, h, 0.06, lit ? WINDOW_LIT : MAT.glass, x, y, z);
  pane.rotation.y = ry;
  g.add(pane);
  const bar = box(w + 0.12, 0.08, 0.1, frame, x, y - h / 2, z);
  bar.rotation.y = ry;
  g.add(bar);
}
const WINDOW_LIT = glow(0xffe8a3, 0.55);

// ---------- 1. Cửa hàng tiện lợi ----------
// Nhà 1 tầng 14 x 10m: mặt tiền kính thấy kệ hàng, mái hiên sọc, bảng hiệu sáng, tủ mát, quầy tính tiền,
// máy ATM, ghế đá, thùng rác, xe đạp; bảng "MỞ CỬA" nhấp nháy
function convenienceStore({ name = "TIỆN LỢI 24/7", color = 0x2a9d8f, stripe = ["#2a9d8f", "#ffffff"] } = {}) {
  const W = 14, D = 10, H = 4.5;
  const g = new THREE.Group();
  const wall = paint(0xf8f9fa, { rough: 0.8, metal: 0 });
  const accent = paint(color, { rough: 0.5, metal: 0.1 });
  g.add(box(W + 1, 0.3, D + 1, MAT.concrete, 0, 0.15, 0));
  g.add(flat(W - 0.4, D - 0.4, paint(0xe9ecef, { rough: 0.3, metal: 0.1 }), 0, 0.31, 0));
  g.add(box(W, H, 0.3, wall, 0, 0.3 + H / 2, -D / 2 + 0.15));
  [-1, 1].forEach((s) => g.add(box(0.3, H, D, wall, s * (W / 2 - 0.15), 0.3 + H / 2, 0)));
  // Mặt tiền: chân tường màu, kính lớn, khung
  g.add(box(W, 0.6, 0.3, accent, 0, 0.6, D / 2 - 0.15));
  g.add(box(W - 0.4, H - 1.4, 0.1, MAT.glass, 0, 0.9 + (H - 1.4) / 2, D / 2 - 0.1));
  for (let i = 0; i <= 6; i++) g.add(box(0.12, H - 0.6, 0.18, MAT.chrome, -W / 2 + 0.2 + i * ((W - 0.4) / 6), 0.6 + (H - 0.6) / 2, D / 2 - 0.05));
  g.add(box(W, 0.8, 0.3, accent, 0, 0.3 + H - 0.4, D / 2 - 0.15));
  // Cửa tự động ở giữa
  g.add(box(2.4, 2.6, 0.08, paint(0xbde0fe, { rough: 0.05, metal: 0.4 }), 0, 1.6, D / 2 - 0.02));
  g.add(box(0.05, 2.6, 0.1, MAT.dark, 0, 1.6, D / 2 + 0.02));
  g.add(box(2.6, 0.25, 0.25, MAT.dark, 0, 3.0, D / 2 + 0.05));
  // Mái + bảng hiệu sáng
  g.add(rbox(W + 0.8, 0.5, D + 0.8, wall, 0, 0.3 + H + 0.25, 0, 0.1));
  g.add(box(W + 0.85, 0.2, D + 0.85, accent, 0, 0.3 + H + 0.05, 0));
  const board = sign(name, 9, 1.3, { w: 1024, h: 148, bg: "#" + new THREE.Color(color).getHexString(), color: "#ffffff", font: "bold 104px Segoe UI, sans-serif", glow: 0.7 });
  board.position.set(0, H + 1.35, D / 2 + 0.3);
  g.add(box(9.3, 1.5, 0.25, MAT.dark, 0, H + 1.35, D / 2 + 0.15));
  g.add(board);
  // Mái hiên sọc trên 2 bên cửa
  [-1, 1].forEach((s) => {
    const a = awning(4.6, 1.4, ...stripe);
    a.position.set(s * 4.3, 0.3 + H - 0.75, D / 2);
    g.add(a);
  });
  // Bên trong: 3 dãy kệ, tủ mát phát sáng sát tường sau, quầy tính tiền, đèn trần
  [-2.5, 0.2].forEach((z, i) => [-3.5, 0.5].forEach((x, k) => shelf(g, x, z, 3.2, i * 2 + k)));
  g.add(box(W - 2, 2.2, 0.8, paint(0xadb5bd, { rough: 0.3, metal: 0.6 }), 0, 1.4, -D / 2 + 0.75));
  for (let i = 0; i < 6; i++) g.add(box(1.8, 1.9, 0.05, glow(0xcaf0f8, 0.6), -5 + i * 2, 1.45, -D / 2 + 1.17));
  g.add(rbox(2.6, 1.0, 0.9, accent, 4.6, 0.8, 2.6, 0.06));
  g.add(box(0.4, 0.3, 0.05, glow(0x38bdf8, 0.8), 4.3, 1.5, 2.4));
  for (let i = -1; i <= 1; i++) g.add(box(3, 0.06, 0.6, glow(0xffffff, 1.0), i * 4.2, 0.3 + H - 0.05, 0));
  // Bảng "MỞ CỬA" nhấp nháy trên kính
  const openMat = glow(0xff4d6d, 1.5);
  const open = sign("MỞ CỬA", 1.6, 0.5, { w: 256, h: 80, bg: "#111111", color: "#ff4d6d", font: "bold 56px Segoe UI, sans-serif", glow: 1 });
  open.position.set(-2.4, 2.4, D / 2 - 0.02);
  g.add(open);
  // Bên ngoài: ATM, ghế, thùng rác, xe đạp, cục nóng máy lạnh trên mái, bãi đỗ trước cửa
  g.add(rbox(0.9, 2.0, 0.7, paint(0x1d3557), W / 2 - 1.0, 1.3, D / 2 + 0.55, 0.06));
  g.add(box(0.6, 0.4, 0.05, glow(0x90e0ef, 0.8), W / 2 - 1.0, 1.7, D / 2 + 0.92));
  [-1, 1].forEach((s) => {
    g.add(box(1.6, 0.1, 0.45, MAT.wood, s * 2.5 - 0.4, 0.75, D / 2 + 1.6));
    [-0.6, 0.6].forEach((dx) => g.add(box(0.1, 0.45, 0.4, MAT.dark, s * 2.5 - 0.4 + dx, 0.5, D / 2 + 1.6)));
  });
  g.add(cyl(0.3, 0.9, paint(0x2b9348), -W / 2 + 0.8, 0.75, D / 2 + 0.7, { seg: 14 }));
  g.add(cyl(0.3, 0.9, paint(0xffb703), -W / 2 + 1.5, 0.75, D / 2 + 0.7, { seg: 14 }));
  // Xe đạp dựng trước cửa
  const bike = new THREE.Group();
  [-0.5, 0.5].forEach((x) => {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 20), MAT.black);
    w.position.set(x, 0.33, 0);
    bike.add(w);
  });
  const fr = box(1.0, 0.05, 0.05, paint(0xe63946), 0, 0.6, 0);
  bike.add(fr, box(0.05, 0.5, 0.05, paint(0xe63946), -0.15, 0.55, 0), box(0.25, 0.06, 0.12, MAT.black, -0.15, 0.82, 0));
  bike.add(box(0.05, 0.05, 0.5, MAT.chrome, 0.45, 0.9, 0));
  bike.position.set(W / 2 - 2.6, 0.3, D / 2 + 1.2);
  bike.rotation.y = 0.3;
  g.add(bike);
  g.add(acUnit(-4, 0.3 + H + 0.8, -2), acUnit(-2.8, 0.3 + H + 0.8, -2), acUnit(3.5, 0.3 + H + 0.8, -3));
  g.add(flat(W + 6, 6, MAT.asphalt, 0, 0.02, D / 2 + 4.5));
  for (let i = -3; i <= 3; i++) g.add(flat(0.12, 4, MAT.stripe, i * 2.6, 0.03, D / 2 + 5));

  g.userData = {
    kind: "store", en: "Convenience store", vi: "Cửa hàng tiện lợi",
    update: (dt, t) => { open.material.emissiveIntensity = Math.sin(t * 3) > -0.3 ? 1.2 : 0.1; },
  };
  return mergeStatic(g);
}

// ---------- 2. Cây xăng ----------

// Trụ bơm xăng: thân, màn hình số (phát sáng), vòi + dây. Trả về { group, screen }
export function fuelPump({ color = 0xe63946 } = {}) {
  const g = new THREE.Group();
  g.add(rbox(0.9, 1.9, 0.6, MAT.white, 0, 0.95, 0, 0.06));
  g.add(box(0.92, 0.35, 0.62, paint(color), 0, 1.75, 0));
  g.add(box(0.92, 0.15, 0.62, paint(color), 0, 0.2, 0));
  const screens = [];
  [-1, 1].forEach((s) => {
    const scr = sign("000.00", 0.55, 0.25, { w: 256, h: 116, bg: "#0b1a10", color: "#7CFC00", font: "bold 72px Consolas, monospace", glow: 1 });
    scr.position.set(0, 1.3, s * 0.305);
    if (s < 0) scr.rotation.y = Math.PI;
    g.add(scr);
    screens.push(scr);
    g.add(box(0.5, 0.18, 0.02, MAT.dark, 0, 0.95, s * 0.31));            // bàn phím
    // Vòi treo bên hông + dây cong
    g.add(rbox(0.12, 0.3, 0.08, MAT.black, s * 0.5, 1.1, 0, 0.03));
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 16, Math.PI), MAT.black);
    hose.position.set(s * 0.5, 0.85, 0);
    hose.rotation.set(0, Math.PI / 2, Math.PI);
    g.add(hose);
  });
  return { group: g, screens };
}

// Cây xăng: mái che lớn trên 4 cột, 2 đảo bơm (4 trụ), cột giá cao có bảng giá sáng,
// cửa hàng nhỏ phía sau, máy bơm hơi, nắp bồn ngầm; bật hoạt động: số trên trụ bơm chạy
function gasStation({ name = "TRẠM XĂNG TGX", color = 0xe63946, accent = 0xffd166 } = {}) {
  const g = new THREE.Group();
  const red = paint(color, { rough: 0.4, metal: 0.2 });
  const yel = paint(accent, { rough: 0.4, metal: 0.2 });
  const CW = 20, CD = 13, CH = 5.6;
  // Sân bê tông + vạch
  g.add(flat(36, 34, MAT.concrete, 0, 0.03, 1));
  g.add(flat(CW + 4, CD + 2, paint(0xb8b4ab, { rough: 0.9 }), 0, 0.04, 3));
  // Mái che + cột
  g.add(rbox(CW, 0.9, CD, MAT.white, 0, CH + 0.45, 3, 0.12));
  [-1, 1].forEach((s) => {
    g.add(box(CW + 0.05, 0.35, 0.06, red, 0, CH + 0.5, 3 + s * (CD / 2 + 0.005)));
    g.add(box(0.06, 0.35, CD + 0.05, red, s * (CW / 2 + 0.005), CH + 0.5, 3));
    g.add(box(CW + 0.05, 0.12, 0.07, yel, 0, CH + 0.2, 3 + s * (CD / 2 + 0.01)));
  });
  for (let i = -2; i <= 2; i++) g.add(box(2.6, 0.05, 0.8, glow(0xffffff, 1.2), i * 3.8, CH - 0.03, 3));
  const brand = sign(name, 9, 0.8, { w: 1024, h: 92, bg: "#" + new THREE.Color(color).getHexString(), color: "#ffffff", font: "bold 70px Segoe UI, sans-serif", glow: 0.6 });
  brand.position.set(0, CH + 0.5, 3 + CD / 2 + 0.04);
  g.add(brand);
  // 2 đảo bơm, mỗi đảo 2 trụ, cột đỡ mái nằm trên đảo
  const screens = [];
  [-4.5, 4.5].forEach((x) => {
    g.add(rbox(1.4, 0.25, 9, MAT.concrete, x, 0.15, 3, 0.08));
    g.add(box(1.42, 0.08, 9.02, yel, x, 0.28, 3));
    [-1, 1].forEach((s) => {
      g.add(rbox(0.6, CH, 0.6, MAT.white, x, CH / 2, 3 + s * 4, 0.06));
      g.add(box(0.62, 0.3, 0.62, red, x, 1.0, 3 + s * 4));
      const p = fuelPump({ color });
      p.group.position.set(x, 0.3, 3 + s * 1.8);
      p.group.rotation.y = Math.PI / 2;
      g.add(p.group);
      screens.push(...p.screens);
    });
    g.add(cyl(0.25, 0.8, paint(0xffd166), x, 0.7, 3, { seg: 12 }));            // trụ chống va
  });
  // Bảng giá cao bên trái
  const PX = -14, PZ = 12;
  g.add(box(0.5, 9, 0.5, MAT.dark, PX, 4.5, PZ));
  g.add(rbox(3.2, 4.4, 0.5, red, PX, 9, PZ, 0.1));
  const logo = sign("TGX", 2.8, 1, { w: 512, h: 182, bg: "#" + new THREE.Color(color).getHexString(), color: "#ffd166", font: "bold 150px Segoe UI, sans-serif", glow: 0.8 });
  logo.position.set(PX, 10.4, PZ + 0.26);
  g.add(logo);
  [["RON 95", "23.450"], ["E5 92", "22.180"], ["DẦU DO", "20.960"]].forEach(([k, v], i) => {
    const row = sign(`${k}   ${v}`, 2.8, 0.7, { w: 512, h: 128, bg: "#0b0f19", color: i === 2 ? "#ffd166" : "#7CFC00", font: "bold 64px Consolas, monospace", glow: 1 });
    row.position.set(PX, 9.3 - i * 0.85, PZ + 0.26);
    g.add(row);
  });
  // Cửa hàng nhỏ phía sau (mini mart) + nhà vệ sinh
  const shopZ = -10;
  g.add(box(12, 0.3, 7, MAT.concrete, 0, 0.15, shopZ));
  g.add(box(12, 3.6, 6, MAT.white, 0, 2.1, shopZ - 0.3));
  g.add(box(10, 2.4, 0.1, MAT.glass, 0, 1.7, shopZ + 2.71));
  g.add(box(12.2, 0.5, 6.4, red, 0, 4.05, shopZ - 0.3));
  const mart = sign("MINI MART", 4, 0.5, { w: 512, h: 64, bg: "#" + new THREE.Color(color).getHexString(), color: "#ffffff", font: "bold 48px Segoe UI, sans-serif", glow: 0.5 });
  mart.position.set(0, 4.05, shopZ + 2.92);
  g.add(mart);
  [-3, 0, 3].forEach((x, i) => shelf(g, x, shopZ - 1.5, 2.4, i));
  const wc = sign("WC", 0.8, 0.5, { w: 128, h: 80, bg: "#1d4ed8", color: "#ffffff", font: "bold 56px Segoe UI, sans-serif" });
  wc.position.set(5.2, 2.7, shopZ + 2.77);
  g.add(wc);
  // Máy bơm hơi + vòi nước, nắp bồn ngầm, bình chữa cháy, biển cấm lửa
  g.add(rbox(0.6, 1.4, 0.4, paint(0x1d4ed8), 13, 1.0, 2, 0.06));
  g.add(box(0.4, 0.25, 0.02, glow(0x38bdf8, 0.8), 13, 1.4, 2.21));
  [-1, 0, 1].forEach((k) => g.add(cyl(0.45, 0.06, MAT.chrome, 12 + k * 1.3, 0.06, -4, { seg: 18 })));
  [-1, 1].forEach((s) => {
    g.add(cyl(0.18, 0.7, paint(0xd62828), s * 4.5 + 0.55, 0.65, 3 + s * 3, { seg: 12 }));
    const no = sign("🚭", 0.6, 0.6, { w: 128, h: 128, bg: "#ffffff", color: "#d62828", font: "bold 100px Segoe UI Emoji, sans-serif" });
    no.position.set(s * 4.5, 2.0, 3 + s * 4 + 0.31 * s);
    if (s < 0) no.rotation.y = Math.PI;
    g.add(no);
  });
  // Lối vào / ra: mũi tên trên mặt sân
  [-1, 1].forEach((s) => {
    const arrow = sign(s < 0 ? "VÀO →" : "→ RA", 3, 1.2, { w: 256, h: 100, bg: "#b8b4ab", color: "#ffffff", font: "bold 64px Segoe UI, sans-serif" });
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(s * 12, 0.06, 13);
    g.add(arrow);
  });

  let money = 0, tick = 0;
  g.userData = {
    kind: "gas", en: "Gas station", vi: "Cây xăng", action: false, screens,
    // Vật cản xe phải tránh (toạ độ trong nhà: [tâm x, tâm z, dài x, rộng z]) - phần còn lại xe chạy vào được
    obstacles: [[-4.5, 3, 1.6, 9.2], [4.5, 3, 1.6, 9.2], [0, -10.3, 12.4, 7.2], [-14, 12, 0.8, 0.8], [13, 2, 0.9, 0.7], [12, -4, 4.2, 1.2]],
    ground: 0.31,
    update: (dt, t) => {
      if (!g.userData.action) return;
      money += dt * 37;
      tick += dt;
      if (tick < 0.12) return;                 // vẽ lại số khoảng 8 lần / giây là đủ
      tick = 0;
      const txt = (money % 1000).toFixed(2).padStart(6, "0");
      screens.forEach((scr) => {
        const c = scr.material.map.image, ctx = c.getContext("2d");
        ctx.fillStyle = "#0b1a10"; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "#7CFC00"; ctx.font = "bold 72px Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(txt, c.width / 2, c.height / 2 + 4);
        scr.material.map.needsUpdate = true;
      });
    },
  };
  g.userData.action = true;
  return mergeStatic(g);
}

// ---------- 3. Chung cư ----------
// Khối nhà nhiều tầng (floors), mỗi tầng 3m: ban công có lan can, cửa sổ (một số sáng đèn), cục nóng máy lạnh,
// sảnh kính tầng trệt có mái đón + bảng tên, trên mái có bồn nước, phòng máy thang máy, vườn nhỏ
function apartment({ floors = 10, width = 20, depth = 14, color = 0xf1e3c8, trim = 0x6d4c41, name = "CHUNG CƯ HOA SEN", seed = 1 } = {}) {
  const g = new THREE.Group();
  const FH = 3, H = floors * FH + 1;
  const wall = paint(color, { rough: 0.85, metal: 0 });
  const tr = paint(trim, { rough: 0.6, metal: 0.1 });
  const W = width, D = depth;
  g.add(box(W + 2, 0.3, D + 2, MAT.concrete, 0, 0.15, 0));
  g.add(box(W, H, D, wall, 0, 0.3 + H / 2, 0));
  // Tầng trệt: sảnh kính + cột
  g.add(box(W - 2, 3.2, 0.1, MAT.glass, 0, 1.9, D / 2 + 0.06));
  for (let x = -W / 2 + 1; x <= W / 2 - 1; x += 3) g.add(box(0.5, 3.4, 0.5, tr, x, 2.0, D / 2 + 0.2));
  g.add(rbox(6, 0.3, 3, tr, 0, 3.6, D / 2 + 1.5, 0.08));                                  // mái đón
  [-1, 1].forEach((s) => g.add(cyl(0.1, 3.3, MAT.chrome, s * 2.8, 1.95, D / 2 + 2.8, { seg: 10 })));
  const plate = sign(name, 5.6, 0.6, { w: 1024, h: 110, bg: "#" + new THREE.Color(trim).getHexString(), color: "#ffd166", font: "bold 76px Segoe UI, sans-serif", glow: 0.5 });
  plate.position.set(0, 3.6, D / 2 + 3.02);
  g.add(plate);
  g.add(box(2.4, 2.6, 0.12, paint(0x0b525b, { rough: 0.2, metal: 0.5 }), 0, 1.6, D / 2 + 0.1));
  // Các tầng: cửa sổ 2 mặt hông + mặt sau, ban công mặt tiền
  let k = seed * 7;
  const lit = () => { k = (k * 9301 + 49297) % 233280; return k / 233280 < 0.35; };
  const cols = Math.floor(W / 4);
  for (let f = 1; f < floors; f++) {
    const y0 = 0.3 + f * FH;
    g.add(box(W + 0.1, 0.18, D + 0.1, tr, 0, y0, 0));                                     // gờ tầng
    for (let c = 0; c < cols; c++) {
      const x = -W / 2 + 2 + c * 4;
      // Ban công mặt tiền: sàn + lan can + cửa kính
      g.add(box(3.2, 0.15, 1.2, MAT.concrete, x, y0 + 0.08, D / 2 + 0.6));
      g.add(box(3.2, 0.9, 0.05, paint(0xadb5bd, { rough: 0.3, metal: 0.6 }), x, y0 + 0.6, D / 2 + 1.18));
      g.add(box(3.2, 0.05, 0.1, MAT.chrome, x, y0 + 1.07, D / 2 + 1.18));
      windowPane(g, x, y0 + 1.25, D / 2 + 0.02, 2.2, 2.0, { lit: lit(), frame: tr });
      if ((c + f + seed) % 3 === 0) g.add(acUnit(x + 1.3, y0 + 0.5, D / 2 + 0.75));
      if ((c + f) % 4 === 1) {                                                              // chậu cây trên ban công
        g.add(cyl(0.2, 0.3, paint(0xb5651d), x - 1.2, y0 + 0.3, D / 2 + 0.85, { seg: 10 }));
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), paint(0x2d6a4f)).translateX(x - 1.2).translateY(y0 + 0.65).translateZ(D / 2 + 0.85));
      }
      windowPane(g, x, y0 + 1.5, -D / 2 - 0.02, 1.6, 1.5, { lit: lit(), frame: tr });   // mặt sau
    }
    for (let r = 0; r < Math.floor(D / 4); r++) {
      const z = -D / 2 + 2 + r * 4;
      [-1, 1].forEach((s) => windowPane(g, s * (W / 2 + 0.02), y0 + 1.5, z, 1.6, 1.5, { lit: lit(), ry: Math.PI / 2, frame: tr }));
    }
  }
  // Mái: tường chắn, bồn nước inox, phòng máy thang, vườn nhỏ, ăng-ten
  const roofY = 0.3 + H;
  g.add(box(W + 0.2, 0.9, 0.2, tr, 0, roofY + 0.45, D / 2));
  g.add(box(W + 0.2, 0.9, 0.2, tr, 0, roofY + 0.45, -D / 2));
  [-1, 1].forEach((s) => g.add(box(0.2, 0.9, D, tr, s * W / 2, roofY + 0.45, 0)));
  g.add(box(4, 3, 4, wall, -W / 2 + 3, roofY + 1.5, -D / 2 + 3));
  [0, 1, 2].forEach((i) => g.add(cyl(0.8, 1.6, paint(0xdee2e6, { rough: 0.2, metal: 0.9 }), 2 + i * 2, roofY + 1.3, -D / 2 + 2.5, { seg: 18 })));
  [0, 1, 2].forEach((i) => g.add(box(0.15, 0.5, 0.15, MAT.dark, 2 + i * 2, roofY + 0.25, -D / 2 + 2.5)));
  g.add(box(6, 0.4, 3, MAT.wood, W / 2 - 4, roofY + 0.2, D / 2 - 2.5));
  for (let i = 0; i < 5; i++) g.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), paint(0x40916c)).translateX(W / 2 - 6.4 + i * 1.2).translateY(roofY + 0.7).translateZ(D / 2 - 2.5));
  g.add(cyl(0.05, 4, MAT.dark, -W / 2 + 3, roofY + 5, -D / 2 + 3, { seg: 6 }));
  const beacon = sphere1(glow(0xff1f3d, 1.5));
  beacon.position.set(-W / 2 + 3, roofY + 7.05, -D / 2 + 3);
  g.add(beacon);
  // Sân trước: lối đi + bồn cây
  g.add(flat(4, 6, paint(0xb8b4ab, { rough: 0.9 }), 0, 0.32, D / 2 + 4));
  [-1, 1].forEach((s) => {
    g.add(box(5, 0.5, 1.4, MAT.concrete, s * 6, 0.55, D / 2 + 2.6));
    g.add(flat(4.6, 1.0, MAT.grass, s * 6, 0.81, D / 2 + 2.6));
  });

  g.userData = {
    kind: "apartment", en: "Apartment building", vi: "Chung cư",
    update: (dt, t) => { beacon.material.emissiveIntensity = Math.sin(t * 2.5) > 0.6 ? 2.5 : 0.2; },
  };
  return mergeStatic(g);
}
function sphere1(mat) {
  return new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat);
}

// ---------- 4. Trạm sửa xe (garage): xưởng 2 cửa cuốn, cầu nâng, chồng lốp, thùng dầu, tủ đồ nghề, thợ sửa xe vẫy tay ----------
// Bố trí giống cây xăng (sân 36 x 34, mặt tiền +z): xe chạy vào sân trước xưởng để sửa (chỗ sửa ~ (0, 4)).
function tireStack(g, x, z, n = 4) {
  for (let i = 0; i < n; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 10, 20), MAT.rubber);
    t.rotation.x = Math.PI / 2; t.position.set(x, 0.2 + i * 0.32, z); t.castShadow = true; g.add(t);
  }
}
function repairShop({ name = "SỬA XE · GARAGE", color = 0x1d4e89, accent = 0xffd166, icon = "🔧", kind = "repair", en = "Repair shop", vi = "Trạm sửa xe" } = {}) {
  const g = new THREE.Group();
  const blue = paint(color, { rough: 0.5, metal: 0.2 }), yel = paint(accent, { rough: 0.5 }), wall = paint(0xe9ecef, { rough: 0.85 });
  g.add(flat(36, 34, MAT.concrete, 0, 0.03, 1));
  // sân sửa xe: vạch vàng ô đỗ
  [-6, 6].forEach((x) => { g.add(box(0.2, 0.02, 12, yel, x - 3.2, 0.05, 6)); g.add(box(0.2, 0.02, 12, yel, x + 3.2, 0.05, 6)); });
  // xưởng
  const W = 24, D = 12, H = 7, z0 = -9;
  g.add(box(W, 0.3, D, MAT.concrete, 0, 0.15, z0));
  g.add(box(W, H, 0.3, wall, 0, H / 2, z0 - D / 2));                          // tường sau
  [-1, 1].forEach((s) => g.add(box(0.3, H, D, wall, s * W / 2, H / 2, z0)));   // tường 2 bên
  g.add(box(W + 0.6, 0.4, D + 0.6, blue, 0, H + 0.2, z0));                    // mái
  g.add(box(W + 0.6, 1.2, 0.2, blue, 0, H - 0.4, z0 + D / 2));                 // diềm trước
  // 2 cửa cuốn đang mở (cuộn trên cao) + cột giữa
  g.add(box(0.8, H - 1, 0.6, wall, 0, (H - 1) / 2, z0 + D / 2 - 0.1));
  [-1, 1].forEach((s) => {
    g.add(cyl(0.45, 10.4, paint(0x9aa1a8, { rough: 0.4, metal: 0.6 }), s * 5.9, H - 1.3, z0 + D / 2 - 0.3, { axis: "x", seg: 14 }));
    for (let k = 0; k < 6; k++) g.add(box(10.4, 0.06, 0.05, paint(0x868e96), s * 5.9, H - 1.7 - k * 0.1, z0 + D / 2 - 0.05));
  });
  const brand = sign(name, 11, 1, { w: 1024, h: 93, bg: "#" + new THREE.Color(color).getHexString(), color: "#ffffff", font: "bold 72px Segoe UI, sans-serif", glow: 0.5 });
  brand.position.set(0, H - 0.4, z0 + D / 2 + 0.11);
  g.add(brand);
  // biển cờ lê trên cột
  g.add(box(0.4, 8, 0.4, MAT.dark, 14, 4, 12));
  const wrench = sign(icon, 3, 3, { w: 256, h: 256, bg: "#" + new THREE.Color(color).getHexString(), color: "#ffd166", font: "bold 200px Segoe UI Emoji, sans-serif", glow: 0.6 });
  wrench.position.set(14, 9, 12.21); g.add(wrench);
  // bên trong: cầu nâng (2 trụ + 2 tay đỡ), tủ đồ nghề đỏ, bàn thợ
  [-1, 1].forEach((s) => {
    g.add(box(0.5, 4, 0.5, yel, -5.9 + s * 1.9, 2, z0));
    g.add(box(0.2, 0.15, 2.6, yel, -5.9 + s * 1.9 - s * 0.35, 1.3, z0));
  });
  g.add(box(1.6, 1.1, 0.6, paint(0xd62828, { rough: 0.4, metal: 0.3 }), 9.5, 0.85, z0 - D / 2 + 0.6));
  for (let k = 0; k < 4; k++) g.add(box(1.5, 0.04, 0.02, MAT.chrome, 9.5, 0.55 + k * 0.22, z0 - D / 2 + 0.92));
  g.add(box(3, 0.1, 1, paint(0x8d6e63), 4, 1, z0 - D / 2 + 0.8));
  g.add(box(0.1, 1, 0.1, MAT.dark, 2.6, 0.5, z0 - D / 2 + 0.5)); g.add(box(0.1, 1, 0.1, MAT.dark, 5.4, 0.5, z0 - D / 2 + 0.5));
  // ngoài sân: chồng lốp, thùng dầu, kích cá sấu
  tireStack(g, -16, -2, 5); tireStack(g, -15, -0.6, 3); tireStack(g, 15.5, -2.5, 4);
  [[15.5, 2.5, 0x1971c2], [16.6, 3.3, 0xe03131], [15.4, 4, 0x2f9e44]].forEach(([x, z, c]) => g.add(cyl(0.45, 1.2, paint(c, { rough: 0.5, metal: 0.4 }), x, 0.6, z, { seg: 14 })));
  // thợ sửa xe đứng ở sân, vẫy tay chào
  const mech = makePerson({ outfit: "mechanic", gender: "m", seed: 21 });
  standAt(mech, 3.5, 0.05, 1.5); mech.rotation.y = -Math.PI / 2; mech.userData.setPose("wave");
  g.add(mech);
  const merged = mergeStatic(g);
  merged.userData = {
    kind, en, vi, action: false,
    obstacles: [[0, z0 - D / 2, W, 0.6], [-W / 2, z0, 0.6, D], [W / 2, z0, 0.6, D], [0, z0 + D / 2 - 0.1, 0.9, 0.7], [-15.6, -1.3, 1.6, 2.8], [15.5, -2.5, 1.1, 1.1], [16, 3.2, 2, 2.2], [14, 12, 0.6, 0.6]],
    update: (dt, t) => mech.userData.update(dt, t),
  };
  return merged;
}

// ---------- 5. Trạm cứu hộ: cùng kiểu xưởng sửa xe (sửa được xe), sơn đỏ, biển 🚨; trang tự đặt thêm xe cứu hộ đỗ trong sân ----------
const rescueStation = (o = {}) => repairShop({ name: "CỨU HỘ · RESCUE", color: 0xc92a2a, icon: "🚨", kind: "rescue", en: "Rescue station", vi: "Trạm cứu hộ", ...o });

Object.assign(BUILDINGS, { store: convenienceStore, gas: gasStation, apartment, repair: repairShop, rescue: rescueStation });
