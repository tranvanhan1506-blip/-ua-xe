// Thư viện đường đất sình lầy sau mưa: bùn nâu xám ướt, nhiều vệt bánh xe lún chạy lượn song song (từng cặp bánh lượn cùng nhau),
// gờ bùn bị đẩy lên 2 bên rãnh, nước đọng trong rãnh và vài vũng nước lớn (bóng, phản chiếu trời), mép đường lởm chởm lẫn cỏ.
//   const mud = createMudRoad()
//   mud.material                  -> vật liệu mặt đường bùn (màu + độ bóng + gồ ghề chi tiết; mép đường trong suốt lởm chởm)
//   mud.ribbon(samples, a, b)     -> lưới mặt đường bùn dọc các điểm đường samples[a..b] ({ x, y, z, s, dir, halfW }),
//                                    rãnh lún / gờ / vũng là gồ ghề thật trên lưới (khớp đúng với ảnh)
//   mudLift(off, s, halfW)        -> độ cao mặt bùn so với tim đường (m) tại lệch ngang off, quãng đường s (bánh xe bám theo rãnh lún)
//   mudAt(x, v)                   -> { h, water, rut }: độ cao, độ sâu nước đọng (0 = khô) tại x (m, chuẩn bề rộng W0), v = s / MUD_V
//   const splash = createMudSplash(scene); splash.update(dt, car)   -> bánh xe văng bùn / té nước khi chạy trên đường đất
import { THREE } from "../../lib3d/core.js";

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const MUD_V = 24;                                     // 1 ô ảnh dài 24 m dọc đường (mọi gợn sóng đều lặp đúng theo ô -> không lộ đường nối)
const HALF = 4.1, EDGE = 1.6, W0 = HALF + EDGE;               // nửa bề rộng đường đất, phần mép lẫn cỏ

// Vệt bánh xe: [vị trí ngang (m), sâu (m), nửa bề rộng rãnh (m), biên độ lượn (m), số lần lượn / ô, pha]
//   2 bánh của cùng 1 xe lượn cùng nhau; xe máy để lại vệt đơn hẹp, lượn nhiều
const RUTS = [];
[[-2.05, 0.15, 0.32, 1, 0.3], [2.05, 0.14, 0.38, 1, 2.1], [0.1, 0.11, 0.55, 2, 4.0]].forEach(([c, dep, A, f, ph]) => {
  [-0.8, 0.8].forEach((k) => RUTS.push([c + k, dep, 0.24, A, f, ph]));
});
RUTS.push([-3.2, 0.08, 0.13, 0.4, 2, 1.1], [3.1, 0.07, 0.12, 0.35, 3, 5.0], [-0.9, 0.06, 0.11, 0.7, 1, 2.6], [1.3, 0.06, 0.11, 0.6, 2, 0.7]);
// Vũng nước lớn: [tâm ngang (m), tâm dọc (0..1 của ô), bán kính ngang (m), bán kính dọc (m), sâu]
const PUDDLES = [[-1.6, 0.14, 1.7, 3.2, 0.09], [1.4, 0.52, 2.2, 4.5, 0.1], [0.3, 0.83, 1.3, 2.2, 0.07], [-2.6, 0.66, 1.0, 1.8, 0.06]];

