// Trang chủ: khu phố 3D nhìn kiểu bản đồ.
//   - Kéo chuột: di chuyển bản đồ; lăn chuột: phóng to / thu nhỏ vào chỗ con trỏ (không xoay)
//   - Cửa hàng xe ở lô 6 (bấm để vào xem xe con, xe máy)
//   - Bãi xe tải & công trình lớn ở phía đông khu phố, cuối đường (bấm vào xe để xem thông tin)
//   - Đang chọn 1 xe: bấm xuống mặt đất thì xe tự tìm đường (tránh nhà, cây, cột đèn, hàng rào, xe khác) chạy tới
//   - Bấm vào toà nhà / con vật: đọc tên tiếng Anh + hiện bong bóng tên
//   - Nút "Thả thú": chọn 1 trong 20 loài thú hoang rồi bấm xuống bản đồ để thả; thú tự đi lang thang trong bán kính 1000m
import { THREE, MAT, flat, setHighlight } from "../lib3d/core.js";
import { createStage, makeTown, makeYard, placeOnLot, mapControls, naturalGround } from "../lib3d/world.js";
import { makeBuilding, waveFlags } from "./lib3d/buildings.js";
import "./lib3d/city.js";
import { treeRow, makeTree, makeBush } from "../lib3d/nature.js";
import { placeVehicle } from "../lib3d/vehicles.js";
import { createTraffic, makeMarker } from "../lib3d/drive.js";
import { createNavGrid } from "../lib3d/nav.js";
import { makeAnimal } from "../lib3d/animals.js";
import { WILDLIFE } from "../lib3d/wildlife.js";
import { createWander } from "./lib3d/wander.js";
import { CREATURES, makeCreature } from "./lib3d/creatures.js";
import { createSound } from "../sound.js";
import { createTerrain } from "../lib3d/terrain.js";
import { createPanel } from "./vehicle_panel.js";
import { createLoader } from "../loader.js";

