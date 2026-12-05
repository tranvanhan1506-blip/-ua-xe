// Thư viện kiến trúc cổ trang (tộc Vương quốc): nhà gỗ mái ngói cong đầu đao, nền đá khối có bậc, cột sơn son,
// vách song cửa dán giấy (sáng đèn ban đêm), đèn lồng đỏ. Gốc nhà ở (0, 0, 0), mặt tiền hướng +z, đơn vị mét.
//   import { house, curvedRoof, setArchNight } from "./lib3d/kientruc.js";
//   scene.add(house({ bays: 3, floors: 2, seed: 1 }));   // bays: số gian mặt tiền, floors: 1 | 2 tầng (tầng 2 có lan can)
//   scene.add(hall({ level: 5 }));                       // đại điện (nhà chính) cấp 1..5: to dần, nền nhiều tầng, mái 2 tầng, lan can đá
//   scene.add(pagoda({ floors: 5 }));                    // lầu tháp vuông nhiều tầng, đèn lồng treo góc mái
//   cityWall({ len: 30 }) · cityGate() · cornerTower()     // thành quách: đoạn tường (dọc trục x, mặt ngoài +z), cổng thành có lầu, tháp góc
//   KINGDOM: hình nhà cho tộc Vương quốc ở map chiến thuật (build.js gọi qua tribe.models), mỗi hình đã thu nhỏ vừa ô đất
//   mergeBuildings([nhà1, nhà2, ...])                    // gộp nhà đứng yên đã đặt chỗ -> cả phố vài lệnh vẽ
//   terrace({ w, d, h })                                  // bệ đá kè dốc (mặt trên y = 0) - đặt dưới nhà xây trên sườn núi; nhà có userData.foot = [rộng, sâu] chân nền
//   scene.add(fortress({ w: 80, d: 60 }));               // cả toà thành: 4 tường + 4 tháp góc + cổng giữa mặt trước
//   marketStall({ goods: "herb", sign: "藥" })            // sạp hàng chợ: mái ngói nhỏ, quầy, hàng bày theo loại (herb weapon pill cloth fruit pot)
//   setArchNight(1)      // 0 ban ngày .. 1 đêm: cửa giấy + đèn lồng sáng (vật liệu tự sáng, không dùng đèn thật -> không tốn FPS)
// Mỗi nhà gộp còn 4 lệnh vẽ: ngói, gỗ sơn, đá, mặt vách (vách + cửa + đèn lồng chung 1 ảnh).
// Mọi vật liệu bật sẵn vertexColors (mảnh nào cũng có màu đỉnh) -> bakeLight ghi bóng vào luôn, không phải nhân bản vật liệu.
import { THREE, box, cyl, cone, textTexture } from "./core.js";
import { mergeStatic } from "./core.js";
import { rng } from "./nature.js";
import { surface, SCALE } from "./surfaces.js";
import { meterUV } from "./scenery.js";

const named = (g, en, vi) => { g.userData.en = en; g.userData.vi = vi; return g; };

// ---------- Ảnh mặt vách: 4 ô trong 1 ảnh (gian cửa sổ, gian cửa ra vào, gian vách trơn, giấy đèn lồng) + ảnh tự sáng ----------
const Q = { win: [0, 0.5], door: [0.5, 0.5], wall: [0, 0], lamp: [0.5, 0] };   // góc dưới trái của ô (toạ độ ảnh u, v)
let facadeMat = null;
function facadeMaterial() {
  if (facadeMat) return facadeMat;
  const N = 1024, S = N / 2;
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = N; return c; };
  const cc = mk(), ec = mk(), x = cc.getContext("2d"), e = ec.getContext("2d"), R = rng(808);
  e.fillStyle = "#000"; e.fillRect(0, 0, N, N);
  const at = ([u0, v0]) => [u0 * N, (1 - v0 - 0.5) * N];                 // ô -> góc trên trái trên canvas
  const rect = (g, col, ox, oy, a, b, w, h) => { g.fillStyle = col; g.fillRect(ox + a * S, oy + b * S, w * S, h * S); };
  const lattice = (g, ox, oy, a, b, w, h, paper, bar, step = 0.07) => {   // ô song cửa: nền giấy + lưới nan gỗ
    rect(g, paper, ox, oy, a, b, w, h);
    g.strokeStyle = bar; g.lineWidth = S * 0.012;
    g.beginPath();
    for (let t = step; t < w - 0.01; t += step) { g.moveTo(ox + (a + t) * S, oy + b * S); g.lineTo(ox + (a + t) * S, oy + (b + h) * S); }
    for (let t = step; t < h - 0.01; t += step) { g.moveTo(ox + a * S, oy + (b + t) * S); g.lineTo(ox + (a + w) * S, oy + (b + t) * S); }
    g.stroke();
    g.lineWidth = S * 0.03; g.strokeRect(ox + a * S, oy + b * S, w * S, h * S);   // khung
  };
  const plaster = (ox, oy) => {                                            // vách vôi ngà, ố bẩn dần xuống chân, chân vách ván gỗ
    rect(x, "#d9cfbb", ox, oy, 0, 0, 1, 1);
    for (let i = 0; i < 60; i++) {
      x.fillStyle = `rgba(70,55,40,${0.03 + R() * 0.05})`;
      const r = S * (0.03 + R() * 0.1), py = oy + S * (0.3 + R() * 0.7);
      x.beginPath(); x.ellipse(ox + R() * S, py, r, r * 0.6, 0, 0, Math.PI * 2); x.fill();
    }
    rect(x, "#4a2a1a", ox, oy, 0, 0.72, 1, 0.28);
    x.strokeStyle = "#2e190f"; x.lineWidth = S * 0.008;
    for (let t = 0.08; t < 1; t += 0.12) { x.beginPath(); x.moveTo(ox + t * S, oy + 0.72 * S); x.lineTo(ox + t * S, oy + S); x.stroke(); }
    rect(x, "#5a1a12", ox, oy, 0, 0, 1, 0.07);                           // xà đầu vách
    rect(x, "#5a1a12", ox, oy, 0, 0.69, 1, 0.04);                        // gờ trên chân vách
  };
  { // gian cửa sổ
    const [ox, oy] = at(Q.win); plaster(ox, oy);
    lattice(x, ox, oy, 0.16, 0.17, 0.68, 0.44, "#eadcc0", "#3a2014");
    const [ex, ey] = [ox, oy]; lattice(e, ex, ey, 0.16, 0.17, 0.68, 0.44, "#ffb35c", "#000");
  }
  { // gian cửa ra vào: 2 cánh, nửa trên song giấy, nửa dưới ván ô hộc
    const [ox, oy] = at(Q.door); plaster(ox, oy);
    rect(x, "#5a2a1a", ox, oy, 0.1, 0.1, 0.8, 0.9);
    for (const a of [0.13, 0.515]) {
      lattice(x, ox, oy, a, 0.14, 0.355, 0.46, "#e2d2b2", "#3a2014", 0.06);
      lattice(e, ox, oy, a, 0.14, 0.355, 0.46, "#c8823c", "#000", 0.06);
      x.strokeStyle = "#2e170e"; x.lineWidth = S * 0.012;
      x.strokeRect(ox + (a + 0.04) * S, oy + 0.66 * S, 0.275 * S, 0.28 * S);
    }
    rect(x, "#2a140c", ox, oy, 0.495, 0.1, 0.01, 0.9);                    // khe giữa 2 cánh
    rect(x, "#b08a3a", ox, oy, 0.45, 0.62, 0.03, 0.03); rect(x, "#b08a3a", ox, oy, 0.52, 0.62, 0.03, 0.03);   // khoen cửa
  }
  { // gian vách trơn: vách vôi + khung gỗ chữ thập + cửa sổ nhỏ cao
    const [ox, oy] = at(Q.wall); plaster(ox, oy);
    rect(x, "#5a1a12", ox, oy, 0, 0.38, 1, 0.035);
    lattice(x, ox, oy, 0.36, 0.12, 0.28, 0.2, "#e2d2b2", "#3a2014", 0.07);
    lattice(e, ox, oy, 0.36, 0.12, 0.28, 0.2, "#d08a40", "#000", 0.07);
  }
  { // giấy đèn lồng: đỏ, gân dọc, viền vàng trên dưới
    const [ox, oy] = at(Q.lamp);
    rect(x, "#b3261e", ox, oy, 0, 0, 1, 1);
    x.strokeStyle = "#7a140f"; x.lineWidth = S * 0.02;
    for (let t = 0.0625; t < 1; t += 0.125) { x.beginPath(); x.moveTo(ox + t * S, oy); x.lineTo(ox + t * S, oy + S); x.stroke(); }
    rect(x, "#c9a24a", ox, oy, 0, 0, 1, 0.12); rect(x, "#c9a24a", ox, oy, 0, 0.88, 1, 0.12);
    rect(e, "#e8300f", ox, oy, 0, 0.12, 1, 0.76);
  }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  facadeMat = new THREE.MeshStandardMaterial({ map: tex(cc, true), emissiveMap: tex(ec, true), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.85, metalness: 0 });
  return facadeMat;
}

