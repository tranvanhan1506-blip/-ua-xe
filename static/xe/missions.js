// Trang nhiệm vụ lái xe (bé tự lái xe trên bản đồ)
//   - Phím mũi tên / W A S D hoặc 4 nút trên màn hình; lăn chuột để kéo camera gần / xa
//   - Ra khỏi đường thì xe chạy chậm; đâm cây, đá, xuống nước thì xe dừng lại
//   - Đường nối dài qua nhiều vùng (roadworld.js): đồng cỏ, rừng, đường lớn, đường quê, đèo núi, sa mạc, bờ biển,
//     hẻm núi, làng cháy, thung lũng tím, vùng đất chết (cảnh dựng theo vùng: roadsets.js); núi tuyết xa làm phông nền (backdrop.js);
//     vào vùng mới thì hiện + đọc tên vùng (tiếng Anh rồi tiếng Việt)
//   - Bản đồ nhỏ góc phải: đường quanh xe (hướng bắc ở trên), trạm câu hỏi, vị trí xe
//   - Xe chạy ngược chiều (ngẫu nhiên) ở làn bên kia; lấn làn thì xe kia dừng lại bóp còi
//   - Trạm câu hỏi: chướng ngại vật cố định dọc đường (thú, vịt, cây đổ, đá lở, rào sửa đường).
//     Tới gần thì xe dừng, hiện câu hỏi ngẫu nhiên (Toán / Tiếng Việt / Tiếng Anh); đúng thì dọn đường đi tiếp
import "./lib3d/cars.js";
import { THREE } from "../lib3d/core.js";
import { createStage } from "../lib3d/world.js";
import { createRoadWorld, BIOMES, ROAD_TYPES } from "./lib3d/roadworld.js";
import { setSeaPalette } from "./lib3d/seaside.js";
import { createSky } from "./lib3d/sky.js";
import "./lib3d/city.js";
import { makeBuilding } from "./lib3d/buildings.js";
import { createDamage, DAMAGE } from "./lib3d/damage.js";
import { createTowService } from "./lib3d/tow.js";
import { placeVehicle, VEHICLE_MAKERS } from "../lib3d/vehicles.js";
import { createCrossTraffic } from "./lib3d/overpass.js";
import { createPlayerCar, chaseCamera, yawOf } from "./lib3d/player.js";
import { createObstacles } from "./lib3d/obstacles.js";
import { createRoadTraffic } from "./lib3d/road_traffic.js";
import { createPassengers } from "./lib3d/passengers.js";
import { createDriveInput } from "./drive_input.js";
import { createAnnouncer, PHRASES } from "./announce.js";
import { loadQuestions, renderQuestion, SUBJECTS } from "./quiz.js";
import { getCoins, addCoins, onCoins, getMissionBest, saveMissionRun, getTrips, saveTrip, deleteTrip } from "./storage.js";
import { createSound } from "../sound.js";
import { askBox } from "./confirm_box.js";
import { createDarkSound } from "../dark_sound.js";
import { createCockpit } from "./lib3d/cockpit.js";
import { createWeather } from "./lib3d/weather.js";
import { createMudSplash } from "./lib3d/mud.js";
import { createValleyMist } from "../lib3d/mist.js";
import { loadRealTrees } from "../lib3d/realtree.js";
import { grassKit } from "../lib3d/tallgrass.js";
import { createPerfMeter } from "../lib3d/perf.js";
import { autoResolution } from "../lib3d/autores.js";
import { loadMonsters } from "../lib3d/monster.js";
import { createSkyBeasts } from "./lib3d/skybeasts.js";
import { junk, sampan, pier } from "../lib3d/boats.js";
import { palmKit } from "../lib3d/palms.js";
import { createRoadSets } from "./lib3d/roadsets.js";
import { loadPurple } from "../lib3d/purpletree.js";
import { createRoadMonsters } from "./lib3d/roadmonsters.js";
import { getLoadout, statsOf, openGarage, ITEM } from "./gara.js";
import { buildCarParts } from "./lib3d/carparts.js";
import { loadGlbCar, GLB_CARS } from "./lib3d/glbcars.js";
import { createCarCombat } from "./lib3d/carcombat.js";
import { createBackdrop } from "../lib3d/backdrop.js";
import { createApocWorld } from "./lib3d/apocworld.js";
import { APOC_LV, lvIdx, NORMAL_MAPS, mapIdx, bestKey, lvOpen as lvOpenB, RIDE, tagOf, SUBJ_VI, starStr, makeGoal as makeGoalM, goalLabel } from "./missions_data.js";   // (dùng chung với bảng chọn nhẹ missions_menu.js)

