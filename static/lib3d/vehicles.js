// Thư viện xe 3D. Gọi: makeVehicle("dump") -> group xe.
// Đơn vị mét, đầu xe hướng +x, mặt đất y = 0. Bên phải xe là +z, tài xế ngồi bên trái (-z).
// Mỗi xe có:
//   userData.wheels        - danh sách bánh (rollWheels làm chúng lăn)
//   userData.update(dt, t) - gọi mỗi khung hình (đèn nháy, bồn quay, bộ phận chuyển động...)
//   userData.action = true/false - bật/tắt bộ phận chuyển động riêng (nâng thùng, đào, mở cửa...)
import { THREE, MAT, paint, glow, box, rbox, cyl, sphere, cone, sign, textTexture, mergeTree } from "./core.js";

// =====================================================================
// Bộ phận dùng chung
// =====================================================================

// Bánh xe chi tiết: lốp có gai, mép bo tròn, vành 2 lớp, 6 ốc, nắp trục. Trục quay theo z.
// side = +1 (bên phải) / -1 (bên trái): mặt vành quay ra ngoài
export function wheel(R = 0.52, Wd = 0.4, side = 1, { lugs = true } = {}) {
  const g = new THREE.Group();
  const spin = new THREE.Group();          // phần quay
  spin.userData.static = true;             // các mảnh trong bánh gộp lại được (cả bánh quay cùng nhau)
  g.add(spin);
  spin.add(cyl(R - 0.04, Wd, MAT.rubber, 0, 0, 0, { axis: "z", seg: 32 }));
  [-1, 1].forEach((s) => {                 // mép lốp bo tròn
    const t = new THREE.Mesh(new THREE.TorusGeometry(R - 0.07, 0.07, 8, 32), MAT.rubber);
    t.position.z = s * (Wd / 2 - 0.05);
    t.castShadow = true;
    spin.add(t);
  });
  for (let i = 0; i < (lugs ? 18 : 0); i++) {   // gai lốp (xe con: lốp trơn)
    const a = (i / 18) * Math.PI * 2;
    const lug = box(0.07, 0.06, Wd * 0.9, MAT.rubber, Math.cos(a) * (R - 0.02), Math.sin(a) * (R - 0.02), 0);
    lug.rotation.z = a;
    spin.add(lug);
  }
  const face = side * (Wd / 2);
  spin.add(cyl(R * 0.6, 0.06, MAT.chrome, 0, 0, face, { axis: "z", seg: 24 }));
  spin.add(cyl(R * 0.42, 0.08, paint(0x9aa1a8, { rough: 0.3, metal: 0.8 }), 0, 0, face + side * 0.01, { axis: "z", seg: 20 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    spin.add(cyl(0.035, 0.1, MAT.dark, Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3, face + side * 0.02, { axis: "z", seg: 6 }));
  }
  spin.add(cyl(R * 0.13, 0.12, MAT.chrome, 0, 0, face + side * 0.03, { axis: "z", seg: 12 }));
  // Hông lốp: vòng chữ nổi màu xám + van bơm hơi
  const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.8, R * 0.022, 4, 40), MAT.sidewall);
  band.position.z = side * (Wd / 2 - 0.005);
  spin.add(band);
  for (let i = 0; i < 4; i++) {            // các khối "chữ" trên hông lốp
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const t = box(R * 0.32, R * 0.05, 0.012, MAT.sidewall, Math.cos(a) * R * 0.71, Math.sin(a) * R * 0.71, side * (Wd / 2 - 0.004));
    t.rotation.z = a + Math.PI / 2;
    spin.add(t);
  }
  spin.add(cyl(0.012, 0.06, MAT.chrome, R * 0.5, 0, face + side * 0.03, { axis: "z", seg: 6 }));
  g.userData.spin = spin;
  g.userData.R = R;
  return g;
}

// Gắn 1 trục (2 bánh) vào xe ở vị trí x.
// dual = true: bánh đôi (2 bánh mỗi bên) như trục sau xe tải; beam = dầm cầu + vi sai ở giữa
export function axle(v, x, { R = 0.52, half = 1.04, width = 0.4, lugs = true, dual = false, beam = true } = {}) {
  const place = (z, s) => {
    const w = wheel(R, width, s, { lugs });
    w.position.set(x, R, z);
    v.add(w);
    v.userData.wheels.push(w);
  };
  [-1, 1].forEach((s) => {
    place(s * half, s);
    if (dual) place(s * (half - width - 0.03), s);
  });
  if (beam) {
    v.add(cyl(0.07, half * 2 - width, MAT.dark, x, R, 0, { axis: "z", seg: 10 }));
    if (dual) v.add(sphere(0.2, MAT.dark, x, R, 0, 12));
  }
}

// Trục sau xe tải: bánh đôi + vòm chắn bùn
function rearAxle(v, x, { R = 0.52, half = 1.04, guard = true } = {}) {
  axle(v, x, { R, half, width: 0.36, dual: true });
  if (guard) fender(v, x, { R, half: half - 0.2, width: 0.75, arc: 0.7 });
}

// Vòm chắn bùn ôm trên bánh: nửa ống trụ mỏng, mép ngoài viền đen
export function fender(v, x, { R = 0.52, half = 1.04, width = 0.4, mat = MAT.dark, arc = 1 } = {}) {
  const geo = new THREE.CylinderGeometry(R + 0.1, R + 0.1, width + 0.12, 20, 1, true, -Math.PI / 2 * arc, Math.PI * arc);
  geo.rotateX(-Math.PI / 2);               // trục nằm ngang theo z, nửa vòm ở phía trên
  const shell = new THREE.MeshStandardMaterial({ color: mat.color, roughness: mat.roughness, metalness: mat.metalness, side: THREE.DoubleSide });
  [-1, 1].forEach((s) => {
    const m = new THREE.Mesh(geo, shell);
    m.position.set(x, R, s * half);
    m.castShadow = true;
    v.add(m);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.1, 0.025, 6, 20, Math.PI * arc), MAT.black);
    rim.position.set(x, R, s * (half + width / 2 + 0.06));
    rim.rotation.z = Math.PI / 2 * (1 - arc);
    v.add(rim);
  });
}

// Khung gầm: 2 thanh dọc + thanh ngang + trục láp từ hộp số ra cầu sau
function chassis(v, from, to, y = 0.85) {
  [-0.4, 0.4].forEach((z) => v.add(box(to - from, 0.22, 0.12, MAT.dark, (from + to) / 2, y, z)));
  for (let x = from + 0.3; x < to; x += 1.2) v.add(box(0.12, 0.16, 0.8, MAT.dark, x, y, 0));
  v.add(rbox(0.9, 0.45, 0.6, MAT.dark, to - 1.6, y - 0.05, 0, 0.08));               // hộp số
  v.add(cyl(0.06, to - from - 3.2, MAT.chrome, (from + to) / 2 - 1.0, y - 0.25, 0, { axis: "x", seg: 10 }));
}

// Bình hơi phanh (2 bình nhỏ) + hộp ắc quy bên hông khung gầm
function underbody(v, x, side = 1, W = 2.5) {
  const z = side * (W / 2 - 0.42);
  [0, 1].forEach((k) => {
    const zz = z - side * k * 0.32;
    v.add(cyl(0.14, 0.9, paint(0x8d99ae, { rough: 0.4, metal: 0.6 }), x, 0.72, zz, { axis: "x", seg: 14 }));
    [-0.45, 0.45].forEach((dx) => v.add(sphere(0.14, paint(0x8d99ae, { rough: 0.4, metal: 0.6 }), x + dx, 0.72, zz, 10)));
  });
  v.add(rbox(0.7, 0.45, 0.5, MAT.black, x - 1.0, 0.75, side * (W / 2 - 0.35), 0.04));
  v.add(box(0.72, 0.06, 0.52, MAT.chrome, x - 1.0, 0.99, side * (W / 2 - 0.35)));
}

// Bình xăng tròn bên hông, có dây đai
function fuelTank(v, x, side = -1, W = 2.5) {
  v.add(cyl(0.3, 1.1, MAT.chrome, x, 0.82, side * (W / 2 - 0.35), { axis: "x", seg: 20 }));
  [-0.35, 0.35].forEach((dx) => v.add(cyl(0.31, 0.05, MAT.dark, x + dx, 0.82, side * (W / 2 - 0.35), { axis: "x", seg: 20 })));
}

// Chắn bùn sau bánh
function mudflaps(v, x, half = 1.04) {
  [-1, 1].forEach((s) => v.add(box(0.04, 0.55, 0.5, MAT.black, x, 0.42, s * half)));
}

// Biển số. face: "front" | "rear"
export function plate(v, x, y, face, text = "51C-123.45") {
  const p = sign(text, 0.52, 0.14, { w: 256, h: 68, bg: "#f8f9fa", color: "#111", font: "bold 44px Segoe UI, sans-serif" });
  p.position.set(x, y, 0);
  p.rotation.y = face === "front" ? Math.PI / 2 : -Math.PI / 2;
  v.add(p);
}

// Đèn hậu 2 bên + cản sau
function rearEnd(v, x, W = 2.5, y = 0.85) {
  v.add(box(0.14, 0.16, W - 0.1, MAT.dark, x, y - 0.12, 0));
  [-1, 1].forEach((s) => {
    v.add(box(0.06, 0.16, 0.3, MAT.taillight, x - 0.05, y + 0.08, s * (W / 2 - 0.3)));
    v.add(box(0.06, 0.1, 0.12, MAT.indicator, x - 0.05, y + 0.08, s * (W / 2 - 0.08)));
  });
  plate(v, x - 0.08, y + 0.05, "rear");
}

// Logo chữ trên hông xe (cả 2 bên)
function sideLogo(v, text, x, y, w, h, opts = {}) {
  [-1, 1].forEach((s) => {
    const p = sign(text, w, h, { w: 1024, h: Math.round((1024 * h) / w), font: `bold ${Math.round((1024 * h) / w * 0.62)}px Segoe UI, sans-serif`, ...opts });
    p.position.set(x, y, s * opts.z);
    if (s < 0) p.rotation.y = Math.PI;
    v.add(p);
  });
}

// Cabin xe tải đầu bằng, có nội thất. Gốc toạ độ = mép sau cabin, dài L về phía +x.
// Đánh dấu chỗ ngồi (gốc = giữa hông người ngồi, trên mặt đệm ghế) để characters.js đặt tài xế / người cưỡi vào.
//   pose: "sit" (ghế cao) | "sitLow" (ghế thấp xe con) | "ride" (xe máy); role: "driver" | "passenger"
export function seatAt(parent, x, y, z, { pose = "sit", role = "driver" } = {}) {
  const m = new THREE.Object3D();
  m.position.set(x, y, z);
  m.userData.seat = { pose, role };
  parent.add(m);
  return m;
}

export function truckCab(color, { L = 2.3, W = 2.5 } = {}) {
  const g = new THREE.Group();
  g.userData.static = true;
  const body = paint(color, { rough: 0.35, metal: 0.3 });
  const floor = 0.95, belt = 2.05, roof = 3.05;

  // Thân dưới, vách sau, mái, các cột
  g.add(rbox(L, belt - floor, W, body, L / 2, (floor + belt) / 2, 0, 0.14));
  g.add(box(0.12, roof - belt, W, body, 0.06, (belt + roof) / 2, 0));
  g.add(rbox(L - 0.2, 0.16, W, body, (L - 0.2) / 2, roof, 0, 0.06));
  [-1, 1].forEach((s) => {
    g.add(box(0.12, roof - belt, 0.1, body, L - 0.32, (belt + roof) / 2, s * (W / 2 - 0.05)));  // cột A
    g.add(box(0.1, roof - belt, 0.1, body, 0.95, (belt + roof) / 2, s * (W / 2 - 0.05)));       // cột B
  });

  // Kính
  g.add(box(0.04, roof - belt - 0.1, W - 0.2, MAT.glass, L - 0.3, (belt + roof) / 2, 0));
  [-1, 1].forEach((s) => g.add(box(L - 0.55, roof - belt - 0.12, 0.03, MAT.glass, (L - 0.4) / 2 + 0.1, (belt + roof) / 2, s * (W / 2 - 0.03))));

  // Nội thất: taplo, 2 ghế, vô lăng
  g.add(box(0.4, 0.35, W - 0.25, MAT.dark, L - 0.55, belt + 0.1, 0));
  [-0.55, 0.55].forEach((z) => {
    g.add(rbox(0.55, 0.16, 0.55, paint(0x264653), L - 1.35, belt + 0.02, z, 0.05));
    g.add(rbox(0.14, 0.7, 0.55, paint(0x264653), L - 1.65, belt + 0.4, z, 0.06));
  });
  seatAt(g, L - 1.4, belt + 0.1, -0.55);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 24), MAT.black);
  steer.position.set(L - 0.8, belt + 0.42, -0.55);
  steer.rotation.set(0, Math.PI / 2, 0.5);
  g.add(steer);
  const column = cyl(0.04, 0.45, MAT.black, L - 0.68, belt + 0.25, -0.55, { seg: 8 });
  column.rotation.z = 0.9;
  g.add(column);
  // Đồng hồ trên taplo (phát sáng nhẹ) + cần số
  [-0.7, -0.4].forEach((z) => g.add(cyl(0.07, 0.02, glow(0x9be7ff, 0.5), L - 0.74, belt + 0.3, z, { axis: "x", seg: 14 })));
  g.add(cyl(0.02, 0.35, MAT.black, L - 1.1, belt + 0.12, 0, { seg: 6 }));
  g.add(sphere(0.05, MAT.black, L - 1.1, belt + 0.3, 0, 8));
  // Tấm che nắng phía trên kính lái, thanh chắn gió trên nóc
  g.add(box(0.35, 0.05, W - 0.1, body, L - 0.15, roof - 0.05, 0));
  g.add(box(0.05, 0.25, W - 0.4, body, 0.5, roof + 0.2, 0));
  // Còi hơi 2 kèn trên nóc
  [0, 1].forEach((k) => {
    g.add(cyl(0.06, 0.55 - k * 0.15, MAT.chrome, L - 1.0 - k * 0.1, roof + 0.18, -0.3 - k * 0.15, { axis: "x", seg: 12, rTop: 0.03 }));
  });
  // Đèn hông (phản quang) ở chân cabin
  [-1, 1].forEach((s) => g.add(box(0.12, 0.08, 0.02, MAT.indicator, L - 0.4, floor + 0.2, s * (W / 2 + 0.01))));

  // Cửa: đường viền, tay nắm, bậc lên xuống, gương
  [-1, 1].forEach((s) => {
    const z = s * (W / 2 + 0.006);
    g.add(box(1.3, 0.03, 0.02, MAT.dark, 0.85 + 0.65 - 0.05, floor + 0.05, z));
    g.add(box(0.03, belt - floor - 0.05, 0.02, MAT.dark, 0.85 + 0.03, (floor + belt) / 2, z));
    g.add(box(0.03, belt - floor - 0.05, 0.02, MAT.dark, 2.1, (floor + belt) / 2, z));
    g.add(box(0.2, 0.05, 0.04, MAT.chrome, 1.9, belt - 0.2, s * (W / 2 + 0.02)));
    // Bậc lên xuống 2 nấc + tay vịn dọc cửa
    [0.62, 0.32].forEach((y, k) => g.add(box(0.6, 0.05, 0.26 + k * 0.08, MAT.chrome, 1.5, y, s * (W / 2 + 0.04 - k * 0.04))));
    g.add(cyl(0.025, 0.7, MAT.chrome, 0.75, belt - 0.2, s * (W / 2 + 0.05), { seg: 8 }));
    // Gương chiếu hậu (tay đỡ + gương chính + gương cầu lồi nhỏ)
    g.add(box(0.05, 0.05, 0.35, MAT.chrome, L - 0.25, belt + 0.5, s * (W / 2 + 0.17)));
    g.add(box(0.05, 0.05, 0.3, MAT.chrome, L - 0.25, belt + 0.02, s * (W / 2 + 0.15)));
    g.add(rbox(0.12, 0.5, 0.2, MAT.black, L - 0.25, belt + 0.45, s * (W / 2 + 0.36), 0.04));
    g.add(box(0.02, 0.44, 0.15, MAT.glass, L - 0.18, belt + 0.45, s * (W / 2 + 0.36)));
    g.add(sphere(0.1, MAT.black, L - 0.22, belt - 0.02, s * (W / 2 + 0.33), 10));
  });

  // Mặt trước: lưới tản nhiệt, đèn pha, xi nhan, cản, biển số, gạt mưa
  g.add(box(0.06, 0.6, W - 1.0, MAT.black, L + 0.01, 1.45, 0));
  for (let i = 0; i < 5; i++) g.add(box(0.03, 0.04, W - 1.0, MAT.chrome, L + 0.045, 1.21 + i * 0.12, 0));
  [-1, 1].forEach((s) => {
    g.add(rbox(0.08, 0.24, 0.42, MAT.headlight, L + 0.02, 1.4, s * (W / 2 - 0.36), 0.04));
    g.add(box(0.06, 0.12, 0.2, MAT.indicator, L + 0.02, 1.66, s * (W / 2 - 0.3)));
    const wiper = box(0.02, 0.03, 0.75, MAT.black, L - 0.27, belt + 0.12, s * 0.45);
    wiper.rotation.x = s * 0.25;
    g.add(wiper);
  });
  g.add(rbox(0.32, 0.34, W + 0.04, MAT.dark, L + 0.06, 0.82, 0, 0.06));
  [-1, 1].forEach((s) => {                 // đèn sương mù tròn trên cản + móc kéo
    g.add(cyl(0.08, 0.05, MAT.headlight, L + 0.22, 0.82, s * (W / 2 - 0.3), { axis: "x", seg: 14 }));
    g.add(cyl(0.1, 0.04, MAT.chrome, L + 0.21, 0.82, s * (W / 2 - 0.3), { axis: "x", seg: 14 }));
  });
  g.add(rbox(0.12, 0.1, 0.2, MAT.black, L + 0.24, 0.64, -0.6, 0.03));
  g.add(box(0.03, 0.12, 0.6, MAT.chrome, L + 0.05, 1.82, 0));                      // logo crôm trên lưới
  plate(g, L + 0.23, 0.82, "front");
  [-0.5, 0, 0.5].forEach((z) => g.add(box(0.1, 0.07, 0.14, MAT.indicator, L - 0.35, roof + 0.11, z)));

  // Ống xả sau cabin
  g.add(cyl(0.08, 1.7, MAT.chrome, -0.15, 2.35, W / 2 - 0.25, { seg: 12 }));
  g.add(cyl(0.12, 0.8, paint(0x6c757d, { rough: 0.3, metal: 0.8 }), -0.15, 2.2, W / 2 - 0.25, { seg: 12 }));
  return g;
}

