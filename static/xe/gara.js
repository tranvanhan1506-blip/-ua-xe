// GARA KHO ĐỒ (map lái xe): mua đồ ở Cửa hàng -> vào Kho (dùng chung mọi xe) -> KÉO thẻ đồ thả vào ô trên xe (hoặc thả lên xe 3D) để lắp
//   7 ô: nóc xe (súng), lốp, giáp, cản trước, động cơ, đặc biệt (phím Q), sau xe; danh mục 140 món: garaitems.js
//   import { getLoadout, statsOf, openGarage } from "./gara.js";
//   getLoadout("tanker") -> { roof: "roof-3", tires: null, ... } (id món) · statsOf(loadout) -> hệ số + súng + món đặc biệt
//   openGarage({ carKey, carName, coins: () => xu, spend: async (n, ghi chú) => ({ ok }), onChange(loadout), onClose() })
//   Kho: nút ⬆ nâng món +1..+5 (levelOf, scaled: chỉ số theo cấp)
//   Chạm (không kéo): chạm thẻ để chọn -> ô hợp sáng lên -> chạm ô để lắp; nút "Lắp" trên thẻ lắp luôn; ✖ trên ô để tháo
import { SLOTS, ITEMS, ITEM } from "./garaitems.js";
export { SLOTS, ITEMS, ITEM };

const K_OWN = "gara-owned", K_LOAD = "gara-loadout", K_LV = "gara-level";
// NÂNG CẤP MÓN +1..+5 (lưu theo món, dùng chung mọi xe): mỗi cấp mạnh thêm - giá nâng = nửa giá món x cấp mới
export const MAXLV = 5;
export const levelOf = (id) => read(K_LV, {})[id] || 0;
export const upCost = (it, lv = levelOf(it.id)) => Math.round(it.price * 0.5 * (lv + 1));
const boost = (k, lv, f = 0.2) => 1 + (k - 1) * (1 + f * lv);          // hệ số dạng 1,15 -> mạnh dần theo cấp
// chỉ số món ở cấp lv
export function scaled(it, lv = levelOf(it.id)) {
  const s = { ...it.st };
  if (!lv) return s;
  for (const k of ["top", "accel", "grip", "range", "ram", "gunDmg"]) if (s[k]) s[k] = boost(s[k], lv);
  if (s.armor) s.armor = Math.max(0.2, 1 - (1 - s.armor) * (1 + 0.15 * lv));
  if (s.gun) s.gun = { ...s.gun, dmg: Math.round(s.gun.dmg * (1 + 0.15 * lv)), rate: +(s.gun.rate * (1 + 0.05 * lv)).toFixed(1), range: Math.round(s.gun.range * (1 + 0.04 * lv)) };
  if (s.special) {
    const p = { ...s.special };
    if (p.cd) p.cd = +(p.cd * (1 - 0.07 * lv)).toFixed(1);
    if (p.dmg) p.dmg = Math.round(p.dmg * (1 + 0.15 * lv));
    if (p.t) p.t = +(p.t * (1 + 0.1 * lv)).toFixed(1);
    if (p.r) p.r = +(p.r * (1 + 0.05 * lv)).toFixed(1);
    if (p.k) p.k = +(p.kind === "magnet" ? p.k + 0.2 * lv : boost(p.k, lv, 0.1)).toFixed(2);
    s.special = p;
  }
  return s;
}
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
// chuyển nâng cấp kiểu cũ (car-upgrades: cấp 0..5 từng bộ phận) sang món tương ứng, không mất xu
(function migrate() {
  const old = read("car-upgrades", null);
  if (!old || localStorage.getItem(K_OWN)) return;
  const own = new Set(), load = {}, map = { gun: "roof", armor: "armor", tires: "tires", fuel: "rear", engine: "engine", blast: "special", bumper: "bumper" };
  for (const [car, lv] of Object.entries(old)) for (const [p, l] of Object.entries(lv)) {
    if (!l || !map[p]) continue;
    const slot = map[p], list = ITEMS.filter((x) => x.slot === slot && !x.soon), it = list[Math.min(list.length - 1, p === "blast" ? l - 1 : l * 4 - 1)];
    own.add(it.id); (load[car] ??= {})[slot] = it.id;
  }
  write(K_OWN, [...own]); write(K_LOAD, load);
})();
export const owned = () => new Set(read(K_OWN, []));
export function getLoadout(carKey) { const l = read(K_LOAD, {})[carKey] || {}; return Object.fromEntries(SLOTS.map((s) => [s.key, ITEM[l[s.key]] ? l[s.key] : null])); }
function setLoadout(carKey, lo) { const all = read(K_LOAD, {}); all[carKey] = lo; write(K_LOAD, all); }

