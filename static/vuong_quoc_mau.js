// Mảnh mẫu vùng Vương quốc: làm đẹp cảnh ở đây trước (theo cảnh mẫu cổng núi canh_mau.js). Cảnh nằm ở lib3d/kingdomregion.js
// (trang game game.js dùng chung); trang này chỉ thêm máy quay xem tổng quan, 1 toán lính để so độ rõ, công tắc đo / chụp thử.
// Trang: /static/vuong_quoc_mau.html   #x|z|khoảng cách: nhìn chỗ khác lúc mở   ·  thêm |shot: chụp ảnh (chạy thử ngầm), |view=x,y,z,tx,ty,tz: chụp từ góc tự chọn
// Công tắc cảnh: |oldgrass |nostream |nosouth |nomist |nogreen |nocliff |liveshadow · đo: |noqueue |full |noaa |bsdebug |bsmap |probe |nohouse |noland
import { THREE } from "./lib3d/core.js";
import { createStage, mapControls, freeControls } from "./lib3d/world.js";
import { colorGrade, vignette } from "./vq/lib3d/mood.js";
import { makeSoldier, crowd } from "./lib3d/soldier.js";
import { loadPaladins, makePaladin } from "./vq/lib3d/paladin_crowd.js";
import { createPerfMeter } from "./lib3d/perf.js";
import { blobShadows } from "./vq/lib3d/bakelight.js";
import { autoResolution } from "./lib3d/autores.js";
import { createBuildQueue } from "./lib3d/buildqueue.js";
import { preloadTextures } from "./lib3d/texcache.js";
import { createKingdomRegion } from "./vq/lib3d/kingdomregion.js";
import { loadRealTrees } from "./lib3d/realtree.js";
import { loadFauna } from "./vq/lib3d/fauna.js";
import { makeAnimal } from "./lib3d/animals.js";
import { herdMember } from "./vq/lib3d/wildherds.js";
import "./lib3d/wildlife.js";
import { createLod } from "./lib3d/lod.js";

await preloadTextures();                           // ảnh dán đã vẽ sẵn thành file (static/tex/) -> khỏi vẽ lại ~4 s mỗi lần mở
const t0 = performance.now();
let tMark = t0; const mark = (n) => { const t = performance.now(); console.log(`PROBE T ${n} ${Math.round(t - tMark)}ms`); tMark = t; };   // đo thời gian dựng từng phần (chạy thử)
const holder = document.getElementById("stage");
const [fx = "0", fz = "20", dist = "85"] = location.hash.slice(1).split("|");
// Dựng dần theo tầm nhìn (buildqueue.js): nhà, cây, bụi gần chỗ đang nhìn dựng trước, mỗi khung hình ~10 ms -> cảnh hiện sau 1-2 giây.
// #noqueue: dựng hết rồi mới hiện (như cũ)
let controls = null;
const queue = createBuildQueue({ budget: 10, focus: () => controls?.target ?? { x: +fx, z: +fz } });

// ---------- Sân khấu ----------
const VIEW_DIR = new THREE.Vector3(0, 1.15, 1).normalize(), focus = new THREE.Vector3(+fx, 0, +fz);
const stage = createStage(holder, {
  camera: focus.clone().addScaledVector(VIEW_DIR, +dist).toArray(), target: focus.toArray(),
  sky: 0xb4dcf2, fogFar: 2200, shadowSize: 90, sunPos: [80, 130, 50], followShadow: true, near: 1, antialias: !location.hash.includes("noaa"), softShadow: location.hash.includes("soft"),
});
colorGrade(stage.renderer, { shadow: 0x2f4a5a, light: 0xe8eadf, tint: 0.3, saturation: 0.86, contrast: 1.05 });
const vig = vignette(holder, { strength: 1 });
// độ phân giải tự chỉnh giữ ~45 FPS (máy yếu màn to nghẽn ở số điểm ảnh); #full: khoá đủ nét để so sánh
const ares = autoResolution(stage.renderer, { target: 45, min: 0.7 });
if (location.hash.includes("full")) ares.lock(1);
else if (location.hash.includes("lowres")) ares.lock(0.7);                  // chạy thử: khoá độ nét thấp nhất
stage.scene.environment = null;                    // Vương quốc không phản chiếu phòng (env 0): bỏ hẳn cho shader khỏi đọc ảnh phản chiếu (~1 FPS)
if (location.hash.includes("free")) { const h = document.querySelector(".hint"); if (h) h.innerHTML = "Máy quay tự do · <b>kéo chuột trái</b>: xoay · <b>kéo chuột phải</b>: trượt · <b>lăn chuột</b>: gần / xa · <b>W A S D</b>: bay · <b>Q / E</b>: hạ / nâng · giữ <b>Shift</b>: nhanh · <b>F3</b>: FPS"; }
{ const hint = document.querySelector(".hint"), base = hint.innerHTML; let t = 0; stage.onFrame((dt) => { if ((t += dt) < 1) return; t = 0; hint.innerHTML = `${base} · độ nét ${Math.round(ares.scale * 100)}%`; }); }
stage.onFrame((dt) => ares.update(dt));
const perf = createPerfMeter(stage.renderer, { key: "F3", show: true, scene: stage.scene, camera: stage.camera, sun: stage.sun });

