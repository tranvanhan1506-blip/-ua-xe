// Bản đồ chạy xe làm nhiệm vụ (4,4 x 4,4 km, đường ~10 km): làng (phẳng) -> cảng, kho xăng bên hồ -> vòng quanh hồ
// -> rừng -> 2 cầu qua sông -> rừng thông (đám cháy) -> đường đèo quanh co lên núi -> nhà gỗ, mỏ đá.
//   const world = createMissionWorld(stage)   -> { land, road, stations, size }
//   world.stations.depot = { x, z, y, s, heading, nx, nz }  (nx, nz: hướng từ tim đường ra chỗ đỗ)
import { createTerrain } from "./terrain.js";

// Đường đèo kiểu "tay áo": các đoạn chạy ngang qua lại giữa x0 và x1, mỗi đoạn lên cao 1 bậc (lùi về phía bắc gap mét),
// 2 đầu là nửa vòng tròn bán kính gap/2 để xe dài vẫn quay kịp (không có khúc cua gắt)
function switchbacks({ x0, x1, z, gap, legs }) {
  const pts = [], r = gap / 2;
  for (let i = 0; i < legs; i++) {
    const zl = z - i * gap, right = i % 2 === 0;          // đoạn chẵn chạy sang phải (x tăng)
    const xs = right ? [x0 + r, (x0 + x1) / 2, x1 - r] : [x1 - r, (x0 + x1) / 2, x0 + r];
    xs.forEach((x) => pts.push([x, zl]));
    if (i === legs - 1) break;
    const cx = right ? x1 - r : x0 + r, cz = zl - r;       // nửa vòng tròn nối sang đoạn kế tiếp
    for (let k = 1; k < 6; k++) {
      const ang = Math.PI / 2 - (k / 6) * Math.PI;           // từ dưới (z lớn) vòng lên trên (z nhỏ)
      pts.push([cx + (right ? 1 : -1) * Math.cos(ang) * r, cz + Math.sin(ang) * r]);
    }
  }
  return pts;
}

export const MISSION_MAP = {
  size: 4400,
  seg: 700,                       // ô lưới ~6,3m: đường cong, taluy mịn
  seed: 11,
  flat: [-1850, -1150, 1380, 1650],   // làng (phía tây nam)
  lakes: [{ x: -1000, z: 1000, r: 170 }, { x: 800, z: 700, r: 200 }],
  river: [[-200, -2100], [-50, -1500], [150, -900], [50, -500], [150, -250], [350, 100], [600, 400], [760, 610]],
  mountains: { north: [-500, -1300], east: [1600, 2100], scale: 0.8 },
  // Rừng: đường đi xuyên qua nhiều cánh rừng (rừng thông phía đông là nơi có đám cháy)
  forests: [
    { x: -1150, z: 1150, r: 260, d: 0.5 }, { x: -450, z: 1150, r: 300, d: 0.6 }, { x: 250, z: 1300, r: 320, d: 0.55 },
    { x: 1250, z: 950, r: 300, d: 0.6 }, { x: 150, z: 600, r: 300, d: 0.5 }, { x: -250, z: 100, r: 320, d: 0.7 },
    { x: 650, z: -150, r: 380, d: 0.85 }, { x: 1150, z: -300, r: 260, d: 0.7 }, { x: 1000, z: -900, r: 450, d: 0.6 },
    { x: 700, z: -1600, r: 350, d: 0.5 }, { x: -700, z: -400, r: 500, d: 0.6 }, { x: -1400, z: 300, r: 500, d: 0.5 },
    { x: 1500, z: 200, r: 400, d: 0.5 }, { x: -600, z: -1500, r: 450, d: 0.55 },
  ],
  // Đường dài ~10 km: làng -> cảng bên hồ tây -> đồng cỏ -> vòng quanh hồ đông (trạm bơm, cầu 2) -> rừng
  // -> cầu 1 qua sông -> rừng thông phía đông (cháy rừng) -> đường đèo quanh co lên núi -> sống núi -> nhà gỗ -> mỏ đá
  road: {
    width: 9, grade: 0.09,
    points: [
      [-1700, 1500], [-1500, 1520], [-1300, 1480], [-1100, 1380], [-900, 1450], [-760, 1300],
      [-760, 1150], [-720, 950], [-560, 850], [-350, 900], [-150, 1000], [50, 1050],
      [300, 1150], [550, 1250], [800, 1200], [1000, 1050], [1150, 850], [1100, 600], [950, 420],
      [750, 350], [500, 350], [250, 450], [50, 300], [-100, 100], [-150, -100], [0, -250], [200, -300],
      [400, -200], [600, -50], [800, 50], [1000, 0], [1150, -150], [1100, -350], [950, -450],
      ...switchbacks({ x0: 920, x1: 1220, z: -600, gap: 95, legs: 7 }),
      [1400, -1350], [1250, -1500], [1050, -1550], [850, -1450], [650, -1550], [500, -1700],
    ],
  },
  // Các điểm dừng: near = toạ độ gần đúng (tự bám vào điểm gần nhất trên đường), side = đỗ bên trái (+1) / phải (-1) đường
  stations: {
    village: { near: [-1600, 1510], side: 1 },
    school: { near: [-1400, 1500], side: -1 },
    hospital: { near: [-1200, 1430], side: 1 },
    port: { near: [-760, 1080], side: -1 },
    depot: { near: [-450, 880], side: 1 },
    lakePump: { near: [1120, 700], side: -1 },
    site: { near: [50, 300], side: 1 },
    bridgeSite: { near: [-60, -200], side: -1 },
    fire: { near: [800, 50], side: -1 },
    cabin: { near: [1050, -1550], side: 1 },
    quarry: { near: [500, -1700], side: -1 },
  },
};

export function createMissionWorld(stage, map = MISSION_MAP) {
  const t0 = performance.now();
  const land = createTerrain({
    size: map.size, seg: map.seg, seed: map.seed, flat: map.flat,
    lakes: map.lakes, river: map.river, mountains: map.mountains, forests: map.forests, road: map.road,
  });
  const buildMs = Math.round(performance.now() - t0);
  stage.scene.add(land.group);
  const road = land.road;
  const stations = {};
  Object.entries(map.stations).forEach(([k, st]) => {
    const p = road.at(road.project(st.near[0], st.near[1]).s);
    const [dx, dz] = p.dir;
    stations[k] = { ...st, s: p.s, x: p.x, z: p.z, y: p.y, dir: p.dir, heading: Math.atan2(dx, dz), side: st.side, nx: dz * st.side, nz: -dx * st.side };
  });
  return { land, road, stations, size: map.size, buildMs };
}
