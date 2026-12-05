// Thư viện dựng cảnh: sân khấu 3D (ánh sáng, camera), đường xá, lô đất, đèn đường.
import { THREE, MAT, paint, glow, box, cyl, sphere, flat, sign, mergeStatic } from "./core.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// ---------- Sân khấu: renderer + ánh sáng + camera xoay bằng chuột ----------

// followShadow: mặt trời (và vùng đổ bóng) đi theo chỗ camera đang nhìn - dùng cho bản đồ lớn
// antialias: khử răng cưa (MSAA) - máy yếu màn to có thể tắt cho nhanh · softShadow: bóng mềm PCFSoft (đắt) / false: PCF thường (nhẹ hơn nhiều)
// Lỗi chạy: hiện lên góc trái màn hình (mỗi lỗi khác nhau 1 lần) để người chơi chụp gửi lại - cả lỗi ngoài vòng vẽ
const shownErrors = new Set();
export function showError(e) {
  const msg = String(e?.stack || e?.message || e).split("\n").slice(0, 4).join("\n");
  if (shownErrors.has(msg) || shownErrors.size > 5) return;
  shownErrors.add(msg); console.error(e);
  let box = document.getElementById("err-box");
  if (!box) {
    box = document.createElement("pre"); box.id = "err-box";
    box.style.cssText = "position:fixed;left:8px;top:8px;z-index:200;max-width:60vw;margin:0;padding:8px;background:rgba(80,0,0,.85);color:#fdd;font:12px monospace;white-space:pre-wrap;pointer-events:none";
    document.body.appendChild(box);
  }
  box.textContent += (box.textContent ? "\n\n" : "Lỗi (chụp màn hình gửi lại):\n") + msg;
}
window.addEventListener("error", (ev) => showError(ev.error || ev.message));
window.addEventListener("unhandledrejection", (ev) => showError(ev.reason));

export function createStage(container, { camera: camPos = [0, 40, 60], target = [0, 0, 0], sky = 0xa8d8f0, fogFar = 220, shadowSize = 60, sunPos = [40, 70, 30], sunTarget = [0, 0, 0], followShadow = false, near = 0.1, antialias = true, softShadow = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias });
  renderer.debug.onShaderError = (gl, program, vs, fs) =>
    showError("Shader lỗi: " + (gl.getProgramInfoLog(program) || "") + (gl.getShaderInfoLog(fs) || "") + (gl.getShaderInfoLog(vs) || ""));
  renderer.domElement.addEventListener("webglcontextlost", () => showError("Mất WebGL (card đồ hoạ quá tải / lỗi) - tải lại trang"));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = softShadow ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  // Môi trường phản chiếu: kim loại, kính, sơn bóng có ánh sáng phản chiếu
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.fog = new THREE.Fog(sky, fogFar * 0.45, fogFar);

  // near lớn hơn -> chiều sâu chính xác hơn, tránh sọc nhấp nháy giữa các mặt phẳng sát nhau khi nhìn xa
  const camera = new THREE.PerspectiveCamera(40, 1, near, Math.max(600, fogFar * 1.5));
  camera.position.set(...camPos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...target);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2.15;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x7cb342, 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.0);
  sun.position.set(...sunPos);
  sun.target.position.set(...sunTarget);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;          // chống vệt sọc bóng đổ trên mặt phẳng lớn
  Object.assign(sun.shadow.camera, { left: -shadowSize, right: shadowSize, top: shadowSize, bottom: -shadowSize, far: 300 });
  const sunOffset = new THREE.Vector3(...sunPos).sub(new THREE.Vector3(...sunTarget));
  scene.add(sun);

  const frameFns = [];
  const frameLabel = () => {                                                  // file:dòng đã gọi stage.onFrame (bỏ qua chính world.js)
    const L = (new Error().stack || "").split(/\r?\n/).slice(1).find((l) => /\.js/.test(l) && !/\/world\.js/.test(l)) || "";
    const m = L.match(/([\w.-]+\.js)(?:\?[^:]*)?:(\d+)/); return m ? `${m[1]}:${m[2]}` : "?";
  };
  const clock = new THREE.Clock();
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (api.paused) return;                // đang dựng bản đồ (màn hình chờ loader.js): chưa chạy, chưa vẽ
    const T = renderer.timing || (renderer.timing = { logic: 0, render: 0, idle: 0, end: 0 }), t0 = performance.now();   // đo (perf.js F3): tính toán / vẽ / chờ
    if (T.end) T.idle = t0 - T.end;
    const parts = T.parts || (T.parts = {});                                    // đo từng phần (perf.js F3 "Tốn nhất"): tên = file:dòng nơi gọi onFrame (hoặc tên tự đặt)
    for (const fn of frameFns) { const a = performance.now(); try { fn(dt, t); } catch (e) { showError(e); } parts[fn.__lbl] = (parts[fn.__lbl] || 0) + performance.now() - a; }   // 1 phần lỗi: vẫn vẽ tiếp (không đen màn), hiện lỗi lên góc
    controls.update();
    if (followShadow) {
      sun.target.position.copy(controls.target);
      sun.position.copy(controls.target).add(sunOffset);
    }
    const t1 = performance.now();
    renderer.render(scene, camera);
    T.end = performance.now(); T.logic = t1 - t0; T.render = T.end - t1;
  });

  const api = {
    paused: false,                       // true = tạm dừng chạy / vẽ (lúc đang dựng bản đồ)
    renderer, scene, camera, controls, sun, hemi,
    sunOffset,                           // hướng mặt trời so với điểm nhìn (đổi được: ngày đêm, sky.js)
    onFrame: (fn, name = null) => { fn.__lbl = name ?? frameLabel(); return frameFns.push(fn); },   // name: tên hiện ở bảng F3 (bỏ trống = file:dòng)
    tick: (dt, t = clock.elapsedTime) => frameFns.forEach((fn) => fn(dt, t)),   // chạy 1 khung hình logic (không vẽ) - dùng khi chạy thử tự động
    pick: (targets, handlers) => pick(renderer, camera, targets, handlers),
  };
  return api;
}