// Ống hơi / dây điện xoắn lò xo nối đầu kéo với rơ moóc. from, to = [x, y, z]
function coilHose(v, from, to, color, { r = 0.07, turns = 9, thick = 0.018 } = {}) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const pts = [];
  for (let i = 0; i <= turns * 12; i++) {
    const t = i / (turns * 12), ang = t * turns * Math.PI * 2;
    const p = a.clone().lerp(b, t);
    p.y += Math.sin(ang) * r - Math.sin(t * Math.PI) * 0.25;   // võng xuống ở giữa
    p.z += Math.cos(ang) * r;
    pts.push(p);
  }
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 24, thick, 5), paint(color, { rough: 0.5, metal: 0 }));
  m.castShadow = true;
  v.add(m);
}

// Dãy đèn viền (đèn báo kích thước) trên mép thùng. face: +1 nhìn ra trước, -1 nhìn ra sau
function clearanceLights(v, x, y, W, face = 1, n = 3) {
  const mat = face > 0 ? MAT.indicator : MAT.taillight;
  for (let i = 0; i < n; i++) v.add(box(0.05, 0.07, 0.14, mat, x + face * 0.02, y, (i - (n - 1) / 2) * 0.35));
  [-1, 1].forEach((s) => v.add(box(0.06, 0.08, 0.1, mat, x + face * 0.02, y, s * (W / 2 - 0.08))));
}

// Tấm chắn gió nghiêng trên nóc cabin (giúp gió trượt qua thùng hàng cao). x0 = mép trước, x1 = mép sau
function roofDeflector(v, x0, x1, y0, y1, color, W = 2.5) {
  const mat = paint(color, { rough: 0.35, metal: 0.3 });
  const len = Math.hypot(x0 - x1, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
  const top = box(len, 0.05, W - 0.3, mat, (x0 + x1) / 2, (y0 + y1) / 2, 0);
  top.rotation.z = ang;
  v.add(top);
  // 2 vách tam giác 2 bên
  const shape = new THREE.Shape([new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x1, y0)]);
  const sideMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide });
  [-1, 1].forEach((s) => {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), sideMat);
    m.position.z = s * (W / 2 - 0.15);
    v.add(m);
  });
}

// Tấm sọc chéo cảnh báo (đỏ-trắng, vàng-đen...). Mặt phẳng đứng nhìn về +z
const chevronCache = new Map();
export function chevronPanel(w, h, c1 = "#d62828", c2 = "#f8f9fa", glowAmt = 0.15) {
  const key = c1 + c2;
  if (!chevronCache.has(key)) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = c1;
    for (let i = -2; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 64, 128); ctx.lineTo(i * 64 + 32, 128); ctx.lineTo(i * 64 + 160, 0); ctx.lineTo(i * 64 + 128, 0);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    chevronCache.set(key, tex);
  }
  const tex = chevronCache.get(key).clone();
  tex.repeat.set(w / h, 1);
  tex.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glowAmt });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

// Đặt tấm sọc lên xe: face "front" | "rear" | "left" | "right"
function chevron(v, w, h, x, y, z, face, c1, c2) {
  const p = chevronPanel(w, h, c1, c2);
  p.position.set(x, y, z);
  p.rotation.y = { front: Math.PI / 2, rear: -Math.PI / 2, left: Math.PI, right: 0 }[face];
  v.add(p);
  return p;
}

// Thân xe rỗng, chưa có gì
export function newVehicle(key) {
  const v = new THREE.Group();
  v.userData = { key, wheels: [], action: false, act: 0, poses: [] };
  // Gọi mỗi khung hình: "act" chạy từ từ 0 -> 1 khi action bật, 1 -> 0 khi tắt
  v.userData.update = (dt, t) => {
    const target = v.userData.action ? 1 : 0;
    v.userData.act += (target - v.userData.act) * Math.min(dt * 1.6, 1);
    v.userData.poses.forEach((fn) => fn(v.userData.act, dt, t));
  };
  return v;
}

// Thanh piston thuỷ lực nối 2 điểm (x, y) trong cùng mặt phẳng xe
function piston(z) {
  const g = new THREE.Group();
  const sleeve = cyl(0.11, 1, MAT.dark, 0, 0.5, 0, { seg: 12 });
  const rod = cyl(0.06, 1, MAT.chrome, 0, 0.5, 0, { seg: 12 });
  g.add(sleeve, rod);
  g.position.z = z;
  g.userData.set = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    g.position.x = x1;
    g.position.y = y1;
    g.rotation.z = Math.atan2(-(x2 - x1), y2 - y1);
    sleeve.scale.y = Math.min(len, 1.1);
    sleeve.position.y = sleeve.scale.y / 2;
    rod.scale.y = len;
    rod.position.y = len / 2;
  };
  return g;
}

// =====================================================================
// Từng loại xe
// =====================================================================

// 1. Xe tải thùng: cửa cuốn phía sau kéo lên được
function boxTruck({ color = 0xe76f51, cargo = 0xf8f4e3 } = {}) {
  const v = newVehicle("box");
  chassis(v, -3.7, 3.9);
  const cab = truckCab(color);
  cab.position.x = 1.6;
  v.add(cab);
  axle(v, 3.0);
  rearAxle(v, -1.9);
  rearAxle(v, -2.95);
  fuelTank(v, 0.6);
  underbody(v, 0.6);
  mudflaps(v, 2.3);
  mudflaps(v, -3.55);

  // Thùng hàng
  const X0 = -3.6, X1 = 1.45, Y0 = 1.05, H = 2.45, W = 2.5;
  v.add(rbox(X1 - X0, H, W, paint(cargo, { rough: 0.6, metal: 0.1 }), (X0 + X1) / 2, Y0 + H / 2, 0, 0.08));
  v.add(box(X1 - X0 + 0.02, 0.32, W + 0.02, paint(color), (X0 + X1) / 2, Y0 + 0.45, 0));
  [-1, 1].forEach((s) => v.add(box(X1 - X0 + 0.04, 0.08, 0.06, MAT.chrome, (X0 + X1) / 2, Y0 + H - 0.04, s * (W / 2 + 0.01))));   // nẹp nóc
  sideLogo(v, "THẾ GIỚI XE", -1.35, Y0 + 1.5, 3.0, 0.62, { bg: "#f8f4e3", color: "#e76f51", z: W / 2 + 0.01 });
  // Viền nhôm 4 cạnh đứng + nẹp đáy + gân dọc mờ trên hông thùng
  const alu = paint(0xced4da, { rough: 0.3, metal: 0.8 });
  [X0 + 0.03, X1 - 0.03].forEach((x) => [-1, 1].forEach((s) => v.add(box(0.09, H, 0.09, alu, x, Y0 + H / 2, s * (W / 2 - 0.02)))));
  [-1, 1].forEach((s) => {
    v.add(box(X1 - X0, 0.1, 0.06, alu, (X0 + X1) / 2, Y0 + 0.05, s * (W / 2 + 0.01)));
    for (let x = X0 + 0.6; x < X1 - 0.3; x += 0.6) v.add(box(0.05, H - 0.5, 0.02, paint(0xe6dfca, { rough: 0.6, metal: 0.1 }), x, Y0 + H / 2 + 0.15, s * (W / 2 + 0.003)));
  });
  // Cửa hông bên phải: viền, 2 bản lề, tay khoá dọc
  const DX0 = 0.3, DX1 = 1.25, dz = W / 2 + 0.015;
  v.add(box(DX1 - DX0 + 0.04, H - 0.5, 0.012, paint(cargo, { rough: 0.6, metal: 0.1 }), (DX0 + DX1) / 2, Y0 + H / 2 + 0.1, dz - 0.004));
  [DX0, DX1].forEach((x) => v.add(box(0.04, H - 0.5, 0.02, MAT.dark, x, Y0 + H / 2 + 0.1, dz)));
  [Y0 + 0.35, Y0 + H - 0.15].forEach((y) => v.add(box(DX1 - DX0, 0.04, 0.02, MAT.dark, (DX0 + DX1) / 2, y, dz)));
  [Y0 + 0.7, Y0 + H - 0.5].forEach((y) => v.add(box(0.14, 0.18, 0.03, MAT.chrome, DX1 - 0.02, y, dz + 0.01)));
  v.add(cyl(0.025, H - 0.6, MAT.chrome, DX0 + 0.15, Y0 + H / 2 + 0.1, dz + 0.03, { seg: 8 }));
  v.add(box(0.06, 0.25, 0.04, MAT.dark, DX0 + 0.15, Y0 + 1.1, dz + 0.05));
  // Đèn viền trước / sau trên nóc thùng + tấm chắn gió trên cabin
  clearanceLights(v, X1, Y0 + H - 0.08, W, 1);
  clearanceLights(v, X0, Y0 + H - 0.08, W, -1);
  roofDeflector(v, 3.0, 1.75, 3.12, Y0 + H - 0.05, color);
  for (let x = X0 + 0.5; x < X1; x += 1.0) {   // đèn phản quang hông
    [-1, 1].forEach((s) => v.add(box(0.12, 0.08, 0.02, MAT.indicator, x, Y0 + 0.12, s * (W / 2 + 0.01))));
  }
  [-1, 1].forEach((s) => v.add(box(2.6, 0.1, 0.05, MAT.chrome, -0.6, 0.72, s * (W / 2 - 0.05))));   // thanh chắn hông

  // Cửa cuốn: khung tối + tấm cửa có gân
  v.add(box(0.03, H - 0.25, W - 0.3, MAT.black, X0 - 0.005, Y0 + H / 2, 0));
  const door = new THREE.Group();
  door.position.set(X0 - 0.03, Y0 + H - 0.12, 0);   // mép trên cửa
  const doorH = H - 0.25;
  const panel = box(0.05, doorH, W - 0.3, paint(0xdee2e6, { rough: 0.5, metal: 0.4 }), 0, -doorH / 2, 0);
  door.add(panel);
  for (let i = 1; i < 9; i++) door.add(box(0.06, 0.03, W - 0.3, MAT.dark, -0.01, -i * (doorH / 9), 0));
  door.add(box(0.06, 0.08, 0.4, MAT.chrome, -0.03, -doorH + 0.15, 0));
  v.add(door);
  v.userData.poses.push((a) => { door.scale.y = 1 - 0.88 * a; });
  // Khung cửa sau mạ crôm + bậc kéo ra để leo lên thùng
  [-1, 1].forEach((s) => v.add(box(0.05, H - 0.1, 0.1, MAT.chrome, X0 - 0.02, Y0 + H / 2, s * (W / 2 - 0.1))));
  v.add(box(0.05, 0.1, W - 0.1, MAT.chrome, X0 - 0.02, Y0 + H - 0.06, 0));
  v.add(box(0.3, 0.04, 0.8, MAT.chrome, X0 - 0.2, 0.42, 0.6));
  [-1, 1].forEach((s) => v.add(box(0.04, 0.3, 0.04, MAT.chrome, X0 - 0.1, 0.56, 0.6 + s * 0.38)));
  rearEnd(v, X0 - 0.05);
  return v;
}

