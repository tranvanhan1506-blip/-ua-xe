// Cảnh mẫu "Cổng núi trong mưa": thử ảnh dán tự vẽ (surfaces.js) + vật đứng yên ít khối (scenery.js) + bóng vẽ sẵn (bakelight.js)
// + không khí (mood.js: màu phim, mưa, sương), đo FPS bằng F3. Giữ làm chuẩn để áp vào Thế giới rồng.
// Mở: /static/canh_mau.html (không cần đăng nhập). Chuột trái xoay, lăn chuột phóng to / thu nhỏ, chuột phải kéo.
import { THREE, mergeStatic } from "./lib3d/core.js";
import { createStage } from "./lib3d/world.js";
import { makeNoise } from "./lib3d/terrain.js";
import { rng } from "./lib3d/nature.js";
import { blendSurface, surface, SCALE } from "./lib3d/surfaces.js";
import { cliff, gate, bridge, ferns } from "./lib3d/scenery.js";
import { shrubs } from "./lib3d/shrubs.js";
import { makeBigTree } from "./lib3d/bigtree.js";
import { colorGrade, vignette, createRain, createMistBanks } from "./vq/lib3d/mood.js";
import { createPerfMeter } from "./lib3d/perf.js";
import { bakeLight } from "./vq/lib3d/bakelight.js";
import { house, hall, pagoda, terrace, mergeBuildings, setArchNight } from "./lib3d/kientruc.js";

const SKY = 0x52646e;
const stage = createStage(document.getElementById("stage"), {
  camera: [6, 34, 100], target: [0, 4, 12], sky: SKY, fogFar: 240, shadowSize: 90, sunPos: [-40, 90, 30], near: 0.5,
});
const { scene, controls } = stage;
scene.environment = null;                                   // trời âm u: chỉ ánh sáng trời + mặt trời yếu, không phản chiếu phòng
scene.fog = new THREE.FogExp2(SKY, 0.0085);
stage.hemi.color.set(0xb8c8d4); stage.hemi.groundColor.set(0x2c3424); stage.hemi.intensity = 1.4;
stage.sun.color.set(0xd0dce6); stage.sun.intensity = 1.3;
Object.assign(controls, { minDistance: 30, maxDistance: 160, maxPolarAngle: 1.4 });
colorGrade(stage.renderer, { shadow: 0x2f4a5a, light: 0xdfe8e0, tint: 0.4, saturation: 0.8, contrast: 1.06 });   // màu phim: tối ngả xanh rêu
vignette(document.getElementById("stage"), { strength: 0.6 });

// ---------- Địa hình: đường mòn từ cổng ra, khe suối cắt ngang (z ≈ 36), đất dốc lên 2 bên và phía sau cổng ----------
const N = makeNoise(7);
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const RAVINE_Z = 36;
const still = [];                                           // vật đứng yên -> vẽ sẵn bóng (bakeLight) ở cuối
const pathX = (z) => 1.5 * Math.sin(z * 0.06);
function heightAt(x, z) {
  const side = smooth(10, 34, Math.abs(x - pathX(z))), back = smooth(25, 70, -z);
  const ravine = 1 - smooth(5, 9.5, Math.abs(z - RAVINE_Z));
  return side * 16 + back * 20 - ravine * 9 + N.fbm(x * 0.05, z * 0.05, 4) * (0.6 + side * 4) + N.fbm(x * 0.3, z * 0.3, 2) * 0.15;
}
{
  const S = 260, geo = new THREE.PlaneGeometry(S, S, 220, 220).rotateX(-Math.PI / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(p.count * 3), blend = new Float32Array(p.count);
  const white = new THREE.Color(1, 1, 1), rock = new THREE.Color(0x8c9496), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = heightAt(x, z);
    p.setY(i, y);
    uv.setXY(i, x / SCALE.moss, z / SCALE.moss);
    const slope = Math.hypot(heightAt(x + 0.5, z) - y, heightAt(x, z + 0.5) - y) / 0.5;
    const onPath = (1 - smooth(2, 3.8, Math.abs(x - pathX(z)))) * smooth(-34, -30, z) * (1 - smooth(-0.5, 0.5, -Math.abs(z - RAVINE_Z) + 9));
    c.copy(white).lerp(rock, smooth(0.7, 1.4, slope));
    blend[i] = onPath;
    c.toArray(col, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("blend", new THREE.BufferAttribute(blend, 1));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, blendSurface("moss", "dirt"));          // rêu, đường mòn là đất sỏi
  // vẽ sau cùng: chỗ đất bị vách / cây / bụi che thì card bỏ qua, không tô rồi tô đè (three xếp theo thứ tự tạo vật liệu trước,
  // vật liệu đất tạo sớm nhất nên mặc định bị vẽ đầu tiên) -> Iris 5100: ~49 -> ~54 FPS
  ground.renderOrder = 1;
  ground.receiveShadow = true;
  scene.add(ground);
  still.push(ground);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(S, 14).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1c3236, roughness: 0.12, metalness: 0.3 }));
  water.position.set(0, -7.6, RAVINE_Z);
  scene.add(water);
}