// Những gì chỉ phụ thuộc vị trí dọc đường v (tim các vệt bánh xe, khoảng cách tới các vũng, mực nước): tính 1 lần cho cả hàng
export function mudRow(v) {
  const cx = RUTS.map(([c, , , A, f, ph]) => c + A * Math.sin(TAU * f * v + ph) + A * 0.3 * Math.sin(TAU * (f + 2) * v + ph * 2));
  const pz = PUDDLES.map(([, pv]) => { let dv = v - pv; dv -= Math.round(dv); return dv * MUD_V; });   // (lặp theo ô)
  return { v, cx, pz, WL: -0.075 - 0.09 * (0.5 + 0.5 * Math.sin(TAU * 2 * v + 0.8)) };
}
function rutAt(x, R) {
  let d = 0, lip = 0;
  for (let k = 0; k < RUTS.length; k++) {
    const dep = RUTS[k][1], t = Math.abs(x - R.cx[k]) / RUTS[k][2];
    if (t < 1) d = Math.min(d, -dep * (1 - t * t));                                   // rãnh lòng máng
    else if (t < 2.4) { const u = (t - 1) / 1.4; lip = Math.max(lip, dep * 1.4 * u * (1 - u)); }   // gờ bùn bị bánh xe đẩy lên 2 bên
  }
  return d < 0 ? d : lip;
}
function puddleAt(x, R) {
  let k = 0;
  for (let i = 0; i < PUDDLES.length; i++) {
    const [px, pv, rx, rv, dep] = PUDDLES[i], dz = R.pz[i];
    if (Math.abs(dz) > rv * 1.3 || Math.abs(x - px) > rx * 1.3) continue;
    const a = Math.atan2(dz, x - px);
    const wob = 1 + 0.18 * Math.sin(3 * a + pv * 9) + 0.1 * Math.sin(5 * a + px);       // mép vũng méo, không tròn đều
    const r = Math.hypot((x - px) / rx, dz / rv) / wob;
    if (r < 1) k = Math.max(k, dep * (1 - r * r));
  }
  return k;
}
// Mặt bùn tại (x, v): v = s / MUD_V (R = mudRow(v) nếu đã có). Nước đọng tới mực WL (mực nước đổi dần dọc đường: có khúc rãnh khô, có khúc đầy nước)
export function mudAt(x, v, R = mudRow(v)) {
  const bump = 0.025 * Math.sin(TAU * 3 * v + x * 1.7) * Math.sin(x * 2.3 + TAU * 2 * v + 1) + 0.015 * Math.sin(TAU * 7 * v + x * 3.1 + 2);
  const rut = rutAt(x, R), h = rut + bump - puddleAt(x, R);
  return { h: Math.max(h, R.WL), water: Math.max(0, R.WL - h), rut };
}
// Độ cao mặt bùn so với tim đường tại lệch ngang off (m), quãng đường s: dùng chung cho lưới mặt đường và bánh xe
//   (ảnh ứng với bề rộng chuẩn W0: đường hẹp / rộng hơn thì co giãn theo; mép đường hạ dần xuống sát mặt đất)
export function mudLift(off, s, hw, R = mudRow(s / MUD_V), lift = 0.12) {
  const W = hw + EDGE, fade = 1 - smooth(hw - 0.3, hw + 0.8, Math.abs(off));
  return lift * (0.4 + 0.6 * fade) + (fade > 0 ? mudAt(off * W0 / W, s / MUD_V, R).h * fade : 0);
}
const waterAt = (off, s, hw) => mudAt(off * W0 / (hw + EDGE), s / MUD_V).water;