// Rê chuột / bấm vào vật: handlers = { hover(obj|null), click(obj), ground(point) }. targets là danh sách vật gốc.
// ground: bấm trúng chỗ trống thì nhận toạ độ điểm trên mặt đất (y = 0)
function pick(renderer, camera, targets, { hover, click, ground }) {
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ray = new THREE.Raycaster();
  const el = renderer.domElement;
  let current = null, downAt = null;

  function hit(e) {
    const r = el.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const found = ray.intersectObjects(targets, true)[0];
    if (!found) return null;
    let o = found.object;
    while (o && !targets.includes(o)) o = o.parent;
    return o;
  }
  el.addEventListener("pointermove", (e) => {
    const o = hit(e);
    if (o !== current) {
      current = o;
      el.style.cursor = o ? "pointer" : "";
      hover && hover(o);
    }
  });
  el.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
  el.addEventListener("pointerup", (e) => {
    // Chỉ tính là "bấm" khi không kéo chuột (kéo là xoay camera)
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const o = hit(e);
    if (o && click) click(o);
    else if (!o && ground) {
      const p = ray.ray.intersectPlane(floor, new THREE.Vector3());
      if (p) ground(p);
    }
  });
}

// ---------- Đồ vật đường phố ----------

export function streetLamp() {
  const g = new THREE.Group();
  g.add(cyl(0.1, 5, MAT.dark, 0, 2.5, 0, { seg: 8 }));
  g.add(box(1.2, 0.1, 0.1, MAT.dark, 0.55, 5, 0));
  g.add(box(0.5, 0.15, 0.3, MAT.dark, 1.1, 4.92, 0));
  g.add(box(0.4, 0.04, 0.25, glow(0xfff3b0, 1), 1.1, 4.83, 0));
  return mergeStatic(g);
}

// ---------- Khu phố: lưới đường + lô đất ----------

