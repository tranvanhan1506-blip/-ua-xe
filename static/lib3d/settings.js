// BẢNG CÀI ĐẶT dùng chung mọi map: nút ⚙ + phím F10, nhiều thẻ (Đồ hoạ có sẵn; thẻ khác thêm bằng addTab - vd Phím ở keybinds.js)
//   Lưu localStorage "gfx" (theo máy, không theo ván). Máy card Intel lần đầu tự chọn mức "Thấp".
//   import { gfxSettings, createSettings } from "../lib3d/settings.js";
//   const G = gfxSettings();                                            // đọc TRƯỚC khi tạo sân khấu: createStage(holder, { antialias: G.aa, ... })
//   const S = createSettings({ stage, ares, perf, top: 172, right: 112 });   // ares: autores.js · perf: perf.js (đều có thể null)
//   S.addTab({ id: "keys", title: "⌨️ Phím", render(el) { ... } }) · S.open("gfx") · S.close() · S.onChange((G) => ...)
//   globalThis.GFX: { personFar } - characters.js đọc khoảng cách ẩn mảnh nhỏ của người dựng bằng code
const KEY = "gfx";

// mức có sẵn: res "auto" = tự hạ độ nét giữ FPS (target, min) / số = khoá cứng tỉ lệ
export const PRESETS = {
  low:  { res: "auto", target: 40, min: 0.6,  aa: false, personFar: 20 },
  mid:  { res: "auto", target: 45, min: 0.75, aa: false, personFar: 35 },
  high: { res: 1,      target: 45, min: 0.85, aa: true,  personFar: 60 },
  phone: { res: "auto", target: 30, min: 0.45, aa: false, personFar: 14 },   // điện thoại: màn nhỏ điểm ảnh dày -> hạ độ nét sâu hơn, giữ ~30 FPS
};
const touchFirst = () => { try { return !!matchMedia("(pointer: coarse)").matches || location.pathname.startsWith("/dien-thoai"); } catch { return false; } };

function weakGpu() {                                                 // card tích hợp Intel (Iris, HD, UHD): coi là máy yếu
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return /intel|iris|uhd|hd graphics|mali|adreno|powervr/i.test(name);
  } catch { return false; }
}

let G = null;
export function gfxSettings() {
  if (G) return G;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { /* bỏ qua */ }
  const preset = saved?.preset ?? (touchFirst() ? "phone" : weakGpu() ? "low" : "mid");   // điện thoại lần đầu: mức Điện thoại
  G = { preset, ...PRESETS[preset === "custom" ? "mid" : preset], fps: false, fov: 60, ...(saved || {}) };
  G.aaLive = G.aa;                                                    // khử răng cưa lúc tạo sân khấu (đổi phải tải lại trang)
  globalThis.GFX = { personFar: G.personFar, fov: G.fov };   // fov: góc nhìn máy quay nhập vai (rpg_camera.js)
  return G;
}
function save() { const { aaLive, ...s } = G; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* bỏ qua */ } }