export function statsOf(lo) {
  const S = { top: 1, accel: 1, grip: 1, range: 1, armor: 1, ram: 1, ramSlow: 0.82, gun: null, special: null };
  let gunDmg = 1;
  for (const id of Object.values(lo)) {
    const it = ITEM[id]; if (!it) continue;
    const st = scaled(it);
    for (const k of ["top", "accel", "grip", "range", "armor", "ram"]) if (st[k]) S[k] *= st[k];
    if (st.ramSlow) S.ramSlow = Math.max(S.ramSlow, st.ramSlow);
    if (st.gunDmg) gunDmg *= st.gunDmg;
    if (st.gun) S.gun = { ...st.gun };
    if (st.special && !it.soon) S.special = { ...st.special };
  }
  if (S.gun) S.gun.dmg *= gunDmg;
  S.blast = S.special && S.special.kind === "blast" ? S.special : null;
  return S;
}
// 1 dòng công dụng
export function describe(it, lv) {
  const s = scaled(it, lv), out = [], pct = (k) => `${k > 1 ? "+" : ""}${Math.round((k - 1) * 100)}%`;
  if (s.gun) out.push(`${s.gun.rate} phát/s · ${s.gun.dmg} sát thương · tầm ${s.gun.range} m`);
  if (s.special) { const p = s.special; out.push({ blast: `Q: nổ hất quái ${p.r} m, hồi ${p.cd} s`, shield: `Q: khiên chặn đòn ${p.t} s`, smoke: `Q: khói mù ${p.t} s, quái lạc hướng`, nitro: `Q: tăng tốc x${p.k} trong ${p.t} s`, oil: `Q: dầu loang, quái trượt ngã`, mine: `Q: thả mìn sau xe`, repair: `Q: tự sửa xe 1 mức`, magnet: `Diệt quái được x${p.k} xu` }[p.kind]); }
  if (s.top) out.push(`tốc độ ${pct(s.top)}`);
  if (s.accel) out.push(`tăng tốc ${pct(s.accel)}`);
  if (s.grip) out.push(`bám đường ${pct(s.grip)}`);
  if (s.range) out.push(`đi xa ${pct(s.range)}`);
  if (s.armor) out.push(`đỡ đòn ${Math.round((1 - s.armor) * 100)}%`);
  if (s.ram) out.push(`đâm quái ${pct(s.ram)}`);
  if (s.gunDmg) out.push(`súng mạnh ${pct(s.gunDmg)}`);
  return out.join(" · ") || "Trang trí";
}

