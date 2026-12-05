// Bản nhẹ theo khoảng cách tới camera (LOD) - dùng chung cho mọi vật dựng bằng code: thú, người, xe, nhà, cây to, rồng, kaiju.
//   const lod = createLod(camera, { near: 55, far: 140 });
//   lod.add(obj)        -> tự tìm trong obj: lớp da có bản thô (anatomy.js: mesh.userData.geoLo), lông sợi (tên "fur"),
//                          chi tiết nhỏ (mắt, răng, ngón tay, cúc áo, gương xe... = mảnh nhỏ hơn 6% cỡ vật)
//   lod.update(dt)      -> gọi mỗi khung hình (tự giãn ra ~5 lần / giây) · lod.remove(obj) · lod.stats() -> số vật mỗi mức
//   mesh.userData.lodKeep = true -> không bao giờ ẩn mảnh đó (vd màng cánh rồng: đổi hình liên tục, lúc xếp cánh đo thấy nhỏ)
//   best: false        -> ở gần cũng dùng da thô (nhẹ hơn ~2,5 lần), chỉ giữ lại chi tiết nhỏ + bóng đổ
//                         (trừ da dán ảnh - mesh.userData.matHi: gần luôn dùng da mịn có ảnh, da thô từ mức 1)
//   Mức 0 (gần hơn near): vẽ đầy đủ (da mịn nhất nếu best, mặc định true)
//   Mức 1 (near .. far):  da thô, ẩn lông sợi + chi tiết nhỏ
//   Mức 2 (xa hơn far):   như mức 1 + tắt bóng đổ
//   Mức 3 (xa hơn veryFar, cần renderer + scene, vật có userData.impostorKey): ẩn vật, thay bằng tấm ảnh 8 hướng
//                         vẽ cả loài 1 lệnh (impostor.js); lod.update(dt) phải gọi MỖI khung hình (tấm ảnh chạy theo vật)
// Vật bị gỡ khỏi cảnh (removeFromParent) thì tự bỏ khỏi danh sách.
// rangeSwap(material, uRange, "near" / "far") - gần vẽ bản chi tiết, xa vẽ bản nhẹ cho InstancedMesh (xem cuối file)
import { THREE } from "./core.js";
import { createImpostors } from "./impostor.js";