const $ = (id) => document.getElementById(id);
// CHẾ ĐỘ: "normal" chở hàng / chở khách (cũ) · "apoc" ☢️ Tận thế (quái khắp nơi, súng tự bắn, nhiệm vụ tiếp tế / giải cứu)
//   chọn ở bảng bắt đầu, lưu localStorage "ms-mode"; đổi chế độ thì tải lại trang (thế giới dựng theo chế độ ngay từ đầu)
const MODE = window.MS_MODE || (() => { try { return localStorage.getItem("ms-mode") === "apoc" ? "apoc" : "normal"; } catch { return "normal"; } })();
const APOC = MODE === "apoc";
let LVc = null;                                                      // ải đang chạy
document.body.classList.toggle("apoc", APOC);
const VEHICLES = JSON.parse($("vehicles-data").textContent);
const holder = $("stage");
// ĐIỆN THOẠI / máy cảm ứng (05/12): tắt khử răng cưa + bóng mềm, độ phân giải 1x, bỏ rồng bay trên trời (mô hình 36 MB) -> nhẹ, đỡ nóng máy
const MOBILE = matchMedia("(pointer: coarse)").matches || /[?&#]mobile=1/.test(location.href);
if (MOBILE) { window.MS_NODRAGON = true; document.body.classList.add("ms-mobile"); }
const stage = createStage(holder, {
  camera: [-30, 20, 30], target: [0, 0, 0],
  fogFar: 1300, shadowSize: 70, sunPos: [70, 120, 60], followShadow: true, near: 0.5,
  ...(MOBILE ? { antialias: false, softShadow: false } : {}),
});
if (MOBILE) stage.renderer.setPixelRatio(1);
// đi tiếp hành trình đã lưu: trang được tải lại với đúng con đường cũ (seed) -> { car, seed }
let resume = null;
try { resume = JSON.parse(sessionStorage.getItem("ms-resume") || "null"); sessionStorage.removeItem("ms-resume"); } catch {}
// tận thế: ải nào thì dựng bản đồ của ải đó (ải vừa chọn trước khi tải lại / ải chơi gần nhất / ải 1)
const LV_MAP = APOC ? (() => {
  let km = null;
  try { const pk = JSON.parse(sessionStorage.getItem("ms-pick") || "null"); if (pk) km = pk.dist; } catch {}
  if (lvIdx(km) < 0) try { km = +localStorage.getItem("ms-ai"); } catch {}
  return Math.max(0, lvIdx(km));
})() : -1;
// chế độ thường: map đã chọn ở bảng (map riêng: con đường cố định + vùng xuất phát riêng)
const MAP_N = APOC ? -1 : (() => { let k = null; try { k = JSON.parse(sessionStorage.getItem("ms-pick") || "null")?.map ?? localStorage.getItem("ms-map"); } catch {} return mapIdx(k); })();
const SEED = window.MS_SEED || (resume && resume.seed) || (APOC ? APOC_LV[LV_MAP].seed : NORMAL_MAPS[MAP_N].seed);   // (MS_SEED: để chạy thử lặp lại đúng con đường)
// vùng xuất phát: ải tận thế theo tên ải; chế độ thường theo map (trước đây luôn là đồng cỏ)
const START_BIOME = resume && resume.seed ? resume.start || "meadow" : APOC ? (APOC_LV.find((l) => l.seed === SEED) || APOC_LV[LV_MAP]).start : NORMAL_MAPS[MAP_N].start;
// Bầu trời: bắt đầu 7 giờ sáng, khoảng 10 phút sau trời tối (sky.js)
// MÀN TẢI (05/12): báo % cho màn tải (missions_menu.js) + nhường 1 khung hình giữa các bước dựng nặng -> thanh % chạy, trang không đơ cứng
const loadStep = async (p, label) => { window.__msLoad?.(p, label); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };
let loadDone = 0, loadAll = 1;
const counted = (pr) => Promise.resolve(pr).finally(() => { loadDone++; window.__msLoad?.(12 + 26 * loadDone / loadAll, "Tải cây, thú và xe 3D"); });
await loadStep(6, "Bầu trời và ánh sáng");
const sky = createSky(stage, { start: window.MS_TOD ?? 0.3, fogFar: 1300 });   // (MS_TOD, MS_RAIN: để chạy thử)
// Cây thật (realtree.js: gần đường bản 300 tam giác, xa là tấm ảnh), cỏ cao lay gió (tallgrass.js), thú tải về (monster.js) chắn đường
const GLB_ANIMALS = ["bear", "elk", "elephant"];
await loadStep(12, "Tải cây, thú và xe 3D"); loadAll = 3 + Object.keys(GLB_CARS).length;
const [RT, MON_OK] = await Promise.all([
  counted(loadRealTrees().catch((e) => { console.warn("realtree", e); return null; })),
  counted(loadMonsters(GLB_ANIMALS).then(() => true).catch((e) => { console.warn("monsters", e); return false; })),
  ...Object.keys(GLB_CARS).map((k) => counted(loadGlbCar(k).catch((e) => { console.warn("xe GLB", k, e); }))),
  counted(START_BIOME === "dream" ? loadPurple().catch(() => null) : null),   // map Thung lũng tím: cây tím có sẵn ngay lúc xuất phát   // xe tải về của người chơi (đổi xe giữa đường không phải chờ)
]);
// tận thế: đất khô cằn - màu đất các vùng ngả nâu xám bạc, hoa thành bụi khô, 1 phần cây xanh thành cây chết (sửa BIOMES trước khi dựng đường)
if (APOC) {
  setSeaPalette(0x8a7a5c, 0x5e5a46, 0x363a30, 0xb8ab90);           // nước đục bùn nâu xám, bọt sóng bẩn (đổi màu nhuộm không đủ: nước gốc xanh ngọc quá tươi)
  const ash = new THREE.Color(0x7a6545), gray = new THREE.Color();
  const wither = (h) => { const c = new THREE.Color(h), l = (c.r + c.g + c.b) / 3; return c.lerp(gray.setRGB(l, l, l), 0.45).lerp(ash, 0.4).getHex(); };
  for (const [k, B] of Object.entries(BIOMES)) {
    if (k !== "desert" && k !== "canyon") B.ground = B.ground.map(wither);
    const m = B.mix; if (!m) continue;
    if (m.flower) { m.deadbush = (m.deadbush || 0) + m.flower * 0.5; delete m.flower; }
    const green = (m.round || 0) + (m.birch || 0) + (m.pine || 0) + (m.palm || 0);
    if (green) { m.deadtree = (m.deadtree || 0) + green * 0.25; for (const t of ["round", "birch", "pine", "palm"]) if (m[t]) m[t] *= 0.75; }   // (1/4 thành cây chết: nhiều hơn thì nặng máy)
  }
}
// cỏ cao: tận thế -> vàng úa khô (màu tuyến tính: gốc, giữa, ngọn)
const GK = grassKit({ seed: 31, ...(APOC ? { colors: [[0.13, 0.09, 0.04], [0.34, 0.25, 0.1], [0.52, 0.42, 0.2]] } : {}) });
const VEG = { tallgrass: { near: [{ geo: GK.geo, mat: GK.material }], scale: 1.15 } };
if (RT) {
  const G = RT.geo, M = RT.mats;
  const tree = (t, h) => ({ near: [{ geo: G.mid[t].bark, mat: M.solid, cast: true }, { geo: G.mid[t].leaf, mat: M.card, cast: true, depth: M.cardDepth }],
    far: [{ geo: G.far[t], mat: M.lite, receive: false }], nearD: 30, scale: h / RT.info.trees[t].h, sink: 0.1 });
  VEG.round = tree(0, 9); VEG.birch = tree(1, 10.5);
  if (APOC) { M.card.color.setHex(0x9c7e58); M.lite.color.setHex(0x8a765c); }   // tận thế: tán lá úa nâu tối
}
// dừa thân cong, tàu lá thật đung đưa (palms.js) thay cọ vẽ sẵn: gần đường bản giữa, xa bản nhẹ
const PALM = palmKit({ kind: "coconut", seed: 5 }), PM = PALM.mats;
if (APOC) for (const k of ["card", "lite"]) if (PM[k] && PM[k].color) PM[k].color.multiply(new THREE.Color(0xa88a60));   // dừa úa
VEG.palm = { near: [{ geo: PALM.mid, mat: PM.solid, cast: true }, { geo: PALM.midCards, mat: PM.card, cast: true, depth: PM.cardDepth }],
  far: [{ geo: PALM.lite, mat: PM.lite }], nearD: 70, scale: 0.85, tint: false };
// thuyền buồm cổ / thuyền nan (boats.js) ngoài khơi, cầu tàu gỗ ở bãi biển
const SAILS = ["#8a3324", "#b5651d", "#e9d8a6", "#6b705c"];
const boatMaker = (R) => R() < 0.55 ? junk({ len: 11 + R() * 8, sail: SAILS[Math.floor(R() * SAILS.length)], masts: R() < 0.5 ? 2 : 3, seed: 1 + Math.floor(R() * 999) }) : sampan({ len: 5 + R() * 3, seed: 1 + Math.floor(R() * 999) });
const pierMaker = (R) => { const g = pier({ len: 26 + R() * 18, w: 3.5, h: 1.6, seed: 1 + Math.floor(R() * 99), lamps: false }); const b = sampan({ len: 5.5, seed: 3 }); b.position.set(g.userData.len ?? 20, 0, 3); g.add(b); return g; };
await loadStep(40, "Dựng địa hình và con đường");
const land = createRoadWorld({ scene: stage.scene, seed: SEED, start: START_BIOME, total: 53000, veg: VEG, boatMaker, pierMaker, deadLights: APOC, radius: APOC ? 1100 : 1500,   // tận thế: sương bụi dày -> dựng đất ít hơn   // tận thế: đèn giao thông hỏng, không phải dừng   // (đủ dài cho chặng 50 km; đường chỉ dựng dần tới đâu hay tới đó)
  lampMat: sky.lampMat, poolMat: sky.poolMat,
  // trạm ven đường: cây xăng (cột bơm chỉ nhảy số khi đang đổ xăng), trạm sửa xe, trạm cứu hộ (có xe cứu hộ đỗ trong sân) - dùng mẫu nhà có sẵn
  buildPlace: (pl) => {
    const m = makeBuilding(pl.kind);
    if (pl.kind === "gas") m.userData.action = false;
    if (pl.kind === "rescue") {
      const tv = placeVehicle(VEHICLES.find((v) => v.key === "tow") || { key: "tow" }, m, -Math.PI / 2);   // đỗ ở góc sân, đầu xe quay ra đường
      tv.parent.position.set(-11, 0, 9);
      m.userData.obstacles = [...m.userData.obstacles, [-11, 9, 2.8, 9]];
    }
    m.traverse((o) => { if (o.isMesh) o.castShadow = false; });   // nhà ven đường không đổ bóng (trạm cứu hộ ~90 lệnh vẽ bóng)
    return m;
  } });
// tận thế: biển / sông đục nâu xám, bụi cây ven đường bạc màu
if (APOC) { land.seaMat && land.seaMat.color.setHex(0xd8d0c0); land.vegMat && land.vegMat.color.setHex(0xb8a080); land.apronMat && land.apronMat.color.setHex(0x6b645a); }   // sân trạm: bê tông bẩn tối (sáng quá thì chói giữa đất nâu)
// Mưa theo đoạn đường: vài đoạn dài 1,2 - 2,5 km, đầu / cuối đoạn mưa nặng hạt dần / tạnh dần
const rainy = [];
{ let r0 = SEED * 31 % 2147483647 || 3; const rr = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
  for (let s = 2500 + rr() * 3000; s < 60000; s += 4000 + rr() * 5000) { const len = 1200 + rr() * 1300; rainy.push([s, s + len]); s += len; } }
const bump = (s, a, b, ramp = 300) => Math.min(Math.max(0, Math.min(1, (s - a) / ramp)), Math.max(0, Math.min(1, (b - s) / ramp)));
// sa mạc khô: mưa / giông nhạt dần rồi tắt hẳn khi vào vùng sa mạc (theo đoạn chuyển tiếp giữa 2 vùng)
const dryK = (s) => { const b = land.biomeAt(s); return 1 - ((b.a === "desert" ? 1 - b.t : 0) + (b.b === "desert" ? b.t : 0)); };
// Bão lớn: mỗi chặng 1 cơn dài 1,5 - 2 km ở khoảng giữa chặng (tránh sa mạc), mưa gấp 5 lần, sét đánh liên tục (đặt khi bắt đầu chặng)
let bigStorm = null;
function planBigStorm() {
  let r0 = (SEED * 97 + TRIP) % 2147483647 || 7;
  const rr = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
  let a = TRIP * (0.4 + 0.2 * rr());
  const len = 1500 + 500 * rr();
  land.ensure(a + len + 3000);
  for (let k = 0; k < 4 && dryK(a + len / 2) < 0.9; k++) a += 1500;   // rơi vào sa mạc thì dời lên trước
  bigStorm = a + len < TRIP - 300 ? [a, a + len] : [Math.max(800, TRIP - 300 - len), TRIP - 300];
}
const bigAt = (s) => (bigStorm ? bump(s, bigStorm[0], bigStorm[1], 350) * dryK(s) : 0);
const rainAt = (s) => Math.max((window.MS_RAIN ?? 0) + rainy.reduce((m, [a, b]) => Math.max(m, bump(s, a, b)), 0) * dryK(s), 5 * bigAt(s));
// Giông: cứ 2 đoạn mưa thì 1 đoạn có sét (lốc xoáy có thể xuất hiện ở đồng cỏ / đường quê / đường lớn)
const stormAt = (s) => (window.MS_STORM ?? 0) + rainy.reduce((m, [a, b], i) => (i % 2 ? m : Math.max(m, bump(s, a + 200, b - 200, 400))), 0) * dryK(s) + 3 * bigAt(s);   // (bão lớn: sét dày gấp ~3)
// Đoạn gió to (khô): 1 - 2 km, cách nhau 5 - 9 km; sa mạc luôn có gió nhẹ
const windy = [];
{ let r0 = SEED * 53 % 2147483647 || 5; const rr = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
  for (let s = 1500 + rr() * 3000; s < 60000; s += 5000 + rr() * 4000) { const len = 1000 + rr() * 1000; windy.push([s, s + len]); s += len; } }
const windAt = (s, zone) => Math.min(1, (window.MS_WIND ?? 0) + 0.12 + (zone === "desert" ? 0.25 : 0) + 0.6 * windy.reduce((m, [a, b]) => Math.max(m, bump(s, a, b)), 0) + 0.75 * stormAt(s));
const road = land.road;
for (let i = 0; i < 40 && land.tileCount < 9; i++) land.update(0, 0, 50);   // dựng sẵn mặt đất quanh điểm xuất phát
const stations = {};
const LIM = Infinity;

// ---------- Xe của bé ----------
// Đặt xe ở làn bên phải, quay theo chiều con đường tại quãng đường s
function spotOnRoad(s) {
  const p = road.at(s), [dx, dz] = p.dir, lane = Math.max(1.9, p.halfW / 2);
  return { x: p.x - dz * lane, z: p.z + dx * lane, yaw: yawOf(dx, dz) };   // bên phải theo chiều đi = (-dz, dx)
}
let car = null, cam = null, dmg = null;
let parts = null, combat = null, upg = null, ck = null;     // ck: máy quay trong xe + gương chiếu hậu (cockpit.js)                 // nâng cấp gara: đồ gắn trên xe, súng / chiêu nổ, cấp từng bộ phận
// ---------- Âm thanh: tiếng máy theo loại xe, mưa, gió, còi (sound.js) ----------
const snd = createSound();
const engineOf = (key) => (["ev", "vf3"].includes(key) ? "ev" : key === "scooter" ? "bike" : ["supercar", "luxury", "police", "ambulance", "rx7"].includes(key) ? "car" : "truck");
const soundBtn = $("ms-sound");
const drawSoundBtn = () => { soundBtn.textContent = snd.muted ? "🔇" : "🔊"; };
soundBtn.onclick = (e) => { e.currentTarget.blur(); snd.start(); snd.muted = !snd.muted; drawSoundBtn(); };
drawSoundBtn();
function useVehicle(key, s = 30) {
  let item = VEHICLES.find((v) => v.key === key) || VEHICLES[0];
  if (item.player && !placeOk(item.key)) item = VEHICLES.find((v) => v.key === "tanker");   // xe GLB tải lỗi: dùng tạm xe bồn
  const at = car ? { x: car.root.position.x, z: car.root.position.z, yaw: car.yaw } : spotOnRoad(s);
  car && car.dispose();
  dmg && dmg.dispose();
  car = createPlayerCar({ scene: stage.scene, land, item, ...at, bounds: LIM, others: () => traffic.others() });
  car.onBump(onBump);
  dmg = createDamage(car);                             // hư hại 5 mức (damage.js)
  sky.headlight(car.root, car.state.L);                // đèn pha tự bật khi trời tối / mưa to
  cam = chaseCamera(stage, car, { heightAt: land.camFloor, ceilingAt: land.ceilingAt, orbitOff: () => !!garageOpen || startEl && !startEl.hidden });   // (trong hầm: camera dưới trần hầm)
  parts = null; applyUpgrades(item.key);
  $("ms-car").value = item.key;
  snd.engine(engineOf(item.key));
}
const select = $("ms-car");
function placeOk(key) { try { return !!VEHICLE_MAKERS[key]; } catch { return false; } }
VEHICLES.forEach((v) => select.add(new Option(v.vi, v.key)));
select.onchange = () => { useVehicle(select.value); select.blur(); };
useVehicle((() => { try { return JSON.parse(sessionStorage.getItem("ms-pick") || "null")?.car; } catch { return null; } })() || (resume && resume.car) || "tanker");   // dựng ngay xe đã chọn ở bảng (không dựng xe bồn rồi đổi)

// Đưa xe về lại giữa đường gần nhất (khi bị kẹt)
$("ms-reset").onclick = (e) => {
  e.currentTarget.blur();
  const p = road.project(car.root.position.x, car.root.position.z);
  const at = spotOnRoad(p ? p.s : 0);
  car.teleport(at.x, at.z, at.yaw);
  cam.snap();
};

// ---------- Xe chạy ngược chiều: lấy ngẫu nhiên trong các xe chạy trên đường được (bỏ máy xúc, xe cẩu) ----------
// xe chạy qua lại trên đường ngang ở cầu vượt (chỉ làm cảnh)
await loadStep(64, "Xe cộ trên đường");
const crossCars = createCrossTraffic({ scene: stage.scene, items: VEHICLES.filter((v) => !v.player && !["excavator", "crane", "tow"].includes(v.key)), make: (it, sc) => placeVehicle(it, sc) });
const traffic = createRoadTraffic({ scene: stage.scene, road, items: VEHICLES.filter((v) => !v.player && !["excavator", "crane"].includes(v.key)), max: 3 });

// ---------- Trạm câu hỏi ----------
const zoneKey = (s) => { const b = land.biomeAt(s); return b.t < 0.5 ? b.a : b.b; };
// (tránh đặt chướng ngại vật sát giao lộ: mảng vị trí giao lộ được cập nhật khi đường dài thêm)
const junctionS = [], quizAvoid = [];         // quizAvoid: giao lộ + trạm ven đường + cầu (trạm câu hỏi không đặt trong sân trạm, trên cầu)
let placeN = 0, riverN = 0, overN = 0;
const syncJunctions = () => {
  while (junctionS.length < land.junctions.length) { junctionS.push(land.junctions[junctionS.length].s); quizAvoid.push(junctionS[junctionS.length - 1]); }
  while (placeN < land.places.length) quizAvoid.push(land.places[placeN++].s);
  while (riverN < land.rivers.length) { const rv = land.rivers[riverN++]; for (let s = rv.s0; s <= rv.s1; s += 100) quizAvoid.push(s); }
  while (overN < land.overs.length) { const o = land.overs[overN++]; for (let s = o.s0; s <= o.s1; s += 100) quizAvoid.push(s); crossCars.add(o.pts); }
};
syncJunctions();
// khoảng 3 km (2,7 - 3,3 km) mới có 1 trạm câu hỏi
await loadStep(70, "Trạm câu hỏi và chướng ngại vật");
const obstacles = createObstacles({ scene: stage.scene, road, land, zoneOf: zoneKey, seed: SEED, glb: MON_OK ? GLB_ANIMALS : [], avoid: quizAvoid, avoidGap: 120, every: 3000, spread: 0.2, start: 2800, ...(APOC ? { only: "camp", boardText: "🏕️ TRẠI TIẾP TẾ" } : {}) });   // tận thế: trạm câu hỏi = cổng trại tiếp tế
// ---------- Chở khách: xe buýt đón ở trạm + người vẫy dọc đường; xe Grab chỉ đón người vẫy dọc đường ----------
// (RIDE: xe chở khách - missions_data.js)
const pax = createPassengers({ scene: stage.scene, road, land, seed: SEED,
  avoid: (s, gap) => junctionS.some((q) => Math.abs(q - s) < gap + 40) || land.places.some((pl) => Math.abs(pl.s - s) < 90 + gap / 2) || obstacles.list.some((o) => Math.abs(o.s - s) < gap) || land.rivers.some((rv) => s > rv.s0 - gap && s < rv.s1 + gap) || land.overs.some((o) => s > o.s0 - gap && s < o.s1 + gap) });
let rideCar = null, ride = null, riders = [], booking = null, paxBusy = false, pendingRide = null;
const paxEl = $("ms-pax");
// Cửa lên xuống bên phải xe (xe buýt: cửa trước) + hướng đi ra lề
function doorAt() {
  const h = car.root.rotation.y, fx = Math.cos(h), fz = -Math.sin(h), rx = -fz, rz = fx;
  const half = car.state.W / 2 + 0.5, fwd = ride.mode === "bus" ? car.state.L * 0.35 : 0, cp = car.root.position;
  return { door: { x: cp.x + rx * half + fx * fwd, z: cp.z + rz * half + fz * fwd }, out: [rx, rz] };
}
// Xe buýt tới trạm: khách tới nơi xuống trước (+1 tiền vàng mỗi người), rồi người chờ lên (xuống ở 1 - 3 trạm sau)
function busAt(st) {
  const off = riders.filter((r) => r.dest <= st.i).length, on = Math.min(st.waiting, ride.cap - (riders.length - off));
  if (!off && !on) return;
  const { door, out } = doorAt();
  paxBusy = true;
  riders = riders.filter((r) => r.dest > st.i);
  if (off) voice.say(PHRASES.paxOff, "off" + st.i);
  pax.alight(off, door, out, () => {
    if (off) { reward(off, "Chở khách xe buýt"); goalAdd("bus", off); }
    if (on) voice.say(PHRASES.paxOn, "on" + st.i);
    pax.board(st, on, door, (n) => { for (let k = 0; k < n; k++) riders.push({ dest: st.i + 1 + Math.floor(Math.random() * 3) }); paxBusy = false; });
  });
}
// Đón người vẫy dọc đường: xe buýt chở tới 1 - 3 trạm phía trước; Grab chở tới điểm trả cách 1 - 3 km (cọc xanh bên đường)
function pickWaver(w, s) {
  const { door } = doorAt(), n = Math.min(w.waiting, ride.cap - riders.length);
  if (!n) return;
  paxBusy = true;
  voice.say(PHRASES.paxOn, "w" + w.id);
  pax.board(w, n, door, (got) => {
    paxBusy = false;
    if (ride.mode === "rescue") { reward(3 * got, "Cứu người sống sót"); goalApoc("rescued", got); voice.say({ icon: "🆘", en: "Survivors rescued!", vi: `Đã cứu ${got} người sống sót!` }); return; }
    if (ride.mode === "bus") {
      const next = Math.max(0, pax.stops.findIndex((q) => q.s > s));
      for (let k = 0; k < got; k++) riders.push({ dest: next + Math.floor(Math.random() * 3) });
      return;
    }
    // điểm trả không vượt quá vạch đích; gần đích (còn dưới 1,3 km) thì trả ngay tại đích
    addBooking(got, s, TRIP - s < 1300 ? TRIP : Math.min(TRIP, s + 1000 + Math.random() * 2000));
    for (let k = 0; k < got; k++) riders.push({ dest: -1 });
  });
}
// Chuyến Grab: cọc xanh ở điểm trả khách (bên phải đường)
function addBooking(n, from, dest) {
  land.ensure(dest + 100);
  const p = road.at(dest), x = p.x - p.dir[1] * (p.halfW + 1.5), z = p.z + p.dir[0] * (p.halfW + 1.5);
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 12), new THREE.MeshStandardMaterial({ color: 0x2ee66b, emissive: 0x1a8f40, emissiveIntensity: 0.8 }));
  mark.rotation.x = Math.PI; mark.position.set(x, p.y + 3.2, z);
  stage.scene.add(mark);
  booking = { n, from, dest, x, z, mark };
}
function grabDrop() {
  const { door, out } = doorAt(), b = booking, fare = Math.max(1, Math.round((b.dest - b.from) / 500));
  paxBusy = true; booking = null; riders = [];
  stage.scene.remove(b.mark); b.mark.geometry.dispose();
  voice.say(PHRASES.paxOff, "grabOff");
  goalAdd("grab", 1);                                          // tính chuyến ngay (về đích là chấm điểm luôn, không chờ khách xuống xong)
  pax.alight(b.n, door, out, () => { reward(fare, "Chở khách Grab"); paxBusy = false; });
}
function rideTick(s) {
  if (car !== rideCar) {                                             // đổi xe: khách cũ xuống hết (không tính tiền)
    rideCar = car; ride = APOC ? { mode: "rescue", cap: 99 } : RIDE[$("ms-car").value] || null; riders = []; paxBusy = false;   // tận thế: xe nào cũng đón người sống sót
    if (booking) { stage.scene.remove(booking.mark); booking = null; }
  }
  if (pendingRide && ride) {                                          // đi tiếp hành trình: khách đang ngồi trên xe lúc thoát
    riders = pendingRide.riders.map((r) => ({ dest: r.dest }));
    if (pendingRide.booking && ride.mode !== "bus") addBooking(pendingRide.booking.n, pendingRide.booking.from, pendingRide.booking.dest);
  }
  pendingRide = null;
  paxEl.hidden = !ride;
  if (!ride) return;
  paxEl.textContent = ride.mode === "rescue" ? `🆘 Đã cứu: ${goal.rescued || 0} người` : ride.mode === "bus" ? `🚌 Khách: ${riders.length}/${ride.cap}`
    : booking ? `🚕 Chở ${booking.n} khách · còn ${(Math.abs(booking.dest - s) / 1000).toFixed(1)} km` : "🚕 Grab: đón người vẫy xe 🙋";
  // báo trước: trạm xe buýt, người vẫy xe, điểm trả khách
  if (ride.mode === "bus") { const st = pax.stops.find((q) => q.s > s + 60 && q.s - s < 220); if (st) voice.say(PHRASES.busStop, "bs" + st.i); }
  if (ride.mode === "rescue") { const w = pax.wavers.find((q) => q.waiting && q.s > s + 40 && q.s - s < 200); if (w) voice.say({ icon: "🆘", en: "Survivors ahead! Stop to pick them up.", vi: "Có người sống sót vẫy cứu phía trước! Dừng xe để đón." }, "sv" + w.id); }
  else if (ride.mode === "grab" ? !booking : riders.length < ride.cap) { const w = pax.wavers.find((q) => q.waiting && q.s > s + 40 && q.s - s < 180); if (w) voice.say(PHRASES.needRide, "wv" + w.id); }
  if (booking && booking.dest - s > 40 && booking.dest - s < 180) voice.say(PHRASES.dropAhead, "drop" + Math.round(booking.dest));
  if (paxBusy || blocking || Math.abs(car.state.speed) > 0.8) return;
  const cp = car.root.position, R = car.state.L / 2 + 8;
  if (ride.mode === "bus") {
    const st = pax.stops.find((q) => Math.hypot(q.x - cp.x, q.z - cp.z) < R);
    if (st) { busAt(st); return; }
  } else if (booking) {
    if (Math.hypot(booking.x - cp.x, booking.z - cp.z) < R) grabDrop();
    return;
  }
  const w = pax.near(pax.wavers, cp.x, cp.z, R);
  if (w) pickWaver(w, s);
}
const quizEl = $("ms-quiz"), quizBox = $("ms-quiz-box"), btnNext = $("ms-quiz-next"), btnGo = $("ms-quiz-go");
const bank = {};                 // môn -> danh sách câu hỏi
Promise.all(Object.keys(SUBJECTS).map(async (k) => { bank[k] = await loadQuestions(k); }));
const asked = new Set();
let SUBJ = "mix";                // môn đã chọn ở màn chọn nhiệm vụ ("mix" = trộn cả 3 môn)
function pickQuestion() {
  const subs = Object.keys(bank).filter((k) => bank[k] && bank[k].length && (SUBJ === "mix" || k === SUBJ));
  if (!subs.length) return null;
  const list = bank[subs[Math.floor(Math.random() * subs.length)]];
  for (let i = 0; i < 30; i++) { const q = list[Math.floor(Math.random() * list.length)]; if (!asked.has(q.id)) { asked.add(q.id); return q; } }
  return list[Math.floor(Math.random() * list.length)];
}
// Mỗi trạm phải trả lời đúng QUIZ_NEED câu; xe tự dừng khi chướng ngại vật còn cách STOP_AHEAD m phía trước, báo trước từ WARN_AHEAD m
const QUIZ_NEED = 5, STOP_AHEAD = 40, WARN_AHEAD = 160;
let blocking = null, got = 0, nextTimer = null;
function drawDots() {
  $("ms-quiz-dots").innerHTML = `Câu ${Math.min(got + 1, QUIZ_NEED)}/${QUIZ_NEED} ` + Array.from({ length: QUIZ_NEED }, (_, i) => `<i class="${i < got ? "on" : ""}"></i>`).join("");
}
function ask() {
  btnNext.hidden = btnGo.hidden = true;
  clearTimeout(nextTimer);
  drawDots();
  const q = pickQuestion();
  if (!q) { quizBox.textContent = "Đang tải câu hỏi..."; setTimeout(ask, 500); return; }
  renderQuestion(quizBox, q, {
    onDone: ({ correct }) => {
      if (started) { stats.answered++; if (correct) stats.correct++; }
      if (correct) {
        got++;
        reward(1, "Trả lời đúng câu hỏi");
        drawDots();
        if (got < QUIZ_NEED) { voice.say(PHRASES.good); nextTimer = setTimeout(ask, 1600); return; }   // chưa đủ: tự sang câu tiếp
        voice.say(PHRASES.correct);
        obstacles.clear(blocking);
        if (APOC) { reward(3, "Giao tiếp tế cho trại"); goalApoc("camps", 1); voice.say({ icon: "🏕️", en: "The camp gate is open. Supplies delivered!", vi: "Cổng trại đã mở. Giao hàng tiếp tế xong!" }); }
        btnGo.hidden = false;
        btnGo.focus();
        updatePassed();
      } else { btnNext.hidden = false; voice.say(PHRASES.tryAgain); }
    },
  });
}
function block(o) {
  blocking = o; got = 0;
  qwarnEl.hidden = true;
  car.stop();
  input.enabled = false;
  $("ms-quiz-title").textContent = o.title;
  quizEl.hidden = false;
  voice.say({ en: o.en, vi: o.vi });
  ask();
}
btnNext.onclick = ask;
// Báo trước trạm câu hỏi phía trước (bảng vàng + đọc to 1 lần); trả về trạm cần dừng nếu đã tới gần STOP_AHEAD m
const qwarnEl = $("ms-qwarn");
function quizAhead(s) {
  const o = obstacles.list.find((q) => !q.cleared && q.s > s - 2 && q.s - s < WARN_AHEAD);
  if (!o) { qwarnEl.hidden = true; return null; }
  const d = Math.max(0, Math.round(o.s - s));
  qwarnEl.hidden = !!blocking;
  qwarnEl.textContent = `❓ Trạm câu hỏi phía trước · còn ${d} m · trả lời ${QUIZ_NEED} câu để đi tiếp`;
  if (d > STOP_AHEAD) voice.say(PHRASES.quizAhead, "qa" + o.id);
  return d <= STOP_AHEAD + car.state.L / 2 ? o : null;
}
btnGo.onclick = () => { quizEl.hidden = true; blocking = null; input.enabled = true; btnGo.blur(); };
function updatePassed() {
  const done = obstacles.list.filter((o) => o.cleared).length;
  $("ms-passed").textContent = `❓ Trạm câu hỏi: ${done} / ${obstacles.list.length}`;
}
updatePassed();
traffic.onHonk(() => { voice.warn("honk"); snd.horn(); });

