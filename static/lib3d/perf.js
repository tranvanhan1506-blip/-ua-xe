// Bảng số đo góc màn hình: FPS, ms / khung hình, số tam giác, số lệnh vẽ (draw calls) - bấm phím (mặc định F3) để bật / tắt.
//   import { createPerfMeter } from "./lib3d/perf.js";
//   const perf = createPerfMeter(stage.renderer, { key: "F3", scene: stage.scene, camera: stage.camera, sun: stage.sun });
//   stage.onFrame(() => perf.update());   // mỗi khung hình (đọc số của khung hình vừa vẽ, gồm cả lượt vẽ bóng đổ)
//   tự đo thời gian thật (dt của stage bị chặn ở 0,05 s nên dưới 20 FPS sẽ đo sai)
//   perf.show(true / false) · perf.stats() -> { fps, ms, tris, calls, geos, texs }
//   Shift + phím: bảng "thủ phạm" - loại vật nào tốn nhiều lệnh vẽ / tam giác nhất (cần scene + camera)
//   perf.breakdown() -> [{ name, calls, shadow, tris, objs }] xếp theo lệnh vẽ (chỉ tính vật đang trong khung nhìn)
//   tuỳ chọn: alt (e.code phím phụ, vd "Backquote") · store (khoá localStorage nhớ bật / tắt) · pos (css vị trí, vd "right:20px;top:300px")
//   chữ đổi màu theo FPS: xanh >= 40 · vàng 25 - 40 · đỏ < 25
import { THREE } from "./core.js";

