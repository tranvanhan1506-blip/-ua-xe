// NÚT TOÀN MÀN HÌNH (dùng chung mọi map): nút ⛶ + phím F11 bật / tắt.
//   import { createFullscreen } from "static/lib3d/fullscreen.js";
//   const fs = createFullscreen({ top: 248 });   // fs.toggle() · fs.isOn()
//   Bản .exe (pywebview): gọi window.pywebview.api.toggle_fullscreen() -> cả cửa sổ phủ màn hình, mất thanh tiêu đề.
//   Trên trình duyệt: Fullscreen API của trang (Esc / F11 để thoát).
export function createFullscreen({ top = 248, right = 16 } = {}) {
  const api = () => (window.pywebview?.api?.toggle_fullscreen ? window.pywebview.api : null);
  let exeOn = false;
  const isOn = () => (api() ? exeOn : !!document.fullscreenElement);
  const btn = document.createElement("button");
  btn.type = "button"; btn.title = "Toàn màn hình (F11)"; btn.classList.add("m-fsbtn");
  btn.style.cssText = `position:fixed;top:${top}px;right:${right}px;left:auto;width:auto;z-index:121;padding:6px 12px;border-radius:10px;border:1px solid #9fb4d8;background:#14213dd9;color:#eef3ff;font:600 13px sans-serif;cursor:pointer`;
  const draw = () => { btn.textContent = isOn() ? "🗗 Thu nhỏ" : "⛶ Toàn màn hình"; };
  async function toggle() {
    const A = api();
    if (A) { try { exeOn = !!(await A.toggle_fullscreen()); } catch (e) { console.warn("fullscreen", e); } }
    else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    else await document.documentElement.requestFullscreen?.().catch(() => {});
    draw();
  }
  btn.onclick = (e) => { e.stopPropagation(); toggle(); btn.blur(); };
  btn.addEventListener("pointerdown", (e) => e.stopPropagation());
  document.addEventListener("fullscreenchange", draw);
  window.addEventListener("keydown", (e) => {
    if (e.key === "F11") { e.preventDefault(); e.stopImmediatePropagation(); toggle(); }
  }, true);
  document.body.append(btn); draw();
  return { toggle, isOn, btn };
}