let css = false;
function style() {
  if (css) return; css = true;
  const s = document.createElement("style");
  s.textContent = `
.gara { position: fixed; top: 70px; right: 14px; bottom: calc(var(--taskbar-h, 64px) + 14px); width: min(460px, 46vw); z-index: 120; display: flex; flex-direction: column;
  background: rgba(20, 24, 32, .9); color: #f1f3f5; border-radius: 18px; box-shadow: 0 10px 40px rgba(0,0,0,.45); overflow: hidden; user-select: none; }
.gara h2 { margin: 0; padding: 12px 16px 2px; font-size: 21px; display: flex; justify-content: space-between; align-items: center; }
.gara .g-coins { color: #ffd43b; font-size: 17px; }
.gara .g-tabs, .gara .g-filt { display: flex; gap: 6px; padding: 6px 12px; flex-wrap: wrap; }
.gara .g-tabs button, .gara .g-filt button { border: 0; border-radius: 10px; padding: 6px 12px; font-size: 15px; font-weight: 700; background: #343a40; color: #dee2e6; cursor: pointer; }
.gara .g-filt button { padding: 4px 9px; font-size: 18px; }
.gara .g-tabs button.on, .gara .g-filt button.on { background: #1c7ed6; color: #fff; }
.gara .g-msg { min-height: 18px; padding: 0 16px; color: #ffa8a8; font-size: 13px; }
.gara .g-grid { overflow-y: auto; padding: 4px 12px 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-content: start; flex: 1; }
.g-card { background: rgba(255,255,255,.07); border: 2px solid transparent; border-radius: 12px; padding: 7px 9px; cursor: grab; touch-action: none; display: flex; flex-direction: column; gap: 3px; }
.g-card.sel { border-color: #ffd43b; }
.g-card.eq { border-color: #51cf66; }
.g-card .g-top { display: flex; gap: 6px; align-items: center; font-weight: 700; font-size: 14px; line-height: 1.2; }
.g-card .g-ic { font-size: 22px; }
.g-card .g-sw { width: 12px; height: 12px; border-radius: 3px; flex: none; border: 1px solid rgba(255,255,255,.4); }
.g-card .g-d { font-size: 11.5px; color: #a5d8ff; line-height: 1.25; }
.g-card .g-b { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
.g-card .g-b button { border: 0; border-radius: 8px; padding: 4px 9px; font-weight: 700; font-size: 13px; background: #1c7ed6; color: #fff; cursor: pointer; }
.g-card .g-b button:disabled { background: #495057; color: #adb5bd; }
.g-card .g-b small { color: #ced4da; }
.g-card.soon { opacity: .55; }
.g-card .g-lv { color: #ffd43b; }
.g-card .g-b button.g-up { background: #2f9e44; font-size: 12px; padding: 4px 7px; }
.g-card { position: relative; cursor: pointer; }
.g-card.pv { border-color: #74c0fc; box-shadow: 0 0 12px rgba(116,192,252,.6); }
.g-card .g-eye { position: absolute; top: -9px; right: 8px; background: #1c7ed6; color: #fff; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 8px; }
.gara .g-pv { margin: 2px 12px 6px; padding: 8px 10px; border-radius: 12px; background: rgba(28,126,214,.22); border: 1px solid #4dabf7; font-size: 13.5px; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; justify-content: space-between; }
.gara .g-pv small { color: #a5d8ff; }
.gara .g-pv .g-pvb { display: flex; gap: 6px; }
.gara .g-pv button { border: 0; border-radius: 9px; padding: 6px 11px; font-weight: 700; font-size: 14px; cursor: pointer; background: #2f9e44; color: #fff; }
.gara .g-pv button:disabled { background: #495057; color: #adb5bd; }
.gara .g-pv button.g-pv-x { background: #495057; }
.gara .g-pv .g-pv-need { width: 100%; color: #ffa8a8; }
.gara .g-credit { margin: -6px 12px 8px; font-size: 10.5px; color: #868e96; text-align: center; }
.gara .g-done { margin: 0 12px 12px; border: 0; border-radius: 12px; padding: 11px; font-size: 18px; font-weight: 700; background: #f08c00; color: #fff; cursor: pointer; }
.g-slots { position: fixed; left: 14px; bottom: calc(var(--taskbar-h, 64px) + 14px); right: calc(min(460px, 46vw) + 28px); z-index: 120; display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; user-select: none; }
.g-slot { background: rgba(20, 24, 32, .85); color: #f1f3f5; border: 2px dashed #868e96; border-radius: 14px; padding: 6px; min-height: 86px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-size: 12px; position: relative; touch-action: none; }
.g-slot b { font-size: 24px; }
.g-slot .g-sn { color: #adb5bd; font-size: 11px; }
.g-slot .g-in { font-weight: 700; font-size: 12px; color: #fff; line-height: 1.15; }
.g-slot.full { border-style: solid; border-color: #51cf66; cursor: grab; }
.g-slot.ok { border-color: #ffd43b; border-style: solid; box-shadow: 0 0 16px #ffd43b; }
.g-slot.no { opacity: .35; }
.g-slot .g-x { position: absolute; top: 2px; right: 4px; border: 0; background: none; color: #ff8787; font-size: 15px; cursor: pointer; }
.g-ghost { position: fixed; z-index: 200; pointer-events: none; background: #1c7ed6; color: #fff; padding: 6px 10px; border-radius: 10px; font-weight: 700; font-size: 14px; box-shadow: 0 8px 20px rgba(0,0,0,.4); transform: translate(-50%, -120%); }
/* ĐIỆN THOẠI XOAY NGANG (cao ~390 px): bảng cũ chỉ còn ~250 px, tiêu đề + nút chiếm hết -> lưới món cao 0, không thấy gì để chọn.
   Gọn lại: bảng cao gần hết màn (đè lên thanh tác vụ), chữ nhỏ, bỏ dòng ghi công, ô lắp thấp. Thẻ cho vuốt dọc để cuộn danh sách. */
.g-card { touch-action: pan-y; }
@media (max-height: 560px) {
  .gara { top: 6px; bottom: 6px; right: 6px; width: min(430px, 50vw); border-radius: 14px; }
  .gara h2 { padding: 6px 12px 0; font-size: 15px; }
  .gara .g-coins { font-size: 14px; }
  .gara .g-tabs, .gara .g-filt { padding: 3px 8px; gap: 4px; }
  .gara .g-tabs button { padding: 4px 9px; font-size: 13px; }
  .gara .g-filt button { padding: 2px 7px; font-size: 16px; }
  .gara .g-msg { min-height: 0; padding: 0 10px; font-size: 12px; }
  .gara .g-pv { margin: 2px 8px 4px; padding: 5px 8px; font-size: 12px; }
  .gara .g-pv button { padding: 5px 9px; font-size: 13px; }
  .gara .g-grid { padding: 2px 8px 8px; gap: 6px; min-height: 90px; }
  .g-card { padding: 5px 7px; }
  .g-card .g-top { font-size: 12.5px; }
  .g-card .g-ic { font-size: 18px; }
  .g-card .g-d { font-size: 10.5px; }
  .gara .g-credit { display: none; }
  .gara .g-done { margin: 0 8px 8px; padding: 7px; font-size: 15px; border-radius: 10px; }
  .g-slots { left: 6px; bottom: 6px; right: calc(min(430px, 50vw) + 14px); gap: 4px; }
  .g-slot { min-height: 54px; padding: 3px; border-radius: 10px; }
  .g-slot b { font-size: 18px; }
  .g-slot .g-sn { font-size: 9.5px; }
  .g-slot .g-in { font-size: 10px; }
  .g-slot .g-x { font-size: 13px; top: 0; right: 2px; }
}`;
  document.head.append(s);
}
const hex = (n) => "#" + n.toString(16).padStart(6, "0");
const swatch = (it) => it.look.color ?? it.look.rim ?? it.look.pipe ?? it.look.flag ?? (it.look.glow ? it.look.glow : null);

