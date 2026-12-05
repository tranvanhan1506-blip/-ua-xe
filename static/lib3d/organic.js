// Hình khối "hữu cơ" cho con vật: dựng bề mặt liền mạch chạy theo một đường xương sống,
// và vẽ bộ lông (màu lưng - bụng, sọc, đốm, vảy, nếp nhăn, sợi lông) thành ảnh phủ lên bề mặt.
//
//   const body = loft(stations, material)      // stations: [[x, y, trên, dưới, ngang], ...]
//     - (x, y): tâm mặt cắt (nằm trong mặt phẳng xy, z = 0 là giữa thân)
//     - trên / dưới: bán kính phía "trên" và "dưới" mặt cắt; ngang: nửa bề ngang (theo z)
//       (đường đi nằm ngang thì "trên" là lưng, "dưới" là bụng; đường đi thẳng xuống - như chân - thì "trên" là phía trước)
//   body.userData.at(x, angle, inset) -> điểm trên bề mặt tại vị trí x (đường đi phải tiến dần theo x), góc quanh mặt cắt
//     angle: 0 = trên (lưng), π/2 = bên phải (+z), π = dưới (bụng), -π/2 = bên trái
//   furMaterial({ ... }) -> vật liệu có ảnh bộ lông (xem chú thích bên dưới)
import { THREE } from "./core.js";

// Nội suy mượt (Catmull-Rom) một dãy số tại vị trí t (0..1)
function spline(vals, t) {
  const n = vals.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), u = f - i;
  const p0 = vals[Math.max(0, i - 1)], p1 = vals[i], p2 = vals[Math.min(n, i + 1)], p3 = vals[Math.min(n, i + 2)];
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
}