// 0 ban ngày .. 1 ban đêm: giấy cửa + đèn lồng tự sáng (mọi nhà dùng chung 1 vật liệu nên đổi 1 chỗ là cả thành phố đổi)
export function setArchNight(k) { facadeMaterial().emissiveIntensity = k * 1.8; }

// ---------- Mảnh dựng ----------
const MATS = () => ({
  tiles: surface("tiles", { vertexColors: true, side: THREE.DoubleSide }),
  wood: surface("lacquer", { vertexColors: true }),
  stone: surface("ashlar", { vertexColors: true }),
  face: facadeMaterial(),
});
// vải (mái che sạp, cờ phướn) + lồng đèn đỏ tự sáng: 1 vật liệu dùng chung mỗi loại, màu bằng màu đỉnh
let CLOTH = null, GLOWRED = null;
const clothMat = () => (CLOTH ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
const glowMat = () => (GLOWRED ??= new THREE.MeshStandardMaterial({ color: 0xd8302a, emissive: 0xff5a28, emissiveIntensity: 0.55, roughness: 0.8 }));
// BẢNG MÀU NHÀ ĐANG DỰNG (2026-11-25: nhà dân / kho / lò rèn... khác màu nhau) - house({ pal }) đặt trong lúc dựng rồi trả về mặc định
//   roof: nhân màu ngói · wall: nhân màu vách · post: nhân màu cột
const PAL0 = { roof: 0xffffff, rk: 1, wall: 0xffffff, post: 0xffffff };   // rk: độ sáng ngói (ảnh ngói gốc tối, nhân màu chỉ làm tối thêm)
let PAL = PAL0;
const mulHex = (a, b) => { const A = new THREE.Color(a), B = new THREE.Color(b); return A.multiply(B).getHex(); };
// Màu đỉnh (nhân với ảnh): trắng = giữ nguyên ảnh; gỗ sơn tối hơn cho xà / con sơn
function paintGeo(geo, hex = 0xffffff, k = 1) {   // k > 1: sáng hơn ảnh gốc (màu đỉnh float, không bị chặn ở 1)
  const c = new THREE.Color(hex).multiplyScalar(k), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return geo;
}
const BEAM = 0x8a6a62, DARK = 0x5a4440, GOLD = 0xffd060;   // GOLD: phủ lên ảnh đá -> đồng thau mờ (chóp tháp), khỏi thêm vật liệu
// Khối hộp / trụ có UV theo mét + màu đỉnh
function block(g, w, h, d, mat, x, y, z, { size = SCALE.lacquer, tint, swap } = {}) {
  const m = box(w, h, d, mat, x, y, z);
  meterUV(m.geometry, size, swap); paintGeo(m.geometry, tint);
  g.add(m); return m;
}
function pillar(g, r, h, mat, x, y, z, tint) {
  const m = cyl(r, h, mat, x, y, z, { seg: 10 }), uv = m.geometry.attributes.uv;
  const around = Math.max(1, Math.round((2 * Math.PI * r) / SCALE.lacquer));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, (uv.getY(i) * h) / SCALE.lacquer);
  paintGeo(m.geometry, tint); g.add(m); return m;
}
// Tấm vách 1 gian (ảnh lấy từ ô `kind` của ảnh mặt vách), mặt hướng +z trước khi xoay
function bay(g, w, h, kind, x, y, z, rotY = 0) {
  const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv, [u0, v0] = Q[kind];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + 0.004 + uv.getX(i) * 0.492, v0 + 0.004 + uv.getY(i) * 0.492);   // chừa mép ô khỏi lem ảnh bên cạnh
  geo.rotateY(rotY).translate(x, y, z);
  g.add(new THREE.Mesh(paintGeo(geo, PAL.wall), MATS().face));
}

// ---------- Mái ngói cong (mái chùa / mái đình): 4 mái lõm, nóc ngang, góc mái vểnh đầu đao ----------
// L: dài theo x, D: sâu theo z (L >= D), h: cao từ mép mái tới nóc, curl: góc mái vểnh lên bao nhiêu mét. Mép mái ở y = 0.
// Trả về Group (ngói + bờ nóc + bờ dải + đầu đao), gộp sau cùng với nhà.
// cap: mái vuông (L = D, không có nóc ngang) thì đặt chóp trên đỉnh; mái tầng dưới bị tầng trên che thì cap = false
export function curvedRoof({ L, D, h, curl = 0.9, seg = 0.5, cap = true }) {
  const g = new THREE.Group(), M = MATS(), hd = D / 2, ridge = Math.max(0, (L - D) / 2);
  const yAt = (x, z) => {
    const dz = Math.abs(z) / hd, dx = Math.max(0, Math.abs(x) - ridge) / hd, t = Math.min(1, Math.max(dx, dz));
    return h * Math.pow(1 - t, 1.5) + curl * Math.pow(Math.min(1, Math.min(dx, dz)), 2.5);   // lõm dần ra mép, vểnh dần về 4 góc
  };
  const geo = new THREE.PlaneGeometry(L, D, Math.ceil(L / seg), Math.ceil(D / seg)).rotateX(-Math.PI / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), dz = Math.abs(z) / hd, dx = Math.max(0, Math.abs(x) - ridge) / hd;
    p.setY(i, yAt(x, z));
    if (dz >= dx) uv.setXY(i, x / SCALE.tiles, ((1 - dz) * hd * 1.15) / SCALE.tiles);   // hàng ngói chạy dọc mép mái
    else uv.setXY(i, z / SCALE.tiles, ((1 - dx) * hd * 1.15) / SCALE.tiles);
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(paintGeo(geo, PAL.roof, PAL.rk), M.tiles));
  // bờ nóc + 2 đầu kìm vểnh
  if (ridge > 0) {
    block(g, ridge * 2 + 0.7, 0.45, 0.5, M.tiles, 0, h + 0.12, 0, { size: SCALE.tiles, swap: true, tint: mulHex(0x9a9a9a, PAL.roof) });
    if (PAL.rk !== 1) paintGeo(g.children.at(-1).geometry, mulHex(0x9a9a9a, PAL.roof), PAL.rk);
    for (const sx of [-1, 1]) {
      const c = cone(0.26, 1.0, M.tiles, sx * (ridge + 0.45), h + 0.55, 0, 6);
      c.rotation.z = -sx * 0.5; paintGeo(c.geometry, mulHex(0x9a9a9a, PAL.roof), PAL.rk); g.add(c);
    }
  } else if (cap) {
    const c = cone(0.3, 1.2, M.stone, 0, h + 0.5, 0, 8); paintGeo(c.geometry, GOLD); g.add(c);   // chóp mái tháp
  }
  // 4 bờ dải chạy từ nóc xuống góc mái, cuối vểnh cong lên (đầu đao)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pts = [];
    for (let k = 0; k <= 6; k++) { const s = k / 6, X = sx * (ridge + s * hd), Z = sz * s * hd; pts.push(new THREE.Vector3(X, yAt(X, Z) + 0.12, Z)); }
    const end = pts[6];
    pts.push(new THREE.Vector3(end.x + sx * 0.35, end.y + 0.35, end.z + sz * 0.35), new THREE.Vector3(end.x + sx * 0.5, end.y + 0.8, end.z + sz * 0.5));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.14, 5);
    g.add(new THREE.Mesh(paintGeo(tube, mulHex(0x9a9a9a, PAL.roof), PAL.rk), M.tiles));
  }
  // viền mép mái (đầu rui): mái có độ dày, không mỏng như tờ giấy
  const rim = [], hl = L / 2;
  const edge = (x0, z0, x1, z1, n) => { for (let k = 0; k < n; k++) { const t = k / n, X = x0 + (x1 - x0) * t, Z = z0 + (z1 - z0) * t; rim.push(new THREE.Vector3(X, yAt(X, Z) - 0.08, Z)); } };
  const nl = Math.ceil(L / 0.6), nd = Math.ceil(D / 0.6);
  edge(-hl, hd, hl, hd, nl); edge(hl, hd, hl, -hd, nd); edge(hl, -hd, -hl, -hd, nl); edge(-hl, -hd, -hl, hd, nd);
  g.add(new THREE.Mesh(paintGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), (nl + nd) * 2, 0.13, 5, true), DARK), M.wood));
  g.userData.yAt = yAt;
  return g;
}

