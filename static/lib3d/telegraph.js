// VÙNG BÁO TRƯỚC chiêu trùm / quái (dùng chung): vòng tròn / vệt thẳng đỏ dưới đất, lấp dần từ trong ra (tròn) hoặc từ gốc ra (vệt) tới lúc chiêu nổ.
//   const TG = createTelegraphs(scene);
//   TG.circle(x, z, r, dur, { color })                 -> vòng tròn tâm (x, z) bán kính r, nổ sau dur giây
//   TG.line(x, z, dx, dz, len, width, dur, { color })  -> vệt từ (x, z) theo hướng (dx, dz), dài len, rộng width
//   TG.update(dt) · TG.escape(x, z, pad) -> hướng [ex, ez] chạy ra khỏi vùng đang báo gần nổ nhất (null nếu đứng ngoài)  (máy tự đánh dùng để né)
//   TG.cone(x, z, dx, dz, len, angle, dur, { color })  -> hình quạt (phun lửa / quất đuôi), góc mở angle (rad)
//   createTelegraphs(scene, { heightAt }) -> tấm báo uốn theo mặt đất (đồi, dốc) thay vì phẳng ở y
//   TG.clear() · TG.dispose()
// Vẽ: mỗi vùng 1 tấm phẳng + shader (viền sáng nhấp nháy + lõi lấp dần), tối đa `max` vùng cùng lúc (vòng quay).
import { THREE } from "./core.js";

