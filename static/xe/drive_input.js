// Điều khiển lái xe: phím mũi tên / W A S D + Space (phanh) + 5 nút bấm trên màn hình (giữ để chạy, dùng được trên màn hình cảm ứng).
//   const input = createDriveInput(document.body);
//   input.read() -> { throttle: -1..1 (tiến / phanh-lùi), steer: -1..1 (+1 = rẽ trái), brake: true = phanh đứng lại (không lùi) }
//   input.enabled = false  -> bỏ qua mọi phím / nút (ví dụ khi đang hiện câu hỏi)
export function createDriveInput(parent = document.body) {
  const held = new Set();
  const KEYS = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "stop" };
  const api = { enabled: true };
  addEventListener("keydown", (e) => {
    const k = KEYS[e.code];
    if (!k || ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
    // ô chọn (vd chọn xe) còn giữ con trỏ bàn phím: bỏ ra để phím lái điều khiển xe, không đổi lựa chọn
    if (e.target.tagName === "SELECT" || (k === "stop" && e.target.tagName === "BUTTON")) e.target.blur();
    e.preventDefault();
    held.add(k);
  });
  addEventListener("keyup", (e) => { const k = KEYS[e.code]; if (k) { held.delete(k); if (k === "stop") e.preventDefault(); } });
  addEventListener("blur", () => held.clear());

  // Nút trên màn hình: rẽ trái / phải bên trái, ga / phanh bên phải
  const pad = document.createElement("div");
  pad.className = "drive-pad";
  pad.innerHTML = `
    <div class="drive-pad-side">
      <button type="button" data-k="left" aria-label="Rẽ trái">◀</button>
      <button type="button" data-k="right" aria-label="Rẽ phải">▶</button>
    </div>
    <div class="drive-pad-side">
      <button type="button" data-k="stop" class="stop" aria-label="Phanh, đứng lại (phím Space)">🛑</button>
      <button type="button" data-k="down" class="brake" aria-label="Phanh / lùi">▼</button>
      <button type="button" data-k="up" class="gas" aria-label="Chạy tới">▲</button>
    </div>`;
  parent.append(pad);
  pad.querySelectorAll("button").forEach((b) => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); held.add("btn-" + k); b.classList.add("on"); };
    const off = () => { held.delete("btn-" + k); b.classList.remove("on"); };
    b.addEventListener("pointerdown", on);
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => b.addEventListener(ev, off));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  });

  const has = (k) => held.has(k) || held.has("btn-" + k);
  api.read = () => {
    if (!api.enabled) return { throttle: 0, steer: 0, brake: false };
    return { throttle: (has("up") ? 1 : 0) - (has("down") ? 1 : 0), steer: (has("left") ? 1 : 0) - (has("right") ? 1 : 0), brake: has("stop") };
  };
  api.pad = pad;
  return api;
}