// ---------- Va chạm: báo bằng chữ ----------
const voice = createAnnouncer($("ms-toast"));
function onBump({ type, speed }) {
  const n = type === "water" ? 0 : dmg.hit(speed);
  if (!n) { voice.warn(type); return; }
  const I = dmg.info;
  if (dmg.level >= 4) voice.say(PHRASES.broken, "broken");
  else voice.say({ icon: "💥", en: `Oh no! The car is ${I.en.toLowerCase()}.${dmg.level >= 3 ? " Find a repair shop." : ""}`, vi: `Ối! Xe bị ${I.vi.toLowerCase()} rồi.${dmg.level >= 3 ? " Tìm trạm sửa xe nhé!" : ""}` });
}

// ---------- Bảng đồng hồ + bản đồ nhỏ (đường quanh xe, bắc ở trên, 1 khung = 3 km) ----------
const mini = $("ms-mini"), mctx = mini.getContext("2d");
const MS = mini.width, SPAN = 3000, ms = MS / SPAN;
const ROAD_COLOR = { road: "#495057", highway: "#212529", small: "#868e96", dirt: "#7a5a32", desert: "#8d7b62" };
function drawMini() {
  const cx = car.root.position.x, cz = car.root.position.z;
  const toMini = (x, z) => [MS / 2 + (x - cx) * ms, MS / 2 + (z - cz) * ms];
  const b = land.biomeAt(car.state.road ? car.state.road.s : 0);
  mctx.fillStyle = { desert: "#ead39d", canyon: "#c98a5a", ruins: "#6f6a4a", dream: "#b9a3d9", dead: "#77735f", mountain: "#9aaa80", forest: "#7fa860", coast: "#e9d8a6" }[b.t < 0.5 ? b.a : b.b] || "#a9cf7a";
  mctx.fillRect(0, 0, MS, MS);
  const sNow = car.state.road ? car.state.road.s : 0, S = road.samples;
  let i0 = Math.max(0, Math.floor((sNow - SPAN) / 4)), i1 = Math.min(S.length - 1, Math.floor((sNow + SPAN) / 4));
  mctx.lineJoin = "round"; mctx.lineCap = "round"; mctx.strokeStyle = "#4dabf7";
  land.rivers.forEach((rv) => {                                      // sông: vẽ theo tim sông, bề rộng theo tỉ lệ bản đồ
    if (Math.abs(rv.sC - sNow) > SPAN * 2) return;
    mctx.lineWidth = Math.max(3, rv.width * ms);
    mctx.beginPath();
    for (let u = -3500; u <= 3500; u += 70) mctx[u === -3500 ? "moveTo" : "lineTo"](...toMini(...rv.center(u)));
    mctx.stroke();
  });
  mctx.lineWidth = 2; mctx.strokeStyle = "#868e96";
  land.overs.forEach((o) => {                                        // đường ngang ở cầu vượt
    if (Math.abs(o.sC - sNow) > SPAN * 2) return;
    mctx.beginPath(); mctx.moveTo(...toMini(o.pts[0].x, o.pts[0].z)); mctx.lineTo(...toMini(o.pts[o.pts.length - 1].x, o.pts[o.pts.length - 1].z)); mctx.stroke();
  });
  mctx.lineWidth = 3; mctx.lineCap = "butt";
  for (let i = i0; i < i1; i += 3) {
    const a = S[i], c = S[Math.min(i1, i + 3)];
    mctx.strokeStyle = a.s < sNow ? "#adb5bd" : ROAD_COLOR[a.type] || "#495057";
    mctx.beginPath(); mctx.moveTo(...toMini(a.x, a.z)); mctx.lineTo(...toMini(c.x, c.z)); mctx.stroke();
  }
  mctx.font = "14px sans-serif"; mctx.textAlign = "center"; mctx.textBaseline = "middle";
  land.places.forEach((pl) => { if (Math.abs(pl.s - sNow) < SPAN) mctx.fillText({ repair: "🔧", rescue: "🚨" }[pl.kind] || "⛽", ...toMini(pl.ox, pl.oz)); });
  obstacles.list.forEach((o) => {
    if (Math.abs(o.s - sNow) > SPAN) return;
    const [ox, oy] = toMini(o.x, o.z);
    mctx.fillStyle = o.cleared ? "#52b788" : "#ffb703";
    mctx.beginPath(); mctx.arc(ox, oy, 3.5, 0, Math.PI * 2); mctx.fill();
  });
  if (ride) {                                                        // chở khách: trạm xe buýt, người vẫy xe, điểm trả khách Grab
    if (ride.mode === "bus") pax.stops.forEach((st) => { if (Math.abs(st.s - sNow) < SPAN) mctx.fillText("🚏", ...toMini(st.x, st.z)); });
    pax.wavers.forEach((w) => { if (w.waiting && Math.abs(w.s - sNow) < SPAN) mctx.fillText("🙋", ...toMini(w.x, w.z)); });
    if (booking) mctx.fillText("📍", ...toMini(booking.x, booking.z));
  }
  mctx.save();
  mctx.translate(MS / 2, MS / 2); mctx.rotate(-car.yaw);
  mctx.fillStyle = "#e63946"; mctx.strokeStyle = "#fff"; mctx.lineWidth = 2;
  mctx.beginPath(); mctx.moveTo(9, 0); mctx.lineTo(-6, -6); mctx.lineTo(-3, 0); mctx.lineTo(-6, 6); mctx.closePath();
  mctx.fill(); mctx.stroke();
  mctx.restore();
}
// ---------- Ngã 3, ngã 4: chỉ đường trước 200 m, đèn giao thông, đi sai đường ----------
const NAV = { left: ["⬅️", "Rẽ trái", "Turn left"], right: ["➡️", "Rẽ phải", "Turn right"], straight: ["⬆️", "Đi thẳng", "Go straight"] };
const navEl = $("ms-nav"), lightEl = $("ms-light");
let lastS = 0, waitedRed = null;
// Xe ngược chiều (chạy theo chiều s giảm) gặp đèn đỏ: vạch dừng của nó ở phía sau tâm giao lộ
function redAt(sFront) {
  return land.junctions.some((j) => sFront > j.s + j.stop - 2 && sFront < j.s + j.stop + 10 && ["red", "yellow"].includes(land.lightState(j)));   // (đèn hỏng "flash": chạy tiếp)
}
function navigate(sNow, dt) {
  const sp = Math.abs(car.state.speed);
  const j = land.junctions.find((q) => q.s + 25 > sNow);
  const onStub = car.state.road && car.state.road.stub;
  // đi vào đường phụ (sai đường)
  if (onStub && car.state.road.along > 25) {
    navEl.hidden = false; navEl.classList.add("wrong");
    $("ms-nav-arrow").textContent = "↩️"; $("ms-nav-text").textContent = "Đi sai đường rồi! · Wrong way"; $("ms-nav-dist").textContent = "Quay lại giao lộ nhé"; lightEl.innerHTML = "";
    voice.warn("wrongWay");
    lastS = sNow;
    return;
  }
  navEl.classList.remove("wrong");
  if (!j || j.s - sNow > 400) { navEl.hidden = true; lastS = sNow; return; }
  const dist = Math.max(0, Math.round(j.s - sNow)), [icon, vi, en] = NAV[j.dir], st = land.lightState(j);
  navEl.hidden = false;
  $("ms-nav-arrow").textContent = icon;
  $("ms-nav-text").textContent = `${vi} · ${en}`;
  $("ms-nav-dist").textContent = dist > 5 ? `còn ${dist} m` : "ngay bây giờ";
  lightEl.innerHTML = ["red", "yellow", "green"].map((c) => `<i class="${c}${c === st || (st === "flash" && c === "yellow" && performance.now() % 1200 < 600) ? " on" : ""}"></i>`).join("");
  // nhắc trước 200 m và lúc sắp tới
  if (lastS < j.s - 200 && sNow >= j.s - 200) voice.turn(j.dir, 200);
  if (lastS < j.s - 45 && sNow >= j.s - 45) voice.say({ icon, en: `${en} now.`, vi: `${vi} nào!` }, "now" + j.i);
  // đèn đỏ / vàng khi tới gần vạch dừng
  const stopS = j.s - j.stop;
  if (sNow > stopS - 70 && sNow < stopS && (st === "red" || st === "yellow")) { voice.warn(st); waitedRed = j; }
  if (waitedRed === j && st === "green" && sNow < stopS + 2) { voice.warn("green"); waitedRed = null; }
  if (lastS < stopS && sNow >= stopS && st === "red" && sp > 2) { voice.warn("redRun"); stats.redRuns++; }
  lastS = sNow;
}

