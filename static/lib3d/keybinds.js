// ĐỔI PHÍM (dùng chung mọi map): người chơi gán lại phím nhập vai trong bảng ⚙ Cài đặt -> thẻ ⌨️ Phím.
//   Cách làm: một bộ nghe keydown / keyup bắt ĐẦU TIÊN (capture trên window, chạy lúc nạp module) đổi e.code
//   từ phím vật lý người chơi bấm -> phím gốc game đang đọc (KeyQ, ShiftLeft...). Code game không phải sửa gì.
//   Bảng đổi luôn là HOÁN ĐỔI (gán Q cho chiêu đang ở Z -> Z sang làm việc cũ của Q) nên không bao giờ 2 phím cùng 1 việc.
//   Chỉ đổi khi active() đúng (hero_unit.js: đang ở góc nhập vai) -> phím tắt RTS / xây nhà giữ nguyên.
//   import { keybinds } from "../lib3d/keybinds.js";
//   keybinds.setActive(() => cam.active) · keybinds.label("KeyQ") -> "Q" hoặc phím đã gán · keybinds.onChange(f)
//   keybinds.bind("KeyQ", "KeyZ") · keybinds.reset() · keybinds.capture(cb) (bấm phím tiếp theo -> cb(code); Esc: cb(null))
//   keybinds.tab() -> thẻ cho settings.addTab
const STORE = "keybinds-v1";

// việc có thể đổi phím: [phím gốc, nhóm, tên]
export const ACTIONS = [
  ["KeyW", "Di chuyển", "Tiến"], ["KeyS", "Di chuyển", "Lùi"], ["KeyA", "Di chuyển", "Sang trái"], ["KeyD", "Di chuyển", "Sang phải"],
  ["ShiftLeft", "Di chuyển", "Chạy nhanh (giữ) / nhảy né (bấm nhanh)"], ["Space", "Di chuyển", "Bay lên (khi cưỡi thú)"],
  ["KeyQ", "Chiêu", "Chiêu Q"], ["KeyE", "Chiêu", "Chiêu E"], ["KeyF", "Chiêu", "Chiêu F"], ["KeyR", "Chiêu", "Tuyệt chiêu R"],
  ["Digit1", "Chiêu", "Tuyệt chiêu 1 (Quỷ Cơ)"], ["Digit2", "Chiêu", "Tuyệt chiêu 2 (Quỷ Cơ)"], ["Digit3", "Chiêu", "Tuyệt chiêu 3 (Quỷ Cơ)"], ["Digit4", "Chiêu", "Tuyệt chiêu 4 (Quỷ Cơ)"],
  ["KeyG", "Khác", "Gọi / lên thú cưỡi"], ["KeyC", "Khác", "Bảng nhân vật (cưỡi thú: hạ thấp)"], ["KeyV", "Khác", "Về góc RTS"], ["Tab", "Khác", "Đổi tướng"], ["KeyZ", "Khác", "Khoá mục tiêu (bấm lại: đổi, giữ: bỏ khoá)"],
];
const ORIG = new Set(ACTIONS.map((a) => a[0]));
// phím không cho gán (game / trình duyệt cần): Esc, F1-F12, ? (Slash), Enter, phím hệ thống
const BANNED = /^(Escape|F\d+|Slash|Enter|NumpadEnter|MetaLeft|MetaRight|ContextMenu|AltLeft|AltRight|ControlLeft|ControlRight|CapsLock|Backspace)$/;