export function loft(stations, material, { seg = 48, around = 24, cap = true } = {}) {
  const xs = stations.map((s) => s[0]), ys = stations.map((s) => s[1]);
  const tops = stations.map((s) => s[2]), bots = stations.map((s) => s[3]), sides = stations.map((s) => s[4]);
  const pos = [], uv = [], idx = [];
  const center = (t) => new THREE.Vector3(spline(xs, t), spline(ys, t), 0);
  const frame = (t) => {
    const a = center(Math.max(0, t - 0.002)), b = center(Math.min(1, t + 0.002));
    const tan = b.sub(a).normalize();
    const side = new THREE.Vector3(0, 0, 1);
    const up = new THREE.Vector3().crossVectors(side, tan).normalize();
    return { up, side };
  };
  const point = (t, ang, inset = 0) => {
    const c = center(t), { up, side } = frame(t);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ry = (ca >= 0 ? spline(tops, t) : spline(bots, t)) - inset, rz = spline(sides, t) - inset;
    return c.addScaledVector(up, ca * Math.max(0, ry)).addScaledVector(side, sa * Math.max(0, rz));
  };
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    for (let j = 0; j <= around; j++) {
      const ang = (j / around) * Math.PI * 2;
      const p = point(t, ang);
      pos.push(p.x, p.y, p.z);
      uv.push(t, j / around);
    }
  }
  const row = around + 1;
  for (let i = 0; i < seg; i++) for (let j = 0; j < around; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, a + 1, b, b, a + 1, b + 1);   // mặt hướng ra ngoài
  }
  // Bịt 2 đầu
  if (cap) [0, seg].forEach((i, k) => {
    const c = center(i / seg), ci = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    uv.push(i / seg, 0.5);
    for (let j = 0; j < around; j++) {
      const a = i * row + j;
      if (k === 0) idx.push(ci, a + 1, a); else idx.push(ci, a, a + 1);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.castShadow = m.receiveShadow = true;
  // Tìm t ứng với x (đường đi tiến dần theo x) rồi lấy điểm trên bề mặt
  const tAtX = (x) => {
    let lo = 0, hi = 1;
    const asc = spline(xs, 1) > spline(xs, 0);
    for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if ((spline(xs, mid) < x) === asc) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  m.userData.at = (x, ang, inset = 0) => point(tAtX(x), ang, inset);
  m.userData.atT = point;
  return m;
}

// ---------- Ảnh bộ lông ----------
// furMaterial({
//   base, back (màu sống lưng, sẫm hơn), belly (màu bụng), bellyWidth (0..1),
//   pattern: "stripes" | "spots" | "rosettes" | "patches" | "scales" | "wrinkles" | "dapple" | null,
//   patternColor, patternCore (lõi đốm hoa), count, seed, uRange: [đầu, cuối] (chỉ vẽ hoa văn trong khoảng này theo chiều dài),
//   bands: [[u đầu, u cuối, màu], ...] (dải quấn quanh thân), muzzle: { color, from } (đầu mõm sáng màu - dùng cho đầu), noise (độ lộn xộn sợi lông 0..1), hair (độ dài sợi lông, px),
//   rough, bump (độ gồ ghề), repeat: [u, v], size: [rộng, cao] của ảnh (mặc định 512 x 256)
// })
const texCache = new Map();
function rng(seed) { let s = seed % 2147483647 || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const css = (c) => "#" + new THREE.Color(c).getHexString();
function mix(a, b, t) { return new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, t))); }

function paintFur(o) {
  const [W, H] = o.size || [512, 256];                // ảnh nhỏ cho bộ phận nhỏ (đầu, chân, đuôi)
  const k = W / 512;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const b = document.createElement("canvas"); b.width = W; b.height = H;
  const ctx = c.getContext("2d"), bx = b.getContext("2d");
  const rand = rng(o.seed || 1);
  // v: 0 = sống lưng, 0.25 = hông phải, 0.5 = bụng, 0.75 = hông trái, 1 = lại sống lưng
  const back = o.back ?? o.base, belly = o.belly ?? o.base, bw = o.bellyWidth ?? 0.25;
  for (let y = 0; y < H; y++) {
    const v = y / H, d = Math.min(v, 1 - v) * 2;      // 0 ở sống lưng, 1 ở bụng
    let col = mix(back, o.base, d / 0.35);
    if (d > 1 - bw) col = mix(col, belly, (d - (1 - bw)) / (bw * 0.6));
    ctx.fillStyle = "#" + col.getHexString();
    ctx.fillRect(0, y, W, 1);
  }
  if (o.muzzle) {                                      // đầu mõm sáng màu (phía trước, nửa dưới)
    const x0 = o.muzzle.from * W;
    const grd = ctx.createLinearGradient(x0, 0, x0 + 40, 0);
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(1, css(o.muzzle.color));
    ctx.fillStyle = grd;
    ctx.fillRect(x0, H * 0.2, W - x0, H * 0.6);
  }
  bx.fillStyle = "#808080";
  bx.fillRect(0, 0, W, H);
  const [u0, u1] = o.uRange || [0, 1];
  const inU = () => (u0 + rand() * (u1 - u0)) * W;
  const sideV = () => (rand() < 0.5 ? rand() * 0.42 : 0.58 + rand() * 0.42) * H;   // hai bên + lưng (không vẽ dưới bụng)
  const pc = css(o.patternColor || 0x111111), n = o.count || 20;
  const blob = (x, y, rx, ry, color, rot = 0) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); };
  const wrapDo = (x, fn) => [x - W, x, x + W].forEach(fn);
  if (o.pattern === "stripes") {
    for (let i = 0; i < n; i++) {
      const u = (u0 + (i + 0.5 + (rand() - 0.5) * 0.4) / n * (u1 - u0)) * W;
      const len = (o.stripeLen ?? 0.4) * (0.75 + rand() * 0.25), w = (o.stripeW ?? 7) * (0.7 + rand() * 0.6);
      [[0, 1], [H, -1]].forEach(([y0, dir]) => {        // từ sống lưng xuống 2 bên
        ctx.strokeStyle = pc;
        ctx.lineCap = "round";
        let x = u, y = y0;
        const steps = 10;
        for (let k = 0; k < steps; k++) {
          const nx = x + (rand() - 0.5) * 10, ny = y + dir * (len * H) / steps;
          ctx.lineWidth = w * (1 - k / steps * 0.7);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
          x = nx; y = ny;
        }
        if (rand() < 0.5) { ctx.lineWidth = w * 0.5; ctx.beginPath(); ctx.moveTo(u + 8, y0 + dir * len * H * 0.3); ctx.lineTo(u + 18, y0 + dir * len * H * 0.45); ctx.stroke(); }
      });
    }
  } else if (o.pattern === "spots") {
    for (let i = 0; i < n; i++) { const x = inU(), y = sideV(), r = (o.spotR ?? 6) * (0.6 + rand() * 0.8); wrapDo(x, (xx) => blob(xx, y, r, r * (0.7 + rand() * 0.4), pc, rand() * 3)); }
  } else if (o.pattern === "rosettes") {
    const core = css(o.patternCore || o.base);
    for (let i = 0; i < n; i++) {
      const x = inU(), y = sideV(), r = (o.spotR ?? 9) * (0.7 + rand() * 0.6);
      wrapDo(x, (xx) => {
        blob(xx, y, r * 0.75, r * 0.7, core);
        const k = 4 + Math.floor(rand() * 3);
        for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2 + rand() * 0.5; blob(xx + Math.cos(a) * r, y + Math.sin(a) * r * 0.9, r * 0.38, r * 0.24, pc, a + Math.PI / 2); }
      });
    }
    for (let i = 0; i < n; i++) { const x = inU(), y = sideV(); blob(x, y, 2.5, 2.5, pc); }   // chấm nhỏ xen kẽ
  } else if (o.pattern === "patches") {               // hươu cao cổ: mảng lớn ngăn cách bởi đường sáng
    const cell = o.cell ?? 28;
    ctx.fillStyle = pc;
    for (let gy = -1; gy < H / cell + 1; gy++) for (let gx = -1; gx < W / cell + 1; gx++) {
      const cx = (gx + 0.5 + (gy % 2) * 0.5) * cell + (rand() - 0.5) * cell * 0.3, cy = (gy + 0.5) * cell + (rand() - 0.5) * cell * 0.3;
      if (Math.min(cy / H, 1 - cy / H) * 2 > 0.85) continue;          // bụng không có mảng
      ctx.beginPath();
      const k = 6;
      for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2 + rand() * 0.4, r = cell * (0.36 + rand() * 0.1); ctx[j ? "lineTo" : "moveTo"](cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9); }
      ctx.closePath(); ctx.fill();
    }
  } else if (o.pattern === "scales") {                // cá sấu: lưới vảy, lưng vảy to sẫm
    for (let gy = 0; gy < H; gy += 10) for (let gx = 0; gx < W; gx += 12) {
      const v = gy / H, d = Math.min(v, 1 - v) * 2;
      ctx.strokeStyle = css(mix(o.base, 0x000000, d < 0.3 ? 0.45 : 0.25));
      ctx.lineWidth = d < 0.3 ? 2 : 1;
      ctx.strokeRect(gx + (gy / 10 % 2) * 6, gy, 12, 10);
      bx.fillStyle = d < 0.3 ? "#b0b0b0" : "#999";
      bx.fillRect(gx + (gy / 10 % 2) * 6 + 2, gy + 2, 8, 6);
    }
  } else if (o.pattern === "wrinkles") {              // da voi / tê giác: nếp nhăn ngang
    for (let i = 0; i < (o.count || 220); i++) {
      const x = rand() * W, y = rand() * H, l = 10 + rand() * 30;
      ctx.strokeStyle = `rgba(0,0,0,${0.08 + rand() * 0.12})`;
      ctx.lineWidth = 1 + rand();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + l / 2, y + (rand() - 0.5) * 8, x + l, y + (rand() - 0.5) * 4); ctx.stroke();
      bx.strokeStyle = "#5a5a5a"; bx.lineWidth = 2;
      bx.beginPath(); bx.moveTo(x, y); bx.lineTo(x + l, y); bx.stroke();
    }
  } else if (o.pattern === "dapple") {                // nai: hàng chấm trắng dọc sống lưng
    for (let i = 0; i < n; i++) { const x = inU(), y = (rand() < 0.5 ? 0.12 + rand() * 0.2 : 0.68 + rand() * 0.2) * H; blob(x, y, 3.5, 3, pc); }
  }
  if (o.bands) o.bands.forEach(([a, b2, color]) => {          // dải màu quấn quanh thân (đai vai gấu trúc...)
    ctx.fillStyle = css(color);
    ctx.fillRect(a * W, 0, (b2 - a) * W, H);
  });
  if (o.sideStripe) {                                 // linh dương: sọc đen dọc hông
    ctx.fillStyle = css(o.sideStripe);
    [0.33, 0.67].forEach((v) => ctx.fillRect(0, v * H - 4, W, 8));
  }
  // Sợi lông: nhiều nét ngắn đậm nhạt hơi lệch màu, xuôi theo chiều dài thân
  const hair = (o.hair ?? 5) * k, noise = o.noise ?? 0.5, strokes = Math.round(5000 * noise * (W * H) / (512 * 256));
  for (let i = 0; i < strokes; i++) {
    const x = rand() * W, y = rand() * H, l = hair * (0.5 + rand()), a = (rand() - 0.5) * 0.6;
    const k = rand() < 0.5 ? 0 : 255;
    ctx.strokeStyle = `rgba(${k},${k},${k},${0.05 + rand() * 0.08})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    bx.strokeStyle = k ? "#9a9a9a" : "#666";
    bx.beginPath(); bx.moveTo(x, y); bx.lineTo(x - Math.cos(a) * l, y + Math.sin(a) * l); bx.stroke();
  }
  return [c, b];
}

export function furMaterial(o) {
  const key = JSON.stringify(o);
  if (!texCache.has(key)) {
    const [c, b] = paintFur(o);
    const map = new THREE.CanvasTexture(c), bump = new THREE.CanvasTexture(b);
    map.colorSpace = THREE.SRGBColorSpace;
    [map, bump].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (o.repeat) t.repeat.set(...o.repeat); });
    // (vẽ cả mặt trong: khe hở nhỏ ở chỗ ghép cổ / chân vẫn trông liền khối)
    texCache.set(key, new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: o.bump ?? 1.5, roughness: o.rough ?? 0.92, metalness: 0, side: THREE.DoubleSide }));
  }
  return texCache.get(key);
}