// ---------- Tiền vàng: bảng hiển thị + đồng tiền bay lên khi được / mất tiền ----------
const coinsEl = $("ms-coins");
onCoins((coins, delta) => {
  coinsEl.querySelector("b").textContent = coins;
  if (!delta) return;
  coinsEl.classList.remove("bump"); void coinsEl.offsetWidth; coinsEl.classList.add("bump");
  const fly = document.createElement("div");
  fly.className = "ms-coin-fly" + (delta < 0 ? " minus" : "");
  fly.textContent = `${delta > 0 ? "+" : ""}${delta} 🟡`;
  fly.style.left = `${innerWidth / 2}px`; fly.style.top = `${innerHeight * 0.38}px`;
  document.body.append(fly);
  setTimeout(() => fly.remove(), 1500);
});
getCoins();
const reward = (n, reason) => addCoins(n, reason);

// ---------- Vạch đích cuối chặng (+10 tiền vàng) ----------
let TRIP = 20000;                                       // quãng đường chặng (chọn 10 / 20 / 50 km ở màn chọn nhiệm vụ)
let finished = false, finishGate = null;
function finishLine() {
  if (finishGate || road.length < TRIP) return;
  const p = road.at(TRIP), [dx, dz] = p.dir, nx = -dz, nz = dx, w = p.halfW + 2;
  const c = document.createElement("canvas"); c.width = 512; c.height = 96;
  const g = c.getContext("2d");
  for (let i = 0; i < 32; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#fff"; g.fillRect(i * 16, j * 16, 16, 16); }
  g.fillStyle = "rgba(230,57,70,.92)"; g.fillRect(120, 14, 272, 68); g.fillStyle = "#fff"; g.font = "bold 46px Segoe UI, sans-serif"; g.textAlign = "center"; g.fillText("ĐÍCH · FINISH", 256, 64);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  finishGate = new THREE.Group();
  const pole = new THREE.MeshStandardMaterial({ color: 0xdee2e6, roughness: 0.4, metalness: 0.5 });
  [-1, 1].forEach((sd) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 6, 10), pole); m.position.set(nx * w * sd, 3, nz * w * sd); finishGate.add(m); });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, 1.6), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
  banner.position.y = 5.4; banner.rotation.y = Math.atan2(-nz, nx);                     // băng rôn căng ngang đường
  finishGate.add(banner);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(1.2, w * 2), new THREE.MeshBasicMaterial({ map: tex }));
  line.rotation.order = "YXZ"; line.rotation.set(-Math.PI / 2, Math.atan2(-dz, dx), 0); line.position.y = 0.16;
  finishGate.add(line);
  finishGate.position.set(p.x, p.y, p.z);
  stage.scene.add(finishGate);
}
// Còn bao nhiêu km tới đích + đi đúng / ngược hướng (so hướng xe chạy với chiều đường đi về đích, ngược quá 1,2 giây mới báo)
let wrongT = 0, wasWrong = false, tripT = performance.now(), tripS = 0;
function checkFinish(s) {
  tripS = s;
  const now = performance.now(), dt = Math.min(0.1, (now - tripT) / 1000); tripT = now;
  const sp = car.state.speed, h = car.root.rotation.y, k = sp < -0.5 ? -1 : 1, d = road.at(s).dir;
  const dot = (Math.cos(h) * d[0] - Math.sin(h) * d[1]) * k;
  const onStub = car.state.road && car.state.road.stub;
  wrongT = !onStub && dot < -0.3 ? wrongT + dt : 0;
  const wrong = wrongT > 1.2, left = (Math.max(0, TRIP - s) / 1000).toFixed(1);
  const tripEl = $("ms-trip");
  tripEl.textContent = finished ? "🏁 Đã tới đích!" : `🏁 Còn ${left} km · ${onStub ? "↩️ Quay lại đường chính" : wrong ? "⛔ Ngược hướng!" : "✅ Đúng hướng"}`;
  tripEl.classList.toggle("off", !finished && (wrong || !!onStub));
  if (wrong && !wasWrong) voice.say(PHRASES.wrongWay);
  wasWrong = wrong;
  finishLine();
  if (!finished && s >= TRIP - 3) {
    finished = true;
    deleteTrip(pick.car);                                  // về đích: hành trình của xe này xong, lần sau chọn xe là chặng mới
    voice.say(PHRASES.finish, "finish");
    reward(TRIP / 1000, "Hoàn thành chặng đường");        // 10 km +10, 20 km +20, 50 km +50
    if (booking && booking.dest >= TRIP) grabDrop();      // khách Grab đi tới đích: trả khách ngay tại vạch đích
    const ok = goalResult();
    goal.done = ok;
    setTimeout(() => voice.say(ok ? PHRASES.goalDone : PHRASES.goalMiss), 3500);
    setTimeout(showEnd, 6000);
  }
}

// ---------- Xăng: đồng hồ, đổ xăng ở trạm, nhắc sắp hết, gọi xe chở xăng khi hết ----------
const FULL_PRICE = 5;                                   // đổ đầy bình từ cạn: 5 tiền vàng
const fuelEl = $("ms-fuel"), btnRefuel = $("ms-refuel");
let filling = 0, fillPlace = null, lowSaid = false, emptySaid = false;
// Trạm xe đang đỗ trong sân (gần mái che, đứng yên); kind: "gas" hoặc "fix" (trạm sửa xe / trạm cứu hộ, cả 2 đều sửa được xe)
const kindOk = (pl, kind) => kind === "fix" ? pl.kind === "repair" || pl.kind === "rescue" : pl.kind === kind;
function stationHere(kind = "gas") {
  const p = car.root.position;
  return land.places.find((pl) => {
    if (!pl.model || !kindOk(pl, kind)) return false;
    const cx = pl.ox + 3.5 * Math.sin(pl.yaw), cz = pl.oz + 3.5 * Math.cos(pl.yaw);  // chỗ phục vụ trước mái che / xưởng (toạ độ mẫu: 0, 3.5)
    return Math.hypot(p.x - cx, p.z - cz) < 15 + car.state.L / 2;
  });
}
const nextStation = (s, kind = "gas") => land.places.find((pl) => kindOk(pl, kind) && pl.s > s - 20);
function fuelTick(dt, s) {
  const f = car.state.fuel;
  // đang đổ xăng: kim xăng đầy dần, số tiền trên cột bơm nhảy
  if (filling > 0) {
    car.state.fuel = Math.min(1, f + dt / 3);
    if (car.state.fuel >= 1 || Math.abs(car.state.speed) > 1) { filling = 0; if (fillPlace && fillPlace.model) fillPlace.model.userData.action = false; voice.say(PHRASES.refuel, "refuel"); }
  }
  const pl = stationHere(), still = Math.abs(car.state.speed) < 0.6;
  const cost = Math.max(1, Math.ceil((1 - f) * FULL_PRICE));
  btnRefuel.hidden = !(pl && still && f < 0.97 && !filling);
  if (!btnRefuel.hidden) btnRefuel.textContent = `⛽ Đổ xăng (${cost} 🟡)`;
  btnRefuel.onclick = async () => {
    btnRefuel.blur();
    const r = await addCoins(-cost, "Đổ xăng");
    if (!r.ok) { voice.say(PHRASES.noMoney, "noMoney"); return; }
    filling = 1; fillPlace = pl;
    if (pl.model) pl.model.userData.action = true;
  };
  // sắp hết xăng / hết xăng
  if (f < 0.2 && !lowSaid) { lowSaid = true; voice.warn("lowFuel"); }
  if (f > 0.5) { lowSaid = false; emptySaid = false; }
  if (f <= 0 && !emptySaid) { emptySaid = true; voice.warn("noFuel"); }
  // đồng hồ xăng
  fuelEl.querySelector("b").style.width = `${Math.round(car.state.fuel * 100)}%`;
  fuelEl.classList.toggle("low", car.state.fuel < 0.2);
  const ns = nextStation(s);
  fuelEl.querySelector("small").textContent = `${Math.round(car.state.fuel * 100)}%${ns && car.state.fuel < 0.45 ? ` · trạm xăng còn ${((ns.s - s) / 1000).toFixed(1)} km` : ""}`;
  // nhắc có trạm xăng phía trước (khi xăng dưới một nửa)
  if (ns && car.state.fuel < 0.5 && ns.s - s < 400 && ns.s - s > 300) voice.say(PHRASES.gasStation, "gas" + ns.i);
}

// ---------- Hư hại + trạm sửa xe ----------
let coinsNow = 0;
onCoins((c) => { coinsNow = c; });
const btnRepair = $("ms-repair"), dmgEl = $("ms-damage");
// áp cấp nâng (gara.js) vào xe đang lái: đồ gắn trên xe, tốc độ / tăng tốc / bám đường / quãng đường mỗi bình, súng, chiêu nổ, cản đâm quái
function applyUpgrades(key = select.value, override = null) {           // override: bộ đồ xem thử trong gara (không lưu)
  if (!car) return;
  parts && parts.dispose();
  upg = override || getLoadout(key);
  if (APOC && !upg.roof) upg = { ...upg, roof: "roof-1" };                  // tận thế: chưa lắp súng thì cấp phát tạm súng máy M1 (không lưu)
  const S = statsOf(upg), items = Object.fromEntries(Object.entries(upg).map(([k, id]) => [k, ITEM[id] || null]));
  car.state.mods = { top: S.top, accel: S.accel, grip: S.grip };
  car.state.range0 ??= car.state.range; car.state.range = car.state.range0 * S.range;
  parts = buildCarParts(car, items);
  if (combat) { combat.setCar(car, parts, S, dmg); mons.ram = { k: S.ram, slow: S.ramSlow }; }
  if (ck && ck.on) ck.enter(car, parts && parts.profile);                                     // đồ mới (lốp to nâng thân xe): đo lại chỗ mắt
  $("ms-fire").hidden = !S.gun; $("ms-blast").hidden = !combat || !combat.hasBlast;
  $("ms-blast").textContent = { blast: "💥", shield: "🛡️", smoke: "💨", nitro: "🚀", oil: "🛢️", mine: "💣", repair: "🔧" }[S.special && S.special.kind] || "💥";
}
function armsHud() {
  const b = $("ms-blast");
  if (b.hidden) return;
  const r = combat.blastReady;
  b.style.background = r >= 1 ? "" : `conic-gradient(#1c7ed6 ${r * 360}deg, #495057 0)`;
  b.classList.toggle("ready", r >= 1);
}
function repairTick(dt, s) {
  dmg.update(dt);
  $("ms-garage").hidden = !(stationHere("fix") && Math.abs(car.state.speed) < 0.6) || !!garageOpen;
  const I = dmg.info;
  dmgEl.textContent = `${I.icon} Xe: ${I.vi}${dmg.level ? ` (${Math.round(I.speed * 100)}% tốc độ)` : ""}`;
  const pl = stationHere("fix"), still = Math.abs(car.state.speed) < 0.6, cost = I.cost;
  const free = coinsNow < cost && dmg.level >= 3;                 // không đủ tiền mà xe hư nặng: sửa tạm miễn phí về mức 2
  btnRepair.hidden = !(pl && still && dmg.level > 0);
  if (!btnRepair.hidden) btnRepair.textContent = free ? "🔧 Sửa tạm miễn phí" : `🔧 Sửa xe (${cost} 🟡)`;
  btnRepair.onclick = async () => {
    btnRepair.blur();
    if (free) { dmg.repair(2); voice.say(PHRASES.tempFix, "tempFix"); return; }
    const r = await addCoins(-cost, "Sửa xe: " + I.vi);
    if (!r.ok) { voice.say(PHRASES.noMoney, "noMoney"); return; }
    dmg.repair(0);
    voice.say(PHRASES.fixed, "fixed");
  };
  // nhắc trạm sửa xe phía trước khi xe đang hư
  const ns = nextStation(s, "fix");
  if (ns && dmg.level >= 2 && ns.s - s < 400 && ns.s - s > 300) voice.say(PHRASES.repairShop, "repair" + ns.i);
}