// Đèn lồng treo: bầu giấy đỏ, chóp + đáy gỗ, dây treo; y = chỗ buộc dây
function lantern(g, x, y, z, s = 1) {
  const M = MATS(), geo = new THREE.SphereGeometry(0.3 * s, 10, 8), uv = geo.attributes.uv, [u0, v0] = Q.lamp;
  geo.scale(1, 1.25, 1);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + 0.004 + uv.getX(i) * 0.492, v0 + 0.004 + uv.getY(i) * 0.492);
  geo.translate(x, y - 0.75 * s, z);
  g.add(new THREE.Mesh(paintGeo(geo), M.face));
  pillar(g, 0.02, 0.4 * s, M.wood, x, y - 0.2 * s, z, DARK);
  pillar(g, 0.12 * s, 0.08, M.wood, x, y - 0.4 * s, z, DARK);
  pillar(g, 0.12 * s, 0.08, M.wood, x, y - 1.12 * s, z, DARK);
}

// Nền đá khối cao `hgt` (đáy ở y0), bậc thang giữa mặt tiền rộng `stairW`
function platform(g, W, D, hgt, stairW, y0 = 0) {
  const M = MATS();
  block(g, W, hgt, D, M.stone, 0, y0 + hgt / 2, 0, { size: SCALE.ashlar });
  block(g, W + 0.2, 0.14, D + 0.2, M.stone, 0, y0 + hgt + 0.07, 0, { size: SCALE.ashlar, tint: 0xc8c8c8 });   // gờ mặt nền
  const n = Math.max(2, Math.round(hgt / 0.22)), st = hgt / n;
  for (let k = 0; k < n; k++) block(g, stairW, st * (k + 1), 0.34, M.stone, 0, y0 + (st * (k + 1)) / 2, D / 2 + 0.34 * (n - k) - 0.17, { size: SCALE.ashlar });
}

// 1 tầng nhà: cột ở mỗi đầu gian, vách từng gian, xà quanh đầu cột, hàng con sơn đỡ mái. y: cao độ sàn
function storey(g, { W, D, H, y, bays, door, sideBays }) {
  const M = MATS(), bw = W / bays, sw = D / sideBays, r = 0.2;
  for (let i = 0; i <= bays; i++) for (const sz of [-1, 1]) pillar(g, r, H, M.wood, -W / 2 + i * bw, y + H / 2, sz * D / 2, PAL.post);
  for (let j = 1; j < sideBays; j++) for (const sx of [-1, 1]) pillar(g, r, H, M.wood, sx * W / 2, y + H / 2, -D / 2 + j * sw, PAL.post);
  const nd = door === true ? 1 : door || 0;                                // door: số gian cửa ra vào ở giữa mặt tiền
  for (let i = 0; i < bays; i++) {
    const cx = -W / 2 + (i + 0.5) * bw;
    bay(g, bw - 0.1, H, nd && Math.abs(i - (bays - 1) / 2) <= nd / 2 ? "door" : "win", cx, y + H / 2, D / 2 - 0.08);
    bay(g, bw - 0.1, H, i % 2 ? "win" : "wall", cx, y + H / 2, -D / 2 + 0.08, Math.PI);
  }
  for (let j = 0; j < sideBays; j++) for (const sx of [-1, 1]) bay(g, sw - 0.1, H, "wall", sx * (W / 2 - 0.08), y + H / 2, -D / 2 + (j + 0.5) * sw, sx * Math.PI / 2);
  for (const sz of [-1, 1]) block(g, W + 0.5, 0.32, 0.3, M.wood, 0, y + H - 0.1, sz * D / 2, { tint: BEAM, swap: true });   // xà đầu cột
  for (const sx of [-1, 1]) block(g, 0.3, 0.32, D + 0.5, M.wood, sx * W / 2, y + H - 0.1, 0, { tint: BEAM });
  for (const sz of [-1, 1]) for (let x = -W / 2; x <= W / 2 + 0.01; x += bw / 2)               // con sơn đỡ mái (đấu củng)
    block(g, 0.26, 0.26, 1.1, M.wood, x, y + H + 0.16, sz * (D / 2 + 0.3), { tint: DARK });
}

// Lan can quanh tầng: thanh ngang + song con, chừa lối ở giữa mặt tiền nếu `gap`
// stone: lan can đá trắng (thấp, chắc, cột vuông thưa) thay cho gỗ
function railing(g, W, D, y, gap = 0, stone = false) {
  const M = MATS(), hgt = stone ? 0.8 : 0.9, mat = stone ? M.stone : M.wood, tint = stone ? 0xe8e4dc : BEAM;
  const opt = { tint, swap: true, size: stone ? SCALE.ashlar : SCALE.lacquer };
  const run = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0);
    if (len < 0.3) return;
    const top = block(g, len, stone ? 0.16 : 0.1, stone ? 0.2 : 0.12, mat, (x0 + x1) / 2, y + hgt, (z0 + z1) / 2, opt);
    top.rotation.y = -ang;
    const bot = block(g, len, stone ? 0.2 : 0.08, stone ? 0.18 : 0.1, mat, (x0 + x1) / 2, y + (stone ? 0.1 : 0.15), (z0 + z1) / 2, opt);
    bot.rotation.y = -ang;
    const step = stone ? 1.2 : 0.4, w = stone ? 0.2 : 0.07;
    for (let t = 0; t <= len + 0.01; t += step) block(g, w, hgt + (stone ? 0.15 : 0), w, mat, x0 + Math.cos(ang) * t, y + hgt / 2, z0 + Math.sin(ang) * t, opt);
    if (stone) for (let t = step / 2; t < len; t += step) block(g, 0.08, hgt - 0.2, 0.08, mat, x0 + Math.cos(ang) * t, y + hgt / 2, z0 + Math.sin(ang) * t, opt);   // song đá giữa 2 cột
  };
  const hw = W / 2, hd = D / 2;
  if (gap) { run(-hw, hd, -gap / 2, hd); run(gap / 2, hd, hw, hd); } else run(-hw, hd, hw, hd);
  run(hw, hd, hw, -hd); run(hw, -hd, -hw, -hd); run(-hw, -hd, -hw, hd);
}

// ---------- Nhà dân / nhà phố cổ ----------
// bays: số gian mặt tiền (3 - 5), floors: 1 | 2, base: cao nền đá (nhà trên dốc thì cho cao lên), seed: lệch nhẹ kích thước
export function house({ bays = 3, floors = 1, base = 0.7, seed = 1, sign = null, jars = 0, pal = null } = {}) {   // sign: chữ biển hiệu trên cửa · jars: số chum trước hiên · pal: bảng màu (HOUSE_PAL)
  PAL = { ...PAL0, ...(pal ?? {}) };
  try { return houseIn({ bays, floors, base, seed, sign, jars }); } finally { PAL = PAL0; }
}
function houseIn({ bays, floors, base, seed, sign, jars }) {
  const R = rng(seed), g = new THREE.Group(), M = MATS();
  const bw = 2.8 + R() * 0.5, W = bays * bw, D = 5 + R() * 1.2, H1 = 3.1 + R() * 0.3;
  platform(g, W + 1.8, D + 1.8, base, bw * 1.1);
  storey(g, { W, D, H: H1, y: base, bays, door: true, sideBays: 2 });
  let top = base + H1, Wt = W, Dt = D;
  if (floors === 2) {
    const skirt = curvedRoof({ L: W + 2.4, D: D + 2.4, h: 1.1, curl: 0.45 });   // mái hiên tầng dưới
    skirt.position.y = top + 0.3;
    g.add(skirt);
    Wt = W - bw * 0.3; Dt = D - 1.0;
    const y2 = top + 0.3 + 0.95, H2 = 2.6;
    block(g, Wt + 1.4, 0.2, Dt + 1.4, M.wood, 0, y2 - 0.1, 0, { tint: DARK });                 // sàn ban công
    railing(g, Wt + 1.2, Dt + 1.2, y2);
    storey(g, { W: Wt, D: Dt, H: H2, y: y2, bays, door: false, sideBays: 1 });
    top = y2 + H2;
  }
  const roof = curvedRoof({ L: Wt + 2.8, D: Dt + 2.8, h: 1.9 + Dt * 0.18, curl: 0.9 });
  roof.position.y = top + 0.35;
  g.add(roof);
  for (const sx of [-1, 1]) lantern(g, sx * (W / 2 + 0.55), base + H1 + 0.15, D / 2 + 0.75);   // đèn lồng 2 góc hiên trước
  if (sign) plaque(g, sign, 0, base + H1 - 0.45, D / 2 + 0.22, Math.min(2.8, W * 0.45));
  for (let i = 0; i < jars; i++) {                                     // chum sành trước hiên (2 bên cửa)
    const sx = (i % 2 ? 1 : -1), x = sx * (W * 0.3 + Math.floor(i / 2) * 0.95), z = D / 2 + 0.62 + (i % 3) * 0.08;
    pillar(g, 0.3, 0.32, M.stone, x, base + 0.16, z, 0x5a3a22);
    pillar(g, 0.42, 0.55, M.stone, x, base + 0.6, z, 0x6e4a2c);
    pillar(g, 0.24, 0.16, M.stone, x, base + 0.95, z, 0x3a2414);
  }
  g.userData.size = [W + 2.8, D + 2.8];
  g.userData.foot = [W + 1.8, D + 1.8 + base * 1.6];                     // chân nền đá (cả bậc thang) - để đặt bệ kè khi xây trên dốc
  return named(finish(g), floors === 2 ? "two-storey house" : "house", floors === 2 ? "nhà lầu" : "nhà dân");
}

