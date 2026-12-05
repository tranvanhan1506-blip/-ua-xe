// MÁY QUAY TRONG XE (nhìn từ chỗ tài xế ra) + BUỒNG LÁI TỰ VẼ + GƯƠNG CHIẾU HẬU ở giữa phía trên màn hình
//   const ck = createCockpit(stage);
//   ck.enter(car, profile) / ck.exit()   (profile: parts.profile của carparts - hộp bao thân xe)   · ck.on (đang ở trong xe?)
//   mỗi khung hình (thay cho chaseCamera.update khi ck.on): ck.update(dt, car)
// Mắt đặt ở đầu người lái (đo hộp bao người lái), nhìn theo hướng xe, rung nhẹ khi chạy nhanh.
// Mô hình xe rỗng ruột (ngồi trong thấy mảng sơn che màn hình) -> khi ở trong: GIẤU cả xe, vẽ buồng lái riêng gắn vào máy quay:
//   ô tô / xe tải: taplô, nắp capo màu sơn xe, 2 cột kính, vô lăng 3 chấu xoay theo tay lái, đồng hồ tốc độ kim chạy + vạch xăng
//   xe máy (xe hẹp): ghi đông xoay theo tay lái, đầu đèn màu xe, đồng hồ nhỏ
// Gương: máy quay thứ 2 ở đuôi xe nhìn ra sau, vẽ vào ảnh 384 x 120 (3 khung hình vẽ 1 lần, xa tối đa 220 m),
//   dán lên tấm bo góc gắn trước máy quay chính (lật ngang như gương thật), viền sẫm + chân treo.
import { THREE } from "../../lib3d/core.js";

// màu sơn chính của xe: mảnh lớn nhất có màu rõ (bỏ người lái, bánh, kính trong suốt)
function paintOf(car, body) {                                    // body: hộp bao thân xe (toạ độ root) - chỉ lấy mảnh ở nửa trước (cabin, không lấy rơ-moóc)
  const skip = new Set();
  (car.v.userData.people || []).forEach((p) => p.traverse((o) => skip.add(o)));
  (car.v.userData.wheels || []).forEach((w) => w.traverse((o) => skip.add(o)));
  let best = null, bw = 0;
  const hsl = {}, sz = new THREE.Vector3(), inv = new THREE.Matrix4().copy(car.root.matrixWorld).invert(), bb = new THREE.Box3(), m4 = new THREE.Matrix4();
  const xCut = body ? body.max.x - (body.max.x - body.min.x) * 0.45 : -Infinity;
  car.v.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || !m.color || m.transparent) return;
    m.color.getHSL(hsl);
    if (hsl.l < 0.08 || hsl.l > 0.93) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    bb.copy(o.geometry.boundingBox).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
    if ((bb.min.x + bb.max.x) / 2 < xCut) return;
    o.geometry.boundingBox.getSize(sz).multiply(o.getWorldScale(new THREE.Vector3()));
    const w = (sz.x * sz.y + sz.y * sz.z + sz.x * sz.z) * (0.3 + hsl.s);
    if (w > bw) { bw = w; best = m.color; }
  });
  return best ? best.getHex() : 0x8a96a3;
}

// mặt đồng hồ tốc độ vẽ bằng canvas
function dialTexture(max) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), R = 128;
  g.fillStyle = "#0d0f12"; g.beginPath(); g.arc(R, R, R, 0, 7); g.fill();
  g.strokeStyle = "#5c636a"; g.lineWidth = 8; g.beginPath(); g.arc(R, R, R - 5, 0, 7); g.stroke();
  const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;                       // 225 độ -> -45 độ (theo chiều kim đồng hồ)
  g.strokeStyle = "#e03131"; g.lineWidth = 10; g.beginPath(); g.arc(R, R, R - 22, A0 + (A1 - A0) * 0.8, A1); g.stroke();
  const step = max <= 80 ? 10 : 20;
  for (let v = 0; v <= max; v += step / 2) {
    const a = A0 + (A1 - A0) * (v / max), big = v % step === 0;
    g.strokeStyle = "#f1f3f5"; g.lineWidth = big ? 5 : 2.5;
    g.beginPath(); g.moveTo(R + Math.cos(a) * (R - 16), R + Math.sin(a) * (R - 16)); g.lineTo(R + Math.cos(a) * (R - (big ? 38 : 28)), R + Math.sin(a) * (R - (big ? 38 : 28))); g.stroke();
    if (big) { g.fillStyle = "#f1f3f5"; g.font = "bold 22px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(v, R + Math.cos(a) * (R - 60), R + Math.sin(a) * (R - 60)); }
  }
  g.fillStyle = "#adb5bd"; g.font = "bold 18px sans-serif"; g.textAlign = "center"; g.fillText("km/h", R, R + 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, A0, A1 };
}