// cols x rows ô phố, mỗi ô rộng `block` mét, đường rộng `road` mét.
// Trả về { group, lots }. lots[i] = { id, x, z, size, used }
// extend: đường kéo dài ra ngoài khu phố bao nhiêu mét
// grass: có trải cỏ nền quanh khu phố không (tắt khi đã có naturalGround bên dưới)
export function makeTown({ cols = 4, rows = 3, block = 56, road = 10, sidewalk = 2, extend = 90, grass = true } = {}) {
  const g = new THREE.Group();
  const EX = cols * block, EZ = rows * block;
  const roadX = Array.from({ length: cols + 1 }, (_, i) => -EX / 2 + i * block);   // đường dọc (theo trục z)
  const roadZ = Array.from({ length: rows + 1 }, (_, i) => -EZ / 2 + i * block);   // đường ngang (theo trục x)

  // Cỏ ngoài cùng + mặt nhựa toàn khu
  if (grass) g.add(flat((EX + extend * 2) * 3, (EZ + extend * 2) * 3, MAT.grass, 0, -0.02, 0));
  g.add(flat(EX + road, EZ + road, MAT.asphalt, 0, 0, 0));
  // Các đường chạy tiếp ra ngoài khu phố (về 2 phía) + vạch giữa
  const outX = EX / 2 + road / 2, outZ = EZ / 2 + road / 2;

  for (const x of roadX) [-1, 1].forEach((s) => {
    g.add(flat(road, extend, MAT.asphalt, x, 0, s * (outZ + extend / 2)));
    for (let d = 3; d < extend; d += 3) g.add(flat(0.18, 1.5, MAT.line, x, 0.02, s * (outZ + d)));
  });
  for (const z of roadZ) [-1, 1].forEach((s) => {
    g.add(flat(extend, road, MAT.asphalt, s * (outX + extend / 2), 0, z));
    for (let d = 3; d < extend; d += 3) g.add(flat(1.5, 0.18, MAT.line, s * (outX + d), 0.02, z));
  });

  // Vạch kẻ giữa đường (bỏ qua ngã tư) + vạch qua đường
  const nearCross = (v, list) => list.some((c) => Math.abs(v - c) < road / 2 + 2.6);
  for (const x of roadX) {
    for (let z = -EZ / 2 - road / 2 + 1; z < EZ / 2 + road / 2; z += 3) {
      if (!nearCross(z, roadZ)) g.add(flat(0.18, 1.5, MAT.line, x, 0.02, z));
    }
  }
  for (const z of roadZ) {
    for (let x = -EX / 2 - road / 2 + 1; x < EX / 2 + road / 2; x += 3) {
      if (!nearCross(x, roadX)) g.add(flat(1.5, 0.18, MAT.line, x, 0.02, z));
    }
  }
  const off = road / 2 + 1.2;
  const insideX = (v) => Math.abs(v) < EX / 2, insideZ = (v) => Math.abs(v) < EZ / 2;   // bỏ vạch lòi ra ngoài khu
  for (const x of roadX) for (const z of roadZ) {
    const nk = Math.floor(road / 2) - 1;   // vạch qua đường phủ hết bề rộng mặt đường
    for (let k = -nk; k <= nk; k++) {
      if (insideZ(z - off)) g.add(flat(0.5, 2, MAT.stripe, x + k * 1, 0.02, z - off));   // phía bắc ngã tư
      if (insideZ(z + off)) g.add(flat(0.5, 2, MAT.stripe, x + k * 1, 0.02, z + off));   // phía nam
      if (insideX(x - off)) g.add(flat(2, 0.5, MAT.stripe, x - off, 0.02, z + k * 1));   // phía tây
      if (insideX(x + off)) g.add(flat(2, 0.5, MAT.stripe, x + off, 0.02, z + k * 1));   // phía đông
    }
  }

  // Các ô phố: vỉa hè + lô đất trống có cọc và số
  const lots = [], lamps = [];
  const inner = block - road;           // cạnh ô phố (kể cả vỉa hè)
  const lotSize = inner - sidewalk * 2; // cạnh lô đất
  let id = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -EX / 2 + block / 2 + c * block;
      const z = -EZ / 2 + block / 2 + r * block;
      g.add(box(inner, 0.2, inner, MAT.concrete, x, 0.1, z));

      const lot = { id, x, z, size: lotSize, used: false, parts: new THREE.Group() };
      lot.parts.add(flat(lotSize, lotSize, MAT.dirt, x, 0.26, z));
      // Viền cọc quanh lô đất trống
      for (let k = 0; k <= 8; k++) {
        const p = -lotSize / 2 + (k * lotSize) / 8;
        [[p, -lotSize / 2], [p, lotSize / 2], [-lotSize / 2, p], [lotSize / 2, p]].forEach(([dx, dz]) =>
          lot.parts.add(box(0.12, 0.6, 0.12, MAT.wood, x + dx, 0.5, z + dz)));
      }
      // Biển số lô
      lot.parts.add(box(0.15, 2.2, 0.15, MAT.wood, x, 1.3, z + lotSize / 2 - 1));
      const plate = sign(`LÔ ${id}`, 3, 1.2, { w: 256, h: 100, bg: "#fff8e1", color: "#6d4c41", font: "bold 64px Segoe UI, sans-serif" });
      plate.position.set(x, 2.4, z + lotSize / 2 - 0.92);
      lot.parts.add(plate);
      mergeStatic(lot.parts);
      g.add(lot.parts);
      lots.push(lot);

      // Đèn đường ở 4 góc ô phố
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const lamp = streetLamp();
        lamp.position.set(x + sx * (inner / 2 - 0.5), 0.2, z + sz * (inner / 2 - 0.5));
        lamps.push([lamp.position.x, lamp.position.z]);
        lamp.rotation.y = Math.atan2(-sz, sx);   // cần đèn chĩa ra đường
        g.add(lamp);
      });
      id++;
    }
  }
  mergeStatic(g);
  return { group: g, lots, extent: [EX + road, EZ + road], reach: [outX + extend, outZ + extend], roadX, roadZ, road, extend, inner, lamps };
}