// 2. Xe container: đầu kéo + rơ moóc chở container 20 feet, cửa sau mở được
function containerTruck({ color = 0x264653, box: boxColor = 0x2a9d8f } = {}) {
  const v = newVehicle("container");
  chassis(v, -1.8, 3.9);
  const cab = truckCab(color);
  cab.position.x = 1.6;
  v.add(cab);
  axle(v, 3.0);
  rearAxle(v, -0.35);
  rearAxle(v, -1.4);
  fuelTank(v, 0.9);
  underbody(v, 1.3, 1);
  v.add(cyl(0.65, 0.12, MAT.black, -0.8, 1.05, 0, { seg: 24 }));   // mâm kéo

  // Rơ moóc
  const T0 = -7.4, T1 = -0.6;
  [-0.5, 0.5].forEach((z) => v.add(box(T1 - T0, 0.3, 0.16, MAT.dark, (T0 + T1) / 2, 1.2, z)));
  rearAxle(v, -6.3, { guard: false });
  rearAxle(v, -5.2, { guard: false });
  mudflaps(v, -6.95);
  [-1, 1].forEach((s) => v.add(box(0.1, 0.9, 0.1, MAT.dark, -2.2, 0.6, s * 0.7)));   // chân chống
  [-1, 1].forEach((s) => v.add(box(0.3, 0.06, 0.3, MAT.dark, -2.2, 0.15, s * 0.7)));

  // Container: thân, gân dọc, góc gang, logo
  const C0 = -7.35, C1 = -1.25, Y0 = 1.38, H = 2.59, W = 2.44;
  const cmat = paint(boxColor, { rough: 0.55, metal: 0.3 });
  v.add(box(C1 - C0, H, W, cmat, (C0 + C1) / 2, Y0 + H / 2, 0));
  const rib = paint(new THREE.Color(boxColor).multiplyScalar(0.8).getHex(), { rough: 0.55, metal: 0.3 });
  for (let x = C0 + 0.25; x < C1 - 0.1; x += 0.3) {
    [-1, 1].forEach((s) => v.add(box(0.1, H - 0.3, 0.04, rib, x, Y0 + H / 2, s * (W / 2 + 0.02))));
  }
  for (let x = C0 + 0.3; x < C1; x += 0.6) v.add(box(0.12, 0.04, W - 0.2, rib, x, Y0 + H + 0.02, 0));
  [C0, C1].forEach((x) => [Y0, Y0 + H].forEach((y) => [-1, 1].forEach((s) =>
    v.add(box(0.18, 0.18, 0.18, MAT.dark, x + (x === C0 ? 0.07 : -0.07), y + (y === Y0 ? 0.07 : -0.07), s * (W / 2 - 0.05))))));
  sideLogo(v, "TGX LOGISTICS", (C0 + C1) / 2, Y0 + 1.6, 4, 0.8, { bg: "#2a9d8f", color: "#ffffff", z: W / 2 + 0.05 });
  // Vách trước container có gân đứng
  for (let z = -W / 2 + 0.25; z < W / 2 - 0.1; z += 0.3) v.add(box(0.04, H - 0.3, 0.1, rib, C1 + 0.02, Y0 + H / 2, z));
  // Khung sườn rơ moóc 2 bên + đèn hông màu cam + dải phản quang đỏ trắng
  [-1, 1].forEach((s) => {
    v.add(box(T1 - T0, 0.14, 0.06, MAT.dark, (T0 + T1) / 2, 1.28, s * 1.2));
    for (let x = T0 + 0.6; x < T1; x += 1.3) v.add(box(0.1, 0.07, 0.02, MAT.indicator, x, 1.28, s * 1.235));
    for (let k = 0; T0 + 0.3 + k * 0.5 < T1 - 0.2; k++) v.add(box(0.24, 0.05, 0.015, k % 2 ? MAT.taillight : MAT.white, T0 + 0.3 + k * 0.5, 1.19, s * 1.232));
  });
  // Tay quay chân chống
  v.add(box(0.05, 0.05, 0.35, MAT.dark, -2.2, 0.75, -0.95));
  v.add(box(0.05, 0.25, 0.05, MAT.dark, -2.2, 0.65, -1.12));
  // Sàn đi lại sau cabin (tôn gân) + hộp đồ nghề + 3 ống hơi/điện xoắn nối sang rơ moóc
  const steelPlate = paint(0xadb5bd, { rough: 0.35, metal: 0.8 });
  v.add(box(0.9, 0.05, 1.7, steelPlate, 1.0, 1.08, 0));
  v.add(rbox(0.8, 0.45, 0.5, steelPlate, 1.1, 0.75, 0.95, 0.04));
  [[0xd62828, -0.25], [0x1d4ed8, 0], [0x111111, 0.25]].forEach(([c, z]) => coilHose(v, [1.5, 2.3, z], [C1 + 0.05, 2.0, z], c));

  // Cửa sau 2 cánh, mở ra 2 bên
  v.add(box(0.02, H - 0.2, W - 0.15, MAT.black, C0 - 0.005, Y0 + H / 2, 0));
  [-1, 1].forEach((s) => {
    const hinge = new THREE.Group();
    hinge.position.set(C0 - 0.03, Y0 + H / 2, s * (W / 2 - 0.05));
    const leaf = new THREE.Group();
    leaf.add(box(0.06, H - 0.2, W / 2 - 0.08, cmat, 0, 0, -s * (W / 4 - 0.02)));
    [0.25, 0.75].forEach((f) => leaf.add(cyl(0.03, H - 0.3, MAT.chrome, -0.06, 0, -s * f * (W / 2 - 0.1), { seg: 8 })));
    leaf.add(box(0.06, 0.06, 0.2, MAT.chrome, -0.08, -0.2, -s * 0.5));
    [-0.9, 0.9].forEach((y) => leaf.add(box(0.05, 0.12, 0.2, MAT.dark, -0.04, y, -s * 0.06)));   // bản lề
    if (s > 0) {                            // mã số container + tấm kiểm định trên cánh phải
      const code = sign("TGXU 204518 3", 0.9, 0.18, { w: 512, h: 102, bg: "#2a9d8f", color: "#ffffff", font: "bold 64px Consolas, monospace" });
      code.position.set(-0.035, 0.85, -s * 0.6);
      code.rotation.y = -Math.PI / 2;
      leaf.add(code);
      leaf.add(box(0.02, 0.2, 0.3, MAT.chrome, -0.035, 0.45, -s * 0.6));
    }
    hinge.add(leaf);
    v.add(hinge);
    v.userData.poses.push((a) => { hinge.rotation.y = s * a * 1.9; });
  });
  // Thanh chống chui gầm phía sau
  [-0.7, 0.7].forEach((z) => v.add(box(0.1, 0.45, 0.1, MAT.dark, T0 + 0.25, 0.85, z)));
  v.add(box(0.15, 0.15, 2.3, MAT.dark, T0 + 0.2, 0.55, 0));
  [-1, 1].forEach((s) => v.add(box(0.02, 0.1, 0.4, MAT.taillight, T0 + 0.12, 0.55, s * 0.7)));
  rearEnd(v, T0 + 0.02, 2.5, 0.95);
  return v;
}

// 3. Xe ben: thùng nâng lên nhờ piston, cửa sau tự mở, có đống cát trong thùng
function dumpTruck({ color = 0xe63946, bed = 0xe9c46a } = {}) {
  const v = newVehicle("dump");
  chassis(v, -3.4, 3.9);
  const cab = truckCab(color);
  cab.position.x = 1.6;
  v.add(cab);
  axle(v, 3.0);
  rearAxle(v, -1.6);
  rearAxle(v, -2.7);
  fuelTank(v, 0.5);
  underbody(v, 0.5);
  mudflaps(v, 2.3);
  mudflaps(v, -3.3);

  const hinge = new THREE.Group();
  hinge.position.set(-3.45, 1.15, 0);
  const bmat = paint(bed, { rough: 0.5, metal: 0.2 });
  const dark = paint(new THREE.Color(bed).multiplyScalar(0.75).getHex(), { rough: 0.5, metal: 0.2 });
  const L = 4.85, W = 2.45, H = 1.35;
  hinge.add(box(L, 0.14, W, bmat, L / 2, 0.07, 0));
  [-1, 1].forEach((s) => {
    hinge.add(box(L, H, 0.1, bmat, L / 2, H / 2, s * (W / 2 - 0.05)));
    for (let x = 0.5; x < L; x += 0.75) hinge.add(box(0.1, H, 0.08, dark, x, H / 2, s * (W / 2 + 0.02)));
    hinge.add(box(L, 0.1, 0.16, dark, L / 2, H, s * (W / 2)));
  });
  hinge.add(box(0.12, H + 0.65, W, bmat, L - 0.06, (H + 0.65) / 2, 0));       // vách trước cao
  hinge.add(box(0.9, 0.08, W, bmat, L + 0.4, H + 0.65, 0));                    // mái che cabin
  const sand = sphere(1, paint(0xc8a97e, { rough: 1, metal: 0 }), L / 2 + 0.2, H - 0.25, 0, 14);
  sand.scale.set(2.1, 0.55, 1.05);
  hinge.add(sand);
  // Đá cục trên đống cát
  const stone = paint(0x8d8478, { rough: 1, metal: 0 });
  [[1.7, 0.4, 0.13], [2.6, -0.5, 0.16], [3.2, 0.3, 0.11], [2.2, 0.1, 0.14], [1.4, -0.35, 0.1]].forEach(([x, z, r]) => {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r), stone);
    rock.position.set(x, H + 0.22 - Math.abs(x - 2.6) * 0.18, z);
    rock.rotation.set(x, z, r * 10);
    hinge.add(rock);
  });
  // Gân chéo giữa các gân đứng trên thành thùng
  [-1, 1].forEach((s) => {
    for (let k = 0; 0.5 + (k + 1) * 0.75 < L; k++) {
      const x = 0.5 + k * 0.75;
      const br = box(Math.hypot(0.75, H - 0.2), 0.07, 0.05, dark, x + 0.375, H / 2, s * (W / 2 + 0.01));
      br.rotation.z = Math.atan2(H - 0.2, 0.75) * (k % 2 ? 1 : -1);
      hinge.add(br);
    }
    // Khoá cửa sau
    hinge.add(box(0.12, 0.2, 0.08, MAT.chrome, 0.08, 0.2, s * (W / 2 + 0.05)));
    hinge.add(box(0.2, 0.05, 0.06, MAT.chrome, 0.08, 0.35, s * (W / 2 + 0.05)));
  });
  // Thang leo ở góc trước bên trái
  for (let y = 0.25; y < H; y += 0.3) hinge.add(box(0.35, 0.04, 0.04, MAT.chrome, L - 0.35, y, -W / 2 - 0.08));
  // Dầm đỡ dưới đáy thùng (thấy khi nâng thùng)
  [-0.6, 0.6].forEach((z) => hinge.add(box(L, 0.16, 0.14, MAT.dark, L / 2, -0.08, z)));
  // Cuộn bạt che trên vách trước + 2 tay đòn kéo bạt
  hinge.add(cyl(0.13, W + 0.1, paint(0x2d6a4f, { rough: 0.8, metal: 0 }), L - 0.15, H + 0.78, 0, { axis: "z", seg: 14 }));
  [-1, 1].forEach((s) => {
    const arm = box(0.06, 1.1, 0.06, MAT.dark, L - 0.6, H + 0.3, s * (W / 2 + 0.12));
    arm.rotation.z = 0.8;
    hinge.add(arm);
  });
  // Cửa sau: bản lề ở mép trên
  const gate = new THREE.Group();
  gate.position.set(-0.02, H, 0);
  gate.add(box(0.1, H, W, dark, 0, -H / 2, 0));
  gate.add(box(0.12, 0.08, W, MAT.chrome, -0.02, -H + 0.1, 0));
  hinge.add(gate);
  v.add(hinge);

  const pist = piston(0);
  v.add(pist);
  v.userData.poses.push((a) => {
    const ang = a * 0.8;
    hinge.rotation.z = ang;
    gate.rotation.z = -a * 0.75;
    const px = 3.6, c = Math.cos(ang), s = Math.sin(ang);   // điểm piston gắn trên thùng
    pist.userData.set(0.95, 0.95, hinge.position.x + px * c, hinge.position.y + px * s);
  });
  v.userData.poses.forEach((fn) => fn(0));
  rearEnd(v, -3.5);
  return v;
}