const VS = `varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `uniform float uK, uT, uLine, uA, uAng; uniform vec3 uC; varying vec2 vU;
void main(){
  float edge, fill;
  if (uLine > 1.5) {                                   // quạt: gốc ở vU.y = 1, mở uAng
    vec2 q = vec2(vU.x, (1.0 - vU.y) * 0.5); float r = length(q); float an = abs(atan(q.x, q.y));   // đơn vị = len, gốc ở đầu tấm
    if (r > 1.0 || an > uAng) discard;
    float e = max(r, an / uAng); edge = smoothstep(0.9, 0.97, e) * (1.0 - smoothstep(0.985, 1.0, e)); fill = step(r, uK);
  } else if (uLine > 0.5) {                                   // vệt: vU.x ngang (-1..1), vU.y dọc (1 gốc .. -1 ngọn)
    float e = max(abs(vU.x), abs(vU.y)); edge = smoothstep(0.9, 0.97, e) * (1.0 - smoothstep(0.985, 1.0, e));
    fill = step((1.0 - vU.y) * 0.5, uK);                // tấm xoay nằm: uv.y = 1 ở phía GỐC (z-) -> lấp từ gốc ra ngọn
  } else {
    float r = length(vU); if (r > 1.0) discard;
    edge = smoothstep(0.92, 0.97, r) * (1.0 - smoothstep(0.985, 1.0, r)); fill = step(r, uK);
  }
  float blink = 0.75 + 0.25 * sin(uT * (10.0 + uK * 16.0));
  float a = (edge * 0.95 * blink + fill * 0.32 + 0.08) * uA; if (a < 0.01) discard;
  gl_FragColor = vec4(uC * (1.0 + edge * 0.5), a); }`;

export function createTelegraphs(scene, { max = 24, color = 0xff2a14, y = 0.04, heightAt = null } = {}) {
  const pool = [];
  for (let i = 0; i < max; i++) {
    const U = { uK: { value: 0 }, uT: { value: 0 }, uLine: { value: 0 }, uA: { value: 1 }, uAng: { value: 1 }, uC: { value: new THREE.Color(color) } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, heightAt ? 14 : 1, heightAt ? 14 : 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: U, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    m.visible = false; m.renderOrder = 3; m.frustumCulled = false; scene.add(m);
    pool.push({ m, U, t: 0, dur: 0, on: false, base: heightAt ? m.geometry.attributes.position.array.slice() : null });
  }
  // uốn theo đất: đỉnh tấm (khung cục bộ: x ngang, z dọc, đã nhân cỡ + xoay) -> y = đất - tâm + 0,12
  const conform = (T) => {
    if (!heightAt) return;
    const m = T.m, a = m.geometry.attributes.position, B = T.base, c = Math.cos(m.rotation.y), s = Math.sin(m.rotation.y), cy = heightAt(m.position.x, m.position.z);
    m.position.y = cy + y;
    for (let i = 0; i < a.count; i++) {
      const lx = B[i * 3] * m.scale.x, lz = B[i * 3 + 2] * m.scale.z, wx = m.position.x + lx * c + lz * s, wz = m.position.z - lx * s + lz * c;
      a.array[i * 3 + 1] = (heightAt(wx, wz) - cy + 0.1) / m.scale.y;
    }
    a.needsUpdate = true;
  };
  let next = 0;
  const take = (dur, col) => { const T = pool[next]; next = (next + 1) % max; T.t = 0; T.dur = dur; T.on = true; T.m.visible = true; T.U.uC.value.set(col ?? color); T.U.uA.value = 1; return T; };
  const TG = {
    circle(x, z, r, dur, { color: c } = {}) {
      const T = take(dur, c); T.kind = "c"; T.x = x; T.z = z; T.r = r;
      T.U.uLine.value = 0; T.m.position.set(x, y, z); T.m.rotation.y = 0; T.m.scale.set(r * 2, 1, r * 2); conform(T); return T;
    },
    line(x, z, dx, dz, len, width, dur, { color: c } = {}) {
      const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
      const T = take(dur, c); T.kind = "l"; T.x = x; T.z = z; T.dx = dx; T.dz = dz; T.len = len; T.w = width;
      T.U.uLine.value = 1; T.m.position.set(x + dx * len / 2, y, z + dz * len / 2);
      T.m.rotation.y = Math.atan2(dx, dz); T.m.scale.set(width, 1, len); conform(T); return T;   // tấm: trục z cục bộ dọc theo hướng
    },
    cone(x, z, dx, dz, len, angle, dur, { color: c } = {}) {           // quạt (góc tới 180°): tấm rộng 2len, dài len, gốc ở đầu tấm; shader cắt theo góc
      const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
      const T = take(dur, c); T.kind = "q"; T.x = x; T.z = z; T.dx = dx; T.dz = dz; T.len = len; T.ang = angle / 2;
      T.U.uLine.value = 2; T.U.uAng.value = angle / 2; T.m.position.set(x + dx * len / 2, y, z + dz * len / 2);
      T.m.rotation.y = Math.atan2(dx, dz); T.m.scale.set(len * 2, 1, len); conform(T); return T;
    },
    update(dt) {
      for (const T of pool) {
        if (!T.on) continue;
        T.t += dt; T.U.uT.value = T.t; T.U.uK.value = Math.min(1, T.t / T.dur);
        if (T.t >= T.dur) { T.U.uA.value = Math.max(0, 1 - (T.t - T.dur) / 0.15); if (T.t >= T.dur + 0.15) { T.on = false; T.m.visible = false; } }
      }
    },
    inside(T, x, z, pad = 0) {
      if (T.kind === "c") return Math.hypot(x - T.x, z - T.z) < T.r + pad;
      if (T.kind === "q") { const px = x - T.x, pz = z - T.z, d = Math.hypot(px, pz); if (d > T.len + pad) return false; if (d < pad + 0.5) return true;
        return Math.acos(Math.max(-1, Math.min(1, (px * T.dx + pz * T.dz) / d))) < T.ang + pad / Math.max(1, d); }
      const px = x - T.x, pz = z - T.z, a = px * T.dx + pz * T.dz, s = Math.abs(px * T.dz - pz * T.dx);
      return a > -pad && a < T.len + pad && s < T.w / 2 + pad;
    },
    escape(x, z, pad = 0.6) {
      let best = null;
      for (const T of pool) {
        if (!T.on || T.t >= T.dur || !TG.inside(T, x, z, pad)) continue;
        if (best && best.dur - best.t < T.dur - T.t) continue;
        best = T;
      }
      if (!best) return null;
      if (best.kind === "c") { const dx = x - best.x, dz = z - best.z, n = Math.hypot(dx, dz) || 1; return [dx / n, dz / n]; }
      const sd = (x - best.x) * best.dz - (z - best.z) * best.dx >= 0 ? 1 : -1;   // né ngang khỏi vệt
      return [best.dz * sd, -best.dx * sd];
    },
    clear() { for (const T of pool) { T.on = false; T.m.visible = false; } },
    dispose() { for (const T of pool) { T.m.removeFromParent(); T.m.geometry.dispose(); T.m.material.dispose(); } },
  };
  return TG;
}