// Đặt nhà / cây... vào lô đất: lô chuyển thành nền cỏ, bỏ cọc và biển
export function placeOnLot(town, id, obj, { rotate = 0 } = {}) {
  const lot = town.lots.find((l) => l.id === id);
  if (!lot) throw new Error(`Không có lô ${id}`);
  if (!lot.used) {
    lot.parts.clear();
    lot.parts.add(flat(lot.size, lot.size, MAT.grass, lot.x, 0.26, lot.z));
    lot.used = true;
  }
  obj.position.set(lot.x, 0.27, lot.z);    // ngay trên mặt lô (0.26)
  obj.rotation.y = rotate;
  town.group.add(obj);
  return obj;
}

// ---------- Bãi đỗ xe ngoài trời ----------

// Bãi bê tông kẻ ô, 2 hàng xe quay đầu ra lối đi giữa, có hàng rào, cổng, đèn pha, bảng tên.
// Hàng gần cổng chừa trống 2 ô ngay trước cổng làm lối xe ra vào (nối cổng với lối đi giữa).
// Gốc toạ độ = tâm bãi; cổng ở phía -z. Trả về { group, spots, size }.
// spots[i] = { x, z, face }: face = +1 -> đầu xe hướng +z, -1 -> hướng -z
export function makeYard({ cols = 5, cellW = 6.5, cellD = 13, aisle = 10, gate = 8, title = "BÃI XE" } = {}) {
  const GH = gate / 2;
  const g = new THREE.Group();
  const LX = cols * cellW + 6, LZ = cellD * 2 + aisle + 4;
  g.add(flat(LX, LZ, MAT.concrete, 0, 0.02, 0));
  g.add(flat(LX - 4, aisle - 1, MAT.asphalt, 0, 0.03, 0));                        // lối đi giữa
  for (let x = -LX / 2 + 4; x < LX / 2 - 2; x += 3) g.add(flat(1.4, 0.15, MAT.line, x, 0.04, 0));

  const spots = [];
  [-1, 1].forEach((side) => {               // side -1: hàng gần cổng, +1: hàng xa
    const zc = side * (aisle / 2 + cellD / 2);
    const lane = (x) => side < 0 && Math.abs(x) < cellW;   // ô nằm trên lối vào cổng
    for (let c = 0; c <= cols; c++) {        // vạch chia ô
      const x = -cols * cellW / 2 + c * cellW;
      if (!(side < 0 && Math.abs(x) < cellW - 0.1)) g.add(flat(0.15, cellD - 0.6, MAT.stripe, x, 0.04, zc));
    }
    for (let c = 0; c < cols; c++) {
      const x = -cols * cellW / 2 + (c + 0.5) * cellW;
      if (!lane(x)) spots.push({ x, z: zc, face: -side });
    }
    if (side > 0) g.add(flat(cols * cellW, 0.15, MAT.stripe, 0, 0.04, side * (aisle / 2 + cellD - 0.3)));
  });
  // Lối vào: mặt nhựa từ cổng tới lối đi giữa + mũi tên vạch trắng
  g.add(flat(cellW * 2 - 0.4, cellD + 2, MAT.asphalt, 0, 0.03, -(aisle / 2 + cellD / 2) - 1));
  [-1, 1].forEach((s) => g.add(flat(0.2, cellD, MAT.stripe, s * (cellW - 0.3), 0.04, -(aisle / 2 + cellD / 2))));
  for (let z = -aisle / 2 - 2; z > -aisle / 2 - cellD; z -= 3) g.add(flat(0.15, 1.5, MAT.line, 0, 0.04, z));

  // Hàng rào: cột + 2 thanh ngang, chừa cổng 8m ở giữa cạnh -z
  const rail = paint(0x6c757d, { rough: 0.4, metal: 0.6 });
  const fenceSide = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(z2 - z1, x2 - x1);
    for (let k = 0; k <= Math.round(len / 2.5); k++) {
      const t = k / Math.round(len / 2.5);
      g.add(box(0.12, 1.6, 0.12, rail, x1 + (x2 - x1) * t, 0.8, z1 + (z2 - z1) * t));
    }
    [0.6, 1.4].forEach((y) => {
      const r = box(len, 0.06, 0.06, rail, (x1 + x2) / 2, y, (z1 + z2) / 2);
      r.rotation.y = -ang;
      g.add(r);
    });
  };
  const hx = LX / 2, hz = LZ / 2;
  fenceSide(-hx, hz, hx, hz);
  fenceSide(-hx, -hz, -hx, hz);
  fenceSide(hx, -hz, hx, hz);
  fenceSide(-hx, -hz, -GH, -hz);
  fenceSide(GH, -hz, hx, -hz);

  // Cổng: 2 trụ + bảng tên phát sáng
  [-1, 1].forEach((s) => g.add(box(0.4, 4.2, 0.4, MAT.dark, s * (GH + 0.2), 2.1, -hz)));
  g.add(box(gate + 1, 1.2, 0.25, MAT.dark, 0, 4.4, -hz));
  const board = sign(title, 8.6, 1.0, { w: 1536, h: 180, bg: "#f77f00", color: "#ffffff", font: "bold 110px Segoe UI, sans-serif", glow: 0.4 });
  board.position.set(0, 4.4, -hz - 0.14);
  board.rotation.y = Math.PI;
  g.add(board);
  const board2 = board.clone();
  board2.position.z = -hz + 0.14;
  board2.rotation.y = 0;
  g.add(board2);

  // Đèn pha ở 4 góc
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    g.add(cyl(0.15, 8, MAT.dark, sx * (hx - 0.6), 4, sz * (hz - 0.6), { seg: 8 }));
    const lamp = box(1.2, 0.5, 0.3, MAT.dark, sx * (hx - 0.6), 8, sz * (hz - 0.6));
    lamp.rotation.y = Math.atan2(sz, -sx);
    g.add(lamp);
    g.add(box(1.0, 0.1, 0.25, glow(0xfffbe6, 1.5), sx * (hx - 0.6), 7.72, sz * (hz - 0.6)));
  });
  mergeStatic(g);
  return { group: g, spots, size: [LX, LZ], gate, aisle, cellW, cellD };
}