// 4. Máy xúc: bánh xích, tháp quay, cần - tay - gầu cử động khi đào
function excavator({ color = 0xf9c74f } = {}) {
  const v = newVehicle("excavator");
  const body = paint(color, { rough: 0.45, metal: 0.2 });
  const darkBody = paint(new THREE.Color(color).multiplyScalar(0.7).getHex());

  // Bánh xích 2 bên
  [-1, 1].forEach((s) => {
    const z = s * 1.15;
    v.add(box(3.6, 0.45, 0.45, MAT.dark, 0, 0.5, z));
    v.add(box(3.9, 0.1, 0.65, MAT.rubber, 0, 0.92, z));
    v.add(box(3.9, 0.1, 0.65, MAT.rubber, 0, 0.05, z));
    [-1.95, 1.95].forEach((x) => {
      v.add(cyl(0.48, 0.65, MAT.rubber, x, 0.48, z, { axis: "z", seg: 24 }));
      const sp = new THREE.Group();                // bánh sao kéo xích (quay khi xe chạy)
      sp.position.set(x, 0.48, z);
      sp.add(cyl(0.36, 0.67, MAT.dark, 0, 0, 0, { axis: "z", seg: 12 }));
      sp.add(box(0.62, 0.1, 0.69, MAT.chrome), box(0.1, 0.62, 0.69, MAT.chrome));
      v.add(sp);
      v.userData.wheels.push({ userData: { spin: sp, R: 0.36 } });
    });
    for (let x = -1.5; x <= 1.5; x += 0.6) v.add(cyl(0.17, 0.5, MAT.chrome, x, 0.28, z, { axis: "z", seg: 12 }));
    for (let x = -1.85; x <= 1.85; x += 0.26) {
      v.add(box(0.1, 0.05, 0.66, MAT.black, x, 0.99, z));
      v.add(box(0.1, 0.05, 0.66, MAT.black, x, -0.0, z));
    }
  });
  v.add(box(1.8, 0.5, 1.9, MAT.dark, 0, 0.75, 0));

  // Tháp quay
  const turret = new THREE.Group();
  turret.position.y = 1.05;
  v.add(turret);
  turret.add(cyl(0.9, 0.2, MAT.dark, 0, 0.05, 0, { seg: 24 }));
  turret.add(rbox(3.3, 1.0, 2.6, body, -0.35, 0.65, 0, 0.12));
  turret.add(rbox(0.75, 1.15, 2.6, darkBody, -2.1, 0.7, 0, 0.2));      // đối trọng
  for (let i = 0; i < 3; i++) turret.add(box(0.03, 0.12, 2.0, MAT.black, -2.48, 0.45 + i * 0.25, 0));
  for (let i = 0; i < 6; i++) turret.add(box(0.12, 0.03, 1.0, MAT.black, -1.6 + i * 0.22, 1.16, 0.6));   // cửa gió máy
  turret.add(cyl(0.08, 1.0, MAT.dark, -1.0, 1.55, 0.95, { seg: 10 }));                                    // ống xả
  [-1.1, 0.4].forEach((x) => turret.add(box(0.05, 0.4, 0.05, MAT.chrome, x, 1.35, 1.25)));                // tay vịn
  turret.add(box(1.55, 0.05, 0.05, MAT.chrome, -0.35, 1.55, 1.25));

  // Cabin: khung + kính + ghế + cần điều khiển
  const cz = -0.65, cx0 = 0.15, cx1 = 1.3, cy0 = 1.15, cy1 = 2.95;
  turret.add(rbox(cx1 - cx0, 0.12, 1.15, body, (cx0 + cx1) / 2, cy1, cz, 0.05));
  [[cx0, -1], [cx0, 1], [cx1, -1], [cx1, 1]].forEach(([x, s]) =>
    turret.add(box(0.08, cy1 - cy0, 0.08, body, x, (cy0 + cy1) / 2, cz + s * 0.55)));
  turret.add(box(0.03, cy1 - cy0 - 0.1, 1.05, MAT.glass, cx1, (cy0 + cy1) / 2, cz));
  turret.add(box(0.03, cy1 - cy0 - 0.1, 1.05, MAT.glass, cx0, (cy0 + cy1) / 2, cz));
  [-1, 1].forEach((s) => turret.add(box(cx1 - cx0, cy1 - cy0 - 0.1, 0.03, MAT.glass, (cx0 + cx1) / 2, (cy0 + cy1) / 2, cz + s * 0.55)));
  turret.add(rbox(0.5, 0.15, 0.5, paint(0x343a40), 0.6, cy0 + 0.45, cz, 0.05));
  seatAt(turret, 0.55, cy0 + 0.53, cz);
  turret.add(rbox(0.12, 0.7, 0.5, paint(0x343a40), 0.35, cy0 + 0.8, cz, 0.05));
  [-0.3, 0.3].forEach((dz) => {
    turret.add(cyl(0.025, 0.3, MAT.black, 0.9, cy0 + 0.55, cz + dz, { seg: 6 }));
    turret.add(sphere(0.05, MAT.taillight, 0.9, cy0 + 0.72, cz + dz, 8));
  });
  turret.add(box(0.08, 0.1, 0.25, MAT.headlight, cx1 + 0.04, cy1 - 0.15, cz));                           // đèn làm việc
  turret.add(box(0.12, 0.1, 0.12, glow(0xffa62b, 1), -1.6, 1.25, -0.9));                                 // đèn quay
  const beacon = turret.children[turret.children.length - 1];
  // Lưới bảo vệ kính trước cabin, gạt mưa, gương trên tay vịn, chữ model bên hông
  for (let k = -2; k <= 2; k++) turret.add(box(0.03, cy1 - cy0 - 0.3, 0.03, MAT.dark, cx1 + 0.06, (cy0 + cy1) / 2, cz + k * 0.2));
  const wip = box(0.02, 0.6, 0.03, MAT.black, cx1 + 0.03, cy0 + 0.75, cz - 0.15);
  wip.rotation.x = 0.4;
  turret.add(wip);
  turret.add(rbox(0.1, 0.3, 0.2, MAT.black, 0.4, 1.7, 1.33, 0.03));
  const model = sign("TGX 320", 1.1, 0.26, { w: 512, h: 121, bg: "#" + new THREE.Color(color).getHexString(), color: "#111111", font: "bold 90px Segoe UI, sans-serif" });
  model.position.set(-0.6, 0.75, 1.305);
  turret.add(model);
  // Sọc cảnh báo vàng đen trên đối trọng
  const warn = chevronPanel(1.6, 0.25, "#111111", "#ffd166");
  warn.position.set(-2.485, 0.95, 0);
  warn.rotation.y = -Math.PI / 2;
  turret.add(warn);
  // Bậc lên trên khung xích + nắp bánh dẫn hướng
  [-1, 1].forEach((s) => {
    v.add(box(0.5, 0.05, 0.3, MAT.chrome, 1.0, 1.0, s * 1.55));
    [-1.95, 1.95].forEach((x) => v.add(cyl(0.2, 0.05, MAT.chrome, x, 0.48, s * 1.49, { axis: "z", seg: 12 })));
  });

  // Cần (boom) -> tay (stick) -> gầu (bucket), mỗi khớp là một group xoay quanh z
  const yb = paint(color, { rough: 0.45, metal: 0.25 });
  const beam = (x1, y1, x2, y2, t, mat) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const m = box(len, t, 0.4, mat, (x1 + x2) / 2, (y1 + y2) / 2, 0);
    m.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    return m;
  };
  const boom = new THREE.Group();
  boom.position.set(1.0, 0.9, 0.45);
  turret.add(boom);
  boom.add(beam(0, 0, 1.9, 2.0, 0.5, yb), beam(1.9, 2.0, 3.6, 1.6, 0.45, yb));
  boom.add(cyl(0.2, 0.5, MAT.dark, 0, 0, 0, { axis: "z", seg: 12 }));
  boom.add(beam(0.4, -0.3, 1.4, 1.5, 0.12, MAT.chrome));                       // piston cần (trang trí)
  boom.add(beam(0.3, -0.3, 1.4, 1.2, 0.2, MAT.dark));                          // vỏ piston
  [-0.13, 0.13].forEach((dz) => {                                              // 2 ống dầu thuỷ lực dọc cần
    const h1 = beam(0.2, 0.32, 1.9, 2.32, 0.05, MAT.black), h2 = beam(1.9, 2.32, 3.5, 1.92, 0.05, MAT.black);
    h1.position.z = h2.position.z = dz;
    h1.scale.z = h2.scale.z = 0.12;
    boom.add(h1, h2);
  });
  const stick = new THREE.Group();
  stick.position.set(3.6, 1.6, 0);
  boom.add(stick);
  stick.add(beam(0, 0, 0.35, -2.3, 0.38, yb));
  stick.add(beam(-0.25, 0.4, 0.05, -1.4, 0.1, MAT.chrome));
  stick.add(cyl(0.16, 0.48, MAT.dark, 0, 0, 0, { axis: "z", seg: 12 }));
  const bucket = new THREE.Group();
  bucket.position.set(0.35, -2.3, 0);
  stick.add(bucket);
  const steel = new THREE.MeshStandardMaterial({ color: 0x6c757d, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
  const outline = [[0.05, 0], [-0.3, -0.5], [-0.05, -0.95], [0.75, -0.9]];   // mặt cắt gầu: lưng cong, miệng ở phía +x
  for (let i = 0; i < outline.length - 1; i++) {
    const [x1, y1] = outline[i], [x2, y2] = outline[i + 1];
    const plate = box(Math.hypot(x2 - x1, y2 - y1), 0.07, 0.9, steel, (x1 + x2) / 2, (y1 + y2) / 2, 0);
    plate.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    bucket.add(plate);
  }
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  [-1, 1].forEach((s) => {
    const side = new THREE.Mesh(new THREE.ShapeGeometry(shape), steel);
    side.position.z = s * 0.45;
    side.castShadow = true;
    bucket.add(side);
  });
  for (let i = -2; i <= 2; i++) {
    const tooth = cone(0.06, 0.25, MAT.dark, 0.85, -0.9, i * 0.18, 6);
    tooth.rotation.z = -Math.PI / 2;
    bucket.add(tooth);
  }
  bucket.add(cyl(0.12, 0.5, MAT.dark, 0, 0, 0, { axis: "z", seg: 10 }));

  v.userData.poses.push((a, dt, t) => {
    const k = Math.sin(t * 1.4);
    turret.rotation.y = a * Math.sin(t * 0.5) * 0.5;
    boom.rotation.z = 0.05 + a * 0.3 * k;                      // tư thế nghỉ: gầu nằm trên mặt đất
    stick.rotation.z = 0.25 + a * (0.4 - 0.55 * k);
    bucket.rotation.z = 0.5 + a * (0.7 * Math.sin(t * 1.4 + 1) - 0.3);
    beacon.material.emissiveIntensity = a > 0.05 ? (Math.sin(t * 10) > 0 ? 2 : 0.2) : 0.6;
  });
  v.userData.poses.forEach((fn) => fn(0, 0, 0));
  return v;
}

// 5. Xe trộn bê tông: bồn trộn có sọc xoắn, luôn quay chậm; khi bật thì quay nhanh và hạ máng đổ
function mixerTruck({ color = 0xf77f00 } = {}) {
  const v = newVehicle("mixer");
  chassis(v, -3.7, 3.9);
  const cab = truckCab(color);
  cab.position.x = 1.6;
  v.add(cab);
  axle(v, 3.0);
  rearAxle(v, -1.55);
  rearAxle(v, -2.65);
  fuelTank(v, 0.6);
  mudflaps(v, 2.3);
  mudflaps(v, -3.3);
  v.add(box(5.3, 0.2, 1.4, MAT.dark, -1.0, 1.05, 0));   // sàn đỡ bồn

  // Bồn trộn: tiện tròn (lathe) có texture sọc chéo -> nhìn như sọc xoắn khi quay
  const prof = [[0.05, -2.6], [0.5, -2.45], [1.05, -1.8], [1.28, -0.6], [1.22, 0.6], [0.85, 1.9], [0.5, 2.45], [0.45, 2.6]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e9ecef";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#" + new THREE.Color(color).getHexString();
  ctx.lineWidth = 34;
  for (let i = -4; i < 8; i++) { ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64 + 256, 256); ctx.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  const drumGeo = new THREE.LatheGeometry(prof, 40);
  drumGeo.rotateZ(Math.PI / 2);                    // trục bồn nằm dọc xe, đuôi bồn về phía -x
  const drumMesh = new THREE.Mesh(drumGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.3 }));
  drumMesh.castShadow = true;
  const drum = new THREE.Group();                  // nghiêng: đuôi cao hơn đầu
  drum.position.set(-1.1, 2.45, 0);
  drum.rotation.z = -0.16;
  const spinner = new THREE.Group();
  spinner.add(drumMesh);
  spinner.add(cyl(0.48, 0.15, MAT.dark, -2.55, 0, 0, { axis: "x", seg: 20 }));   // miệng bồn
  drum.add(spinner);
  v.add(drum);
  // Giá đỡ bồn
  v.add(box(0.3, 1.0, 1.6, MAT.dark, 1.1, 1.65, 0));
  v.add(box(0.3, 1.5, 1.8, MAT.dark, -3.2, 1.85, 0));
  v.add(cyl(0.28, 1.2, MAT.chrome, -0.6, 1.45, -1.0, { axis: "x", seg: 16 }));  // bình nước bên hông
  // Phễu nạp + máng đổ ở đuôi
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.22, 0.6, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x6c757d, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide }));
  hopper.position.set(-3.75, 3.35, 0);
  hopper.castShadow = true;
  v.add(hopper);
  const chute = new THREE.Group();
  chute.position.set(-3.75, 2.75, 0);
  const trough = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.6, 12, 1, true, 0, Math.PI), hopper.material);
  trough.rotation.z = Math.PI / 2;
  trough.rotation.y = Math.PI / 2;
  trough.position.x = -0.8;
  chute.add(trough);
  v.add(chute);
  // Thang leo phía sau
  [-0.35, 0.35].forEach((z) => v.add(box(0.05, 2.4, 0.05, MAT.chrome, -3.45, 2.0, z + 0.7)));
  for (let y = 1.0; y < 3.1; y += 0.3) v.add(box(0.05, 0.04, 0.7, MAT.chrome, -3.45, y, 0.7));
  // Vành lăn ôm bồn + 2 con lăn đỡ, mô-tơ quay bồn phía trước, máng nối dự phòng bên hông
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.28, 0.06, 8, 40), MAT.dark);
  ring.rotation.y = Math.PI / 2;
  ring.position.x = -1.4;
  drum.add(ring);
  [-0.6, 0.6].forEach((z) => v.add(cyl(0.16, 0.2, MAT.chrome, -2.9, 1.25, z, { axis: "z", seg: 12 })));
  drum.add(cyl(0.32, 0.5, MAT.dark, 2.8, 0, 0, { axis: "x", seg: 16 }));
  drum.add(cyl(0.2, 0.2, MAT.chrome, 3.1, 0, 0, { axis: "x", seg: 12 }));
  [1.4, 1.75].forEach((y, k) => {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 10, 1, true, 0, Math.PI), hopper.material);
    sp.rotation.z = Math.PI / 2;
    sp.position.set(-2.3 + k * 0.2, y, 1.15);
    v.add(sp);
  });
  // Chắn bùn sau + sọc phản quang đuôi
  fender(v, -2.1, { half: 0.84, width: 0.75, arc: 0.7 });
  chevron(v, 0.5, 0.25, -3.83, 0.95, 0.9, "rear");
  chevron(v, 0.5, 0.25, -3.83, 0.95, -0.9, "rear");
  rearEnd(v, -3.75);

  v.userData.poses.push((a, dt) => {
    spinner.rotation.x += dt * (0.8 + a * 3);
    chute.rotation.y = a * 1.2;
    chute.rotation.z = -a * 0.45;
  });
  return v;
}

// Đèn nháy luân phiên: mats = [vật liệu A, vật liệu B]; fast = nháy nhanh (khi bật hoạt động)
function flashLights(mats, t, fast) {
  const on = Math.sin(t * (fast ? 14 : 4)) > 0;
  mats[0].emissiveIntensity = on ? 2.2 : 0.15;
  mats[1].emissiveIntensity = on ? 0.15 : 2.2;
}

// Dàn đèn ưu tiên trên nóc (đỏ - xanh). Trả về [đèn đỏ, đèn xanh]
function lightBar(v, x, y, width = 1.4) {
  const red = glow(0xff1f3d, 1), blue = glow(0x1f6bff, 1);
  v.add(rbox(0.35, 0.12, width + 0.1, MAT.dark, x, y, 0, 0.04));
  v.add(rbox(0.3, 0.16, width / 2 - 0.05, red, x, y + 0.12, -width / 4, 0.06));
  v.add(rbox(0.3, 0.16, width / 2 - 0.05, blue, x, y + 0.12, width / 4, 0.06));
  return [red, blue];
}

// Hàng ghế nhìn qua kính
function seats(v, xs, zs, y, color = 0x1d3557) {
  xs.forEach((x) => zs.forEach((z) => {
    v.add(rbox(0.45, 0.12, 0.45, paint(color), x, y, z, 0.04));
    v.add(rbox(0.1, 0.55, 0.45, paint(color), x - 0.2, y + 0.3, z, 0.04));
  }));
}