// ---------- Sạp hàng chợ (2026-11-25, bản điện thoại: chợ trong thành) ----------
//   marketStall({ goods: "herb" | "weapon" | "pill" | "cloth" | "fruit" | "pot", seed, sign: "藥" }) -> Group gốc ở giữa chân sạp, mặt quầy hướng +z
//   4 cột gỗ, mái ngói cong nhỏ, quầy gỗ, hàng bày trên quầy + kệ sau, 1 đèn lồng; sign: biển chữ (thêm 1 lệnh vẽ). userData.foot = [rộng, sâu]
export const STALL_COLOR = { herb: 0x3f8a3a, weapon: 0x3e5a78, pill: 0x7a3a9a, cloth: 0xc0281e, fruit: 0xe0782a, pot: 0x9a5a28 };
// awning: mái VẢI SỌC màu theo loại hàng (2026-11-25 người dùng: "chưa phân biệt đâu là nhà, đâu là chợ") · false = mái ngói như cũ
// banner: cờ phướn dọc cùng màu cắm góc sạp (nhìn từ xa biết sạp gì)
export function marketStall({ goods = "fruit", seed = 1, sign = null, w = 3.4, d = 2.2, awning = true, banner = true, color = null } = {}) {
  const R = rng(seed), g = new THREE.Group(), M = MATS();
  const H = 2.25, hw = w / 2, hd = d / 2, CL = color ?? STALL_COLOR[goods] ?? 0xb08040, CREAM = 0xf0e4c8;
  block(g, w + 0.4, 0.14, d + 0.4, M.stone, 0, 0.07, 0, { tint: 0xa8a49c });                     // nền đá thấp
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pillar(g, 0.08, sz > 0 ? H : H + 0.5, M.wood, sx * (hw - 0.1), (sz > 0 ? H : H + 0.5) / 2 + 0.14, sz * (hd - 0.1), BEAM);
  if (awning) {
    // mái vải dốc từ sau (cao) ra trước (thấp, vươn quá quầy 0,7 m), sọc dọc màu / kem, diềm rủ phía trước
    const back = H + 0.64, front = H + 0.02, z0 = -hd - 0.15, z1 = hd + 0.7, run = z1 - z0, ang = Math.atan2(back - front, run);
    const n = Math.max(5, Math.round((w + 0.6) / 0.42)), sw = (w + 0.6) / n;
    for (let i = 0; i < n; i++) {
      const cx = -(w + 0.6) / 2 + (i + 0.5) * sw;
      const m = block(g, sw + 0.002, 0.03, Math.hypot(run, back - front), clothMat(), cx, (back + front) / 2, (z0 + z1) / 2, { tint: i % 2 ? CREAM : CL });
      m.rotation.x = ang;                                                                       // mesh đặt bằng position -> xoay mesh, mergeStatic áp ma trận
      block(g, sw * 0.9, 0.28, 0.02, clothMat(), cx, front - 0.12, z1 + 0.01, { tint: i % 2 ? CL : CREAM });   // diềm rủ
    }
    block(g, w + 0.7, 0.08, 0.08, M.wood, 0, front - 0.02, z1, { tint: DARK });                  // sào mép mái
    for (const sx of [-1, 1]) pillar(g, 0.05, front, M.wood, sx * (hw + 0.2), front / 2, z1, DARK);   // cột chống mái vải
  } else {
    const roof = curvedRoof({ L: w + 1.1, D: d + 1.1, h: 0.75, curl: 0.3 });
    roof.position.y = H + 0.14; g.add(roof);
  }
  if (banner) {                                                                                 // cờ phướn: cột + xà + dải vải dọc + tua
    const bx = -hw - 0.35, bz = hd + 0.55, ph = 4.6;
    pillar(g, 0.05, ph, M.wood, bx, ph / 2, bz, DARK);
    block(g, 0.9, 0.05, 0.05, M.wood, bx + 0.4, ph - 0.12, bz, { tint: DARK });
    block(g, 0.62, 1.7, 0.02, clothMat(), bx + 0.4, ph - 1.02, bz, { tint: CL });
    block(g, 0.3, 1.05, 0.025, clothMat(), bx + 0.4, ph - 0.98, bz, { tint: CREAM });
    block(g, 0.64, 0.12, 0.03, clothMat(), bx + 0.4, ph - 1.92, bz, { tint: CL });
  }
  block(g, w - 0.2, 0.85, 0.55, M.wood, 0, 0.56, hd - 0.35, { tint: 0x9a6a48 });                // quầy trước
  block(g, w - 0.1, 0.07, 0.68, M.wood, 0, 1.02, hd - 0.35, { tint: DARK });                     // mặt quầy
  block(g, w - 0.4, 0.06, 0.4, M.wood, 0, 1.35, -hd + 0.35, { tint: DARK });                     // kệ sau
  block(g, w - 0.4, 0.06, 0.4, M.wood, 0, 0.75, -hd + 0.35, { tint: DARK });
  const C = { herb: [0x4f8a3a, 0x7aa84a, 0x8a6a3a], weapon: [0xb8c0c8, 0x8890a0, 0x6a4a2a], pill: [0xc9a24a, 0xb3261e, 0x3a7a5a], cloth: [0xb3261e, 0x2a5a9a, 0xd8b04a, 0x6a2a8a], fruit: [0xd04a2a, 0xe8a030, 0x7ab03a], pot: [0x6e4a2c, 0x5a3a22, 0x9a7a5a] }[goods] ?? [0xaaaaaa];
  const col = () => C[(R() * C.length) | 0];
  const top = 1.06, fz = hd - 0.35;
  for (let x = -hw + 0.45; x < hw - 0.3; x += 0.42 + R() * 0.12) {                                // hàng trên quầy
    if (goods === "cloth") { const m = pillar(g, 0.12, 0.55, M.wood, x, top + 0.12, fz, col()); m.rotation.x = Math.PI / 2; }
    else if (goods === "weapon") { block(g, 0.07, 0.9, 0.03, M.stone, x, top + 0.45, fz - 0.18, { tint: col() }); block(g, 0.22, 0.05, 0.06, M.wood, x, top + 0.2, fz - 0.18, { tint: 0x6a4a2a }); }
    else if (goods === "pot" || goods === "pill") { pillar(g, 0.13, 0.26, M.stone, x, top + 0.13, fz, col()); pillar(g, 0.07, 0.06, M.stone, x, top + 0.29, fz, 0x3a2414); }
    else { block(g, 0.34, 0.16, 0.3, M.wood, x, top + 0.08, fz, { tint: 0x8a6a3a }); block(g, 0.28, 0.12, 0.24, M.stone, x, top + 0.2, fz, { tint: col() }); }   // giỏ + hàng
  }
  for (let x = -hw + 0.4; x < hw - 0.3; x += 0.5) for (const y of [0.78, 1.38]) {                // kệ sau: hũ / bó / hộp
    if (R() < 0.25) continue;
    if (goods === "weapon" || goods === "cloth") block(g, 0.32, 0.22, 0.3, M.wood, x, y + 0.11, -hd + 0.35, { tint: col() });
    else pillar(g, 0.12, 0.3, M.stone, x, y + 0.15, -hd + 0.35, col());
  }
  if (goods === "weapon") for (const sx of [-1, 1]) block(g, 0.05, 1.5, 0.05, M.stone, sx * (hw - 0.35), 0.9, hd - 0.05, { tint: 0x9aa0a8 });   // giáo dựng 2 bên
  lantern(g, hw - 0.15, H - 0.15, hd + 0.2);
  if (sign) plaque(g, sign, 0, H - 0.28, hd + 0.06, 0.95);
  g.userData.foot = [w + 0.4, d + 0.4];
  return named(finish(g), "market stall", "sạp hàng");
}