// ---------- Gọi cứu hộ: xe cứu hộ tới kéo về trạm sửa xe / trạm cứu hộ gần nhất, phía trước hay phía sau đều được (tow.js) ----------
const fadeEl = $("ms-fade"), phone = $("ms-phone");
const tow = createTowService({ scene: stage.scene, road, land, item: VEHICLES.find((v) => v.key === "tow") || { key: "tow" }, fade: (on) => fadeEl.classList.toggle("on", on) });
phone.onclick = async () => {
  phone.blur();
  if (tow.busy || blocking) return;
  const pr = road.project(car.root.position.x, car.root.position.z);
  const s0 = pr ? pr.s : 0;
  land.ensure(s0 + 2500);                                       // dựng đường tới trước ~2,5 km để thấy cả trạm phía trước
  const shops = land.places.filter((pl) => kindOk(pl, "fix") && pl.s < TRIP);
  const shop = shops.reduce((b, pl) => (!b || Math.abs(pl.s - s0) < Math.abs(b.s - s0) ? pl : b), null);
  await addCoins(-3, "Gọi cứu hộ", { debt: true });
  car.stop();
  input.enabled = false;
  voice.say(PHRASES.towCalled, "towCalled");
  tow.call(car, shop, {
    onArrive: () => voice.say(PHRASES.towHere, "towHere"),
    onDone: () => {
      input.enabled = true;
      car.state.fuel = Math.max(car.state.fuel, 0.35);          // tiện đổ thêm ít xăng
      cam.snap();
      voice.say(PHRASES.towDone, "towDone");
    },
  });
};
function phoneTick() {
  phone.disabled = tow.busy;
  phone.classList.toggle("ring", !tow.busy && (dmg.level >= 4 || car.state.fuel <= 0));
}

// ---------- Thời tiết, ngày đêm: đọc to khi đổi + đồng hồ ----------
let wasRain = false, wasNight = false, wasDusk = false, bigWarned = false, gustWarned = false;
function weatherVoice() {
  const r = sky.rain, n = sky.night;
  if (!wasRain && r > 0.35) { wasRain = true; voice.say(PHRASES.rain, "rain"); }
  const s = tripS;                                                // sắp vào bão lớn (còn 100 - 600 m): nhắc 1 lần
  if (bigStorm && started && !bigWarned && s > bigStorm[0] - 600 && s < bigStorm[0] - 100) { bigWarned = true; voice.say(PHRASES.bigStorm); }
  if (wasRain && r < 0.08) { wasRain = false; voice.say(PHRASES.rainStop, "rainStop"); }
  if (!wasDusk && sky.phase === "dusk") { wasDusk = true; voice.say(PHRASES.dusk, "dusk"); }
  if (!wasNight && n > 0.6) { wasNight = true; voice.say(PHRASES.night, "night"); }
  if (wasNight && n < 0.3) { wasNight = false; wasDusk = false; voice.say(PHRASES.morning, "morning"); }
}

// Vào vùng mới: hiện + đọc tên vùng
let zoneNow = null;
// Sắp tới cầu qua sông (còn 150 - 400 m): nhắc 1 lần mỗi cầu
function checkRiver(s) {
  const rv = land.rivers.find((r) => r.b0 - s > 150 && r.b0 - s < 400);
  if (rv) voice.say(rv.tunnel ? PHRASES.tunnel : rv.big ? PHRASES.bigBridge : PHRASES.bridge, "river" + rv.i);
  const o = land.overs.find((q) => q.sC - s > 200 && q.sC - s < 450);
  if (o) voice.say(o.kind === "fly" ? PHRASES.flyover : PHRASES.underpass, "over" + o.i);
}
function checkZone(s) {
  const k = zoneKey(s);
  if (k === zoneNow) return;
  zoneNow = k;
  const B = BIOMES[k];
  $("ms-zone").textContent = `📍 ${B.vi} · ${B.en}`;
  voice.say({ icon: "📍", en: `Welcome to the ${B.en.toLowerCase()}.`, vi: `Chào mừng tới vùng ${B.vi.toLowerCase()}.` }, "zone-" + k);
}

// Nhãn tên điểm dừng (chỉ hiện khi ở gần)
const pins = Object.entries(stations).map(([k, s]) => {
  const el = document.createElement("div");
  el.className = "ms-pin";
  el.textContent = NAMES[k] || k;
  document.body.append(el);
  return { el, p: new THREE.Vector3(s.x + s.nx * 12, s.y + 7, s.z + s.nz * 12) };
});
const tmpV = new THREE.Vector3(), tmpShake = new THREE.Vector3();
function drawPins() {
  const r = stage.renderer.domElement.getBoundingClientRect();
  pins.forEach(({ el, p }) => {
    const far = p.distanceTo(car.root.position) > 500;
    tmpV.copy(p).project(stage.camera);
    const on = !far && tmpV.z < 1 && Math.abs(tmpV.x) < 1.1 && Math.abs(tmpV.y) < 1.1;
    el.style.display = on ? "" : "none";
    if (on) { el.style.left = `${r.left + (tmpV.x + 1) / 2 * r.width}px`; el.style.top = `${r.top + (1 - tmpV.y) / 2 * r.height}px`; }
  });
}

// ---------- Vòng lặp ----------
const input = createDriveInput(document.body);
const speedEl = $("ms-speed"), roadEl = $("ms-road");
let hudT = 0;
// ---------- Gió, giông sét, lốc xoáy (weather.js) ----------
await loadStep(78, "Thời tiết");
const wx = createWeather({ scene: stage.scene });
const splash = createMudSplash(stage.scene);
const mist = createValleyMist(stage.scene);                                // sương mù thung lũng vùng đèo (mist.js)                               // bánh xe văng bùn trên đường đất (mud.js)
wx.onLightning((dist, power) => snd.thunder(dist / 340, power));          // tiếng sấm tới chậm hơn tia sét (âm thanh đi ~340 m/s)
// Chỗ xuất hiện lốc: phía trước 220 - 320 m, lệch khỏi đường 70 - 110 m (đoạn biển: bên phải, phía đất liền), trôi ngược về phía xe
function spawnTwister(kind) {
  const pr = car.state.road;
  if (!pr) return null;
  const s = pr.s + 220 + Math.random() * 100;
  if (s > road.length - 50) return null;
  const p = road.at(s), side = zoneKey(s) === "coast" || Math.random() < 0.5 ? 1 : -1, lat = 70 + Math.random() * 40;
  const x = p.x - p.dir[1] * lat * side, z = p.z + p.dir[0] * lat * side;
  voice.say(kind === "tornado" ? PHRASES.tornado : PHRASES.dustDevil, "tw" + Math.round(s));
  return { x, y: land.heightAt(x, z), z, dx: -p.dir[0] * 0.9 + -p.dir[1] * side * 0.15, dz: -p.dir[1] * 0.9 + p.dir[0] * side * 0.15 };
}
let stormSaid = false, windSaid = false, windNow = 0;
function weatherTick(dt) {
  const s = car.state.road ? car.state.road.s : 0, zone = zoneKey(s), storm = stormAt(s);
  windNow = windAt(s, zone);
  wx.update(dt, { at: car.root.position, wind: windNow, storm, zone, ground: land.heightAt, spawnTwister: started ? spawnTwister : null, ahead: [Math.cos(car.root.rotation.y), -Math.sin(car.root.rotation.y)] });
  sky.wind.x = wx.windDir[0] * windNow * 14; sky.wind.z = wx.windDir[1] * windNow * 14;
  if (!stormSaid && storm > 0.5) { stormSaid = true; voice.say(PHRASES.storm, "storm"); }
  if (storm < 0.1) stormSaid = false;
  if (!windSaid && windNow > 0.6 && storm < 0.3) { windSaid = true; voice.say(PHRASES.windy, "windy"); }
  if (windNow < 0.3) windSaid = false;
  // lại gần lốc: gió giật làm xe chậm lại
  const tw = wx.twister, cp = car.root.position;
  if (tw && Math.hypot(tw.x - cp.x, tw.z - cp.z) < tw.r + 25) { car.state.speed *= Math.max(0, 1 - dt * 1.6); voice.say(tw.kind === "tornado" ? PHRASES.tornado : PHRASES.dustDevil, "twNear"); }
}