// 6. Xe cẩu: 4 trục, chân chống 2 bên, mâm xoay + cần cẩu ống lồng + móc cẩu
function craneTruck({ color = 0xfb8500, cabColor = 0xfb8500 } = {}) {
  const v = newVehicle("crane");
  chassis(v, -4.2, 3.9);
  const cab = truckCab(cabColor);
  cab.position.x = 1.6;
  v.add(cab);
  axle(v, 3.0);
  [-0.9, -2.0, -3.1].forEach((x) => rearAxle(v, x, { guard: false }));
  fuelTank(v, 0.6);
  mudflaps(v, -3.7);
  const yel = paint(color, { rough: 0.45, metal: 0.25 });
  v.add(box(5.6, 0.45, 2.4, yel, -1.45, 1.2, 0));                         // sàn xe cẩu
  for (let x = -3.9; x < 1.2; x += 0.6) [-1, 1].forEach((s) => v.add(box(0.3, 0.05, 0.02, MAT.black, x, 1.2, s * 1.21)));

  // Chân chống: dầm thò ra 2 bên + chân đế hạ xuống đất
  const legs = [];
  [-0.4, -3.75].forEach((x) => [-1, 1].forEach((s) => {
    const g = new THREE.Group();
    g.position.set(x, 1.1, s * 1.0);
    g.add(box(0.35, 0.3, 1.0, yel, 0, 0, s * 0.3));
    const foot = new THREE.Group();
    foot.position.z = s * 0.75;
    foot.add(box(0.18, 0.9, 0.18, MAT.dark, 0, -0.45, 0));
    foot.add(cyl(0.3, 0.08, MAT.dark, 0, -0.9, 0, { seg: 16 }));
    g.add(foot);
    v.add(g);
    legs.push({ g, foot, s });
  }));

  // Mâm xoay + cabin điều khiển + cần cẩu
  const turn = new THREE.Group();
  turn.position.set(-2.9, 1.45, 0);
  v.add(turn);
  turn.add(cyl(1.0, 0.3, MAT.dark, 0, 0.15, 0, { seg: 28 }));
  turn.add(rbox(2.0, 1.0, 1.9, yel, -0.3, 0.8, 0, 0.12));
  turn.add(rbox(1.0, 1.1, 0.8, yel, 0.1, 1.5, -0.6, 0.08));                // cabin điều khiển
  turn.add(box(0.03, 0.8, 0.7, MAT.glass, 0.61, 1.55, -0.6));
  turn.add(box(0.8, 0.8, 0.03, MAT.glass, 0.1, 1.55, -1.01));
  turn.add(rbox(0.7, 0.6, 1.9, paint(0x343a40), -1.1, 0.9, 0, 0.1));      // đối trọng
  const boom = new THREE.Group();
  boom.position.set(0.0, 2.0, 0.35);
  turn.add(boom);
  const s1 = box(4.6, 0.6, 0.55, yel, 2.3, 0, 0);
  const s2 = box(4.2, 0.46, 0.42, paint(0xffb703, { rough: 0.45, metal: 0.25 }), 2.2, 0, 0);
  const s3 = box(3.8, 0.34, 0.3, paint(0xffd166, { rough: 0.45, metal: 0.25 }), 2.0, 0, 0);
  boom.add(s1, s2, s3);
  boom.add(cyl(0.3, 0.7, MAT.dark, 0, 0, 0, { axis: "z", seg: 16 }));
  const lift = piston(0.35);
  turn.add(lift);
  // Móc cẩu treo ở đầu cần, luôn thẳng đứng
  const hanger = new THREE.Group();
  s3.add(hanger);
  hanger.position.x = 1.9;
  const rope = cyl(0.025, 1, MAT.black, 0, -0.5, 0, { seg: 6 });
  const hook = new THREE.Group();
  hook.add(rbox(0.35, 0.4, 0.3, paint(0xe63946), 0, 0, 0, 0.06));
  const hk = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 16, Math.PI * 1.5), MAT.dark);
  hk.position.y = -0.35;
  hook.add(hk);
  hanger.add(rope, hook);
  v.add(box(0.25, 1.8, 0.25, MAT.dark, 1.35, 2.2, 0.35));                 // giá đỡ cần sau cabin
  // Chữ tải trọng trên cần, ròng rọc đầu cần, puli trên móc
  [-1, 1].forEach((side) => {
    const cap = sign("TGX · 50T", 1.6, 0.3, { w: 512, h: 96, bg: "#fb8500", color: "#111111", font: "bold 72px Segoe UI, sans-serif" });
    cap.position.set(1.2, 0, side * 0.28);
    if (side < 0) cap.rotation.y = Math.PI;
    s1.add(cap);
  });
  s3.add(cyl(0.2, 0.36, MAT.chrome, 1.85, 0, 0, { axis: "z", seg: 16 }));
  hook.add(cyl(0.12, 0.32, MAT.chrome, 0, 0.12, 0, { axis: "z", seg: 14 }));
  // Đối trọng nhiều tấm, sọc cảnh báo trên đầu dầm chân chống, thang leo sau xe
  for (let i = 0; i < 4; i++) turn.add(box(0.72, 0.03, 1.92, MAT.black, -1.1, 0.68 + i * 0.15, 0));
  legs.forEach(({ g, s }) => {
    const c = chevronPanel(0.35, 0.3, "#111111", "#ffd166");
    c.position.set(0, 0, s * 0.81);
    if (s < 0) c.rotation.y = Math.PI;
    g.add(c);
  });
  for (let y = 0.5; y < 1.4; y += 0.28) v.add(box(0.05, 0.04, 0.5, MAT.chrome, -4.3, y, 0.7));

  v.userData.poses.push((a) => {
    const out = Math.min(a * 1.6, 1), up = Math.max(a * 1.6 - 0.6, 0);   // chân chống ra trước, rồi mới nâng cần
    legs.forEach(({ g, foot, s }) => { g.position.z = s * (1.0 + out * 0.9); foot.scale.y = 0.25 + out * 0.75; });
    turn.rotation.y = up * 1.3;
    const ang = up * 0.95;
    boom.rotation.z = ang;
    s2.position.x = 2.2 + up * 2.6;
    s3.position.x = 2.0 + up * 4.8;
    const ropeLen = 0.8 + up * 2.5;
    hanger.rotation.z = -ang;
    rope.scale.y = ropeLen;
    rope.position.y = -ropeLen / 2;
    hook.position.y = -ropeLen - 0.2;
    lift.userData.set(0.9, 0.7, 2.0 * Math.cos(ang), 2.0 + 2.0 * Math.sin(ang) - 0.2);
  });
  v.userData.poses.forEach((fn) => fn(0));
  rearEnd(v, -4.25);
  return v;
}

// 7. Xe buýt: thân dài, dãy cửa sổ thấy ghế bên trong, bảng tuyến phát sáng, 2 cửa trượt mở
function bus({ color = 0xffbe0b, stripe = 0xfb5607 } = {}) {
  const v = newVehicle("bus");
  const X0 = -5.2, X1 = 5.2, W = 2.5, Y0 = 0.45, H = 2.85;
  const body = paint(color, { rough: 0.35, metal: 0.3 });
  v.add(rbox(X1 - X0, 1.15, W, body, 0, Y0 + 0.575, 0, 0.15));                 // thân dưới cửa sổ
  v.add(rbox(X1 - X0, 0.45, W, body, 0, Y0 + H - 0.225, 0, 0.15));             // phần mái
  v.add(box(X1 - X0 - 0.1, 0.18, W + 0.02, paint(stripe), 0, Y0 + 0.95, 0));
  v.add(rbox(3.2, 0.35, 1.6, MAT.white, -0.5, Y0 + H + 0.15, 0, 0.12));       // máy lạnh trên nóc
  // Dãy kính 2 bên + cột
  const gy = Y0 + 1.15 + (H - 1.6) / 2;
  [-1, 1].forEach((s) => {
    v.add(box(X1 - X0 - 0.5, H - 1.6, 0.04, MAT.glass, 0, gy, s * (W / 2 - 0.03)));
    for (let x = X0 + 0.3; x < X1; x += 1.15) v.add(box(0.1, H - 1.6, 0.06, MAT.dark, x, gy, s * (W / 2 - 0.02)));
  });
  v.add(box(0.12, H - 1.6, W, body, X0 + 0.06, gy, 0));
  v.add(box(0.04, H - 1.4, W - 0.2, MAT.glass, X1 - 0.03, gy - 0.1, 0));      // kính lái
  seats(v, [-4.2, -3.2, -2.2, -1.2, 1.4, 2.4], [-0.75, -0.3, 0.75], Y0 + 0.75);
  v.add(rbox(0.12, 0.6, 0.6, MAT.dark, X1 - 0.6, Y0 + 1.4, -0.7, 0.05));     // ghế tài
  seatAt(v, X1 - 0.5, Y0 + 1.05, -0.7);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 24), MAT.black);
  steer.position.set(X1 - 0.35, Y0 + 1.35, -0.7);
  steer.rotation.set(0, Math.PI / 2, 0.9);
  v.add(steer);
  // Bảng tuyến
  const dest = sign("TUYẾN 01 · TRUNG TÂM", 2.0, 0.3, { w: 1024, h: 154, bg: "#111", color: "#ffb703", font: "bold 78px Segoe UI, sans-serif", glow: 1 });
  dest.position.set(X1 + 0.01, Y0 + H - 0.3, 0);
  dest.rotation.y = Math.PI / 2;
  v.add(dest);
  // Mặt trước
  [-1, 1].forEach((s) => {
    v.add(rbox(0.08, 0.2, 0.45, MAT.headlight, X1 + 0.02, Y0 + 0.5, s * (W / 2 - 0.4), 0.05));
    v.add(box(0.06, 0.1, 0.18, MAT.indicator, X1 + 0.02, Y0 + 0.75, s * (W / 2 - 0.3)));
    v.add(box(0.5, 0.05, 0.05, MAT.dark, X1 + 0.1, Y0 + 2.2, s * (W / 2 - 0.05)));
    v.add(rbox(0.1, 0.45, 0.15, MAT.black, X1 + 0.35, Y0 + 1.95, s * (W / 2 + 0.05), 0.04));
  });
  v.add(rbox(0.25, 0.3, W + 0.04, MAT.dark, X1 + 0.05, Y0 + 0.12, 0, 0.06));
  plate(v, X1 + 0.19, Y0 + 0.12, "front", "51B-012.34");
  // Đuôi xe: lưới máy, đèn hậu
  for (let i = 0; i < 5; i++) v.add(box(0.04, 0.05, W - 0.6, MAT.dark, X0 - 0.01, Y0 + 0.4 + i * 0.12, 0));
  rearEnd(v, X0 - 0.02, W, Y0 + 0.4);
  // Hốc bánh + bánh
  [3.6, -3.0].forEach((x) => {
    [-1, 1].forEach((s) => v.add(cyl(0.68, 0.06, MAT.black, x, 0.55, s * (W / 2 + 0.001), { axis: "z", seg: 24 })));
    axle(v, x, { R: 0.55, half: 1.12, width: x < 0 ? 0.34 : 0.4, dual: x < 0 });
  });
  // Nội thất: cột vịn đứng, thanh vịn trần, màn hình báo trạm
  [4.0, 1.0, -0.4].forEach((x) => [-0.3, 0.55].forEach((z) => v.add(cyl(0.025, H - 0.65, paint(0xffd166, { rough: 0.3, metal: 0.6 }), x, Y0 + (H - 0.45) / 2 + 0.1, z, { seg: 8 }))));
  [-0.5, 0.5].forEach((z) => v.add(cyl(0.02, X1 - X0 - 1.5, MAT.chrome, -0.3, Y0 + H - 0.55, z, { axis: "x", seg: 8 })));
  const screen = sign("TRẠM KẾ: CHỢ LỚN", 0.9, 0.18, { w: 512, h: 102, bg: "#111", color: "#38bdf8", font: "bold 56px Segoe UI, sans-serif", glow: 1 });
  screen.position.set(X1 - 0.8, Y0 + H - 0.6, 0);
  screen.rotation.y = -Math.PI / 2;
  v.add(screen);
  // Nắp thông gió trên mái, bảng tuyến sau + số tuyến bên hông, quảng cáo thân xe
  [3.2, -3.6].forEach((x) => v.add(rbox(0.7, 0.12, 0.7, paint(0xdee2e6), x, Y0 + H + 0.04, 0, 0.04)));
  const back = sign("01", 0.6, 0.3, { w: 256, h: 128, bg: "#111", color: "#ffb703", font: "bold 100px Segoe UI, sans-serif", glow: 1 });
  back.position.set(X0 - 0.01, Y0 + H - 0.3, 0);
  back.rotation.y = -Math.PI / 2;
  v.add(back);
  sideLogo(v, "01", X1 - 1.6, Y0 + H - 0.22, 0.5, 0.28, { bg: "#111", color: "#ffb703", glow: 1, z: W / 2 + 0.01 });
  sideLogo(v, "XE BUÝT XANH", -1.25, Y0 + 0.5, 1.8, 0.4, { bg: "#2d6a4f", color: "#ffffff", z: W / 2 + 0.01 });
  // Biển xe lăn trên cửa giữa, gương trong nhìn khoang khách
  const wc = sign("♿", 0.28, 0.28, { w: 128, h: 128, bg: "#1d4ed8", color: "#ffffff", font: "bold 100px Segoe UI Symbol, sans-serif" });
  wc.position.set(0.3, Y0 + 1.9, W / 2 + 0.07);
  v.add(wc);
  v.add(rbox(0.05, 0.15, 0.4, MAT.black, X1 - 0.15, Y0 + H - 0.65, 0.3, 0.03));
  // 2 cửa bên phải (+z): mỗi cửa 2 cánh trượt sang 2 bên
  const doors = [];
  [4.65, 0.3].forEach((dx) => {
    [-1, 1].forEach((k) => {
      const leaf = new THREE.Group();
      leaf.add(box(0.48, H - 0.4, 0.05, MAT.glass, 0, 0, 0));
      leaf.add(box(0.5, 0.06, 0.06, MAT.dark, 0, (H - 0.4) / 2, 0), box(0.5, 0.06, 0.06, MAT.dark, 0, -(H - 0.4) / 2, 0));
      leaf.position.set(dx + k * 0.25, Y0 + (H - 0.4) / 2 + 0.1, W / 2 + 0.03);
      v.add(leaf);
      doors.push({ leaf, x: dx + k * 0.25, k });
    });
    v.add(box(1.0, H - 0.4, 0.02, MAT.black, dx, Y0 + (H - 0.4) / 2 + 0.1, W / 2 + 0.002));
  });
  v.userData.poses.push((a) => doors.forEach(({ leaf, x, k }) => { leaf.position.x = x + k * a * 0.45; leaf.position.z = W / 2 + 0.03 + a * 0.08; }));
  return v;
}

// 8. Xe cứu hỏa: cabin đôi, khoang đồ cửa cuốn, đèn ưu tiên nháy, thang trên nóc nâng lên và dài ra
function fireTruck({ color = 0xd62828 } = {}) {
  const v = newVehicle("fire");
  chassis(v, -4.0, 3.9);
  const cab = truckCab(color, { L: 2.6 });
  cab.position.x = 1.3;
  v.add(cab);
  axle(v, 3.0);
  rearAxle(v, -1.9, { guard: false });
  rearAxle(v, -3.0, { guard: false });
  mudflaps(v, 2.3);
  const red = paint(color, { rough: 0.35, metal: 0.3 });
  const X0 = -4.0, X1 = 1.2, Y0 = 1.0, H = 1.95, W = 2.5;
  v.add(rbox(X1 - X0, H, W, red, (X0 + X1) / 2, Y0 + H / 2, 0, 0.08));
  // Khoang đồ có cửa cuốn bạc + sọc trắng
  [-1, 1].forEach((s) => {
    for (let i = 0; i < 4; i++) {
      const cx = X0 + 0.75 + i * 1.25;
      v.add(box(1.1, 1.2, 0.03, paint(0xced4da, { rough: 0.3, metal: 0.7 }), cx, Y0 + 1.05, s * (W / 2 + 0.01)));
      for (let k = 1; k < 6; k++) v.add(box(1.1, 0.02, 0.04, MAT.dark, cx, Y0 + 0.45 + k * 0.2, s * (W / 2 + 0.015)));
    }
    v.add(box(X1 - X0, 0.12, 0.03, MAT.white, (X0 + X1) / 2, Y0 + 0.3, s * (W / 2 + 0.012)));
  });
  v.add(cyl(0.4, 0.5, paint(0xffd166), -0.6, Y0 + 0.2, W / 2 + 0.1, { axis: "z", seg: 20 }));   // cuộn vòi
  const lights = lightBar(v, 3.3, 3.25, 1.6);
  // Súng phun nước trên nóc (xoay khi hoạt động)
  const cannon = new THREE.Group();
  cannon.position.set(0.5, Y0 + H, 0.6);
  cannon.add(cyl(0.18, 0.2, MAT.chrome, 0, 0.1, 0, { seg: 14 }));
  const barrel = cyl(0.07, 0.9, MAT.chrome, 0.3, 0.35, 0, { seg: 12, rTop: 0.05 });
  barrel.rotation.z = -1.0;
  cannon.add(barrel);
  v.add(cannon);
  // Bình dưỡng khí trong hốc hông, dải phản quang vàng, loa còi trên cản trước
  [-1, 1].forEach((s) => {
    if (s < 0) [0, 1, 2].forEach((k) => v.add(cyl(0.11, 0.6, paint(0xf1f3f5, { rough: 0.3, metal: 0.6 }), -1.1 + k * 0.25, Y0 - 0.05, s * (W / 2 - 0.15), { seg: 12 })));
    v.add(box(X1 - X0, 0.06, 0.02, paint(0xffd166, { rough: 0.3, metal: 0.1 }), (X0 + X1) / 2, Y0 + 1.75, s * (W / 2 + 0.012)));
    v.add(cyl(0.12, 0.15, MAT.chrome, 4.05, 0.82, s * 0.45, { axis: "x", seg: 14 }));
  });
  // Đuôi xe: sọc đỏ - vàng phản quang + 2 cuộn vòi
  chevron(v, W - 0.4, 0.45, X0 - 0.02, Y0 + 0.4, 0, "rear", "#d62828", "#ffd166");
  [-0.6, 0.6].forEach((z) => v.add(cyl(0.3, 0.35, paint(0xffd166), X0 + 0.4, Y0 + H + 0.32, z, { axis: "z", seg: 18 })));
  // Thang: mâm xoay ở đuôi, 2 đoạn thang lồng nhau nằm dọc nóc
  const turn = new THREE.Group();
  turn.position.set(-3.2, Y0 + H, 0);
  v.add(turn);
  turn.add(cyl(0.7, 0.25, MAT.chrome, 0, 0.12, 0, { seg: 24 }));
  turn.add(box(0.6, 0.6, 0.8, red, 0, 0.5, 0));
  const ladder = new THREE.Group();
  ladder.position.set(0, 0.75, 0);
  turn.add(ladder);
  const section = (len, wid) => {
    const g = new THREE.Group();
    [-1, 1].forEach((s) => g.add(box(len, 0.12, 0.08, MAT.chrome, len / 2, 0, s * wid / 2)));
    for (let x = 0.2; x < len; x += 0.35) g.add(cyl(0.025, wid, MAT.chrome, x, 0, 0, { axis: "z", seg: 6 }));
    return g;
  };
  const l1 = section(5.6, 0.9), l2 = section(5.2, 0.7);
  l2.position.y = 0.12;
  ladder.add(l1, l2);
  v.userData.poses.push((a, dt, t) => {
    flashLights(lights, t, a > 0.05);
    cannon.rotation.y = a * Math.sin(t * 1.2) * 0.9;
    turn.rotation.y = a * 0.6;
    ladder.rotation.z = a * 0.75;
    l2.position.x = a * 4.2;
  });
  rearEnd(v, X0 - 0.03);
  return v;
}