// Cổng chào (bài lâu) đầu đường chợ: 2 cột đỏ trên chân đá, 2 xà, mái ngói cong nhỏ, biển chữ giữa, 2 lồng đèn đỏ treo dưới xà
//   lối đi theo trục z của cổng (đặt xoay cho lối đi trùng hướng đường) · foot: [span, 1.2] để chặn chỗ 2 cột
export function marketGate({ text = "市 集", span = 10, H = 5.6 } = {}) {
  const g = new THREE.Group(), M = MATS(), RED = 0xf0503a;
  for (const sx of [-1, 1]) {
    const x = sx * span / 2;
    block(g, 1.0, 0.7, 1.0, M.stone, x, 0.35, 0, { tint: 0xb4b0a8 });                             // chân đá
    pillar(g, 0.26, H, M.wood, x, H / 2 + 0.6, 0, RED);
    for (const sz of [-1, 1]) block(g, 0.18, 1.2, 0.5, M.stone, x, 1.2, sz * 0.55, { tint: 0xa8a49c });   // chống chéo kiểu đá
  }
  block(g, span + 1.6, 0.4, 0.45, M.wood, 0, H + 0.2, 0, { tint: RED });                         // xà trên
  block(g, span + 0.6, 0.3, 0.36, M.wood, 0, H - 1.25, 0, { tint: DARK });                       // xà dưới
  for (const x of [-span / 4, span / 4]) block(g, 0.2, 1.2, 0.3, M.wood, x, H - 0.5, 0, { tint: RED });   // thanh đứng giữa 2 xà
  const roof = curvedRoof({ L: span + 2.6, D: 1.9, h: 0.95, curl: 0.55 });
  roof.position.y = H + 0.42; g.add(roof);
  plaque(g, text, 0, H - 0.52, 0.26, 2.6);
  { const bk = new THREE.Group(); plaque(bk, text, 0, H - 0.52, 0.26, 2.6); bk.rotation.y = Math.PI; g.add(bk); }   // mặt sau cũng có chữ (finish trải nhóm con)
  for (const sx of [-1, 1]) { glowLantern(g, sx * span * 0.36, H - 1.4, 0.0, 1.2); }
  g.userData.foot = [span + 1, 1.2];
  return named(finish(g), "market gate", "cổng chợ");
}
// lồng đèn đỏ tự sáng (dây lồng đèn, cổng chợ): thân + chóp + tua
function glowLantern(g, x, y, z, s = 1) {
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.28 * s, 10, 8).scale(1, 1.2, 1), glowMat()); b.position.set(x, y - 0.4 * s, z); g.add(b);
  pillar(g, 0.13 * s, 0.07, MATS().wood, x, y - 0.06 * s, z, DARK);
  pillar(g, 0.13 * s, 0.07, MATS().wood, x, y - 0.74 * s, z, DARK);
  pillar(g, 0.02, 0.3 * s, MATS().wood, x, y - 0.92 * s, z, 0xd8b04a);
}
// Dây lồng đèn giăng ngang đường: từ (−len/2) tới (+len/2) theo trục x, võng `sag` m, n lồng đèn, 2 đầu là cột gỗ cao H
export function lanternString({ len = 10, H = 4.2, sag = 0.7, n = 5, posts = true } = {}) {
  const g = new THREE.Group(), M = MATS();
  const at = (t) => new THREE.Vector3(-len / 2 + len * t, H - sag * 4 * t * (1 - t), 0);
  const pts = []; for (let i = 0; i <= 16; i++) pts.push(at(i / 16));
  g.add(new THREE.Mesh(paintGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 4, false), DARK), M.wood));
  for (let i = 1; i <= n; i++) { const p = at(i / (n + 1)); glowLantern(g, p.x, p.y, 0, 0.75); }
  if (posts) for (const sx of [-1, 1]) pillar(g, 0.08, H + 0.2, M.wood, sx * len / 2, (H + 0.2) / 2, 0, DARK);
  return named(finish(g), "lantern string", "dây lồng đèn");
}

// Gộp cả nhà theo vật liệu: mái là group con -> đưa mảnh của mái ra ngoài trước rồi mới gộp (mesh userData.keep giữ riêng)
function finish(g) {
  g.updateMatrixWorld(true);
  g.children.filter((c) => c.isGroup).forEach((sub) => {
    sub.children.slice().forEach((m) => { m.applyMatrix4(sub.matrix); g.add(m); });
    g.remove(sub);
  });
  mergeStatic(g);
  g.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  return g;
}

// Biển tên treo dưới mái (chữ vàng nền gỗ sẫm) - vật liệu riêng nên +1 lệnh vẽ, chỉ dùng cho nhà quan trọng
function plaque(g, text, x, y, z, w = 3) {
  const mat = new THREE.MeshStandardMaterial({ map: textTexture(text, { w: 256, h: 96, bg: "#1b1410", color: "#d4af37", font: "bold 64px serif" }), roughness: 0.7, vertexColors: true });
  const geo = new THREE.PlaneGeometry(w, w * 0.375).translate(x, y, z);
  const m = new THREE.Mesh(paintGeo(geo), mat);
  m.userData.keep = true;
  g.add(m);
  block(g, w + 0.3, w * 0.375 + 0.3, 0.12, MATS().wood, x, y, z - 0.07, { tint: 0xd0a060 });   // khung biển
}

// Lư hương đá trước sân: chân, bầu, nắp
function urn(g, x, z, y = 0) {
  const M = MATS();
  pillar(g, 0.5, 0.5, M.stone, x, y + 0.25, z, 0xb0aca4);
  pillar(g, 0.7, 0.8, M.stone, x, y + 0.9, z, 0xc8c4bc);
  const c = cone(0.75, 0.7, M.stone, x, y + 1.65, z, 10); paintGeo(c.geometry, 0x9a968e); g.add(c);
}

// Mái 2 tầng (trùng thiềm) đặt trên tầng nhà rộng W x D, đỉnh cột ở `top`: mái hiên dưới + vách thông gió + mái trên + biển tên
function doubleRoof(g, { W, D, top, bays, bw, text }) {
  const M = MATS();
  const low = curvedRoof({ L: W + 3, D: D + 3, h: 1.5, curl: 0.6 });
  low.position.y = top + 0.35; g.add(low);
  const cw = W - 2, cd = D - 2.2, cy = top + 0.35 + 1.2, ch = 1.6;
  for (const sz of [-1, 1]) for (let k = 0; k < bays; k++) bay(g, cw / bays - 0.05, ch, "wall", -cw / 2 + (k + 0.5) * cw / bays, cy + ch / 2, sz * cd / 2, sz > 0 ? 0 : Math.PI);
  for (const sx of [-1, 1]) bay(g, cd, ch, "wall", sx * cw / 2, cy + ch / 2, 0, sx * Math.PI / 2);
  for (const sz of [-1, 1]) block(g, cw + 0.4, 0.3, 0.3, M.wood, 0, cy + ch - 0.1, sz * cd / 2, { tint: BEAM, swap: true });
  for (const sz of [-1, 1]) for (let x = -cw / 2; x <= cw / 2 + 0.01; x += bw / 2) block(g, 0.26, 0.26, 1.1, M.wood, x, cy + ch + 0.16, sz * (cd / 2 + 0.3), { tint: DARK });
  const up = curvedRoof({ L: cw + 3, D: cd + 3, h: 2.4 + cd * 0.15, curl: 1.1 });
  up.position.y = cy + ch + 0.35; g.add(up);
  if (text) plaque(g, text, 0, cy + ch - 0.75, cd / 2 + 0.25, Math.min(3.6, bw * 1.1));
}

