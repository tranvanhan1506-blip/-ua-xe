// MÀN CHỜ TẢI dùng chung (Vương quốc, Hẻm Nanh Heo, Tử Vân Cốc): ảnh nền, tên map, thanh % chạy theo từng chặng tải thật, mẹo chơi đổi dần.
// Dùng lại phần tử <p id="loading"> có sẵn trong trang (để code cũ .textContent / .remove() vẫn chạy được).
//   import { createLoadScreen } from "../lib3d/loadscreen.js";
//   const LS = createLoadScreen({ bg: "static/vq/img/bg_oni.jpg", title: "Vương quốc", tips: [...] });
//   await LS.step(35, "Đang tải cây cối…");   // đặt % đích + dòng chữ, rồi nhường 1 khung hình cho trình duyệt vẽ lại (code dựng cảnh chạy liền một mạch)
//   LS.setBg(url) · LS.done() -> chạy nốt 100% rồi mờ dần, gỡ khỏi trang
// Thanh % tự bò chậm tới gần mức đích kế tiếp lúc 1 chặng lâu (không đứng im như treo máy).
// 2026-11-24: làm lại kiểu "điện ảnh" - tiêu đề vàng đồng nét thanh đậm + gạch hoa văn, mẹo chơi trong khung kính mờ cách xa tiêu đề,
//   thanh tải khung viền mảnh + đốm sáng chạy ở đầu thanh, dòng trạng thái ◆ trên thanh, % căn phải; phủ trên mọi nút nổi (chỉ chừa ⚙ Cài đặt, kiểu kính mờ)
const CSS = `
#loading.ls{position:fixed;inset:0;margin:0;z-index:130;display:block;overflow:hidden;background:#0b0809;color:#eee;font:14px "Segoe UI",system-ui,sans-serif;transition:opacity .6s}
#loading.ls.out{opacity:0;pointer-events:none}
body.ls-on #gfx-btn{z-index:131}
.ls-bg{position:absolute;inset:-2%;background:center 40%/cover no-repeat;transform:scale(1.04);animation:lsZoom 30s ease-out forwards;transition:opacity .6s}
@keyframes lsZoom{to{transform:scale(1.0)}}
.ls-shade{position:absolute;inset:0;background:linear-gradient(180deg,#0b0809aa 0,#0000 16%,#0000 42%,#0b0809d9 74%,#0b0809 100%),radial-gradient(120% 90% at 50% 40%,#0000 55%,#000a 100%)}
.ls-bottom{position:absolute;left:0;right:0;bottom:0;margin:0 auto;padding:0 7vw 6vh;max-width:1180px;text-align:center}
.ls-title{font:700 clamp(36px,4.6vw,72px)/1.05 "Cambria","Palatino Linotype","Book Antiqua",Georgia,serif;letter-spacing:.2em;text-transform:uppercase;
  background:linear-gradient(180deg,#fffaf0 0%,#f4d58a 45%,#c08a3a 70%,#8a5a22 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 1px 0 #2a1608) drop-shadow(0 4px 14px #000c)}
.ls-orn{display:flex;align-items:center;gap:10px;width:min(460px,60vw);margin:16px auto 0;color:#e8c77a}
.ls-orn::before,.ls-orn::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,#e8c77a00,#e8c77acc,#e8c77a00)}
.ls-orn i{width:7px;height:7px;transform:rotate(45deg);background:#e8c77a;box-shadow:0 0 8px #e8c77a}
.ls-tip{display:inline-block;margin:26px 0 34px;max-width:min(760px,86vw);min-height:1.5em;padding:9px 16px;border-radius:8px;
  background:#120c0a8c;border:1px solid #e8c77a33;border-left:3px solid #e8c77a;backdrop-filter:blur(6px);
  color:#f1e8dc;font-size:15.5px;line-height:1.55;text-shadow:0 1px 3px #000;transition:opacity .4s}
.ls-tip b{color:#ffd98a;font-weight:700}
.ls-row{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:9px;text-align:left;color:#d8cdbf;text-shadow:0 1px 3px #000}
.ls-msg{font:500 13.5px "Segoe UI",sans-serif;letter-spacing:.04em}
.ls-msg::before{content:"◆";margin-right:8px;color:#e8c77a;font-size:10px;vertical-align:2px;animation:lsBlink 1.4s ease-in-out infinite}
@keyframes lsBlink{50%{opacity:.35}}
.ls-pct{font:700 20px "Segoe UI",sans-serif;color:#ffe6a8;font-variant-numeric:tabular-nums;min-width:4ch;text-align:right;letter-spacing:.02em}
.ls-frame{padding:3px;border:1px solid #e8c77a66;border-radius:4px;background:#0b080999;box-shadow:0 0 0 1px #0008,0 4px 16px #0008}
.ls-bar{position:relative;height:8px;border-radius:2px;background:#ffffff0f;overflow:hidden}
.ls-fill{position:absolute;inset:0 auto 0 0;width:0;border-radius:2px;background:linear-gradient(90deg,#5a1210,#b8321e 45%,#f07a3a 85%,#ffd28a);box-shadow:0 0 14px #e0502eaa}
.ls-fill::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#fff0,#fff5,#fff0);background-size:30% 100%;background-repeat:no-repeat;animation:lsShine 2.2s linear infinite}
.ls-fill::before{content:"";position:absolute;right:-6px;top:50%;width:22px;height:22px;margin-top:-11px;border-radius:50%;
  background:radial-gradient(circle,#fff 0,#ffe0a0 25%,#ff8a3a66 55%,#ff8a3a00 72%);animation:lsHead 1.1s ease-in-out infinite}
@keyframes lsHead{50%{transform:scale(1.35);opacity:.75}}
@keyframes lsShine{from{background-position:-30% 0}to{background-position:130% 0}}
.ls-err{display:none;margin:0 0 10px;padding:8px 12px;border-radius:6px;background:#3a0b0bdd;border:1px solid #ff6a5a88;color:#ffd0c8;font:12.5px/1.45 Consolas,monospace;text-align:left;white-space:pre-wrap;word-break:break-word;max-height:30vh;overflow:auto;user-select:text}
.ls-wait{margin-left:8px;color:#bfae98;font-size:12px}
`;
export function createLoadScreen({ bg = null, title = "", tips = [], tipEvery = 5 } = {}) {
  if (!document.getElementById("ls-css")) { const st = document.createElement("style"); st.id = "ls-css"; st.textContent = CSS; document.head.appendChild(st); }
  let el = document.getElementById("loading");
  if (!el) { el = document.createElement("p"); el.id = "loading"; document.body.appendChild(el); }
  el.className = "ls"; el.removeAttribute("style");
  el.innerHTML = `<div class="ls-bg"></div><div class="ls-shade"></div><div class="ls-bottom"><div class="ls-title"></div><div class="ls-orn"><i></i></div><div><div class="ls-tip"></div></div>
    <div class="ls-err"></div><div class="ls-row"><span><span class="ls-msg">Đang chuẩn bị…</span><span class="ls-wait"></span></span><span class="ls-pct">0%</span></div><div class="ls-frame"><div class="ls-bar"><div class="ls-fill"></div></div></div></div>`;
  document.body.classList.add("ls-on");
  const $ = (s) => el.querySelector(s), fill = $(".ls-fill"), pct = $(".ls-pct"), msg = $(".ls-msg"), tipEl = $(".ls-tip");
  $(".ls-title").textContent = title;
  let shown = 0, target = 0, cap = 0, alive = true, ti = Math.floor(Math.random() * Math.max(1, tips.length));
  function setBg(url) { if (url) $(".ls-bg").style.backgroundImage = `url("${url}")`; }
  setBg(bg);
  function showTip() { if (!tips.length) return; tipEl.style.opacity = 0; setTimeout(() => { tipEl.innerHTML = "💡 " + tips[ti++ % tips.length]; tipEl.style.opacity = 1; }, 300); }
  showTip(); const tipT = setInterval(showTip, tipEvery * 1000);
  // 2026-11-28 (điện thoại đứng ở 74%): mất card đồ hoạ (WebGL) lúc đang tải -> in chữ đỏ lên màn chờ (lỗi code thì world.js showError đã hiện góc trái);
  //   đồng hồ "đã chờ N s" của chặng hiện tại: số còn chạy = đang tải chậm, số đứng im = trình duyệt bị nghẽn hẳn
  const errEl = $(".ls-err"), waitEl = $(".ls-wait"), errs = [];
  let stepT = performance.now();
  function fail(text) {
    if (!alive) return;
    errs.push(String(text).slice(0, 400)); if (errs.length > 4) errs.shift();
    errEl.style.display = "block"; errEl.textContent = "⚠ Lỗi khi tải (chụp màn hình gửi lại):\n" + errs.join("\n");
  }
  const onLost = () => fail("Card đồ hoạ (WebGL) bị mất - máy hết bộ nhớ đồ hoạ?");
  document.addEventListener("webglcontextlost", onLost, true);
  const waitT = setInterval(() => { const s = Math.round((performance.now() - stepT) / 1000); waitEl.textContent = s >= 4 ? `· đã chờ ${s} s` : ""; }, 1000);
  function draw() {
    if (!alive) return;
    shown += (target - shown) * 0.12;                                   // chạy mượt tới đích
    if (shown >= target - 0.3 && target < cap) target = Math.min(cap, target + 0.04);   // chặng lâu: bò chậm tới gần mức kế
    fill.style.width = shown.toFixed(2) + "%"; pct.textContent = Math.round(shown) + "%";
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  return {
    el, setBg, fail,
    async step(p, text) {
      target = Math.max(target, p); cap = Math.min(99, p + 8);
      if (text) msg.textContent = text;
      stepT = performance.now(); waitEl.textContent = "";
      shown = Math.max(shown, target - 6);                                // đang chặn luồng nên hoạt cảnh không chạy -> nhảy gần tới đích ngay
      fill.style.width = shown.toFixed(2) + "%"; pct.textContent = Math.round(shown) + "%";
      await frame();
    },
    done(text = "Sẵn sàng!") {
      target = cap = 100; msg.textContent = text; clearInterval(waitT); waitEl.textContent = "";
      setTimeout(() => { el.classList.add("out"); setTimeout(() => { alive = false; clearInterval(tipT); clearInterval(waitT); document.removeEventListener("webglcontextlost", onLost, true); el.remove(); document.body.classList.remove("ls-on"); }, 650); }, 350);
    },
  };
}
