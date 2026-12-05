// RỒNG BAY NGANG TRỜI (cảnh nền, không đánh nhau): vài con rồng GLB (beast_glb.js) lượn vòng lớn trên cao quanh 1 điểm đi theo xe / máy quay,
// lúc vỗ cánh lúc lượn, nghiêng cánh khi vòng, đôi khi bay ngang qua đầu. Đi xa quá thì vòng sang chỗ mới phía trước.
//   import { createSkyBeasts } from "./lib3d/skybeasts.js";
//   const sb = createSkyBeasts({ scene, kinds: ["blue", "demon"], heightAt, delay: 5000 });   // nạp chậm sau delay ms (không làm chậm lúc vào map)
//   mỗi khung: sb.update(dt, xe.position, hướngĐi [dx, dz], camera.position) · sb.list -> [{ d, kind }] · sb.dispose()
// Gần / xa / rất xa: beast_glb tự đổi bản lưới (meshlod.js). Ở ngoài tầm (> hide m) thì ẩn + ngừng động tác.
import { loadBeast } from "../../lib3d/beast_glb.js";

export function createSkyBeasts({ scene, kinds = ["blue", "demon"], heightAt = () => 0, length = [14, 18], alt = [55, 110], radius = [140, 320], ahead = 260, delay = 4000, hide = 1400, seed = 11 } = {}) {
  let s0 = seed;
  const R = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  const list = [];
  let dead = false;
  const timer = setTimeout(async () => {
    for (const kind of kinds) {
      if (dead) return;
      try {
        const B = await loadBeast(kind);
        if (dead) return;
        const d = B.create({ length: length[0] + R() * (length[1] - length[0]) });
        d.pose("fly");
        d.group.visible = false;
        scene.add(d.group);
        list.push({ d, kind, a: R() * Math.PI * 2, r: radius[0] + R() * (radius[1] - radius[0]), w: 0, alt: alt[0] + R() * (alt[1] - alt[0]),
          cx: NaN, cz: NaN, ph: R() * 7, glide: 0, next: 3 + R() * 6, bank: 0 });
      } catch (e) { console.warn("skybeasts:", kind, e); }
    }
  }, delay);

  function update(dt, focus, dir = [1, 0], camPos = null) {
    if (!focus) return;
    const fx = focus.x + dir[0] * ahead, fz = focus.z + dir[1] * ahead;
    list.forEach((o, i) => {
      if (!(o.cx === o.cx) || Math.hypot(o.cx - fx, o.cz - fz) > 900) {        // lần đầu / bị bỏ xa: vòng mới phía trước, lệch sang 1 bên
        const side = i % 2 ? 1 : -1;
        o.cx = fx - dir[1] * side * (80 + R() * 160); o.cz = fz + dir[0] * side * (80 + R() * 160);
        o.w = (0.05 + R() * 0.04) * (R() < 0.5 ? 1 : -1) * 180 / o.r;
      }
      // tâm vòng trôi chậm theo xe -> rồng như bay cùng đường
      const k = Math.min(1, dt * 0.08);
      o.cx += (fx - dir[1] * (i % 2 ? 1 : -1) * 120 - o.cx) * k; o.cz += (fz + dir[0] * (i % 2 ? 1 : -1) * 120 - o.cz) * k;
      o.a += o.w * dt;
      const x = o.cx + Math.cos(o.a) * o.r, z = o.cz + Math.sin(o.a) * o.r;
      const ground = heightAt(x, z);
      const y = Math.max(ground + 40, (focus.y ?? 0) + o.alt) + Math.sin(o.a * 2 + o.ph) * 6;
      const g = o.d.group, vx = -Math.sin(o.a) * o.w, vz = Math.cos(o.a) * o.w;
      const vy = (y - g.position.y) / Math.max(dt, 1e-3);
      g.position.set(x, g.position.y && g.visible ? g.position.y + (y - g.position.y) * Math.min(1, dt * 2) : y, z);
      g.rotation.y = Math.atan2(vx, vz);
      // nghiêng cánh vào phía tâm vòng (w > 0: tâm bên phải -> nghiêng phải), chúc / ngóc theo lên xuống
      o.bank += ((o.w > 0 ? 0.32 : -0.32) - o.bank) * Math.min(1, dt * 2);
      o.d.bank = o.bank; o.d.pitch = Math.max(-0.25, Math.min(0.25, -vy * 0.01));
      // xen kẽ vỗ cánh / lượn
      if ((o.next -= dt) < 0) { o.glide = o.glide ? 0 : 1; o.next = o.glide ? 3 + R() * 4 : 5 + R() * 6; o.d.pose(o.glide ? "glide" : "fly"); }
      const far = camPos ? Math.hypot(x - camPos.x, y - camPos.y, z - camPos.z) : 0;
      g.visible = far < hide;
      if (g.visible) o.d.update(dt, camPos);
    });
  }
  return {
    list, update,
    dispose() { dead = true; clearTimeout(timer); list.forEach((o) => o.d.dispose()); list.length = 0; },
  };
}