// ---------- Ảnh: màu, độ nhám, pháp tuyến chi tiết (cùng 1 lưới điểm ảnh) ----------
function makeMaps() {
  const TW = 256, TH = 512, mx = (2 * W0) / TW, mz = MUD_V / TH;   // mét / điểm ảnh
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const H = new Float32Array(TW * TH), WAT = new Float32Array(TW * TH), NZ = new Float32Array(TW * TH), RUT = new Float32Array(TW * TH);
  for (let j = 0; j < TH; j++) {
    const v = 1 - (j + 0.5) / TH, row = mudRow(v);             // hàng j: ảnh lật dọc (flipY)
    for (let i = 0; i < TW; i++) {
    const x = W0 - (i + 0.5) * mx;                              // cột i: u tăng -> x giảm
    const m = mudAt(x, v, row), n = rnd();
    const k = j * TW + i;
    NZ[k] = n; WAT[k] = m.water; RUT[k] = m.rut;
    H[k] = m.h + (m.water > 0 ? 0 : (n - 0.5) * 0.012);                                // sần sùi nhỏ (nước thì phẳng lặng)
  } }
  const mk = () => { const c = document.createElement("canvas"); c.width = TW; c.height = TH; const g = c.getContext("2d"); return [c, g, g.createImageData(TW, TH)]; };
  const [cc, gc, ic] = mk(), [cr, gr, ir] = mk(), [cn, gn, inn] = mk();
  const LIGHT = [136, 123, 108], MID = [106, 93, 80], DARK = [66, 55, 45], SKY = [156, 164, 170], MUDW = [88, 76, 63];
  const GRASS = [[78, 112, 46], [96, 132, 52], [62, 94, 38]];
  const col = [0, 0, 0];                                     // (màu đang tô: trộn tại chỗ, không tạo mảng mới mỗi điểm ảnh -> nhanh)
  const set = (a) => { col[0] = a[0]; col[1] = a[1]; col[2] = a[2]; };
  const mix = (b, t) => { col[0] += (b[0] - col[0]) * t; col[1] += (b[1] - col[1]) * t; col[2] += (b[2] - col[2]) * t; };
  const cd = ic.data, rd = ir.data, nd = inn.data;
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const k = j * TW + i, o = k * 4, x = W0 - (i + 0.5) * mx, v = 1 - (j + 0.5) / TH, h = H[k], w = WAT[k], n = NZ[k];
    // màu bùn: chỗ thấp ướt sẫm, gờ cao khô sáng; vân loang lổ lớn + hạt nhỏ
    const blot = 0.5 + 0.25 * Math.sin(TAU * 2 * v + x * 0.9) + 0.25 * Math.sin(TAU * 5 * v - x * 1.6 + 1.3);
    set(MID); mix(LIGHT, smooth(-0.01, 0.05, h) * 0.8 + blot * 0.25);
    mix(DARK, smooth(-0.02, -0.12, h) * 0.85);
    let rough = 0.8 - 0.35 * smooth(-0.01, -0.1, h);
    // vân lốp xe trong rãnh (gạch ngang mờ)
    if (RUT[k] < -0.04 && Math.sin((v * MUD_V) * TAU / 0.3 + x * 4) > 0.55) mix(DARK, 0.25);
    if (w > 0) {                                                                          // nước đọng: mép đục màu bùn, giữa trong phản chiếu trời
      set(MUDW); mix(SKY, smooth(0, 0.05, w) * 0.7);
      rough = 0.05 + 0.25 * (1 - smooth(0, 0.02, w));
    }
    if (n > 0.985 && w === 0) mix(n > 0.993 ? LIGHT : DARK, 0.6);                         // bùn văng lấm tấm
    const sh = 0.94 + n * 0.12;
    col[0] *= sh; col[1] *= sh; col[2] *= sh;
    // mép đường: lởm chởm, lẫn cỏ; ngoài mép trong suốt (để lộ mặt đất)
    const ax = Math.abs(x), edge = HALF - 0.2 + 0.35 * Math.sin(TAU * 3 * v + (x > 0 ? 0 : 2)) + 0.25 * Math.sin(TAU * 7 * v + x);
    let alpha = 255;
    if (ax > edge) {
      const t = (ax - edge) / 1.3;
      if (n < t * 0.9 + 0.1) { const c0 = col.slice(); set(GRASS[Math.floor(n * 97) % 3]); mix(c0, 0.15 * (1 - t)); }   // cỏ lấn ra mặt đường
      else mix(DARK, 0.4);
      if (t > 1 || n < t * t * 0.8) alpha = 0;
      rough = 0.95;
    }
    cd[o] = col[0]; cd[o + 1] = col[1]; cd[o + 2] = col[2]; cd[o + 3] = alpha;
    rd[o] = rd[o + 1] = rd[o + 2] = rough * 255; rd[o + 3] = 255;
    // pháp tuyến từ độ cao chi tiết (lặp theo ô)
    const L = H[j * TW + ((i + TW - 1) % TW)], R = H[j * TW + ((i + 1) % TW)], U = H[((j + TH - 1) % TH) * TW + i], D = H[((j + 1) % TH) * TW + i];
    const du = (R - L) / (2 * mx) * -1, dv = (U - D) / (2 * mz);                          // (u tăng = x giảm; hàng trên = v lớn)
    const nl = Math.hypot(du, dv, 1);
    nd[o] = (-du / nl * 0.5 + 0.5) * 255; nd[o + 1] = (-dv / nl * 0.5 + 0.5) * 255; nd[o + 2] = (1 / nl * 0.5 + 0.5) * 255; nd[o + 3] = 255;
  }
  gc.putImageData(ic, 0, 0); gr.putImageData(ir, 0, 0); gn.putImageData(inn, 0, 0);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  return { map: tex(cc, true), roughnessMap: tex(cr), normalMap: tex(cn) };
}

