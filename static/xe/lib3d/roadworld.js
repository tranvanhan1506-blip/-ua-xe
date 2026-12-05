// Đường nối dài vô tận qua nhiều vùng: đồng cỏ, rừng, đường lớn, đường quê, đèo núi, sa mạc, bờ biển,
// hẻm núi đá đỏ, làng cháy, thung lũng tím (cổ thụ tím), vùng đất chết (sương mù, cây khô).
//   const world = createRoadWorld({ scene, seed, total: 20000 });
//   world.update(xeX, xeZ, dt)   -> mỗi khung hình: dựng thêm đường phía trước, dựng dần các ô mặt đất quanh xe, xoá ô ở xa
//   world.road.at(s) / project(x, z) / length / total;  world.surfaceAt / heightAt / solidsNear / biomeAt(s)
//
// Cách dựng:
//   - Đường = nối ngẫu nhiên các "đoạn mẫu" (thẳng, cua nhẹ, chữ S, cua gắt, đèo quanh co, cua tay áo...),
//     mỗi vùng có bộ đoạn mẫu riêng; đoạn có thể lật trái / phải -> ít đoạn mẫu mà vẫn không nhàm.
//   - Lịch vùng: mỗi vùng dài 1,5 - 3 km, giữa 2 vùng có đoạn chuyển tiếp ~500 m: đường to / nhỏ dần,
//     màu đất cỏ ngả dần, cây thưa / dày dần (sa mạc: cỏ vàng dần rồi mới ra cát, xương rồng lác đác rồi dày lên).
//   - Mặt đất chia ô 400 m, chỉ dựng các ô quanh xe (mỗi khung hình dựng 1 ít cho đỡ giật), ô ở xa thì xoá.
//     Độ cao mặt đất tính từ điểm gần nhất trên đường -> đường luôn nằm trên mặt đất, có taluy khi xẻ đồi.
import { THREE } from "../../lib3d/core.js";
import { PROTOS, colored, at, mergeGeos, makeNoise } from "../../lib3d/terrain.js";
import { createSeaside, umbrella, chair, towel, boat, lighthouse } from "./seaside.js";
import { createRiver, bridge as bridgeModel } from "./river.js";
import { ribbon, tunnel as tunnelModel, deck as deckModel } from "./overpass.js";
import { createMudRoad, mudLift } from "./mud.js";
import { addGroundDetail } from "./grounddetail.js";

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Loại mặt đường ----------
export const ROAD_TYPES = {
  road: { vi: "Đường nhựa", halfW: 4.5, shoulder: 0xa4906a, speed: 1, grip: 1 },
  highway: { vi: "Đường lớn", halfW: 8.5, shoulder: 0x9a9890, speed: 1.15, grip: 1 },
  small: { vi: "Đường quê", halfW: 3.9, shoulder: 0x9c8a62, speed: 0.85, grip: 1 },
  dirt: { vi: "Đường đất sình lầy", halfW: 4.1, shoulder: 0x3e2c1a, speed: 0.6, grip: 0.55, slide: 1 },   // slide: đuôi xe lắc qua lại (bùn trơn)
  desert: { vi: "Đường sa mạc", halfW: 4.5, shoulder: 0xd8bf8a, speed: 1, grip: 0.85 },
};

// ---------- Vùng ----------
//   elev: độ cao nền của đường; hills: độ cao đồi 2 bên; trees: mật độ cây; mix: tỉ lệ các loại cây / đá
//   ground: [cỏ, cỏ sẫm, đất]; shapes: các đoạn mẫu hay gặp
export const BIOMES = {
  meadow: { vi: "Đồng cỏ", en: "Meadow", road: "road", elev: 4, hills: 7, ridges: 40, trees: 0.06, mix: { round: 4, birch: 2, bush: 5, flower: 8, rock: 1, pillar: 0.4 }, ground: [0x86b84e, 0x6fa040, 0xb49a6a], shapes: ["gentle", "curve", "straight", "sbend"] },
  forest: { vi: "Rừng", en: "Forest", road: "road", elev: 8, hills: 12, ridges: 60, trees: 0.75, mix: { pine: 5, round: 4, birch: 2, bush: 3 }, ground: [0x5f8f3a, 0x4d7a30, 0x6b5a3a], shapes: ["curve", "sbend", "gentle"] },
  highway: { vi: "Đường lớn", en: "Highway", road: "highway", elev: 3, hills: 4, trees: 0.03, mix: { round: 3, bush: 4 }, ground: [0x8fbf5a, 0x7aa84a, 0xa89a6a], shapes: ["straight", "gentle", "straight"] },
  country: { vi: "Đường quê", en: "Countryside", road: "small", elev: 2, hills: 5, ridges: 25, trees: 0.1, mix: { round: 4, bush: 4, flower: 6, hay: 2, pillar: 0.3 }, ground: [0x9cc35a, 0x86b048, 0xc2a36a], shapes: ["curve", "sbend", "tight"] },
  // hẻm núi: đường chạy giữa 2 vách đá đỏ dựng đứng (cao 40 - 80 m, có bậc thềm, vân đá theo tầng), cột đá sừng sững
  canyon: { vi: "Hẻm núi", en: "Canyon", road: "road", elev: 12, hills: 3, canyon: 1, trees: 0.07, mix: { rock: 4, deadbush: 4, pillar: 2, bush: 1 }, ground: [0xb9825a, 0xa06a46, 0xc89a6e], shapes: ["curve", "sbend", "gentle"] },
  // làng cháy: đất cháy sém, cây chết; làng bị đốt nằm ven đường (dựng ngoài: missions.js -> roadsets.js)
  ruins: { vi: "Làng cháy", en: "Burned village", road: "small", elev: 3, hills: 6, ridges: 25, trees: 0.12, mix: { deadtree: 5, deadbush: 4, rock: 2, bush: 1 }, ground: [0x5f6a3e, 0x4b4a34, 0x3b322a], shapes: ["curve", "sbend", "gentle"] },
  // thung lũng tím: hoa, cỏ, đồi thoải; cổ thụ lá tím + linh thạch dựng ngoài (roadsets.js)
  dream: { vi: "Thung lũng tím", en: "Violet valley", road: "road", elev: 5, hills: 9, ridges: 55, trees: 0.08, mix: { flower: 12, bush: 3, tallgrass: 3 }, ground: [0x96a088, 0xa294cc, 0xb48ae4], tint: [1.3, 0.62, 2.6], shapes: ["gentle", "curve", "sbend"] },   // tint: hệ số màu r, g, b nhân vào cỏ / bụi (>1 được: cỏ xanh ngả tím hồng)
  // vùng đất chết: đất xám, cây khô, sương mù dày, trời tối sầm (sky.mood), quái vật trên đường
  dead: { vi: "Đất chết sương mù", en: "Deadlands", road: "small", elev: 2, hills: 5, ridges: 20, trees: 0.22, mix: { deadtree: 4, deadbush: 5, rock: 2 }, ground: [0x6b6650, 0x55503e, 0x4a3e30], shapes: ["wobble", "curve", "sbend"] },
  // đèo núi (massif): mỗi vùng đèo là 1 dãy núi chạy dọc hướng đi - 1 bên sườn dốc lên tới đỉnh tuyết, bên kia đổ xuống thung lũng
  //   rồi lên dãy núi đối diện; đường chạy vắt ngang sườn (1 bên vách, 1 bên vực), lúc lên cao lúc xuống thấp
  mountain: { vi: "Đèo núi", en: "Mountain pass", road: "road", elev: 95, hills: 15, massif: 1, trees: 0.4, mix: { tallgrass: 9, bush: 6, round: 2, pine: 2, rock: 2 }, ground: [0x6aae3e, 0x579a33, 0x8a9a5a], shapes: ["winding", "hairpins", "winding"] },
  // bờ biển: biển ở bên TRÁI đường (bên phải dành cho trạm xăng, trạm xe buýt...), bãi cát dốc xuống mặt biển SEA
  coast: { vi: "Bờ biển", en: "Seaside", road: "road", elev: 6, hills: 6, coast: 1, trees: 0.14, mix: { palm: 7, bush: 3, rock: 1, flower: 2 }, ground: [0xa9c46a, 0x92b55a, 0xe3cf9a], shapes: ["gentle", "straight", "gentle"] },
  desert: { vi: "Sa mạc", en: "Desert", road: "desert", elev: 14, hills: 9, dunes: true, trees: 0.03, mix: { cactus: 5, rock: 2, deadbush: 4, pillar: 0.6 }, ground: [0xe3c48c, 0xd4b077, 0xc9a46a], shapes: ["straight", "gentle"] },
};

// ---------- Cây cối riêng (xương rồng, bụi khô, cây chết, đụn rơm) ----------
const MORE_PROTOS = {
  cactus: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.32, 0.38, 4, 8), 0, 2, 0), 0x3f7f3a),
    colored(at(new THREE.SphereGeometry(0.32, 8, 6), 0, 4, 0), 0x3f7f3a),
    colored(at(new THREE.CylinderGeometry(0.2, 0.22, 1.2, 7), 0.75, 2.4, 0), 0x468a40),
    colored(at(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 7).rotateZ(Math.PI / 2), 0.45, 1.85, 0), 0x468a40),
    colored(at(new THREE.CylinderGeometry(0.2, 0.22, 1.0, 7), -0.7, 2.9, 0), 0x468a40),
    colored(at(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 7).rotateZ(Math.PI / 2), -0.42, 2.45, 0), 0x468a40),
  ]),
  deadbush: () => mergeGeos([0, 1, 2, 3, 4].map((i) => colored(at(new THREE.ConeGeometry(0.06, 1.1, 3).rotateZ(Math.cos(i * 1.3) * 0.7).rotateX(Math.sin(i * 1.3) * 0.7), 0, 0.45, 0), 0x8a6a40))),
  deadtree: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.15, 0.3, 5, 6, 1, true), 0, 2.5, 0), 0x5a4a3a),                    // (không nắp: 64 -> 32 tam giác / cây)
    colored(at(new THREE.CylinderGeometry(0.06, 0.1, 2.2, 5, 1, true).rotateZ(0.9), 0.8, 4.0, 0), 0x5a4a3a),
    colored(at(new THREE.CylinderGeometry(0.05, 0.09, 1.8, 5, 1, true).rotateZ(-0.8), -0.6, 3.4, 0), 0x5a4a3a),
  ]),
  hay: () => mergeGeos([colored(at(new THREE.CylinderGeometry(0.9, 0.9, 1.3, 12).rotateX(Math.PI / 2), 0, 0.9, 0), 0xd9b55a)]),
  // bụi cỏ cao: 11 lá mảnh xoè ra các phía, cao thấp khác nhau
  tallgrass: () => mergeGeos([...Array(11)].map((_, i) => {
    const a = i * 2.4, lean = 0.25 + (i % 3) * 0.12, h = 0.7 + ((i * 7) % 5) * 0.12;
    return colored(new THREE.ConeGeometry(0.07, h, 3).translate(0, h / 2, 0).rotateX(lean).rotateY(a).translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), [0x5d9a3a, 0x6fae44, 0x4c8530][i % 3]);
  })),
};
// Cây chuối: thân mập, 7 tàu lá to cong rủ xuống
MORE_PROTOS.banana = () => {
  const parts = [colored(at(new THREE.CylinderGeometry(0.16, 0.24, 2.4, 7), 0, 1.2, 0), 0x7d8f4a)];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + k * 0.3, up = k % 2 ? 0.55 : 0.25;
    parts.push(colored(new THREE.BoxGeometry(2.2, 0.03, 0.75).translate(1.1, 0, 0).rotateZ(up - 0.2).rotateY(a).translate(0, 2.3, 0), k % 2 ? 0x5aa23c : 0x4a9233));
  }
  return mergeGeos(parts);
};
// Cây dừa: thân cong nghiêng dần (4 khúc) + tàu lá xoè + chùm dừa
MORE_PROTOS.palm = () => {
  const parts = [];
  let x = 0, y = 0;
  for (let i = 0; i < 4; i++) {
    const a = 0.07 * (i + 1), len = 1.7;
    parts.push(colored(at(new THREE.CylinderGeometry(0.17 - i * 0.02, 0.22 - i * 0.02, len, 7).rotateZ(-a), x + Math.sin(a) * len / 2, y + Math.cos(a) * len / 2, 0), 0x8b6b4a));
    x += Math.sin(a) * len; y += Math.cos(a) * len;
  }
  for (let k = 0; k < 8; k++) parts.push(colored(at(new THREE.BoxGeometry(2.8, 0.05, 0.55).translate(1.3, 0, 0).rotateZ(-0.45 - (k % 2) * 0.2).rotateY((k / 8) * Math.PI * 2), x, y, 0), k % 2 ? 0x3f8f3a : 0x4fa043));
  for (let k = 0; k < 3; k++) parts.push(colored(at(new THREE.SphereGeometry(0.17, 7, 5), x + Math.cos(k * 2.1) * 0.25, y - 0.2, Math.sin(k * 2.1) * 0.25), 0x6b4f2a));
  return mergeGeos(parts);
};
// Cột đá (kiểu núi đá vôi / cột đá phong hoá): thân sần sùi lồi lõm theo nhiễu, thon dần lên, hơi nghiêng; đá xám vàng có vân tầng,
// chỏm có ít cỏ / bụi; đá lở dưới chân. Cao ~16 m (cỡ thật nhân theo sc)
MORE_PROTOS.pillar = () => {
  const N = makeNoise(17), H = 16, seg = 9, rows = 14;
  const g = new THREE.CylinderGeometry(1, 1, H, seg, rows, false).translate(0, H / 2, 0);
  const pos = g.attributes.position, col = [], c = new THREE.Color(), A = new THREE.Color(0x9a9183), B = new THREE.Color(0x7c766c), O = new THREE.Color(0xb39a72);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x), t = y / H;
    const r = (2.6 - 1.3 * t) * (1 + 0.28 * N.fbm(Math.cos(a) * 1.5 + y * 0.18, Math.sin(a) * 1.5 + y * 0.11, 3)) * (y >= H - 0.01 ? 0.7 : 1);
    const lean = t * t * 1.4;
    const rr = r * Math.hypot(x, z);                                      // (tâm nắp trên / dưới: giữ ở giữa)
    pos.setXYZ(i, Math.cos(a) * rr + lean, y + (y >= H - 0.01 ? 0.6 * N.fbm(x, z, 2) : 0), Math.sin(a) * rr);
    c.copy(A).lerp(B, Math.sin(y * 1.7) * 0.5 + 0.5).lerp(O, Math.max(0, Math.sin(y * 0.45 + 1)) * 0.45);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.deleteAttribute("uv"); g.computeVertexNormals();
  const parts = [g.toNonIndexed()];
  parts.push(colored(at(new THREE.IcosahedronGeometry(1.6, 0).scale(1, 0.55, 1), 1.4, H + 0.6, 0), 0x5d7a3a));       // bụi cỏ trên chỏm
  for (let k = 0; k < 6; k++) { const a = k * 1.1, d = 2.9 + (k % 3) * 0.6; parts.push(colored(at(new THREE.DodecahedronGeometry(0.4 + (k % 3) * 0.35, 0), Math.cos(a) * d, 0.15, Math.sin(a) * d), 0x8a847a)); }   // đá lở dưới chân
  return mergeGeos(parts);
};
// Đá vụn mép đường: 3 hòn nhỏ góc cạnh
MORE_PROTOS.pebble = () => mergeGeos([0, 1, 2].map((k) => colored(at(new THREE.DodecahedronGeometry(0.16 + k * 0.07, 0).scale(1, 0.6, 1), Math.cos(k * 2.2) * 0.35, 0.05, Math.sin(k * 2.2) * 0.35), [0x8a857c, 0x76726a, 0x9a9488][k])));
const ALL_PROTOS = { ...PROTOS, ...MORE_PROTOS };
const SOLID = { pillar: 2.2, pine: 0.5, round: 0.45, birch: 0.35, rock: 0.6, cactus: 0.4, deadtree: 0.3, hay: 0.9, palm: 0.3, banana: 0.3 };
const SEA = 2;                                                // độ cao mặt biển (m)