// ---------- Đại điện (nhà chính) cấp 1..5 ----------
// Cấp càng cao: càng nhiều gian, nền càng nhiều tầng (cấp 4–5 có lan can đá), cấp 3 trở lên mái 2 tầng, cấp 5 thêm lư hương.
// text: chữ trên biển tên
export function hall({ level = 5, text = "大 殿" } = {}) {
  const L = Math.max(1, Math.min(5, Math.round(level))), i = L - 1, g = new THREE.Group(), M = MATS();
  const bays = [3, 5, 5, 7, 9][i], bw = 3.2, W = bays * bw, D = [6.5, 7.5, 8.5, 9.5, 10.5][i], H = [3.6, 4, 4.4, 4.8, 5.2][i];
  const tiers = [1, 1, 1, 2, 3][i], th = [0.9, 1.1, 1.2, 1.1, 1.1][i];
  let y = 0;
  for (let t = 0; t < tiers; t++) {                                       // nền nhiều tầng, tầng dưới to nhất
    const k = tiers - 1 - t, tw = W + 3 + k * 5, td = D + 3 + k * 5, sw = bw * (1.2 + k * 0.4);
    platform(g, tw, td, th, sw, y);
    y += th;
    if (L >= 4) railing(g, tw - 0.4, td - 0.4, y, sw + 0.3, true);
  }
  storey(g, { W, D, H, y, bays, door: [1, 1, 3, 3, 3][i], sideBays: D > 8 ? 3 : 2 });
  let top = y + H;
  if (L >= 3) doubleRoof(g, { W, D, top, bays, bw, text });
  else {
    const roof = curvedRoof({ L: W + 3, D: D + 3, h: 2 + D * 0.2, curl: 1 });
    roof.position.y = top + 0.35; g.add(roof);
    plaque(g, text, 0, top - 0.5, D / 2 + 0.25, 2.2);
  }
  const lamps = L >= 2 ? bays + 1 : 2;                                    // đèn lồng dọc hiên trước
  for (let k = 0; k < lamps; k++) lantern(g, lamps === 2 ? (k ? 1 : -1) * (W / 2 + 0.6) : -W / 2 + k * bw, y + H + 0.15, D / 2 + 0.9);
  const span = 3 + (tiers - 1) * 5;
  if (L >= 5) for (const sx of [-1, 1]) urn(g, sx * bw * 2.2, D / 2 + span / 2 + 2.5);
  g.userData.size = [W + span, D + span];
  g.userData.foot = [W + span, D + span + th * 1.6];
  return named(finish(g), "great hall", "đại điện");
}

// ---------- Lầu tháp vuông nhiều tầng ----------
// floors: số tầng (3 - 7), mỗi tầng nhỏ dần, có mái cong + lan can, đèn lồng treo 4 đầu đao, chóp tháp trên cùng
export function pagoda({ floors = 5, width = 6.5 } = {}) {
  const g = new THREE.Group(), M = MATS(), base = 1.0;
  platform(g, width + 3, width + 3, base, 2.4);
  let y = base, w = width;
  for (let f = 0; f < floors; f++) {
    const H = Math.max(2.3, 3.2 - f * 0.18), last = f === floors - 1;
    storey(g, { W: w, D: w, H, y, bays: f < 2 ? 3 : 1, door: f === 0 ? 1 : 0, sideBays: f < 2 ? 3 : 1 });
    const roof = curvedRoof({ L: w + 2.6, D: w + 2.6, h: last ? 2.6 : 1.1, curl: 0.8, cap: false });
    roof.position.y = y + H + 0.35; g.add(roof);
    const hw = (w + 2.6) / 2, yc = y + H + 0.35 + 0.8;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lantern(g, sx * (hw + 0.45), yc, sz * (hw + 0.45), 0.7);   // đèn treo đầu đao
    if (last) {                                                           // chóp tháp: cột, các vòng, mũi nhọn
      const ty = y + H + 0.35 + 2.6;
      pillar(g, 0.12, 3.2, M.stone, 0, ty + 1.6, 0, GOLD);
      for (let k = 0; k < 5; k++) pillar(g, 0.45 - k * 0.06, 0.12, M.stone, 0, ty + 0.6 + k * 0.4, 0, GOLD);
      const c = cone(0.18, 0.8, M.stone, 0, ty + 3.6, 0, 8); paintGeo(c.geometry, GOLD); g.add(c);
    } else {
      const nw = w * 0.86, ny = y + H + 0.35 + 0.95;
      block(g, nw + 1.4, 0.2, nw + 1.4, M.wood, 0, ny - 0.1, 0, { tint: DARK });   // sàn ban công tầng trên
      railing(g, nw + 1.2, nw + 1.2, ny);
      y = ny; w = nw;
    }
  }
  g.userData.size = [width + 3, width + 3];
  g.userData.foot = [width + 3, width + 3 + 1.6];
  return named(finish(g), "pagoda", "lầu tháp");
}

// Gộp nhiều nhà ĐỨNG YÊN (trang trí, không bấm chọn / phá được) đã đặt chỗ thành 1 group: mảnh cùng vật liệu -> 1 lệnh vẽ cho cả phố.
// Biển tên (userData.keep) giữ riêng. Nhà trong map chiến thuật (bấm chọn, nâng cấp, bị phá) thì KHÔNG gộp.
export function mergeBuildings(objs) {
  const town = new THREE.Group();
  objs.forEach((o) => {
    o.updateMatrixWorld(true);
    o.traverse((m) => { if (m.isMesh) { const c = m.clone(); m.matrixWorld.decompose(c.position, c.quaternion, c.scale); town.add(c); } });
  });
  mergeStatic(town);
  town.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  return named(town, "town", "phố cổ");
}

// Bệ đá kè dốc w x d: mặt trên ở y = 0, sâu xuống h (đặt nhà trên sườn núi: bệ lấp chỗ đất thấp dưới chân nhà)
export function terrace({ w, d, h }) {
  const g = new THREE.Group(), M = MATS();
  block(g, w, h, d, M.stone, 0, -h / 2, 0, { size: SCALE.ashlar, tint: WALL });
  block(g, w + 0.3, 0.2, d + 0.3, M.stone, 0, -0.1, 0, { size: SCALE.ashlar, tint: WALL_TOP });   // gờ mép bệ
  return named(finish(g), "stone terrace", "bệ đá");
}

// ---------- Thành quách ----------
// Gạch đá thành màu xám (phủ lên ảnh đá khối), mặt trên tường là lối đi
const WALL = 0xd4d4d6, WALL_TOP = 0xa8a6a2;

// Lỗ châu mai dọc mép tường dài len (theo x) ở cao độ y, mép z: tường chắn thấp + răng cưa
function battlement(g, len, y, z, { teeth = true } = {}) {
  const M = MATS(), opt = { size: SCALE.ashlar, tint: WALL };
  block(g, len, 0.6, 0.5, M.stone, 0, y + 0.3, z, { ...opt, swap: true });
  if (!teeth) return;
  const n = Math.max(1, Math.round(len / 1.7)), step = len / n;
  for (let k = 0; k < n; k++) block(g, step * 0.55, 0.9, 0.5, M.stone, -len / 2 + (k + 0.5) * step, y + 1.05, z, opt);
}

// Đoạn tường thành dọc trục x dài len, cao H, dày T; mặt ngoài (răng cưa) hướng +z. Gốc giữa chân tường.
// T < 2: tường mỏng (rào đá) chỉ có răng cưa, không có lối đi
// Bậc thang đá lên tường thành: dốc bậc chạy dọc +x, lên tới H ở đầu +x; chiếu nghỉ ở đầu trên chìa sang -z thêm reach m (tới lối đi trên tường).
// Gốc ở giữa ô L x w. Đặt sát mặt trong tường, -z quay vào tường.
export function stoneStairs({ H = 4, L = 9, w = 2, reach = 2.1 } = {}) {
  const g = new THREE.Group(), M = MATS(), land = 1.6, run = Math.min(L - land, H / 0.62), n = Math.max(3, Math.round(H / 0.3)), x1 = L / 2 - land;
  for (let i = 0; i < n; i++) {                                         // mỗi bậc là 1 khối đặc từ đất lên mặt bậc
    const h = (H * (i + 1)) / n, sw = run / n;
    block(g, sw + 0.02, h, w, M.stone, x1 - run + sw * (i + 0.5), h / 2, 0, { size: SCALE.ashlar, tint: i % 2 ? WALL : WALL_TOP, swap: true });
  }
  block(g, land, H, w + reach, M.stone, x1 + land / 2, H / 2, -reach / 2, { size: SCALE.ashlar, tint: WALL, swap: true });   // chiếu nghỉ
  g.userData.size = [L, w];
  return named(finish(g), "wall stairs", "bậc thang lên thành");
}

export function cityWall({ len = 30, H = 7, T = 5 } = {}) {
  const g = new THREE.Group(), M = MATS();
  block(g, len, H, T, M.stone, 0, H / 2, 0, { size: SCALE.ashlar, tint: WALL, swap: true });
  if (T < 2) battlement(g, len, H, 0);
  else {
    block(g, len, 0.12, T - 1, M.stone, 0, H + 0.06, 0, { size: SCALE.ashlar, tint: WALL_TOP, swap: true });   // mặt lối đi
    battlement(g, len, H, T / 2 - 0.25);
    battlement(g, len, H, -T / 2 + 0.25, { teeth: false });
  }
  g.userData.size = [len, T];
  return named(finish(g), "city wall", "tường thành");
}

