// Thư viện sông + cầu: dòng sông cắt ngang đường (thẳng ở gần cầu, uốn lượn ra xa), lòng sông đào xuống, bờ thoải, bãi bồi 2 bên;
// cầu dầm bê tông (sông nhỏ) hoặc cầu dây văng 2 tháp (sông lớn).
//   const rv = createRiver({ x, z, dir, width, level, depth, blend, seed })   // (x, z): chỗ đường cắt sông, dir: hướng đường
//   rv.at(x, z)          -> null (xa sông) hoặc { u, dc, hw }: u = vị trí dọc sông, dc = khoảng cách tới tim sông, hw = nửa bề rộng sông ở đó
//   rv.shape(q, g)       -> độ cao mặt đất sau khi đào lòng sông (q: kết quả rv.at, g: độ cao tự nhiên)
//   rv.color(q, out)     -> màu nước (xanh ngọc sát bờ -> xanh đậm giữa dòng)
//   rv.center(u)         -> [x, z] điểm trên tim sông (vẽ bản đồ nhỏ)
//   bridge({ len, halfW, big, depthAt, lampMat, name }) -> mẫu cầu: gốc ở giữa cầu, mặt đường y = 0, cầu chạy dọc trục +x;
//                           depthAt(x) = mặt đất dưới cầu thấp hơn mặt cầu bao nhiêu mét (để dựng trụ cầu)
import { THREE, paint, box, cyl, sign, mergeStatic } from "../../lib3d/core.js";

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const BANK = new THREE.Color(0x5fae9c), MID = new THREE.Color(0x2f8296), DEEP = new THREE.Color(0x1d5c7c);

export function createRiver({ x, z, dir, width = 180, level = 0, depth = 5, blend = 140, seed = 1, reach = 9000 }) {
  const [tx, tz] = dir, nx = -tz, nz = tx;                     // n: hướng dòng sông (vuông góc với đường ở chỗ cầu)
  const hw0 = width / 2, ph = seed % 6.283, ph2 = (seed * 1.7) % 6.283;
  const A = width * 0.5 + 90, lam = 260 + width * 0.6, straight = hw0 + 250;   // biên độ / bước uốn lượn; gần cầu sông chảy thẳng
  const bend = (u) => smooth(straight, straight + 500, Math.abs(u));
  const vc = (u) => bend(u) * A * (Math.sin(u / lam + ph) - Math.sin(ph));   // tim sông lệch dọc theo hướng đường
  const hwAt = (u) => hw0 * (1 + 0.15 * Math.sin(u / 190 + ph2) * bend(u));
  const reachV = hw0 * 1.15 + 30 + blend + 10;
  function at(px, pz) {
    const ux = px - x, uz = pz - z, u = ux * nx + uz * nz;
    if (Math.abs(u) > reach) return null;
    const v = ux * tx + uz * tz, c = vc(u);
    if (Math.abs(v - c) > reachV) return null;
    const d = (vc(u + 2) - vc(u - 2)) / 4;
    return { u, dc: Math.abs(v - c) / Math.sqrt(1 + d * d), hw: hwAt(u) };
  }
  function shape({ dc, hw }, g) {
    const bed = level - depth;
    const valley = dc < hw + 6 ? lerp(bed, level + 0.5, smooth(hw - 20, hw + 6, dc))   // lòng sông -> bờ dốc lên khỏi mặt nước
      : lerp(level + 0.5, level + 1.6, smooth(hw + 6, hw + 30, dc));                     // bãi bồi ven sông
    return lerp(g, valley, 1 - smooth(hw + 30, hw + 30 + blend, dc));                    // xa dần thì trả về mặt đất tự nhiên
  }
  function color({ dc, hw }, out = new THREE.Color()) {
    const k = Math.max(0, hw - dc) / Math.min(hw, 120);
    return k < 0.35 ? out.copy(BANK).lerp(MID, k / 0.35) : out.copy(MID).lerp(DEEP, Math.min(1, (k - 0.35) / 0.65));
  }
  const center = (u) => { const c = vc(u); return [x + nx * u + tx * c, z + nz * u + tz * c]; };
  return { x, z, dir, width, level, depth, blend, at, shape, color, center, reach };
}