// ---------- Ảnh mặt đường theo loại ----------
function roadTex(kind) {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 256;
  const g = c.getContext("2d");
  const base = { road: "#55595f", highway: "#4a4e54", small: "#6a6a66", desert: "#6b6158" }[kind];
  g.fillStyle = base; g.fillRect(0, 0, 128, 256);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2500; i++) { const k = 70 + r() * 50; g.fillStyle = `rgb(${k},${k},${k + 4})`; g.fillRect(r() * 128, r() * 256, 2, 2); }
  if (kind === "road" || kind === "desert") {
    g.fillStyle = "#e9ecef"; g.fillRect(6, 0, 5, 256); g.fillRect(117, 0, 5, 256);
    g.fillStyle = "#ffd166"; g.fillRect(61, 0, 6, 120);
    if (kind === "desert") { for (let i = 0; i < 4; i++) { const x = r() < 0.5 ? 2 + r() * 14 : 112 + r() * 14, y = r() * 256; const gr = g.createRadialGradient(x, y, 2, x, y, 26); gr.addColorStop(0, "rgba(226,196,140,0.6)"); gr.addColorStop(1, "rgba(226,196,140,0)"); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 16, 60, 0, 0, 7); g.fill(); } }   // cát bay vào sát mép đường
  } else if (kind === "highway") {
    g.fillStyle = "#f1f3f5"; g.fillRect(4, 0, 4, 256); g.fillRect(120, 0, 4, 256);
    g.fillRect(34, 0, 3, 110); g.fillRect(91, 0, 3, 110);             // vạch chia làn (đứt)
    g.fillStyle = "#ffd166"; g.fillRect(59, 0, 3, 256); g.fillRect(66, 0, 3, 256);   // vạch vàng đôi giữa đường
  } else if (kind === "small") {
    g.fillStyle = "rgba(240,240,240,0.5)"; g.fillRect(4, 0, 3, 256); g.fillRect(121, 0, 3, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// ---------- Đoạn mẫu: danh sách [dài, độ cong (1/bán kính)], dấu cong sẽ đổi theo lật trái / phải ----------
const SHAPES = {
  straight: (r) => [[400 + r() * 400, 0]],
  gentle: (r) => { const R = 450 + r() * 300; return [[120, 0], [260 + r() * 120, 1 / R], [120, 0], [260 + r() * 120, -1 / R]]; },
  curve: (r) => { const R = 180 + r() * 140, a = 0.5 + r() * 0.7; return [[80 + r() * 120, 0], [a * R, 1 / R], [80, 0]]; },
  sbend: (r) => { const R = 140 + r() * 80, a = 0.6 + r() * 0.4; return [[60, 0], [a * R, 1 / R], [a * R, -1 / R], [60, 0]]; },
  tight: (r) => { const R = 70 + r() * 40, a = 0.6 + r() * 0.6; return [[60, 0], [a * R, 1 / R], [50, 0], [a * R * 0.8, -1 / R], [60, 0]]; },
  wobble: (r) => { const out = []; for (let i = 0; i < 4; i++) { const R = 60 + r() * 60; out.push([35 + r() * 30, (i % 2 ? 1 : -1) / R], [30, 0]); } return out; },
  winding: (r) => { const out = []; for (let i = 0; i < 3; i++) { const R = 65 + r() * 35, a = 0.9 + r() * 0.7; out.push([a * R, (i % 2 ? -1 : 1) / R], [30 + r() * 40, 0]); } return out; },
  hairpins: () => { const R = 46; return [[60, 0], [Math.PI * R, 1 / R], [110, 0], [Math.PI * R, -1 / R], [60, 0]]; },
};

export function createRoadWorld({ scene, seed = 5, total = 20000, start = "meadow", tile = 400, res = 50, radius = 1500, lampMat = null, poolMat = null, buildPlace = null, placeEvery = 1500, veg = null, groundDetail = true, boatMaker = null, pierMaker = null, deadLights = false }) {   // deadLights: đèn giao thông hỏng, nhấp nháy vàng ("flash") - tận thế
  // boatMaker(R) -> thuyền (mũi +x, mặt nước y = 0) thay thuyền vẽ sẵn · pierMaker(R) -> cầu tàu (gốc ở mép bờ, chạy ra +x)
  // veg (tuỳ chọn): thay mẫu cây / cỏ vẽ sẵn bằng lưới khác theo loại - { [loại]: { near: [{ geo, mat, cast, depth }], far: [{ geo, mat }] | null, nearD: m, scale } }
  //   cây cách lề đường < nearD dùng near (cây thật), xa hơn dùng far (tấm ảnh); không có far thì dùng near hết
  let s0 = seed * 7919 % 2147483647 || 1;
  const rand = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  const N = makeNoise(seed);
  const group = new THREE.Group();
  scene.add(group);

  // ---------- Lịch vùng ----------
  const keys = Object.keys(BIOMES);
  const zones = [];                                          // [{ key, from, to }]
  let zs = 0, cur = start;
  const bad = (a, b) => a === b || (a === "mountain" && b === "coast") || (a === "coast" && b === "mountain") || (a === "canyon" && b === "coast") || (a === "coast" && b === "canyon");
  // "rút bài": mỗi lượt xáo hết các vùng rồi lấy dần -> vùng nào cũng gặp, không lặp mãi 1 vùng (vùng mới vào sớm)
  let deck = [];
  const draw = (cur) => {
    if (!deck.length) { deck = keys.slice(); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } }
    const i = deck.findIndex((k) => !bad(cur, k));
    if (i < 0) { let k; do k = keys[Math.floor(rand() * keys.length)]; while (bad(cur, k)); return k; }
    return deck.splice(i, 1)[0];
  };
  while (zs < total + 3000) {
    const len = cur === start && !zones.length ? 1200 : cur === "coast" ? 3000 + rand() * 1500 : 1600 + rand() * 1400;
    zones.push({ key: cur, from: zs, to: zs + len });
    zs += len;
    let next;
    next = draw(cur);
    // mỗi chặng chắc chắn có 1 đoạn bờ biển dài, bắt đầu khoảng km 4 - 6
    if (zs > 3500 && !zones.some((z) => z.key === "coast") && !bad(cur, "coast")) next = "coast";
    cur = next;
  }
  const TR = 250;                                            // nửa đoạn chuyển tiếp (m)
  // Vùng tại quãng đường s: { a, b, t } (t: 0 = hoàn toàn vùng a, 1 = vùng b)
  function biomeAt(s) {
    let i = zones.findIndex((z) => s < z.to);
    if (i < 0) i = zones.length - 1;
    const z = zones[i];
    if (s > z.to - TR && zones[i + 1]) return { a: z.key, b: zones[i + 1].key, t: smooth(z.to - TR, z.to + TR, s) };
    if (s < z.from + TR && i > 0) return { a: zones[i - 1].key, b: z.key, t: smooth(z.from - TR, z.from + TR, s) };
    return { a: z.key, b: z.key, t: 0 };
  }
  const mixVal = (bm, f) => lerp(f(BIOMES[bm.a]), f(BIOMES[bm.b]), bm.t);
  const coastW = (bm) => mixVal(bm, (z) => z.coast ?? 0);    // 0..1: mức "bờ biển" tại điểm đường

  // ---------- Núi vùng đèo: dãy núi chạy dọc hướng đi chung (+x) ----------
  //   mỗi vùng đèo nhớ { z0, y0, sg } lúc đường bắt đầu vào vùng: u = sg * (z0 - z) = khoảng cách vào phía núi (âm = phía thung lũng)
  //   (đường nói chung đi theo +x nên trục z là phương ngang); mặt cắt ngang:
  //   u > 0: sườn dốc ~0,5 lên dần, xa ~1 km là các đỉnh cao phủ tuyết; u < 0: đổ xuống thung lũng sâu ~110 m rồi lên dãy núi đối diện
  //   + mỏm núi / khe rãnh chạy xuống sườn (gợn theo x) -> sườn không phẳng như mái nhà
  const massifW = (bm) => mixVal(bm, (z) => z.massif ?? 0);
  const canyonW = (bm) => mixVal(bm, (z) => z.canyon ?? 0);   // 0..1: mức "hẻm núi" (vách đá 2 bên)
  function massifOf(sv) {                                      // tham số dãy núi của vùng đèo quanh quãng đường sv (tạo khi đường tới)
    const zn = zones.find((z) => z.key === "mountain" && sv > z.from - TR - 1 && sv < z.to + TR + 1);
    // (phía núi chọn theo hướng đường đang đi lúc vào vùng: đường đang dạt sang phía nào thì núi ở phía đó -> đường đi lên sườn, không lao xuống thung lũng)
    if (zn && !zn.mt) zn.mt = { z0: hz, y0: hy, x0: hx, x1: hx, to: zn.to, yOff: 0, lastZig: sv, sg: Math.abs(Math.sin(head)) > 0.05 ? Math.sign(Math.sin(head)) : zones.indexOf(zn) % 2 ? 1 : -1 };
    return zn ? zn.mt : null;
  }
  const gully = (x, z) => N.ridged(x / 330 + 9.1, z / 900 - 3.3, 3);   // < 0.5: khe rãnh, > 0.6: mỏm núi (dùng cả cho màu cỏ)
  function massifBase(mt, x, z) {
    const u = mt.sg * (mt.z0 - z);
    let h;
    if (u >= 0) h = Math.min(u, 1300) * 0.5 * (1 - 0.35 * smooth(400, 1100, u)) + 250 * smooth(300, 1200, u) * N.ridged(x / 520 + 5.3, z / 520 + 1.7, 4);
    else h = -110 * smooth(0, 280, -u) + 190 * smooth(450, 1200, -u) * (0.4 + 0.6 * N.ridged(x / 600 - 2.2, z / 600 + 4.4, 4));
    const spur = (gully(x, z) - 0.55) * 46 * smooth(-150, 60, u) * (1 - smooth(500, 900, Math.abs(u)));   // mỏm núi / khe rãnh
    return mt.y0 + h + spur;
  }
  const massifH = (mt, x, z) => massifBase(mt, x, z) + 6 * N.fbm(x / 90, z / 90, 2);   // mặt đất: thêm gợn nhỏ
  // độ cao đường đèo muốn đạt (đổi dần theo quãng đường -> lúc leo lúc xuống), tương ứng ~ 1/3 .. 2/3 chiều cao sườn
  // Mức "núi" của mặt đất ở xa đường theo toạ độ x (dãy núi trải từ chỗ đường vào tới chỗ đường ra vùng đèo):
  //   mặt đất xa đường không phụ thuộc điểm đường gần nhất -> không có vách dựng đứng ở chỗ giáp vùng khác
  function massifFar(x) {
    for (const zn of zones) {
      const mt = zn.mt;
      if (mt && x > mt.x0 - 50 && x < mt.x1 + 550) return [mt, smooth(mt.x0, mt.x0 + 500, x) * (1 - smooth(mt.x1, mt.x1 + 500, x))];
    }
    return null;
  }
  // (yOff: đường đã leo thêm bao nhiêu nhờ cua tay áo; không lên quá 180 m để tuyết chỉ ở đỉnh xa)
  const wantY = (mt, sv) => Math.min(180, mt.y0 + mt.yOff + 0.5 * (120 + 75 * Math.sin(sv / 850 + 1.3)));
  // Đường đèo đi theo đường đồng mức: mỗi bước nhìn trước 40 m theo vài hướng, chọn hướng có mặt sườn đúng độ cao muốn tới
  //   (leo / xuống tối đa ~5%) -> đường tự ôm quanh mỏm núi, lượn vào khe rãnh; bán kính cua >= 55 m; không quay ngược hướng chung
  //   ref: hướng chung (0 = +x; π = nhánh đi ngược giữa 2 cua tay áo)
  //   climb: leo hết cỡ (~8%) và không lượn xuống phía vực (kẻo đè lên tầng đường ngay bên dưới)
  function contourRoad(mt, len = 160, { ref = 0, climb = false } = {}) {
    for (let d = 0; d < len; d += STEP) {
      const goal = climb ? hy + 3.2 : hy + Math.max(-2, Math.min(2, (wantY(mt, gen) - hy) * 0.08));
      const H0 = massifBase(mt, hx + Math.cos(head) * 40, hz - Math.sin(head) * 40);
      let best = Infinity, bd = 0;
      for (let dl = -0.7; dl <= 0.701; dl += 0.1) {
        const h = head + dl, x = hx + Math.cos(h) * 40, z = hz - Math.sin(h) * 40, H = massifBase(mt, x, z);
        if (climb && H < H0 - 0.5) continue;
        const off = Math.abs(Math.atan2(Math.sin(h - ref), Math.cos(h - ref)));
        const c = Math.abs(H - goal) + 2 * Math.abs(dl) + (off > 0.9 ? 60 * (off - 0.9) : 0);
        if (c < best) { best = c; bd = dl; }
      }
      step(Math.max(-1 / 55, Math.min(1 / 55, bd / 40)));
      if (gen >= nextPlace) tryPlace();
    }
  }
  // Cua tay áo: quay đầu 180° (bán kính R) về phía núi, vừa quay vừa leo
  function hairpin(mt, R) {
    const n = Math.round(Math.PI * R / STEP);
    const endH = (sg) => { const h = head + sg * Math.PI / 2; return massifBase(mt, hx + Math.cos(h) * 2 * R, hz - Math.sin(h) * 2 * R); };
    const sg = endH(1) > endH(-1) ? 1 : -1;
    for (let i = 0; i < n; i++) step(sg * Math.PI / (n * STEP));
  }
  // Leo dốc kiểu chữ Z: cua tay áo -> đi ngược lại ~250 m vừa leo vừa bám sườn -> cua tay áo -> đi tiếp
  //   -> trên sườn núi thấy 2 - 3 tầng đường chồng lên nhau như đèo thật
  function zigzag(mt) {
    const y0 = hy;
    hairpin(mt, 20 + rand() * 6);
    contourRoad(mt, 220 + rand() * 80, { ref: Math.PI, climb: true });
    hairpin(mt, 20 + rand() * 6);
    contourRoad(mt, 140, { climb: true });
    head = Math.atan2(Math.sin(head), Math.cos(head));
    mt.yOff += hy - y0;                                        // giữ độ cao đã leo (không lượn xuống đè lên tầng dưới)
    mt.lastZig = gen;
  }

  // ---------- Sinh đường: nối đoạn mẫu, giới hạn độ dốc ----------
  const STEP = 4, samples = [];
  let hx = 0, hz = 0, head = 0, hy = BIOMES[start].elev, gen = 0;
  const pieceQueue = [];                                     // các khúc đường chờ vẽ
  const cells = new Map(), CELL = 50;
  const ck = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  function pushSample(p) {
    samples.push(p);
    const k = ck(p.x, p.z);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(samples.length - 1);
  }
  // Thêm 1 điểm đường: đi tiếp STEP mét với độ cong k (flat = giữ nguyên độ cao, dùng ở giao lộ)
  function step(k, flat = false) {
    head += k * STEP;
    hx += Math.cos(head) * STEP; hz -= Math.sin(head) * STEP;
    gen += STEP;
    const b = biomeAt(gen);
    // độ cao: nền của vùng + gợn đồi nhẹ, giới hạn dốc 8%
    let target = mixVal(b, (z) => z.elev) + N.fbm(gen / 900, 3.7, 3) * 10 * (1 - coastW(b));   // ven biển: đường gần như phẳng
    const wM = massifW(b), mt = wM > 0 ? massifOf(gen) : null;
    if (mt) { target = lerp(target, massifBase(mt, hx, hz), wM); mt.x1 = Math.max(mt.x1, hx); }   // đèo: đường nằm trên mặt sườn núi
    const tgt = coastW(b) > 0 ? Math.max(target, SEA + 3) : target;                          // (luôn cao hơn mặt biển)
    if (!flat) hy = Math.max(hy - 0.08 * STEP, Math.min(hy + 0.08 * STEP, tgt));
    const ta = ROAD_TYPES[BIOMES[b.a].road], tb = ROAD_TYPES[BIOMES[b.b].road];
    pushSample({ x: hx, z: hz, y: hy, s: gen, dir: [Math.cos(head), -Math.sin(head)], halfW: lerp(ta.halfW, tb.halfW, b.t), type: b.t < 0.5 ? BIOMES[b.a].road : BIOMES[b.b].road, bm: b, mt });
  }

  // ---------- Ngã 3 / ngã 4: đường chính rẽ trái / phải / đi thẳng, các nhánh còn lại là đường phụ cụt ----------
  const junctions = [], stubs = [], stubCells = new Map();
  let nextJunction = 900 + rand() * 600;

  // ---------- Sông cắt ngang đường, qua bằng cầu ----------
  //   lịch: sông THẬT LỚN (600 m) ~km 1,6 - 2,4 (chặng 10 km cũng gặp); sông nhỏ ~km 6 - 8 đi HẦM chui dưới đáy sông;
  //   sông nhỏ ~km 14 - 17; sau đó cứ 11 - 15 km 1 sông nhỏ
  //   (không đặt ở bờ biển: tới đó thì lùi lại sau; 2 sông cách nhau ít nhất 2,5 km; ở vùng núi thì thành hẻm sông)
  const rivers = [], riverPlan = [[1600 + rand() * 800, 600], [6000 + rand() * 2000, 170, true], [14000 + rand() * 3000, 210]];
  let lastSpecial = 0;                                       // cuối công trình gần nhất (sông, cầu vượt): công trình sau cách ít nhất 700 m
  const stepAt = (y) => { hy = y; step(0, true); };          // đi thẳng 1 bước, đặt độ cao đường = y
  while (riverPlan[riverPlan.length - 1][0] < total) riverPlan.push([riverPlan[riverPlan.length - 1][0] + 11000 + rand() * 4000, 150 + rand() * 100]);
  function addRiver(width, tun = false) {
    if (tun) return addTunnel(width);
    const big = width > 400, hwR = width / 2, blend = big ? 200 : 140, span = hwR + 30 + blend;
    const s0 = gen, n = Math.round((2 * span + 120) / STEP);
    for (let i = 0; i < n; i++) step(0, true);                         // đoạn thẳng, phẳng (cầu + 2 đầu cầu, mỗi đầu thẳng thêm ~60 m cho dễ vào cầu)
    const sC = (s0 + gen) / 2, c = at(sC);
    const rv = createRiver({ x: c.x, z: c.z, dir: c.dir, width, level: hy - (big ? 14 : 9), depth: big ? 8 : 5, blend, seed: 1 + rand() * 1000 });
    Object.assign(rv, { i: rivers.length, big, s0, s1: gen, sC, deckY: hy, halfW: c.halfW, len: 2 * (hwR + 30 + blend * 0.85), built: null, solidKeys: [] });
    rv.b0 = sC - rv.len / 2; rv.b1 = sC + rv.len / 2;                  // quãng đường trên cầu
    for (let i = samples.length - 1; i >= 0 && samples[i].s >= s0; i--) if (samples[i].s >= rv.b0 && samples[i].s <= rv.b1) samples[i].bridge = rv.i + 1;
    rivers.push(rv);
    afterSpecial();
  }
  function afterSpecial() {
    nextJunction = Math.max(nextJunction, gen + 400);
    nextPlace = Math.max(nextPlace, gen + 250);
    lastSpecial = gen;
  }
  // Hầm chui dưới sông: đường dẫn đổ dốc xuống (hào xẻ, ~6%), đoạn hầm kín dưới lòng sông + 2 bờ, rồi dốc lên lại
  //   mặt đất trên nóc hầm giữ ở độ cao cũ (p.gy), cổng hầm + nắp che chỗ mặt đất khoét lỗ ở miệng hầm (overpass.js)
  function addTunnel(width) {
    const hwR = width / 2, blend = 140, y0 = hy, level = y0 - 4, depth = 5, yB = level - depth - 8.5;
    const ramp = Math.ceil((y0 - yB) / 0.045 / STEP) * STEP, cover = Math.ceil((hwR + 70) / STEP) * STEP;
    const s0 = gen;
    for (let i = 0; i < 15; i++) step(0, true);
    const sR0 = gen;
    for (let d = STEP; d <= ramp; d += STEP) stepAt(lerp(y0, yB, smooth(0, ramp, d)));
    const sP0 = gen;
    for (let d = STEP; d <= 2 * cover; d += STEP) stepAt(yB);
    const sP1 = gen;
    for (let d = STEP; d <= ramp; d += STEP) stepAt(lerp(yB, y0, smooth(0, ramp, d)));
    const sR1 = gen;
    for (let i = 0; i < 15; i++) stepAt(y0);
    const sC = (sP0 + sP1) / 2, c = at(sC);
    const rv = createRiver({ x: c.x, z: c.z, dir: c.dir, width, level, depth, blend, seed: 1 + rand() * 1000 });
    Object.assign(rv, { i: rivers.length, big: false, tunnel: true, s0, s1: gen, sC, deckY: yB, surface: y0, halfW: c.halfW, len: sP1 - sP0, sP0, sP1, b0: sR0, b1: sR1, built: null, solidKeys: [] });
    for (let i = samples.length - 1; i >= 0 && samples[i].s >= s0; i--) {
      const q = samples[i];
      if (q.s > sP0 + 0.5 && q.s < sP1 - 0.5) { q.gy = y0; q.tun = rv.i + 1; q.mouth = Math.min(q.s - sP0, sP1 - q.s) < 10; }
      else if (q.s > sR0 && q.s < sR1) { q.gy = y0; q.cut = rv.i + 1; }      // đường dẫn: lòng đường thấp, 2 bên là tường chữ U, mặt đất giữ nguyên
    }
    rivers.push(rv);
    afterSpecial();
  }
  const riverAt = (s) => rivers.find((rv) => s > rv.s0 - 30 && s < rv.s1 + 30);
  // Hầm ở quãng đường s (kể cả ~30 m đường dẫn trước cổng): trần hầm cho camera, tắt mưa...
  const tunnelAt = (s, pad = 0) => rivers.find((rv) => rv.tunnel && s > rv.sP0 - pad && s < rv.sP1 + pad);

  // ---------- Cầu vượt: "fly" = đường mình leo lên cầu vượt bắc qua 1 đường ngang; "over" = đường ngang bắc cầu vượt trên đầu ----------
  //   đường ngang (xpts) chỉ để làm cảnh: có mặt đường, xe chạy qua lại (trang làm), mặt đất bám theo
  const overs = [], xpts = [], xCells = new Map();
  let nextOver = 3500 + rand() * 1500;
  function crossRoad(c, sC, yAt, gyAt) {
    const nx = -c.dir[1], nz = c.dir[0], pts = [];
    for (let a = -1000; a <= 1000; a += 8) {
      const y = yAt(a), q = { x: c.x + nx * a, z: c.z + nz * a, y, gy: gyAt(a, y), halfW: 4.5, type: "road", dir: [nx, nz], bm: c.bm, stub: true, xr: true, s: sC, along: Math.abs(a) };
      pts.push(q); xpts.push(q);
      const key = ck(q.x, q.z);
      if (!xCells.has(key)) xCells.set(key, []);
      xCells.get(key).push(q);
    }
    return pts;
  }
  function addFly() {
    const y0 = hy, H = 8.5, ramp = 180, span = 24, s0 = gen;
    for (let i = 0; i < 10; i++) step(0, true);
    for (let d = STEP; d <= ramp; d += STEP) stepAt(lerp(y0, y0 + H, smooth(0, ramp, d)));
    const sA = gen;
    for (let d = STEP; d <= 2 * span; d += STEP) stepAt(y0 + H);
    const sB = gen;
    for (let d = STEP; d <= ramp; d += STEP) stepAt(lerp(y0 + H, y0, smooth(0, ramp, d)));
    for (let i = 0; i < 10; i++) stepAt(y0);
    const sC = (sA + sB) / 2, c = at(sC);
    for (let i = samples.length - 1; i >= 0 && samples[i].s >= s0; i--) { const q = samples[i]; if (q.s >= sA - 4 && q.s <= sB + 4) { q.gy = y0; q.bridge = true; } }
    const pts = crossRoad(c, sC, () => y0, (a, y) => y);
    overs.push({ i: overs.length, kind: "fly", s0, s1: gen, sC, x: c.x, z: c.z, dir: c.dir, y: y0 + H, ground: y0, H, span, halfW: c.halfW, pts, built: null, solidKeys: [] });
    afterSpecial();
  }
  function addOverpass() {
    const y0 = hy, H = 8, s0 = gen;
    for (let i = 0; i < 40; i++) step(0, true);
    const sC = s0 + 80, c = at(sC), span = Math.max(20, c.halfW + 12);
    const pts = crossRoad(c, sC, (a) => y0 + H * (1 - smooth(span + 2, span + 162, Math.abs(a))), (a, y) => (Math.abs(a) < span + 1 ? y0 : y));
    overs.push({ i: overs.length, kind: "over", s0, s1: gen, sC, x: c.x, z: c.z, dir: c.dir, y: y0 + H, ground: y0, H, span, halfW: c.halfW, pts, built: null, solidKeys: [] });
    afterSpecial();
  }
  function addJunction() {
    const R = 16, h0 = head;
    for (let i = 0; i < 35; i++) step(0, i > 20);                       // đoạn thẳng vào giao lộ, san phẳng dần
    let opts = ["left", "right", "straight"];
    if (head > 0.5) opts = ["right", "straight"]; else if (head < -0.5) opts = ["left", "straight"];
    const dir = opts[Math.floor(rand() * opts.length)], kind = rand() < 0.55 ? "cross" : "tee";
    const center = { x: hx + Math.cos(h0) * R, z: hz - Math.sin(h0) * R, y: hy }, sC = gen + R;
    const p0 = samples[samples.length - 1];
    if (dir === "straight") for (let i = 0; i < (2 * R) / STEP; i++) step(0, true);
    else {                                                               // cua 90° bán kính R quanh góc giao lộ
      const n = Math.round((Math.PI / 2) * R / STEP), k = (dir === "left" ? 1 : -1) * (Math.PI / 2) / (n * STEP);
      for (let i = 0; i < n; i++) step(k, true);
    }
    for (let i = 0; i < 10; i++) step(0, true);
    const H = { straight: h0, left: h0 + Math.PI / 2, right: h0 - Math.PI / 2 };
    let arms = Object.keys(H).filter((a) => a !== dir);
    if (kind === "tee") arms = dir === "straight" ? [arms[Math.floor(rand() * 2)]] : [dir === "left" ? "right" : "left"];
    const j = { i: junctions.length, s: sC, x: center.x, z: center.z, y: center.y, h0, dir, kind, arms, halfW: p0.halfW, type: p0.type, bm: p0.bm, phase: rand() * 16, stop: p0.halfW + 6, built: null };
    arms.forEach((a) => {
      const hh = H[a], dx = Math.cos(hh), dz = -Math.sin(hh), list = [];
      for (let d = 0; d <= 220; d += STEP) {
        const q = { x: center.x + dx * d, z: center.z + dz * d, y: center.y, halfW: p0.halfW, type: p0.type, dir: [dx, dz], bm: p0.bm, stub: true, j: j.i, along: d, s: sC };
        list.push(q); stubs.push(q);
        const key = ck(q.x, q.z);
        if (!stubCells.has(key)) stubCells.set(key, []);
        stubCells.get(key).push(q);
      }
      (j.stubs = j.stubs || []).push(list);
    });
    junctions.push(j);
  }
  // ---------- Trạm ven đường: đặt trên đoạn thẳng, sân trước rộng nối ra đường, mặt đất san phẳng ----------
  //   lần lượt: cây xăng, trạm cứu hộ, trạm sửa xe, trạm cứu hộ... (mỗi placeEvery m 1 trạm -> cứ 2 trạm lại có 1 trạm cứu hộ);
  //   trên đèo núi chỉ đặt trạm cứu hộ (để chỗ nào cũng có trạm cứu hộ gần)
  const places = [], PLACE_CYCLE = ["gas", "rescue", "repair", "rescue"];
  let placeK = 0;
  const YARD_ALONG = 160, YARD_DEPTH = 100;                          // sân bê tông trước trạm: dài dọc đường × sâu vào trong (m)
  let nextPlace = placeEvery * (0.6 + rand() * 0.3);
  const MTN_GAP = 5000 + (seed * 7919) % 1000;                       // khoảng cách trạm trên đèo núi (5 - 6 km; không dùng rand() để đường không đổi)
  function tryPlace() {
    if (gen < nextPlace || gen > total - 300) return;
    const s = gen - YARD_ALONG / 2 - 10, a = at(s - YARD_ALONG / 2), b = at(s + YARD_ALONG / 2);
    const turn = Math.abs(Math.atan2(a.dir[0] * b.dir[1] - a.dir[1] * b.dir[0], a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1]));
    const bm = biomeAt(s);
    const mtn = bm.a === "mountain" || bm.b === "mountain";
    // đèo núi: thưa trạm, 5 - 6 km mới có 1 trạm (cứu hộ) tính từ trạm gần nhất phía sau
    if (mtn && places.length && s - places[places.length - 1].s < MTN_GAP) { nextPlace = gen + 100; return; }
    // (đèo núi ít đoạn thẳng: trạm cứu hộ được đặt ở đoạn hơi cong)
    if (turn > (mtn ? 0.7 : 0.25) || junctions.some((j) => Math.abs(j.s - s) < 260) || rivers.some((rv) => s > rv.s0 - 120 && s < rv.s1 + 120) || overs.some((o) => s > o.s0 - 150 && s < o.s1 + 150)) { nextPlace = gen + 20; return; }
    const p = at(s), [dx, dz] = p.dir, rx = -dz, rz = dx;          // bên phải đường
    const back = p.halfW + 60;                                       // gốc mẫu nhà cách tim đường (sân trước nhà ~40 m để xe dài quay đầu)
    places.push({ kind: mtn ? "rescue" : PLACE_CYCLE[placeK++ % 4], i: places.length,
      s, x: p.x, z: p.z, y: p.y, dir: p.dir, halfW: p.halfW,
      ox: p.x + rx * back, oz: p.z + rz * back, yaw: Math.atan2(-rx, -rz), built: null, solidKeys: [] });
    nextPlace = gen + placeEvery * (0.8 + rand() * 0.4);
  }
  // Có nằm trong sân trạm không: trả về độ cao sân (hoặc null) + độ hoà ra mép (0..1)
  function placeFlat(x, z) {
    for (const pl of places) {
      const ux = x - pl.x, uz = z - pl.z, along = ux * pl.dir[0] + uz * pl.dir[1], across = ux * -pl.dir[1] + uz * pl.dir[0];
      if (Math.abs(along) > YARD_ALONG / 2 + 20 || across < -4 || across > pl.halfW + YARD_DEPTH + 10) continue;
      const e = Math.max(Math.abs(along) - (YARD_ALONG / 2 + 2), across - (pl.halfW + YARD_DEPTH - 6), 0);
      return { y: pl.y - 0.05, k: smooth(0, 16, e) };
    }
    return null;
  }

  function addShape() {
    const bm = biomeAt(gen);
    const zone = BIOMES[bm.t < 0.5 ? bm.a : bm.b];
    const rp = riverPlan[rivers.length];
    const plain = ![bm.a, bm.b].some((k) => BIOMES[k].coast || BIOMES[k].massif || BIOMES[k].canyon), lastJ = junctions.length ? junctions[junctions.length - 1].s : -1e9;
    // (sông không đặt trong / sát vùng đèo: thung lũng núi sâu hơn mực nước sông -> thành mặt hồ lơ lửng)
    if (rp && gen > rp[0] && gen > (rivers.length ? rivers[rivers.length - 1].s1 + 2500 : 0) && gen > lastSpecial + 700 && gen > lastJ + 300 && gen < total - 1500 && plain && !massifW(biomeAt(gen - 900)) && !massifW(biomeAt(gen + 1200))) { addRiver(rp[1], rp[2]); return; }
    if (gen > nextOver && gen > lastSpecial + 700 && gen > lastJ + 400 && gen < total - 1000 && plain && bm.a !== "mountain" && bm.b !== "mountain") {
      overs.length % 2 ? addOverpass() : addFly();
      nextOver = gen + 3500 + rand() * 2500;
      return;
    }
    if (gen > nextJunction && plain && bm.a !== "mountain" && bm.b !== "mountain" && !BIOMES[bm.a].coast && !BIOMES[bm.b].coast && gen < total - 600) { addJunction(); nextJunction = gen + 1500 + rand() * 1000; return; }
    let segs = SHAPES[zone.shapes[Math.floor(rand() * zone.shapes.length)]](rand);
    // Lật trái / phải: ưu tiên hướng kéo đường về hướng chính (+x) để đường không vòng ngược lại
    let sign = rand() < 0.5 ? 1 : -1;
    if (Math.abs(head) > 0.5) sign = head > 0 ? -1 : 1;
    // Đèo (đã vào hẳn vùng núi): đi theo đường đồng mức thay cho đoạn mẫu
    const mt = massifW(bm) > 0.3 ? massifOf(gen) : null;
    if (mt) {
      // thỉnh thoảng (cách nhau >= 1 km, còn đủ chỗ trong vùng đèo, chưa quá cao) leo kiểu chữ Z bằng 2 cua tay áo
      if (massifW(bm) > 0.9 && gen - mt.lastZig > 1000 && mt.to - gen > 900 && hy < 140 && rand() < 0.6) zigzag(mt);
      else contourRoad(mt);
      return;
    }
    const g0 = gen;
    for (const [len, k] of segs) {
      const n = Math.max(1, Math.round(len / STEP));
      for (let i = 0; i < n; i++) {
        // gần / trong vùng đèo: đoạn thẳng dài thì dừng sớm để chọn lại hướng bám sườn núi
        if (!k && gen - g0 > 150 && massifW(biomeAt(gen + 300)) > 0) return;
        step(k * sign); if (gen >= nextPlace) tryPlace();   // dò chỗ đặt trạm liên tục (cứ 20 m thử lại)
      }
    }
  }
  pushSample({ x: 0, z: 0, y: hy, s: 0, dir: [1, 0], halfW: ROAD_TYPES[BIOMES[start].road].halfW, type: BIOMES[start].road, bm: biomeAt(0) });
  function generate(upto) {
    let from = samples.length - 1;
    while (gen < Math.min(upto, total + 200)) addShape();
    // gom thành khúc 50 điểm (200 m) để vẽ - chỉ lấy khúc đã đủ điểm (khúc cuối đường thì lấy luôn)
    const done = gen >= total + 200;
    for (let i = Math.floor(from / 50) * 50; i < samples.length - 1; i += 50) {
      const j = Math.min(samples.length - 1, i + 50);
      if (j - i < 50 && !done) break;
      if (!pieceQueue.some((p) => p[0] === i) && !pieces.has(i)) pieceQueue.push([i, j]);
    }
  }

  // ---------- Tìm điểm gần nhất trên đường ----------
  function nearest(x, z, maxR = 300) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), rr = Math.ceil(maxR / CELL);
    let best = Infinity, bi = -1;
    for (let r = 0; r <= rr; r++) {
      for (let a = cx - r; a <= cx + r; a++) for (let b = cz - r; b <= cz + r; b++) {
        if (r && a > cx - r && a < cx + r && b > cz - r && b < cz + r) continue;   // chỉ duyệt vòng ngoài
        const list = cells.get(`${a},${b}`);
        if (!list) continue;
        for (const i of list) { const p = samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bi = i; } }
      }
      if (bi >= 0 && Math.sqrt(best) < (r - 0.5) * CELL) break;   // đã chắc chắn gần nhất
    }
    return bi;
  }
  function project(x, z, maxR = 300) {
    const i0 = nearest(x, z, maxR);
    if (i0 < 0) return null;
    let best = null;
    for (const j of [i0 - 1, i0]) {
      if (j < 0 || j >= samples.length - 1) continue;
      const a = samples[j], b = samples[j + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
      const u = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
      const px = a.x + ex * u, pz = a.z + ez * u, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) {
        const l = Math.sqrt(l2), side = Math.sign(ex * (z - a.z) - ez * (x - a.x)) || 1;
        best = { d, off: d * side, s: a.s + (b.s - a.s) * u, y: a.y + (b.y - a.y) * u, dir: [ex / l, ez / l], i: j, halfW: lerp(a.halfW, b.halfW, u), type: a.type, bm: a.bm, bridge: !!(a.bridge && b.bridge), tun: !!(a.tun && b.tun), cut: !!(a.cut && b.cut) };
      }
    }
    return best;
  }
  function at(sv) {
    sv = Math.max(0, Math.min(samples[samples.length - 1].s, sv));
    let lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m].s <= sv) lo = m; else hi = m; }
    const a = samples[lo], b = samples[hi], u = (sv - a.s) / (b.s - a.s || 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, s: sv, dir: [(b.x - a.x) / l, (b.z - a.z) / l], halfW: lerp(a.halfW, b.halfW, u), type: a.type, bm: a.bm };
  }

  // ---------- Độ cao mặt đất ----------
  function biomeHills(key, x, z) {
    const B = BIOMES[key];
    if (B.dunes) return (Math.sin(x / 38 + N.n2(x / 300, z / 300) * 3) * 0.5 + 0.5) * B.hills + N.fbm(x / 240, z / 240, 2) * B.hills * 0.6;
    return (N.fbm(x / 260, z / 260, 3) * 0.7 + 0.3) * B.hills + N.fbm(x / 70, z / 70, 2) * B.hills * 0.15;
  }
  // Điểm đường phụ (nhánh ngã 3 / ngã 4) gần nhất trong bán kính maxR
  function nearestStub(x, z, maxR = 250) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), rr = Math.ceil(maxR / CELL);
    let best = maxR * maxR, bq = null;
    for (let a = cx - rr; a <= cx + rr; a++) for (let b = cz - rr; b <= cz + rr; b++) for (const q of stubCells.get(`${a},${b}`) || []) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; bq = q; } }
    return bq;
  }
  function nearestX(x, z, maxR = 250) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), rr = Math.ceil(maxR / CELL);
    let best = maxR * maxR, bq = null;
    for (let a = cx - rr; a <= cx + rr; a++) for (let b = cz - rr; b <= cz + rr; b++) for (const q of xCells.get(`${a},${b}`) || []) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; bq = q; } }
    return bq;
  }
  // Điểm đường gần nhất (chính, nhánh phụ ở giao lộ, hoặc đường ngang dưới / trên cầu vượt)
  function nearestAny(x, z, maxR = 900) {
    const i = nearest(x, z, maxR);
    let p = i >= 0 ? samples[i] : null;
    const d2 = (q) => (q.x - x) ** 2 + (q.z - z) ** 2;
    for (const q of [stubs.length ? nearestStub(x, z, 250) : null, xpts.length ? nearestX(x, z, 250) : null]) if (q && (!p || d2(q) < d2(p))) p = q;
    return p;
  }
  function heightAt(x, z) { return heightFrom(nearestAny(x, z, 900), x, z); }
  // Độ cao đúng như mặt đất đang vẽ: lưới ô (tile / res) m, mỗi ô 2 tam giác chung đường chéo (i+1, j)-(i, j+1) như buildTile
  // -> xe chạy ngoài đường (bãi cát, đồi cát...) nằm đúng trên mặt đất nhìn thấy, không lún vào chỗ dốc cong
  const cornerCache = new Map();
  function cornerH(i, j) {
    const k = i * 100003 + j;
    let h = cornerCache.get(k);
    if (h === undefined) {
      if (cornerCache.size > 20000) cornerCache.clear();
      const c = tile / res;
      h = heightAt(i * c, j * c);
      cornerCache.set(k, h);
    }
    return h;
  }
  function meshHeightAt(x, z) {
    const c = tile / res, fx = x / c, fz = z / c, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j;
    const hb = cornerH(i + 1, j), hc = cornerH(i, j + 1);
    if (u + w <= 1) { const ha = cornerH(i, j); return ha + (hb - ha) * u + (hc - ha) * w; }
    const hd = cornerH(i + 1, j + 1);
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - w);
  }
  // Độ cao khi đã biết điểm đường gần nhất p
  function heightFrom(p, x, z) {
    if (!p) return hy;
    const d = Math.hypot(p.x - x, p.z - z), bm = p.bm;
    const hw = p.halfW;
    let hills = lerp(biomeHills(bm.a, x, z), biomeHills(bm.b, x, z), bm.t) * smooth(hw + 6, hw + 70, d);
    const ridge = lerp(BIOMES[bm.a].ridges ?? 0, BIOMES[bm.b].ridges ?? 0, bm.t);
    if (ridge) hills += ridge * N.ridged(x / 420 + 7, z / 420 + 3, 4) * smooth(70, 380, d);   // dãy núi 2 bên
    hills += 1.6 * N.fbm(x / 34 + 2, z / 34 + 9, 2) * smooth(hw + 14, hw + 40, d);                // gò đất nhỏ lổn nhổn (bớt phẳng như sân bóng)
    const cy = p.stub ? 0 : canyonW(bm);
    if (cy > 0) {                                                    // hẻm núi: vách dựng đứng cách mép đường 16 - 26 m, có bậc thềm, mép trên lởm chởm
      const e = hw + 16 + 10 * (N.fbm(x / 90 + 5, z / 90 + 1, 2) * 0.5 + 0.5), top = 48 + 32 * (N.fbm(x / 230 + 3, z / 230 + 7, 2) * 0.5 + 0.5);
      let w = top * smooth(e, e + 16, d);
      w = Math.floor(w / 9) * 9 + 9 * smooth(0.55, 1, (w / 9) % 1);                               // bậc thềm: mỗi tầng 9 m có gờ phẳng
      hills = lerp(hills, w + 4 * N.fbm(x / 25, z / 25, 2) * smooth(e, e + 20, d), cy);
    }
    const py = p.gy ?? p.y;                                          // (nóc hầm / dưới nhịp cầu vượt: mặt đất không theo mặt đường)
    const ground = py + hills - 0.4 * smooth(hw + 3, hw + 12, d) * (1 - smooth(hw + 12, hw + 60, d));   // rãnh thoát nước sát lề
    let h = d < hw + 2.5 ? py - 0.12 : lerp(py - 0.12, ground, smooth(hw + 2.5, hw + 18, d));
    // đèo: sát đường xẻ taluy / đổ dốc xuống vực, ra xa là sườn núi chung
    //   (mức núi: sát đường theo vùng của điểm đường, ra xa theo massifFar(x))
    const mf = d > hw + 36 || p.mt ? massifFar(x) : null, mt = p.mt || (mf && mf[0]);
    const wM = mt ? lerp(p.stub || !p.mt ? 0 : massifW(bm), mf ? mf[1] : 0, smooth(hw + 36, hw + 220, d)) : 0;
    if (wM > 0) {
      const hm = d < hw + 3 ? py - 0.12 : lerp(py - 0.12, massifH(mt, x, z), smooth(hw + 5, hw + 36, d));
      h = lerp(h, hm, wM);
    }
    const cw = p.stub ? 0 : coastW(bm);
    if (cw > 0 && (x - p.x) * -p.dir[1] + (z - p.z) * p.dir[0] < 0) h = lerp(h, beachH(p, d, x, z), cw);   // bên trái: bãi cát -> biển
    for (const rv of rivers) {                                       // lòng sông + bãi bồi (ngay dưới cầu cũng đào)
      const q = rv.at(x, z);
      if (!q) continue;
      const own = !p.stub && p.s > rv.s0 - 30 && p.s < rv.s1 + 30;
      const hr = lerp(h, rv.shape(q, h), own ? 1 : smooth(hw + 8, hw + 50, d));   // đường khác chạy gần sông: giữ mặt đất sát đường
      h = hr;                                                        // (sông có hầm cũng đắp bờ cao hơn mặt nước: chỗ đất trũng không bị nước tràn thành vũng)
    }
    const pf = places.length ? placeFlat(x, z) : null;
    return pf ? lerp(pf.y - 0.1, h, pf.k) : h;
  }
  // Mặt cắt bờ biển (bên trái đường): mép đường -> bãi cát dốc thoải (~25 m, mép bờ lượn sóng) -> đáy biển sâu dần
  const shoreAt = (hw, x, z) => hw + 33 + N.fbm(x / 140 + 3, z / 140 + 8, 2) * 6;   // khoảng cách từ tim đường tới mép nước
  function beachH(p, d, x, z) {
    const hw = p.halfW, sh = shoreAt(hw, x, z);
    if (d < hw + 3) return p.y - 0.12;
    if (d < sh - 5) return lerp(p.y - 0.6, SEA + 0.4, smooth(hw + 3, sh - 5, d));
    return Math.max(SEA - 6, SEA + 0.4 - (d - (sh - 5)) * 0.12);
  }
  function isWater(x, z) {
    const p = nearestAny(x, z, 900);
    if (!p || Math.hypot(p.x - x, p.z - z) < p.halfW + 3) return false;   // trên đường / lề / cầu: không bao giờ là nước
    for (const rv of rivers) if (rv.at(x, z) && heightFrom(p, x, z) < rv.level - 0.05) return true;
    if (p.stub || !coastW(p.bm)) return false;
    return heightFrom(p, x, z) < SEA - 0.05;
  }

  // ---------- Vẽ đường (từng khúc 200 m) ----------
  const roadMats = {}, shoulderMats = {};
  let mud = null;                                           // đường đất sình lầy (mud.js): dựng ảnh khi gặp khúc đường đất đầu tiên
  const mudRoad = () => (mud = mud || createMudRoad());
  const roadMat = (k) => k === "dirt" ? mudRoad().material : (roadMats[k] = roadMats[k] || new THREE.MeshStandardMaterial({ map: roadTex(k), roughness: 0.92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const shoulderMat = (c) => (shoulderMats[c] = shoulderMats[c] || new THREE.MeshStandardMaterial({ color: c, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const pieces = new Map();                                 // chỉ số bắt đầu -> group
  function buildPiece(i0, i1) {
    const g = new THREE.Group();
    // tách theo loại mặt đường (đoạn chuyển tiếp đổi loại giữa chừng)
    let a = i0;
    while (a < i1) {
      let b = a + 1;
      while (b < i1 && samples[b].type === samples[a].type) b++;
      const type = samples[a].type, T = ROAD_TYPES[type];
      const strip = (w0f, w1f, dy, mat, vScale) => {
        const P = [], UV = [], I = [];
        for (let i = a; i <= b; i++) {
          const p = samples[i], [dx, dz] = p.dir, nx = -dz, nz = dx;
          const w0 = w0f(p), w1 = w1f(p);
          P.push(p.x + nx * w0, p.y + dy, p.z + nz * w0, p.x + nx * w1, p.y + dy, p.z + nz * w1);
          UV.push(0, p.s / vScale, 1, p.s / vScale);
          if (i > a) { const k = (i - a) * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
        geo.setIndex(I); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m);
      };
      if (type === "dirt") g.add(mudRoad().ribbon(samples, a, b));   // đường bùn: rãnh lún, gờ, vũng nước là gồ ghề thật; mép lẫn cỏ (không có lề)
      else {
        strip((p) => p.halfW, (p) => -p.halfW, 0.1, roadMat(type), type === "highway" ? 18 : 14);
        strip((p) => p.halfW + 2.4, (p) => p.halfW, 0.05, shoulderMat(T.shoulder), 10);
        strip((p) => -p.halfW, (p) => -p.halfW - 2.4, 0.05, shoulderMat(T.shoulder), 10);
      }
      // đường lớn: hộ lan tôn sóng 2 bên
      // (ngắt hộ lan ở chỗ giao lộ để xe rẽ được vào đường phụ)
      const gap = (q) => q.bridge || q.tun || rivers.some((rv) => rv.tunnel && q.s > rv.b0 && q.s < rv.b1) || junctions.some((j) => Math.abs(j.s - q.s) < j.halfW + 20);   // (cầu, hầm có lan can / vách riêng)
      // (ngắt hộ lan / đèn đường / cọc mép phía bên phải ở trước sân trạm để xe chạy thẳng vào sân)
      const yardGap = (q) => places.some((pl) => Math.abs(pl.s - q.s) < YARD_ALONG / 2 + 4);
      if (type === "highway") [1, -1].forEach((sd) => {
        const runs = [[]];
        for (let i = a; i <= b; i += 2) {
          const p = samples[i];
          if (gap(p) || (sd > 0 && yardGap(p))) { if (runs[runs.length - 1].length) runs.push([]); continue; }
          runs[runs.length - 1].push(new THREE.Vector3(p.x - p.dir[1] * (p.halfW + 1.6) * sd, p.y + 0.75, p.z + p.dir[0] * (p.halfW + 1.6) * sd));
        }
        runs.forEach((pts) => { if (pts.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.12, 4), railMat)); });
        for (let i = a; i <= b; i += 3) { const p = samples[i]; if (gap(p) || (sd > 0 && yardGap(p))) continue; const post = new THREE.Mesh(postGeo, postMat); post.position.set(p.x - p.dir[1] * (p.halfW + 1.6) * sd, p.y + 0.4, p.z + p.dir[0] * (p.halfW + 1.6) * sd); g.add(post); }
      });
      // đèo: hộ lan tôn sóng phía bên vực (mặt đất cách mép đường ~16 m thấp hơn mặt đường > 3 m), là vật cản cứng
      if (type !== "highway" && [samples[a], samples[b]].some((q) => massifW(q.bm) > 0.3)) [1, -1].forEach((sd) => {
        const runs = [[]];
        for (let i = a; i <= b; i += 2) {
          const p = samples[i], rx = -p.dir[1] * sd, rz = p.dir[0] * sd;
          const drop = p.y - heightFrom(p, p.x + rx * (p.halfW + 16), p.z + rz * (p.halfW + 16));
          if (gap(p) || (sd > 0 && yardGap(p)) || massifW(p.bm) < 0.3 || drop < 3) { if (runs[runs.length - 1].length) runs.push([]); continue; }
          const x = p.x + rx * (p.halfW + 2.3), z = p.z + rz * (p.halfW + 2.3);   // (mép ngoài lề: xe dài vào cua không quệt)
          runs[runs.length - 1].push(new THREE.Vector3(x, p.y + 0.75, z));
          const post = new THREE.Mesh(postGeo, postMat); post.position.set(x, p.y + 0.4, z); g.add(post);
          const key = `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
          if (!railKeys.has(`${i},${sd}`)) { railKeys.add(`${i},${sd}`); if (!solids.has(key)) solids.set(key, []); solids.get(key).push([x, z, 0.5, "rail"]); }
        }
        runs.forEach((pts) => { if (pts.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.12, 4), railMat)); });
      });
      // đèn đường (đường lớn): cột cong vươn ra đường, bóng đèn + vũng sáng trên mặt đường (sáng khi trời tối)
      if (type === "highway" && lampMat) for (let i = a; i <= b; i += 12) {
        const p = samples[i];
        if (gap(p)) continue;
        const sd = (Math.floor(p.s / 48) % 2) ? 1 : -1, rx = -p.dir[1] * sd, rz = p.dir[0] * sd, off = p.halfW + 2.4;
        if (sd > 0 && yardGap(p)) continue;
        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(lampPoleGeo, postMat); pole.position.y = 4; lamp.add(pole);
        const arm = new THREE.Mesh(lampArmGeo, postMat); arm.position.set(0, 7.9, -1.4); lamp.add(arm);
        const bulb = new THREE.Mesh(lampBulbGeo, lampMat); bulb.position.set(0, 7.75, -2.7); lamp.add(bulb);
        lamp.position.set(p.x + rx * off, p.y, p.z + rz * off);
        lamp.rotation.y = Math.atan2(rx, rz);                                           // cần đèn (-z của cột) chĩa vào giữa đường
        g.add(lamp);
        if (poolMat) { const pool = new THREE.Mesh(lampPoolGeo, poolMat); pool.rotation.x = -Math.PI / 2; pool.position.set(p.x + rx * (off - 2.7), p.y + 0.14, p.z + rz * (off - 2.7)); g.add(pool); }
      }
      // bờ biển (bên trái): mặt biển nhiều dải màu (xanh ngọc sát bờ -> xanh đậm ngoài khơi, sóng lấp lánh) + bọt sóng xô vào bờ
      //   + đồ trên bãi cát (dù, ghế, khăn), thuyền buồm ngoài khơi, hải đăng (1 cái mỗi đoạn biển)
      if ([samples[a], samples[b]].some((q) => BIOMES[q.bm.a].coast || BIOMES[q.bm.b].coast)) {
        const idx = []; for (let i = a; i < b; i += 2) idx.push(i); idx.push(b);   // luôn lấy điểm cuối: liền với khúc sau, không hở khe
        const shore = (p) => shoreAt(p.halfW, p.x + p.dir[1] * (p.halfW + 33), p.z - p.dir[0] * (p.halfW + 33));
        // lưới dải: mỗi điểm đường 1 hàng, cột = các khoảng cách ra biển (dày ở gần bờ)
        const grid = (cols, y, mat, colorOf, uvOf) => {
          const P = [], C = [], UV = [], I = [], n = cols.length;
          idx.forEach((i, r) => {
            const p = samples[i], nx = -p.dir[1], nz = p.dir[0], sh = shore(p);
            cols.forEach((cf) => {
              const w = cf(p, sh);
              P.push(p.x - nx * w, y, p.z - nz * w);
              if (colorOf) { const c = colorOf(w - sh); C.push(c.r, c.g, c.b); }
              if (uvOf) UV.push(w - sh, p.s);
            });
            if (r) for (let c = 0; c < n - 1; c++) { const q = r * n + c, o = q - n; I.push(o, q, o + 1, o + 1, q, q + 1); }
          });
          const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
          if (colorOf) geo.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
          if (uvOf) geo.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
          geo.setIndex(I); geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m);
        };
        const SEA_COLS = [(p) => p.halfW + 20, ...[-6, 0, 8, 20, 40, 70, 110, 170, 260, 400, 600, 900].map((d) => (p, sh) => sh + d), () => 1400];
        grid(SEA_COLS, SEA, sea.seaMat, sea.seaColor);
        // (dải bọt rộng lấn vào bờ: phần nằm dưới cát bị che, chỉ lộ ra đúng mép nước)
        grid([-10, -2, 4, 12, 28].map((d) => (p, sh) => sh + d), SEA + 0.04, sea.foamMat, null, true);
        // đồ vật: chỉ ở chỗ hẳn là biển (không ở đoạn chuyển tiếp), vị trí cố định theo chỉ số khúc đường
        let r0 = (a * 2654435761) >>> 0 || 7;
        const R = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
        const left = (p, d) => [p.x + p.dir[1] * d, p.z - p.dir[0] * d];
        for (let i = a; i < b; i += 11) {
          const p = samples[i];
          if (coastW(p.bm) < 0.9 || R() > 0.55) continue;
          const sh = shore(p), d = p.halfW + 9 + R() * Math.max(1, sh - p.halfW - 18), [x, z] = left(p, d), y = meshHeightAt(x, z);
          const u = umbrella(R); u.position.set(x, y, z); g.add(u);
          const yaw = Math.atan2(-p.dir[1], p.dir[0]) + Math.PI / 2;            // ghế quay mặt ra biển
          [-1, 1].forEach((k) => { if (R() < 0.75) { const c = chair([0xf8f9fa, 0x48cae4, 0xffd166][Math.floor(R() * 3)]); const [cx, cz] = left(p, d + 1.6); c.position.set(cx + p.dir[0] * k * 1.1, meshHeightAt(cx, cz), cz + p.dir[1] * k * 1.1); c.rotation.y = yaw + Math.PI; g.add(c); } });
          if (R() < 0.5) { const t = towel(R), [tx, tz] = left(p, d - 2); t.position.set(tx, meshHeightAt(tx, tz), tz); t.rotation.y = yaw; g.add(t); }
        }
        const pb = samples[Math.floor((a + b) / 2)];
        if (coastW(pb.bm) > 0.9 && pierMaker && R() < 0.35) {                    // cầu tàu gỗ chạy ra biển, có thuyền nan neo bên cạnh
          const pp = samples[Math.min(b - 1, a + Math.floor(R() * (b - a)))], [x, z] = left(pp, shore(pp) - 4), pr = pierMaker(R);
          pr.position.set(x, SEA, z); pr.rotation.y = Math.atan2(-pp.dir[1], pp.dir[0]) + Math.PI / 2;   // +x của cầu chỉ ra biển (bên trái đường)
          g.add(pr);
        }
        for (let nb = boatMaker ? 3 : 1; nb-- > 0;) if (coastW(pb.bm) > 0.9 && R() < 0.6) {
          const bt = (boatMaker || boat)(R), [x, z] = left(pb, shore(pb) + 60 + R() * 440);
          bt.position.set(x, SEA, z); bt.rotation.y = Math.atan2(-pb.dir[1], pb.dir[0]) + (R() < 0.5 ? 0 : Math.PI);
          const v = (R() - 0.5) * 1.2;
          bt.userData = { boat: true, y: SEA - 0.2, ph: R() * 7, vx: pb.dir[0] * v, vz: pb.dir[1] * v };
          g.add(bt); sea.boats.add(bt);
        }
        zones.forEach((zn) => {                                                 // hải đăng trên mỏm đá sát bờ, cách đầu đoạn biển ~900 m
          const sL = zn.from + 900;
          if (zn.key !== "coast" || sL < samples[a].s || sL >= samples[b].s) return;
          const p = at(sL), lh = lighthouse(lampMat), [x, z] = left(p, shore(p) + 16);
          lh.position.set(x, SEA - 0.6, z);
          g.add(lh);
        });
      }
      a = b;
    }
    group.add(g);
    pieces.set(i0, { g, i0, i1 });
  }
  const railKeys = new Set();                                // hộ lan đèo đã thêm vật cản (khúc đường dựng lại không thêm trùng)
  const railMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.4, metalness: 0.6 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.6, metalness: 0.4 });
  const postGeo = new THREE.BoxGeometry(0.12, 0.8, 0.12);
  const sea = createSeaside();
  group.add(sea.gulls);
  const lampPoleGeo = new THREE.CylinderGeometry(0.09, 0.14, 8, 8), lampArmGeo = new THREE.BoxGeometry(0.1, 0.1, 2.9);
  const lampBulbGeo = new THREE.BoxGeometry(0.5, 0.18, 0.9), lampPoolGeo = new THREE.CircleGeometry(5, 20);

  // ---------- Giao lộ: nền nhựa, đường phụ, vạch dừng, đèn giao thông, biển báo hướng đi, rào cuối đường phụ ----------
  const CYCLE = [["green", 8], ["yellow", 2], ["red", 7]], CYCLE_T = 17;
  // Đèn của giao lộ j lúc t (giây): cùng pha cho hướng đi tới và hướng ngược lại (đường chính)
  function lightState(j, t = performance.now() / 1000) {
    if (deadLights) return "flash";
    let x = (t + j.phase) % CYCLE_T;
    for (const [st, d] of CYCLE) { if (x < d) return st; x -= d; }
    return "red";
  }
  // Đèn của nhánh phụ: ngược pha đường chính (chính xanh / vàng -> phụ đỏ; chính đỏ 7s -> phụ xanh 5s rồi vàng 2s)
  function crossState(j, t = performance.now() / 1000) {
    if (deadLights) return "flash";
    const x = (t + j.phase) % CYCLE_T - 10;
    return x < 0 ? "red" : x < 5 ? "green" : "yellow";
  }
  const lampMats = () => ({
    red: new THREE.MeshStandardMaterial({ color: 0x3a0a0a, emissive: 0xff2222, emissiveIntensity: 0 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0x3a300a, emissive: 0xffc000, emissiveIntensity: 0 }),
    green: new THREE.MeshStandardMaterial({ color: 0x0a3a14, emissive: 0x22ff66, emissiveIntensity: 0 }),
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, metalness: 0.4 });
  // Cột đèn: cột đứng + cần dài `reach` vươn sang trái (+z) ra giữa làn + hộp 3 đèn (mặt đèn hướng về phía +x của cột)
  function trafficLight(mats, reach = 3) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.6, 8), darkMat); pole.position.y = 2.8; g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, reach + 0.2), darkMat); arm.position.set(0, 5.5, reach / 2); g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, 0.5), darkMat); head.position.set(0.05, 4.9, reach); g.add(head);
    ["red", "yellow", "green"].forEach((c, k) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), mats[c]); l.position.set(0.3, 5.32 - k * 0.42, reach); g.add(l); });
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  function signTex(kind) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g2 = c.getContext("2d");
    if (kind === "repair") {
      g2.fillStyle = "#1565c0"; g2.fillRect(0, 0, 128, 128); g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.strokeRect(6, 6, 116, 116);
      g2.font = "bold 80px Segoe UI Emoji, sans-serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText("🔧", 64, 68);
    } else if (kind === "rescue") {
      g2.fillStyle = "#c92a2a"; g2.fillRect(0, 0, 128, 128); g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.strokeRect(6, 6, 116, 116);
      g2.font = "bold 80px Segoe UI Emoji, sans-serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText("🚨", 64, 68);
    } else if (kind === "fuel") {
      g2.fillStyle = "#1565c0"; g2.fillRect(0, 0, 128, 128); g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.strokeRect(6, 6, 116, 116);
      g2.fillStyle = "#fff"; g2.fillRect(34, 30, 40, 70); g2.fillRect(28, 96, 52, 8); g2.fillStyle = "#1565c0"; g2.fillRect(40, 38, 28, 20);
      g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.beginPath(); g2.moveTo(74, 44); g2.lineTo(92, 56); g2.lineTo(92, 86); g2.stroke();
    } else if (kind === "end") { for (let i = 0; i < 8; i++) { g2.fillStyle = i % 2 ? "#ffffff" : "#d62828"; g2.beginPath(); g2.moveTo(i * 32 - 64, 128); g2.lineTo(i * 32, 0); g2.lineTo(i * 32 + 16, 0); g2.lineTo(i * 32 - 48, 128); g2.fill(); } }
    else {
      g2.fillStyle = "#1565c0"; g2.fillRect(0, 0, 128, 128); g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.strokeRect(6, 6, 116, 116);
      g2.fillStyle = "#fff"; g2.save(); g2.translate(64, 64); g2.rotate({ straight: 0, left: -Math.PI / 2, right: Math.PI / 2 }[kind]);
      g2.beginPath(); g2.moveTo(0, -46); g2.lineTo(30, -12); g2.lineTo(12, -12); g2.lineTo(12, 44); g2.lineTo(-12, 44); g2.lineTo(-12, -12); g2.lineTo(-30, -12); g2.closePath(); g2.fill(); g2.restore();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const signMats = {};
  const signMat = (k) => (signMats[k] = signMats[k] || new THREE.MeshStandardMaterial({ map: signTex(k), roughness: 0.5 }));
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf1f3f5, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const plazaMats = {};
  const PLAZA = { road: 0x55595f, highway: 0x4a4e54, small: 0x6a6a66, dirt: 0x76644f, desert: 0x6b6158 };
  function buildJunction(j) {
    const g = new THREE.Group(), hw = j.halfW, T = ROAD_TYPES[j.type];
    plazaMats[j.type] = plazaMats[j.type] || new THREE.MeshStandardMaterial({ color: PLAZA[j.type], roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5 });
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(hw + 6, 32), plazaMats[j.type]);
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(j.x, j.y + 0.09, j.z); plaza.receiveShadow = true; g.add(plaza);
    // đường phụ
    (j.stubs || []).forEach((list) => {
      const strip = (w0, w1, dy, mat, vs) => {
        const P = [], UV = [], I = [];
        list.forEach((q, i) => { const nx = -q.dir[1], nz = q.dir[0]; P.push(q.x + nx * w0, q.y + dy, q.z + nz * w0, q.x + nx * w1, q.y + dy, q.z + nz * w1); UV.push(0, q.along / vs, 1, q.along / vs); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
        const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2)); geo.setIndex(I); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m);
      };
      strip(hw, -hw, 0.095, roadMat(j.type), 14);
      strip(hw + 2.4, hw, 0.05, shoulderMat(T.shoulder), 10);
      strip(-hw, -hw - 2.4, 0.05, shoulderMat(T.shoulder), 10);
      // rào chắn sọc đỏ trắng cuối đường phụ
      const e = list[list.length - 1], bar = new THREE.Group();
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, hw * 2), signMat("end")); board.position.y = 0.9; bar.add(board);
      [-1, 1].forEach((sd) => { const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.2, 0.15), darkMat); post.position.set(0, 0.6, sd * hw * 0.9); bar.add(post); });
      bar.position.set(e.x, e.y, e.z); bar.rotation.y = Math.atan2(-e.dir[1], e.dir[0]); g.add(bar);
    });
    // vạch dừng + cột đèn ở góc giao lộ cho mọi nhánh (ngã 4: 4 cột, ngã 3: 3 cột):
    //   2 hướng đường chính (xe đi tới + xe từ lối ra đi ngược lại) dùng j.lamps, các nhánh phụ dùng j.lampsX (ngược pha)
    j.lamps = lampMats(); j.lampsX = lampMats();
    const exitH = j.h0 + ({ straight: 0, left: Math.PI / 2, right: -Math.PI / 2 }[j.dir]);
    const H = { straight: j.h0, left: j.h0 + Math.PI / 2, right: j.h0 - Math.PI / 2 };
    // cột lùi ra ngoài góc đủ xa để không đứng trên khúc cua bán kính 16 m của đường chính
    const corner = Math.max(hw + 3, (16 * (Math.SQRT2 - 1) + hw + 3.5) / Math.SQRT2);
    [[j.h0, j.lamps], [exitH + Math.PI, j.lamps], ...j.arms.map((a) => [H[a] + Math.PI, j.lampsX])].forEach(([hh, mats]) => {
      const dx = Math.cos(hh), dz = -Math.sin(hh), rx = -dz, rz = dx;              // hướng xe chạy tới giao lộ, bên phải xe
      const sx = j.x - dx * j.stop + rx * hw / 2, sz = j.z - dz * j.stop + rz * hw / 2;   // giữa làn phải, tại vạch dừng
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.5, hw), lineMat);
      line.rotation.order = "YXZ"; line.rotation.set(-Math.PI / 2, hh, 0); line.position.set(sx, j.y + 0.13, sz); g.add(line);
      const tl = trafficLight(mats, corner - hw / 2);                              // hộp đèn treo trên giữa làn phải
      tl.position.set(j.x - dx * corner + rx * corner, j.y, j.z - dz * corner + rz * corner);
      tl.rotation.y = Math.atan2(-dz, dx) + Math.PI;                              // mặt đèn (+x của cột) quay về phía xe tới
      g.add(tl);
    });
    // biển báo hướng đi trước giao lộ 120 m, bên phải đường chính
    const sp = at(j.s - 120), sdx = sp.dir[0], sdz = sp.dir[1];
    const sign = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), darkMat); post.position.y = 1.3; sign.add(post);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 1.3), [signMat(j.dir), darkMat, darkMat, darkMat, darkMat, darkMat]); plate.position.y = 2.9; sign.add(plate);
    sign.position.set(sp.x - sdz * (sp.halfW + 2.5), sp.y, sp.z + sdx * (sp.halfW + 2.5));
    sign.rotation.y = Math.atan2(-sdz, sdx) + Math.PI;                            // mặt biển (+x) quay về phía xe tới
    sign.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.add(sign);
    group.add(g);
    j.built = g;
  }
  const apronMat = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  function buildPlaceAt(pl) {
    const g = new THREE.Group();
    // sân bê tông trước trạm: từ mép đường vào tới sau cửa hàng, dài YARD_ALONG m dọc đường
    const depth = YARD_DEPTH, apron = new THREE.Mesh(new THREE.PlaneGeometry(YARD_ALONG, depth), apronMat);
    apron.rotation.order = "YXZ"; apron.rotation.set(-Math.PI / 2, Math.atan2(-pl.dir[1], pl.dir[0]), 0);
    const rx = -pl.dir[1], rz = pl.dir[0], mid = pl.halfW + depth / 2 - 0.5;
    apron.position.set(pl.x + rx * mid, pl.y + 0.07, pl.z + rz * mid); apron.receiveShadow = true; apron.name = "sân trạm";
    g.add(apron);
    // mẫu nhà (do trang truyền vào: cây xăng có sẵn trong thư viện nhà)
    const model = buildPlace ? buildPlace(pl) : null;
    if (model) {
      model.position.set(pl.ox, pl.y + 0.02, pl.oz);
      model.rotation.y = pl.yaw;
      g.add(model);
      pl.model = model;
      // vật cản cứng của mẫu nhà (hình chữ nhật [x, z, rộng, sâu] -> chuỗi vòng tròn) cho xe va chạm
      const c = Math.cos(pl.yaw), sn = Math.sin(pl.yaw);
      (model.userData.obstacles || []).forEach(([cx, cz, w, d]) => {
        const r = Math.min(w, d) / 2, n = Math.max(1, Math.ceil(Math.max(w, d) / (2 * r)));
        for (let k = 0; k < n; k++) {
          const t = n === 1 ? 0 : (k / (n - 1) - 0.5) * (Math.max(w, d) - 2 * r);
          const lx = cx + (w > d ? t : 0), lz = cz + (w > d ? 0 : t);
          const wx = pl.ox + lx * c + lz * sn, wz = pl.oz - lx * sn + lz * c;
          const key = `${Math.floor(wx / 20)},${Math.floor(wz / 20)}`;
          if (!solids.has(key)) solids.set(key, []);
          solids.get(key).push([wx, wz, r, "place" + pl.i]);
          pl.solidKeys.push(key);
        }
      });
    }
    // biển báo trạm xăng trước 300 m
    const sp = at(pl.s - 300), sdx = sp.dir[0], sdz = sp.dir[1];
    const sign = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), darkMat); post.position.y = 1.3; sign.add(post);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 1.3), [signMat(pl.kind === "gas" ? "fuel" : pl.kind), darkMat, darkMat, darkMat, darkMat, darkMat]); plate.position.y = 2.9; sign.add(plate);
    sign.position.set(sp.x - sdz * (sp.halfW + 2.5), sp.y, sp.z + sdx * (sp.halfW + 2.5));
    sign.rotation.y = Math.atan2(-sdz, sdx) + Math.PI;
    g.add(sign);
    g.traverse((o) => { if (o.isMesh) o.castShadow = o.castShadow || false; });
    group.add(g);
    pl.built = g;
  }
  function updatePlaces(sNow, dt, t) {
    for (const pl of places) {
      const near = pl.s > sNow - 1500 && pl.s < sNow + 2200;
      if (near && !pl.built) buildPlaceAt(pl);
      if (!near && pl.built) {
        group.remove(pl.built); pl.built = null; pl.model = null;
        pl.solidKeys.forEach((k) => { const l = solids.get(k); if (l) solids.set(k, l.filter((o) => o[3] !== "place" + pl.i)); });
        pl.solidKeys = [];
      }
      if (pl.model && pl.model.userData.update) pl.model.userData.update(dt, t);
    }
  }
  function updateJunctions(sNow, t) {
    for (const j of junctions) {
      const near = j.s > sNow - 1800 && j.s < sNow + 2500;
      if (near && !j.built) buildJunction(j);
      if (!near && j.built) { group.remove(j.built); j.built.traverse((o) => o.geometry && o.geometry.dispose()); j.built = null; }
      if (j.built) {
        const st = lightState(j, t), sx = crossState(j, t);
        const fl = (t + j.phase) % 1.2 < 0.6 ? 2.2 : 0;                                   // đèn hỏng: vàng nhấp nháy
        ["red", "yellow", "green"].forEach((c) => { j.lamps[c].emissiveIntensity = st === c ? 2.2 : st === "flash" && c === "yellow" ? fl : 0; j.lampsX[c].emissiveIntensity = sx === c ? 2.2 : sx === "flash" && c === "yellow" ? fl : 0; });
      }
    }
  }
  // Vị trí so với đường (chính hoặc nhánh phụ): như project(); trên nhánh phụ thì có stub = true, along = khoảng cách từ tâm giao lộ
  function roadAt(x, z) {
    const p = project(x, z, 300), q = stubs.length ? nearestStub(x, z, 60) : null;
    if (q && q.along > q.halfW + 2) {                       // trong lòng giao lộ thì vẫn tính là đường chính
      const d = Math.hypot(q.x - x, q.z - z);
      if (!p || d < p.d) return { d, off: 0, s: q.s, y: q.y, dir: q.dir, halfW: q.halfW, type: q.type, bm: q.bm, stub: true, j: q.j, along: q.along };
    }
    return p;
  }

  // ---------- Ô mặt đất ----------
  const tiles = new Map();                                   // "i,j" -> { mesh, inst[], solidKeys }
  const solids = new Map();                                  // ô 20m -> [[x, z, r]]
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
  if (groundDetail) addGroundDetail(groundMat);
  const vegMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const protoGeo = {};
  const vegGeos = new Set(veg ? Object.values(veg).flatMap((V) => [...V.near, ...(V.far || [])].map((p) => p.geo)) : []);   // lưới dùng chung: không xoá khi bỏ ô
  const C = (h) => new THREE.Color(h);
  const tintC = (t) => (Array.isArray(t) ? new THREE.Color(t[0], t[1], t[2]) : C(t));   // màu ngả theo vùng: số hex hoặc hệ số [r, g, b]
  const cCanA = C(0xa65a3a), cCanB = C(0xc98a5a), cCanC = C(0xe2c39a);   // đá hẻm: đỏ gạch, cam, kem
  const cRock = C(0x8a8580), cSnow = C(0xf4f6f8), cSand = C(0xead7a4), cWetSand = C(0xc2a878), cSeaBed = C(0xb89f6c), cRiverBed = C(0x6f6a4a), tmp = new THREE.Color();
  const cGully = C(0x2f6a28), cSunny = C(0x9cc64e);              // đèo: khe rãnh cỏ sẫm, mỏm núi cỏ sáng
  function buildTile(ti, tj) {
    const x0 = ti * tile, z0 = tj * tile, n = res + 1, cell = tile / res;
    // Các điểm đường quanh ô (lọc trước, cách 4 điểm lấy 1) -> tìm điểm gần nhất nhanh, không phải dò rộng
    const PAD = 900, cand = [], inBox = (q) => q.x > x0 - PAD && q.x < x0 + tile + PAD && q.z > z0 - PAD && q.z < z0 + tile + PAD;
    for (let i = 0; i < samples.length; i += 4) if (inBox(samples[i])) cand.push(i);
    if (!cand.length) cand.push(samples.length - 1);
    const sCand = stubs.filter((q, k) => k % 2 === 0 && inBox(q)).concat(xpts.filter(inBox));
    const near = (x, z) => {
      let best = Infinity, bi = cand[0];
      for (const i of cand) { const q = samples[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; bi = i; } }
      for (let i = Math.max(0, bi - 3); i <= Math.min(samples.length - 1, bi + 3); i++) { const q = samples[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; bi = i; } }
      let bq = samples[bi];
      for (const q of sCand) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; bq = q; } }
      return bq;
    };
    // độ cao trên lưới có viền 1 ô (để tính pháp tuyến liền mạch giữa các ô)
    const W = n + 2, H = new Float32Array(W * W);
    const NI = new Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = x0 + (i - 1) * cell, z = z0 + (j - 1) * cell, k = near(x, z); NI[j * W + i] = k; H[j * W + i] = heightFrom(k, x, z); }
    const pos = new Float32Array(n * n * 3), nrm = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = [];
    // đường dẫn xuống hầm + miệng hầm: bỏ tam giác mặt đất phủ lên lòng đường (mặt đất ở đó giữ độ cao cũ);
    //   tường chữ U, sàn, nắp che của mẫu hầm (overpass.js) lấp chỗ khoét
    const hole = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const p = NI[(j + 1) * W + i + 1];
      if ((p.cut || p.mouth) && Math.hypot(p.x - x0 - i * cell, p.z - z0 - j * cell) < p.halfW + 5) hole[j * n + i] = 1;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = j * n + i, x = x0 + i * cell, z = z0 + j * cell, y = H[(j + 1) * W + i + 1];
      pos.set([x, y, z], v * 3);
      const gx = H[(j + 1) * W + i + 2] - H[(j + 1) * W + i], gz = H[(j + 2) * W + i + 1] - H[j * W + i + 1];
      const l = Math.hypot(gx, 2 * cell, gz);
      nrm.set([-gx / l, 2 * cell / l, -gz / l], v * 3);
      // màu: theo vùng (pha 2 vùng ở đoạn chuyển tiếp), đá ở chỗ dốc, tuyết trên cao
      const p = NI[(j + 1) * W + i + 1], bm = p.bm;
      const ga = BIOMES[bm.a].ground, gb = BIOMES[bm.b].ground, vv = N.fbm(x / 60, z / 60, 2);
      tmp.copy(C(ga[0])).lerp(C(ga[1]), smooth(-0.3, 0.4, vv)).lerp(C(ga[2]), smooth(0.35, 0.6, vv) * 0.5);
      const tb = C(gb[0]).lerp(C(gb[1]), smooth(-0.3, 0.4, vv)).lerp(C(gb[2]), smooth(0.35, 0.6, vv) * 0.5);
      tmp.lerp(tb, bm.t);
      const slope = 1 - 2 * cell / l, rel = y - p.y;
      // đèo: sườn núi xanh mướt tới tận cao (đá chỉ ở vách dựng đứng / đỉnh rất cao), khe rãnh cỏ sẫm, mỏm núi cỏ sáng nắng
      const mf = massifFar(x), wMc = Math.max(p.mt ? massifW(bm) : 0, mf ? mf[1] : 0);
      if (wMc > 0) {
        const gl = gully(x, z);
        tmp.lerp(cGully, wMc * smooth(0.5, 0.3, gl) * 0.7).lerp(cSunny, wMc * smooth(0.6, 0.8, gl) * 0.45);
      }
      tmp.lerp(cRock, Math.max(smooth(0.25 + 0.1 * wMc, 0.5 + 0.15 * wMc, slope), smooth(60 + 110 * wMc, 110 + 150 * wMc, rel)));
      const cyc = p.stub ? 0 : canyonW(bm);
      if (cyc > 0 && rel > 1.5) {                                                    // vách hẻm: vân tầng đỏ / cam / kem theo độ cao
        const band = Math.sin(y * 0.55 + vv * 2.5) * 0.5 + 0.5, band2 = Math.sin(y * 0.17 + 1.3) * 0.5 + 0.5, kk = cyc * smooth(1.5, 6, rel);
        tmp.lerp(cCanA, kk).lerp(cCanB, kk * band * 0.55).lerp(cCanC, kk * smooth(0.7, 0.95, band2) * 0.6);
      }
      tmp.lerp(cSnow, smooth(215, 245, y + vv * 15));                               // tuyết chỉ trên đỉnh núi cao phía xa
      const cw = p.stub ? 0 : coastW(bm);
      if (cw > 0 && (x - p.x) * -p.dir[1] + (z - p.z) * p.dir[0] < 0) {          // bờ biển: bãi cát, đáy biển sẫm hơn
        tmp.lerp(cSand, cw * smooth(p.y - 0.3, p.y - 1.2, y));
        tmp.lerp(cWetSand, cw * smooth(SEA + 1.0, SEA + 0.2, y));                       // cát ướt sát mép nước
        tmp.lerp(cSeaBed, cw * smooth(SEA + 0.2, SEA - 1.5, y));
      }
      for (const rv of rivers) {                                                  // bờ sông: đất bùn ướt, đáy sông sẫm
        if (y > rv.level + 2.5) continue;
        const q = rv.at(x, z);
        if (!q || q.dc > q.hw + 30) continue;                                     // (chỗ trũng xa bờ không có nước: giữ màu đất thường)
        tmp.lerp(cWetSand, smooth(rv.level + 2.2, rv.level + 0.4, y));
        tmp.lerp(cRiverBed, smooth(rv.level, rv.level - 2, y));
      }
      col.set([tmp.r, tmp.g, tmp.b], v * 3);
      if (i < res && j < res) { const a = v, b = v + 1, c = v + n, d = v + n + 1; if (!hole[a] && !hole[b] && !hole[c]) idx.push(a, c, b); if (!hole[b] && !hole[c] && !hole[d]) idx.push(b, c, d); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, groundMat);
    mesh.receiveShadow = true; mesh.name = "mặt đất";
    const g = new THREE.Group();
    g.add(mesh);
    // Mặt nước sông: lưới phẳng ở mực nước, chỉ lấy các ô lưới nằm trong lòng sông (bờ đất cao hơn che mép nước)
    for (const rv of rivers) {
      const Q = [];
      let any = false;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = rv.at(x0 + i * cell, z0 + j * cell); Q.push(q); if (q && q.dc < q.hw + 12) any = true; }
      if (!any) continue;
      const P = [], CC = [], I = [], wc = new THREE.Color();
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const q = Q[j * n + i];
        P.push(x0 + i * cell, rv.level, z0 + j * cell);
        if (q) rv.color(q, wc); else wc.set(0x5fae9c);
        CC.push(wc.r, wc.g, wc.b);
        if (i < res && j < res) {
          const v = j * n + i, k = [v, v + 1, v + n, v + n + 1];
          if (k.some((t) => Q[t] && Q[t].dc < Q[t].hw + 12)) I.push(v, v + n, v + 1, v + 1, v + n, v + n + 1);
        }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      wg.setAttribute("color", new THREE.Float32BufferAttribute(CC, 3));
      wg.setIndex(I); wg.computeVertexNormals();
      const wm = new THREE.Mesh(wg, sea.seaMat); wm.receiveShadow = true;
      g.add(wm);
    }
    // Cây cối, đá, xương rồng... theo vùng
    let r0 = (ti * 73856093 ^ tj * 19349663 ^ seed) >>> 0 || 1;
    const R = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
    const buckets = {}, solidKeys = [];
    const VSTEP = 10;
    for (let a = 0; a < tile; a += VSTEP) for (let b = 0; b < tile; b += VSTEP) {
      const x = x0 + a + R() * VSTEP, z = z0 + b + R() * VSTEP;
      const k = near(x, z);
      const p = k, d = Math.hypot(p.x - x, p.z - z);
      if (d < p.halfW + 7) continue;
      const pf = places.length ? placeFlat(x, z) : null;
      if (pf && pf.k < 0.6) continue;                                               // không mọc cây / đá trong sân trạm
      const bm = p.bm, B = BIOMES[R() < bm.t ? bm.b : bm.a];
      const dens = B.trees * smooth(p.halfW + 7, p.halfW + 30, d) * (0.5 + N.fbm(x / 150 + 9, z / 150 + 4, 2) + 0.5);
      if (R() > dens && !(R() < 0.04 && B.mix.flower)) continue;
      const tot = Object.values(B.mix).reduce((s2, v) => s2 + v, 0);
      let pick = R() * tot, type = "bush";
      for (const [t2, w] of Object.entries(B.mix)) { if ((pick -= w) < 0) { type = t2; break; } }
      const y = heightFrom(k, x, z), sc = 0.75 + R() * 0.7;
      if (y - p.y > 120) continue;                                                  // không mọc trên đỉnh núi tuyết
      if (canyonW(bm) > 0.3 && y - p.y > 3 && y - p.y < 40 && type !== "pillar") continue;   // vách hẻm dựng đứng: không mọc cây
      if (type === "pillar" && (d - p.halfW < 14 || (canyonW(bm) > 0.3 && y - p.y > 3))) continue;   // cột đá: không sát mép đường, không cắm giữa vách
      if (y < SEA + 0.6 && coastW(p.bm) > 0) continue;                              // không mọc dưới biển / sát mép nước
      if (rivers.some((rv) => y < rv.level + 1.2 && rv.at(x, z))) continue;          // không mọc trong lòng sông / sát mép sông
      (buckets[type] = buckets[type] || []).push([x, y - 0.05, z, sc, R() * Math.PI * 2, d - p.halfW, B.tint || 0]);
      const rr = (SOLID[type] ?? 0) * sc;
      if (rr > 0.3) { const key = `${Math.floor(x / 20)},${Math.floor(z / 20)}`; if (!solids.has(key)) solids.set(key, []); solids.get(key).push([x, z, rr]); solidKeys.push(key); }
    }
    // mép đường mọi vùng (đường nhựa): đá vụn + cỏ / bụi khô lấn ra sát lề -> mép đường không thẳng tắp sạch trơn
    for (let si = 0; si < samples.length; si += 2) {
      const p = samples[si];
      if (p.type === "dirt" || p.stub || p.bridge || p.tun || p.cut || (p.mt && massifW(p.bm) > 0.5) || p.x < x0 || p.x >= x0 + tile || p.z < z0 || p.z >= z0 + tile) continue;
      const B = BIOMES[p.bm.t < 0.5 ? p.bm.a : p.bm.b], dry = B.dunes || B.canyon || B === BIOMES.dead || B === BIOMES.ruins;
      for (let k = 0; k < 4; k++) {
        const sd = R() < 0.5 ? 1 : -1;
        if (B.coast && sd < 0) continue;                                            // (bờ biển: bên trái là bãi cát)
        const d = p.halfW + 2.2 + R() * R() * 6, along = (R() - 0.5) * 8;
        const x = p.x - p.dir[1] * d * sd + p.dir[0] * along, z = p.z + p.dir[0] * d * sd + p.dir[1] * along;
        const pf = places.length ? placeFlat(x, z) : null;
        if (pf && pf.k < 0.6) continue;
        if (junctions.some((j) => Math.abs(j.s - p.s) < j.halfW + 20)) continue;
        const y = heightFrom(p, x, z);
        if (rivers.some((rv) => y < rv.level + 1.2 && rv.at(x, z))) continue;
        const type = R() < (dry ? 0.6 : 0.35) ? "pebble" : dry ? "deadbush" : "tallgrass";
        (buckets[type] = buckets[type] || []).push([x, y - 0.03, z, 0.7 + R() * 0.7, R() * Math.PI * 2, d - p.halfW, B.tint || 0]);
      }
    }
    // đường đất, đường đèo: cỏ cao, bụi rậm mọc sát mép đường 2 bên
    for (const p of samples) {
      if ((p.type !== "dirt" && !(p.mt && massifW(p.bm) > 0.5)) || p.x < x0 || p.x >= x0 + tile || p.z < z0 || p.z >= z0 + tile || p.bridge || p.tun || p.cut) continue;
      for (let k = 0; k < 12; k++) {
        const e0 = p.type === "dirt" ? 0.9 : 2.9, sd = R() < 0.5 ? 1 : -1, d = p.halfW + e0 + R() * R() * 10, along = (R() - 0.5) * 4;   // (đường nhựa: ngoài lề)
        const x = p.x - p.dir[1] * d * sd + p.dir[0] * along, z = p.z + p.dir[0] * d * sd + p.dir[1] * along;
        const pf = places.length ? placeFlat(x, z) : null;
        if (pf && pf.k < 0.6) continue;
        const y = heightFrom(p, x, z);
        if (rivers.some((rv) => y < rv.level + 1.2 && rv.at(x, z))) continue;
        const type = d < p.halfW + e0 + 2.5 || R() < 0.65 ? "tallgrass" : "bush";              // (sát mép chỉ có cỏ, bụi ở xa hơn)
        (buckets[type] = buckets[type] || []).push([x, y - 0.05, z, 0.8 + R() * 0.8, R() * Math.PI * 2, 0]);
      }
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), white = new THREE.Color(1, 1, 1), fl = new THREE.Color();
    const FLOWER = [0xff4d6d, 0xffd166, 0xffffff, 0xb388ff, 0xff9f1c];
    Object.entries(buckets).forEach(([type, list]) => {
      const V = veg && veg[type];
      if (V) {                                                                      // lưới thay thế: cây thật gần đường, tấm ảnh ở xa
        const nearL = V.far ? list.filter((e) => e[5] < (V.nearD ?? 80)) : list, farL = V.far ? list.filter((e) => e[5] >= (V.nearD ?? 80)) : [];
        for (const [L, parts] of [[nearL, V.near], [farL, V.far || []]]) {
          if (!L.length) continue;
          for (const pt of parts) {
            const im = new THREE.InstancedMesh(pt.geo, pt.mat, L.length); im.name = "cây " + type + (L === nearL ? " gần" : " xa");
            L.forEach(([x, y, z, s2, ry, , tn], i) => {
              const k = s2 * (V.scale ?? 1);
              q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry);
              im.setMatrixAt(i, m4.compose(pv.set(x, y - (V.sink ?? 0), z), q, sv.set(k, k * (V.squash ?? 1), k)));
              if (V.tint !== false) { white.setScalar(0.85 + ((i * 37) % 30) / 100); if (tn) white.multiply(tintC(tn)); im.setColorAt(i, white); }   // (tn: màu ngả theo vùng, vd thung lũng tím)
            });
            im.castShadow = !!pt.cast; im.receiveShadow = pt.receive ?? true;
            if (pt.depth) im.customDepthMaterial = pt.depth;
            im.computeBoundingSphere();
            g.add(im);
          }
        }
        return;
      }
      protoGeo[type] = protoGeo[type] || ALL_PROTOS[type]();
      const im = new THREE.InstancedMesh(protoGeo[type], vegMat, list.length); im.name = "cây " + type;
      list.forEach(([x, y, z, s2, ry, , tn], i) => {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry);
        m4.compose(pv.set(x, y, z), q, sv.set(s2, s2 * (type === "rock" ? 0.7 : 1), s2));
        im.setMatrixAt(i, m4);
        if (type !== "flower") { white.setScalar(0.85 + ((i * 37) % 30) / 100); if (tn && type !== "rock" && type !== "pebble") white.multiply(tintC(tn)); }
        im.setColorAt(i, type === "flower" ? fl.set(FLOWER[i % FLOWER.length]) : white);
      });
      im.castShadow = !["flower", "reed", "tallgrass", "pebble"].includes(type);
      im.receiveShadow = true;
      im.computeBoundingSphere();
      g.add(im);
    });
    group.add(g);
    tiles.set(`${ti},${tj}`, { g, solidKeys });
  }
  function dropTile(key) {
    const t = tiles.get(key);
    group.remove(t.g);
    t.g.traverse((o) => { if (o.isMesh && o.geometry && !Object.values(protoGeo).includes(o.geometry) && !vegGeos.has(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
    // bỏ vật cản cứng của ô này
    const [ti, tj] = key.split(",").map(Number);
    t.solidKeys.forEach((k) => { const list = solids.get(k); if (list) solids.set(k, list.filter(([x, z, , tag]) => tag || Math.floor(x / tile) !== ti || Math.floor(z / tile) !== tj)); });
    tiles.delete(key);
  }

  // ---------- Cầu qua sông: dựng khi xe tới gần (mẫu cầu trong river.js) + lan can chắn xe 2 bên (vật cản cứng) ----------
  // vật cản cứng dọc 1 đường thẳng (lan can, vách hầm): từ a0 tới a1 dọc hướng (dx, dz), lệch off sang 2 bên
  function wallSolids(owner, tag, cx, cz, [dx, dz], a0, a1, off, r = 0.4) {
    for (let lx = a0; lx <= a1; lx += 1.5) [-1, 1].forEach((sd) => {
      const wx = cx + dx * lx - dz * off * sd, wz = cz + dz * lx + dx * off * sd, key = `${Math.floor(wx / 20)},${Math.floor(wz / 20)}`;
      if (!solids.has(key)) solids.set(key, []);
      solids.get(key).push([wx, wz, r, tag]);
      owner.solidKeys.push(key);
    });
  }
  function dropSolids(owner, tag) {
    owner.solidKeys.forEach((k) => { const l = solids.get(k); if (l) solids.set(k, l.filter((o) => o[3] !== tag)); });
    owner.solidKeys = [];
  }
  function buildTunnel(rv) {
    const [dx, dz] = rv.dir, bm = at(rv.sC).bm;
    // độ cao mặt đất thật quanh mỗi cổng hầm (nắp che, tường cổng bám theo): trung bình vài điểm trên nóc hầm sát cổng
    const surf = [-1, 1].map((k) => {
      const c = at(k < 0 ? rv.sP0 + 12 : rv.sP1 - 12), hs = [0, 1, -1].map((sd) => heightAt(c.x - c.dir[1] * (rv.halfW + 10) * sd, c.z + c.dir[0] * (rv.halfW + 10) * sd));
      return hs.reduce((a, b) => a + b, 0) / hs.length - rv.deckY;
    });
    const W2 = rv.halfW + 17, pt = (lx, sd) => [rv.x + dx * lx - dz * W2 * sd, rv.z + dz * lx + dx * W2 * sd];
    const t = tunnelModel({ len: rv.len, halfW: rv.halfW, surface: surf, ramp: rv.sP0 - rv.b0, groundColor: BIOMES[bm.a].ground[0],
      roadY: (lx) => at(rv.sC + lx).y - rv.deckY,
      surfaceAt: (lx) => (heightAt(...pt(lx, 1)) + heightAt(...pt(lx, -1))) / 2 - rv.deckY });
    t.position.set(rv.x, rv.deckY, rv.z); t.rotation.y = Math.atan2(-dz, dx);
    group.add(t);
    rv.built = t;
    wallSolids(rv, "river" + rv.i, rv.x, rv.z, rv.dir, -rv.len / 2 - 2, rv.len / 2 + 2, rv.halfW + 1.3);
    wallSolids(rv, "river" + rv.i, rv.x, rv.z, rv.dir, -rv.len / 2 - (rv.sP0 - rv.b0), -rv.len / 2 - 1, rv.halfW + 3.2);
    wallSolids(rv, "river" + rv.i, rv.x, rv.z, rv.dir, rv.len / 2 + 1, rv.len / 2 + (rv.b1 - rv.sP1), rv.halfW + 3.2);
  }
  function buildBridge(rv) {
    if (rv.tunnel) return buildTunnel(rv);
    const [dx, dz] = rv.dir, W2 = rv.halfW + 2.6;
    const depthAt = (lx) => rv.deckY - Math.min(heightAt(rv.x + dx * lx + dz * W2 * 0.5, rv.z + dz * lx - dx * W2 * 0.5), heightAt(rv.x + dx * lx - dz * W2 * 0.5, rv.z + dz * lx + dx * W2 * 0.5));
    const b = bridgeModel({ len: rv.len, halfW: rv.halfW, big: rv.big, depthAt, lampMat, name: rv.big ? "CẦU SÔNG LỚN · GRAND RIVER BRIDGE" : "CẦU · BRIDGE" });
    b.position.set(rv.x, rv.deckY, rv.z); b.rotation.y = Math.atan2(-dz, dx);
    group.add(b);
    rv.built = b;
    wallSolids(rv, "river" + rv.i, rv.x, rv.z, rv.dir, -rv.len / 2, rv.len / 2, W2 - 0.2);
  }
  function updateRivers(sNow) {
    for (const rv of rivers) {
      const near = rv.sC > sNow - 2500 && rv.sC < sNow + 3000;
      if (near && !rv.built) buildBridge(rv);
      if (!near && rv.built) {
        group.remove(rv.built); rv.built.traverse((o) => o.geometry && o.geometry.dispose()); rv.built = null;
        dropSolids(rv, "river" + rv.i);
      }
    }
  }
  // Cầu vượt: nhịp cầu + mặt đường ngang (+ lề), lan can / trụ cầu là vật cản cứng
  function buildOver(o) {
    const g = new THREE.Group(), [dx, dz] = o.dir, nx = -dz, nz = dx;
    const T = ROAD_TYPES.road;
    g.add(ribbon(o.pts, 4.5, -4.5, 0.1, roadMat("road"), 14));
    g.add(ribbon(o.pts, 6.9, 4.5, 0.05, shoulderMat(T.shoulder), 10));
    g.add(ribbon(o.pts, -4.5, -6.9, 0.05, shoulderMat(T.shoulder), 10));
    if (o.kind === "fly") {                                           // nhịp cầu dọc đường chính, trụ 2 bên đường ngang
      const d = deckModel({ halfW: o.halfW, span: o.span + 4, height: o.H, pierX: 13, lampMat });
      d.position.set(o.x, o.y, o.z); d.rotation.y = Math.atan2(-dz, dx);
      g.add(d);
      wallSolids(o, "over" + o.i, o.x, o.z, o.dir, -o.span - 4, o.span + 4, o.halfW + 2.4);
    } else {                                                          // nhịp cầu dọc đường ngang, trụ 2 bên đường chính
      const pierX = o.halfW + 4.5, d = deckModel({ halfW: 4.5, span: o.span, height: o.H, pierX, lampMat });
      d.position.set(o.x, o.y, o.z); d.rotation.y = Math.atan2(-nz, nx);
      g.add(d);
      [-1, 1].forEach((k) => [-1, 1].forEach((s) => {
        const wx = o.x + nx * k * pierX + dx * s * 2.5, wz = o.z + nz * k * pierX + dz * s * 2.5, key = `${Math.floor(wx / 20)},${Math.floor(wz / 20)}`;
        if (!solids.has(key)) solids.set(key, []);
        solids.get(key).push([wx, wz, 0.9, "over" + o.i]); o.solidKeys.push(key);
      }));
    }
    group.add(g);
    o.built = g;
  }
  function updateOvers(sNow) {
    for (const o of overs) {
      const near = o.sC > sNow - 2500 && o.sC < sNow + 3000;
      if (near && !o.built) buildOver(o);
      if (!near && o.built) { group.remove(o.built); o.built.traverse((m) => m.geometry && m.geometry.dispose()); o.built = null; dropSolids(o, "over" + o.i); }
    }
  }

  // ---------- Cập nhật theo vị trí xe ----------
  let lastS = 0, lastT = 0;
  function update(cx, cz, budgetMs = 8) {
    const t0 = performance.now();
    const p = project(cx, cz, 600);
    if (p) lastS = p.s;
    generate(lastS + 3500);
    updateJunctions(lastS, performance.now() / 1000);
    updatePlaces(lastS, 1 / 60, performance.now() / 1000);
    updateRivers(lastS);
    updateOvers(lastS);
    const now = performance.now() / 1000;
    sea.update(Math.min(0.1, now - (lastT || now)), now, { x: cx, y: p ? p.y : hy, z: cz }, coastW(biomeAt(lastS)) > 0.5);   // sóng, thuyền, hải âu
    lastT = now;
    // vẽ các khúc đường trong tầm
    // (khúc đã xoá vì ở xa phía sau được đưa lại vào hàng chờ: xe quay lại / được kéo về trạm phía sau thì dựng lại)
    for (let k = 0; k < pieceQueue.length; k++) { const [i0, i1] = pieceQueue[k]; if (samples[i0].s < lastS + 2500 && samples[i1].s > lastS - 1800) { buildPiece(i0, i1); pieceQueue.splice(k--, 1); } }
    pieces.forEach((pc, k) => { if (samples[pc.i1].s < lastS - 1800) { group.remove(pc.g); pc.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.userData && o.userData.boat) sea.boats.delete(o); }); pieces.delete(k); pieceQueue.push([pc.i0, pc.i1]); } });
    // ô mặt đất: dựng ô gần nhất còn thiếu (trong ngân sách thời gian), xoá ô xa
    const ci = Math.floor(cx / tile), cj = Math.floor(cz / tile), rr = Math.ceil(radius / tile);
    const want = [];
    for (let i = ci - rr; i <= ci + rr; i++) for (let j = cj - rr; j <= cj + rr; j++) {
      const d = Math.hypot((i + 0.5) * tile - cx, (j + 0.5) * tile - cz);
      if (d < radius && !tiles.has(`${i},${j}`)) want.push([d, i, j]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, i, j] of want) { if (performance.now() - t0 > budgetMs && tiles.size > 4) break; buildTile(i, j); }
    tiles.forEach((t, k) => { const [i, j] = k.split(",").map(Number); if (Math.hypot((i + 0.5) * tile - cx, (j + 0.5) * tile - cz) > radius + tile * 1.2) dropTile(k); });
  }
  function solidsNear(x, z, r = 10) {
    const out = [];
    for (let a = Math.floor((x - r) / 20); a <= Math.floor((x + r) / 20); a++) for (let b = Math.floor((z - r) / 20); b <= Math.floor((z + r) / 20); b++) for (const o of solids.get(`${a},${b}`) || []) if (Math.hypot(o[0] - x, o[1] - z) < r + o[2]) out.push(o);
    return out;
  }
  generate(4000);
  const road = {
    samples, at, project, nearest: (x, z, r) => nearest(x, z, r),
    get length() { return samples[samples.length - 1].s; }, total,
    width: 9,                                               // (giá trị mặc định cho chỗ còn dùng bề rộng cố định)
  };
  return {
    group, road, zones, biomeAt, heightAt, solidsNear, update,
    isWater, sea: SEA, seaMat: sea.seaMat, vegMat, apronMat, rivers, riverAt, overs, tunnelAt,   // seaMat (biển + sông), vegMat (bụi, đá, cây khô), apronMat (sân trạm): nhuộm màu từ ngoài (tận thế)
    // vùng đèo tại (x, z): { w: mức núi 0..1, u: > 0 phía núi, < 0 phía thung lũng, h: độ cao mặt núi } hoặc null (sương mù thung lũng, nắng ấm)
    massifInfo(x, z) { const mf = massifFar(x); return mf ? { w: mf[1], u: mf[0].sg * (mf[0].z0 - z), h: massifH(mf[0], x, z) } : null; },
    // Trần hầm cho camera (trong hầm + ~30 m trước cổng, trần nâng dần ra ngoài); ngoài hầm: Infinity
    ceilingAt(x, z) {
      const p = project(x, z, 60);
      if (!p || p.d > p.halfW + 4) return Infinity;
      const rv = tunnelAt(p.s, 30);
      if (!rv) return Infinity;
      return p.y + 5.6 + Math.max(0, rv.sP0 - p.s, p.s - rv.sP1) * 0.45;
    },
    // Sàn cho camera: trong hầm / hào dẫn xuống hầm là mặt đường (mặt đất phía trên không tính)
    camFloor(x, z) {
      const p = project(x, z, 60);
      if (p && p.d < p.halfW + 4 && rivers.some((rv) => rv.tunnel && p.s > rv.b0 && p.s < rv.b1)) return p.y;   // (cả đường dẫn)
      return heightAt(x, z);
    },
    roadInfo: (t) => ROAD_TYPES[t],
    surfaceAt(x, z) {                                       // (trên cầu: cả phần lề cũng là mặt cầu; trong hầm: tới chân vách)
      const p = roadAt(x, z);
      if (!(p && p.d < p.halfW + (p.bridge ? 2.6 : p.tun ? 1.6 : p.cut ? 3.2 : 0.3))) return meshHeightAt(x, z);
      return p.type === "dirt" && !p.stub && !p.bridge ? p.y + mudLift(p.off, p.s, p.halfW) : p.y + 0.1;   // đường bùn: bánh xe lọt xuống rãnh lún, nảy lên gờ
    },
    meshHeightAt,
    // vật cản cứng dựng ngoài (nhà đổ, thân cây to...): addSolids([[x, z, r]], tag) -> handle; removeSolids(handle)
    addSolids(list, tag = "ext") {
      const keys = [];
      for (const [x, z, r] of list) { const key = `${Math.floor(x / 20)},${Math.floor(z / 20)}`; if (!solids.has(key)) solids.set(key, []); solids.get(key).push([x, z, r, tag]); keys.push(key); }
      return { keys, tag };
    },
    removeSolids(h) { for (const k of new Set(h.keys)) { const a = solids.get(k); if (a) solids.set(k, a.filter((o) => o[3] !== h.tag)); } },
    roadAt, junctions, lightState, places,
    ensure: (s) => generate(s),                             // dựng sẵn đường (và trạm ven đường) tới quãng đường s
    // Mặt đường ướt khi mưa: bóng hơn (phản chiếu bầu trời)
    setWet(w) { Object.values(roadMats).forEach((m) => { m.roughness = 0.92 - 0.55 * w; m.metalness = 0.25 * w; }); },
    get tileCount() { return tiles.size; },
  };
}