// ---------- Đất tự nhiên ----------

// Mặt đất tự nhiên rộng: cỏ xen mảng đất, vẽ bằng texture lặp lại (nhẹ, chỉ 1 mặt phẳng)
export function naturalGround(size, { tile = 48, y = -0.05 } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#86b84e";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Vẽ mỗi đốm 9 lần (lệch ±512) để texture lặp liền mạch
  const blob = (x, y, r, color) => {
    ctx.fillStyle = color;
    for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
      ctx.beginPath();
      ctx.ellipse(x + dx, y + dy, r, r * (0.6 + rand() * 0.4), rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  for (let i = 0; i < 70; i++) blob(rand() * 512, rand() * 512, 20 + rand() * 60, ["#7aab45", "#93c45a", "#8dbb52"][i % 3]);
  for (let i = 0; i < 10; i++) blob(rand() * 512, rand() * 512, 10 + rand() * 30, "#b49a6a");           // mảng đất
  for (let i = 0; i < 900; i++) {                                                                      // lấm tấm cỏ
    ctx.fillStyle = rand() > 0.5 ? "rgba(60,110,30,.35)" : "rgba(200,230,150,.3)";
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(size / tile, size / tile);
  tex.anisotropy = 8;
  // polygonOffset: luôn vẽ mặt đất "phía sau" đường, lô đất... để không bị đè lên khi nhìn từ xa
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
  return flat(size, size, mat, 0, y, 0);
}

// ---------- Điều khiển kiểu bản đồ ----------

// Nhìn chéo từ trên xuống ở góc cố định (không xoay):
//   - đưa chuột sát mép màn hình: bản đồ trôi theo hướng đó (càng sát mép càng nhanh)
//   - kéo chuột / 1 ngón: di chuyển;  lăn chuột / 2 ngón: phóng to - thu nhỏ vào đúng chỗ con trỏ
// bounds = [minX, maxX, minZ, maxZ]: giới hạn chỗ camera nhìn tới (không đi lạc ra ngoài)
// heightAt(x, z): độ cao mặt đất (đồi núi) - điểm nhìn nâng theo mặt đất, camera không chui vào núi
// tilt: [góc khi ở xa, góc khi sát] (độ, tính từ phương thẳng đứng): phóng to thì máy quay hạ dần xuống thấy chân trời.
//   c.tiltK: 0 (xa, nhìn từ trên) -> 1 (sát, nhìn ngang) để cảnh chỉnh theo (sương, ...)
//   tiltDist: [gần, xa] (m) khoảng cách bắt đầu / hết nghiêng (mặc định minDist x 1,2 .. maxDist x 0,55); lùi xa hơn thì giữ góc tilt[0]
// low: { at(x, z) -> 0..1, dist = 17, angle = 72, time = 1.5 }: chỗ nhìn có at > 0 (vd trong rừng) thì máy quay tự hạ dần
//   (~time giây) xuống sát đất: cách điểm nhìn dist m, chếch angle độ từ phương thẳng đứng (72° ~ cao 5 m); ra khỏi đó thì nâng lại
//   như cũ. Lăn chuột vẫn phóng to / thu nhỏ (đến sát 8 m). c.lowK: 0 (bình thường) -> 1 (đã hạ hẳn) để cảnh chỉnh theo
// Máy quay tự do (xem map, chụp ảnh): chuột trái xoay, phải / giữa + kéo trượt, lăn phóng to; W A S D / mũi tên bay ngang, Q / E hạ / nâng, giữ Shift bay nhanh
//   freeControls(stage, { heightAt, target: [x, y, z], from: [x, y, z], maxDist: 2500 }) - không giới hạn góc nghiêng / vùng, máy quay không chui xuống đất
export function freeControls(stage, { heightAt = null, target = [0, 0, 0], from = null, minDist = 3, maxDist = 2500, speed = 60 } = {}) {
  const c = stage.controls, cam = stage.camera;
  c.tiltK = 0; c.lowK = 0;
  c.enableRotate = true; c.screenSpacePanning = false; c.zoomToCursor = true;
  c.minDistance = minDist; c.maxDistance = maxDist; c.maxPolarAngle = Math.PI * 0.495;
  c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
  c.target.set(...target);
  cam.position.set(...(from ?? [target[0] + 200, target[1] + 120, target[2] + 200]));
  cam.far = Math.max(cam.far, maxDist * 3); cam.updateProjectionMatrix();
  c.update();
  const keys = new Set(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), mv = new THREE.Vector3();
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName ?? "");
  addEventListener("keydown", (e) => { if (!typing(e)) keys.add(e.code); });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());
  stage.onFrame((dt) => {
    if (keys.size) {
      cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); side.crossVectors(fwd, cam.up);
      const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
      mv.set(0, 0, 0).addScaledVector(fwd, k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown")).addScaledVector(side, k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"));
      mv.y = k("KeyE", "PageUp") - k("KeyQ", "PageDown");
      const dist = cam.position.distanceTo(c.target);
      mv.multiplyScalar(dt * Math.max(speed, dist * 0.8) * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 4 : 1));
      c.target.add(mv); cam.position.add(mv);
    }
    if (heightAt) {
      const floor = heightAt(cam.position.x, cam.position.z) + 2;
      if (cam.position.y < floor) cam.position.y = floor;
      const tf = heightAt(c.target.x, c.target.z);
      if (c.target.y < tf) { cam.position.y += tf - c.target.y; c.target.y = tf; }
    }
  });
  return c;
}