// 9. Xe cứu thương: xe van trắng, khoang sau có cáng, chữ thập đỏ, đèn ưu tiên, cửa sau 2 cánh
function ambulance() {
  const v = newVehicle("ambulance");
  const W = 2.2, white = paint(0xf8f9fa, { rough: 0.3, metal: 0.25 }), red = paint(0xd62828);
  // Thân dưới, khoang y tế (cao), cabin + mui xe phía trước
  v.add(rbox(6.0, 1.0, W, white, 0, 0.95, 0, 0.18));
  v.add(rbox(3.7, 1.55, W, white, -1.15, 2.2, 0, 0.15));
  v.add(rbox(1.25, 0.9, W - 0.04, white, 1.3, 1.9, 0, 0.15));
  v.add(rbox(1.0, 0.12, W - 0.1, white, 1.25, 2.38, 0, 0.05));
  const hood = rbox(1.2, 0.35, W - 0.04, white, 2.4, 1.52, 0, 0.12);
  hood.rotation.z = -0.12;
  v.add(hood);
  const ws = box(0.04, 0.85, W - 0.25, MAT.glass, 2.05, 1.95, 0);
  ws.rotation.z = 0.45;
  v.add(ws);
  [-1, 1].forEach((s) => v.add(box(0.95, 0.65, 0.03, MAT.glass, 1.25, 1.95, s * (W / 2 - 0.01))));
  seats(v, [1.2], [-0.5, 0.5], 1.5, 0x495057);
  seatAt(v, 1.12, 1.58, -0.5);
  // Sọc đỏ, chữ "CẤP CỨU 115", chữ thập
  [-1, 1].forEach((s) => v.add(box(6.0, 0.2, 0.02, red, 0, 1.15, s * (W / 2 + 0.005))));
  sideLogo(v, "CẤP CỨU 115", -1.15, 1.75, 2.6, 0.45, { bg: "#f8f9fa", color: "#d62828", z: W / 2 + 0.01 });
  const cross = (x, y, z, ry) => {
    const p = sign("✚", 0.7, 0.7, { w: 256, h: 256, bg: "#f8f9fa", color: "#d62828", font: "bold 230px Segoe UI Symbol, sans-serif" });
    p.position.set(x, y, z);
    p.rotation.y = ry;
    v.add(p);
  };
  cross(-1.15, 2.55, W / 2 + 0.01, 0);
  cross(-1.15, 2.55, -W / 2 - 0.01, Math.PI);
  const lights = lightBar(v, 0.55, 3.03, 1.6);
  // Đèn soi hiện trường trắng ở 4 góc khoang, máy lạnh trên nóc, đèn nháy đỏ 2 bên
  [-2.85, 0.6].forEach((x) => [-1, 1].forEach((s) => v.add(box(0.25, 0.1, 0.02, glow(0xffffff, 0.6), x, 2.85, s * (W / 2 + 0.01)))));
  v.add(rbox(1.0, 0.25, 1.0, paint(0xdee2e6), -2.0, 3.08, 0, 0.06));
  const flashes = [];
  [-1, 1].forEach((s) => [-2.85, -0.1].forEach((x) => {
    const m = glow(0xff1f3d, 1);
    v.add(rbox(0.2, 0.12, 0.04, m, x, 2.75, s * (W / 2 + 0.02), 0.03));
    flashes.push(m);
  }));
  // Cửa trượt bên phải (viền), bậc sau, sọc phản quang đuôi
  [-0.1, 0.65].forEach((x) => v.add(box(0.03, 1.9, 0.02, MAT.dark, x, 1.95, W / 2 + 0.012)));
  v.add(box(0.75, 0.03, 0.02, MAT.dark, 0.27, 2.9, W / 2 + 0.012));
  v.add(box(0.3, 0.05, 0.02, MAT.chrome, 0.5, 1.9, W / 2 + 0.02));
  v.add(box(0.35, 0.06, W - 0.3, paint(0x868e96, { rough: 0.4, metal: 0.7 }), -3.2, 0.48, 0));
  // Bên trong: tủ thuốc, bình ôxy xanh lá
  v.add(box(1.2, 0.5, 0.3, paint(0xe9ecef), -1.6, 2.5, -0.85));
  v.add(cyl(0.1, 0.6, paint(0x2b9348), -0.6, 1.8, -0.8, { seg: 12 }));
  // Mặt trước
  [-1, 1].forEach((s) => {
    v.add(rbox(0.08, 0.18, 0.4, MAT.headlight, 3.0, 1.3, s * (W / 2 - 0.35), 0.05));
    v.add(box(0.06, 0.08, 0.15, MAT.indicator, 3.0, 1.45, s * (W / 2 - 0.25)));
    v.add(rbox(0.1, 0.25, 0.15, MAT.black, 1.95, 2.05, s * (W / 2 + 0.12), 0.04));
  });
  v.add(box(0.06, 0.3, 0.9, MAT.black, 3.0, 1.05, 0));
  v.add(rbox(0.22, 0.25, W + 0.02, MAT.dark, 3.02, 0.62, 0, 0.06));
  plate(v, 3.14, 0.62, "front", "80A-115.00");
  axle(v, 2.0, { R: 0.42, half: 0.9, width: 0.3 });
  axle(v, -1.9, { R: 0.42, half: 0.9, width: 0.3 });
  // Khoang sau: vách trong, cáng; 2 cánh cửa sau
  v.add(box(0.02, 1.4, W - 0.25, paint(0xdee2e6), -2.99, 2.1, 0));
  v.add(rbox(1.8, 0.15, 0.6, MAT.white, -2.0, 1.6, 0.3, 0.05));
  v.add(rbox(0.5, 0.12, 0.5, paint(0x90e0ef), -1.3, 1.72, 0.3, 0.05));
  const doors = [];
  [-1, 1].forEach((s) => {
    const hinge = new THREE.Group();
    hinge.position.set(-3.02, 1.85, s * (W / 2 - 0.02));
    hinge.add(box(0.05, 1.9, W / 2 - 0.04, white, 0, 0, -s * (W / 4 - 0.01)));
    hinge.add(box(0.06, 0.5, W / 2 - 0.3, MAT.glass, -0.01, 0.45, -s * (W / 4)));
    hinge.add(box(0.06, 0.12, W / 2 - 0.04, red, -0.01, -0.6, -s * (W / 4 - 0.01)));
    v.add(hinge);
    doors.push({ hinge, s });
  });
  [-1, 1].forEach((s) => v.add(box(0.06, 0.18, 0.14, MAT.taillight, -3.02, 2.6, s * (W / 2 - 0.08))));
  v.add(rbox(0.2, 0.2, W, MAT.dark, -3.02, 0.6, 0, 0.05));
  v.userData.poses.push((a, dt, t) => {
    flashLights(lights, t, true);
    flashes.forEach((m, i) => { m.emissiveIntensity = Math.sin(t * 9 + i * 1.6) > 0 ? 2.2 : 0.2; });
    doors.forEach(({ hinge, s }) => { hinge.rotation.y = s * a * 1.8; });
  });
  return v;
}

// 10. Xe cảnh sát: xe con trắng sọc xanh, chữ CẢNH SÁT, dàn đèn nháy; bật hoạt động thì đèn nháy nhanh + đèn pha chớp
function policeCar() {
  const v = newVehicle("police");
  const W = 1.9, white = paint(0xf8f9fa, { rough: 0.25, metal: 0.35 }), blue = paint(0x1d4ed8, { rough: 0.3, metal: 0.3 });
  v.add(rbox(4.8, 0.62, W, white, 0, 0.72, 0, 0.22));                    // thân
  v.add(rbox(1.2, 0.1, W - 0.05, white, 1.75, 1.04, 0, 0.05));           // nắp capo
  v.add(rbox(0.9, 0.1, W - 0.05, white, -1.85, 1.04, 0, 0.05));          // nắp cốp
  // Khoang lái: mái + kính
  v.add(rbox(2.0, 0.1, W - 0.25, white, -0.25, 1.62, 0, 0.05));
  const fw = box(0.04, 0.68, W - 0.3, MAT.glass, 0.95, 1.33, 0);
  fw.rotation.z = 0.75;
  v.add(fw);
  const rw = box(0.04, 0.64, W - 0.3, MAT.glass, -1.42, 1.33, 0);
  rw.rotation.z = -0.8;
  v.add(rw);
  [-1, 1].forEach((s) => {
    v.add(box(1.95, 0.52, 0.03, MAT.glass, -0.22, 1.33, s * (W / 2 - 0.12)));
    v.add(box(0.07, 0.55, 0.06, white, -0.2, 1.33, s * (W / 2 - 0.12)));
    v.add(box(2.4, 0.22, 0.02, blue, 0, 0.66, s * (W / 2 + 0.004)));
    v.add(box(0.03, 0.55, 0.02, MAT.dark, -0.2, 0.75, s * (W / 2 + 0.006)));            // khe cửa
    v.add(box(0.03, 0.55, 0.02, MAT.dark, 0.95, 0.75, s * (W / 2 + 0.006)));
    v.add(box(0.15, 0.04, 0.03, MAT.chrome, 0.6, 0.92, s * (W / 2 + 0.01)));             // tay nắm
    v.add(rbox(0.1, 0.12, 0.18, white, 0.9, 1.12, s * (W / 2 + 0.07), 0.03));            // gương
  });
  sideLogo(v, "CẢNH SÁT", -0.1, 0.89, 1.4, 0.2, { bg: "#f8f9fa", color: "#1d4ed8", z: W / 2 + 0.006 });
  seats(v, [0.25, -0.75], [-0.42, 0.42], 0.98, 0x343a40);
  seatAt(v, 0.12, 0.9, -0.42, { pose: "sitLow" });
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), MAT.black);
  steer.position.set(0.65, 1.2, -0.42);
  steer.rotation.set(0, Math.PI / 2, 0.4);
  v.add(steer);
  const lights = lightBar(v, -0.2, 1.7, 1.3);
  // Cản đẩy phía trước, đèn rọi cạnh kính, số hiệu trên nóc, cánh gió đuôi, lưới tản nhiệt có nan
  [-0.45, 0.45].forEach((z) => v.add(box(0.06, 0.5, 0.08, MAT.black, 2.6, 0.6, z)));
  [0.45, 0.75].forEach((y) => v.add(box(0.06, 0.07, 1.1, MAT.black, 2.62, y, 0)));
  v.add(cyl(0.07, 0.12, MAT.chrome, 0.95, 1.1, -(W / 2 + 0.05), { axis: "x", seg: 12 }));
  const roofNo = sign("113", 0.8, 0.4, { w: 256, h: 128, bg: "#f8f9fa", color: "#1d4ed8", font: "bold 100px Segoe UI, sans-serif" });
  roofNo.rotation.x = -Math.PI / 2;
  roofNo.position.set(-0.85, 1.675, 0);
  v.add(roofNo);
  v.add(box(0.25, 0.04, W - 0.25, white, -2.2, 1.18, 0));
  [-0.6, 0.6].forEach((z) => v.add(box(0.06, 0.12, 0.05, white, -2.15, 1.12, z)));
  for (let i = 0; i < 3; i++) v.add(box(0.02, 0.02, 0.66, MAT.chrome, 2.43, 0.66 + i * 0.05, 0));
  // Đuôi: chữ 113 + dải sọc xanh trắng
  const backNo = sign("CẢNH SÁT 113", 0.9, 0.16, { w: 512, h: 91, bg: "#f8f9fa", color: "#1d4ed8", font: "bold 64px Segoe UI, sans-serif" });
  backNo.position.set(-2.415, 0.95, 0);
  backNo.rotation.y = -Math.PI / 2;
  v.add(backNo);
  // Mặt trước / sau
  const heads = [];
  [-1, 1].forEach((s) => {
    const h = rbox(0.08, 0.12, 0.38, glow(0xfff3b0, 0.8), 2.38, 0.85, s * (W / 2 - 0.3), 0.04);
    v.add(h);
    heads.push(h.material);
    v.add(box(0.06, 0.12, 0.3, MAT.taillight, -2.39, 0.88, s * (W / 2 - 0.25)));
  });
  v.add(box(0.05, 0.16, 0.7, MAT.black, 2.4, 0.72, 0));
  v.add(rbox(0.16, 0.18, W + 0.02, MAT.dark, 2.38, 0.48, 0, 0.06));
  v.add(rbox(0.16, 0.18, W + 0.02, MAT.dark, -2.38, 0.48, 0, 0.06));
  plate(v, 2.47, 0.5, "front", "80B-113.13");
  plate(v, -2.47, 0.62, "rear", "80B-113.13");
  v.add(cyl(0.01, 0.6, MAT.black, -1.9, 1.35, -0.6, { seg: 4 }));        // ăng-ten
  axle(v, 1.5, { R: 0.36, half: 0.8, width: 0.26, lugs: false });
  axle(v, -1.5, { R: 0.36, half: 0.8, width: 0.26, lugs: false });
  v.userData.poses.push((a, dt, t) => {
    flashLights(lights, t, a > 0.05);
    const blink = a > 0.05 && Math.sin(t * 12) > 0;
    heads[0].emissiveIntensity = blink ? 0.1 : 0.8;
    heads[1].emissiveIntensity = a > 0.05 && !blink ? 0.1 : 0.8;
  });
  return v;
}

// ---------- Bộ phận xe buýt dùng chung ----------

