// Trang cửa hàng xe: xe con / xe máy đứng trên bệ xoay trong phòng trưng bày.
// (Xe tải & xe công trình nằm ở bãi ngoài trời trên trang chủ.)
// Bấm ◀ ▶ (hoặc phím mũi tên) để xem từng xe, bấm vào xe để chọn.
import { THREE, setHighlight } from "../lib3d/core.js";
import { createStage } from "../lib3d/world.js";
import { showroomHall } from "./lib3d/buildings.js";
import { placeVehicle } from "../lib3d/vehicles.js";
import "./lib3d/cars.js";
import { makeBush, makeTree } from "../lib3d/nature.js";
import { createPanel } from "./vehicle_panel.js";

const data = JSON.parse(document.getElementById("vehicles-data").textContent).filter((d) => d.zone === "hall");
const holder = document.getElementById("stage");
const stage = createStage(holder, { camera: [0, 6, 20], target: [0, 1, 0], sky: 0xdfe7ee, fogFar: 400, shadowSize: 30, sunPos: [10, 60, 25] });

// Trong cửa hàng: không phóng to/thu nhỏ, không kéo lệch; chỉ xoay nhìn quanh xe trong một góc giới hạn
stage.controls.enableZoom = false;
stage.controls.enablePan = false;
stage.controls.minPolarAngle = 0.9;
stage.controls.maxPolarAngle = Math.PI / 2.15;
const SWING = 0.9;
function lockView() {
  const off = stage.camera.position.clone().sub(stage.controls.target);
  const center = Math.atan2(off.x, off.z);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  stage.controls.minAzimuthAngle = wrap(center - SWING);
  stage.controls.maxAzimuthAngle = wrap(center + SWING);
}
function unlockView() {
  stage.controls.minAzimuthAngle = -Infinity;
  stage.controls.maxAzimuthAngle = Infinity;
}

// Phòng trưng bày (ít nhất 3 bệ mỗi hàng để camera có chỗ lùi xa) + xe trên bệ xoay
const plants = [0, 1, 2, 3].map((i) => (i % 2 ? makeTree("pine", { size: 0.45, seed: i + 5 }) : makeBush({ size: 1.1, seed: i + 1 })));
const hall = showroomHall({ perRow: Math.max(3, Math.ceil(data.length / 2)), gap: 10, rowZ: 7, tableR: 3.6, plants });
stage.scene.add(hall.group);
const cars = data.map((item, i) => {
  const s = hall.spots[i];
  const v = placeVehicle(item, s.table, s.face > 0 ? -0.5 : Math.PI - 0.5);
  v.position.y = 0.3;
  return v;
});

// ---------- Chọn xe ----------
let cur = 0, flying = false;
const camGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3();
const panel = createPanel({ onPrev: () => select(cur - 1), onNext: () => select(cur + 1) });

function select(i, { say = true, instant = false } = {}) {
  cur = (i + cars.length) % cars.length;
  const s = hall.spots[cur], v = cars[cur];
  hall.spots.forEach((sp, k) => { sp.ring.material.emissiveIntensity = k === cur ? 2.5 : 0.4; });
  panel.show(v, cur, cars.length, { say });

  // Camera chéo phía trước xe, đủ xa để nhìn tổng quan; luôn ở trong tường và dưới trần
  const fit = Math.max(1, 1.3 / stage.camera.aspect);
  const dist = Math.min(22, Math.max(13, v.userData.length * 3.8) * fit);
  const [LX, LZ, H] = hall.size;
  lookGoal.set(s.x, 0.3, s.z);
  camGoal.set(s.x + dist * 0.45, 2.5 + dist * 0.3, s.z + s.face * dist * 0.85);
  camGoal.x = THREE.MathUtils.clamp(camGoal.x, -LX / 2 + 1.5, LX / 2 - 1.5);
  camGoal.z = THREE.MathUtils.clamp(camGoal.z, -LZ / 2 + 1.5, LZ / 2 - 1.5);
  camGoal.y = Math.min(camGoal.y, H - 1.5);
  if (instant) {
    stage.camera.position.copy(camGoal);
    stage.controls.target.copy(lookGoal);
    lockView();
  } else {
    unlockView();
    flying = true;
  }
}

document.addEventListener("keydown", (e) => {
  if (e.target.closest("input, select, textarea")) return;
  if (e.key === "ArrowLeft") select(cur - 1);
  if (e.key === "ArrowRight") select(cur + 1);
});
stage.controls.addEventListener("start", () => { if (flying) { flying = false; lockView(); } });

let hovered = null;
stage.pick(cars, {
  hover(o) {
    if (hovered) setHighlight(hovered, false);
    hovered = o;
    if (o) setHighlight(o, true);
  },
  click(o) { select(cars.indexOf(o)); },
});

if (cars.length) select(0, { say: false, instant: true });

stage.onFrame((dt, t) => {
  hall.spots.forEach((s) => { s.table.rotation.y += dt * 0.15; });
  cars.forEach((v) => v.userData.update(dt, t));
  if (flying) {
    const k = Math.min(dt * 2.5, 1);
    stage.camera.position.lerp(camGoal, k);
    stage.controls.target.lerp(lookGoal, k);
    if (stage.camera.position.distanceTo(camGoal) < 0.05) {
      flying = false;
      lockView();
    }
  }
});