const data = JSON.parse(document.getElementById("vehicles-data").textContent);
const trucks = data.filter((d) => d.zone !== "hall");
const holder = document.getElementById("stage");
// Trạng thái bản đồ đã lưu của tài khoản (xe, thú đã thả, góc nhìn); chưa có thì null
const STATE_URL = holder.dataset.stateUrl;
const saved = await fetch(STATE_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// Màn hình chờ: 6 phần dựng bản đồ + mỗi con thú 1 phần; xong hết mới mở màn
const load = createLoader();
load.add(6 + (saved && Array.isArray(saved.wild) ? saved.wild.length : Object.keys(WILDLIFE).length));

// ---------- Khu phố ----------
// Đường rộng 14m (xe dài dễ quay đầu ở ngã tư hơn), ô phố 60m để lô đất vẫn rộng 42m
const town = makeTown({ grass: false, block: 60, road: 14 });
const SHOP_LOT = 6;
const lotOf = (id) => town.lots.find((l) => l.id === id);
// Bãi xe lớn: nằm ngoài khu phố về phía đông, cổng quay vào cuối con đường ngang thứ 3
const YARD_ROAD_Z = town.roadZ[2];
const yardGateX = town.reach[0] + 5;
const focus = new THREE.Vector3((lotOf(SHOP_LOT).x + yardGateX) / 2 + 20, 0, YARD_ROAD_Z / 2);

// Góc nhìn cố định: chéo từ trên xuống, hơi lệch trái
const VIEW_DIR = new THREE.Vector3(-0.35, 1.0, 0.95).normalize();
const START_DIST = 230;
const camStart = focus.clone().addScaledVector(VIEW_DIR, START_DIST);
const stage = createStage(holder, {
  camera: camStart.toArray(), target: focus.toArray(),
  fogFar: 2400, shadowSize: 90, sunPos: [70, 120, 60], followShadow: true, near: 2,
});
stage.paused = true;
stage.scene.add(town.group);
await load.step("Đang dựng địa hình…");
const [EX, EZ] = town.extent;
// Bản đồ có diện tích gấp 50 lần khu phố (mỗi chiều gấp √50 ≈ 7 lần), bên ngoài khu phố chỉ là đất tự nhiên
const AREA_SCALE = 50;
const WORLD = Math.max(...town.reach) * 2 * Math.sqrt(AREA_SCALE);
stage.scene.add(naturalGround(WORLD + 6000, { y: -0.6 }));     // đất xa ngoài bản đồ (chân trời)
const lim = WORLD / 2;
// Địa hình: đồi, núi (bắc, đông), sông vòng phía tây đổ ra hồ, rừng rậm; khu phố + bãi xe giữ phẳng.
// Đường đất từ đầu đường phía tây đi ra, có cầu gỗ qua sông.
const land = createTerrain({
  size: WORLD + 300,
  flat: [-town.reach[0] - 20, town.reach[0] + 5 + 64 + 40, -town.reach[1] - 20, town.reach[1] + 20],
  path: [[-town.reach[0] + 4, town.roadZ[1]], [-330, town.roadZ[1] - 8], [-460, -60], [-600, -25], [-800, 40], [-1050, 30]],
});
stage.scene.add(land.group);
await load.step("Đang xây nhà…");
mapControls(stage, { bounds: [-lim, lim, -lim, lim], minDist: 22, maxDist: 450, heightAt: land.heightAt });

// Nhà phố: cây xăng (lô 7, ngay đường ra bãi xe), cửa hàng tiện lợi (lô 10), 3 toà chung cư (lô 2, 3, 4)
const houses = [
  placeOnLot(town, 7, makeBuilding("gas")),
  placeOnLot(town, 10, makeBuilding("store")),
  placeOnLot(town, 2, makeBuilding("apartment", { floors: 8, seed: 1 })),
  placeOnLot(town, 3, makeBuilding("apartment", { floors: 12, color: 0xd8e2dc, trim: 0x1d3557, name: "CHUNG CƯ BÌNH MINH", seed: 2 })),
  placeOnLot(town, 4, makeBuilding("apartment", { floors: 6, width: 24, color: 0xffe5d9, trim: 0x9d0208, name: "CHUNG CƯ HOA MAI", seed: 3 })),
];

// Cửa hàng + bụi cây trước cửa
const shop = placeOnLot(town, SHOP_LOT, makeBuilding("showroom"));
shop.scale.setScalar(1.4);
[-1, 1].forEach((s, i) => {
  const bush = makeBush({ seed: i + 3, size: 1.4 });
  bush.position.set(shop.position.x + s * 14, 0.2, shop.position.z + 15);
  stage.scene.add(bush);
});

await load.step("Đang đưa xe vào bãi…");

// Bãi xe tải: rộng gấp ~3,5 lần bãi cũ, ô dài 22m (đủ cho xe buýt khớp nối), cổng quay về phía tây (ra đường)
const yard = makeYard({ cols: Math.max(8, Math.ceil((trucks.length + 2) / 2)), cellW: 10, cellD: 22, aisle: 16, gate: 16, title: "BÃI XE TẢI & CÔNG TRÌNH" });
const [, YLZ] = yard.size;
yard.group.rotation.y = Math.PI / 2;                       // cổng (phía -z của bãi) quay sang -x
yard.group.position.set(yardGateX + YLZ / 2, 0, YARD_ROAD_Z);
stage.scene.add(yard.group);
stage.scene.add(flat(yardGateX - town.reach[0] + 2, town.road, MAT.asphalt, (town.reach[0] + yardGateX) / 2, 0.005, YARD_ROAD_Z));   // nối đường vào cổng
const cars = trucks.map((item, i) => {
  const s = yard.spots[i];
  const g = new THREE.Group();
  g.position.set(s.x, 0.04, s.z);                          // mặt bãi bê tông cao 4cm
  yard.group.add(g);
  return placeVehicle(item, g, s.face > 0 ? -Math.PI / 2 : Math.PI / 2);   // đầu xe quay ra lối đi
});

await load.step("Đang trồng cây…");

// Cây: hàng cây ven khu phố + rừng thưa phía xa (bỏ những cây rơi đúng lên mặt đường)
const [RX, RZ] = town.reach;
const onRoad = (x, z) => {
  const m = town.road / 2 + 2;
  return (town.roadX.some((r) => Math.abs(x - r) < m) && Math.abs(z) < RZ) || (town.roadZ.some((r) => Math.abs(z - r) < m) && Math.abs(x) < RX);
};
const ring = Math.max(EX, EZ) / 2 + 8;
const trees = [
  treeRow(-EX / 2 - 8, -EZ / 2 - 8, EX / 2 + 8, -EZ / 2 - 8, 22, { type: "pine", seed: 11, size: 1.3 }),
  treeRow(-EX / 2 - 8, EZ / 2 + 8, EX / 2 + 8, EZ / 2 + 8, 22, { type: "round", seed: 23, size: 1.3 }),
  treeRow(-EX / 2 - 8, -EZ / 2 + 4, -EX / 2 - 8, EZ / 2 - 4, 14, { type: "birch", seed: 37, size: 1.3 }),
  treeRow(EX / 2 + 8, -EZ / 2 + 4, EX / 2 + 8, EZ / 2 - 4, 14, { type: "round", seed: 51, size: 1.3 }),
].flatMap((row) => [...row.children]);
for (let i = 0; i < 60; i++) {
  const a = (i / 60) * Math.PI * 2, d = ring + 30 + (i % 4) * 12;
  const t = makeTree(i % 2 ? "pine" : "round", { seed: 100 + i, size: 1.6 });
  t.position.set(Math.cos(a) * d * (EX / Math.max(EX, EZ)), 0, Math.sin(a) * d * (EZ / Math.max(EX, EZ)));
  trees.push(t);
}
const keptTrees = trees.filter((t) => !onRoad(t.position.x, t.position.z));
keptTrees.forEach((t) => stage.scene.add(t));
await load.step("Đang vẽ đường cho xe…");

// ---------- Bản đồ đường đi cho xe: chỗ nào chặn, chỗ nào cao bao nhiêu ----------
const YLX = yard.size[0];
const nav = createNavGrid({ minX: -RX - 10, maxX: yardGateX + YLZ + 10, minZ: -RZ - 10, maxZ: RZ + 10, cell: 1 });
const GAS_LOT = 7;
town.lots.forEach((lot) => {
  nav.setHeight(lot.x, lot.z, town.inner, town.inner, 0.2);          // vỉa hè
  nav.setHeight(lot.x, lot.z, lot.size, lot.size, 0.26);             // mặt lô đất
  if (lot.id !== GAS_LOT) nav.block(lot.x, lot.z, town.inner, town.inner);   // ô phố có nhà / cọc rào: xe không vào
});
town.lamps.forEach(([x, z]) => nav.blockCircle(x, z, 0.5));
keptTrees.forEach((t) => nav.blockCircle(t.position.x, t.position.z, 1.6));
// Cây xăng: xe chạy vào sân được, chỉ tránh đảo bơm, cửa hàng, cột bảng giá...
houses.forEach((h) => {
  if (!h.userData.obstacles) return;
  nav.setHeight(h.position.x, h.position.z, lotOf(GAS_LOT).size, lotOf(GAS_LOT).size, h.userData.ground);
  h.updateMatrixWorld(true);
  h.userData.obstacles.forEach(([x, z, w, d]) => {
    const p = h.localToWorld(new THREE.Vector3(x, 0, z));
    nav.block(p.x, p.z, w + 0.4, d + 0.4, h.rotation.y);
  });
});
// Bãi xe: mặt bê tông cao 4cm, hàng rào 3 mặt + 2 bên cổng, cột đèn 4 góc, trụ cổng
yard.group.updateMatrixWorld(true);
const yw = (x, z) => yard.group.localToWorld(new THREE.Vector3(x, 0, z));
const yhx = YLX / 2, yhz = YLZ / 2, gate = yard.gate / 2;
nav.setHeight(yard.group.position.x, yard.group.position.z, YLX, YLZ, 0.04, yard.group.rotation.y);
[[-yhx, yhz, yhx, yhz], [-yhx, -yhz, -yhx, yhz], [yhx, -yhz, yhx, yhz], [-yhx, -yhz, -gate, -yhz], [gate, -yhz, yhx, -yhz]].forEach(([x1, z1, x2, z2]) => {
  const a = yw(x1, z1), b = yw(x2, z2);
  nav.blockSegment(a.x, a.z, b.x, b.z, 0.5);
});
[[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { const p = yw(sx * (yhx - 0.6), sz * (yhz - 0.6)); nav.blockCircle(p.x, p.z, 0.6); });
[-1, 1].forEach((s) => { const p = yw(s * (gate + 0.2), -yhz); nav.blockCircle(p.x, p.z, 0.6); });
// Nửa sau các ô đậu (sát hàng rào) quá hẹp để quay đầu: cấm chạy vào, trừ lối vào cổng -> xe ra bằng lối đi giữa
{
  const z0 = yard.aisle / 2 + yard.cellD * 0.6, depth = yhz - z0, zc = z0 + depth / 2;
  const rect = (x, z, w) => { const p = yw(x, z); nav.block(p.x, p.z, w, depth, yard.group.rotation.y); };
  rect(0, zc, YLX);
  const side = (yhx - yard.cellW) ;
  rect(-(yard.cellW + side / 2), -zc, side);
  rect(yard.cellW + side / 2, -zc, side);
}
const traffic = createTraffic({ scene: stage.scene, nav, cars });
await load.step("Đang thả thú…");

// Những thứ bấm được (nhà, xe, con vật thả thêm vào sau)
const pickables = [shop, ...houses, ...cars];

// ---------- Thú hoang: đi lang thang, tránh ô phố / nhà / hàng rào / mặt đường ----------
const [NX0, NX1, NZ0, NZ1] = nav.bounds;
const inNav = (x, z) => x > NX0 && x < NX1 && z > NZ0 && z < NZ1;
const herd = createWander({
  scene: stage.scene,
  // không vào ô phố / nhà / đường, không lội xuống sông hồ, không leo vách núi quá dốc
  avoid: (x, z) => Math.abs(x) > lim || Math.abs(z) > lim || (inNav(x, z) && (nav.isBlocked(x, z) || onRoad(x, z))) ||
    land.isWater(x, z) || land.slopeAt(x, z) > 0.6,
  heightAt: (x, z) => (inNav(x, z) ? Math.max(nav.heightAt(x, z), land.heightAt(x, z)) : land.heightAt(x, z)),
});
const WILD_RADIUS = 1000;
let wildSeed = 1;
// Thú hoang (WILDLIFE) và rồng (CREATURES) thả chung một bảng, đi lang thang chung một đàn
const KINDS = { ...WILDLIFE, ...CREATURES };
const monsterSound = createSound();                           // tiếng gầm / phun lửa / đập cánh của rồng (dùng chung)
function releaseWild(type, x, z, { seed = wildSeed++ * 7919, at = null } = {}) {
  const a = CREATURES[type] ? makeCreature(type, { seed, sound: monsterSound, listener: stage.camera }) : makeAnimal(type, { seed });
  a.userData.seed = seed;
  herd.release(a, x, z, { radius: WILD_RADIUS, at });
  pickables.push(a);
  return a;
}
if (saved && Array.isArray(saved.wild)) {
  // Mở lại: thả lại đúng những con đã có, ở đúng chỗ cũ
  for (const [i, w] of saved.wild.entries()) {
    if (KINDS[w.type]) releaseWild(w.type, w.hx, w.hz, { seed: w.seed, at: { x: w.x, z: w.z, h: w.h } });
    await load.step(`Đang thả thú: ${KINDS[w.type]?.vi ?? ""} (${i + 1}/${saved.wild.length})…`);
  }
  wildSeed = Math.max(1, ...saved.wild.map((w) => Math.round(w.seed / 7919) + 1));
} else {
  // Lần đầu: thả sẵn mỗi loài 1 con quanh khu phố
  const all = Object.keys(WILDLIFE);
  for (const [i, type] of all.entries()) {
    const ang = (i / all.length) * Math.PI * 2 + 0.3, d = 240 + (i % 3) * 45;
    releaseWild(type, Math.cos(ang) * d, Math.sin(ang) * d);
    await load.step(`Đang thả thú: ${WILDLIFE[type].vi} (${i + 1}/${all.length})…`);
  }
}

// ---------- Bay camera tới một chỗ (giữ nguyên góc nhìn) ----------
let fly = null;
function flyTo(point, dist) {
  fly = { target: point.clone(), dist };
}
stage.controls.addEventListener("start", () => { fly = null; });   // người dùng tự kéo thì thôi bay

// ---------- Xe tải: bấm để xem thông tin, bấm xuống đất để lái tới đó ----------
let cur = -1;
const panel = createPanel({
  onPrev: () => selectTruck(cur - 1),
  onNext: () => selectTruck(cur + 1),
  onClose: () => { cur = -1; },
});
const marker = makeMarker();
stage.scene.add(marker);
function driveSelected(p) {
  hideBubble();
  if (cur < 0) return;
  const v = cars[cur];
  const end = traffic.driveTo(v, p, { onArrive: () => { marker.visible = false; }, onFail: () => { marker.visible = false; } });
  if (!end) { showBubble({ en: "No way there", vi: "Xe không tìm được đường tới chỗ đó" }, false); return; }
  marker.position.set(end.x, nav.heightAt(end.x, end.z), end.z);
  marker.visible = true;
}
function selectTruck(i) {
  cur = (i + cars.length) % cars.length;
  panel.show(cars[cur], cur, cars.length);
  const p = cars[cur].getWorldPosition(new THREE.Vector3());
  p.z += 6;                                   // nhìn hơi lệch xuống để xe nằm trên bảng thông tin
  flyTo(p, 45);
}

// ---------- Bong bóng tên (bấm vào nhà): đọc tên tiếng Anh ----------
const bubble = document.getElementById("name-bubble");
const $b = (role) => bubble.querySelector(`[data-role="${role}"]`);
let bubbleItem = null;
function showBubble(item, say = true) {
  bubbleItem = item;
  $b("en").textContent = `🔊 ${item.en}`;
  $b("vi").textContent = item.vi;
  $b("go").hidden = item !== shop.userData;
  bubble.hidden = false;
  if (say) speak(item.en);
}
function hideBubble() { bubble.hidden = true; }
$b("en").addEventListener("click", () => bubbleItem && speak(bubbleItem.en));
$b("go").addEventListener("click", () => { window.location.href = holder.dataset.showroomUrl; });
$b("close").addEventListener("click", hideBubble);

// ---------- Thả thú: chọn loài trong bảng rồi bấm xuống bản đồ ----------
const wildBtn = document.getElementById("wild-btn"), wildPanel = document.getElementById("wild-panel");
const wildHint = document.getElementById("wild-hint");
let wildPick = null;
const addWildItem = (grid) => ([type, a]) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "wild-item";
  b.dataset.type = type;
  b.innerHTML = `<span class="wild-emoji">${a.emoji}</span><span>${a.vi}</span><small>${a.en}</small>`;
  b.addEventListener("click", () => chooseWild(wildPick === type ? null : type));
  wildPanel.querySelector(grid).append(b);
};
Object.entries(WILDLIFE).forEach(addWildItem(".wild-grid[data-group=wild]"));
Object.entries(CREATURES).forEach(addWildItem(".wild-grid[data-group=monster]"));
function chooseWild(type) {
  wildPick = type;
  wildPanel.querySelectorAll(".wild-item").forEach((b) => b.classList.toggle("on", b.dataset.type === type));
  wildHint.hidden = !type;
  if (type) {
    wildHint.textContent = `👇 Bấm xuống bản đồ để thả ${KINDS[type].vi} (${KINDS[type].en}) · bấm lại để thả thêm`;
    speak(KINDS[type].en);
  }
}
wildBtn.addEventListener("click", () => { wildPanel.hidden = !wildPanel.hidden; if (wildPanel.hidden) chooseWild(null); });
wildPanel.querySelector("[data-role=close]").addEventListener("click", () => { wildPanel.hidden = true; chooseWild(null); });
function dropWild(p) {
  const a = releaseWild(wildPick, p.x, p.z);
  showBubble(a.userData);
}

// ---------- Rê chuột / bấm ----------
const label = document.getElementById("shop-label");
const buildings = [shop, ...houses];
let hovered = null;
stage.pick(pickables, {
  hover(o) {
    if (hovered) setHighlight(hovered, false);
    hovered = o;
    if (o) setHighlight(o, true);
    label.classList.toggle("show", o === shop);
  },
  click(o) {
    if (buildings.includes(o) || o.userData.kind === "animal") showBubble(o.userData);
    else { hideBubble(); selectTruck(cars.indexOf(o)); }
  },
  ground: (p) => (wildPick ? dropWild(p) : driveSelected(p)),
});

// ---------- Lưu / mở lại trạng thái bản đồ ----------
// Xe đã rời chỗ đậu: đặt lại đúng chỗ; xe đang chạy dở thì chạy tiếp tới điểm đến cũ
if (saved && Array.isArray(saved.cars)) {
  saved.cars.forEach((s) => {
    const v = cars.find((c) => c.userData.item.key === s.key);
    if (!v) return;
    traffic.place(v, s.x, s.z, s.h);
    if (s.goal) traffic.driveTo(v, s.goal);
  });
}
if (saved && saved.camera) {
  const c = saved.camera;
  stage.controls.target.set(c.tx, 0, c.tz);
  stage.camera.position.copy(stage.controls.target).addScaledVector(VIEW_DIR, c.dist);
  stage.controls.update();
}
function collectState() {
  const tg = stage.controls.target;
  return {
    v: 1,
    cars: cars.map((v) => { const s = traffic.snapshot(v); return s && { key: v.userData.item.key, ...s }; }).filter(Boolean),
    wild: pickables.filter((o) => o.userData.kind === "animal").map((a) => ({
      type: a.userData.type, seed: a.userData.seed, hx: +a.userData.home.x.toFixed(1), hz: +a.userData.home.z.toFixed(1),
      x: +a.position.x.toFixed(2), z: +a.position.z.toFixed(2), h: +a.rotation.y.toFixed(3),
    })),
    camera: { tx: +tg.x.toFixed(1), tz: +tg.z.toFixed(1), dist: +stage.camera.position.distanceTo(tg).toFixed(1) },
  };
}
let lastSaved = "", resetting = false;
function saveState(leaving = false) {
  if (resetting) return;
  const body = JSON.stringify(collectState());
  if (body === lastSaved) return;
  lastSaved = body;
  fetch(STATE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: leaving }).catch(() => { lastSaved = ""; });
}
setInterval(saveState, 5000);                                 // tự lưu mỗi 5 giây (chỉ gửi khi có thay đổi)
window.addEventListener("pagehide", () => saveState(true));    // và lúc rời trang
document.getElementById("reset-btn").addEventListener("click", async () => {
  if (!confirm("Đặt lại bản đồ như ban đầu? (xe về bãi, thú đã thả sẽ mất)")) return;
  resetting = true;
  await fetch(STATE_URL, { method: "DELETE" }).catch(() => {});
  location.reload();
});

stage.onFrame((dt, t) => {
  waveFlags(shop, t);
  cars.forEach((v) => v.userData.update(dt, t));
  traffic.update(dt);
  herd.update(dt, t);
  land.update(t);
  houses.forEach((h) => h.userData.update && h.userData.update(dt, t));
  if (marker.visible) marker.userData.update(t);
  if (fly) {
    const k = Math.min(dt * 2.5, 1);
    const tg = stage.controls.target;
    tg.lerp(fly.target, k);
    const want = tg.clone().addScaledVector(VIEW_DIR, THREE.MathUtils.lerp(stage.camera.position.distanceTo(tg), fly.dist, k));
    stage.camera.position.copy(want);
    if (tg.distanceTo(fly.target) < 0.05) fly = null;
  }
});

// Dựng xong hết: chuẩn bị sẵn hình vẽ rồi mới mở màn
await load.finish(stage);
