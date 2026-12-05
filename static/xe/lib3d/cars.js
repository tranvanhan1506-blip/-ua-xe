// Thư viện xe con và xe máy (bày trong cửa hàng). Import file này là các xe tự đăng ký vào makeVehicle().
// Dáng xe lấy cảm hứng từ các loại xe ngoài đời nhưng KHÔNG dùng tên / logo hãng thật.
// Quy ước giống vehicles.js: mét, đầu xe hướng +x, bên phải là +z, mặt đất y = 0.
import { THREE, MAT, paint, glow, box, rbox, cyl, sphere, sign } from "../../lib3d/core.js";
import { VEHICLE_MAKERS, newVehicle, axle, wheel, plate, seatAt } from "../../lib3d/vehicles.js";

const tint = new THREE.MeshStandardMaterial({ color: 0x1b2a3a, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.72 });

// Ghế xe con (đệm + tựa)
function carSeat(v, x, z, color = 0x2b2b2b, y = 0.42) {
  v.add(rbox(0.5, 0.12, 0.48, paint(color, { rough: 0.7, metal: 0 }), x, y, z, 0.05));
  const back = rbox(0.12, 0.62, 0.48, paint(color, { rough: 0.7, metal: 0 }), x - 0.25, y + 0.32, z, 0.06);
  back.rotation.z = 0.25;
  v.add(back);
}