// Cổng thành: khối tường dày có vòm cuốn, 2 cánh cửa gỗ son, trên là lầu cổng 3 gian mái 2 tầng. Mặt ngoài hướng +z.
// span: rộng cả khối cổng (dọc tường), open: rộng lối vào
// lodge: false -> không có lầu cổng (cổng nhỏ); ajar: góc mở cánh cửa ra ngoài (0 = khép hờ trong lòng vòm)
export function cityGate({ span = 22, H = 8, T = 9, open = 5, text = "城 門", lodge = true, ajar = 0 } = {}) {
  const g = new THREE.Group(), M = MATS(), rr = open / 2, hr = H * 0.7 - rr;      // đỉnh vòm ở 70% chiều cao
  const sh = new THREE.Shape();                                           // mặt đứng: hình chữ nhật khoét vòm
  sh.moveTo(-span / 2, 0); sh.lineTo(-rr, 0); sh.lineTo(-rr, hr);
  sh.absarc(0, hr, rr, Math.PI, 0, true);
  sh.lineTo(rr, 0); sh.lineTo(span / 2, 0); sh.lineTo(span / 2, H); sh.lineTo(-span / 2, H); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -T / 2);
  geo.setIndex([...Array(geo.attributes.position.count).keys()]);       // có chỉ số đỉnh -> mergeStatic gộp chung được với khối khác
  meterUV(geo, SCALE.ashlar); paintGeo(geo, WALL);
  g.add(new THREE.Mesh(geo, M.stone));
  block(g, span, 0.12, T - 1, M.stone, 0, H + 0.06, 0, { size: SCALE.ashlar, tint: WALL_TOP, swap: true });
  battlement(g, span, H, T / 2 - 0.25);
  battlement(g, span, H, -T / 2 + 0.25, { teeth: false });
  for (const sx of [-1, 1]) {                                             // 2 cánh cửa: khép hờ trong lòng vòm, hoặc mở ra ngoài quanh bản lề mép vòm
    const dh = hr + rr * 0.8, x = ajar ? sx * (rr - (rr / 2) * Math.cos(ajar)) : sx * rr / 2, z = ajar ? T / 2 + (rr / 2) * Math.sin(ajar) : 0;
    const d = block(g, rr, dh, 0.25, M.wood, x, dh / 2, z, { tint: 0xc04030 });
    d.rotation.y = sx * (ajar || 0.25);
  }
  if (lodge) {                                                            // lầu cổng (rộng theo khối cổng)
    const bays = 3, bw = Math.min(3.4, (span - 4) / 3), W = bays * bw, D = Math.max(4, Math.min(6, T + 1)), Hs = 3.2;
    storey(g, { W, D, H: Hs, y: H + 0.12, bays, door: 1, sideBays: 2 });
    railing(g, W + 1.2, D + 1.2, H + 0.12);
    doubleRoof(g, { W, D, top: H + 0.12 + Hs, bays, bw, text });
  }
  for (const sx of [-1, 1]) lantern(g, sx * (rr + 0.9), hr + rr + 0.6, T / 2 + 0.6, 1.2);   // đèn 2 bên cửa vòm
  g.userData.size = [span, T];
  return named(finish(g), "city gate", "cổng thành");
}

// Tháp góc: pháo đài vuông cao hơn tường, răng cưa 4 phía, trên có chòi canh 1 gian mái vuông 2 tầng
export function cornerTower({ size = 10, H = 9 } = {}) {
  const g = new THREE.Group(), M = MATS();
  block(g, size, H, size, M.stone, 0, H / 2, 0, { size: SCALE.ashlar, tint: WALL });
  block(g, size - 1, 0.12, size - 1, M.stone, 0, H + 0.06, 0, { size: SCALE.ashlar, tint: WALL_TOP });
  for (const r of [0, 1, 2, 3]) {                                         // răng cưa 4 cạnh
    const side = new THREE.Group();
    battlement(side, size, H, size / 2 - 0.25);
    side.rotation.y = (r * Math.PI) / 2;
    g.add(side);
  }
  const w = 5, Hs = 3;
  storey(g, { W: w, D: w, H: Hs, y: H + 0.12, bays: 1, door: 1, sideBays: 1 });
  const low = curvedRoof({ L: w + 2.6, D: w + 2.6, h: 1.0, curl: 0.7, cap: false });
  low.position.y = H + 0.12 + Hs + 0.35; g.add(low);
  storey(g, { W: w * 0.7, D: w * 0.7, H: 1.4, y: H + 0.12 + Hs + 1.2, bays: 1, door: 0, sideBays: 1 });
  const up = curvedRoof({ L: w * 0.7 + 2.6, D: w * 0.7 + 2.6, h: 2.0, curl: 0.9 });
  up.position.y = H + 0.12 + Hs + 1.2 + 1.4 + 0.35; g.add(up);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lantern(g, sx * (w / 2 + 1.75), H + Hs + 1.25, sz * (w / 2 + 1.75), 0.8);
  // răng cưa nằm trong group con đã xoay -> finish đưa ra ngoài và gộp
  g.userData.size = [size, size];
  return named(finish(g), "corner tower", "tháp góc");
}

// Cả toà thành w x d (tâm ở gốc, cổng chính giữa mặt +z): 4 tháp góc, tường nối giữa, cổng thành chia đôi tường trước
export function fortress({ w = 80, d = 60, H = 7, T = 5, tower = 10 } = {}) {
  const g = new THREE.Group(), hw = w / 2, hd = d / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const t = cornerTower({ size: tower, H: H + 2 }); t.position.set(sx * hw, 0, sz * hd); g.add(t); }
  const put = (obj, x, z, ry) => { obj.position.set(x, 0, z); obj.rotation.y = ry; g.add(obj); };
  const gate = cityGate({ H: H + 1, T: T + 3 }), gs = gate.userData.size[0];
  put(gate, 0, hd, 0);
  const side = (hw * 2 - tower - gs) / 2;                                 // 2 đoạn tường trước 2 bên cổng
  for (const sx of [-1, 1]) put(cityWall({ len: side, H, T }), sx * (gs / 2 + side / 2), hd, 0);
  put(cityWall({ len: w - tower, H, T }), 0, -hd, Math.PI);               // tường sau (mặt ngoài quay ra -z)
  for (const sx of [-1, 1]) put(cityWall({ len: d - tower, H, T }), sx * hw, 0, sx * Math.PI / 2);   // 2 tường bên
  g.userData.size = [w + tower, d + tower];
  return named(g, "fortress", "thành quách");
}