// ---------- Vách núi 2 bên đường + phía sau cổng (gộp hết thành 1 lệnh vẽ) ----------
{
  const R = rng(5), g = new THREE.Group();
  const put = (x, z, r, h) => {
    const m = cliff({ r, h, seed: Math.floor(R() * 1000), lean: [(R() - 0.5) * 8, (R() - 0.5) * 8] });
    m.position.set(x, heightAt(x, z) - 4, z);
    m.rotation.y = R() * Math.PI * 2;
    g.add(m);
  };
  for (let z = -70; z <= 120; z += 14 + R() * 8) {
    for (const sx of [-1, 1]) put(sx * (30 + R() * 16), z + R() * 6, 8 + R() * 6, 30 + R() * 35);
  }
  for (let i = 0; i < 9; i++) put(-50 + i * 12 + R() * 6, -45 - R() * 60, 10 + R() * 8, 45 + R() * 40);
  mergeStatic(g);
  scene.add(g);
  still.push(g);
}

// ---------- Cổng núi + cầu gỗ ----------
const theGate = gate({ span: 10 });
theGate.position.set(pathX(0), heightAt(pathX(0), 0) - 0.2, 0);
scene.add(theGate);
const theBridge = bridge({ len: 24, legs: 9 });
theBridge.position.set(pathX(RAVINE_Z), 0.15, RAVINE_Z);
scene.add(theBridge);
still.push(theGate, theBridge);

// ---------- Thị trấn cổ trang sau cổng núi: nhà 2 bên đường lên dốc (mặt quay ra đường), đại điện cuối đường, lầu tháp trên đồi ----------
// Mỗi nhà đứng trên bệ đá kè (terrace) lấp chỗ đất thấp dưới chân nhà. lots: chỗ đã xây (cây, bụi, dương xỉ tránh ra)
const TREES = [[-13, 6, "ancient"], [14, -9, "sao"], [-18, 24, "non"], [17, 16, "da"], [-22, 52, "non"], [-14, -20, "sao"], [20, -26, "non"]];
const lots = [], built = [];
const onLot = (x, z, pad = 0) => lots.some((l) => Math.abs(x - l.x) < l.hw + pad && Math.abs(z - l.z) < l.hd + pad);
function build(obj, x, z, ry) {
  const [fw, fd] = obj.userData.foot, turned = Math.abs(Math.sin(ry)) > 0.5;
  const hw = (turned ? fd : fw) / 2, hd = (turned ? fw : fd) / 2;
  if (onLot(x, z, 1) || TREES.some(([tx, tz]) => Math.abs(tx - x) < hw + 2 && Math.abs(tz - z) < hd + 2)) return false;
  let lo = Infinity, hi = -Infinity;
  for (let u = -1; u <= 1; u += 0.5) for (let v = -1; v <= 1; v += 0.5) {
    const y = heightAt(x + u * hw, z + v * hd); lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  const base = terrace({ w: (turned ? fd : fw) + 1, d: (turned ? fw : fd) + 1, h: hi - lo + 1 });   // bệ tính theo hướng thế giới
  base.position.set(x, hi, z);
  obj.position.set(x, hi, z);
  obj.rotation.y = ry;
  built.push(base, obj);
  lots.push({ x, z, hw: hw + 0.5, hd: hd + 0.5 });
  return true;
}
build(hall({ level: 3 }), pathX(-38), -38, 0);
build(pagoda({ floors: 5 }), pathX(-24) + 22, -26, -Math.PI / 2);
for (let z = -10, k = 0; z >= -30; z -= 10) for (const side of [-1, 1]) for (const row of [0, 1]) {
  const x = pathX(z) + side * (9 + row * 12), zz = z - row * 3 - (side > 0 ? 4 : 0);
  build(house({ bays: 3, floors: row ? 1 : (k % 3 === 1 ? 1 : 2), seed: 11 + k++ }), x, zz, -side * Math.PI / 2);
}
{ const town = mergeBuildings(built); scene.add(town); still.push(town); }   // cả phố gộp theo vật liệu -> vài lệnh vẽ
// bậc đá dọc đường lên đại điện (mỗi bậc 1 phiến, gộp thành 1 lệnh vẽ)
{
  const g = new THREE.Group(), mat = surface("ashlar");
  for (let z = -6; z >= -30; z -= 0.9) {
    const x = pathX(z), y = heightAt(x, z), m = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 1.0), mat);
    m.position.set(x, y + 0.05, z);
    g.add(m);
  }
  mergeStatic(g);
  scene.add(g);
  still.push(g);
}
// ban đêm (phím N): trời tối, cửa giấy + đèn lồng sáng; ngày mưa vẫn le lói đèn
let night = false;
setArchNight(0.3);
addEventListener("keydown", (e) => {
  if (e.key !== "n" && e.key !== "N") return;
  night = !night;
  setArchNight(night ? 2.2 : 0.3);
  scene.fog.density = night ? 0.0055 : 0.0085;                           // đêm sương mỏng hơn: đèn phố xa không bị nhoà mất
  const NIGHT_SKY = 0x1a2433;                                            // đêm trăng: trời xanh lam thẫm, ánh trăng lạnh đủ thấy dáng mái
  stage.hemi.color.set(night ? 0x6a7ca8 : 0xb8c8d4); stage.hemi.intensity = night ? 0.75 : 1.4;
  stage.sun.color.set(night ? 0x8fa4d0 : 0xd0dce6); stage.sun.intensity = night ? 0.45 : 1.3;
  scene.fog.color.set(night ? NIGHT_SKY : SKY);
  scene.background.set(night ? NIGHT_SKY : SKY);
  mist.items.forEach((s) => s.m.material.color.set(night ? 0x2c3a4c : 0xaebcc4));   // sương ban đêm không sáng trắng
});