// Khối kéo dày từ đường viền nhìn ngang (x, y) theo bề ngang xe -> thân xe liền mạch, bo mép
function profileBody(points, arches, width, mat, bevel = 0.08) {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]);
  points.slice(1).forEach((p) => shape.lineTo(...p));
  // Đáy xe đi từ trước ra sau, khoét hốc bánh hình vòm
  arches.forEach(([cx, r, y]) => {
    shape.lineTo(cx + r, y);
    shape.absarc(cx, y, r, 0, Math.PI, false);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 20 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// 1. Siêu xe: thân thấp liền mạch, mui kính đen, đường cong chữ C bên hông, lưới tản nhiệt hình móng ngựa,
//    đèn LED mảnh, 4 ống xả; bật hoạt động thì cánh gió sau nâng lên và đèn sáng rực
function supercar({ color = 0x1f4fbf, accent = 0x0f172a } = {}) {
  const v = newVehicle("supercar");
  const W = 2.0, FX = 1.45, RX = -1.4;
  const body = paint(color, { rough: 0.15, metal: 0.55 });
  const dark = paint(accent, { rough: 0.2, metal: 0.5 });

  // Đường viền nhìn ngang: bắt đầu ở mũi xe, đi qua mui ra đuôi, rồi về lại theo đáy (có hốc bánh)
  // (thân chỉ cao tới mép dưới cửa kính, phần trên là mui kính)
  v.add(profileBody([
    [2.25, 0.3], [2.33, 0.5], [2.12, 0.66], [1.0, 0.86], [0.6, 0.9], [-1.3, 0.94], [-2.25, 0.88], [-2.3, 0.3],
  ].reverse(), [[RX, 0.47, 0.3], [FX, 0.46, 0.3]].reverse(), W, body));
  // Mui kính đen (hẹp hơn thân) + mái tối màu + sống lưng crôm
  v.add(profileBody([[1.0, 0.86], [0.25, 1.18], [-0.7, 1.2], [-1.35, 0.94]], [], W - 0.42, tint, 0.06));
  v.add(rbox(0.95, 0.05, W - 0.5, dark, -0.25, 1.24, 0, 0.02));
  v.add(box(1.0, 0.04, 0.05, MAT.chrome, -0.25, 1.28, 0));
  // Chữ C crôm + hốc gió đen 2 bên
  [-1, 1].forEach((s) => {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 8, 32, Math.PI * 1.35), MAT.chrome);
    c.position.set(0.05, 0.62, s * (W / 2 + 0.005));
    c.rotation.z = Math.PI * 1.17;
    v.add(c);
    v.add(rbox(0.32, 0.24, 0.04, MAT.black, -0.06, 0.6, s * (W / 2 - 0.005), 0.06));
    v.add(rbox(0.16, 0.08, 0.14, dark, 0.78, 0.97, s * (W / 2 + 0.02), 0.03));   // gương
    v.add(box(0.03, 0.06, 0.12, dark, 0.8, 0.92, s * (W / 2 - 0.05)));
    v.add(box(FX - RX - 1.0, 0.05, 0.02, dark, (FX + RX) / 2, 0.36, s * (W / 2 + 0.002)));   // ốp sườn giữa 2 bánh
  });
  // Mặt trước: lưới móng ngựa, đèn LED, hốc gió
  // (mép bo của thân dày 0.08 nên mặt trước nằm ở x ≈ 2.41)
  v.add(rbox(0.06, 0.3, 0.36, MAT.chrome, 2.41, 0.42, 0, 0.1));
  v.add(rbox(0.07, 0.24, 0.28, MAT.black, 2.42, 0.42, 0, 0.08));
  [-1, 1].forEach((s) => {
    const led = box(0.12, 0.035, 0.46, MAT.headlight, 2.12, 0.74, s * 0.6);
    led.rotation.z = -0.2;
    led.userData.keep = true;      // giữ riêng để đổi độ sáng (không gộp mesh)
    v.add(led);
    v.add(rbox(0.06, 0.16, 0.36, MAT.black, 2.41, 0.4, s * 0.62, 0.05));
  });
  v.add(box(0.3, 0.04, W - 0.2, MAT.black, 2.3, 0.24, 0));                   // cánh chia gió
  plate(v, 2.44, 0.3, "front", "TGX-001");
  // Đuôi: dải đèn hậu, 4 ống xả, lưới tản nhiệt
  v.add(box(0.05, 0.06, W - 0.3, MAT.taillight, -2.4, 0.8, 0));
  v.add(box(0.05, 0.2, W - 0.6, MAT.black, -2.4, 0.54, 0));
  [-0.45, -0.15, 0.15, 0.45].forEach((z) => v.add(cyl(0.06, 0.15, MAT.chrome, -2.41, 0.34, z, { axis: "x", seg: 14 })));
  plate(v, -2.44, 0.62, "rear", "TGX-001");
  // Nội thất
  carSeat(v, -0.4, -0.42, 0x2b2b2b, 0.4);
  seatAt(v, -0.45, 0.47, -0.42, { pose: "sitLow" });
  carSeat(v, -0.4, 0.42, 0x6d4c41, 0.4);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), MAT.black);
  steer.position.set(0.4, 0.82, -0.42);
  steer.rotation.set(0, Math.PI / 2, 0.5);
  v.add(steer);
  v.add(box(0.3, 0.15, W - 0.6, dark, 0.65, 0.8, 0));                         // taplo
  // Cánh gió sau (nâng lên khi bật hoạt động)
  const wing = new THREE.Group();
  wing.position.set(-1.95, 0.95, 0);
  wing.add(box(0.36, 0.04, W - 0.3, dark, 0, 0, 0));
  v.add(wing);
  const struts = [-0.5, 0.5].map((z) => {
    const st = box(0.06, 1, 0.04, MAT.chrome, -1.95, 0.95, z);
    st.userData.keep = true;
    v.add(st);
    return st;
  });
  // Bánh: lốp trơn thấp, vành lớn
  axle(v, FX, { R: 0.36, half: 0.84, width: 0.3, lugs: false });
  axle(v, RX, { R: 0.37, half: 0.84, width: 0.32, lugs: false });

  const heads = v.children.filter((m) => m.material === MAT.headlight);
  const bright = glow(0xffffff, 3);
  v.userData.poses.push((a) => {
    const lift = a * 0.32;
    wing.position.y = 0.95 + lift;
    wing.rotation.z = -a * 0.25;
    struts.forEach((st) => { st.scale.y = Math.max(0.01, lift); st.position.y = 0.95 + lift / 2; });
    heads.forEach((h) => { h.material = a > 0.5 ? bright : MAT.headlight; });
  });
  v.userData.poses.forEach((fn) => fn(0));
  return v;
}