// ---------- Cầu ----------
const MAT = {
  deck: paint(0xc9c5bd, { rough: 0.9, metal: 0 }),
  girder: paint(0xa8a39a, { rough: 0.9, metal: 0 }),
  rail: paint(0xdee2e6, { rough: 0.3, metal: 0.8 }),
  tower: paint(0xe9ecef, { rough: 0.6, metal: 0.1 }),
  cable: paint(0xf8f9fa, { rough: 0.3, metal: 0.6 }),
  pole: paint(0x8a9096, { rough: 0.6, metal: 0.4 }),
  red: paint(0xd62828, { rough: 0.5, metal: 0.2 }),
};
// Thanh thẳng nối 2 điểm (dây văng, thanh giằng)
function beam(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = cyl(r, len, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, { seg: 6 });
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

export function bridge({ len, halfW, big = false, depthAt = () => 10, lampMat = null, name = "CẦU · BRIDGE" }) {
  const g = new THREE.Group(), W2 = halfW + 2.6;             // nửa bề rộng mặt cầu (đường + lề)
  g.add(box(len, 0.9, W2 * 2, MAT.deck, 0, -0.5, 0));                       // bản mặt cầu
  g.add(box(len, 2.2, halfW * 1.6, MAT.girder, 0, -2.0, 0));                // dầm hộp bên dưới
  [-1, 1].forEach((s) => {
    g.add(box(len, 0.85, 0.35, MAT.deck, 0, 0.38, s * (W2 - 0.17)));        // gờ chắn bê tông
    g.add(box(len, 0.1, 0.14, MAT.rail, 0, 1.05, s * (W2 - 0.17)));         // tay vịn inox
    for (let x = -len / 2 + 1; x < len / 2; x += 3) g.add(box(0.1, 0.25, 0.1, MAT.rail, x, 0.92, s * (W2 - 0.17)));
  });
  // trụ cầu: 2 cột tròn + xà mũ, cắm xuống đất / lòng sông
  const gap = big ? 60 : 40;
  for (let x = -len / 2 + gap / 2; x < len / 2; x += gap) {
    const drop = depthAt(x);
    if (drop < 3.6) continue;
    const h = drop - 3.1 + 2;
    [-1, 1].forEach((s) => g.add(cyl(1.1, h, MAT.girder, x, -3.1 - h / 2, s * halfW * 0.55, { seg: 14 })));
    g.add(box(2.6, 0.9, W2 * 1.7, MAT.girder, x, -3.5, 0));
  }
  // mố cầu 2 đầu
  [-1, 1].forEach((s) => g.add(box(5, 4.5, W2 * 2, MAT.girder, s * (len / 2 - 2), -2.6, 0)));
  // cầu dây văng (sông lớn): 2 tháp chữ H, dây văng xoè 2 bên mỗi tháp
  if (big) {
    const TX = Math.min(len * 0.22, 170), H = 52;
    [-1, 1].forEach((k) => {
      const x = k * TX, drop = depthAt(x) + 2;
      [-1, 1].forEach((s) => g.add(box(2.4, H + drop, 2.4, MAT.tower, x, (H - drop) / 2, s * (W2 + 1.4))));
      g.add(box(2.6, 2.2, W2 * 2 + 5.2, MAT.tower, x, -4.2, 0));             // xà ngang đỡ dầm
      g.add(box(2.6, 2.2, W2 * 2 + 5.2, MAT.tower, x, H - 14, 0));
      g.add(box(2.6, 2.6, W2 * 2 + 5.2, MAT.tower, x, H - 1.3, 0));
      g.add(box(2.7, 1.2, 2.7, MAT.red, x, H + 0.6, W2 + 1.4)); g.add(box(2.7, 1.2, 2.7, MAT.red, x, H + 0.6, -W2 - 1.4));   // đỉnh tháp sơn đỏ
      [-1, 1].forEach((s) => {
        const zt = s * (W2 + 1.4), zd = s * (W2 - 0.4);
        for (let i = 1; i <= 9; i++) [-1, 1].forEach((side) => {
          const top = new THREE.Vector3(x, H - 3 - i * 1.1, zt), foot = new THREE.Vector3(x + side * (8 + i * 15), 0.9, zd);
          g.add(beam(top, foot, 0.09, MAT.cable));
        });
      });
    });
  }
  // đèn cầu 2 bên, so le
  if (lampMat) for (let x = -len / 2 + 20, i = 0; x < len / 2 - 10; x += 36, i++) {
    const s = i % 2 ? 1 : -1;
    g.add(cyl(0.1, 7, MAT.pole, x, 3.5, s * (W2 - 0.2), { seg: 8 }));
    g.add(box(0.12, 0.12, 2.2, MAT.pole, x, 6.95, s * (W2 - 1.3)));
    g.add(box(0.8, 0.18, 0.5, lampMat, x, 6.8, s * (W2 - 2.3)));
  }
  mergeStatic(g);
  // biển tên cầu ở 2 đầu (bên phải theo chiều đi vào)
  [-1, 1].forEach((k) => {
    const b = sign(name, 7, 1.3, { w: 768, h: 144, bg: "#1565c0", color: "#ffffff", font: "bold 64px Segoe UI, sans-serif" });
    b.position.set(k * (len / 2 + 4), 3.6, -k * (W2 + 1.8)); b.rotation.y = k > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(b);
    [-1, 1].forEach((s) => g.add(cyl(0.08, 3, MAT.pole, k * (len / 2 + 4), 1.5, -k * (W2 + 1.8) + s * 3.2, { seg: 6 })));
  });
  return g;
}