export function createPerfMeter(renderer, { key = "F3", show: on = false, scene = null, camera = null, sun = null, alt = null, store = null, pos = "right:8px;top:64px", shadowKey = null, shadowStore = null, extra = null } = {}) {   // extra(): chữ thêm cuối bảng (số quân, số hạt...)   // shadowStore: khoá localStorage nhớ bật / tắt bóng (người dùng bấm phím)
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;" + pos + ";z-index:200;padding:6px 9px;border-radius:6px;" +
    "background:rgba(0,0,0,.72);color:#9f9;font:12px/1.45 monospace;white-space:pre;pointer-events:none;display:none";
  document.body.appendChild(el);
  let frames = 0, acc = 0, worst = 0, last = performance.now(), detail = false, detailText = "", sumL = 0, sumR = 0, sumI = 0;
  // đo từng phần: perf.watch({ tên: vật có .update }) bọc .update để cộng thời gian; đếm số lượt renderer.render mỗi khung (gương, máy quay phụ)
  const prof = {}; let profText = "", renders = 0, sumRenders = 0;
  const r0 = renderer.render.bind(renderer);
  renderer.render = (...a) => { renders++; return r0(...a); };
  function setShadow(v, remember = false) {                                   // bật / tắt bóng đổ (vật liệu dựng lại shader 1 lần)
    if (renderer.shadowMap.enabled === v) return;
    renderer.shadowMap.enabled = v; renderer.shadowMap.needsUpdate = true;
    scene && scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
    if (remember && shadowStore) try { localStorage.setItem(shadowStore, v ? "1" : "0"); } catch {}
  }
  if (shadowStore) try { const v = localStorage.getItem(shadowStore); if (v !== null) setShadow(v === "1"); } catch {}
  if (shadowKey) window.addEventListener("keydown", (e) => {                 // phím: tắt / bật bóng đổ (nhớ lựa chọn)
    if (e.key !== shadowKey || e.repeat || ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
    e.preventDefault(); setShadow(!renderer.shadowMap.enabled, true);
  });
  function watch(objs) {
    for (const [k, o] of Object.entries(objs)) {
      if (!o || typeof o.update !== "function" || o.update.__w) continue;
      const f = o.update, w = function (...a) { const t0 = performance.now(); try { return f.apply(this, a); } finally { prof[k] = (prof[k] || 0) + performance.now() - t0; } };
      w.__w = true; o.update = w;
    }
  }
  const S = { fps: 0, ms: 0, worst: 0, tris: 0, calls: 0, geos: 0, texs: 0 };
  const fmt = (n) => n.toLocaleString("vi-VN");

  function show(v = el.style.display === "none") { el.style.display = v ? "block" : "none"; if (store) try { localStorage.setItem(store, v ? "1" : "0"); } catch {} }
  window.addEventListener("keydown", (e) => {
    if ((e.key !== key && !(alt && e.code === alt)) || e.repeat) return;
    if (["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
    e.preventDefault();
    if (e.shiftKey && scene && camera) {                        // Shift + phím: bật / tắt bảng thủ phạm
      detail = !detail;
      show(true);
      if (detail) detailText = table(breakdown());
    } else show();
  });
  if (store) try { const v = localStorage.getItem(store); if (v !== null) on = v === "1"; } catch {}
  if (on) show(true);

  // ---------- Đếm theo loại vật ----------
  const view = new THREE.Frustum(), shade = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere();
  function topOf(o) { while (o.parent && o.parent !== scene) o = o.parent; return o; }
  function labelOf(o) {                                         // tên gần nhất đi ngược lên cha (vật -> nhóm -> gốc), không có thì tên kiểu lưới
    for (let p = o; p && p !== scene; p = p.parent) { const u = p.userData; const n = u.kind || u.vi || u.type || (p.name && !/^Object_\d+$/.test(p.name) ? p.name : ""); if (n) return String(n); }
    return (o.isSkinnedMesh ? "skin " : o.isInstancedMesh ? "inst " : "") + (o.geometry?.type || o.type);
  }
  function inside(fr, o) {
    if (!o.frustumCulled) return true;
    if (o.isSprite) return fr.intersectsSprite(o);
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return fr.intersectsSphere(ball.copy(o.isInstancedMesh && o.boundingSphere ? o.boundingSphere : g.boundingSphere).applyMatrix4(o.matrixWorld));
  }
  function breakdown() {
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const sh = sun && sun.castShadow && renderer.shadowMap.enabled ? sun.shadow.camera : null;
    if (sh) shade.setFromProjectionMatrix(m4.multiplyMatrices(sh.projectionMatrix, sh.matrixWorldInverse));
    const rows = {};
    scene.traverseVisible((o) => {
      if (!o.geometry) return;
      const name = labelOf(o), r = (rows[name] = rows[name] || { name, calls: 0, shadow: 0, tris: 0, objs: new Set() });
      const g = o.geometry, n = g.index ? g.index.count : g.attributes.position?.count || 0;
      const per = o.isMesh ? n / 3 : o.isSprite ? 2 : 0, count = o.isInstancedMesh ? o.count : 1;
      // 1 vật có thể tốn nhiều lệnh vẽ: nhiều chất liệu (mỗi nhóm 1 lệnh) · trong suốt 2 mặt (vẽ mặt sau rồi mặt trước)
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const k = (Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1) * (mats.some((m) => m && m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) ? 2 : 1);
      if (inside(view, o)) { r.calls += k; r.tris += per * count; r.objs.add(topOf(o)); }
      if (sh && o.castShadow && inside(shade, o)) { r.shadow += k; r.tris += per * count; }
    });
    return Object.values(rows).map((r) => ({ ...r, tris: Math.round(r.tris), objs: r.objs.size }))
      .filter((r) => r.calls + r.shadow > 0).sort((a, b) => b.calls + b.shadow - (a.calls + a.shadow));
  }
  function table(rows, top = 18) {
    const pad = (s, w) => String(s).slice(0, w).padEnd(w), num = (n, w) => fmt(n).padStart(w);
    const sum = rows.reduce((a, r) => [a[0] + r.calls, a[1] + r.shadow, a[2] + r.tris], [0, 0, 0]);
    return "\n\nThủ phạm (trong khung nhìn)   vẽ  bóng   tam giác  số vật\n" +
      rows.slice(0, top).map((r) => `${pad(r.name, 26)}${num(r.calls, 6)}${num(r.shadow, 6)}${num(r.tris, 11)}${num(r.objs, 8)}`).join("\n") +
      `\n${pad("Cộng (ước tính)", 26)}${num(sum[0], 6)}${num(sum[1], 6)}${num(sum[2], 11)}   [Shift+${key}]` +
      (S.calls > sum[0] + sum[1] ? `
${pad("Chưa đếm được", 26)}${num(S.calls - sum[0] - sum[1], 6)}` : "");
  }

  function update() {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (dt > 1) return;                                          // bỏ khung sau lúc tải / tab bị ẩn
    frames++; acc += dt; worst = Math.max(worst, dt);
    const T = renderer.timing; if (T) { sumL += T.logic; sumR += T.render; sumI += T.idle;
      if (T.parts) for (const k in T.parts) { prof["⟳" + k] = (prof["⟳" + k] || 0) + T.parts[k]; T.parts[k] = 0; } }   // world.js: thời gian từng hàm onFrame (tên = file:dòng)
    sumRenders += renders; renders = 0;   // world.js đo: tính toán (onFrame) / gửi lệnh vẽ / chờ giữa 2 khung
    const r = renderer.info.render, m = renderer.info.memory;
    S.tris = r.triangles; S.calls = r.calls; S.geos = m.geometries; S.texs = m.textures;
    if (acc < 0.5) return;                                       // cập nhật chữ 2 lần / giây
    S.fps = Math.round(frames / acc); S.ms = Math.round((acc / frames) * 1000); S.worst = Math.round(worst * 1000);
    S.logic = Math.round(sumL / frames); S.render = Math.round(sumR / frames); S.idle = Math.round(sumI / frames);
    const top = Object.entries(prof).map(([k, v]) => [k, v / frames]).filter(([, v]) => v >= 0.3).sort((a, b) => b[1] - a[1]).slice(0, 10);
    profText = `Lượt vẽ cả cảnh / khung: ${(sumRenders / frames).toFixed(1)}${shadowKey ? ` · bóng ${renderer.shadowMap.enabled ? "bật" : "TẮT"} [${shadowKey}]` : ""}` +
      (top.length ? "\nTốn nhất (ms / khung, ⟳ = cả hàm mỗi khung):\n" + top.map(([k, v]) => `  ${k.padEnd(28)}${v.toFixed(1).padStart(6)}`).join("\n") : "") +
      (extra ? "\n" + extra() : "");
    for (const k in prof) prof[k] = 0;
    frames = 0; acc = 0; worst = 0; sumL = sumR = sumI = 0; sumRenders = 0;
    if (el.style.display === "none") return;
    el.style.color = S.fps >= 40 ? "#9f9" : S.fps >= 25 ? "#ffd43b" : "#ff6b6b";
    if (detail) detailText = table(breakdown());                // đếm lại 2 lần / giây khi bảng đang mở
    el.textContent = `FPS ${S.fps}   (${S.ms} ms, chậm nhất ${S.worst} ms)\n` + (renderer.timing ? `Tính toán ${S.logic} ms · vẽ ${S.render} ms · chờ ${S.idle} ms\n` : "") +
      `Tam giác ${fmt(S.tris)}\nLệnh vẽ  ${fmt(S.calls)}\nHình ${S.geos} · ảnh ${S.texs}   [${key}]\n` + profText + (detail ? detailText : "");
  }

  return { update, show, watch, setShadow, get extra() { return extra; }, set extra(f) { extra = f; }, get shadowChosen() { try { return shadowStore && localStorage.getItem(shadowStore) !== null; } catch { return false; } }, stats: () => ({ ...S }), breakdown: () => (scene && camera ? breakdown() : []) };
}