// 2. Xe máy tay ga: yếm trước, sàn để chân, yên dài, cốp sau bo tròn;
//    bật hoạt động thì tay lái lắc qua lại và xi nhan nháy
function scooter({ color = 0xd62828, trim = 0xf8f9fa } = {}) {
  const v = newVehicle("scooter");
  const body = paint(color, { rough: 0.2, metal: 0.4 });
  const white = paint(trim, { rough: 0.25, metal: 0.3 });

  // 2 bánh nhỏ (mỗi trục 1 bánh nằm giữa)
  [[0.66, 0.27], [-0.62, 0.28]].forEach(([x, R]) => {
    const w = wheel(R, 0.11, 1, { lugs: false });
    w.position.set(x, R, 0);
    v.add(w);
    v.userData.wheels.push(w);
  });
  // Thân: sàn để chân, yếm trước, thân sau, yên, cốp
  v.add(rbox(0.62, 0.08, 0.42, MAT.dark, 0.05, 0.34, 0, 0.03));
  const shield = rbox(0.16, 0.78, 0.5, body, 0.42, 0.74, 0, 0.07);
  shield.rotation.z = 0.32;
  v.add(shield);
  v.add(rbox(0.9, 0.4, 0.48, body, -0.38, 0.6, 0, 0.17));
  [-1, 1].forEach((s) => v.add(rbox(0.7, 0.14, 0.02, white, -0.38, 0.6, s * 0.245, 0.06)));   // ốp hông trắng
  v.add(rbox(0.78, 0.12, 0.36, MAT.black, -0.33, 0.86, 0, 0.06));
  v.add(rbox(0.12, 0.08, 0.3, MAT.chrome, -0.8, 0.82, 0, 0.03));                               // tay nắm sau
  const fender = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.06, 6, 20, Math.PI * 0.75), body);   // chắn bùn trước ôm bánh
  fender.scale.z = 1.4;
  fender.position.set(0.66, 0.27, 0);
  fender.rotation.z = Math.PI * 0.15;
  v.add(fender);
  v.add(rbox(0.55, 0.2, 0.16, MAT.dark, -0.42, 0.33, 0.12, 0.05));                             // động cơ
  v.add(cyl(0.05, 0.42, MAT.chrome, -0.55, 0.3, 0.23, { axis: "x", seg: 12 }));                 // ống xả
  v.add(box(0.05, 0.08, 0.16, MAT.taillight, -0.84, 0.66, 0));
  const kick = box(0.03, 0.28, 0.03, MAT.dark, -0.1, 0.16, -0.18);                             // chân chống
  kick.rotation.x = 0.4;
  v.add(kick);
  // Càng trước (nghiêng ra sau)
  [-1, 1].forEach((s) => {
    const fork = cyl(0.022, 0.72, MAT.chrome, 0.6, 0.62, s * 0.07, { seg: 8 });
    fork.rotation.z = 0.32;
    v.add(fork);
  });
  seatAt(v, -0.25, 0.93, 0, { pose: "ride" });                                                // người cưỡi ngồi trên yên
  // Cụm tay lái: quay quanh cổ lái
  const bar = new THREE.Group();
  bar.position.set(0.5, 1.02, 0);
  bar.rotation.z = 0.32;
  v.add(bar);
  bar.add(cyl(0.02, 0.66, MAT.chrome, 0, 0, 0, { axis: "z", seg: 8 }));
  [-1, 1].forEach((s) => {
    bar.add(cyl(0.028, 0.12, MAT.black, 0, 0, s * 0.3, { axis: "z", seg: 8 }));
    bar.add(cyl(0.008, 0.2, MAT.chrome, -0.02, 0.1, s * 0.22, { seg: 6 }));
    bar.add(rbox(0.03, 0.06, 0.1, MAT.black, -0.02, 0.21, s * 0.24, 0.02));                    // gương
  });
  bar.add(rbox(0.2, 0.16, 0.34, body, 0.05, 0.02, 0, 0.06));                                  // đầu đèn
  bar.add(rbox(0.04, 0.09, 0.2, MAT.headlight, 0.15, 0.0, 0, 0.03));
  bar.add(rbox(0.06, 0.08, 0.16, MAT.black, -0.06, 0.1, 0, 0.03));                              // đồng hồ
  const blinkers = [-1, 1].map((s) => {
    const b = box(0.04, 0.04, 0.06, glow(0xffa62b, 0.4), 0.14, 0.03, s * 0.15);
    bar.add(b);
    return b.material;
  });
  plate(v, -0.86, 0.5, "rear", "29X1-234.56");

  v.userData.poses.push((a, dt, t) => {
    bar.rotation.y = a * Math.sin(t * 1.5) * 0.35;
    const on = a > 0.05 && Math.sin(t * 8) > 0;
    blinkers.forEach((m) => { m.emissiveIntensity = on ? 2.5 : 0.4; });
  });
  return v;
}

// Nắp vành khí động học (xe điện): đĩa phẳng có 5 khe, gắn vào phần quay của bánh
function aeroCover(w, side, color = 0xced4da) {
  const R = w.userData.R, spin = w.userData.spin;
  const z = side * 0.17;
  spin.add(cyl(R * 0.66, 0.03, paint(color, { rough: 0.25, metal: 0.7 }), 0, 0, z, { axis: "z", seg: 28 }));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const slot = box(R * 0.32, 0.06, 0.035, MAT.black, Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42, z + side * 0.005);
    slot.rotation.z = a;
    spin.add(slot);
  }
  spin.add(cyl(R * 0.12, 0.04, MAT.black, 0, 0, z + side * 0.01, { axis: "z", seg: 12 }));
}