// tấm bo góc (w x h, bán kính r) có UV 0..1 - dùng cho gương
function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, 6), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

export function createCockpit(stage) {
  const cam = stage.camera, scene = stage.scene;
  if (!cam.parent) scene.add(cam);                                // (con của máy quay chỉ được vẽ khi máy quay nằm trong cảnh)
  const rt = new THREE.WebGLRenderTarget(384, 120);
  const rear = new THREE.PerspectiveCamera(42, 384 / 120, 0.3, 220);
  const mirror = new THREE.Group(); mirror.visible = false; cam.add(mirror);
  const mAsp = 120 / 384;
  const glass = new THREE.Mesh(roundRect(1, mAsp, 0.05), new THREE.MeshBasicMaterial({ map: rt.texture, depthTest: false, depthWrite: false, toneMapped: false }));
  glass.scale.x = -1; glass.renderOrder = 1002;                     // lật ngang: trái phải như gương
  const frameM = new THREE.MeshBasicMaterial({ color: 0x16181b, depthTest: false, depthWrite: false });
  const frame = new THREE.Mesh(roundRect(1.05, mAsp + 0.05, 0.075), frameM); frame.renderOrder = 1001; frame.position.z = -0.001;
  const stem = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.2), frameM); stem.renderOrder = 1000; stem.position.set(0, mAsp / 2 + 0.08, -0.002);
  mirror.add(stem, frame, glass);

  const FOV_IN = 58;                                                // góc nhìn rộng hơn khi ngồi trong (thấy taplô, vô lăng)
  let fov0 = cam.fov, on = false, eye = null, eyeCar = null, hidden = null, near0 = cam.near, fi = 0, t = 0, pit = null, dial = null;
  const v = new THREE.Vector3(), lk = new THREE.Vector3();

  let back = -3;
  let prof = null;                                                  // hình dáng thân xe (carparts profile) - missions truyền vào
  function measure(car) {                                           // chỗ mắt người lái trong toạ độ thân xe (+ đuôi xe cho gương)
    const root = car.root, inv = new THREE.Matrix4();
    const vis = root.visible; root.visible = true;
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    const P = prof;
    const body = P ? P.all : new THREE.Box3().setFromObject(car.v).applyMatrix4(inv);
    back = body.min.x;
    const ppl = car.v.userData.people || [];
    let e;
    if (ppl.length) {
      const b = new THREE.Box3().setFromObject(ppl[0]).applyMatrix4(inv);
      e = new THREE.Vector3(b.getCenter(v).x + 0.12, b.max.y - 0.14, (b.min.z + b.max.z) / 2);
    } else e = new THREE.Vector3(body.max.x - (body.max.x - body.min.x) * 0.3, body.min.y + (body.max.y - body.min.y) * 0.75, 0);
    root.visible = vis;
    return { eye: e, body };
  }

  // ---------- buồng lái tự vẽ (toạ độ máy quay: nhìn -z, phải +x, lên +y; mét) ----------
  function buildPit(car, body, e) {
    const g = new THREE.Group(), paint = paintOf(car, body);
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...o });
    const add = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
    const hw = Math.max(Math.abs(body.max.z), Math.abs(body.min.z)), cx = -e.z;   // tâm xe theo bề ngang máy quay (máy quay phải = xe +z)
    const bike = body.max.z - body.min.z < 1.2;
    const maxK = bike ? 80 : car.state.L > 7 ? 120 : 160;
    const D = dialTexture(maxK);
    const out = { g, bike, maxK, A0: D.A0, A1: D.A1 };
    const paintM = M(paint, { roughness: 0.32, metalness: 0.45 });
    const dark = M(0x1d2024), mid = M(0x2f343a), chrome = M(0xc9ced4, { roughness: 0.25, metalness: 0.9 });
    const face = new THREE.MeshBasicMaterial({ map: D.tex, toneMapped: false });
    const needleM = new THREE.MeshBasicMaterial({ color: 0xff6b3d, toneMapped: false });
    if (!bike) {
      // nắp capo: dốc xuống về phía trước, bo 2 mép
      const hoodW = hw * 2 * 0.98;
      const hood = add(new THREE.BoxGeometry(hoodW, 0.08, 2.8), paintM, cx, -0.7, -2.3); hood.rotation.x = -0.05;
      for (const s of [-1, 1]) { const r = add(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 8), paintM, cx + s * hoodW / 2, -0.71, -2.3); r.rotation.x = Math.PI / 2 - 0.05; }
      // taplô: khối dưới + mép bo trên + đường chỉ
      const dw = hw * 2 * 1.02;
      add(new THREE.BoxGeometry(dw, 0.3, 0.5), dark, cx, -0.45, -0.92);
      const lip = add(new THREE.CylinderGeometry(0.06, 0.06, dw, 12), mid, cx, -0.31, -0.7); lip.rotation.z = Math.PI / 2;
      add(new THREE.BoxGeometry(dw, 0.008, 0.008), M(0x868e96), cx, -0.255, -0.72);
      // cửa gió 2 bên + giữa
      for (const x of [cx - dw * 0.42, cx + dw * 0.42, cx + 0.38]) add(new THREE.BoxGeometry(0.16, 0.05, 0.02), M(0x0b0c0e), x, -0.35, -0.64);
      // hốc đồng hồ (nửa ống) + mặt đồng hồ + kim
      const bin = add(new THREE.CylinderGeometry(0.13, 0.13, 0.14, 16, 1, true, -Math.PI / 2, Math.PI), dark, 0, -0.21, -0.8); bin.rotation.x = Math.PI / 2; bin.material.side = THREE.DoubleSide;
      const dl = add(new THREE.CircleGeometry(0.095, 32), face, 0, -0.22, -0.76); dl.rotation.x = -0.2;
      const nd = new THREE.Group(); nd.position.set(0, -0.22, -0.755); nd.rotation.x = -0.2; g.add(nd);
      add(new THREE.BoxGeometry(0.075, 0.006, 0.002), needleM, 0.034, 0, 0, nd);
      add(new THREE.CircleGeometry(0.012, 12), M(0x343a40), 0, 0, 0.002, nd);
      out.needle = nd;
      // vạch xăng nhỏ bên phải đồng hồ
      add(new THREE.PlaneGeometry(0.1, 0.018), M(0x0b0c0e), 0.16, -0.27, -0.76).rotation.x = -0.2;
      const fuel = add(new THREE.PlaneGeometry(0.094, 0.012), new THREE.MeshBasicMaterial({ color: 0x51cf66, toneMapped: false }), 0.16, -0.27, -0.759); fuel.rotation.x = -0.2;
      fuel.geometry.translate(0.047, 0, 0); fuel.position.x -= 0.047; out.fuel = fuel;
      // vô lăng: vành + 3 chấu + tâm, nghiêng về phía tài xế
      const wh = new THREE.Group(); wh.position.set(0, -0.32, -0.56); wh.rotation.x = 0.38; g.add(wh);
      const spin = new THREE.Group(); wh.add(spin);
      add(new THREE.TorusGeometry(0.18, 0.02, 10, 40), M(0x15171a, { roughness: 0.9 }), 0, 0, 0, spin);
      for (const a of [Math.PI / 2 + Math.PI, Math.PI * 0.15 + Math.PI, Math.PI * 0.85 + Math.PI]) {
        const sp = add(new THREE.BoxGeometry(0.16, 0.026, 0.012), mid, Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0, spin); sp.rotation.z = a;
      }
      add(new THREE.CylinderGeometry(0.05, 0.055, 0.03, 16), mid, 0, 0, 0.005, spin).rotation.x = Math.PI / 2;
      add(new THREE.CircleGeometry(0.022, 16), chrome, 0, 0, 0.022, spin);
      add(new THREE.BoxGeometry(0.03, 0.012, 0.004), M(0xe03131), 0, 0.172, 0.018, spin);   // vạch đỏ đỉnh vành (thấy rõ khi xoay)
      out.wheel = spin; out.turn = 3.2;
      // cột kính 2 bên (nghiêng ra sau)
      for (const x of [cx - hw * 0.97, cx + hw * 0.97]) {
        const p = add(new THREE.BoxGeometry(0.06, 1.2, 0.07), dark, x, 0.08, -1.0); p.rotation.x = 0.55; p.rotation.z = x < cx ? -0.12 : 0.12;
      }
    } else {
      // xe máy: đầu đèn + chắn bùn màu xe, ghi đông xoay theo tay lái, đồng hồ nhỏ
      const head = add(new THREE.SphereGeometry(0.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), paintM, 0, -0.5, -0.95); head.scale.set(1, 0.6, 1.3);
      add(new THREE.CircleGeometry(0.06, 16), chrome, 0, -0.48, -1.2);
      const bar = new THREE.Group(); bar.position.set(0, -0.31, -0.66); g.add(bar);
      const tube = add(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 8), chrome, 0, 0, 0, bar); tube.rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) { const gr = add(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 10), M(0x15171a, { roughness: 0.95 }), s * 0.3, 0, 0, bar); gr.rotation.z = Math.PI / 2; }
      add(new THREE.BoxGeometry(0.16, 0.06, 0.08), dark, 0, 0.02, -0.03, bar);
      const dl = add(new THREE.CircleGeometry(0.06, 28), face, 0, 0.06, -0.06, bar); dl.rotation.x = -0.5;
      const nd = new THREE.Group(); nd.position.set(0, 0.062, -0.057); nd.rotation.x = -0.5; bar.add(nd);
      add(new THREE.BoxGeometry(0.048, 0.005, 0.002), needleM, 0.022, 0, 0, nd);
      out.needle = nd; out.bar = bar;
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; } });
    g.visible = false; cam.add(g);
    return out;
  }
  function dropPit() {
    if (!pit) return;
    pit.g.removeFromParent();
    pit.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    pit = null;
  }

  function layout() {                                               // gương: rộng 26% màn hình, sát mép trên
    const d = 0.3, h = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), w = h * cam.aspect;
    const mw = Math.min(w * 0.26, h * 0.62);
    mirror.scale.setScalar(mw);
    mirror.position.set(0, h / 2 - mw * (mAsp / 2 + 0.05) - h * 0.025, -d);
  }
  function hide(car, yes) {
    if (yes) { hidden = car.root; car.root.visible = false; }     // giấu cả xe (đồ gắn, người lái): buồng lái tự vẽ thay
    else if (hidden) { hidden.visible = true; hidden = null; }
  }
  return {
    get on() { return on; },
    enter(car, profile) {
      if (profile !== undefined) prof = profile;
      if (on) this.exit(car);
      const m = measure(car);
      eye = m.eye; eyeCar = car; on = true;
      dropPit(); pit = buildPit(car, m.body, eye); pit.g.visible = true;
      hide(car, true); near0 = cam.near; fov0 = cam.fov; cam.near = 0.05; cam.fov = FOV_IN; cam.updateProjectionMatrix();
      mirror.visible = true; layout();
    },
    exit() {
      if (!on) return;
      on = false; mirror.visible = false;
      if (pit) pit.g.visible = false;
      hide(eyeCar, false);
      cam.near = near0; cam.fov = fov0; cam.updateProjectionMatrix();
    },
    update(dt, car) {
      if (!on) return;
      if (car !== eyeCar) this.enter(car);                         // đổi xe giữa chừng
      t += dt;
      const r = car.root, sp = Math.abs(car.state.speed || 0), sh = Math.min(0.03, sp * 0.0012);
      r.updateMatrixWorld(true);
      cam.position.copy(v.copy(eye).add(lk.set(0, Math.sin(t * 23) * sh, Math.sin(t * 17) * sh * 0.6))).applyMatrix4(r.matrixWorld);
      cam.lookAt(lk.set(eye.x + 12, eye.y - 0.9, eye.z).applyMatrix4(r.matrixWorld));
      if (stage.controls) stage.controls.target.copy(lk);
      layout();
      if (pit) {                                                   // kim tốc độ, vô lăng / ghi đông, vạch xăng
        const kmh = sp * 3.6, f = Math.min(1.04, kmh / pit.maxK);
        const a = pit.A0 + (pit.A1 - pit.A0) * f;
        pit.needle.rotation.z = -a + Math.sin(t * 40) * Math.min(0.01, kmh * 0.0002);   // canvas: góc theo chiều kim đồng hồ, mặt phẳng: ngược lại
        const st = car.state.steer || 0;
        if (pit.wheel) pit.wheel.rotation.z = st * pit.turn;
        if (pit.bar) pit.bar.rotation.y = st * 0.9;
        if (pit.fuel) { const k = Math.max(0.02, car.state.fuel ?? 1); pit.fuel.scale.x = k; pit.fuel.material.color.setHex(k < 0.2 ? 0xff6b6b : 0x51cf66); }
      }
      // gương: nhìn ra sau từ đuôi xe (xe dài như xe bồn không che mất)
      if (fi++ % 3 === 0) {
        const ry = Math.max(1.3, eye.y * 0.85);
        rear.position.copy(v.set(back - 0.4, ry, 0).applyMatrix4(r.matrixWorld));
        rear.lookAt(lk.set(back - 20, ry - 1.4, 0).applyMatrix4(r.matrixWorld));
        const R = stage.renderer, old = R.getRenderTarget(), sm = R.shadowMap.autoUpdate;
        mirror.visible = false; if (pit) pit.g.visible = false; R.shadowMap.autoUpdate = false;
        R.setRenderTarget(rt); R.render(scene, rear); R.setRenderTarget(old);
        R.shadowMap.autoUpdate = sm; mirror.visible = true; if (pit) pit.g.visible = true;
      }
    },
  };
}