export function createMudRoad() {
  const maps = makeMaps();
  const material = new THREE.MeshStandardMaterial({
    ...maps, roughness: 1, metalness: 0, alphaTest: 0.5, normalScale: new THREE.Vector2(1.2, 1.2),
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  // Lưới mặt đường: mỗi điểm đường (4 m) chia 4 hàng, 49 cột ngang -> rãnh lún và gờ bùn là gồ ghề thật
  function ribbon(samples, a, b, { sub = 4, cols = 49, lift = 0.12 } = {}) {
    const P = [], UV = [], I = [];
    let rows = 0;
    const row = (p, q, t) => {
      const x0 = p.x + (q.x - p.x) * t, y0 = p.y + (q.y - p.y) * t, z0 = p.z + (q.z - p.z) * t, s = p.s + (q.s - p.s) * t;
      let dx = p.dir[0] + (q.dir[0] - p.dir[0]) * t, dz = p.dir[1] + (q.dir[1] - p.dir[1]) * t;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const hw = p.halfW + (q.halfW - p.halfW) * t, W = hw + EDGE, nx = -dz, nz = dx, mr = mudRow(s / MUD_V);
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1), off = W - u * 2 * W;
        P.push(x0 + nx * off, y0 + mudLift(off, s, hw, mr, lift), z0 + nz * off);
        UV.push(u, s / MUD_V);
      }
      if (rows) { const k = rows * cols; for (let c = 0; c < cols - 1; c++) I.push(k - cols + c, k - cols + c + 1, k + c, k - cols + c + 1, k + c + 1, k + c); }
      rows++;
    };
    for (let i = a; i < b; i++) for (let k = 0; k < sub; k++) row(samples[i], samples[i + 1], k / sub);
    row(samples[b - 1] || samples[b], samples[b], 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
    geo.setIndex(I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material); m.receiveShadow = true;
    return m;
  }
  return { material, ribbon };
}

// ---------- Bánh xe văng bùn: hạt bùn bắn ra sau 2 bánh sau, rơi xuống bám lại trên mặt đường rồi biến mất; qua vũng nước thì té nước ----------
export function createMudSplash(scene, { max = 500 } = {}) {
  const pos = new Float32Array(max * 3).fill(-1e5), col = new Float32Array(max * 3), vel = new Float32Array(max * 3), life = new Float32Array(max), floor = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const dot = document.createElement("canvas"); dot.width = dot.height = 32;           // hạt tròn
  { const g = dot.getContext("2d"); g.fillStyle = "#fff"; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill(); }
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.2, vertexColors: true, map: new THREE.CanvasTexture(dot), alphaTest: 0.5 }));
  pts.frustumCulled = false;
  scene.add(pts);
  let next = 0, acc = 0;
  function emit(x, y, z, vx, vy, vz, water) {
    const i = next; next = (next + 1) % max;
    pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3);
    const k = 0.8 + Math.random() * 0.4;
    if (water) col.set([0.3 * k, 0.32 * k, 0.34 * k], i * 3); else col.set([0.075 * k, 0.055 * k, 0.035 * k], i * 3);   // (màu tuyến tính: số nhỏ = nâu sẫm)
    life[i] = 0.7 + Math.random() * 0.6; floor[i] = y - 0.28;
  }
  // car: xe người chơi (createPlayerCar) - chỉ văng khi chạy trên đường đất (không tính trên cầu)
  function update(dt, car) {
    const st = car.state, r = st.road, spd = Math.abs(st.speed);
    if (r && st.onRoad && r.type === "dirt" && !r.bridge && !r.stub && spd > 1.5) {
      acc += dt * Math.min(90, spd * 6);
      const yw = car.root.rotation.y, fx = Math.cos(yw), fz = -Math.sin(yw), sx = fz, sz = -fx, p = car.root.position, back = Math.sign(st.speed);
      while (acc >= 1) {
        acc--;
        for (const sd of [1, -1]) {
          const wx = p.x - fx * st.L * 0.33 * back + sx * st.W * 0.4 * sd, wz = p.z - fz * st.L * 0.33 * back + sz * st.W * 0.4 * sd;
          const water = waterAt(r.off + st.W * 0.4 * sd, r.s, r.halfW) > 0.005;
          const kb = spd * (0.2 + Math.random() * 0.25), up = 1.2 + Math.random() * 2.2 + spd * 0.06 + (water ? 1 : 0), side = (Math.random() - 0.3) * 1.6 * sd;
          emit(wx, p.y + 0.25, wz, -fx * kb * back + sx * side, up, -fz * kb * back + sz * side, water);
        }
      }
    }
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const o = i * 3;
      if (life[i] <= 0) { pos[o + 1] = -1e5; continue; }
      if (pos[o + 1] <= floor[i]) continue;                                            // đã rơi xuống: bám lại trên mặt đường
      vel[o + 1] -= 9.8 * dt;
      pos[o] += vel[o] * dt; pos[o + 1] = Math.max(floor[i], pos[o + 1] + vel[o + 1] * dt); pos[o + 2] += vel[o + 2] * dt;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  }
  return { update, points: pts };
}