// Tay nắm cửa ẩn: nằm phẳng trong thân, bật ra khi hoạt động. Trả về danh sách để chuyển động
function flushHandles(v, xs, W, y, mat) {
  const list = [];
  xs.forEach((x) => [-1, 1].forEach((s) => {
    const h = box(0.18, 0.035, 0.03, mat, x, y, s * (W / 2 + 0.07));
    h.userData.keep = true;
    v.add(h);
    list.push({ h, s });
  }));
  return (a) => list.forEach(({ h, s }) => { h.position.z = s * (W / 2 + 0.07 + a * 0.04); });
}

// 3. Xe điện (dáng sedan điện hiện đại): mũi trơn không lưới tản nhiệt, mái kính liền, đèn LED mảnh,
//    vành khí động học, màn hình lớn giữa xe; bật hoạt động thì tay nắm cửa bật ra, cổng sạc mở và sáng xanh
function electricCar({ color = 0xe9ecef, accent = 0x111111 } = {}) {
  const v = newVehicle("ev");
  const W = 1.92, FX = 1.45, RX = -1.42;
  const body = paint(color, { rough: 0.12, metal: 0.55 });
  const dark = paint(accent, { rough: 0.3, metal: 0.4 });
  // Thân: đường viền đi từ đuôi dưới -> đuôi trên -> nắp cốp -> mui dưới kính -> nắp capo -> mũi
  v.add(profileBody([
    [-2.33, 0.34], [-2.38, 0.6], [-2.3, 0.88], [-2.0, 0.98], [-1.85, 0.99], [1.05, 0.93], [1.9, 0.82], [2.3, 0.66], [2.4, 0.5], [2.36, 0.34],
  ], [[FX, 0.42, 0.34], [RX, 0.42, 0.34]], W, body));
  // Mái kính liền từ kính lái tới kính sau (dáng lưng cá)
  v.add(profileBody([[1.05, 0.93], [0.25, 1.4], [-0.6, 1.44], [-1.3, 1.25], [-1.85, 0.99]], [], W - 0.34, tint, 0.06));
  [-1, 1].forEach((s) => {
    v.add(box(0.05, 0.42, 0.03, dark, -0.15, 1.18, s * (W / 2 - 0.17)));                      // cột B đen
    v.add(box(2.6, 0.03, 0.02, dark, -0.35, 0.97, s * (W / 2 - 0.16)));                       // viền cửa kính đen
    [-0.15, 1.0].forEach((x) => v.add(box(0.02, 0.5, 0.02, MAT.black, x, 0.68, s * (W / 2 + 0.081))));   // khe cửa
    const mir = rbox(0.18, 0.1, 0.14, body, 0.85, 1.0, s * (W / 2 + 0.06), 0.04);
    v.add(mir);
    v.add(box(0.02, 0.06, 0.12, glow(0xffa62b, 0.5), 0.8, 0.98, s * (W / 2 + 0.1)));
    v.add(box(FX - RX - 1.0, 0.06, 0.02, dark, (FX + RX) / 2, 0.38, s * (W / 2 + 0.081)));   // ốp sườn
  });
  const handles = flushHandles(v, [0.55, -0.6], W - 0.14, 0.82, paint(color, { rough: 0.12, metal: 0.55 }));
  // Mũi: không lưới, chỉ có khe gió dưới, đèn LED mảnh xếch, cảm biến
  [-1, 1].forEach((s) => {
    const led = box(0.3, 0.05, 0.42, MAT.headlight, 2.2, 0.79, s * 0.6);
    led.rotation.z = -0.5;
    led.rotation.y = s * 0.25;
    v.add(led);
    v.add(box(0.05, 0.02, 0.38, glow(0xffffff, 1.5), 2.33, 0.74, s * 0.6));
    v.add(cyl(0.025, 0.02, MAT.black, 2.47, 0.45, s * 0.35, { axis: "x", seg: 10 }));
  });
  v.add(rbox(0.05, 0.12, 1.1, MAT.black, 2.47, 0.36, 0, 0.04));
  plate(v, 2.5, 0.48, "front", "EV-2026");
  // Đuôi: đèn hậu chữ L, cánh lướt gió nhỏ, cản khuếch tán
  [-1, 1].forEach((s) => {
    v.add(box(0.05, 0.1, 0.4, MAT.taillight, -2.47, 0.84, s * 0.62));
    v.add(box(0.05, 0.22, 0.08, MAT.taillight, -2.47, 0.76, s * 0.8));
  });
  v.add(box(0.16, 0.025, W - 0.5, dark, -2.15, 1.0, 0));
  v.add(box(0.05, 0.14, W - 0.4, MAT.black, -2.44, 0.4, 0));
  plate(v, -2.5, 0.6, "rear", "EV-2026");
  // Nội thất: 2 ghế trước + băng ghế sau, màn hình lớn giữa xe, taplo tối giản
  carSeat(v, 0.05, -0.42, 0xf8f9fa, 0.45);
  seatAt(v, 0.0, 0.52, -0.42, { pose: "sitLow" });
  carSeat(v, 0.05, 0.42, 0xf8f9fa, 0.45);
  carSeat(v, -1.0, -0.4, 0xf8f9fa, 0.45);
  carSeat(v, -1.0, 0.4, 0xf8f9fa, 0.45);
  v.add(box(0.3, 0.06, W - 0.4, paint(0x8d6e63, { rough: 0.5, metal: 0 }), 0.8, 0.88, 0));
  const scr = box(0.03, 0.24, 0.38, glow(0x60a5fa, 0.9), 0.7, 1.02, 0);
  scr.rotation.z = 0.2;
  v.add(scr);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), MAT.black);
  steer.position.set(0.55, 0.92, -0.42);
  steer.rotation.set(0, Math.PI / 2, 0.45);
  v.add(steer);
  // Cổng sạc ở hông sau bên trái: nắp xoay mở, vòng đèn xanh
  const port = new THREE.Group();
  port.position.set(-1.92, 0.83, -(W / 2 + 0.07));
  port.add(box(0.16, 0.12, 0.02, body, 0.08, 0, 0));
  v.add(port);
  const ring = cyl(0.045, 0.02, glow(0x22c55e, 0.1), -1.84, 0.83, -(W / 2 + 0.065), { axis: "z", seg: 14 });
  ring.userData.keep = true;
  v.add(ring);
  // Bánh: lốp thấp + nắp vành khí động học
  axle(v, FX, { R: 0.36, half: 0.83, width: 0.26, lugs: false });
  axle(v, RX, { R: 0.36, half: 0.83, width: 0.26, lugs: false });
  v.userData.wheels.forEach((w) => aeroCover(w, Math.sign(w.position.z)));

  v.userData.poses.push((a, dt, t) => {
    handles(a);
    port.rotation.y = a * 1.8;
    ring.material.emissiveIntensity = a > 0.3 ? 1.2 + Math.sin(t * 3) * 0.8 : 0.1;
  });
  return v;
}