export function mapControls(stage, { bounds, minDist = 25, maxDist = 220, edge = 48, heightAt = null, tilt = null, tiltDist = null, low = null, rotate = true } = {}) {
  const c = stage.controls;
  c.tiltK = 0;
  c.lowK = 0;
  c.enableRotate = false;
  c.screenSpacePanning = false;          // kéo là trượt trên mặt đất
  c.zoomToCursor = true;
  c.minDistance = minDist;
  c.maxDistance = maxDist;
  c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
  c.panSpeed = 1.2;

  // Dời cả camera lẫn điểm nhìn một đoạn (dx, dz) trên mặt đất, không vượt giới hạn
  function shift(dx, dz) {
    const t = c.target;
    if (bounds) {
      const [x0, x1, z0, z1] = bounds;
      dx = THREE.MathUtils.clamp(t.x + dx, x0, x1) - t.x;
      dz = THREE.MathUtils.clamp(t.z + dz, z0, z1) - t.z;
    }
    t.x += dx; t.z += dz;
    stage.camera.position.x += dx; stage.camera.position.z += dz;
  }
  c.addEventListener("change", () => { if (!c.rpg) shift(0, 0); });   // kéo quá giới hạn thì kéo lại
  c.rpg = false;                         // true: góc nhập vai đang giữ máy quay (rpg_camera.js) - các xử lý dưới đây tạm dừng
  const off = new THREE.Vector3(), sph = new THREE.Spherical();
  const L = low && { dist: 17, angle: 72, time: 1.5, ...low }, lowMin = L ? Math.min(8, L.dist) : 0;
  let back = maxDist;                    // khoảng cách lúc bắt đầu hạ -> ra khỏi vùng thấp thì trả về
  if (tilt) stage.onFrame((dt) => {
    if (c.rpg) return;                   // đang góc nhập vai (rpg_camera.js): máy quay RTS đứng yên
    const cam = stage.camera.position;
    sph.setFromVector3(off.subVectors(cam, c.target));
    let lowPhi = 0;
    if (L) {
      const goal = THREE.MathUtils.clamp(L.at(c.target.x, c.target.z), 0, 1), prev = c.lowK;
      const step = dt / L.time;
      c.lowK = goal > prev ? Math.min(goal, prev + step) : Math.max(goal, prev - step);
      const d = c.lowK - prev;
      if (prev < 1e-3 && d > 0) back = sph.radius;
      // khoảng cách đi dần tới dist (lúc hạ) / về chỗ cũ (lúc nâng), đúng lúc lowK tới đích thì tới nơi
      if (d > 0) sph.radius += (L.dist - sph.radius) * (d / (1 - prev));
      else if (d < 0) sph.radius += (back - sph.radius) * (-d / prev);
      c.minDistance = minDist + (lowMin - minDist) * c.lowK;
      // lúc đã hạ mà thu nhỏ ra xa thì góc trở về như thường (không nhìn ngang từ trên cao)
      lowPhi = c.lowK * (1 - THREE.MathUtils.smoothstep(sph.radius, L.dist * 1.6, L.dist * 3.5));
    }
    const k = THREE.MathUtils.smoothstep(sph.radius, ...(tiltDist ?? [minDist * 1.2, maxDist * 0.55]));
    let want = THREE.MathUtils.degToRad(tilt[0] + (tilt[1] - tilt[0]) * (1 - k));
    want += (THREE.MathUtils.degToRad(L ? L.angle : 0) - want) * lowPhi;
    c.tiltK = Math.max(1 - k, c.lowK);
    if (Math.abs(sph.phi - want) < 1e-4 && !(L && c.lowK > 0 && c.lowK < 1)) return;
    sph.phi = want;
    cam.copy(c.target).add(off.setFromSpherical(sph));
    stage.camera.lookAt(c.target);
  });
  if (heightAt) stage.onFrame((dt) => {
    if (c.rpg) return;
    const t = c.target, cam = stage.camera.position;
    const dy = (Math.max(0, heightAt(t.x, t.z)) - t.y) * Math.min(1, dt * 3);
    if (Math.abs(dy) > 1e-3) { t.y += dy; cam.y += dy; }
    const floor = heightAt(cam.x, cam.z) + (tilt ? 3 : 10);
    if (cam.y < floor) cam.y = floor;
  });

  // Cuộn mép màn hình: chuột trên bản đồ thì cuộn khi gần mép (edge px); chuột trên bảng / nút (thanh tài nguyên trên, bảng lệnh dưới)
  // thì chỉ cuộn khi SÁT mép cửa sổ (HARD px) -> toàn màn hình kéo chuột lên / xuống vẫn cuộn được dù mép có bảng che
  const el = stage.renderer.domElement, HARD = 14;
  let mx = null, my = null;
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") { mx = null; return; }
    if (e.target !== el) {
      const W = window.innerWidth, H = window.innerHeight, x = e.clientX, y = e.clientY;
      if (e.buttons || (x > HARD && x < W - HARD && y > HARD && y < H - HARD)) { mx = null; return; }
    }
    const r = el.getBoundingClientRect();
    mx = Math.min(Math.max(e.clientX - r.left, 0), r.width); my = Math.min(Math.max(e.clientY - r.top, 0), r.height);
  });
  document.addEventListener("pointerleave", () => { mx = null; });
  window.addEventListener("blur", () => { mx = null; });
  const right = new THREE.Vector3(), fwd = new THREE.Vector3();
  stage.onFrame((dt) => {
    if (mx === null || c.rpg) return;
    const w = el.clientWidth, h = el.clientHeight;
    const ramp = (d) => Math.max(0, 1 - d / edge);       // 0 ở xa mép -> 1 sát mép
    const sx = ramp(w - mx) - ramp(mx), sy = ramp(my) - ramp(h - my);
    if (!sx && !sy) return;
    stage.camera.getWorldDirection(fwd);
    fwd.y = 0; fwd.normalize();
    right.crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
    const speed = stage.camera.position.distanceTo(c.target) * 0.9 * dt;   // xa thì trôi nhanh hơn
    shift((right.x * sx + fwd.x * sy) * speed, (right.z * sx + fwd.z * sy) * speed);
  });

  // Xoay máy quay quanh điểm nhìn (rotate): giữ Alt + kéo chuột trái, hoặc phím , / . (giữ phím: xoay liên tục)
  if (rotate) {
    const yaw = (a) => {
      off.subVectors(stage.camera.position, c.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, a);
      stage.camera.position.copy(c.target).add(off);
      stage.camera.lookAt(c.target);
    };
    c.rotateBy = yaw;
    // NGẨNG / CÚI tự do (Alt + kéo lên xuống, phím PageUp / PageDown, Home: về như cũ): máy quay vẫn quay quanh điểm nhìn như thường,
    // chỉ xoay hướng nhìn lên sau cùng (sau controls.update) -> ngẩng lên thấy trời, núi xa, rồng bay; chọn quân / ra lệnh vẫn đúng chỗ trỏ
    c.look = 0;
    const lookMax = () => { sph.setFromVector3(off.subVectors(stage.camera.position, c.target)); return Math.PI / 2 - sph.phi + 1.15; };   // tới ~65° trên chân trời
    const setLook = (v) => { c.look = THREE.MathUtils.clamp(v, 0, lookMax()); };
    const upd = c.update.bind(c);
    c.update = (...a) => { const r = upd(...a); if (!c.rpg && c.look > 1e-4) stage.camera.rotateX(c.look); return r; };
    let drag = null, dragY = 0, spin = 0, tip = 0;
    window.addEventListener("pointerdown", (e) => {
      if (!e.altKey || e.button !== 0 || e.target !== el) return;
      drag = e.clientX; dragY = e.clientY; e.preventDefault(); e.stopImmediatePropagation();   // không chọn quân / kéo bản đồ
    }, true);
    window.addEventListener("pointermove", (e) => {
      if (drag === null) return;
      yaw(-(e.clientX - drag) * 0.006); drag = e.clientX;
      setLook(c.look + (dragY - e.clientY) * 0.005); dragY = e.clientY;   // kéo lên: ngẩng lên
      e.stopImmediatePropagation();
    }, true);
    window.addEventListener("pointerup", (e) => { if (drag === null) return; drag = null; e.stopImmediatePropagation(); }, true);
    const keyOf = (e) => (e.key === "," || e.key === "<" ? 1 : e.key === "." || e.key === ">" ? -1 : 0);
    window.addEventListener("keydown", (e) => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName) || c.rpg) return;
      const k = keyOf(e); if (k) spin = k;
      if (e.code === "PageUp" || e.code === "PageDown") { tip = e.code === "PageUp" ? 1 : -1; e.preventDefault(); }
      if (e.code === "Home") { c.look = 0; e.preventDefault(); }
    });
    window.addEventListener("keyup", (e) => { if (keyOf(e) === spin) spin = 0; if (e.code === "PageUp" || e.code === "PageDown") tip = 0; });
    window.addEventListener("blur", () => { spin = 0; tip = 0; drag = null; });
    stage.onFrame((dt) => { if (c.rpg) return; if (spin) yaw(spin * 1.6 * dt); if (tip) setLook(c.look + tip * 1.2 * dt); else if (c.look > lookMax()) setLook(c.look); });
  }
  return c;
}

