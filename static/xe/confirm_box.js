// HỘP XÁC NHẬN TRONG GAME (thay confirm() của trình duyệt - hộp đó luôn ghi "<tên trang> cho biết" và trông lạc kiểu)
//   import { askBox } from "./confirm_box.js";
//   if (!(await askBox({ icon: "💾", title: "Lưu hành trình và thoát?", text: "Lần sau chọn lại xe này để đi tiếp.", ok: "Lưu và thoát", cancel: "Chơi tiếp" }))) return;
//   -> true = bấm nút chính (hoặc Enter), false = bấm nút phụ / ra ngoài hộp / Esc. Phím khi hộp đang mở không lọt xuống game.
let css = false;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement("style");
  s.textContent = `
.ask-bg{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(4,8,14,.55);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);animation:askIn .16s ease-out}
.ask-box{width:min(380px,100%);padding:22px 22px 18px;border-radius:18px;text-align:center;color:#eef3fa;font:15px/1.5 "Segoe UI",system-ui,sans-serif;
  background:linear-gradient(180deg,rgba(30,38,54,.96),rgba(14,19,30,.97));border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 50px rgba(0,0,0,.55);animation:askPop .2s cubic-bezier(.2,1.4,.4,1)}
.ask-ic{font-size:34px;line-height:1;margin-bottom:8px}
.ask-t{font-size:18px;font-weight:800;letter-spacing:.2px}
.ask-x{margin-top:6px;color:#a9b4c6;font-size:14px}
.ask-row{display:flex;gap:10px;margin-top:18px}
.ask-row button{flex:1;padding:12px 10px;border-radius:12px;border:1px solid rgba(255,255,255,.14);font:700 15px "Segoe UI",system-ui,sans-serif;cursor:pointer;color:#eef3fa;background:rgba(255,255,255,.07)}
.ask-row button:hover{background:rgba(255,255,255,.13)}
.ask-row .ask-ok{border:0;color:#1d1204;background:linear-gradient(180deg,#ffc04a,#ff8a2c);box-shadow:0 4px 14px rgba(255,140,40,.35)}
.ask-row .ask-ok:hover{filter:brightness(1.08)}
.ask-row .ask-ok.danger{color:#fff;background:linear-gradient(180deg,#ff6a5a,#d6332a);box-shadow:0 4px 14px rgba(220,50,40,.35)}
@keyframes askIn{from{opacity:0}}@keyframes askPop{from{transform:scale(.9);opacity:0}}`;
  document.head.appendChild(s);
}

export function askBox({ icon = "❔", title = "", text = "", ok = "Đồng ý", cancel = "Huỷ", danger = false } = {}) {
  addCss();
  return new Promise((done) => {
    const bg = document.createElement("div"); bg.className = "ask-bg";
    bg.innerHTML = `<div class="ask-box" role="dialog" aria-modal="true"><div class="ask-ic"></div><div class="ask-t"></div><div class="ask-x"></div>
<div class="ask-row"><button type="button" class="ask-no"></button><button type="button" class="ask-ok${danger ? " danger" : ""}"></button></div></div>`;
    bg.querySelector(".ask-ic").textContent = icon; bg.querySelector(".ask-t").textContent = title;
    const x = bg.querySelector(".ask-x"); if (text) x.textContent = text; else x.remove();
    bg.querySelector(".ask-ok").textContent = ok; bg.querySelector(".ask-no").textContent = cancel;
    const key = (e) => { e.stopPropagation(); e.preventDefault(); if (e.type !== "keydown") return; if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); };
    const end = (v) => { removeEventListener("keydown", key, true); removeEventListener("keyup", key, true); bg.remove(); done(v); };
    addEventListener("keydown", key, true); addEventListener("keyup", key, true);   // bắt trước game: không cho phím lái xe lọt xuống
    bg.querySelector(".ask-ok").onclick = () => end(true);
    bg.querySelector(".ask-no").onclick = () => end(false);
    bg.addEventListener("pointerdown", (e) => { if (e.target === bg) end(false); });
    document.body.appendChild(bg);
    bg.querySelector(".ask-ok").focus();
  });
}
