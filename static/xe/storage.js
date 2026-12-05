// Lưu dữ liệu của người chơi (tiền vàng...). Mọi trang đều đọc / ghi qua file này.
// Hiện lưu trên máy chủ theo tài khoản (API Flask /api/wallet). Sau này đóng gói thành app chạy không cần máy chủ
// thì chỉ cần đổi phần bên trong các hàm dưới đây (ví dụ lưu vào localStorage / IndexedDB), các trang không phải sửa.
//   import { getCoins, addCoins, onCoins } from "static/xe/storage.js";
//   await getCoins()                                  -> số tiền hiện có
//   await addCoins(+1, "Trả lời đúng")                -> { ok: true, coins } | { ok: false, coins } (không đủ tiền)
//   await addCoins(-3, "Gọi cứu hộ", { debt: true })  -> được nợ (số dư âm)
//   onCoins((coins, delta) => ...)                    -> báo mỗi khi số tiền đổi (để cập nhật bảng hiển thị)
//   await getMissionBest()                            -> { "xe|km": số sao cao nhất }
//   await saveMissionRun({ vehicle_key, km, subject, stars, goal_done, answered, correct, red_runs, seconds, coins }) -> { "xe|km": sao } sau khi lưu
//   await getTrips()                                  -> { xe: hành trình đang đi dở } (mỗi xe tối đa 1)
//   await saveTrip(xe, { seed, km, subject, s, ... }, { keepalive }) -> true / false (keepalive: gửi được cả khi đang đóng tab)
//   await deleteTrip(xe)                              -> xoá hành trình của xe (về đích / chặng mới)
//   BẢN CÀI ĐIỆN THOẠI (PWA, 05/12): trang đặt window.XE_OFFLINE = true -> mọi thứ lưu trong máy (localStorage), luật y như máy chủ:
//   ví mới 20 vàng, trừ quá số dư thì từ chối (trừ khi cho nợ), sao = cao nhất mỗi "xe|km|map", mỗi xe 1 hành trình.
const OFFLINE = typeof window !== "undefined" && !!window.XE_OFFLINE;
const L = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const START_COINS = 20, MAPS = ["", "forest", "highway", "country", "dream", "mountain", "coast"];
const localCoins = () => { const c = L.get("xe_coins", null); if (c === null) { L.set("xe_coins", START_COINS); return START_COINS; } return c; };
const listeners = [];
let cached = null;

export function onCoins(fn) { listeners.push(fn); if (cached !== null) fn(cached, 0); }
const emit = (coins, delta) => { cached = coins; listeners.forEach((fn) => fn(coins, delta)); };

export async function getCoins() {
  if (OFFLINE) { const c = localCoins(); emit(c, 0); return c; }
  try {
    const r = await fetch("/api/wallet", { credentials: "same-origin" });
    if (!r.ok) return cached ?? 0;
    const { coins } = await r.json();
    emit(coins, 0);
    return coins;
  } catch { return cached ?? 0; }
}

export async function addCoins(delta, reason, { debt = false } = {}) {
  if (OFFLINE) {
    const bal = localCoins() + delta;
    if (delta < 0 && bal < 0 && !debt) { emit(localCoins(), 0); return { ok: false, coins: localCoins() }; }
    L.set("xe_coins", bal); emit(bal, delta); return { ok: true, coins: bal };
  }
  try {
    const r = await fetch("/api/wallet", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta, reason, debt }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 409) { emit(data.coins ?? cached ?? 0, 0); return { ok: false, coins: data.coins ?? cached }; }
    if (!r.ok) return { ok: false, coins: cached };
    emit(data.coins, delta);
    return { ok: true, coins: data.coins };
  } catch { return { ok: false, coins: cached }; }
}

// ---------- Kết quả chặng nhiệm vụ (sao cao nhất theo xe + quãng đường) ----------
// khoá "xe|km" (Đồng cỏ / ải tận thế) hoặc "xe|km|map" (map khác của chế độ thường)
const bestMap = (list) => Object.fromEntries((list || []).map((r) => [`${r.vehicle_key}|${r.km}${r.map ? "|" + r.map : ""}`, r.stars]));

const localBest = () => bestMap(Object.values(L.get("xe_best", {})));
export async function getMissionBest() {
  if (OFFLINE) return localBest();
  try {
    const r = await fetch("/api/missions", { credentials: "same-origin" });
    return r.ok ? bestMap((await r.json()).best) : {};
  } catch { return {}; }
}

export async function saveMissionRun(run) {
  if (OFFLINE) {
    let map = run.map === "meadow" ? "" : run.map || ""; if (!MAPS.includes(map)) map = "";
    const all = L.get("xe_best", {}), k = `${run.vehicle_key}|${run.km}|${map}`, o = all[k] ?? { vehicle_key: run.vehicle_key, km: run.km, map, stars: 0, runs: 0 };
    o.stars = Math.max(o.stars, run.stars | 0); o.runs++; all[k] = o; L.set("xe_best", all); return localBest();
  }
  try {
    const r = await fetch("/api/missions", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(run),
    });
    return r.ok ? bestMap((await r.json()).best) : null;
  } catch { return null; }
}

// ---------- Hành trình đang đi dở (mỗi xe 1 hành trình; thoát ra hôm sau chọn lại xe đó thì đi tiếp) ----------
export async function getTrips() {
  if (OFFLINE) return L.get("xe_trips", {});
  try {
    const r = await fetch("/api/trips", { credentials: "same-origin" });
    return r.ok ? await r.json() : {};
  } catch { return {}; }
}

export async function saveTrip(key, trip, { keepalive = false } = {}) {
  if (OFFLINE) { const t = L.get("xe_trips", {}); t[key] = trip; L.set("xe_trips", t); return true; }
  try {
    const r = await fetch(`/api/trips/${encodeURIComponent(key)}`, {
      method: "POST", credentials: "same-origin", keepalive,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(trip),
    });
    return r.ok;
  } catch { return false; }
}

export async function deleteTrip(key) {
  if (OFFLINE) { const t = L.get("xe_trips", {}); delete t[key]; L.set("xe_trips", t); return true; }
  try {
    const r = await fetch(`/api/trips/${encodeURIComponent(key)}`, { method: "DELETE", credentials: "same-origin" });
    return r.ok;
  } catch { return false; }
}