// ---------- Vẽ sẵn bóng + tối góc vào vật đứng yên, tắt bóng đổ tính trực tiếp ----------
console.log(`dựng cảnh (gồm vẽ ảnh dán): ${Math.round(performance.now())} ms`);
const t0 = performance.now(), bake = bakeLight(still, { sun: stage.sun });
console.log(`bakeLight: ${bake.verts} đỉnh, ${bake.cells} ô lưới, ${Math.round(performance.now() - t0)} ms`);
still.forEach((o) => o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = false; }));
stage.sun.castShadow = false;

// ---------- Cây to 2 bên đường + dương xỉ phủ đất (độ sáng lấy từ bóng vẽ sẵn của mặt đất) ----------
const ground = still[0], gcol = ground.geometry.attributes.color;
const shadeAt = (x, z) => {                                 // độ sáng mặt đất đã vẽ sẵn bóng tại (x, z)
  const col = Math.round((x + 130) / 260 * 220), row = Math.round((z + 130) / 260 * 220);
  if (col < 0 || row < 0 || col > 220 || row > 220) return 1;
  return gcol.getY(row * 221 + col) * 1.1;
};
const trees = [];
TREES.forEach(([x, z, kind], i) => {
    const t = makeBigTree(kind, { seed: 3 + i * 5, size: 0.5 + (i % 3) * 0.08, detail: "low" });   // bản nhẹ: camera không lại gần quá 30 m
    t.position.set(x, heightAt(x, z) - 0.2, z);
    t.rotation.y = i * 1.3;
    t.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = false; });
    scene.add(t);
    trees.push(t);
  });
scene.add(ferns({
  count: 900, place: (i, R) => {
    const x = (R() - 0.5) * 80, z = -40 + R() * 140, y = heightAt(x, z);
    if (Math.abs(x - pathX(z)) < 3.5 || y < -6.5 || onLot(x, z)) return null;   // chừa đường mòn, đáy suối, chỗ có nhà
    if (Math.hypot(heightAt(x + 1, z) - y, heightAt(x, z + 1) - y) > 1.3) return null;   // vách quá dốc
    return { x, y: y - 0.1, z, s: 0.8 + R() * 0.7, k: Math.min(1, shadeAt(x, z)) };
  },
}));
// Bụi cây: dày ven đường mòn, thưa dần ra xa (mỗi kiểu 2 dáng = 2 lệnh vẽ)
[["round", 110, 1], ["low", 120, 2], ["tall", 90, 3]].forEach(([kind, count, seed]) => scene.add(shrubs({
  kind, count, seed, place: (i, R) => {
    const z = -30 + R() * 130, side = R() < 0.5 ? -1 : 1, x = pathX(z) + side * (3.8 + R() ** 2 * 26), y = heightAt(x, z);
    if (y < -6.5 || Math.abs(z - RAVINE_Z) < 7 || onLot(x, z, 0.5)) return null;   // không mọc dưới suối, trong nhà
    if (Math.hypot(heightAt(x + 1, z) - y, heightAt(x, z + 1) - y) > 1.1) return null;
    return { x, y: y - 0.15, z, s: 1 + R() * 0.8, k: Math.min(1, shadeAt(x, z)) * 0.85 };
  },
})));

// ---------- Mưa + dải sương trôi ----------
const rain = createRain(scene, { count: 6000 });
const mist = createMistBanks(scene, { spots: [[0, -4, 36], [-20, 8, 10], [18, 10, -20], [0, 14, -50], [-25, 12, 70], [22, 6, 45], [0, 3, 90]] });
stage.onFrame((dt, t) => {
  rain.update(t, stage.camera, controls.target);
  mist.update(t);
  trees[0].userData.update(dt, t);                          // gió lá (dùng chung cho mọi cây)
});

// ---------- Bảng đo F3 (bật sẵn) ----------
const perf = createPerfMeter(stage.renderer, { show: true, scene, camera: stage.camera, sun: stage.sun });
stage.onFrame(() => perf.update());
window.__canh = { stage, perf, heightAt, THREE };
if (location.hash === "#night") dispatchEvent(new KeyboardEvent("keydown", { key: "n" }));   // mở sẵn ban đêm: canh_mau.html#night
