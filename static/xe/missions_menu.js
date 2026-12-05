// Bảng chọn nhẹ của map lái xe: hiện ngay khi vào trang (không dựng 3D), chọn xong mới nạp missions.js dựng thế giới ĐÚNG 1 LẦN.
//   Chọn: chế độ (thường / tận thế) -> xe -> quãng đường hoặc ải -> môn học -> Bắt đầu / Tiếp tục hành trình / Gara
//   Truyền lựa chọn cho missions.js qua bộ nhớ trình duyệt (cùng cơ chế "Chơi lại"):
//     localStorage "ms-mode" (chế độ), "ms-ai" (ải gần nhất), "ms-km" (km thường gần nhất), "ms-map" (map thường gần nhất)
//     sessionStorage "ms-pick" { car, dist, subj, map, auto: true = tự bấm Bắt đầu | "gara" = mở gara } · "ms-resume" { car, seed, start } = đi tiếp hành trình
//   "Chơi lại" (ms-pick auto) và "đi tiếp" (ms-resume) bỏ qua bảng chọn, nạp map luôn.
import { APOC_LV, lvIdx, lvOpen, NORMAL_KMS, NORMAL_MAPS, mapIdx, bestKey, tagOf, SUBJ_VI, starStr, makeGoal, goalLabel } from "./missions_data.js";
import { getMissionBest, getTrips, deleteTrip, getCoins } from "./storage.js";

const $ = (id) => document.getElementById(id);
const store = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const sread = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch { return null; } };

// ---- MÀN TẢI (05/12): % thật từ missions.js (window.__msLoad(p, nhãn)), thanh chạy mượt tới mốc, mẹo lái xe đổi mỗi 4 giây ----
const TIPS = [
  "Giữ ↑ để tăng tốc, ↓ để phanh / lùi, Space để dừng hẳn.",
  "Gặp trạm câu hỏi: trả lời đúng 5 câu là dọn đường đi tiếp.",
  "Đèn đỏ thì dừng lại - vượt đèn đỏ bị trừ sao khi về đích.",
  "Sắp hết xăng? Ghé cây xăng ven đường, bấm ⛽ Đổ xăng.",
  "Xe hỏng nặng thì gọi 📞 cứu hộ, hoặc ghé trạm sửa xe.",
  "Bấm C để đổi góc nhìn: sau xe hoặc ngồi trong xe có gương.",
  "Về đích nhanh, ít va chạm, trả lời đúng nhiều - được 3 sao.",
  "Tiền vàng dùng để nâng cấp xe trong 🛠️ Gara.",
];
let loadShown = 0, loadTarget = 0, loadRaf = 0, tipT = 0;
function showLoad(title) {
  const el = $("ms-load"); if (!el.hidden) return;
  el.hidden = false; document.body.classList.add("ms-loading");
  $("ms-load-map").textContent = title;
  syncHero();
  const k = sread("ms-resume")?.car ?? sread("ms-pick")?.car, kb = k && document.querySelector(`.ms-car-btn[data-key="${k}"] .ms-car-svg`);   // chơi lại / đi tiếp: chưa có xe đang chọn
  $("ms-load-car").innerHTML = $("ms-hero-car").innerHTML || (kb ? kb.outerHTML : "");
  let ti = Math.floor(Math.random() * TIPS.length); const tip = () => { $("ms-load-tip").textContent = "💡 " + TIPS[ti++ % TIPS.length]; }; tip(); tipT = setInterval(tip, 4000);
  const tick = () => { loadShown += (loadTarget - loadShown) * 0.2 + (loadTarget >= 100 ? 4 : 0.05); loadShown = Math.min(loadShown, loadTarget);
    $("ms-load-fill").style.width = loadShown + "%"; $("ms-load-pct").textContent = Math.floor(loadShown) + "%";
    if (loadTarget >= 100 && loadShown > 99.5) { hideLoad(); return; } loadRaf = requestAnimationFrame(tick); };
  loadRaf = requestAnimationFrame(tick);
}
function hideLoad() { if ($("ms-load").hidden || $("ms-load").classList.contains("out")) return; cancelAnimationFrame(loadRaf); clearInterval(tipT); const el = $("ms-load"); el.classList.add("out"); document.body.classList.remove("ms-loading");
  setTimeout(() => { el.hidden = true; el.classList.remove("out"); }, 450); }
window.__msLoad = (p, label) => { loadTarget = Math.max(loadTarget, Math.min(100, p)); if (label) $("ms-load-step").textContent = label;
  if (p >= 100) { $("ms-load-fill").style.width = "100%"; $("ms-load-pct").textContent = "100%"; setTimeout(hideLoad, 150); } };   // xong: tắt ngay, không chờ thanh chạy mượt