// 4. Xe sang (dáng limousine cổ điển cỡ lớn): thân dài vuông vức 2 tông màu, lưới tản nhiệt đứng mạ crôm,
//    tượng trang trí trên mũi, trần xe "bầu trời sao"; bật hoạt động thì tượng dựng lên,
//    2 cửa sau mở ngược (bản lề phía đuôi) và sao trên trần lấp lánh
function luxuryCar({ color = 0x1b1f3b, top = 0xc9ccd1 } = {}) {
  const v = newVehicle("luxury");
  const W = 2.05, FX = 1.95, RX = -1.75;
  const body = paint(color, { rough: 0.12, metal: 0.6 });
  const silver = paint(top, { rough: 0.15, metal: 0.75 });
  // Thân: dài, cốp vuông, capo dài phẳng, mũi đứng
  v.add(profileBody([
    [-2.85, 0.36], [-2.95, 0.62], [-2.92, 0.98], [-2.6, 1.1], [-2.0, 1.12], [0.95, 1.12], [2.75, 1.08], [2.92, 0.98], [2.95, 0.62], [2.9, 0.36],
  ], [[FX, 0.48, 0.36], [RX, 0.48, 0.36]], W, body));
  // Mui: kính + mái bạc (2 tông), cột C dày che kín hàng ghế sau
  v.add(profileBody([[0.95, 1.12], [0.4, 1.6], [-1.3, 1.62], [-2.0, 1.12]], [], W - 0.34, tint, 0.06));
  v.add(rbox(1.75, 0.06, W - 0.36, silver, -0.45, 1.64, 0, 0.03));
  // Nắp capo bạc + nẹp crôm giữa capo + nẹp hông
  v.add(rbox(1.8, 0.03, W - 0.4, silver, 1.85, 1.115, 0, 0.01));
  v.add(box(1.85, 0.03, 0.05, MAT.chrome, 1.85, 1.14, 0));
  [-1, 1].forEach((s) => {
    v.add(box(5.4, 0.035, 0.02, MAT.chrome, 0, 1.08, s * (W / 2 + 0.081)));
    v.add(box(FX - RX - 1.1, 0.05, 0.02, MAT.chrome, (FX + RX) / 2, 0.42, s * (W / 2 + 0.081)));
    const cshape = new THREE.Shape([[-2.0, 1.12], [-1.3, 1.62], [-0.95, 1.62], [-1.15, 1.12]].map(([x, y]) => new THREE.Vector2(x, y)));
    const cpost = new THREE.Mesh(new THREE.ExtrudeGeometry(cshape, { depth: 0.04, bevelEnabled: false }), body);
    cpost.position.z = s * (W / 2 - 0.17) - 0.02;
    v.add(cpost);
    v.add(rbox(0.2, 0.12, 0.14, body, 0.85, 1.2, s * (W / 2 + 0.06), 0.04));   // gương
  });
  // Mũi: lưới tản nhiệt đứng to có nan dọc, đèn pha chữ nhật, đèn LED dưới
  v.add(rbox(0.1, 0.62, 0.78, MAT.chrome, 3.05, 0.8, 0, 0.03));
  v.add(box(0.1, 0.52, 0.66, MAT.black, 3.07, 0.8, 0));
  for (let i = -6; i <= 6; i++) v.add(box(0.03, 0.5, 0.02, MAT.chrome, 3.12, 0.8, i * 0.05));
  [-1, 1].forEach((s) => {
    v.add(rbox(0.06, 0.14, 0.4, MAT.headlight, 3.02, 0.93, s * 0.68, 0.03));
    v.add(box(0.05, 0.03, 0.4, glow(0xffffff, 1.5), 3.03, 0.83, s * 0.68));
    v.add(rbox(0.05, 0.1, 0.25, MAT.chrome, 3.03, 0.52, s * 0.68, 0.03));
  });
  v.add(rbox(0.1, 0.1, W - 0.3, MAT.chrome, 3.04, 0.4, 0, 0.04));
  plate(v, 3.1, 0.42, "front", "VIP-0001");
  // Tượng trang trí trên mũi (cánh chim cách điệu), thụt vào khi đỗ
  const mascot = new THREE.Group();
  mascot.position.set(2.85, 1.05, 0);
  const fig = new THREE.Group();
  fig.add(cyl(0.025, 0.12, MAT.chrome, 0, 0.06, 0, { seg: 8 }));
  const wing = box(0.14, 0.02, 0.18, MAT.chrome, -0.05, 0.13, 0);
  wing.rotation.z = 0.5;
  fig.add(wing, sphere(0.03, MAT.chrome, 0.02, 0.15, 0, 8));
  mascot.add(fig);
  v.add(mascot);
  v.add(cyl(0.05, 0.03, MAT.chrome, 2.85, 1.115, 0, { seg: 12 }));
  // Đuôi: đèn hậu đứng, nẹp crôm, 2 ống xả
  [-1, 1].forEach((s) => {
    v.add(box(0.05, 0.36, 0.14, MAT.taillight, -3.04, 0.8, s * 0.84));
    v.add(cyl(0.05, 0.12, MAT.chrome, -3.0, 0.34, s * 0.55, { axis: "x", seg: 12 }));
  });
  v.add(box(0.03, 0.04, W - 0.5, MAT.chrome, -3.05, 0.95, 0));
  plate(v, -3.07, 0.62, "rear", "VIP-0001");
  // Nội thất: ghế da kem, ốp gỗ, trần sao
  carSeat(v, 0.15, -0.45, 0xf1e3c8, 0.5);
  seatAt(v, 0.1, 0.57, -0.45, { pose: "sitLow" });
  carSeat(v, 0.15, 0.45, 0xf1e3c8, 0.5);
  carSeat(v, -1.25, -0.42, 0xf1e3c8, 0.5);
  carSeat(v, -1.25, 0.42, 0xf1e3c8, 0.5);
  v.add(box(0.35, 0.12, W - 0.35, paint(0x6d3b1f, { rough: 0.35, metal: 0.1 }), 0.85, 1.0, 0));
  v.add(box(1.0, 0.25, 0.25, paint(0x6d3b1f, { rough: 0.35, metal: 0.1 }), -0.6, 0.62, 0));
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 8, 24), paint(0x6d3b1f));
  steer.position.set(0.62, 1.05, -0.45);
  steer.rotation.set(0, Math.PI / 2, 0.4);
  v.add(steer);
  const stars = [];
  for (let i = 0; i < 26; i++) {
    const m = glow(0xffffff, 1);
    const st = sphere(0.012, m, -1.2 + ((i * 37) % 23) / 23 * 1.5, 1.585, -0.6 + ((i * 53) % 29) / 29 * 1.2, 4);
    st.userData.keep = true;
    v.add(st);
    stars.push(m);
  }
  // Cửa: trước bản lề phía trước, sau bản lề phía sau (mở ngược kiểu "cửa khách")
  const doors = [];
  [[0.95, -0.25, 1], [-1.55, -0.3, -1]].forEach(([pivot, other, dir]) => {
    [-1, 1].forEach((s) => {
      const hg = new THREE.Group();
      hg.position.set(pivot, 0, s * (W / 2 + 0.08));
      const len = Math.abs(pivot - other);
      hg.add(box(len, 0.7, 0.03, body, -dir * len / 2, 0.75, 0));
      hg.add(box(0.15, 0.03, 0.03, MAT.chrome, -dir * (len - 0.2), 0.95, s * 0.02));
      v.add(hg);
      doors.push({ hg, s, dir });
    });
  });
  [-1, 1].forEach((s) => [0.95, -0.25, -1.55].forEach((x) => v.add(box(0.02, 0.7, 0.02, MAT.black, x, 0.75, s * (W / 2 + 0.09)))));
  // Bánh lớn, vành crôm
  axle(v, FX, { R: 0.4, half: 0.9, width: 0.28, lugs: false });
  axle(v, RX, { R: 0.4, half: 0.9, width: 0.28, lugs: false });

  v.userData.poses.push((a, dt, t) => {
    fig.position.y = -0.17 + a * 0.17;
    doors.forEach(({ hg, s, dir }) => { hg.rotation.y = s * dir * (dir < 0 ? a : Math.max(0, a - 0.3)) * 1.1; });
    stars.forEach((m, i) => { m.emissiveIntensity = 0.6 + (a > 0.05 ? Math.max(0, Math.sin(t * 3 + i * 1.7)) * 2.5 : 0.4); });
  });
  v.userData.poses.forEach((fn) => fn(0, 0, 0));
  return v;
}