// ---------- giao diện (cùng tông màn chọn ván: tối, viền vàng) ----------
const CSS = `
#gfx-btn{all:unset;box-sizing:border-box;position:fixed;z-index:121;padding:6px 13px;border-radius:6px;border:1px solid #e8c77a66;background:#140e0a73;backdrop-filter:blur(8px) saturate(1.2);
  box-shadow:0 0 0 1px #0006,inset 0 1px 0 #ffe7a822,0 4px 14px #0007;color:#f6e6c4;font:600 13px "Segoe UI",sans-serif;letter-spacing:.03em;text-shadow:0 1px 2px #000;cursor:pointer;transition:background .15s,border-color .15s}
#gfx-btn:hover{background:#2a1c1299;border-color:#e8c77a}   /* kính mờ viền mảnh vàng đồng - cùng kiểu khung thanh tải (loadscreen.js) */
#gfx-wrap{position:fixed;inset:0;z-index:330;display:none;place-items:center;background:#05030a99;backdrop-filter:blur(2px);font:14px "Segoe UI",system-ui,sans-serif;color:#e9e3f5}
#gfx-wrap.on{display:grid}
#gfx-wrap *{box-sizing:border-box}
#gfx-wrap button{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background .15s,border-color .15s,color .15s}
#gfx-wrap button:focus-visible{outline:2px solid #e8c77a;outline-offset:2px}
.gfx-dlg{width:min(640px,94vw);max-height:86vh;display:flex;flex-direction:column;border-radius:16px;background:linear-gradient(180deg,#221a35,#15111d);border:1px solid #e8c77a55;box-shadow:0 24px 70px #000d;overflow:hidden}
.gfx-top{display:flex;align-items:center;gap:12px;padding:16px 20px 0}
.gfx-top h2{flex:1;margin:0;font:600 22px Cambria,"Times New Roman",serif;color:#fff3cf}
#gfx-wrap .gfx-x{width:34px;height:34px;border-radius:9px;color:#cfc4e6;background:#ffffff0d;border:1px solid #ffffff22;font-size:16px}
#gfx-wrap .gfx-x:hover{background:#ffffff1f;color:#fff}
.gfx-tabs{display:flex;gap:4px;padding:12px 20px 0;border-bottom:1px solid #ffffff14}
#gfx-wrap .gfx-tab{padding:8px 14px;border-radius:9px 9px 0 0;color:#a99cc4;font-weight:600;border-bottom:2px solid transparent}
#gfx-wrap .gfx-tab:hover{color:#fff}
#gfx-wrap .gfx-tab.on{color:#f3d98f;border-bottom-color:#e8c77a;background:#e8c77a10}
.gfx-body{padding:6px 20px 18px;overflow:auto}
.gfx-row{display:flex;align-items:center;gap:16px;padding:12px 0;border-bottom:1px solid #ffffff0d}
.gfx-row:last-child{border-bottom:0}
.gfx-lab{flex:1;min-width:0}
.gfx-lab b{display:block;font-weight:600;color:#f1ecfa}
.gfx-lab small{display:block;margin-top:2px;color:#9a8fb4;font-size:12px;line-height:1.4}
.gfx-seg{flex:none;display:inline-flex;padding:3px;border-radius:10px;background:#0006;border:1px solid #ffffff1a}
#gfx-wrap .gfx-seg button{min-width:58px;height:30px;padding:0 10px;border-radius:7px;color:#b8acd2;font-size:13px;font-weight:600}
#gfx-wrap .gfx-seg button:hover{color:#fff;background:#ffffff10}
#gfx-wrap .gfx-seg button.on{color:#1b1206;background:linear-gradient(180deg,#f6dc95,#d9a94e)}
.gfx-note{margin-top:10px;padding:8px 12px;border-radius:9px;background:#e8c77a14;border:1px solid #e8c77a44;color:#f3d98f;font-size:12.5px;display:none}
.gfx-note.on{display:flex;align-items:center;gap:10px}
#gfx-wrap .gfx-reload{margin-left:auto;height:28px;padding:0 12px;border-radius:8px;font-weight:700;color:#1b1206;background:linear-gradient(180deg,#f6dc95,#d9a94e)}
.gfx-live{margin-top:12px;font:12px monospace;color:#8f84a8}
`;

