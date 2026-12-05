// Độ phân giải tự điều chỉnh: máy khoẻ vẽ đủ nét, máy yếu / màn to tự hạ dần độ phân giải vẽ (rồi phóng lên màn) để giữ FPS.
// Card đồ hoạ yếu (Iris 5100) ở màn 1920 x 1080 nghẽn ở số điểm ảnh phải tô: vẽ 75% -> nhanh hơn ~40%.
//   import { autoResolution } from "./lib3d/autores.js";
//   const ar = autoResolution(stage.renderer, { target: 45, min: 0.7 });
//   mỗi khung hình: ar.update(dt)   ·   ar.scale: tỉ lệ đang dùng (1 = đủ nét)   ·   ar.lock(1): khoá cứng (tắt tự chỉnh)
// Đo FPS trung bình mỗi ~1,5 s: thấp hơn target thì hạ 5%, cao hơn target + 12 thì nâng 5% (không nhảy qua lại liên tục).
export function autoResolution(renderer, { target = 45, min = 0.7, max = 1, step = 0.05, every = 1.5 } = {}) {
  const base = Math.min(window.devicePixelRatio || 1, 2);
  let scale = max, frames = 0, time = 0, locked = false, wait = 2;          // chờ 2 s đầu (đang nạp ảnh, dựng shader) mới đo
  const apply = () => {
    renderer.setPixelRatio(base * scale);
    const c = renderer.domElement;
    renderer.setSize(c.clientWidth, c.clientHeight, false);
  };
  apply();
  return {
    get scale() { return scale; },
    set(o) { if (o.target != null) target = o.target; if (o.min != null) { min = o.min; if (!locked && scale < min) { scale = min; apply(); } } },   // settings.js: đổi mức FPS giữ / độ nét thấp nhất
    lock(s) { locked = s != null; if (locked) { scale = s; apply(); } },
    update(dt) {
      if (locked) return;
      if (wait > 0) { wait -= dt; return; }
      frames++; time += dt;
      if (time < every) return;
      const fps = frames / time;
      frames = 0; time = 0;
      const next = fps < target ? Math.max(min, scale - step) : fps > target + 12 ? Math.min(max, scale + step) : scale;
      if (next !== scale) { scale = next; apply(); }
    },
  };
}