// ---------- Cảnh vùng Vương quốc (kingdomregion.js) ----------
mark("sân khấu");
await loadFauna().catch((e) => console.warn("Bướm / chim: không tải được", e));   // bướm, đại bàng, hải âu (fauna.js)
await loadRealTrees().catch(() => null);                           // cây thật (cổ thụ ven đường / trong làng)
const region = createKingdomRegion(stage, { queue, vignette: vig, flags: location.hash, mark });
const { land, village, gs } = region;

// ---------- Một toán lính trên sân (để so độ rõ với cảnh) ----------
stage.scene.add(crowd.group);
const troops = [];
const KIT = [["spearman", "spear"], ["swordsman", "sword"], ["archer", "bow"]];
const PAL = await loadPaladins({ scene: stage.scene }).catch(() => null);   // lính kiếm / giáo + khiên: mô hình Paladin (áo xanh Vương quốc, cuối hàng vài hắc kỵ sĩ)
for (let i = 0; i < 30; i++) {
  const [kind, w] = KIT[i % 3], x = 24 + (i % 10) * 2.4, z = 4 + Math.floor(i / 10) * 2.6;
  if ((kind === "swordsman" || kind === "spearman") && PAL) {
    const p = makePaladin({ kit: i > 24 ? "dark" : "kingdom", weapon: kind === "spearman" && i % 2 ? "pike" : w });   // xen lính thương 2 tay
    p.position.set(x, land.heightAt(x, z), z); if (!(i % 4)) p.userData.paladin.play(p.userData.weapon.kind === "pike" ? "PikeWalk" : "Walk", { fade: 0 });
    stage.scene.add(p); troops.push(p); continue;
  }
  const p = makeSoldier({ kind, seed: i });
  p.userData.equip(w); p.userData.setPose(i % 4 ? "stand" : "walk");
  p.position.set(x, land.heightAt(x, z) + 0.972, z);
  stage.scene.add(p); troops.push(p);
}
// ---------- Thú hoang rừng sồi: đứng yên theo đàn ở trảng (trang game: đi lang thang, săn lấy thịt); bản nhẹ khi ở xa (lod.js) ----------
const lod = createLod(stage.camera, { near: 55, far: 140, ...(location.hash.includes("noimp") ? {} : { renderer: stage.renderer, scene: stage.scene }) });   // xa hơn 224 m: thú / quái thành tấm ảnh vẽ hàng loạt (impostor.js)
stage.onFrame((dt) => lod.update(dt));
if (!location.hash.includes("noherd")) region.herds?.forEach((h, hi) => {
  for (let i = 0; i < h.count; i++) {
    const a = i * 2.4 + hi, d = 3 + i * 2.2, x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d;
    const m = makeAnimal(h.type, { seed: 900 + hi * 37 + i * 5, size: 0.95 + (i % 3) * 0.05, ...herdMember(i, h.count, h.type) });   // đực / cái / con non (wildherds.js)
    m.position.set(x, land.heightAt(x, z), z); m.rotation.y = a * 1.7;
    stage.scene.add(m); lod.add(m);
  }
});
// ---------- Máy quay RTS: lùi xa tới 450 m (gấp 5 trong game) để xem tổng quan mảnh mẫu ----------
addEventListener("hashchange", () => location.reload());   // mọi cờ đọc từ đuôi # lúc dựng map -> đổi đuôi # thì tải lại trang
// #free: máy quay tự do (xoay mọi góc, bay W A S D) - mở sẵn nhìn về quả núi tây từ phía làng
controls = location.hash.includes("free")
  ? freeControls(stage, { heightAt: region.viewHeightAt ?? land.heightAt, target: [-650, 60, 0], from: [-120, 140, 160] })
  : mapControls(stage, { bounds: region.viewBounds ?? region.bounds, minDist: 18, maxDist: 450, heightAt: region.viewHeightAt ?? land.heightAt, tilt: [41, 84], tiltDist: [21.6, 49.5] });   // góc nghiêng y như trong game (18-90 m)