// HUD / thanh web ẩn khi bảng chọn đang mở (missions.js cũng ẩn / hiện bảng) · cột trái luôn theo xe đang chọn
const syncMenu = () => document.body.classList.toggle("ms-menu-open", !$("ms-start").hidden);
new MutationObserver(syncMenu).observe($("ms-start"), { attributes: true, attributeFilter: ["hidden"] });
function syncHero() {
  const cb = document.querySelector(".ms-car-btn.on"); if (!cb) return;
  if ($("ms-hero-car").dataset.key !== cb.dataset.key) {
    const art = cb.querySelector(".ms-car-svg"); $("ms-hero-car").innerHTML = art ? art.outerHTML : ""; $("ms-hero-car").dataset.key = cb.dataset.key;
    $("ms-hero-car").classList.remove("drive"); void $("ms-hero-car").offsetWidth; $("ms-hero-car").classList.add("drive");
  }
  $("ms-hero-name").textContent = cb.dataset.vi;
  $("ms-hero-tag").textContent = cb.querySelector(".ms-tag")?.textContent ?? "";
  const b = cb.querySelector(".ms-best")?.textContent; $("ms-hero-best").textContent = b || "Chưa có sao"; $("ms-hero-best").classList.toggle("gold", !!b);
}
new MutationObserver(syncHero).observe($("ms-cars"), { attributes: true, subtree: true, attributeFilter: ["class"] });

let launched = false;
function launch(text = "⏳ Đang dựng bản đồ...") {
  if (launched) return;
  launched = true;
  const mp = read("ms-mode") === "apoc" ? null : NORMAL_MAPS[mapIdx(sread("ms-pick")?.map ?? read("ms-map"))];
  showLoad(mp ? `${mp.icon} ${mp.vi}` : "☢️ Tận thế");
  window.__msLoad(4, "Tải mã trò chơi");
  const el = $("ms-start");
  el.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  $("ms-start-go").textContent = text;
  $("ms-hint").textContent = "Đang dựng bản đồ...";
  import("./missions.js").catch((e) => { console.error(e); $("ms-hint").textContent = "Lỗi tải bản đồ - tải lại trang (F5) nhé"; $("ms-load-step").textContent = "⚠️ Lỗi tải bản đồ - tải lại trang (F5) nhé"; });
}

const saved = sread("ms-pick");
if (sread("ms-resume") || (saved && saved.auto)) launch();          // chơi lại / đi tiếp: vào map luôn
else showMenu(saved);