export function createSettings({ stage = null, ares = null, perf = null, top = 172, right = 112, key = "F10" } = {}) {
  gfxSettings();
  if (!document.getElementById("gfx-css")) { const st = document.createElement("style"); st.id = "gfx-css"; st.textContent = CSS; document.head.appendChild(st); }
  const listeners = [], tabs = [];
  let cur = "gfx";

  function apply() {
    if (ares) {
      ares.set?.({ target: G.target, min: G.min });
      if (G.res === "auto") ares.lock(null); else ares.lock(+G.res);
    }
    perf?.show(!!G.fps);
    globalThis.GFX.personFar = G.personFar; globalThis.GFX.fov = G.fov;
    listeners.forEach((f) => { try { f(G); } catch (e) { console.warn(e); } });
  }
  function set(patch) {
    Object.assign(G, patch);
    if (!("preset" in patch)) {                                         // chỉnh lẻ: còn khớp mức nào thì giữ tên mức, không thì "Tự chỉnh"
      const hit = Object.entries(PRESETS).find(([, P]) => Object.keys(P).every((k) => String(P[k]) === String(G[k])));
      G.preset = hit ? hit[0] : "custom";
    }
    save(); apply(); draw();
  }

  const btn = document.createElement("button");
  btn.id = "gfx-btn"; btn.type = "button"; btn.textContent = "⚙ Cài đặt"; btn.title = `Cài đặt đồ hoạ, phím (${key})`;
  btn.style.top = top + "px"; btn.style.right = right + "px";
  const wrap = document.createElement("div");
  wrap.id = "gfx-wrap";
  document.body.append(btn, wrap);

  const seg = (name, opts, val) => `<div class="gfx-seg">${opts.map(([v, t]) => `<button data-k="${name}" data-v="${v}" class="${String(v) === String(val) ? "on" : ""}">${t}</button>`).join("")}</div>`;
  const row = (title, desc, ctl) => `<div class="gfx-row"><div class="gfx-lab"><b>${title}</b><small>${desc}</small></div>${ctl}</div>`;

  function gfxTab(el) {
    el.innerHTML =
      row("Mức đồ hoạ", "Chọn nhanh cả bộ. Máy card Intel nên để Thấp.", seg("preset", [...(touchFirst() || G.preset === "phone" ? [["phone", "Điện thoại"]] : []), ["low", "Thấp"], ["mid", "Vừa"], ["high", "Cao"], ...(G.preset === "custom" ? [["custom", "Tự chỉnh"]] : [])], G.preset)) +
      row("Độ nét", "Tự động: tự hạ độ phân giải khi FPS thấp. Số % thấp hơn thì nhanh hơn nhưng mờ hơn.",
        seg("res", [["auto", "Tự động"], [1, "100%"], [0.85, "85%"], [0.7, "70%"], [0.55, "55%"]], G.res)) +
      row("Giữ FPS (khi tự động)", "Độ nét tự hạ để giữ quanh mức này.", seg("target", [[30, "30"], [40, "40"], [45, "45"], [60, "60"]], G.target)) +
      row("Khử răng cưa", "Cạnh vật mịn hơn, tốn card đồ hoạ. Đổi xong phải tải lại trang.", seg("aa", [[false, "Tắt"], [true, "Bật"]], G.aa)) +
      row("Người ở xa vẽ bản nhẹ từ", "Người dựng bằng code (dân, nông dân) ở xa hơn mức này bỏ mắt, nút áo, ngón tay.", seg("personFar", [[20, "20 m"], [35, "35 m"], [60, "60 m"]], G.personFar)) +
      row("Góc nhìn nhập vai (FOV)", "Rộng hơn thấy nhiều xung quanh hơn nhưng nhân vật nhỏ hơn, rìa màn hình hơi méo.", seg("fov", [[50, "50°"], [60, "60°"], [70, "70°"], [80, "80°"]], G.fov)) +
      row("Hiện số FPS", "Bảng đo góc phải (giống phím F3). Shift+F3: bảng vật tốn nhất.", seg("fps", [[false, "Ẩn"], [true, "Hiện"]], G.fps)) +
      `<div class="gfx-note${G.aa !== G.aaLive ? " on" : ""}">Khử răng cưa đổi khi tải lại trang (ván vẫn được lưu).<button class="gfx-reload" data-reload>Tải lại</button></div>` +
      `<div class="gfx-live" data-live></div>`;
  }
  tabs.push({ id: "gfx", title: "🖥️ Đồ hoạ", render: gfxTab });

  function draw() {
    if (!wrap.classList.contains("on")) return;
    const T = tabs.find((t) => t.id === cur) ?? tabs[0];
    wrap.innerHTML = `<div class="gfx-dlg" role="dialog" aria-label="Cài đặt"><div class="gfx-top"><h2>Cài đặt</h2><button class="gfx-x" data-close title="Đóng (Esc)" aria-label="Đóng">✕</button></div>
      <div class="gfx-tabs">${tabs.map((t) => `<button class="gfx-tab${t === T ? " on" : ""}" data-tab="${t.id}">${t.title}</button>`).join("")}</div><div class="gfx-body"></div></div>`;
    T.render(wrap.querySelector(".gfx-body"), { set, G });
    live();
  }
  function live() {                                                    // số đo hiện tại dưới thẻ đồ hoạ
    const el = wrap.querySelector("[data-live]"); if (!el) return;
    const s = perf?.stats?.();
    el.textContent = `Độ nét đang vẽ: ${Math.round((ares?.scale ?? 1) * 100)}%` + (s && s.fps ? ` · FPS ${s.fps} · lệnh vẽ ${s.calls.toLocaleString("vi-VN")}` : "");
  }
  setInterval(() => { if (wrap.classList.contains("on")) live(); }, 1000);

  function open(tab) { if (tab) cur = tab; wrap.classList.add("on"); draw(); }
  function close() { wrap.classList.remove("on"); wrap.innerHTML = ""; }
  btn.onclick = (e) => { e.stopPropagation(); btn.blur(); wrap.classList.contains("on") ? close() : open(); };
  wrap.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (e.target === wrap) close(); });
  wrap.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if ("close" in b.dataset) return close();
    if ("reload" in b.dataset) return location.reload();
    if (b.dataset.tab) { cur = b.dataset.tab; return draw(); }
    if (b.dataset.k) {
      const k = b.dataset.k, raw = b.dataset.v;
      if (k === "preset") { if (raw !== "custom") set({ preset: raw, ...PRESETS[raw] }); return; }
      const v = raw === "true" ? true : raw === "false" ? false : raw === "auto" ? "auto" : +raw;
      set({ [k]: v });
    }
  });
  // phím: F10 mở / đóng; lúc bảng mở thì nuốt mọi phím (không lái tướng, không phím tắt RTS) trừ khi thẻ cần (data-keep)
  window.addEventListener("keydown", (e) => {
    const on = wrap.classList.contains("on");
    if (e.code === key && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); on ? close() : open(); return; }
    if (!on) return;
    if (e.code === "Escape" && !wrap.querySelector("[data-capturing]")) { close(); }
    if (!e.target.closest?.("input, textarea")) e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener("keyup", (e) => { if (wrap.classList.contains("on")) e.stopImmediatePropagation(); }, true);

  apply();
  return {
    G, open, close, set,
    get isOpen() { return wrap.classList.contains("on"); },
    addTab(t) { tabs.push(t); draw(); },
    redraw: draw,
    onChange(f) { listeners.push(f); },
  };
}