// 5. Xe điện mini VF 3: SUV cỡ nhỏ vuông vức, gầm cao, bánh to; thân đỏ, mui + cột kính đen, ốp nhựa đen quanh hốc bánh,
//    dải LED mảnh chạy ngang mũi, đèn hậu thanh ngang, chữ "VF 3" ở đuôi; 2 cửa, 4 chỗ;
//    bật hoạt động thì dải LED sáng rực và cổng sạc mở, vòng đèn xanh nhấp nháy
function vf3({ color = 0xc8102e, roofColor = 0x111111 } = {}) {
  const v = newVehicle("vf3");
  const W = 1.68, FX = 1.03, RX = -1.04, R = 0.34;
  const body = paint(color, { rough: 0.18, metal: 0.45 });
  const black = paint(roofColor, { rough: 0.35, metal: 0.3 }), clad = paint(0x1b1b1b, { rough: 0.8, metal: 0 });
  // Thân dưới (đỏ): đuôi đứng, nắp capo ngắn, mũi tròn
  v.add(profileBody([
    [-1.56, 0.34], [-1.6, 0.6], [-1.6, 1.02], [-1.5, 1.06], [1.05, 1.02], [1.45, 0.95], [1.6, 0.8], [1.62, 0.5], [1.56, 0.34],
  ], [[FX, R + 0.08, 0.34], [RX, R + 0.08, 0.34]], W, body));
  // Cabin kính + mui đen (mái phẳng, kính sau gần đứng)
  v.add(profileBody([[1.05, 1.02], [0.45, 1.55], [-1.38, 1.6], [-1.52, 1.06]], [], W - 0.14, tint, 0.05));
  v.add(rbox(1.86, 0.07, W - 0.1, black, -0.47, 1.6, 0, 0.03));
  [-1, 1].forEach((s) => {
    const z = s * (W / 2 - 0.08);
    const a = box(0.07, 0.62, 0.05, black, 0.76, 1.28, z); a.rotation.z = 0.73; v.add(a);       // cột A
    v.add(box(0.12, 0.54, 0.05, black, -0.25, 1.32, z));                                         // cột B
    v.add(box(0.14, 0.54, 0.05, black, -1.42, 1.32, z));                                         // cột C
    v.add(box(0.02, 0.55, 0.02, MAT.black, -0.3, 0.72, s * (W / 2 + 0.081)));                    // khe cửa
    v.add(box(0.02, 0.55, 0.02, MAT.black, 0.98, 0.72, s * (W / 2 + 0.081)));
    v.add(box(0.14, 0.035, 0.03, MAT.black, -0.12, 0.9, s * (W / 2 + 0.09)));                    // tay nắm
    v.add(rbox(0.16, 0.11, 0.13, black, 0.88, 1.08, s * (W / 2 + 0.06), 0.03));                 // gương
    v.add(box(FX - RX - 0.95, 0.14, 0.03, clad, (FX + RX) / 2, 0.42, s * (W / 2 + 0.07)));      // ốp sườn đen
    [FX, RX].forEach((x) => {                                                                   // ốp vòm bánh đen
      const arch = new THREE.Mesh(new THREE.TorusGeometry(R + 0.1, 0.05, 6, 18, Math.PI), clad);
      arch.position.set(x, 0.34, s * (W / 2 + 0.05));
      v.add(arch);
    });
  });
  // Mũi: dải LED ngang suốt mũi, đèn pha thấp 2 bên, cản đen có hốc gió
  const ledMat = glow(0xffffff, 0.6);
  // (thân có viền bo dày 0,08 m ra ngoài đường viền -> mặt trước thật ở x ~ 1,7, mặt sau ở x ~ -1,68)
  const led = box(0.04, 0.04, W - 0.3, ledMat, 1.64, 0.9, 0); led.userData.keep = true; v.add(led);
  [-1, 1].forEach((s) => v.add(rbox(0.05, 0.12, 0.28, MAT.headlight, 1.7, 0.68, s * 0.56, 0.03)));
  v.add(rbox(0.12, 0.22, W - 0.06, clad, 1.69, 0.44, 0, 0.05));
  v.add(box(0.03, 0.08, 0.7, MAT.black, 1.76, 0.47, 0));
  plate(v, 1.77, 0.4, "front", "30K-VF3.03");
  // Đuôi: đèn hậu thanh ngang, chữ VF 3, cản đen, cánh gió nhỏ trên kính sau
  v.add(box(0.03, 0.06, W - 0.3, MAT.taillight, -1.69, 0.98, 0));
  const badge = sign("VF 3", 0.5, 0.14, { w: 256, h: 72, bg: "#c8102e", color: "#f1f3f5", font: "bold 56px Segoe UI, sans-serif" });
  badge.position.set(-1.695, 0.82, 0); badge.rotation.y = -Math.PI / 2;
  v.add(badge);
  v.add(rbox(0.1, 0.22, W - 0.06, clad, -1.67, 0.44, 0, 0.05));
  v.add(box(0.14, 0.03, W - 0.3, black, -1.42, 1.6, 0));
  plate(v, -1.73, 0.62, "rear", "30K-VF3.03");
  // Nội thất: 2 ghế trước + băng ghế sau, màn hình giữa taplo
  carSeat(v, 0.15, -0.38, 0x343a40, 0.5);
  seatAt(v, 0.1, 0.57, -0.38, { pose: "sitLow" });
  carSeat(v, 0.15, 0.38, 0x343a40, 0.5);
  carSeat(v, -0.85, -0.36, 0x343a40, 0.5);
  carSeat(v, -0.85, 0.36, 0x343a40, 0.5);
  v.add(box(0.28, 0.06, W - 0.3, black, 0.82, 0.95, 0));
  const scr = box(0.03, 0.18, 0.3, glow(0x60a5fa, 0.9), 0.72, 1.06, 0); scr.rotation.z = 0.2; v.add(scr);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 20), MAT.black);
  steer.position.set(0.6, 0.98, -0.38); steer.rotation.set(0, Math.PI / 2, 0.45);
  v.add(steer);
  // Cổng sạc trên hông trước bên trái
  const port = new THREE.Group();
  port.position.set(1.25, 0.86, -(W / 2 + 0.05));
  port.add(box(0.14, 0.1, 0.02, body, 0.07, 0, 0));
  v.add(port);
  const ring = cyl(0.04, 0.02, glow(0x22c55e, 0.1), 1.32, 0.86, -(W / 2 + 0.045), { axis: "z", seg: 14 });
  ring.userData.keep = true;
  v.add(ring);
  // Bánh to so với thân
  axle(v, FX, { R, half: 0.7, width: 0.22, lugs: false });
  axle(v, RX, { R, half: 0.7, width: 0.22, lugs: false });
  v.userData.poses.push((a, dt, t) => {
    ledMat.emissiveIntensity = 0.6 + a * 2.5;
    port.rotation.y = a * 1.8;
    ring.material.emissiveIntensity = a > 0.3 ? 1.2 + Math.sin(t * 3) * 0.8 : 0.1;
  });
  return v;
}

Object.assign(VEHICLE_MAKERS, { supercar, scooter, ev: electricCar, luxury: luxuryCar, vf3 });