// Một toa xe buýt từ X0 tới X1 (vẽ vào group g). front / rear: có mặt trước (kính lái, đèn) / mặt sau (đèn hậu)
function busSection(g, X0, X1, { W = 2.55, Y0 = 0.45, H = 2.85, color = 0x2a9d8f, stripe = 0xe9c46a, front = false, rear = false, seatsAt = [] } = {}) {
  const body = paint(color, { rough: 0.35, metal: 0.3 });
  const L = X1 - X0, cx = (X0 + X1) / 2;
  g.add(rbox(L, 1.15, W, body, cx, Y0 + 0.575, 0, 0.12));
  g.add(rbox(L, 0.45, W, body, cx, Y0 + H - 0.225, 0, 0.12));
  g.add(box(L - 0.1, 0.16, W + 0.02, paint(stripe), cx, Y0 + 0.95, 0));
  const gy = Y0 + 1.15 + (H - 1.6) / 2;
  [-1, 1].forEach((s) => {
    g.add(box(L - 0.3, H - 1.6, 0.04, MAT.glass, cx, gy, s * (W / 2 - 0.03)));
    for (let x = X0 + 0.15; x < X1; x += 1.15) g.add(box(0.1, H - 1.6, 0.06, MAT.dark, x, gy, s * (W / 2 - 0.02)));
    g.add(box(L - 0.2, 0.05, 0.02, MAT.chrome, cx, Y0 + 1.16, s * (W / 2 + 0.005)));
  });
  seats(g, seatsAt, [-0.75, -0.3, 0.75], Y0 + 0.75);
  [-0.5, 0.5].forEach((z) => g.add(cyl(0.02, L - 0.4, MAT.chrome, cx, Y0 + H - 0.55, z, { axis: "x", seg: 8 })));
  g.add(rbox(Math.min(2.6, L - 1), 0.32, 1.5, MAT.white, cx, Y0 + H + 0.14, 0, 0.1));    // máy lạnh
  if (front) {
    g.add(box(0.04, H - 1.4, W - 0.2, MAT.glass, X1 - 0.03, gy - 0.1, 0));
    const dest = sign("TUYẾN 99 · BẾN XE MIỀN ĐÔNG", 2.1, 0.3, { w: 1024, h: 146, bg: "#111", color: "#ffb703", font: "bold 66px Segoe UI, sans-serif", glow: 1 });
    dest.position.set(X1 + 0.01, Y0 + H - 0.3, 0);
    dest.rotation.y = Math.PI / 2;
    g.add(dest);
    [-1, 1].forEach((s) => {
      g.add(rbox(0.08, 0.2, 0.45, MAT.headlight, X1 + 0.02, Y0 + 0.5, s * (W / 2 - 0.4), 0.05));
      g.add(box(0.06, 0.04, 0.5, glow(0xffffff, 1.2), X1 + 0.02, Y0 + 0.66, s * (W / 2 - 0.4)));   // LED ban ngày
      g.add(box(0.06, 0.1, 0.18, MAT.indicator, X1 + 0.02, Y0 + 0.75, s * (W / 2 - 0.3)));
      g.add(box(0.5, 0.05, 0.05, MAT.dark, X1 + 0.1, Y0 + 2.2, s * (W / 2 - 0.05)));
      g.add(rbox(0.1, 0.45, 0.15, MAT.black, X1 + 0.35, Y0 + 1.95, s * (W / 2 + 0.05), 0.04));
    });
    g.add(rbox(0.25, 0.3, W + 0.04, MAT.dark, X1 + 0.05, Y0 + 0.12, 0, 0.06));
    plate(g, X1 + 0.19, Y0 + 0.12, "front", "51B-099.99");
    g.add(rbox(0.12, 0.6, 0.6, MAT.dark, X1 - 0.6, Y0 + 1.4, -0.7, 0.05));
    seatAt(g, X1 - 0.5, Y0 + 1.05, -0.7);
    const steer = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 24), MAT.black);
    steer.position.set(X1 - 0.35, Y0 + 1.35, -0.7);
    steer.rotation.set(0, Math.PI / 2, 0.9);
    g.add(steer);
    const screen = sign("TRẠM KẾ: SUỐI TIÊN", 0.9, 0.18, { w: 512, h: 102, bg: "#111", color: "#38bdf8", font: "bold 56px Segoe UI, sans-serif", glow: 1 });
    screen.position.set(X1 - 0.8, Y0 + H - 0.6, 0);
    screen.rotation.y = -Math.PI / 2;
    g.add(screen);
  }
  if (rear) {
    g.add(box(0.12, H - 1.6, W, body, X0 + 0.06, gy, 0));
    for (let i = 0; i < 5; i++) g.add(box(0.04, 0.05, W - 0.6, MAT.dark, X0 - 0.01, Y0 + 0.4 + i * 0.12, 0));
    rearEnd(g, X0 - 0.02, W, Y0 + 0.4);
    const back = sign("99", 0.6, 0.3, { w: 256, h: 128, bg: "#111", color: "#ffb703", font: "bold 100px Segoe UI, sans-serif", glow: 1 });
    back.position.set(X0 - 0.01, Y0 + H - 0.3, 0);
    back.rotation.y = -Math.PI / 2;
    g.add(back);
  }
}

// Cửa xe buýt 2 cánh trượt bên phải (+z) tại các vị trí xs. Trả về hàm mở cửa (a: 0 -> 1)
function busDoors(g, xs, { W = 2.55, Y0 = 0.45, H = 2.85 } = {}) {
  const doors = [];
  xs.forEach((dx) => {
    [-1, 1].forEach((k) => {
      const leaf = new THREE.Group();
      leaf.add(box(0.48, H - 0.4, 0.05, MAT.glass, 0, 0, 0));
      leaf.add(box(0.5, 0.06, 0.06, MAT.dark, 0, (H - 0.4) / 2, 0), box(0.5, 0.06, 0.06, MAT.dark, 0, -(H - 0.4) / 2, 0));
      leaf.add(box(0.04, H - 0.8, 0.07, MAT.chrome, -k * 0.2, 0, 0.02));
      leaf.position.set(dx + k * 0.25, Y0 + (H - 0.4) / 2 + 0.1, W / 2 + 0.03);
      g.add(leaf);
      doors.push({ leaf, x: dx + k * 0.25, k });
    });
    g.add(box(1.0, H - 0.4, 0.02, MAT.black, dx, Y0 + (H - 0.4) / 2 + 0.1, W / 2 + 0.002));
    [-0.3, 0.55].forEach((z) => g.add(cyl(0.025, H - 0.65, paint(0xffd166, { rough: 0.3, metal: 0.6 }), dx, Y0 + (H - 0.45) / 2 + 0.1, z, { seg: 8 })));
  });
  return (a) => doors.forEach(({ leaf, x, k }) => { leaf.position.x = x + k * a * 0.45; leaf.position.z = W / 2 + 0.03 + a * 0.08; });
}

// 11. Xe buýt khớp nối: 2 toa nối bằng khớp xoay có hộp xếp nếp (như đàn accordion).
//     Toa sau bẻ góc theo v.userData.bend (khi chạy ôm cua); bật hoạt động thì 3 cửa mở và toa sau lắc nhẹ
function articulatedBus({ color = 0x2a9d8f, stripe = 0xe9c46a } = {}) {
  const v = newVehicle("artbus");
  const W = 2.55, Y0 = 0.45, H = 2.85, opt = { W, Y0, H, color, stripe };
  // Toa trước: x từ -0.5 tới 11.5
  busSection(v, -0.5, 11.5, { ...opt, front: true, seatsAt: [0.4, 1.4, 2.4, 6.6, 7.6, 8.6] });
  sideLogo(v, "XE BUÝT KHỚP NỐI", 7.6, Y0 + 0.5, 2.4, 0.38, { bg: "#264653", color: "#ffffff", z: W / 2 + 0.01 });
  const frontDoors = busDoors(v, [10.9, 4.9], opt);
  [9.9, 3.2].forEach((x, i) => {
    [-1, 1].forEach((s) => v.add(cyl(0.68, 0.06, MAT.black, x, 0.55, s * (W / 2 + 0.001), { axis: "z", seg: 24 })));
    axle(v, x, { R: 0.55, half: 1.12, width: i ? 0.34 : 0.4, dual: !!i });
  });
  // Khớp nối: mâm xoay dưới sàn + hộp xếp nếp (xoay một nửa góc bẻ)
  const bellows = new THREE.Group();
  bellows.position.x = -1.0;
  v.add(bellows);
  for (let i = 0; i < 9; i++) {
    const x = -0.48 + i * 0.12;
    bellows.add(rbox(0.07, H - (i % 2 ? 0.12 : 0.02), W - (i % 2 ? 0.16 : 0.04), i % 2 ? MAT.dark : paint(0x495057), x, Y0 + H / 2, 0, 0.05));
  }
  bellows.add(cyl(0.8, 0.12, MAT.chrome, 0, Y0 + 0.1, 0, { seg: 24 }));
  // Toa sau: gốc toạ độ tại khớp, x từ -0.5 về -7.5
  const rear = new THREE.Group();
  rear.position.x = -1.0;
  v.add(rear);
  busSection(rear, -7.5, -0.5, { ...opt, rear: true, seatsAt: [-1.2, -2.2, -4.4, -5.4, -6.4] });
  const rearDoors = busDoors(rear, [-3.3], opt);
  [-1, 1].forEach((s) => rear.add(cyl(0.68, 0.06, MAT.black, -5.6, 0.55, s * (W / 2 + 0.001), { axis: "z", seg: 24 })));
  rear.userData.wheels = [];
  axle(rear, -5.6, { R: 0.55, half: 1.12, width: 0.34, dual: true });
  v.userData.wheels.push(...rear.userData.wheels);
  rear.userData.static = true;
  bellows.userData.static = true;
  // Hộp pin trên nóc (xe buýt điện)
  v.add(rbox(1.2, 0.25, 1.1, paint(0x343a40), 4.8, Y0 + H + 0.38, 0, 0.06));

  v.userData.bend = 0;
  v.userData.poses.push((a, dt, t) => {
    frontDoors(a);
    rearDoors(a);
    const ang = v.userData.bend + a * Math.sin(t * 0.9) * 0.25;
    rear.rotation.y = ang;
    bellows.rotation.y = ang / 2;
  });
  return v;
}

// 12. Xe bồn dài: đầu kéo + rơ moóc bồn tròn bằng inox chở xăng dầu.
//     Bật hoạt động thì nắp bồn trên nóc mở ra và vòi bơm phía sau hạ xuống
function tankerTruck({ color = 0xc1121f, tank = 0xdfe3e6 } = {}) {
  const v = newVehicle("tanker");
  // Đầu kéo
  chassis(v, -1.8, 3.9);
  const cab = truckCab(color);
  cab.position.x = 1.6;
  v.add(cab);
  roofDeflector(v, 3.0, 1.75, 3.12, 3.6, color);
  axle(v, 3.0);
  rearAxle(v, -0.35);
  rearAxle(v, -1.4);
  fuelTank(v, 0.9);
  underbody(v, 1.3, 1);
  v.add(cyl(0.65, 0.12, MAT.black, -0.8, 1.05, 0, { seg: 24 }));
  v.add(box(0.9, 0.05, 1.7, paint(0xadb5bd, { rough: 0.35, metal: 0.8 }), 1.0, 1.08, 0));

  // Rơ moóc: khung dưới bồn, 3 trục sau, chân chống
  const T0 = -12.6, T1 = -0.6;
  [-0.5, 0.5].forEach((z) => v.add(box(T1 - T0, 0.25, 0.16, MAT.dark, (T0 + T1) / 2, 1.2, z)));
  [-9.6, -10.7, -11.8].forEach((x) => rearAxle(v, x, { guard: false }));
  [-1, 1].forEach((s) => {
    v.add(box(0.1, 0.9, 0.1, MAT.dark, -2.6, 0.6, s * 0.7));
    v.add(box(0.3, 0.06, 0.3, MAT.dark, -2.6, 0.15, s * 0.7));
    v.add(box(3.4, 0.05, 0.6, MAT.black, -10.7, 1.42, s * 0.95));                  // chắn bùn phẳng
  });
  [[0xd62828, -0.25], [0x1d4ed8, 0], [0x111111, 0.25]].forEach(([c, z]) => coilHose(v, [1.5, 2.3, z], [-1.0, 1.9, z], c));

  // Bồn: tiện tròn có 2 đầu vòm, mặt cắt hơi dẹt (elip)
  const TX0 = -12.3, TX1 = -1.0, R = 1.1, cy = 2.5;
  const half = (TX1 - TX0) / 2;
  const prof = [];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; prof.push(new THREE.Vector2(R * Math.sin(a), -half - 0.35 * Math.cos(a) + 0.35)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; prof.push(new THREE.Vector2(R * Math.cos(a), half - 0.35 + 0.35 * Math.sin(a))); }
  const geo = new THREE.LatheGeometry(prof, 40);
  geo.rotateZ(-Math.PI / 2);
  const tankMat = paint(tank, { rough: 0.18, metal: 0.9 });
  const body = new THREE.Mesh(geo, tankMat);
  body.position.set((TX0 + TX1) / 2, cy, 0);
  body.scale.set(1, 0.95, 1.1);
  body.castShadow = true;
  v.add(body);
  // Đai bồn + dải sọc đỏ + chữ cảnh báo
  for (let x = TX0 + 0.8; x < TX1 - 0.4; x += 1.6) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(R + 0.01, 0.04, 6, 40), paint(0xadb5bd, { rough: 0.3, metal: 0.9 }));
    band.rotation.y = Math.PI / 2;
    band.scale.set(1.1, 0.95, 1);
    band.position.set(x, cy, 0);
    v.add(band);
  }
  [-1, 1].forEach((s) => v.add(box(TX1 - TX0 - 0.8, 0.18, 0.02, paint(color), (TX0 + TX1) / 2, cy - 0.15, s * (R * 1.1 + 0.005))));
  sideLogo(v, "XĂNG DẦU · DỄ CHÁY", -6.6, cy + 0.35, 3.6, 0.5, { bg: "#dfe3e6", color: "#c1121f", z: R * 1.1 + 0.01 });
  // Lối đi trên nóc + lan can
  v.add(box(TX1 - TX0 - 1.2, 0.05, 0.6, paint(0x868e96, { rough: 0.4, metal: 0.7 }), (TX0 + TX1) / 2, cy + R * 0.95 + 0.04, 0));
  [-1, 1].forEach((s) => {
    v.add(cyl(0.025, TX1 - TX0 - 1.4, MAT.chrome, (TX0 + TX1) / 2, cy + R * 0.95 + 0.45, s * 0.42, { axis: "x", seg: 6 }));
    for (let x = TX0 + 0.8; x < TX1 - 0.5; x += 1.4) v.add(cyl(0.02, 0.42, MAT.chrome, x, cy + R * 0.95 + 0.24, s * 0.42, { seg: 6 }));
  });
  // 4 nắp bồn (mở được)
  const lids = [];
  [-10.6, -8.0, -5.4, -2.8].forEach((x) => {
    v.add(cyl(0.3, 0.12, MAT.chrome, x, cy + R * 0.95 + 0.1, 0, { seg: 18 }));
    const lid = new THREE.Group();
    lid.position.set(x + 0.28, cy + R * 0.95 + 0.17, 0);
    lid.add(cyl(0.3, 0.05, paint(0xf8f9fa, { rough: 0.3, metal: 0.6 }), -0.28, 0.0, 0, { seg: 18 }));
    lid.add(box(0.1, 0.06, 0.12, MAT.dark, -0.5, 0.04, 0));
    v.add(lid);
    lids.push(lid);
  });
  // Thang leo phía sau
  [-0.25, 0.25].forEach((z) => v.add(box(0.05, 2.2, 0.05, MAT.chrome, TX0 - 0.15, cy, z + 0.55)));
  for (let y = cy - 1.0; y < cy + 1.1; y += 0.3) v.add(box(0.05, 0.04, 0.5, MAT.chrome, TX0 - 0.15, y, 0.55));
  // Tủ van bên hông + biển nguy hiểm hình thoi ở đuôi
  [-1, 1].forEach((s) => {
    v.add(rbox(1.6, 0.6, 0.35, paint(0x868e96, { rough: 0.4, metal: 0.7 }), -7.0, 1.1, s * 1.0, 0.04));
    for (let k = 0; k < 3; k++) v.add(cyl(0.06, 0.12, MAT.chrome, -7.5 + k * 0.5, 1.05, s * 1.2, { axis: "z", seg: 10 }));
  });
  const haz = sign("3", 0.5, 0.5, { w: 128, h: 128, bg: "#f77f00", color: "#111", font: "bold 80px Segoe UI, sans-serif" });
  haz.rotation.set(0, -Math.PI / 2, Math.PI / 4);
  haz.position.set(TX0 - 0.36, cy + 0.2, -0.4);
  v.add(haz);
  // Vòi bơm phía sau: ống cong hạ xuống khi hoạt động
  const hose = new THREE.Group();
  hose.position.set(TX0 - 0.1, 1.3, 0);
  hose.add(cyl(0.09, 1.2, paint(0x212529), 0, -0.6, 0, { seg: 10 }));
  hose.add(cyl(0.12, 0.15, MAT.chrome, 0, -1.2, 0, { seg: 10 }));
  hose.rotation.z = Math.PI / 2 - 0.05;
  v.add(hose);
  // Chống chui gầm + đèn
  [-0.7, 0.7].forEach((z) => v.add(box(0.1, 0.45, 0.1, MAT.dark, T0 + 0.25, 0.85, z)));
  v.add(box(0.15, 0.15, 2.3, MAT.dark, T0 + 0.2, 0.55, 0));
  chevron(v, 2.2, 0.12, T0 + 0.11, 0.55, 0, "rear");
  rearEnd(v, T0 + 0.02, 2.5, 0.95);

  v.userData.poses.push((a) => {
    lids.forEach((lid, i) => { lid.rotation.z = Math.min(1, Math.max(0, a * 1.4 - i * 0.1)) * -1.6; });
    hose.rotation.z = (Math.PI / 2 - 0.05) * (1 - a);
  });
  v.userData.poses.forEach((fn) => fn(0));
  return v;
}