stage.onFrame((dt, t) => { region.update(dt, t, controls); crowd.update(stage.camera); PAL?.update(dt, stage.camera); perf.update(); });
// lính: nhận ảnh bóng vẽ sẵn + bóng tròn mờ dưới chân (blobShadows)
if (gs) {
  stage.onFrame(() => region.receive(crowd.group));                                         // khối vẽ lính tạo dần theo loại / mức chi tiết
  const blobs = blobShadows({ sun: stage.sun });
  stage.scene.add(blobs.mesh);
  stage.onFrame(() => blobs.update(troops, (o, v) => v.set(o.position.x, land.heightAt(o.position.x, o.position.z), o.position.z)));
  if (location.hash.includes("bsdebug")) gs.debug(true);
  if (location.hash.includes("bsmap")) {                                                   // xem ảnh bóng (chạy thử): thu 4096 -> 1024, ghi ra log
    const r = 4096, px = new Uint8Array(r * r);                                             // ảnh 1 kênh: 1 byte / điểm
    stage.renderer.readRenderTargetPixels(gs.target, 0, 0, r, r, px);
    const c = document.createElement("canvas"); c.width = c.height = 1024; const g = c.getContext("2d"), im = g.createImageData(1024, 1024);
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) { const v = px[y * 4 * r + x * 4]; im.data.set([v, v, v, 255], (y * 1024 + x) * 4); }
    g.putImageData(im, 0, 0); console.log("PROBE shot " + c.toDataURL("image/jpeg", 0.8));
  }
}
// công tắc đo FPS từng phần (chạy thử)
if (location.hash.includes("noshadow")) stage.sun.castShadow = false;
if (location.hash.includes("nohouse")) village.group.visible = false;
if (location.hash.includes("probe")) { let n = 0, t = 0; stage.scene.traverse((m) => { if (m.isMesh && m.castShadow && m.visible) { n++; t += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); } }); console.log(`PROBE casters ${n} tris ${Math.round(t)}`); }
if (location.hash.includes("noland")) land.group.visible = false;
if (location.hash.includes("probe")) land.group.children.forEach((o) => { let t = 0, cast = 0; o.traverse((m) => { if (m.isMesh) { const c = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; t += c * (m.isInstancedMesh ? m.count : 1); cast += m.castShadow ? 1 : 0; } }); console.log(`PROBE land ${o.name || o.type} tris ${Math.round(t)} cast ${cast} vis ${o.visible}`); });
console.log(`PROBE build ${Math.round(performance.now() - t0)}ms (còn ${queue.left} việc dựng dần)`);
stage.onFrame(() => queue.update());
queue.onDone(() => console.log(`PROBE ready ${Math.round(performance.now() - t0)}ms`));
if (location.hash.includes("probe")) console.log("PROBE ponds " + JSON.stringify(region.ponds?.map((p) => [Math.round(p.x), Math.round(p.z), Math.round(p.r)])));
if (location.hash.includes("noqueue")) queue.flush();
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("loading")?.remove()));   // bỏ chữ chờ sau khi vẽ khung hình đầu
window.__vq = { stage, region, land, village, controls, THREE };
if (location.hash.includes("probe")) console.log("PROBE cầu " + JSON.stringify(land.bridges.map(([a, b]) => [Math.round(a.x), Math.round(a.z), Math.round(b.x), Math.round(b.z)])));

// |shot: chụp khung hình thứ 90 (vẽ lại rồi đọc ngay, tô thêm tối góc CSS) + đo FPS 300 khung hình sau đó
if (location.hash.includes("shot")) {
  let n = 0, tA = 0;
  stage.onFrame(() => {
    if (queue.left) return;                                       // chụp / đo khi đã dựng xong hết
    n++;
    const V = location.hash.match(/view=([-\d.,]+)/)?.[1].split(",").map(Number);   // |view=x,y,z,tx,ty,tz: chụp từ góc tự chọn (chạy thử)
    if (V && n >= 80 && n <= 90) { stage.camera.position.set(V[0], V[1], V[2]); stage.camera.lookAt(V[3], V[4], V[5]); stage.camera.updateMatrixWorld(); }
    if (n === 90) {
      const r = stage.renderer; r.render(stage.scene, stage.camera);
      const c = document.createElement("canvas"); c.width = r.domElement.width; c.height = r.domElement.height;
      const g = c.getContext("2d"); g.drawImage(r.domElement, 0, 0);
      const gr = g.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) / 2);
      gr.addColorStop(0.55, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${vig.style.opacity})`); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
      console.log("PROBE shot " + c.toDataURL("image/jpeg", 0.8));
      tA = performance.now();
    }
    if (n === 390) { const i = stage.renderer.info.render; console.log(`PROBE fps ${(300000 / (performance.now() - tA)).toFixed(1)} calls ${i.calls} tris ${i.triangles}`); }
    if (n === 700) tA = performance.now();
    if (n === 1000) console.log(`PROBE fps2 ${(300000 / (performance.now() - tA)).toFixed(1)} scale ${ares.scale.toFixed(2)}`);
  });
}