// onPreview(loadout | null, món | null): xem thử 1 món trên xe (chưa mua vẫn xem được) - null = trả về đồ đang lắp
export function openGarage({ carKey, carName = "", coins = () => 0, spend, onChange = () => {}, onPreview = () => {}, onClose = () => {}, dropZone = null } = {}) {
  style();
  const own = owned(), lo = getLoadout(carKey);
  let tab = own.size ? "inv" : "shop", filt = "roof", sel = null, busy = false, pv = null;   // pv: mã món đang xem thử
  const el = document.createElement("div"); el.className = "gara";
  el.innerHTML = `<h2><span>🔧 Gara · ${carName}</span><span class="g-coins"></span></h2>
    <div class="g-tabs"><button data-t="shop">🛒 Cửa hàng</button><button data-t="inv">🎒 Kho đồ</button></div>
    <div class="g-filt">${SLOTS.map((s) => `<button data-f="${s.key}" title="${s.vi}">${s.icon}</button>`).join("")}</div>
    <div class="g-msg"></div><div class="g-pv" hidden></div><div class="g-grid"></div><button type="button" class="g-done">✅ Xong</button><div class="g-credit">Mô hình súng (CC-BY 4.0): pháo - Oneironauticus · súng năng lượng - DailyArt (Sketchfab)</div>`;
  const bar = document.createElement("div"); bar.className = "g-slots";
  document.body.append(el, bar);
  const grid = el.querySelector(".g-grid"), msg = el.querySelector(".g-msg");
  const say = (t) => { msg.textContent = t; };

  function preview(id) {                                             // bấm thẻ: lắp thử lên xe (bấm lại / Bỏ xem: thôi)
    const it = ITEM[id];
    if (!it || it.soon || lo[it.slot] === id) id = null;
    pv = pv === id ? null : id;
    const p = pv && ITEM[pv];
    onPreview(p ? { ...lo, [p.slot]: pv } : null, p || null);
    if (p) say(""); draw();
  }
  function endPreview() { if (pv) { pv = null; onPreview(null, null); } }
  function equip(id) {
    const it = ITEM[id]; if (!it || !own.has(id)) return;
    pv = null;
    lo[it.slot] = id; setLoadout(carKey, lo); sel = null;
    say(`Đã lắp ${it.name} vào ô ${SLOTS.find((s) => s.key === it.slot).vi}`);
    onChange({ ...lo }, it.slot); draw();
  }
  function unequip(slot) { pv = null; lo[slot] = null; setLoadout(carKey, lo); onChange({ ...lo }, slot); draw(); }
  async function buy(it) {
    if (busy || own.has(it.id) || it.soon) return;
    if (coins() < it.price) { say(`Chưa đủ xu: cần ${it.price} 🟡 (diệt quái, trả lời đúng, về đích để có thêm)`); return; }
    busy = true; draw();
    const r = await spend(it.price, "Gara: mua " + it.name);
    busy = false;
    if (r && r.ok) {
      own.add(it.id); write(K_OWN, [...own]);
      if (pv === it.id) { equip(it.id); say(`Đã mua và lắp ${it.name}!`); return; }      // mua từ thanh xem thử: lắp luôn
      say(`Đã mua ${it.name} - sang 🎒 Kho đồ bấm Lắp (hoặc kéo vào ô ${SLOTS.find((s) => s.key === it.slot).icon})`);
    }
    else say("Không mua được, thử lại nhé.");
    draw();
  }
  async function upgrade(it) {                                       // nâng món +1 (trừ xu), xe đang lắp món đó mạnh lên ngay
    const lv = levelOf(it.id); if (busy || lv >= MAXLV || !own.has(it.id)) return;
    const cost = upCost(it, lv);
    if (coins() < cost) { say(`Chưa đủ xu: nâng +${lv + 1} cần ${cost} 🟡`); return; }
    busy = true; draw();
    const r = await spend(cost, `Gara: nâng ${it.name} +${lv + 1}`);
    busy = false;
    if (r && r.ok) { const all = read(K_LV, {}); all[it.id] = lv + 1; write(K_LV, all); say(`${it.name} đã lên +${lv + 1}!`); if (lo[it.slot] === it.id) onChange({ ...lo }, it.slot); }
    else say("Không nâng được, thử lại nhé.");
    draw();
  }
  function card(it) {
    const c = document.createElement("div"), has = own.has(it.id), on = lo[it.slot] === it.id, sw = swatch(it), lv = has ? levelOf(it.id) : 0;
    c.className = "g-card" + (sel === it.id ? " sel" : "") + (on ? " eq" : "") + (it.soon ? " soon" : "") + (pv === it.id ? " pv" : "");
    c.dataset.id = it.id;
    c.title = on ? "Đang lắp" : "Bấm để xem thử trên xe";
    c.innerHTML = `${pv === it.id ? `<span class="g-eye">👁 Đang xem</span>` : ""}<div class="g-top"><span class="g-ic">${it.icon}</span>${sw != null ? `<span class="g-sw" style="background:${hex(sw)}"></span>` : ""}<span>${it.name}${lv ? ` <b class="g-lv">+${lv}</b>` : ""}</span></div>
      <div class="g-d">${describe(it, lv)}</div>
      <div class="g-b">${tab === "shop" ? (it.soon ? `<small>🔜 đợt sau</small>` : has ? `<small>✔ Đã có${lv ? ` +${lv}` : ""}</small>` : `<small>${it.price} 🟡</small><button type="button" class="g-buy" ${busy ? "disabled" : ""}>Mua</button>`)
        : `${on ? `<small>✔ Đang lắp</small>` : `<button type="button" class="g-eq">Lắp</button>`}${lv < MAXLV ? `<button type="button" class="g-up" ${busy ? "disabled" : ""} title="Nâng lên +${lv + 1}">⬆ +${lv + 1} · ${upCost(it, lv)} 🟡</button>` : `<small>⭐ Tối đa</small>`}`}</div>`;
    const bb = c.querySelector(".g-buy"), be = c.querySelector(".g-eq"), bu = c.querySelector(".g-up");
    if (bb) bb.onclick = (e) => { e.stopPropagation(); buy(it); };
    if (be) be.onclick = (e) => { e.stopPropagation(); equip(it.id); };
    if (bu) bu.onclick = (e) => { e.stopPropagation(); upgrade(it); };
    if (has && !on) dragSource(c, () => it.id);
    else if (!on) c.onclick = (e) => { if (!e.target.closest("button")) preview(it.id); };   // chưa có: bấm = xem thử
    return c;
  }
  function draw() {
    el.querySelector(".g-coins").textContent = `🟡 ${coins()}`;
    const pb = el.querySelector(".g-pv"), pi = pv && ITEM[pv];
    pb.hidden = !pi;
    if (pi) {
      const has = own.has(pi.id), lv = has ? levelOf(pi.id) : 0, cur = ITEM[lo[pi.slot]];
      pb.innerHTML = `<div><b>👁 Đang xem thử:</b> ${pi.name}${lv ? ` +${lv}` : ""}<br><small>${describe(pi, lv)}${cur ? ` · thay cho ${cur.name}` : ""}</small></div>
        <div class="g-pvb">${has ? `<button type="button" class="g-pv-eq">Lắp</button>` : `<button type="button" class="g-pv-buy" ${busy ? "disabled" : ""}>Mua ${pi.price} 🟡</button>`}<button type="button" class="g-pv-x">Bỏ xem</button></div>
        ${!has && coins() < pi.price ? `<small class="g-pv-need">Còn thiếu ${pi.price - coins()} 🟡</small>` : ""}`;
      const b1 = pb.querySelector(".g-pv-buy"), b2 = pb.querySelector(".g-pv-eq");
      if (b1) b1.onclick = () => buy(pi);
      if (b2) b2.onclick = () => equip(pi.id);
      pb.querySelector(".g-pv-x").onclick = () => { endPreview(); draw(); };
    }
    el.querySelectorAll(".g-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === tab));
    el.querySelectorAll(".g-filt button").forEach((b) => b.classList.toggle("on", b.dataset.f === filt));
    grid.innerHTML = "";
    const list = ITEMS.filter((it) => it.slot === filt && (tab === "shop" || own.has(it.id)));
    if (!list.length) grid.innerHTML = `<p style="grid-column:1/3;color:#adb5bd">Kho chưa có món ${SLOTS.find((s) => s.key === filt).vi.toLowerCase()} nào - sang 🛒 Cửa hàng mua nhé.</p>`;
    list.forEach((it) => grid.append(card(it)));
    bar.innerHTML = "";
    const selIt = sel && ITEM[sel];
    for (const s of SLOTS) {
      const it = ITEM[lo[s.key]], d = document.createElement("div");
      d.className = "g-slot" + (it ? " full" : "") + (selIt ? (selIt.slot === s.key ? " ok" : " no") : "");
      d.dataset.slot = s.key;
      d.innerHTML = `<b>${s.icon}</b><span class="g-sn">${s.vi}</span>${it ? `<span class="g-in">${it.name}${levelOf(it.id) ? ` +${levelOf(it.id)}` : ""}</span><button type="button" class="g-x" title="Tháo">✖</button>` : `<span class="g-sn">(trống)</span>`}`;
      if (it) { d.querySelector(".g-x").onclick = (e) => { e.stopPropagation(); unequip(s.key); }; dragSource(d, () => lo[s.key], true); }
      d.onclick = () => { if (selIt && selIt.slot === s.key) equip(sel); else { filt = s.key; tab = "inv"; draw(); } };
      bar.append(d);
    }
  }
  // ---- kéo thả: giữ thẻ / ô rồi kéo; thả vào ô hợp (hoặc lên xe 3D) thì lắp, kéo món từ ô ra ngoài thì tháo; không kéo (chỉ chạm) thì chọn ----
  function dragSource(node, idOf, fromSlot = false) {
    node.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const id = idOf(), it = ITEM[id]; if (!it) return;
      const x0 = e.clientX, y0 = e.clientY;
      let ghost = null;
      const mv = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) {
          ghost = document.createElement("div"); ghost.className = "g-ghost"; ghost.textContent = `${it.icon} ${it.name}`; document.body.append(ghost);
          bar.querySelectorAll(".g-slot").forEach((s) => s.classList.add(s.dataset.slot === it.slot ? "ok" : "no"));
        }
        if (ghost) { ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px"; }
      };
      const up = (ev) => {
        removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
        if (ev.type === "pointercancel") { if (ghost) { ghost.remove(); draw(); } return; }   // điện thoại: ngón tay vuốt cuộn danh sách -> không chọn, không lắp
        if (!ghost) { if (!fromSlot) { sel = sel === id ? null : id; preview(id); } return; }   // chạm thẻ: chọn + xem thử
        ghost.remove();
        const t = document.elementFromPoint(ev.clientX, ev.clientY), slot = t && t.closest(".g-slot");
        const onCar = !slot && !(t && t.closest(".gara")) && (!dropZone || dropZone(ev.clientX, ev.clientY));
        if (slot && slot.dataset.slot === it.slot) equip(id);
        else if (slot) { say(`${it.name} chỉ lắp vào ô ${SLOTS.find((s) => s.key === it.slot).icon} ${SLOTS.find((s) => s.key === it.slot).vi}`); draw(); }
        else if (onCar && !fromSlot) equip(id);                    // thả thẳng lên xe
        else if (fromSlot && !onCar) unequip(it.slot);             // kéo món từ ô ra bảng / ra ngoài: tháo
        else draw();
      };
      addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    });
  }
  el.querySelectorAll(".g-tabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.t; draw(); }));
  el.querySelectorAll(".g-filt button").forEach((b) => (b.onclick = () => { filt = b.dataset.f; draw(); }));
  draw();
  const close = () => { endPreview(); el.remove(); bar.remove(); onClose(); };
  el.querySelector(".g-done").onclick = close;
  return { el, bar, close, redraw: draw, equip, buy: (id) => buy(ITEM[id]), preview, get previewing() { return pv; }, get loadout() { return { ...lo }; } };
}