// =====================================================================
// Danh sách xe - thêm xe mới: viết hàm rồi thêm vào đây
// =====================================================================


// Xe cứu hộ: cabin cam, đèn ưu tiên vàng trên nóc, thân sau có thùng đồ nghề 2 bên, cần kéo (boom) nghiêng + tời cáp + móc,
// càng nâng bánh (wheel-lift) phía sau. Bật hoạt động: cần nâng lên, càng hạ xuống. v.userData.hitch = điểm móc xe bị kéo (toạ độ xe)
function towTruck({ color = 0xf77f00, body = 0x343a40 } = {}) {
  const v = newVehicle("tow");
  chassis(v, -3.4, 3.5);
  const cab = truckCab(color);
  cab.position.x = 1.2;
  v.add(cab);
  axle(v, 2.6);
  rearAxle(v, -1.9);
  fuelTank(v, 0.2);
  mudflaps(v, 1.9);
  mudflaps(v, -2.9);
  const dark = paint(body, { rough: 0.5, metal: 0.4 }), org = paint(color, { rough: 0.4, metal: 0.2 }), yel = paint(0xffd60a, { rough: 0.5 });
  // sàn sau + 2 thùng đồ nghề có sọc phản quang
  v.add(box(4.5, 0.2, 2.4, dark, -1.15, 1.05, 0));
  [-1, 1].forEach((s) => {
    v.add(rbox(3.2, 1.0, 0.55, org, -1.0, 1.65, s * 0.95, 0.06));
    v.add(box(3.2, 0.1, 0.02, yel, -1.0, 1.35, s * 1.23));
    for (let k = 0; k < 3; k++) v.add(box(0.03, 0.8, 0.02, MAT.dark, -2.2 + k * 1.05, 1.65, s * 1.23));
  });
  // khung chữ A + đèn ưu tiên trên khung
  [-1, 1].forEach((s) => { const p = box(0.15, 1.9, 0.15, dark, -0.1, 2.1, s * 0.85); p.rotation.x = s * 0.18; v.add(p); });
  v.add(box(0.2, 0.15, 1.6, dark, -0.1, 3.0, 0));
  const amber = glow(0xffb703, 1), amber2 = glow(0xffb703, 1);
  v.add(rbox(0.32, 0.14, 1.5, MAT.dark, 2.0, 3.25, 0, 0.04));
  v.add(rbox(0.28, 0.16, 0.6, amber, 2.0, 3.38, -0.38, 0.06));
  v.add(rbox(0.28, 0.16, 0.6, amber2, 2.0, 3.38, 0.38, 0.06));
  // cần kéo: quay quanh trục ở khung chữ A
  const boom = new THREE.Group();
  boom.position.set(-0.4, 2.6, 0);
  boom.rotation.z = 0.35;
  v.add(boom);
  boom.add(box(3.4, 0.35, 0.35, org, -1.7, 0, 0));
  boom.add(box(2.6, 0.26, 0.26, paint(0xadb5bd, { rough: 0.3, metal: 0.7 }), -3.2, 0, 0));   // đoạn ống lồng
  boom.add(cyl(0.12, 0.4, MAT.dark, -4.45, 0, 0, { axis: "z", seg: 12 }));                    // ròng rọc đầu cần
  const cable = cyl(0.025, 1.4, MAT.black, -4.45, -0.7, 0, { seg: 6 });
  boom.add(cable);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 16, Math.PI * 1.4), MAT.dark);
  hook.position.set(-4.45, -1.5, 0); hook.rotation.z = Math.PI * 0.8;
  boom.add(hook);
  v.add(cyl(0.28, 0.9, MAT.dark, -0.2, 1.5, 0, { axis: "z", seg: 16 }));                    // tời cáp
  // càng nâng bánh phía sau: tay đòn + thanh ngang + 2 khay bánh
  const lift = new THREE.Group();
  lift.position.set(-3.4, 0.7, 0);
  v.add(lift);
  lift.add(box(1.6, 0.18, 0.3, dark, -0.8, 0, 0));
  lift.add(box(0.25, 0.18, 2.2, yel, -1.6, 0, 0));
  [-1, 1].forEach((s) => lift.add(box(0.7, 0.12, 0.35, dark, -1.6, 0.05, s * 0.95)));
  [-1, 1].forEach((s) => lift.add(box(0.08, 0.3, 0.05, MAT.indicator, -1.7, 0.2, s * 1.1)));
  sideLogo(v, "CỨU HỘ 24/7", -1.0, 1.65, 2.4, 0.5, { bg: "#" + new THREE.Color(color).getHexString(), color: "#111111", z: 1.24 });
  rearEnd(v, -3.4);
  v.userData.hitch = new THREE.Vector3(-5.1, 0.7, 0);
  v.userData.poses.push((a) => { boom.rotation.z = 0.35 + a * 0.25; lift.position.y = 0.7 - a * 0.35; cable.scale.y = 1 + a * 0.5; });
  const base = v.userData.update;
  v.userData.update = (dt, t) => { base(dt, t); flashLights([amber, amber2], t, true); };
  return v;
}

// Đầu kéo container (không có rơ moóc), cabin nóc cao: nóc nâng cao, tấm che nắng, thanh đèn 4 bóng trên nóc,
// lưới tản nhiệt crôm có nẹp đỏ + chữ MAN, mâm kéo + ống hơi / điện chờ móc rơ moóc;
// bật hoạt động thì đèn nóc sáng và 2 đèn xoay vàng nháy
function tractorUnit({ color = 0x9aa0a6 } = {}) {
  const v = newVehicle("tractor");
  chassis(v, -2.5, 3.9);
  const X = 1.6, L = 2.3, W = 2.5, roof = 3.05, F = X + L;          // cabin từ X tới F (mũi xe)
  const cab = truckCab(color);
  cab.position.x = X;
  v.add(cab);
  const body = paint(color, { rough: 0.35, metal: 0.3 }), dark = paint(0x2b2d31, { rough: 0.5, metal: 0.3 });   // (cùng nước sơn với cabin)
  // Nóc cao + tấm che nắng đen trên kính lái
  v.add(rbox(L - 0.12, 0.8, W - 0.04, body, X + (L - 0.12) / 2, roof + 0.47, 0, 0.14));
  v.add(box(0.45, 0.07, W + 0.02, dark, F - 0.02, roof + 0.03, 0));
  // Thanh đèn trên nóc: ống crôm + 4 đèn tròn (sáng khi bật hoạt động)
  const lampMat = glow(0xfff3c4, 0.05);
  v.add(cyl(0.035, W - 0.4, MAT.chrome, F - 0.2, roof + 0.98, 0, { axis: "z", seg: 8 }));
  [-0.75, -0.25, 0.25, 0.75].forEach((z) => {
    v.add(cyl(0.13, 0.14, MAT.chrome, F - 0.1, roof + 0.98, z, { axis: "x", seg: 16 }));
    const l = cyl(0.11, 0.02, lampMat, F - 0.02, roof + 0.98, z, { axis: "x", seg: 16 });
    l.userData.keep = true;
    v.add(l);
  });
  const beaconMat = glow(0xffa000, 0.15);
  [-1, 1].forEach((s) => { const b = cyl(0.09, 0.16, beaconMat, X + 0.35, roof + 0.95, s * (W / 2 - 0.3), { seg: 12 }); b.userData.keep = true; v.add(b); });
  // Mặt trước: lưới crôm lớn có nẹp đỏ, chữ MAN, viền đèn pha crôm
  v.add(box(0.05, 0.85, W - 0.8, MAT.black, F + 0.05, 1.45, 0));
  for (let i = 0; i < 5; i++) v.add(box(0.03, 0.05, W - 0.85, MAT.chrome, F + 0.085, 1.1 + i * 0.16, 0));
  [1.18, 1.34].forEach((y) => v.add(box(0.03, 0.03, W - 0.95, paint(0xd62828, { rough: 0.3, metal: 0.3 }), F + 0.09, y, 0)));
  const logo = sign("MAN", 0.95, 0.3, { w: 256, h: 80, bg: "#16181c", color: "#f1f3f5", font: "bold 66px Arial Black, Arial, sans-serif", glow: 0.25 });
  logo.position.set(F + 0.11, 1.62, 0); logo.rotation.y = Math.PI / 2;
  v.add(logo);
  [-1, 1].forEach((s) => v.add(box(0.03, 0.3, 0.5, MAT.chrome, F + 0.03, 1.4, s * (W / 2 - 0.36))));
  // Gầm: cầu trước + 2 cầu sau, bình dầu, bình hơi, ốp hông che gầm giữa 2 trục
  axle(v, 3.0);
  rearAxle(v, -0.7);
  rearAxle(v, -1.8);
  fuelTank(v, 0.9);
  underbody(v, 1.4, 1);
  [-1, 1].forEach((s) => v.add(box(1.1, 0.42, 0.04, body, 1.95, 0.72, s * (W / 2 + 0.02))));
  // Mâm kéo (yên ngựa) có rãnh chữ V + sàn tôn sau cabin + cột đỡ 3 ống hơi / điện xoắn chờ móc rơ moóc
  v.add(box(1.2, 0.12, 1.4, MAT.dark, -1.25, 1.02, 0));
  v.add(cyl(0.75, 0.1, MAT.black, -1.25, 1.12, 0, { seg: 28 }));
  v.add(box(0.7, 0.11, 0.18, MAT.dark, -1.62, 1.13, 0));
  const steelPlate = paint(0xadb5bd, { rough: 0.35, metal: 0.8 });
  v.add(box(0.9, 0.05, 1.7, steelPlate, 1.0, 1.08, 0));
  v.add(box(0.06, 1.4, 0.06, MAT.chrome, 0.25, 1.75, 0));
  [[0xd62828, -0.2], [0x1d4ed8, 0], [0x111111, 0.2]].forEach(([c, z]) => coilHose(v, [1.5, 2.4, z], [0.3, 2.3, z], c, { turns: 6 }));
  // Đuôi: chắn bùn, cản sau, đèn hậu
  mudflaps(v, -2.45);
  rearEnd(v, -2.5, 2.5, 0.95);
  v.userData.poses.push((a, dt, t) => {
    lampMat.emissiveIntensity = 0.05 + a * 2.2;
    beaconMat.emissiveIntensity = a > 0.3 ? (Math.sin(t * 9) > 0 ? 2.5 : 0.2) : 0.15;
  });
  return v;
}

export const VEHICLE_MAKERS = {
  box: boxTruck,
  container: containerTruck,
  dump: dumpTruck,
  excavator,
  mixer: mixerTruck,
  crane: craneTruck,
  bus,
  fire: fireTruck,
  ambulance,
  police: policeCar,
  artbus: articulatedBus,
  tanker: tankerTruck,
  tow: towTruck,
  tractor: tractorUnit,
};

// Chạy thử hàm chuyển động của xe (bật / tắt bộ phận, vài giây): mảnh nào tự đổi vị trí / góc / cỡ / ẩn hiện / vật liệu
// thì đánh dấu userData.keep (không gộp), rồi trả mọi thứ về như cũ
function markMoving(v) {
  const up = v.userData.update;
  if (!up) return;
  const objs = [], mats = new Map();
  v.traverse((o) => {
    objs.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible, o.material]);
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.set(m, [m.emissiveIntensity, m.opacity, m.color && m.color.getHex()]));
  });
  const act = v.userData.action;
  try { for (const a of [true, false]) { v.userData.action = a; for (let i = 1; i <= 14; i++) up(0.25, i * 0.37); } } catch { /* xe cần thêm dữ liệu lúc chạy: bỏ qua */ }
  v.userData.action = act;
  for (const [o, p, q, sc, vis, mat] of objs) {
    if (o.isMesh && (!o.position.equals(p) || !o.quaternion.equals(q) || !o.scale.equals(sc) || o.visible !== vis || o.material !== mat)) o.userData.keep = true;
    o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); o.visible = vis; o.material = mat;
  }
  mats.forEach(([e, op, c], m) => { if (e !== undefined) m.emissiveIntensity = e; m.opacity = op; if (c !== undefined && m.color) m.color.setHex(c); });
}

// Tạo xe theo key (khớp với vehicles.py)
export function makeVehicle(key, opts) {
  const make = VEHICLE_MAKERS[key];
  if (!make) throw new Error(`Chưa có mẫu xe 3D: ${key}`);
  const v = make(opts);
  v.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  markMoving(v);
  return mergeTree(v, { byLook: true });                 // gộp theo kiểu bề mặt: ~3-5 lệnh vẽ cho thân xe thay vì 20-30
}

// Cho bánh xe lăn theo quãng đường vừa đi (mét)
export function rollWheels(v, distance) {
  v.userData.wheels.forEach((w) => { w.userData.spin.rotation.z -= distance / (w.userData.R || 0.52); });
}

// Tạo xe rồi đặt vào parent: căn giữa xe theo khung bao, xoay rotY.
// Lưu thông tin (item) và chiều dài xe vào userData để trang dùng.
export function placeVehicle(item, parent, rotY = 0) {
  const v = makeVehicle(item.key);
  const center = new THREE.Box3().setFromObject(v).getCenter(new THREE.Vector3());
  const g = new THREE.Group();
  v.position.set(-center.x, 0, -center.z);
  g.add(v);
  g.rotation.y = rotY;
  parent.add(g);
  v.userData.item = item;
  v.userData.length = new THREE.Box3().setFromObject(v).getSize(new THREE.Vector3()).x;
  return v;
}

// Chiều dài xe (để xếp xe, đặt camera...)
export function vehicleSize(v) {
  const b = new THREE.Box3().setFromObject(v);
  return b.getSize(new THREE.Vector3());
}