function showMenu(saved) {
  const startEl = $("ms-start"), VEHICLES = JSON.parse($("vehicles-data").textContent);
  let mode = read("ms-mode") === "apoc" ? "apoc" : "normal";
  const defDist = (m) => (m === "apoc" ? (lvIdx(+read("ms-ai")) >= 0 ? +read("ms-ai") : APOC_LV[0].km) : NORMAL_KMS.includes(+read("ms-km")) ? +read("ms-km") : 20);
  const pick = { car: "tanker", dist: defDist(mode), subj: "mix", map: NORMAL_MAPS[mapIdx(read("ms-map"))].key, ...(saved ? { car: saved.car, dist: saved.dist, subj: saved.subj, map: NORMAL_MAPS[mapIdx(saved.map)].key } : {}) };
  if (!VEHICLES.some((v) => v.key === pick.car)) pick.car = "tanker";
  let best = {}, trips = {};
  const apoc = () => mode === "apoc";
  $("ms-hint").textContent = "Chọn chế độ, xe, chặng rồi bấm 🚦 Bắt đầu";

  function fixDist() {
    if (apoc() ? lvIdx(pick.dist) < 0 || !lvOpen(lvIdx(pick.dist), best) : !NORMAL_KMS.includes(pick.dist)) pick.dist = apoc() ? APOC_LV[0].km : 20;
  }
  function buildDist() {                                              // hàng "Quãng đường" (thường) / "Ải tận thế" (tận thế)
    const row = $("ms-dist");
    row.previousElementSibling.textContent = apoc() ? "Ải tận thế (qua ải trước mở ải sau)" : "Quãng đường";
    $("ms-map").hidden = $("ms-map-h").hidden = apoc();                 // map riêng: chỉ chế độ thường (tận thế: mỗi ải 1 bản đồ)
    row.innerHTML = apoc()
      ? APOC_LV.map((l, i) => `<button type="button" data-v="${l.km}">${l.icon} Ải ${i + 1}: ${l.vi}<small> · ${l.km} km</small></button>`).join("")
      : NORMAL_KMS.map((k) => `<button type="button" data-v="${k}">${k} km</button>`).join("");
    row.querySelectorAll("button").forEach((b) => { b.onclick = () => {
      const km = +b.dataset.v;
      if (apoc() && !lvOpen(lvIdx(km), best)) { $("ms-start-sum").textContent = "🔒 Về đích ải trước để mở khoá ải này nhé!"; return; }
      pick.dist = km; draw();
    }; });
  }
  const keyOf = (car) => bestKey(car, pick.dist, apoc() ? "" : pick.map);
  function draw() {
    document.body.classList.toggle("apoc", apoc());
    fixDist();
    $("ms-map").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === pick.map));
    startEl.querySelectorAll("#ms-mode button").forEach((b) => b.classList.toggle("on", b.dataset.v === mode));
    startEl.querySelectorAll(".ms-car-btn").forEach((b) => {
      const n = best[keyOf(b.dataset.key)];
      b.querySelector(".ms-best").textContent = n === undefined ? "" : starStr(n);
      b.classList.toggle("on", b.dataset.key === pick.car);
      let el = b.querySelector(".ms-tripc");
      if (!el) { el = document.createElement("small"); el.className = "ms-tripc"; b.append(el); }
      const t = trips[b.dataset.key];
      el.textContent = t ? `▶ Đang đi: km ${(t.s / 1000).toFixed(1)}/${t.km}` : "";
    });
    $("ms-dist").querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", +b.dataset.v === pick.dist);
      if (apoc()) { const open = lvOpen(lvIdx(+b.dataset.v), best); b.classList.toggle("locked", !open); b.firstChild.textContent = (open ? "" : "🔒 ") + b.firstChild.textContent.replace(/^🔒 /, ""); }
    });
    startEl.querySelectorAll("#ms-subj button").forEach((b) => b.classList.toggle("on", b.dataset.v === pick.subj));
    const tr = trips[pick.car];
    $("ms-start-resume").hidden = !tr;
    $("ms-start-resume").textContent = tr ? `▶ Tiếp tục hành trình (km ${(tr.s / 1000).toFixed(1)}/${tr.km} · ${SUBJ_VI[tr.subject]})` : "";
    $("ms-start-go").textContent = tr ? "🆕 Chặng mới" : "🚦 Bắt đầu";
    syncHero();
    const it = VEHICLES.find((x) => x.key === pick.car), lvI = apoc() ? lvIdx(pick.dist) : -1, rec = best[keyOf(pick.car)], mp = NORMAL_MAPS[mapIdx(pick.map)];
    $("ms-start-sum").textContent = `${it ? it.vi : ""} · ${lvI >= 0 ? `${APOC_LV[lvI].icon} Ải ${lvI + 1} ${APOC_LV[lvI].vi} · ` : `${mp.icon} ${mp.vi} · `}${pick.dist} km · ${SUBJ_VI[pick.subj]} · về đích +${pick.dist} 🟡 · 🎯 ${goalLabel(makeGoal(pick.car, pick.dist, apoc()))}${rec !== undefined ? ` · kỷ lục ${starStr(rec)}` : ""}`;
  }

  startEl.querySelectorAll("#ms-mode button").forEach((b) => { b.onclick = () => {
    if (b.dataset.v === mode) return;
    mode = b.dataset.v; pick.dist = defDist(mode); buildDist(); draw();       // đổi chế độ ngay trong bảng, không tải lại trang
  }; });
  startEl.querySelectorAll(".ms-car-btn").forEach((b) => {
    b.querySelector(".ms-tag").textContent = tagOf(b.dataset.key);
    b.onclick = () => { pick.car = b.dataset.key; draw(); };                 // chỉ đổi khung chọn (xe 3D dựng 1 lần lúc vào map)
  });
  startEl.querySelectorAll("#ms-subj button").forEach((b) => { b.onclick = () => { pick.subj = b.dataset.v; draw(); }; });
  $("ms-map").innerHTML = NORMAL_MAPS.map((m) => `<button type="button" data-v="${m.key}">${m.icon} ${m.vi}</button>`).join("");
  $("ms-map").querySelectorAll("button").forEach((b) => { b.onclick = () => { pick.map = b.dataset.v; draw(); }; });
  const remember = (auto) => {
    store("ms-mode", mode);
    if (!apoc()) store("ms-map", pick.map);
    store(apoc() ? "ms-ai" : "ms-km", pick.dist);
    try { sessionStorage.setItem("ms-pick", JSON.stringify({ ...pick, auto })); } catch {}
  };
  $("ms-start-go").onclick = async (e) => {
    e.currentTarget.blur();
    if (trips[pick.car]) {                                                   // xe đang đi dở: chạy chặng mới thì bỏ hành trình cũ
      const { askBox } = await import("./confirm_box.js");
      if (!(await askBox({ icon: "🛣️", title: "Bỏ hành trình đang đi dở?", text: "Xe này đang đi dở một chặng. Chạy chặng mới thì hành trình cũ sẽ mất.", ok: "Chạy chặng mới", cancel: "Giữ lại", danger: true }))) return;
      await deleteTrip(pick.car); delete trips[pick.car];
    }
    remember(true); launch();
  };
  $("ms-start-resume").onclick = (e) => {
    e.currentTarget.blur();
    const tr = trips[pick.car];
    if (!tr) return;
    store("ms-mode", lvIdx(tr.km) >= 0 ? "apoc" : "normal");               // hành trình tận thế / thường: vào đúng chế độ
    try { sessionStorage.setItem("ms-resume", JSON.stringify({ car: pick.car, seed: tr.seed, start: tr.start || "meadow" })); } catch {}
    launch("⏳ Đang dựng lại con đường cũ...");
  };
  $("ms-start-gara").onclick = (e) => { e.currentTarget.blur(); remember("gara"); launch("⏳ Đang mở gara..."); };

  buildDist(); draw();
  getCoins().then((c) => { $("ms-menu-coins").querySelector("b").textContent = c; });
  getMissionBest().then((b) => { best = b || {}; draw(); });
  getTrips().then((t) => { trips = t || {}; draw(); });
}