// ---------- Nhà tộc Vương quốc cho map chiến thuật (build.js) ----------
// Bọc hình nhà trong 1 group, thu nhỏ đều cho chân nền vừa ô đất [w, d] (over: cho thò ra quá ô bao nhiêu lần, vd mái hiên).
// Phải bọc vì build.js co giãn root.scale.y lúc đang xây. userData.foot của group = chân nền sau khi thu nhỏ.
function fit(obj, [w, d], { over = 1.1, grow = false } = {}) {
  const [fw, fd] = obj.userData.foot ?? obj.userData.size, s = Math.min(grow ? Infinity : 1, (w * over) / fw, (d * over) / fd);
  obj.scale.setScalar(s);
  const g = new THREE.Group();
  g.add(obj);
  g.userData = { en: obj.userData.en, vi: obj.userData.vi, foot: [fw * s, fd * s] };
  return g;
}
// Nhà chính: ô đất to dần theo cấp (build.js đọc userData.foot để chặn đường đi)
const HALL_W = [0, 18, 20, 22, 26, 30];
// DƯỢC PHƯỜNG (tiệm thuốc, vq/lib3d/shop.js): nhà lầu 2 gian, biển "藥 舖", 4 chum thuốc trước hiên
// ---------- nhà theo công dụng (2026-11-25 người dùng: "nhà cửa khá giống nhau") ----------
// Màu: nhà dân ngói xám vách trắng · kho ngói nâu đất · lò rèn ngói ám khói · doanh trại ngói lam · trường bắn ngói lục · dược phường ngói ngọc
export const HOUSE_PAL = {
  house: { roof: 0xb8c0cc, rk: 1.5, wall: 0xfff8ee, post: 0xc8a890 },
  store: { roof: 0xd08850, rk: 2.0, wall: 0xead4ac, post: 0xc8a080 },
  smithy: { roof: 0x7a6e68, rk: 1.0, wall: 0xb8aca0, post: 0x8a7a70 },
  barracks: { roof: 0x5a80d8, rk: 2.2 },
  range: { roof: 0x80c050, rk: 2.1 },
  shop: { roof: 0x40c8a8, rk: 2.2 },
};
// đồ trang trí trước / cạnh nhà theo công dụng; W, D: thân nhà (house userData.size - 2,8), mặt tiền +z
function houseProps(kind, W, D, seed = 1) {
  const g = new THREE.Group(), M = MATS(), R = rng(seed + 7), fz = D / 2 + 1.6, ex = W / 2 + 1.6;
  if (kind === "smithy") {
    block(g, 1.1, 9, 1.1, M.stone, ex - 0.2, 4.5, -D / 4, { tint: 0x7a706a });                    // ống khói gạch đá cao quá mái
    block(g, 1.4, 0.25, 1.4, M.stone, ex - 0.2, 9.1, -D / 4, { tint: 0x4a4440 });
    block(g, 1.6, 1.0, 1.2, M.stone, ex, 0.5, fz, { tint: 0x8a7e76 });                            // lò rèn + than hồng
    const coal = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.8), glowMat()); coal.position.set(ex, 1.04, fz); g.add(coal);
    pillar(g, 0.32, 0.6, M.wood, ex - 2.2, 0.3, fz + 0.2, 0x6a4a30);                             // gốc cây kê đe
    block(g, 0.75, 0.28, 0.32, M.stone, ex - 2.2, 0.74, fz + 0.2, { tint: 0x3a3a40 });            // đe sắt
    block(g, 0.3, 0.18, 0.28, M.stone, ex - 1.75, 0.69, fz + 0.2, { tint: 0x3a3a40 });
    for (let i = 0; i < 4; i++) block(g, 0.06, 1.3, 0.06, M.stone, -ex + 0.3 + i * 0.3, 0.65, fz, { tint: 0xb8c0c8 });   // kiếm dựng giá
    block(g, 1.4, 0.08, 0.1, M.wood, -ex + 0.75, 1.2, fz - 0.05, { tint: DARK });
  } else if (kind === "store") {
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i++) { const x = sx * ex + (i % 3 - 1) * 0.62, y = i < 3 ? 0.35 : 1.0, z = fz + (i < 3 ? 0 : 0.1) + (i === 4 ? 0 : 0);
        pillar(g, 0.32, 0.7, M.stone, i < 3 ? x : sx * ex + (i - 3.5) * 0.62, y, z, 0xd8c08a); }       // bao tải chất đống
      block(g, 0.9, 0.9, 0.9, M.wood, sx * ex, 0.45, fz - 1.3, { tint: 0x9a6a40 });                // thùng gỗ
      block(g, 0.7, 0.7, 0.7, M.wood, sx * ex + 0.1, 1.25, fz - 1.3, { tint: 0x8a5a34 });
    }
  } else if (kind === "barracks") {
    for (const sx of [-1, 1]) {                                                                  // 2 cột cờ hiệu đỏ
      pillar(g, 0.09, 8, M.wood, sx * ex, 4, fz, DARK);
      block(g, 1.6, 2.4, 0.03, clothMat(), sx * ex + 0.85, 6.6, fz, { tint: 0xc8281e });
      block(g, 0.8, 0.8, 0.035, clothMat(), sx * ex + 0.85, 6.7, fz, { tint: 0xf0d060 });
    }
    block(g, 2.6, 0.1, 0.1, M.wood, 0, 1.3, fz + 0.4, { tint: DARK });                            // giá binh khí
    for (const sx of [-1, 1]) block(g, 0.1, 1.4, 0.1, M.wood, sx * 1.25, 0.7, fz + 0.4, { tint: DARK });
    for (let i = 0; i < 6; i++) { block(g, 0.05, 2.4, 0.05, M.wood, -1.0 + i * 0.4, 1.2, fz + 0.32, { tint: 0x8a6a48 }); block(g, 0.1, 0.3, 0.03, M.stone, -1.0 + i * 0.4, 2.5, fz + 0.32, { tint: 0xc8d0d8 }); }
  } else if (kind === "range") {
    for (const x of [-W / 3, 0, W / 3]) {                                                         // bia tập bắn: giá gỗ + vòng màu
      for (const sx of [-1, 1]) block(g, 0.08, 1.8, 0.08, M.wood, x + sx * 0.45, 0.9, fz + 1.2, { tint: 0x8a6a48 });
      [[0.62, 0xf2eadc], [0.48, 0xc8281e], [0.32, 0xf2eadc], [0.16, 0xe0b030]].forEach(([r, c], k) => {
        const d = cyl(r, 0.05, M.wood, x, 1.5, fz + 1.25 + k * 0.012, { axis: "z", seg: 16 }); paintGeo(d.geometry, c); g.add(d); });
    }
  } else if (kind === "shop") {
    for (const sx of [-1, 1]) {                                                                  // giàn phơi thuốc: 3 nong lá
      for (const ox of [-0.6, 0.6]) for (const oz of [-0.5, 0.5]) block(g, 0.06, 1.5, 0.06, M.wood, sx * ex + ox, 0.75, fz + oz, { tint: 0x8a6a48 });
      for (const y of [0.5, 0.95, 1.4]) { const t = cyl(0.62, 0.06, M.wood, sx * ex, y, fz, { seg: 14 }); paintGeo(t.geometry, 0xc8a870); g.add(t);
        block(g, 0.8, 0.06, 0.8, clothMat(), sx * ex, y + 0.05, fz, { tint: [0x4a8a3a, 0x8aa040, 0x7a5a30][(R() * 3) | 0] }); }
    }
  } else if (kind === "house") {
    const sx = R() < 0.5 ? -1 : 1;                                                               // sào phơi đồ + rổ
    for (const o of [-1.1, 1.1]) block(g, 0.07, 1.9, 0.07, M.wood, sx * ex + o, 0.95, fz, { tint: 0x9a7a58 });
    block(g, 2.3, 0.04, 0.04, M.wood, sx * ex, 1.85, fz, { tint: 0x9a7a58 });
    [0x3a6aa8, 0xd8c8a8, 0xa83a3a, 0xe8e0d0].forEach((c, i) => { if (R() < 0.85) block(g, 0.42, 0.75, 0.02, clothMat(), sx * ex - 0.75 + i * 0.5, 1.45, fz, { tint: c }); });
    pillar(g, 0.3, 0.3, M.wood, -sx * ex, 0.15, fz - 0.3, 0xb08a58);
    pillar(g, 0.36, 0.5, M.stone, -sx * ex + 0.8, 0.25, fz - 0.2, 0x6e4a2c);                     // chum nước
  }
  return finish(g);
}
// nhà có màu + đồ theo công dụng (chung 1 chỗ cho KINGDOM)
function kindHouse(kind, opts) {
  const h = house({ ...opts, pal: HOUSE_PAL[kind] });
  const [sw, sd] = h.userData.size;
  h.add(houseProps(kind, sw - 2.8, sd - 2.8, opts.seed ?? 1));
  return h;
}
export const apothecary = (seed = 1) => kindHouse("shop", { bays: 2, floors: 2, seed: seed + 300, sign: "藥 舖", jars: 4 });
export const KINGDOM = {
  hall: (lv) => { const h = hall({ level: lv }), [fw, fd] = h.userData.foot; return fit(h, [HALL_W[lv], (HALL_W[lv] * fd) / fw], { over: 1 }); },
  house: (lv, s) => fit(kindHouse("house", { bays: 2, floors: s % 3 === 0 ? 2 : 1, seed: s }), [7, 7], { over: 1.2 }),
  store: (lv, s) => fit(kindHouse("store", { bays: 2, seed: s + 50, sign: "倉" }), [8, 6], { over: 1.15 }),
  barracks: (lv, s) => fit(kindHouse("barracks", { bays: 5, seed: s + 70, sign: "兵 營" }), [15, 10]),
  range: (lv, s) => fit(kindHouse("range", { bays: 4, seed: s + 90, sign: "射 場" }), [13, 9]),
  smithy: (lv, s) => fit(kindHouse("smithy", { bays: 3, floors: 2, seed: s + 110, sign: "鐵 舖" }), [10, 8]),
  shop: (lv, s) => fit(apothecary(s), [10, 9], { over: 1.1 }),
  forge: () => fit(pagoda({ floors: 3, width: 5 }), [9, 9]),
  tower: (lv) => fit(pagoda({ floors: lv + 1, width: 3.4 }), [4, 4], { over: 1.6 }),
  wall: (lv, s, len) => cityWall({ len, H: [0, 2.6, 4, 5.5][lv], T: [0, 0.9, 1.4, 2.2][lv] }),
  gate: (lv) => cityGate({ span: 12, H: [0, 5.5, 6.5, 7.5][lv], T: [0, 2.5, 3, 4][lv], open: 6, lodge: lv >= 3, ajar: 1.3 }),
};