export function createLod(camera, { near = 55, far = 140, small = 0.06, best = true, renderer = null, scene = null, veryFar = far * 1.6 } = {}) {
  const imp = renderer && scene ? createImpostors(renderer, scene) : null;
  const items = new Map();                                   // obj -> { level, skins, details, shadows }
  const box = new THREE.Box3(), size = new THREE.Vector3(), ws = new THREE.Vector3();

  function add(obj) {
    if (items.has(obj) || obj.userData.paladin) return;          // lính Paladin: tự chọn mức chi tiết (paladin_crowd.js)
    obj.updateMatrixWorld(true);
    box.setFromObject(obj);
    const S = box.isEmpty() ? 1 : box.getSize(size).length();
    const skins = [], details = [], shadows = [];
    obj.traverse((m) => {
      if (!m.isMesh) return;
      if (m.castShadow) shadows.push(m);
      if (m.userData.geoLo) { skins.push(m); return; }
      if (m.name === "fur") { details.push(m); return; }
      if (m.isInstancedMesh || m.userData.lodKeep) return;                         // tán lá cây, cỏ... (1 tấm thì nhỏ nhưng cả đám thì to)
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      m.getWorldScale(ws);
      if (g.boundingSphere.radius * Math.max(ws.x, ws.y, ws.z) * 2 < S * small) details.push(m);
    });
    if (!best) skins.forEach((m) => { if (m.userData.matHi) return; m.geometry = m.userData.geoLo; });   // da dán ảnh (matHi): gần vẫn dùng da mịn - đã nhẹ, ảnh chỉ khớp da mịn
    items.set(obj, { level: 0, skins, details, shadows, hidden: [] });
  }

  function setLevel(it, lv, obj) {
    if (lv === it.level) return;
    if (lv === 3) {                                          // tấm ảnh: chụp lúc vật còn đủ chi tiết (lần đầu của loài) rồi ẩn vật
      if (!imp.has(obj)) { setLevel(it, 0); const ok = imp.add(obj); setLevel(it, 2); if (!ok) return; }
      it.vis = obj.visible; obj.visible = false; it.level = 3;
      return;
    }
    if (it.level === 3) { imp.remove(obj); obj.visible = it.vis ?? true; it.level = 2; if (lv === 2) return; }
    const was = it.level;
    it.skins.forEach((m) => {
      const lo = lv || (!best && !m.userData.matHi);
      m.geometry = lo ? m.userData.geoLo : m.userData.geoHi;
      if (m.userData.matLo) m.material = lo ? m.userData.matLo : m.userData.matHi;   // da dán ảnh (gần) / da tô màu theo đỉnh (xa)
    });
    if (lv && !was) {                                        // ẩn chi tiết (nhớ lại cái nào mình ẩn để trả về đúng)
      it.hidden = it.details.filter((m) => m.visible);
      it.hidden.forEach((m) => { m.visible = false; });
    } else if (!lv && was) {
      it.hidden.forEach((m) => { m.visible = true; });
      it.hidden = [];
    }
    if (lv === 2) it.shadows.forEach((m) => { m.castShadow = false; });
    else if (was === 2) it.shadows.forEach((m) => { m.castShadow = true; });
    it.level = lv;
  }

  let acc = 1;
  const cam = new THREE.Vector3();
  function update(dt = 1) {
    imp?.update();                                           // tấm ảnh rất xa đi theo vật mỗi khung hình
    acc += dt;
    if (acc < 0.2) return;
    acc = 0;
    camera.getWorldPosition(cam);
    for (const [obj, it] of items) {
      if (!obj.parent) { if (it.level === 3) imp.remove(obj); items.delete(obj); continue; }
      const e = obj.matrixWorld.elements, d = Math.hypot(e[12] - cam.x, e[13] - cam.y, e[14] - cam.z);
      // nới 10% để đứng ngay ranh giới không bị nhảy qua lại liên tục
      const lv = it.level;
      const up = (lim) => d > lim * 1.05, down = (lim) => d < lim * 0.95;
      let want = lv;
      if (lv === 0 && up(near)) want = up(far) ? 2 : 1;
      else if (lv === 1) want = down(near) ? 0 : up(far) ? 2 : 1;
      else if (lv === 2 && down(far)) want = down(near) ? 0 : 1;
      if (imp && obj.userData.impostorKey && (want === 2 || lv === 3)) want = lv === 3 ? (down(veryFar) ? (down(far) ? (down(near) ? 0 : 1) : 2) : 3) : up(veryFar) ? 3 : 2;
      setLevel(it, want, obj);
    }
  }

  return {
    add, update,
    remove(obj) { const it = items.get(obj); if (it) { setLevel(it, 0, obj); items.delete(obj); } },
    stats() { const n = [0, 0, 0, 0]; items.forEach((it) => n[it.level]++); return n; },
    impostors: imp,
    get size() { return items.size; },
  };
}

// Đổi bản theo khoảng cách cho InstancedMesh (hàng nghìn cây...): vật nào nằm ngoài vùng giữ thì co lại thành 1 điểm (không vẽ)
//   const uRange = { value: new THREE.Vector3(x, z, r) }   // tâm (x, z) + bán kính r, đổi mỗi khung hình
//   rangeSwap(matChiTiet, uRange, "near")  -> chỉ vẽ các bản trong bán kính r
//   rangeSwap(matNhe, uRange, "far")       -> chỉ vẽ các bản ngoài bán kính r  => gần chi tiết, xa bản nhẹ, không chồng nhau
export function rangeSwap(material, uRange, keep = "near") {
  const test = keep === "near" ? ">" : "<";
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uRange = uRange;
    sh.vertexShader = "uniform vec3 uRange;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
#ifdef USE_INSTANCING
      { vec2 wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        if (distance(wp, uRange.xy) ${test} uRange.z) transformed *= 0.0; }
#endif`);
  };
  material.customProgramCacheKey = () => "rangeSwap" + keep;
  return material;
}