// rồng bay lượn trên trời (beast_glb.js: Lam Long + Hắc Viêm Ma Long, nạp chậm sau 6 giây)
// cảnh theo vùng (làng cháy, rừng chết + sương xám, cổ thụ tím) + dãy núi tuyết xa quanh chân trời
await loadStep(84, "Cảnh vật ven đường");
const sets = createRoadSets({ scene: stage.scene, land, camera: stage.camera, seed: SEED });
// quái vật trên đường (đất chết, làng cháy, hẻm núi): thấy xe thì lao tới, xe đâm thì hất văng
const mons = createRoadMonsters({ scene: stage.scene, land, camera: stage.camera, seed: SEED, apoc: APOC });   // tận thế: quái mọi vùng, bầy nhỏ dày hơn
mons.on("roar", (q) => voice.say({ icon: "👹", en: "Watch out! Monsters on the road!", vi: "Cẩn thận! Có quái vật trên đường!" }, "mon" + Math.round(q.pack.s)));
// xu theo độ khó: thường 2 · to húc / phun axit 3 · tinh anh 6 (trùm thưởng riêng ở dưới)
mons.on("die", (q) => { if (q.role === "boss") return; const base = (q.elite ? 6 : q.role === "charger" || q.role === "spitter" ? 3 : 2) * (LVc ? LVc.coin : 1); addCoins(Math.max(1, Math.round(base * combat.coinK)), q.elite ? "Hạ quái tinh anh" : "Hạ quái"); goalApoc("kills", 1); });                 // nam châm (gara) nhân xu
// ---------- Gara nâng cấp + xe chiến đấu (súng máy F / 🔫, chiêu nổ Q / 💥; quái vả làm hư xe, giáp đỡ bớt) ----------
combat = createCarCombat({ scene: stage.scene, mons, camera: stage.camera, ground: land.heightAt });
// tận thế: xác xe cháy, rào chắn, thùng phuy cháy, đèn chập chờn, tro rơi, cột khói (apocworld.js) + đợt quái tràn định kỳ
const apocW = APOC ? createApocWorld({ scene: stage.scene, land, camera: stage.camera, fx: combat.fx, seed: SEED }) : null;
let hordeT = 45;
// quái tận thế: húc văng xe, phun axit, nhảy lên nóc; trùm cuối chặng (thanh máu trên đầu màn hình)
mons.fx = combat.fx;
const hitOk = () => started && !blocking && !garageOpen;
mons.on("charge", (q, n) => {
  if (!hitOk()) return;
  combat.takeHit(n); combat.fx.shake = Math.max(combat.fx.shake, q.role === "boss" ? 1 : 0.75);
  const cp = car.root.position, h = car.root.rotation.y, sx = -Math.sin(h), sz = -Math.cos(h), sd = Math.sign((q.x - cp.x) * sx + (q.z - cp.z) * sz) || 1;
  car.state.speed *= 0.2; car.root.rotation.y += -sd * (q.role === "boss" ? 0.6 : 0.35);          // xe bị húc lệch hướng, khựng lại
  cp.x -= sx * sd * 1.2; cp.z -= sz * sd * 1.2;
  ds.play("thud", { vol: 1, pitch: 0.6 }); ds.play("clang", { vol: 0.9, pitch: 0.7 });
  voice.say({ icon: "🐗", en: "A big monster rammed the car!", vi: "Quái to húc vào xe!" }, "chg" + Math.round(performance.now() / 6000));
});
mons.on("acid", (q, n) => { if (!hitOk()) return; combat.takeHit(n); ds.play("swipe", { vol: 0.6, pitch: 1.4 }); voice.say({ icon: "🧪", en: "Acid! Keep moving!", vi: "Bị phun axit! Chạy lắt léo để né!" }, "acid" + Math.round(performance.now() / 8000)); });
mons.on("roof", () => voice.say({ icon: "🙀", en: "A monster jumped on the roof! Turn hard to shake it off!", vi: "Quái nhảy lên nóc xe! Ngoặt gắt hoặc chạy nhanh để hất nó xuống!" }, "roof" + Math.round(performance.now() / 8000)));
const bossEl = document.createElement("div"); bossEl.id = "ms-boss"; bossEl.hidden = true; bossEl.innerHTML = `<b>👹 TRÙM CUỐI CHẶNG</b><i><u></u></i>`; document.body.appendChild(bossEl);
let bossPk = null, bossSaid = false;
function placeBoss() {
  mons.trip = TRIP;
  LVc = APOC ? APOC_LV[lvIdx(TRIP / 1000)] || null : null;
  if (LVc && !bossPk) mons.setLevel(LVc);                               // dựng lại bầy quái theo ải (trước khi đặt trùm)
  if (APOC && !bossPk) bossPk = mons.boss(TRIP - 260, LVc ? LVc.boss : 2500 + TRIP / 1000 * 75);
}
function bossTick() {
  const q = APOC && mons.bossQ, cp = car.root.position;
  const show = !!(q && q.alive && Math.hypot(q.x - cp.x, q.z - cp.z) < 160);
  bossEl.hidden = !show;
  if (show) { bossEl.querySelector("u").style.width = `${Math.max(0, q.hp / q.max) * 100}%`; if (!bossSaid) { bossSaid = true; voice.say({ icon: "👹", en: "The boss is blocking the finish line!", vi: "Trùm cuối chặn trước vạch đích! Bắn hạ nó!" }); } }
}
mons.on("die", (q) => { if (q.role === "boss" && started) { reward(30, "Hạ trùm cuối chặng"); goalApoc("boss", 1); voice.say({ icon: "🏆", en: "The boss is down!", vi: "Hạ được trùm cuối! +30 xu" }); } });
apocW && apocW.onCrate(() => { reward(2, "Nhặt thùng tiếp tế"); goalApoc("crates", 1); ds.play("coin", { vol: 0.6 }); voice.say({ icon: "📦", en: "Supply crate!", vi: "Nhặt được thùng tiếp tế!" }, "crate" + Math.round(performance.now() / 4000)); });
function hordeTick(dt, sR) {
  if (!APOC || !started || blocking || garageOpen || finished) return;
  if ((hordeT -= dt) > 0) return;
  hordeT = 120 + Math.random() * 60;                    // 2 - 3 phút 1 đợt
  mons.horde(sR + (car.state.speed < -1 ? -120 : 120), 6 + Math.floor(Math.random() * 4));
  voice.say({ icon: "☢️", en: "A horde is coming from both sides!", vi: "Đợt quái tràn tới từ 2 bên đường!" }, "horde" + Math.round(sR));
}
mons.on("attack", (q, n) => { if (!blocking && !garageOpen && Math.hypot(q.x - car.root.position.x, q.z - car.root.position.z) < car.state.L / 2 + 4) combat.takeHit(n); });
applyUpgrades();
// ---------- Âm thanh u ám + quái + súng (dark_sound.js): to nhỏ theo khoảng cách, trái phải theo máy quay ----------
const ds = createDarkSound({ muted: () => snd.muted, vol: 0.9 });
const at = (x, z, k = 1) => {                                             // { vol, pan } cho tiếng phát ở (x, z)
  const c = stage.camera, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz) || 1, e = c.matrixWorld.elements;
  return { vol: k / (1 + d / 22), pan: (dx * e[0] + dz * e[2]) / d * 0.8 };
};
mons.on("roar", (q) => ds.play("roar", { ...at(q.x, q.z, 1.2), pitch: q.m.height > 3 ? 0.75 : 1.05 }));
mons.on("attack", (q) => ds.play("swipe", at(q.x, q.z)));
mons.on("die", (q) => { ds.play("die", { ...at(q.x, q.z), pitch: q.m.height > 3 ? 0.7 : 1 }); ds.play("coin", { vol: 0.5 }); });
mons.on("ram", (q, sp) => { ds.play("thud", at(q.x, q.z, 1.2)); ds.play("clang", { vol: Math.min(1, sp / 15), pitch: 0.8 }); });
const SHOT = { bullet: "bullet", shotgun: "shotgun", cannon: "cannon", rocket: "rocket", flame: "flame", frost: "frost", laser: "laser", tesla: "zap" };
combat.on("shot", (type) => ds.play(SHOT[type] || "bullet", { vol: 0.55 }));
combat.on("boom", (r) => ds.play("explosion", { vol: 0.6 + r * 0.05 }));
combat.on("blast", () => ds.play("blast"));
combat.on("special", (k) => ds.play(k === "repairNone" ? "deny" : k));
combat.on("shield", () => ds.play("shieldHit", { vol: 0.7 }));
combat.on("armor", (n) => ds.play("clang", { vol: Math.min(1, 0.3 + n / 20) }));
let growlT = 2;
function darkSoundTick(dt, sR) {
  const p = car.root.position, near = mons.near(p.x, p.z, 70), mood = sets.mood(sR);
  let threat = 0;
  for (const q of near) if (q.state === "chase") threat = Math.max(threat, 1 - Math.hypot(q.x - p.x, q.z - p.z) / 70);
  if (near.length && (growlT -= dt) <= 0) { growlT = 1.5 + Math.random() * 3; const q = near[Math.random() * near.length | 0]; ds.play("growl", { ...at(q.x, q.z), pitch: q.m.height > 3 ? 0.7 : 0.95 + Math.random() * 0.2 }); }
  ds.update(dt, { gloom: Math.min(1, (mood.gloom || 0) + threat * 0.3), dream: mood.dream || 0, threat });
}
// ---------- Góc nhìn: sau xe / trong xe có gương chiếu hậu (nút 🎥, phím C) ----------
ck = createCockpit(stage);
const viewBtn = $("ms-view");
function setView(inside) {
  if (inside) ck.enter(car, parts && parts.profile); else { ck.exit(); cam.snap(); }
  viewBtn.textContent = inside ? "🎥 Sau xe" : "🎥 Trong xe";
  $("ms-hint").style.visibility = inside ? "hidden" : "";                // bảng hướng dẫn che gương -> ẩn khi ngồi trong xe
  try { localStorage.setItem("ms-view", inside ? "in" : "out"); } catch {}
}
viewBtn.onclick = (e) => { e.currentTarget.blur(); setView(!ck.on); };
addEventListener("keydown", (e) => { if (e.code === "KeyC" && !e.repeat && !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) setView(!ck.on); });
setView(localStorage.getItem("ms-view") === "in");
const arms = { fire: false, blast: false };
addEventListener("keydown", (e) => { if (["INPUT", "TEXTAREA"].includes(e.target.tagName)) return; if (e.code === "KeyF") { arms.fire = true; e.preventDefault(); } if (e.code === "KeyQ" && !e.repeat) arms.blast = true; });
addEventListener("keyup", (e) => { if (e.code === "KeyF") arms.fire = false; });
addEventListener("blur", () => { arms.fire = false; });
{ const f = $("ms-fire"), b = $("ms-blast");
  f.addEventListener("pointerdown", (e) => { e.preventDefault(); f.setPointerCapture?.(e.pointerId); arms.fire = true; f.classList.add("on"); });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((k) => f.addEventListener(k, () => { arms.fire = false; f.classList.remove("on"); }));
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); arms.blast = true; });
  [f, b].forEach((x) => x.addEventListener("contextmenu", (e) => e.preventDefault())); }