let map = {};                                   // phím vật lý -> phím gốc (chỉ chứa phím đã đổi)
try { map = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch { map = {}; }
let active = () => false, capturing = null, capEl = null;
const listeners = [], down = new Map();         // down: phím vật lý -> mã đã đổi lúc keydown (keyup dùng lại, kẻo kẹt phím khi đổi góc giữa chừng)

const physOf = (orig) => { for (const p in map) if (map[p] === orig) return p; return map[orig] ? null : orig; };   // phím vật lý đang làm việc `orig`
const origOf = (phys) => map[phys] ?? phys;
function save() {
  for (const p in map) if (map[p] === p) delete map[p];
  try { localStorage.setItem(STORE, JSON.stringify(map)); } catch {}
  for (const f of listeners) try { f(); } catch (err) { console.error(err); }
}
export function codeLabel(code) {
  if (!code) return "?";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return "Num " + code.slice(6);
  return ({ ShiftLeft: "Shift", ShiftRight: "Shift phải", Space: "Space", Tab: "Tab", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
    Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
    Insert: "Ins", Delete: "Del", Home: "Home", End: "End", PageUp: "PgUp", PageDown: "PgDn" })[code] ?? code;
}

function remap(e, type) {
  let to;
  if (type === "keydown") { to = active() ? origOf(e.code) : e.code; if (!e.repeat || !down.has(e.code)) down.set(e.code, to); else to = down.get(e.code); }
  else { to = down.get(e.code) ?? e.code; down.delete(e.code); }
  if (to !== e.code) Object.defineProperty(e, "code", { value: to, configurable: true });
}
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    if (capturing && capEl && !capEl.isConnected) capturing = null;   // bảng đã đóng / sang thẻ khác giữa chừng
    if (capturing) {                             // đang chờ người chơi bấm phím mới (thẻ Phím)
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      const cb = capturing; capturing = null;
      cb(e.code === "Escape" ? null : e.code);
      return;
    }
    remap(e, "keydown");
  }, true);
  window.addEventListener("keyup", (e) => remap(e, "keyup"), true);
  window.addEventListener("blur", () => down.clear());
}

export const keybinds = {
  setActive(f) { active = f; },
  label: (orig) => codeLabel(physOf(orig) ?? orig),
  physOf,
  bind(orig, phys) {                             // gán phím vật lý `phys` cho việc `orig` (hoán đổi với việc phys đang làm)
    if (!ORIG.has(orig) || !phys || BANNED.test(phys)) return false;
    const cur = physOf(orig) ?? orig, had = origOf(phys);
    if (cur === phys) return true;
    map[phys] = orig; map[cur] = had;
    save(); return true;
  },
  reset() { map = {}; save(); },
  get changed() { return Object.keys(map).length > 0; },
  capture(cb, el = null) { capturing = cb; capEl = el; },
  cancelCapture() { capturing = null; },
  onChange(f) { listeners.push(f); },
  banned: (code) => BANNED.test(code),
  // thẻ cho bảng ⚙ Cài đặt (settings.js addTab)
  tab() {
    let wait = null, msg = "";
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    function render(body) {
      const groups = [...new Set(ACTIONS.map((a) => a[1]))];
      body.innerHTML = `<p style="margin:0 0 10px;color:#b9aed3;font-size:13px">Bấm vào ô phím rồi bấm phím mới (Esc: thôi). Phím đã có việc thì 2 việc đổi chỗ cho nhau.
          Chỉ áp dụng ở <b>góc nhập vai</b> (góc RTS giữ phím cũ). Lưu tự động.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:6px 22px">${groups.map((g) => `<div>
          <div style="font-weight:700;color:#f3d98f;margin:4px 0">${esc(g)}</div>
          ${ACTIONS.filter((a) => a[1] === g).map(([o, , name]) => {
            const p = physOf(o) ?? o, mod = p !== o;
            return `<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;border-bottom:1px solid #ffffff0d">
              <span>${esc(name)}</span>
              <button data-bind="${o}" ${wait === o ? "data-capturing" : ""} style="min-width:74px;padding:4px 10px;border-radius:7px;border:1px solid ${wait === o ? "#ffd166" : mod ? "#e8c77a" : "#6d5b8f"};
                background:${wait === o ? "#ffd16633" : "#1c1430"};color:${mod ? "#f3d98f" : "#eee"};font:600 13px sans-serif;cursor:pointer">${wait === o ? "bấm phím…" : esc(codeLabel(p))}</button></div>`;
          }).join("")}</div>`).join("")}</div>
        <div style="display:flex;gap:10px;align-items:center;margin-top:12px">
          <button data-kreset style="padding:6px 14px;border-radius:8px;border:1px solid #6d5b8f;background:#241a3a;color:#eee;cursor:pointer">↺ Về phím mặc định</button>
          <span style="color:#ffb3b3;font-size:13px">${esc(msg)}</span></div>`;
      body.onclick = (e) => {
        const b = e.target.closest("button"); if (!b) return;
        e.stopPropagation();
        if ("kreset" in b.dataset) { keybinds.reset(); wait = null; msg = ""; return render(body); }
        const o = b.dataset.bind; if (!o) return;
        wait = o; msg = ""; render(body); b.blur();
        keybinds.capture((code) => {
          wait = null;
          if (code && !keybinds.bind(o, code)) msg = `Không gán được phím ${codeLabel(code)} (phím dành riêng)`;
          if (body.isConnected) render(body);
        }, body);
      };
    }
    return { id: "keys", title: "⌨️ Phím", render };
  },
};