// Xem toàn cảnh (dùng với mapControls): bấm phím key -> máy quay bay lên cao nhìn cả map (tắt sương xa, lăn chuột phóng tới chỗ trỏ được),
// bấm lần nữa -> bay về chỗ cũ, giới hạn gần / xa như cũ. Trả về { toggle(), get on }
//   addOverview(stage, { key: "m", center: [0, 0], dist: 1400 });
export function addOverview(stage, { key = "m", center = [0, 0], dist = 1200, time = 0.8 } = {}) {
  const c = stage.controls, cam = stage.camera;
  let saved = null, anim = null;
  const fly = (toT, toC, done) => { anim = { t: 0, fT: c.target.clone(), fC: cam.position.clone(), toT, toC, done }; };
  function toggle() {
    if (anim) return;
    if (!saved) {
      saved = { t: c.target.clone(), p: cam.position.clone(), max: c.maxDistance, far: cam.far, fog: stage.scene.fog ? [stage.scene.fog.near, stage.scene.fog.far] : null };
      c.maxDistance = dist * 1.3; cam.far = Math.max(cam.far, dist * 3); cam.updateProjectionMatrix();
      if (stage.scene.fog) { stage.scene.fog.near = dist * 2; stage.scene.fog.far = dist * 4; }
      const dir = cam.position.clone().sub(c.target).setY(0).normalize(), T = new THREE.Vector3(center[0], c.target.y, center[1]);
      fly(T, T.clone().addScaledVector(dir, dist * 0.55).setY(T.y + dist * 0.85));
    } else {
      const S = saved; saved = null;
      fly(S.t, S.p, () => { c.maxDistance = S.max; cam.far = S.far; cam.updateProjectionMatrix(); if (S.fog && stage.scene.fog) [stage.scene.fog.near, stage.scene.fog.far] = S.fog; });
    }
  }
  stage.onFrame((dt) => {
    if (!anim) return;
    anim.t = Math.min(1, anim.t + dt / time);
    const k = anim.t * anim.t * (3 - 2 * anim.t);
    c.target.lerpVectors(anim.fT, anim.toT, k); cam.position.lerpVectors(anim.fC, anim.toC, k); cam.lookAt(c.target);
    if (anim.t >= 1) { const d = anim.done; anim = null; d?.(); }
  });
  window.addEventListener("keydown", (e) => { if (e.key.toLowerCase() === key && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA/.test(e.target.tagName)) toggle(); });
  return { toggle, get on() { return !!saved; } };
}