let garageOpen = null, orbitA = 0;
// MÁY QUAY GARA: xoay chậm quanh TÂM THẬT của xe (hộp bao), khung hình dời cho xe nằm giữa khoảng trống bên trái bảng gara
//   (setViewOffset), khoảng cách tự vừa cỡ xe; xem thử súng thì lại gần súng; kéo chuột xoay, lăn chuột gần / xa
const GC = { c: new THREE.Vector3(), r: 3, tc: new THREE.Vector3(), tr: 3, cur: new THREE.Vector3(), d: 0, zoom: 1, pitch: 0.32, idle: 0, focus: null, drag: null };
function garaFrame() {                                                   // đo lại tâm + cỡ xe (gọi khi mở gara / đổi đồ)
  // hộp bao thân xe (carparts profile: chỉ các mảnh thân, bỏ người lái / bánh; không dùng setFromObject vì xe có vật vô hình rất lớn)
  const P = parts && parts.profile;
  const b = P ? P.all.clone().applyMatrix4(car.root.matrixWorld) : new THREE.Box3().setFromCenterAndSize(car.root.position, new THREE.Vector3(car.state.L, 2, 2));
  const sz = b.getSize(new THREE.Vector3());
  b.getCenter(GC.c); GC.r = Math.max(sz.x, sz.z, sz.y * 1.6) * 0.5;
}
function garaFocus(it) {                                                 // món đang xem: súng nóc -> nhìn gần súng
  GC.focus = it && it.slot === "roof" ? "gun" : null;
}
const gcDown = (e) => { if (!garageOpen || e.button > 0) return; GC.drag = { x: e.clientX, y: e.clientY, a: orbitA, p: GC.pitch }; };
const gcMove = (e) => {
  if (!GC.drag) return;
  orbitA = GC.drag.a - (e.clientX - GC.drag.x) * 0.008;
  GC.pitch = THREE.MathUtils.clamp(GC.drag.p + (e.clientY - GC.drag.y) * 0.005, 0.05, 1.1); GC.idle = 4;
};
const gcUp = () => { GC.drag = null; };
const gcWheel = (e) => { if (!garageOpen) return; GC.zoom = THREE.MathUtils.clamp(GC.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 0.45, 2.2); GC.idle = 4; };
function garaCam(dt) {
  const cam = stage.camera, cv = stage.renderer.domElement, cr = cv.getBoundingClientRect(), W = cr.width || 1, H = cr.height || 1;
  const pr = garageOpen.el.getBoundingClientRect(), br = garageOpen.bar.getBoundingClientRect();
  const x1 = Math.max(W * 0.3, pr.left - cr.left - 12), y0 = Math.max(0, 10), y1 = Math.max(H * 0.4, Math.min(H, br.top - cr.top - 8));
  const cx = x1 / 2, cy = (y0 + y1) / 2;
  cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
  // điểm nhìn + bán kính đích
  const G = parts && parts.gun && GC.focus === "gun" ? parts.gun.base : null;
  if (G) { G.getWorldPosition(GC.tc); const s = G.scale.x; GC.tc.y += 0.45 * s; GC.tr = 0.75 * s + 0.4; }
  else { GC.tc.copy(GC.c); GC.tr = GC.r; }
  const k = Math.min(1, dt * 3);
  if (!GC.d) { GC.cur.copy(GC.tc); GC.d = 1; }
  GC.cur.lerp(GC.tc, k);
  const fit = Math.min(x1 / W, (y1 - y0) / H);                           // phần màn hình còn trống
  const half = THREE.MathUtils.degToRad(cam.fov) / 2 * fit;
  const want = (GC.tr / Math.sin(half)) * 0.72 * GC.zoom;
  GC.d += (want - GC.d) * k;
  if (GC.idle > 0) GC.idle -= dt; else if (!GC.drag) orbitA += dt * 0.12;
  const yv = car.root.rotation.y + orbitA, ch = Math.cos(GC.pitch), sh = Math.sin(GC.pitch);
  cam.position.set(GC.cur.x + Math.cos(yv) * ch * GC.d, GC.cur.y + sh * GC.d, GC.cur.z - Math.sin(yv) * ch * GC.d);
  cam.lookAt(GC.cur);
}
function openGara(fromStart) {
  if (garageOpen) return;
  if (fromStart) startEl.hidden = true;
  input.enabled = false; car.stop();
  const wasIn = ck.on; ck.exit();                                         // gara: máy quay xoay quanh xe, đóng gara thì vào lại trong xe
  const item = VEHICLES.find((v) => v.key === select.value);
  garageOpen = openGarage({ carKey: select.value, carName: item ? item.vi : "", coins: () => coinsNow, spend: (n, note) => addCoins(-n, note),
    onChange: () => { applyUpgrades(); garaFocus(null); garaFrame(); },
    onPreview: (lo, it) => { applyUpgrades(undefined, lo); garaFocus(it); garaFrame(); },
    dropZone: (x) => x < innerWidth - 380,                    // thả món lên xe (phần màn hình bên trái bảng gara)
    onClose: () => { garageOpen = null; stage.camera.clearViewOffset(); GC.focus = null; cam.snap(); if (wasIn) ck.enter(car, parts && parts.profile); if (fromStart) startEl.hidden = false; else input.enabled = true; } });
  GC.d = 0; GC.zoom = 1; GC.pitch = 0.32; GC.idle = 0; GC.focus = null; garaFrame();
}
stage.renderer.domElement.addEventListener("pointerdown", gcDown);
addEventListener("pointermove", gcMove); addEventListener("pointerup", gcUp);
stage.renderer.domElement.addEventListener("wheel", gcWheel, { passive: true });
$("ms-start-gara").onclick = (e) => { e.currentTarget.blur(); openGara(true); };
$("ms-garage").onclick = (e) => { e.currentTarget.blur(); openGara(false); };
await loadStep(92, "Núi xa và bầu trời");
const back = createBackdrop(stage.scene, { radius: 1800, seed: SEED % 97 + 3, low: 210, high: 540 });
// tận thế: sương bụi dày (nhìn rõ ~800 m) -> camera chỉ vẽ tới 950 m (vật sau sương không vẽ nữa, nhẹ máy), bỏ vòng núi xa chân trời
if (APOC) { stage.camera.far = 950; stage.camera.updateProjectionMatrix(); back.mesh.visible = false; }
const skyBeasts = window.MS_NODRAGON ? null : createSkyBeasts({ scene: stage.scene, kinds: ["blue", "demon"], heightAt: land.heightAt, delay: 6000, alt: [60, 120] });
// đồng hồ FPS góc phải dưới bản đồ nhỏ: phím F3 hoặc ` (nhớ bật / tắt), Shift+F3: bảng thủ phạm
const perf = createPerfMeter(stage.renderer, { key: "F3", alt: "Backquote", store: "ms-fps", pos: "right:20px;top:300px", scene: stage.scene, camera: stage.camera, sun: stage.sun, shadowKey: "F4", shadowStore: "ms-shadow" });
// đo từng phần (F3: dòng "Tốn nhất"): bọc .update của các hệ thống - thử mỗi khung tới khi mọi biến đã khai báo xong
let perfWatched = false;
stage.onFrame(() => {
  if (!perfWatched) try { perf.watch({ land, mons, combat, apocW, sets, traffic, pax, obstacles, car, sky, mist, splash, snd, back, crossCars, skyBeasts, cam, ck, tow, realtree: RT }); perfWatched = true; } catch {}
  perf.update();
});
// máy chậm: FPS dưới 26 suốt 6 giây (khi đã chạy) -> tự tắt bóng đổ (đỡ ~40% sức vẽ); người dùng đã tự chọn bằng F4 thì thôi
let slowT = 0, shadowAuto = false;
stage.onFrame((dt) => {
  try { if (shadowAuto || !started || perf.shadowChosen || !stage.renderer.shadowMap.enabled) return; } catch { return; }   // (khung đầu: biến started chưa khai báo)
  const f = perf.stats().fps;
  slowT = f && f < 26 ? slowT + dt : 0;
  if (slowT > 6) { shadowAuto = true; perf.setShadow(false); voice.say({ icon: "⚙️", en: "Shadows off to run smoother. Press F4 to turn them back on.", vi: "Máy hơi chậm: đã tắt bóng đổ cho mượt. Bấm F4 để bật lại." }, "shadow-auto"); }
});
// máy yếu màn to (Iris 5100, 1920 x 1080 nghẽn ở số điểm ảnh phải tô): tự hạ độ nét vẽ tới 70% để giữ ~40 FPS, máy khoẻ thì đủ nét
const ares = autoResolution(stage.renderer, { target: 40, min: 0.7 });
stage.onFrame((dt) => ares.update(dt));
stage.onFrame((dt, t) => {
  land.update(car.root.position.x, car.root.position.z);
  RT?.update(dt); GK.uTime.value = t; PM.uT.value += dt;
  skyBeasts?.update(dt, car.root.position, [Math.cos(car.root.rotation.y), -Math.sin(car.root.rotation.y)], stage.camera.position);
  { const sR = car.state.road ? car.state.road.s : 0; sets.update(dt, sR, car.root.position, t); bossTick(); apocW && apocW.update(dt, sR, t, started ? { x: car.root.position.x, z: car.root.position.z, L: car.state.L } : null); hordeTick(dt, sR); mons.calm = !!blocking || !!garageOpen || !started; mons.update(dt, sR, car); darkSoundTick(dt, sR); sky.mood = APOC ? { ...sets.mood(sR), apoc: 1 } : sets.mood(sR); sky.update(dt, car.root.position, land.tunnelAt(sR, 15) ? 0 : rainAt(sR)); }   // trong hầm không mưa
  back.update(stage.camera); if (stage.scene.fog) back.setHaze(stage.scene.fog.color);
  crossCars.update(dt, car.root.position.x, car.root.position.z);
  weatherTick(dt);
  land.setWet(sky.rain);
  car.state.wet = sky.rain;
  car.state.storm = sky.heavy;
  if (car.state.gust && !gustWarned && started) { gustWarned = true; voice.say(PHRASES.gust); }   // cơn gió giật đầu tiên mỗi cơn bão: nhắc giữ tay lái
  if (sky.heavy < 0.05) gustWarned = false;
  weatherVoice();
  const ctl = input.read();
  if (!tow.busy) car.update(dt, ctl);                 // đang được kéo: vị trí xe do xe cứu hộ đặt
  if (started && !finished && (autoSaveT -= dt) < 0) { autoSaveT = 30; saveTrip(pick.car, tripData()); }   // tự lưu hành trình mỗi 30 giây
  splash.update(dt, car);
  { const mi = land.massifInfo(car.root.position.x, car.root.position.z); sky.warm = mi ? mi.w : 0; }   // vùng đèo: nắng ấm
  mist.update(dt, car.root.position, land.massifInfo, 1 - sky.night, sky.wind);
  snd.update({ speed: car.state.speed, top: car.state.top, throttle: tow.busy ? 0 : ctl.throttle, rain: sky.rain + sky.heavy, wind: Math.min(1, Math.max(windNow, 0.08 + Math.abs(car.state.speed) / 40 + sky.rain * 0.35 + sky.heavy * 0.3)) }, dt);
  tow.update(dt, t);
  phoneTick();
  if (blocking || paxBusy || !started) car.stop();   // đang chọn nhiệm vụ / trả lời câu hỏi / khách lên xuống: xe đứng yên (kể cả trên dốc)
  const cp = car.root.position;
  obstacles.update(dt, t, cp.x, cp.z, stage.camera.position);
  const pr = road.project(cp.x, cp.z);
  if (pr) { syncJunctions(); obstacles.extend(pr.s + 2500); pax.extend(pr.s + 2000); pax.update(dt, t, pr.s); rideTick(pr.s); checkZone(pr.s); checkRiver(pr.s); navigate(pr.s, dt); checkFinish(pr.s); fuelTick(dt, pr.s); repairTick(dt, pr.s); }
  if (pr) traffic.update(dt, t, { s: pr.s, x: cp.x, z: cp.z, player: car.circles(), blockedAt: (a, b) => obstacles.list.some((o) => !o.cleared && o.s > a && o.s < b), redAt });
  if (!blocking) {
    // dừng cách STOP_AHEAD m khi chạy tới; (lùi / đi ngược tới sát chướng ngại vật thì vẫn chặn như cũ)
    const o = (pr && !(car.state.road && car.state.road.stub) ? quizAhead(pr.s) : null) || obstacles.near(cp.x, cp.z, car.state.L / 2 + 8);
    if (o) block(o);
  }
  combat.update(dt, { fire: arms.fire && started && !blocking && !garageOpen, auto: APOC && started && !blocking && !garageOpen && !finished, blast: arms.blast && started && !blocking && !garageOpen }); arms.blast = false;
  { const f = $("ms-fire"), h = combat.heat;                                // nút 🔫: vành đỏ = độ nóng súng, nhấp nháy khi quá nhiệt
    f.style.background = h > 0.02 ? `conic-gradient(${combat.overheat ? "#ff922b" : "#ff6b6b"} ${h * 360}deg, #7a1f1f 0)` : "";
    f.classList.toggle("hot", combat.overheat); f.classList.toggle("auto", APOC); }
  armsHud();
  if (garageOpen) garaCam(dt);                          // gara: máy quay quanh tâm xe, xe giữa khoảng trống bên trái bảng
  else if (ck.on) ck.update(dt, car); else cam.update(dt);
  if (!garageOpen && combat.fx.shake > 0.01) { const k = combat.fx.shake * (ck.on ? 0.06 : 0.35); stage.camera.position.add(tmpShake.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k)); }   // rung khi nổ gần
  drawPins();
  goalTick(dt);
  if ((hudT -= dt) <= 0) {
    drawGoal();
    hudT = 0.1;
    speedEl.textContent = Math.round(Math.abs(car.state.speed) * 3.6);
    speedEl.parentElement.style.setProperty("--sp", Math.min(1, Math.abs(car.state.speed) * 3.6 / 110).toFixed(3));   // vòng đồng hồ (05/12)
    $("ms-clock").textContent = `${sky.night > 0.5 ? "🌙" : sky.phase === "dusk" ? "🌇" : sky.phase === "dawn" ? "🌅" : "☀️"} ${sky.clock()}${sky.heavy > 0.3 ? " ⛈️ Bão lớn" : sky.rain > 0.2 ? " 🌧️" : ""}`;
    roadEl.textContent = car.state.onRoad ? `🛣️ ${ROAD_TYPES[car.state.road?.type]?.vi ?? "Trên đường"}` : "🌿 Ngoài đường - chạy chậm";
    roadEl.classList.toggle("off", !car.state.onRoad);
    drawMini();
  }
});
$("ms-hint").textContent = "Lái xe bằng phím ← ↑ → ↓ (hoặc W A S D), Space / 🛑 để phanh đứng lại, hay các nút trên màn hình · lăn chuột để kéo camera gần / xa";
// ---------- Màn chọn nhiệm vụ: xe, quãng đường, môn học ----------
let started = false;
const startEl = $("ms-start"), pick = { car: "tanker", dist: APOC ? APOC_LV[LV_MAP].km : 20, subj: "mix", map: APOC ? "" : NORMAL_MAPS[MAP_N].key };
const keyOf = (car) => bestKey(car, pick.dist, pick.map);      // khoá kỷ lục: xe + km (+ map chế độ thường)
let best = {};                   // "xe|km" -> số sao cao nhất đã đạt (lưu theo tài khoản)
let trips = {};                  // xe -> hành trình đang đi dở (lưu theo tài khoản)
getMissionBest().then((b) => { best = b; drawStart(); });
function drawStart() {
  startEl.querySelectorAll(".ms-car-btn").forEach((b) => { const n = best[keyOf(b.dataset.key)]; b.querySelector(".ms-best").textContent = n === undefined ? "" : starStr(n); });
  startEl.querySelectorAll(".ms-car-btn").forEach((b) => b.classList.toggle("on", b.dataset.key === pick.car));
  fixDist();
  startEl.querySelectorAll("#ms-dist button").forEach((b) => { b.classList.toggle("on", +b.dataset.v === pick.dist); if (APOC) { const open = lvOpen(lvIdx(+b.dataset.v)); b.classList.toggle("locked", !open); b.firstChild.textContent = (open ? "" : "🔒 ") + b.firstChild.textContent.replace(/^🔒 /, ""); } });
  startEl.querySelectorAll("#ms-subj button").forEach((b) => b.classList.toggle("on", b.dataset.v === pick.subj));
  // xe nào đang đi dở hành trình: nhãn "▶ Đang đi: km 7/20"; xe đang chọn có hành trình -> nút Tiếp tục + Chặng mới
  startEl.querySelectorAll(".ms-car-btn").forEach((b) => {
    let el = b.querySelector(".ms-tripc");
    if (!el) { el = document.createElement("small"); el.className = "ms-tripc"; b.append(el); }
    const t = trips[b.dataset.key];
    el.textContent = t ? `▶ Đang đi: km ${(t.s / 1000).toFixed(1)}/${t.km}` : "";
  });
  const tr = trips[pick.car];
  $("ms-start-resume").hidden = !tr;
  $("ms-start-resume").textContent = tr ? `▶ Tiếp tục hành trình (km ${(tr.s / 1000).toFixed(1)}/${tr.km} · ${SUBJ_VI[tr.subject]})` : "";
  $("ms-start-go").textContent = tr ? "🆕 Chặng mới" : "🚦 Bắt đầu";
  const it = VEHICLES.find((x) => x.key === pick.car);
  const lvI = APOC ? lvIdx(pick.dist) : -1;
  $("ms-start-sum").textContent = `${it ? it.vi : ""} · ${lvI >= 0 ? `${APOC_LV[lvI].icon} Ải ${lvI + 1} ${APOC_LV[lvI].vi} · ` : `${NORMAL_MAPS[MAP_N].icon} ${NORMAL_MAPS[MAP_N].vi} · `}${pick.dist} km · ${SUBJ_VI[pick.subj]} · về đích +${pick.dist} 🟡 · 🎯 ${goalLabel(makeGoal(pick.car, pick.dist))}${best[keyOf(pick.car)] !== undefined ? ` · kỷ lục ${starStr(best[keyOf(pick.car)])}` : ""}`;
}
startEl.querySelectorAll(".ms-car-btn").forEach((b) => {
  b.querySelector(".ms-tag").textContent = tagOf(b.dataset.key);
  b.onclick = () => { pick.car = b.dataset.key; drawStart(); };   // chỉ đổi khung chọn: bấm Bắt đầu mới dựng xe (bấm qua lại không khựng)
});
startEl.querySelectorAll("#ms-mode button").forEach((b) => {
  b.classList.toggle("on", b.dataset.v === MODE);
  b.onclick = () => { if (b.dataset.v === MODE) return; try { localStorage.setItem("ms-mode", b.dataset.v); sessionStorage.setItem("ms-pick", JSON.stringify({ ...pick, auto: false })); } catch {} location.reload(); };   // về bảng chọn nhẹ (missions_menu.js)
});
// tận thế: hàng "Quãng đường" thành 5 ải (ải khoá: chưa về đích ải trước với xe nào)
const lvOpen = (i) => lvOpenB(i, best);
if (APOC) {
  $("ms-dist").previousElementSibling.textContent = "Ải tận thế (qua ải trước mở ải sau)";
  $("ms-dist").innerHTML = APOC_LV.map((l, i) => `<button type="button" data-v="${l.km}">${l.icon} Ải ${i + 1}: ${l.vi}<small> · ${l.km} km</small></button>`).join("");
}
const fixDist = () => { if (APOC ? lvIdx(pick.dist) < 0 || !lvOpen(lvIdx(pick.dist)) : ![10, 20, 50].includes(pick.dist)) pick.dist = APOC ? 5 : 20; };
startEl.querySelectorAll("#ms-dist button").forEach((b) => { b.onclick = () => {
  if (APOC && !lvOpen(lvIdx(+b.dataset.v))) { voice.say({ icon: "🔒", en: "Finish the previous stage first!", vi: "Về đích ải trước để mở khoá ải này nhé!" }, "lv-lock"); return; }
  pick.dist = +b.dataset.v;
  if (APOC && lvIdx(pick.dist) !== LV_MAP) { goStage(false); return; }   // ải khác = bản đồ khác: tải lại trang dựng bản đồ ải đó
  drawStart();
}; });
function goStage(auto) {
  try { localStorage.setItem("ms-ai", pick.dist); sessionStorage.setItem("ms-pick", JSON.stringify({ ...pick, auto })); } catch {}
  startEl.querySelector("#ms-start-go").textContent = "⏳ Đang dựng bản đồ ải...";
  location.reload();
}
startEl.querySelectorAll("#ms-subj button").forEach((b) => { b.onclick = () => { pick.subj = b.dataset.v; drawStart(); }; });
// hàng Map (bảng hiện lại sau khi đóng gara): map khác = con đường khác -> về bảng chọn nhẹ với map mới
$("ms-map").hidden = $("ms-map-h").hidden = APOC;
$("ms-map").querySelectorAll("button").forEach((b) => {
  b.classList.toggle("on", b.dataset.v === pick.map);
  b.onclick = () => { if (b.dataset.v === pick.map) return; try { localStorage.setItem("ms-map", b.dataset.v); sessionStorage.setItem("ms-pick", JSON.stringify({ ...pick, map: b.dataset.v, auto: false })); } catch {} location.reload(); };
});
// ---------- Nhiệm vụ riêng của từng xe (tính theo xe chọn lúc bắt đầu; số lượng tăng theo quãng đường) ----------
//   bus: chở đủ N khách tới nơi · grab: hoàn thành N chuyến · cargo: về đích mà xe không hư quá "móp nhẹ" (mức 2)
//   rush (cứu hỏa, cứu thương, công an): về đích trong 1,5 phút / km (không tính lúc trả lời câu hỏi, khách lên xuống, cứu hộ)
const goal = { kind: "cargo", need: 0, have: 0, limit: 0, time: 0, done: false };
const makeGoal = (key, km) => makeGoalM(key, km, APOC);   // (missions_data.js)
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
function goalText(g) {
  if (g.kind === "apoc") return `🎯 👹 Hạ ${g.kills}/${g.killNeed} quái · 🆘 Cứu ${g.rescued}/${g.rescueNeed} người · 🏕️ ${g.camps} trại · 📦 ${g.crates}${g.boss ? " · 🏆 Trùm" : ""}`;
  if (g.kind === "bus") return `🎯 Chở ${g.need} khách tới nơi: ${g.have}/${g.need}`;
  if (g.kind === "grab") return `🎯 Hoàn thành ${g.need} chuyến Grab: ${g.have}/${g.need}`;
  if (g.kind === "rush") return `🎯 Về đích trong ${mmss(g.limit)} · ${g.time > g.limit ? "quá giờ" : "còn " + mmss(g.limit - g.time)}`;
  return `🎯 Chở hàng về đích, xe không hư nặng · ${dmg ? DAMAGE[dmg.level].vi : ""}`;
}
// tận thế: cộng vào kills / rescued / camps / crates; đủ quái + đủ người thì xong nhiệm vụ
function goalApoc(field, n = 1) {
  if (!started || goal.kind !== "apoc") return;
  goal[field] = (goal[field] || 0) + n;
  if (!goal.done && goal.kills >= goal.killNeed && goal.rescued >= goal.rescueNeed) { goal.done = true; voice.say(PHRASES.goalDone); }
}
function goalAdd(kind, n) {
  if (!started || goal.kind !== kind) return;
  goal.have += n;
  if (!goal.done && goal.have >= goal.need) { goal.done = true; voice.say(PHRASES.goalDone); }
}
function goalTick(dt) {
  if (!started || finished) return;
  stats.time += dt;
  if (goal.kind === "rush" && !blocking && !paxBusy && !tow.busy) goal.time += dt;
}
function goalResult() {
  if (goal.kind === "apoc") return goal.kills >= goal.killNeed && goal.rescued >= goal.rescueNeed;
  if (goal.kind === "bus" || goal.kind === "grab") return goal.have >= goal.need;
  if (goal.kind === "rush") return goal.time <= goal.limit;
  return dmg.level <= 2;
}
function drawGoal() {
  const el = $("ms-goal");
  el.hidden = !started;
  if (!started) return;
  el.textContent = goalText(goal) + (finished ? (goal.done ? " ✅" : " ❌") : "");
  const bad = (goal.kind === "rush" && goal.time > goal.limit) || (goal.kind === "cargo" && dmg.level > 2) || (finished && !goal.done);
  el.classList.toggle("off", bad);
  el.classList.toggle("ok", !bad && (goal.done || (!finished && (goal.kind === "cargo" || goal.kind === "rush"))));
  el.classList.toggle("apoc", goal.kind === "apoc");   // xanh: đã xong / đang giữ được điều kiện
}
// ---------- Tổng kết khi về đích: ⭐ về đích · ⭐ xong nhiệm vụ của xe · ⭐ đúng ngay lần đầu ≥ 80% số câu và không vượt đèn đỏ ----------
const stats = { answered: 0, correct: 0, redRuns: 0, coins: 0, time: 0 };
onCoins((c, delta) => { if (started && delta) stats.coins += delta; });
function runResult() {
  const ratio = stats.answered ? stats.correct / stats.answered : 1;
  const rows = [
    [true, `Về tới đích ${TRIP / 1000} km`],
    [goal.done, goalLabel(goal)],
    [ratio >= 0.8 && !stats.redRuns, `Trả lời đúng ngay lần đầu ${stats.correct}/${stats.answered} câu (cần 80%) và không vượt đèn đỏ${stats.redRuns ? ` (vượt ${stats.redRuns} lần)` : ""}`],
  ];
  return { rows, stars: rows.filter((r) => r[0]).length };
}
function showEnd() {
  const { rows, stars } = runResult();
  $("ms-stars").innerHTML = [0, 1, 2].map(() => "<span>⭐</span>").join("");
  $("ms-end-list").innerHTML = rows.map(([ok, t]) => `<li>${ok ? "✅" : "❌"} ${t}</li>`).join("");
  $("ms-end-stats").textContent = `⏱️ ${mmss(stats.time)} · 🟡 ${stats.coins >= 0 ? "+" : ""}${stats.coins} tiền vàng · ${VEHICLES.find((x) => x.key === pick.car)?.vi ?? ""}`;
  $("ms-end").hidden = false;
  input.enabled = false;
  $("ms-stars").querySelectorAll("span").forEach((el, i) => { if (i < stars) setTimeout(() => el.classList.add("on"), 400 + i * 500); });   // sao sáng lần lượt
  // lưu kết quả theo tài khoản; hơn kỷ lục cũ thì báo "Kỷ lục mới!"
  const key = keyOf(pick.car), old = best[key];
  $("ms-end-record").hidden = true;
  saveMissionRun({ vehicle_key: pick.car, km: pick.dist, map: APOC ? "" : pick.map, subject: pick.subj, stars, goal_done: !!goal.done, answered: stats.answered, correct: stats.correct, red_runs: stats.redRuns, seconds: Math.round(stats.time), coins: stats.coins })
    .then((b) => {
      if (b) best = b;
      if (b && stars > (old ?? -1)) { $("ms-end-record").textContent = old === undefined ? "🎉 Lần đầu chạy chặng này với xe này!" : `🎉 Kỷ lục mới! (trước đây ${starStr(old)})`; $("ms-end-record").hidden = false; }
    });
  const P = PHRASES.stars;
  voice.say({ icon: P.icon, en: P.en.replace("{n}", stars), vi: P.vi.replace("{n}", stars) });
}
// Chơi lại / đổi nhiệm vụ: tải lại trang (con đường mới), nhớ lựa chọn cũ; "chơi lại" thì tự bấm Bắt đầu
function restart(auto) {
  try { sessionStorage.setItem("ms-pick", JSON.stringify({ ...pick, auto })); } catch {}
  location.reload();
}
$("ms-again").onclick = () => restart(true);
$("ms-change").onclick = () => restart(false);
$("ms-start-go").onclick = async (e) => {
  e.currentTarget.blur();
  if (APOC && lvIdx(pick.dist) !== LV_MAP && !(resume && resume.seed)) { goStage(true); return; }   // (bảng đang chọn ải khác bản đồ hiện tại)
  if (APOC) try { localStorage.setItem("ms-ai", pick.dist); } catch {}
  if (trips[pick.car]) {                                          // xe đang đi dở: chạy chặng mới thì bỏ hành trình cũ
    if (!(await askBox({ icon: "🛣️", title: "Bỏ hành trình đang đi dở?", text: "Xe này đang đi dở một chặng. Chạy chặng mới thì hành trình cũ sẽ mất.", ok: "Chạy chặng mới", cancel: "Giữ lại", danger: true }))) return;
    deleteTrip(pick.car); delete trips[pick.car];
  }
  TRIP = pick.dist * 1000; SUBJ = pick.subj;
  Object.assign(goal, makeGoal(pick.car, pick.dist));
  if (select.value !== pick.car) useVehicle(pick.car);
  startEl.hidden = true; started = true; input.enabled = true;
  lockTrip(); planBigStorm(); placeBoss();
  voice.say({ icon: "🚦", en: `Let's go! ${pick.dist} kilometers.`, vi: `Xuất phát! Chặng ${pick.dist} km.` });
};
input.enabled = false;
let lastPick = null;
try { lastPick = JSON.parse(sessionStorage.getItem("ms-pick") || "null"); sessionStorage.removeItem("ms-pick"); } catch {}
if (lastPick) { Object.assign(pick, { car: lastPick.car, dist: lastPick.dist, subj: lastPick.subj }); if (select.value !== pick.car) useVehicle(pick.car); }   // (map: đã dựng theo MAP_N)
drawStart();
startEl.querySelectorAll("button").forEach((b) => { b.disabled = false; });   // (bảng chọn nhẹ khoá nút lúc đang nạp map)
if (lastPick && lastPick.auto === "gara") openGara(true);           // bấm Gara ở bảng chọn
else if (lastPick && lastPick.auto) $("ms-start-go").click();
window.__msLoad?.(100, "Sẵn sàng");   // tắt màn tải
// ---------- Hành trình đang đi dở: không đổi xe giữa chừng; Thoát = lưu lại, lần sau chọn lại xe đó thì đi tiếp ----------
let autoSaveT = 30;
// Những gì cần để đi tiếp: con đường (seed), quãng đường, môn, đang ở km nào, xăng, hư hại, trạm câu hỏi đã qua,
// nhiệm vụ của xe, điểm số, giờ trong ngày, khách đang trên xe
// km hiện tại của xe trên đường chính (đang ở nhánh phụ giao lộ thì lấy km lần cuối trên đường chính)
const tripPos = () => { const p = road.project(car.root.position.x, car.root.position.z); return p && p.d < p.halfW + 30 ? p.s : tripS; };
function tripData() {
  return {
    seed: SEED, start: START_BIOME, map: pick.map, km: pick.dist, subject: pick.subj, s: Math.round(tripPos()),
    fuel: +car.state.fuel.toFixed(3), damage: dmg.level, tod: +sky.tod.toFixed(4),
    cleared: obstacles.list.filter((o) => o.cleared).map((o) => o.id),
    goal: { ...goal }, stats: { ...stats },
    riders: riders.map((r) => ({ dest: r.dest })), booking: booking ? { n: booking.n, from: booking.from, dest: booking.dest } : null,
    savedAt: new Date().toISOString(),
  };
}
// Đã bắt đầu chặng: ẩn ô chọn xe, hiện nút Thoát
function lockTrip() {
  select.closest("label").hidden = true;
  $("ms-exit").hidden = false;
}
$("ms-exit").onclick = async (e) => {
  e.currentTarget.blur();
  if (!started || finished) return;
  const was = input.enabled; input.enabled = false;   // đang hỏi: thả ga, xe không tự chạy
  if (!(await askBox({ icon: "💾", title: "Lưu hành trình và thoát?", text: "Lần sau chọn lại xe này để đi tiếp từ chỗ đang dừng.", ok: "Lưu và thoát", cancel: "Chơi tiếp" }))) { input.enabled = was; return; }
  started = false;
  await saveTrip(pick.car, tripData());
  try { sessionStorage.setItem("ms-pick", JSON.stringify({ ...pick, auto: false })); } catch {}
  location.reload();
};
// Đi tiếp hành trình đã lưu (con đường đã đúng seed): đặt xe về đúng km, khôi phục xăng, hư hại, trạm đã qua, nhiệm vụ, điểm, giờ, khách
function resumeTrip(key, tr) {
  pick.car = key; pick.dist = tr.km; pick.subj = tr.subject; pick.map = lvIdx(tr.km) >= 0 ? "" : tr.map || "meadow";
  TRIP = tr.km * 1000; SUBJ = tr.subject;
  if (select.value !== key) useVehicle(key);
  land.ensure(tr.s + 2600); syncJunctions(); obstacles.extend(tr.s + 2500);
  obstacles.markCleared(tr.cleared || []); updatePassed();
  const at = spotOnRoad(tr.s);
  car.teleport(at.x, at.z, at.yaw); cam.snap();
  tripS = tr.s;
  car.state.fuel = tr.fuel ?? 1;
  dmg.setLevel(tr.damage || 0);
  if (tr.tod != null) sky.tod = tr.tod;
  Object.assign(goal, makeGoal(key, tr.km), tr.goal || {});
  Object.assign(stats, tr.stats || {});
  pendingRide = { riders: tr.riders || [], booking: tr.booking || null };
  startEl.hidden = true; started = true; input.enabled = true;
  lockTrip(); planBigStorm(); placeBoss();
  const left = ((TRIP - tr.s) / 1000).toFixed(1);
  voice.say({ icon: "▶️", en: `Welcome back! ${left} kilometers to go.`, vi: `Đi tiếp nào! Còn ${left} km.` });
}
$("ms-start-resume").onclick = (e) => {
  e.currentTarget.blur();
  const tr = trips[pick.car];
  if (!tr) return;
  const trApoc = lvIdx(tr.km) >= 0;                                 // hành trình của ải tận thế / chặng thường: đổi đúng chế độ rồi tải lại
  if (trApoc !== APOC) try { localStorage.setItem("ms-mode", trApoc ? "apoc" : "normal"); } catch {}
  if (tr.seed === SEED && (tr.start || "meadow") === START_BIOME && trApoc === APOC) return resumeTrip(pick.car, tr);
  try { sessionStorage.setItem("ms-resume", JSON.stringify({ car: pick.car, seed: tr.seed, start: tr.start || "meadow" })); } catch {}
  location.reload();                                             // tải lại trang với đúng con đường cũ rồi tự đi tiếp
};
getTrips().then((t) => {
  trips = t || {};
  if (resume && trips[resume.car] && trips[resume.car].seed === SEED) resumeTrip(resume.car, trips[resume.car]);
  else drawStart();
});
// đóng tab / tải lại trang giữa chừng: vẫn lưu (keepalive: yêu cầu gửi đi được cả khi trang đang đóng)
addEventListener("pagehide", () => { if (started && !finished) saveTrip(pick.car, tripData(), { keepalive: true }); });
window.__mission = { block, ds, apocW, get hordeT() { return hordeT; }, set hordeT(v) { hordeT = v; }, get ck() { return ck; }, setView, get combat() { return combat; }, get parts() { return parts; }, applyUpgrades, openGara, arms, mons, sets, back, stage, world: { land, road }, land, sky, skyBeasts, tow, get dmg() { return dmg; }, get cam() { return cam; }, get car() { return car; }, input, useVehicle, obstacles, traffic, pax, get riders() { return riders; }, get booking() { return booking; }, get blocking() { return blocking; }, start: () => $("ms-start-go").click(), pick, goal, stats, showEnd, get best() { return best; }, snd, wx, splash, mist, tripData, resumeTrip, get trips() { return trips; }, get bigStorm() { return bigStorm; }, rainAt, stormAt };
