// Thư viện đồ mặc cho người (characters.js): áo giáp, giáp vai / tay / ống chân, mũ sắt, mũ trùm, áo choàng, ống tên,
// thắt lưng + túi + bao kiếm, khăn rằn, gùi, áo gi-lê nhiều túi, ủng cao, váy áo lính (tunic)...
// Mỗi món là 1 hàm GEAR[tên](rig, tuỳ chọn) gắn hình vào đúng khớp của người (rig = person.userData.rig, xem makePerson).
//   Khai báo trong trang phục (OUTFITS ở characters.js): gear: [["cuirass", { style: "plate" }], ["cape", { color: 0x2b5fb3 }]]
//   -> makePerson tự mặc trước khi gộp khối.  Mặc thêm sau khi đã dựng: wearGear(person, [["quiver"]])
// Món nào cử động (áo choàng bay, chùm lông mũ rung, vạt áo theo chân) thì đẩy hàm vào rig.extras: (dt, t, ctx) => {...}
//   ctx = { pose: tên dáng, walk: nhịp bước -1..1, moving: 0..1 }
// Hình dựng theo toạ độ khớp: mét, mặt người hướng +x, bên phải +z, y lên (như characters.js).
import { THREE } from "./core.js";

// ---------- Vật liệu (ảnh vẽ bằng canvas, dùng chung theo khoá) ----------
const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const css = (c) => "#" + new THREE.Color(c).getHexString();
const shade = (c, k) => css(new THREE.Color(c).multiplyScalar(k));
const tint = (c, k) => css(new THREE.Color(c).lerp(new THREE.Color(0xffffff), k));
function rng(seed) { let s = Math.abs(Math.floor(seed)) % 2147483647 || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
export const solid = (color, rough = 0.6, metal = 0) => memo(`s${color}|${rough}|${metal}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));

// Ảnh phủ: u (dọc theo món đồ, 0 -> 1) = trục ngang canvas, v (vòng quanh, 0.5 = phía trước) = trục dọc canvas
function canvasMat(key, draw, { rough = 0.8, metal = 0, double = false, W = 256, H = 128, repeat = null } = {}) {
  return memo(key, () => {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    draw(g, W, H, rng(key.length * 131 + W));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    return new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: metal, side: double ? THREE.DoubleSide : THREE.FrontSide });
  });
}
const rivet = (g, x, y, r = 2.2) => { g.fillStyle = "rgba(0,0,0,0.45)"; g.beginPath(); g.arc(x + 0.6, y + 0.8, r, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,0.75)"; g.beginPath(); g.arc(x, y, r * 0.8, 0, 7); g.fill(); };
// viền trang trí [u0, u1, màu] theo chiều dọc món đồ
const trims = (g, W, H, list = []) => list.forEach(([u0, u1, c]) => { g.fillStyle = css(c); g.fillRect(u0 * W, 0, (u1 - u0) * W, H); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(u0 * W, 0, 1, H); g.fillRect(u1 * W - 1, 0, 1, H); });

export const MATS = {
  // Thép tấm: vệt mài, gờ giữa ngực (ribs: các v có gờ), các lá giáp chồng (lames: các u có mép lá + đinh tán), viền
  plate: (color = 0xc7ced6, { lames = [], ribs = [0.5], trim = [], double = false } = {}) => canvasMat(`plate${color}${lames}${ribs}${JSON.stringify(trim)}${double}`, (g, W, H, r) => {
    g.fillStyle = css(color); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"; g.fillRect(r() * W, r() * H, 6 + r() * 30, 1); }
    ribs.forEach((v) => { const y = v * H; g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, y - 4, W, 2); g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(0, y - 1, W, 2); g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, y + 2, W, 2); });
    lames.forEach((u) => { const x = u * W; g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(x - 1, 0, 2, H); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x + 1, 0, 2, H); for (let y = 6; y < H; y += H / 10) rivet(g, x + 5, y); });
    trims(g, W, H, trim);
  }, { rough: 0.3, metal: 0.82, double }),
  // Da thuộc: loang màu, đường chỉ khâu 2 mép, đinh tán (studs)
  leather: (color = 0x7b4a26, { studs = false, trim = [], double = false } = {}) => canvasMat(`lth${color}${studs}${JSON.stringify(trim)}${double}`, (g, W, H, r) => {
    g.fillStyle = css(color); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) { g.fillStyle = r() < 0.6 ? shade(color, 0.75) : tint(color, 0.15); g.globalAlpha = 0.18; g.beginPath(); g.ellipse(r() * W, r() * H, 6 + r() * 18, 3 + r() * 10, r() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    g.strokeStyle = tint(color, 0.45); g.lineWidth = 1.2; g.setLineDash([4, 3]);
    [5, W - 5].forEach((x) => { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); });
    g.setLineDash([]);
    if (studs) for (let x = 14; x < W - 8; x += 22) for (let y = 8; y < H; y += 14) { const xx = x + ((y / 14) % 2) * 11; g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(xx - 1, y - 1, 4, 3); g.fillStyle = "#c9a227"; g.fillRect(xx - 1.5, y - 1.5, 3, 2.4); }
    trims(g, W, H, trim);
  }, { rough: 0.72, double }),
  // Giáp lá (lamellar): hàng lá nhỏ chồng lên nhau, dây buộc đỏ
  lamellar: (color = 0xa8a8a0, { trim = [] } = {}) => canvasMat(`lam${color}${JSON.stringify(trim)}`, (g, W, H, r) => {
    g.fillStyle = shade(color, 0.4); g.fillRect(0, 0, W, H);
    const rw = 16, cw = 9;
    for (let x = 0, row = 0; x < W; x += rw, row++) for (let y = -cw; y < H + cw; y += cw) {
      const yy = y + (row % 2) * cw / 2;
      g.fillStyle = shade(color, 0.82 + r() * 0.3); g.fillRect(x + 1, yy + 1, rw - 1, cw - 2);
      g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x + rw - 4, yy + 1, 2, cw - 2);
      g.fillStyle = "#9b2226"; g.fillRect(x + 3, yy + cw / 2 - 1, 2, 2);
    }
    trims(g, W, H, trim);
  }, { rough: 0.42, metal: 0.55 }),
  // Áo bông chần (gambeson): đường chần dọc thân, giữa 2 đường phồng lên
  gambeson: (color = 0xc9b48a, { trim = [] } = {}) => canvasMat(`gam${color}${JSON.stringify(trim)}`, (g, W, H, r) => {
    g.fillStyle = css(color); g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 9) {
      const gr = g.createLinearGradient(0, y, 0, y + 9);
      gr.addColorStop(0, shade(color, 0.7)); gr.addColorStop(0.5, tint(color, 0.12)); gr.addColorStop(1, shade(color, 0.7));
      g.fillStyle = gr; g.fillRect(0, y, W, 9);
    }
    for (let i = 0; i < 600; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)"; g.fillRect(r() * W, r() * H, 2, 1); }
    trims(g, W, H, trim);
  }, { rough: 0.95 }),
  // Lưới sắt (mail): vòng nhỏ dày đặc
  mail: (color = 0x9aa3ab) => canvasMat(`mail${color}`, (g, W, H) => {
    g.fillStyle = shade(color, 0.35); g.fillRect(0, 0, W, H);
    g.lineWidth = 1.3;
    for (let y = 0, k = 0; y < H + 4; y += 3.2, k++) for (let x = (k % 2) * 2; x < W + 4; x += 4) {
      g.strokeStyle = k % 3 ? css(color) : tint(color, 0.3); g.beginPath(); g.arc(x, y, 1.9, 0, 7); g.stroke();
    }
  }, { rough: 0.45, metal: 0.7, repeat: [1, 1], double: true }),
  // Vải: sợi vải + viền (trim) + kẻ dọc (vtrims: [v0, v1, màu] - dải chạy dọc món đồ)
  cloth: (color, { trim = [], vtrims = [], double = true, pattern = "plain", accent = null } = {}) => canvasMat(`cl${color}${JSON.stringify(trim)}${JSON.stringify(vtrims)}${double}${pattern}${accent}`, (g, W, H, r) => {
    g.fillStyle = css(color); g.fillRect(0, 0, W, H);
    if (pattern === "check") { g.fillStyle = css(accent ?? 0x111111); for (let x = 0; x < W; x += 8) for (let y = (x / 8) % 2 * 4; y < H; y += 8) g.fillRect(x, y, 4, 4); }
    for (let i = 0; i < W * 3; i++) { g.fillStyle = r() < 0.5 ? shade(color, 0.8) : tint(color, 0.2); g.globalAlpha = 0.16; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1); }
    g.globalAlpha = 0.1; g.fillStyle = shade(color, 0.6);
    for (let i = 0; i < 12; i++) g.fillRect(r() * W, 0, 2 + r() * 3, H);       // nếp gấp
    g.globalAlpha = 1;
    vtrims.forEach(([v0, v1, c]) => { g.fillStyle = css(c); g.fillRect(0, v0 * H, W, (v1 - v0) * H); });
    trims(g, W, H, trim);
  }, { rough: 0.88, double }),
  // Tre đan (gùi, giỏ)
  woven: (color = 0xc8a165) => canvasMat(`wov${color}`, (g, W, H) => {
    g.fillStyle = shade(color, 0.55); g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 8) for (let y = 0; y < H; y += 8) {
      const h = ((x + y) / 8) % 2;
      g.fillStyle = h ? css(color) : shade(color, 0.85); g.fillRect(x + 1, y + 1, h ? 7 : 6, h ? 6 : 7);
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x + 1, y + 1, h ? 7 : 1, h ? 1 : 7);
    }
  }, { rough: 0.9, double: true, repeat: [2, 2] }),
  // Chùm lông / tóc ngựa trên mũ: sợi chạy dọc
  strands: (color) => canvasMat(`str${color}`, (g, W, H, r) => {
    g.fillStyle = css(color); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { g.strokeStyle = r() < 0.5 ? shade(color, 0.6) : tint(color, 0.25); g.globalAlpha = 0.6; const y = r() * H; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W * 0.3, y + (r() - 0.5) * 8, W * 0.7, y + (r() - 0.5) * 8, W, y + (r() - 0.5) * 6); g.stroke(); }
    g.globalAlpha = 1;
  }, { rough: 0.75 }),
};

// ---------- Hình cơ bản ----------
function mesh(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o; }
function joint(parent, x, y, z) { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; }   // khớp cử động riêng (không gộp khối)
const cr = (v, t) => {                                                      // nội suy mượt qua các trạm (như organic.js)
  const n = v.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), u = f - i;
  const p0 = v[Math.max(0, i - 1)], p1 = v[i], p2 = v[Math.min(n, i + 1)], p3 = v[Math.min(n, i + 2)];
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
};
// Vỏ quanh trục đứng: mặt cắt ngang là elip lệch, trạm [x tâm, y, bán kính phía sau (-x), phía trước (+x), ngang (z)].
// Quét góc a0 -> a1 (0 = sau lưng, π/2 = bên phải +z, π = phía trước, 3π/2 = bên trái). uv: u dọc theo trạm, v = góc / 2π (rel: tính từ a0)
export function shellGeo(st, { a0 = 0, a1 = Math.PI * 2, seg = 12, around = 24, rel = false } = {}) {
  const col = (k) => st.map((s) => s[k]);
  const X = col(0), Y = col(1), B = col(2), F = col(3), Sd = col(4);
  const pos = [], uv = [], idx = [], row = around + 1;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, x = cr(X, t), y = cr(Y, t), b = cr(B, t), f = cr(F, t), s = cr(Sd, t);
    for (let j = 0; j <= around; j++) {
      const a = a0 + (a1 - a0) * (j / around), c = Math.cos(a);
      pos.push(x - c * (c >= 0 ? b : f), y, Math.sin(a) * s);
      uv.push(t, rel ? j / around : (((a / (Math.PI * 2)) % 1) + 1) % 1);
    }
  }
  const up = Y.at(-1) > Y[0];
  for (let i = 0; i < seg; i++) for (let j = 0; j < around; j++) {
    const a = i * row + j, b = a + row;
    if (up) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Ống thuôn cong qua các điểm (chùm lông mũ, dây đeo): bán kính r(f) theo quãng 0..1, flat: dẹt theo 1 phía
function tubeGeo(pts, r, { seg = 16, rad = 8, closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed);
  const g = new THREE.TubeGeometry(curve, seg, 1, rad, closed), p = g.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(Math.min(1, i / seg)), k = typeof r === "function" ? r(i / seg) : r;
    for (let j = 0; j <= rad; j++) { const v = i * (rad + 1) + j; p.setXYZ(v, c.x + (p.getX(v) - c.x) * k, c.y + (p.getY(v) - c.y) * k, c.z + (p.getZ(v) - c.z) * k); }
  }
  g.computeVertexNormals();
  return g;
}
// Trạm nội suy theo y trong 1 dãy trạm (thân, tay, chân), cộng thêm d vào 3 bán kính
export function at(st, y, d = 0) {
  const s = st[0][1] < st.at(-1)[1] ? st : [...st].reverse();
  let i = 0;
  while (i < s.length - 2 && s[i + 1][1] < y) i++;
  const a = s[i], b = s[i + 1], k = Math.max(0, Math.min(1, (y - a[1]) / (b[1] - a[1])));
  return a.map((v, n) => (n === 1 ? y : v + (b[n] - v) * k + (n >= 2 ? d : 0)));
}
const grow = (s, db, df = db, ds = db) => [s[0], s[1], s[2] + db, s[3] + df, s[4] + ds];
// Đổi trạm tay / chân ([x, y, trước, sau, ngang] - quy ước loft khi đi xuống) sang trạm vỏ ([x, y, sau, trước, ngang])
export const limb = (s) => [s[0], s[1], s[3], s[2], s[4]];
// Điểm trên mặt thân (để vắt dây đeo): t dọc thân (0 = đáy chậu, 1 = cổ), góc như shellGeo, out: cách mặt da
const onTorso = (rig, y, a, out) => { const s = at(rig.TS, y, out), c = Math.cos(a); return [s[0] - c * (c >= 0 ? s[2] : s[3]), y, Math.sin(a) * s[4]]; };

// ---------- Từng món ----------
const GOLD = 0xd4a72c, STEEL = 0xc5ccd3;
export const GEAR = {
  // Váy áo lính dài tới giữa đùi: phần trên liền thân, vạt dưới tách trước / sau, đung đưa theo chân khi đi
  tunic(rig, { color = 0x2b5fb3, trim = GOLD, len = 0.2 } = {}) {
    const { S, body, TS } = rig, d = 0.01 * S, hip = at(TS, 0, d);
    const m = MATS.cloth(color, { trim: [[0, 0.07, trim]] });
    const top = -0.07 * S, ft = [0, top, hip[2] + 0.012 * S, hip[3] + 0.016 * S, hip[4] + 0.02 * S];
    body.add(mesh(shellGeo([ft, at(TS, 0.04 * S, d), at(TS, 0.14 * S, d)], { seg: 6 }), MATS.cloth(color)));
    const st = [[0, -(0.07 + len) * S, hip[2] + 0.05 * S, hip[3] + 0.07 * S, hip[4] + 0.05 * S], [0, -0.16 * S, hip[2] + 0.03 * S, hip[3] + 0.045 * S, hip[4] + 0.035 * S], ft];
    const flap = (a0, a1) => { const j = joint(body, 0, top, 0); j.add(mesh(shellGeo(st.map((s) => [s[0], s[1] - top, s[2], s[3], s[4]]), { a0, a1, seg: 6, around: 10 }), m)); return j; };
    const front = flap(Math.PI * 0.52, Math.PI * 1.48), back = flap(-Math.PI * 0.48, Math.PI * 0.48);
    rig.extras.push(() => {
      const hz = rig.legs.map((l) => l.hp.rotation.z);
      front.rotation.z = Math.max(0, ...hz) * 0.75;                    // đùi đưa ra trước thì vạt trước vén theo
      back.rotation.z = Math.min(0, ...hz) * 0.75;
    });
  },
  // Áo giáp thân: plate (thép tấm), leather (da), lamellar (giáp lá), gambeson (áo bông chần)
  cuirass(rig, { style = "plate", color = null, trim = GOLD } = {}) {
    const { S, body, TS } = rig, d = 0.016 * S, bulge = style === "plate" ? 0.012 * S : 0.004 * S;
    const st = [
      grow(at(TS, -0.075 * S, d), 0.042 * S, 0.048 * S, 0.044 * S),           // vạt dưới loe ra (phủ ngoài váy áo)
      grow(at(TS, -0.03 * S, d), 0.018 * S, 0.022 * S, 0.02 * S),
      at(TS, 0.02 * S, d), at(TS, 0.12 * S, d),
      grow(at(TS, 0.25 * S, d), 0, bulge), grow(at(TS, 0.34 * S, d), 0, bulge * 1.1),
      at(TS, 0.42 * S, d * 1.1), at(TS, 0.455 * S, d),
    ];
    const T = [[0.97, 1, trim]];
    const m = style === "plate" ? MATS.plate(color ?? STEEL, { lames: [0.1, 0.2, 0.3], trim: [[0, 0.03, trim], ...T] })
      : style === "leather" ? MATS.leather(color ?? 0x6f4423, { studs: true, trim: [[0, 0.03, 0x3e2414], [0.96, 1, 0x3e2414]] })
      : style === "lamellar" ? MATS.lamellar(color ?? 0xa8a8a0, { trim: [[0.95, 1, 0x7b2d26]] })
      : MATS.gambeson(color ?? 0xc9b48a, { trim: [[0, 0.04, shadeHex(color ?? 0xc9b48a, 0.6)]] });
    body.add(mesh(shellGeo(st, { seg: 14, around: 26 }), m));
  },
  // Giáp vai: 3 lá thép chồng nhau như ngói, viền vàng
  pauldrons(rig, { color = STEEL, trim = GOLD } = {}) {
    const { S, arms } = rig, m = MATS.plate(color, { ribs: [] });
    arms.forEach(({ sh }, i) => {
      const sd = i ? 1 : -1, g = new THREE.Group();
      g.position.set(0, 0.012 * S, sd * 0.012 * S); g.rotation.x = sd * 0.42; g.scale.set(0.082 * S, 0.078 * S, 0.088 * S); g.userData.static = true;
      for (let k = 0; k < 3; k++) g.add(mesh(new THREE.SphereGeometry(1 + k * 0.09, 14, 5, 0, Math.PI * 2, k * 0.15 * Math.PI, 0.24 * Math.PI), m, 0, -k * 0.07, 0));
      const th = 0.54 * Math.PI;                                          // mép dưới lá cuối: viền vàng
      g.add(mesh(new THREE.TorusGeometry(Math.sin(th) * 1.18, 0.05, 4, 20).rotateX(Math.PI / 2), solid(trim, 0.3, 0.85), 0, Math.cos(th) * 1.18 - 0.14, 0));
      sh.add(g);
    });
  },
  // Giáp cẳng tay (cả 2 tay, hay chỉ tay trái cho cung thủ: only: 0)
  bracers(rig, { style = "leather", color = null, only = null } = {}) {
    const { S, arms, shapes } = rig, d = 0.009 * S;
    const m = style === "plate" ? MATS.plate(color ?? STEEL, { ribs: [0.5], trim: [[0, 0.08, GOLD], [0.92, 1, GOLD]] }) : MATS.leather(color ?? 0x5d3a1f, { trim: [[0, 0.06, 0x3e2414], [0.94, 1, 0x3e2414]] });
    arms.forEach(({ el }, i) => {
      if (only != null && only !== i) return;
      el.add(mesh(shellGeo([-0.215, -0.15, -0.07].map((y) => limb(at(shapes.FA, y * S, d))), { seg: 5, around: 16 }), m));
    });
  },
  // Giáp ống chân + chỏm gối
  greaves(rig, { color = STEEL } = {}) {
    const { S, legs, shapes } = rig, d = 0.011 * S, m = MATS.plate(color, { ribs: [0.5], trim: [[0, 0.05, GOLD]] });
    legs.forEach(({ kn }) => {
      kn.add(mesh(shellGeo([-0.37, -0.25, -0.12, -0.04].map((y) => limb(at(shapes.SH, y * S, d))), { seg: 6, around: 18 }), m));
      const cap = mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), m, 0.03 * S, 0, 0);
      cap.scale.set(0.05 * S, 0.035 * S, 0.055 * S); cap.rotation.z = -Math.PI / 2; kn.add(cap);
    });
  },
  // Ủng da cao tới dưới gối, mép ủng bẻ gập
  tallBoots(rig, { color = 0x3e2723 } = {}) {
    const { S, legs, shapes } = rig, d = 0.012 * S, m = MATS.leather(color, {});
    legs.forEach(({ kn }) => {
      kn.add(mesh(shellGeo([-0.41, -0.3, -0.18, -0.12].map((y) => limb(at(shapes.SH, y * S, d))), { seg: 6, around: 16 }), m));
      kn.add(mesh(shellGeo([-0.135, -0.1].map((y) => limb(at(shapes.SH, y * S, d * 1.9))), { seg: 2, around: 16 }), MATS.leather(shadeHex(color, 0.75), { double: true })));
    });
  },
  // Thắt lưng 3D: bản da + khoá đồng; pouch: túi bên hông phải; scabbard: bao kiếm bên trái; over: đeo ngoài áo giáp
  belt(rig, { color = 0x3b2414, y = 0.1, over = false, pouch = false, scabbard = false } = {}) {
    const { S, body, TS } = rig, d = (over ? 0.03 : 0.01) * S, yy = y * S;
    const band = [at(TS, yy - 0.022 * S, d), at(TS, yy + 0.022 * S, d)];
    body.add(mesh(shellGeo(band, { seg: 1, around: 28 }), MATS.leather(color, {})));
    const f = at(TS, yy, d);
    body.add(mesh(new THREE.BoxGeometry(0.012 * S, 0.05 * S, 0.055 * S), solid(GOLD, 0.3, 0.85), f[0] + f[3] + 0.004 * S, yy, 0));
    body.add(mesh(new THREE.BoxGeometry(0.008 * S, 0.028 * S, 0.034 * S), solid(color, 0.6), f[0] + f[3] + 0.011 * S, yy, 0));
    if (pouch) {
      const p = onTorso(rig, yy - 0.05 * S, Math.PI * 0.62, d + 0.022 * S), g = new THREE.Group();
      g.position.set(...p); g.rotation.y = (0.62 - 1) * Math.PI; g.userData.static = true;
      g.add(mesh(new THREE.BoxGeometry(0.05 * S, 0.08 * S, 0.075 * S), MATS.leather(0x8a5a32, {})));
      g.add(mesh(new THREE.BoxGeometry(0.056 * S, 0.035 * S, 0.08 * S), MATS.leather(0x5d3a1f, {}), 0.003 * S, 0.028 * S, 0));
      body.add(g);
    }
    if (scabbard) {                                                       // bên trái, chuôi chếch ra trước, mũi chếch ra sau
      const p = onTorso(rig, yy - 0.04 * S, Math.PI * 1.45, d + 0.03 * S), g = new THREE.Group();
      g.position.set(...p); g.rotation.set(0.12, 0, -0.42); g.userData.static = true;
      const sc = mesh(new THREE.CylinderGeometry(0.026 * S, 0.02 * S, 0.78 * S, 10), MATS.leather(0x2b1a10, {}), 0, -0.36 * S, 0); sc.scale.z = 0.4; g.add(sc);
      g.add(mesh(new THREE.CylinderGeometry(0.03 * S, 0.03 * S, 0.05 * S, 10), solid(GOLD, 0.3, 0.85), 0, 0.02 * S, 0));
      g.add(mesh(new THREE.ConeGeometry(0.022 * S, 0.06 * S, 10), solid(GOLD, 0.3, 0.85), 0, -0.78 * S, 0).rotateX(Math.PI));
      body.add(g);
    }
  },
  // Áo choàng: phần vai liền thân, vạt dưới là khớp riêng bay ra sau khi đi / chạy, phấp phới nhẹ
  cape(rig, { color = 0x2b5fb3, trim = GOLD, lining = null, len = 0.55 } = {}) {
    const { S, body, shY } = rig, a0 = -0.4 * Math.PI, a1 = 0.4 * Math.PI;
    const split = 0.22 * S;
    const upper = [[0.0, split, 0.17 * S, 0.1 * S, 0.25 * S], [0.0, shY - 0.05 * S, 0.15 * S, 0.1 * S, 0.255 * S], [0.01 * S, shY + 0.045 * S, 0.11 * S, 0.1 * S, 0.21 * S]];
    const lower = [[0, split, 0.17 * S, 0.1 * S, 0.25 * S], [0, -0.05 * S, 0.21 * S, 0.1 * S, 0.27 * S], [0, split - (len + 0.22) * S, 0.25 * S, 0.1 * S, 0.29 * S]];
    const m = MATS.cloth(color, { vtrims: [[0, 0.05, trim], [0.95, 1, trim]], trim: [[0.94, 1, trim]] });
    const mu = MATS.cloth(color, { vtrims: [[0, 0.05, trim], [0.95, 1, trim]] });
    body.add(mesh(shellGeo([...upper].reverse(), { a0, a1, seg: 6, around: 14, rel: true }), mu));
    const pivot = joint(body, -0.17 * S, split, 0);
    pivot.add(mesh(shellGeo(lower.map((s) => [s[0] + 0.17 * S, s[1] - split, s[2], s[3], s[4]]), { a0, a1, seg: 8, around: 14, rel: true }), m));
    // khuy cài 2 bên cổ
    [-1, 1].forEach((sd) => body.add(mesh(new THREE.SphereGeometry(0.018 * S, 10, 8), solid(GOLD, 0.3, 0.85), 0.05 * S, shY + 0.02 * S, sd * 0.13 * S)));
    let sway = 0;
    rig.extras.push((dt, t, ctx) => {
      const want = ctx.pose === "ride" ? 0.55 : 0.06 + 0.3 * ctx.moving + 0.05 * Math.sin(t * 1.6) + 0.04 * ctx.moving * Math.sin(t * 9);
      sway += (want - sway) * Math.min(1, dt * 4);
      pivot.rotation.z = -sway;
      pivot.rotation.x = Math.sin(t * 1.1) * 0.03 + ctx.walk * 0.05 * ctx.moving;
    });
  },
  // Mũ / nón: nasal (mũ chóp có thanh che mũi, lưới che gáy nếu mail), knight (mũ tròn che má + gáy, mào, chùm lông),
  //   crest (mũ có mào cong + chùm lông dựng, vành), hood (mũ trùm vải liền khăn choàng vai), bush (mũ rộng vành kiểm lâm)
  helmet(rig, { kind = "nasal", color = STEEL, plume = null, mail = false } = {}) {
    const { K, head, HC, HR } = rig, m = MATS.plate(color, { ribs: kind === "nasal" ? [0, 0.25, 0.5, 0.75] : [0.5], trim: [[0, 0.06, GOLD]] });
    const ring = (y, k, kz = k, kb = k) => [HC.x, HC.y + y * K, HR.x * kb, HR.x * k, HR.z * kz];
    const Y = (y) => HC.y + y * K;
    const add = (o) => { head.add(o); return o; };
    if (kind === "nasal" || kind === "crest") {
      const tall = kind === "nasal";
      add(mesh(shellGeo(tall
        ? [ring(0.025, 1.13, 1.16), ring(0.07, 1.06, 1.08), ring(0.12, 0.66, 0.66), ring(0.165, 0.3, 0.3), ring(0.205, 0.03, 0.03)]
        : [ring(0.025, 1.13, 1.16), ring(0.08, 1.04, 1.06), ring(0.13, 0.78, 0.78), ring(0.16, 0.45, 0.45), ring(0.172, 0.03, 0.03)], { seg: 12, around: 22 }), m));
      add(mesh(shellGeo([ring(0.012, 1.17, 1.2), ring(0.04, 1.15, 1.18)], { seg: 1, around: 22 }), solid(GOLD, 0.3, 0.85)));   // vành đồng
      if (tall) add(mesh(new THREE.BoxGeometry(0.014 * K, 0.085 * K, 0.024 * K), m, HC.x + HR.x * 1.12, Y(-0.02), 0));       // thanh che mũi
      else {                                                                                                                    // vành rộng cong lên trước / sau
        add(mesh(shellGeo([ring(0.035, 1.12, 1.14), ring(0.02, 1.55, 1.3, 1.6)], { seg: 2, around: 22 }), MATS.plate(color, { ribs: [], double: true })));
        const comb = new THREE.Shape(); comb.moveTo(-0.11 * K, 0); comb.quadraticCurveTo(0, 0.13 * K, 0.11 * K, 0); comb.lineTo(-0.11 * K, 0);
        const cg = new THREE.ExtrudeGeometry(comb, { depth: 0.012 * K, bevelEnabled: false, curveSegments: 10 }); cg.translate(0, 0, -0.006 * K);
        add(mesh(cg, m, HC.x, Y(0.14), 0));
      }
      if (mail) add(mesh(shellGeo([ring(-0.2, 1.4, 1.75, 1.35), ring(-0.11, 1.18, 1.25, 1.12), ring(0.04, 1.1, 1.13)], { a0: Math.PI * 1.32, a1: Math.PI * 2.68, seg: 6, around: 18 }), MATS.mail()));
    } else if (kind === "knight") {
      add(mesh(shellGeo([ring(0.03, 1.13, 1.15), ring(0.09, 1.07, 1.08), ring(0.14, 0.84, 0.85), ring(0.17, 0.48, 0.5), ring(0.183, 0.04, 0.04)], { seg: 12, around: 24 }), m));
      // má + gáy: hở mặt phía trước, gáy loe ra
      add(mesh(shellGeo([ring(-0.14, 1.12, 1.18, 1.42), ring(-0.06, 1.12, 1.15, 1.18), ring(0.035, 1.13, 1.15)], { a0: Math.PI * 1.3, a1: Math.PI * 2.7, seg: 6, around: 20 }), MATS.plate(color, { ribs: [], trim: [[0, 0.07, GOLD]], double: true })));
      add(mesh(shellGeo([ring(0.03, 1.17, 1.19), ring(0.055, 1.16, 1.18)], { seg: 1, around: 24 }), solid(GOLD, 0.3, 0.85)));   // đai trán
      add(mesh(new THREE.BoxGeometry(0.2 * K, 0.025 * K, 0.014 * K), m, HC.x, Y(0.19), 0));                                    // gờ đỉnh
    } else if (kind === "hood") {
      const hm = MATS.cloth(color, { double: true });
      // mũ trùm: hở mặt, chóp nhọn ngả ra sau
      add(mesh(shellGeo([[HC.x, Y(-0.17), HR.x * 1.4, HR.x * 1.3, HR.z * 1.35], ring(-0.06, 1.2, 1.22), ring(0.06, 1.17, 1.19), ring(0.14, 0.98, 1.0),
        [HC.x - 0.03 * K, Y(0.2), HR.x * 0.6, HR.x * 0.5, HR.z * 0.55], [HC.x - 0.07 * K, Y(0.25), 0.004, 0.004, 0.004]], { a0: Math.PI * 1.26, a1: Math.PI * 2.74, seg: 12, around: 20 }), hm));
      // khăn choàng vai liền mũ (gắn vào thân để không xoay theo đầu)
      const { S, body, shY } = rig;
      body.add(mesh(shellGeo([[0, shY - 0.14 * S, 0.17 * S, 0.15 * S, 0.27 * S], [0, shY - 0.06 * S, 0.15 * S, 0.13 * S, 0.255 * S], [0, shY + 0.01 * S, 0.12 * S, 0.1 * S, 0.2 * S], [-0.005 * S, shY + 0.07 * S, 0.085 * S, 0.075 * S, 0.1 * S]], { seg: 8, around: 24 }), MATS.cloth(color, { trim: [[0, 0.08, shadeHex(color, 0.7)]], double: true })));
    } else if (kind === "bush") {
      const hm = MATS.cloth(color, { double: true });
      add(mesh(shellGeo([ring(0.055, 1.16, 1.18), ring(0.12, 1.08, 1.1), ring(0.175, 0.82, 0.84), ring(0.19, 0.5, 0.5), [HC.x, Y(0.182), 0.004, 0.004, 0.004]], { seg: 8, around: 22 }), hm));
      add(mesh(shellGeo([ring(0.06, 1.17, 1.19), ring(0.085, 1.17, 1.19)], { seg: 1, around: 22 }), solid(0x3e2723, 0.7)));      // dây mũ
      add(mesh(shellGeo([ring(0.06, 1.16, 1.18), ring(0.045, 1.95, 1.85), ring(0.025, 2.2, 2.1)], { seg: 3, around: 24 }), hm));      // vành rộng, hơi cụp
    }
    if (plume) {                                                          // chùm lông: mọc từ đỉnh, cong ra sau rồi rủ xuống
      const pj = joint(head, HC.x - 0.01 * K, Y(kind === "crest" ? 0.24 : 0.18), 0);
      const tall = kind === "crest";
      const pts = tall ? [[0.02, -0.02, 0], [0.0, 0.07, 0], [-0.07, 0.12, 0], [-0.16, 0.08, 0], [-0.22, -0.02, 0]] : [[0.05, 0, 0], [0.0, 0.05, 0], [-0.09, 0.06, 0], [-0.17, 0.0, 0], [-0.21, -0.12, 0]];
      const g = tubeGeo(pts.map(([x, y, z]) => [x * K, y * K, z]), (f) => K * (0.012 + 0.04 * Math.sin(Math.PI * Math.min(1, f * 1.1)) * (1 - 0.4 * f)), { seg: 18, rad: 9 });
      g.scale(1, 1, 0.65);
      pj.add(mesh(g, MATS.strands(plume)));
      rig.extras.push((dt, t, ctx) => { pj.rotation.z = Math.sin(t * 2.1) * 0.05 + 0.12 * ctx.moving * (0.6 + 0.4 * Math.sin(t * 11)); pj.rotation.x = Math.sin(t * 1.3) * 0.04; });
    }
  },
  // Ống tên đeo chéo sau lưng (miệng ống ở vai phải) + dây đeo vắt chéo ngực + tên cắm lông đỏ trắng
  quiver(rig, { color = 0x6b4226, over = 0 } = {}) {
    const { S, body } = rig, g = new THREE.Group();
    g.position.set(-0.19 * S - over * S, 0.27 * S, 0.02 * S); g.rotation.set(0.5, 0, 0.12); g.userData.static = true;
    g.add(mesh(new THREE.CylinderGeometry(0.05 * S, 0.042 * S, 0.5 * S, 14), MATS.leather(color, { trim: [[0, 0.06, 0x3e2414], [0.94, 1, 0x3e2414]] })));
    g.add(mesh(new THREE.TorusGeometry(0.05 * S, 0.008 * S, 6, 14), solid(0x3e2414, 0.7), 0, 0.25 * S, 0).rotateX(Math.PI / 2));
    const shaft = solid(0xa1887f, 0.8), fl = [solid(0xd62828, 0.8), solid(0xf1f3f5, 0.8)];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, x = Math.cos(a) * 0.022 * S, z = Math.sin(a) * 0.022 * S, h = 0.27 * S + (i % 3) * 0.015 * S;
      g.add(mesh(new THREE.CylinderGeometry(0.004 * S, 0.004 * S, 0.12 * S, 4), shaft, x, h, z));
      const f = mesh(new THREE.BoxGeometry(0.003 * S, 0.07 * S, 0.026 * S), fl[i % 2], x, h + 0.03 * S, z); f.rotation.y = a; g.add(f);
      const f2 = mesh(new THREE.BoxGeometry(0.026 * S, 0.07 * S, 0.003 * S), fl[(i + 1) % 2], x, h + 0.03 * S, z); f2.rotation.y = a; g.add(f2);
    }
    body.add(g);
    strap(rig, [[0.34, 0.3], [0.44, 0.62], [0.36, 0.9], [0.22, 1.2], [0.08, 1.5], [0.02, 1.62], [0.03, 1.85]], { color: 0x3e2414, out: 0.012 + over });
  },
  // Gùi tre đan sau lưng + 2 quai vai
  basket(rig, { color = 0xc8a165 } = {}) {
    const { S, body } = rig, g = new THREE.Group();
    g.position.set(-0.25 * S, 0.22 * S, 0); g.rotation.z = -0.12; g.userData.static = true;
    g.add(mesh(new THREE.CylinderGeometry(0.17 * S, 0.1 * S, 0.42 * S, 16, 1, true), MATS.woven(color)));
    g.add(mesh(new THREE.CircleGeometry(0.1 * S, 14), MATS.woven(color), 0, -0.21 * S, 0).rotateX(Math.PI / 2));
    g.add(mesh(new THREE.TorusGeometry(0.17 * S, 0.012 * S, 6, 18), solid(0x8d6e4a, 0.8), 0, 0.21 * S, 0).rotateX(Math.PI / 2));
    body.add(g);
    [-1, 1].forEach((sd) => strap(rig, [[0.3, sd * 0.25], [0.44, sd * 0.42], [0.42, sd * 0.62], [0.3, sd * 0.7], [0.16, sd * 0.62]].map(([y, a]) => [y, a < 0 ? a + 2 : a]), { color: 0x6d4c2f, out: 0.012, r: 0.009 }));
  },
  // Khăn rằn quấn cổ (ca rô đen trắng), 1 đuôi khăn thả trước ngực
  scarf(rig, { color = 0x1b1b1b, accent = 0xf1f3f5 } = {}) {
    const { S, body, TS } = rig, top = TS.at(-1)[1], m = MATS.cloth(accent, { pattern: "check", accent: color });
    body.add(mesh(shellGeo([[-0.01 * S, top - 0.045 * S, 0.075 * S, 0.07 * S, 0.105 * S], [-0.005 * S, top - 0.02 * S, 0.068 * S, 0.064 * S, 0.088 * S], [0, top + 0.008 * S, 0.058 * S, 0.055 * S, 0.068 * S]], { seg: 3, around: 20 }), m));
    const tail = mesh(new THREE.BoxGeometry(0.012 * S, 0.2 * S, 0.06 * S), m, 0.075 * S, top - 0.15 * S, -0.04 * S); tail.rotation.set(0.15, 0, 0.12); body.add(tail);
  },
  // Áo gi-lê nhiều túi (hở giữa ngực) + ba lô nhỏ
  vest(rig, { color = 0x5b6b3a, pack = true } = {}) {
    const { S, body, TS } = rig, d = 0.014 * S, m = MATS.cloth(color, { trim: [[0, 0.04, shadeHex(color, 0.7)], [0.96, 1, shadeHex(color, 0.7)]] });
    body.add(mesh(shellGeo([at(TS, 0.06 * S, d), at(TS, 0.2 * S, d), at(TS, 0.32 * S, d), at(TS, 0.43 * S, d * 1.1)], { a0: -Math.PI * 0.9, a1: Math.PI * 0.9, seg: 8, around: 22 }), m));
    [[0.3, 0.83], [0.3, 1.17], [0.15, 0.78], [0.15, 1.22]].forEach(([y, a]) => {
      const p = onTorso(rig, y * S, a * Math.PI, d + 0.012 * S), o = mesh(new THREE.BoxGeometry(0.025 * S, 0.07 * S, 0.06 * S), MATS.cloth(shadeHex(color, 0.85), {}), ...p);
      o.rotation.y = (a - 1) * Math.PI; body.add(o);
      body.add(mesh(new THREE.BoxGeometry(0.03 * S, 0.02 * S, 0.064 * S), MATS.cloth(shadeHex(color, 0.7), {}), p[0] + Math.sign(p[0]) * 0.003 * S, p[1] + 0.03 * S, p[2]).rotateY((a - 1) * Math.PI));
    });
    if (pack) {
      const g = new THREE.Group(); g.position.set(-0.2 * S, 0.27 * S, 0); g.userData.static = true;
      g.add(mesh(new THREE.BoxGeometry(0.11 * S, 0.3 * S, 0.26 * S), MATS.cloth(0x4a5530, { trim: [[0, 0.05, 0x2b3220]] })));
      g.add(mesh(new THREE.CylinderGeometry(0.045 * S, 0.045 * S, 0.27 * S, 10), MATS.cloth(0x7a6a4a, {}), -0.01 * S, 0.19 * S, 0).rotateX(Math.PI / 2));
      body.add(g);
      [-1, 1].forEach((sd) => strap(rig, [[0.3, sd * 0.2], [0.44, sd * 0.42], [0.42, sd * 0.62], [0.3, sd * 0.72], [0.18, sd * 0.62]].map(([y, a]) => [y, a < 0 ? a + 2 : a]), { color: 0x2b3220, out: 0.03, r: 0.009 }));
    }
  },
};
function shadeHex(c, k) { return new THREE.Color(c).multiplyScalar(k).getHex(); }
// Dây đeo bám theo mặt thân qua các điểm [y (theo S), góc / π]
function strap(rig, pts, { color = 0x3e2414, out = 0.012, r = 0.008 } = {}) {
  const { S, body } = rig;
  const P = pts.map(([y, a]) => onTorso(rig, y * S, a * Math.PI, out * S));
  const g = tubeGeo(P, r * S, { seg: P.length * 6, rad: 5 });
  body.add(mesh(g, solid(color, 0.7)));
}

// Món đội đầu: knight / hood che kín tóc; mũ khác vẫn để tóc lòi ra sau gáy (makePerson xem để bỏ / tỉa tóc)
export const hidesHair = (gear = []) => gear.some(([k, o = {}]) => k === "helmet" && (o.kind === "hood" || o.kind === "knight"));
export const hasHeadgear = (gear = []) => gear.some(([k]) => k === "helmet");

export function applyGear(rig, list = []) {
  list.forEach(([key, opts = {}]) => {
    const f = GEAR[key];
    if (!f) throw new Error("Không có món đồ: " + key);
    f(rig, opts);
  });
}
// Mặc thêm cho người đã dựng (đồ không được gộp khối như lúc dựng)
export function wearGear(person, list) { applyGear(person.userData.rig, list); return person; }
