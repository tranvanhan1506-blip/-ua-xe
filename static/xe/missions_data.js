// Dữ liệu dùng chung của map lái xe: bảng chọn nhẹ (missions_menu.js) và map 3D (missions.js) cùng đọc
import { SUBJECTS } from "./quiz.js";

// 5 ẢI TẬN THẾ từ dễ tới khó (km riêng, không trùng 10 / 20 / 50 của chế độ thường -> kỷ lục sao theo ải, qua ải trước mới mở ải sau)
//   seed / start: bản đồ riêng cố định của ải + vùng xuất phát hợp tên ải
//   hp / dmg: hệ số máu / sát thương quái (tăng thêm dần về cuối chặng) · elite: tỉ lệ tinh anh · every: khoảng cách giữa 2 bầy (m) · boss: máu trùm · coin: hệ số xu hạ quái
export const APOC_LV = [
  { km: 5, seed: 1105, start: "country", vi: "Ngoại ô", icon: "🏚️", hp: 1.5, dmg: 0.8, elite: 0.05, every: [340, 520], boss: 1500, coin: 1 },
  { km: 8, seed: 2208, start: "ruins", vi: "Thị trấn hoang", icon: "🏙️", hp: 2.5, dmg: 1, elite: 0.08, every: [300, 460], boss: 2500, coin: 1.2 },
  { km: 12, seed: 3312, start: "forest", vi: "Rừng chết", icon: "🌲", hp: 3.5, dmg: 1.2, elite: 0.1, every: [260, 420], boss: 3500, coin: 1.4 },
  { km: 16, seed: 4416, start: "canyon", vi: "Vùng đỏ", icon: "🔥", hp: 5, dmg: 1.45, elite: 0.14, every: [220, 360], boss: 5000, coin: 1.7 },
  { km: 24, seed: 5524, start: "dead", vi: "Tâm thảm hoạ", icon: "☢️", hp: 7, dmg: 1.7, elite: 0.18, every: [190, 320], boss: 7000, coin: 2 },
];
export const lvIdx = (km) => APOC_LV.findIndex((l) => l.km === km);
export const NORMAL_KMS = [10, 20, 50];
// MAP CHẾ ĐỘ THƯỜNG: mỗi map 1 con đường cố định (seed) + vùng xuất phát riêng; chọn tự do, không khoá
//   key khớp MISSION_MAPS trong app.py (Đồng cỏ lưu "" để kỷ lục cũ tính là Đồng cỏ)
export const NORMAL_MAPS = [
  { key: "meadow", vi: "Đồng cỏ", icon: "🌾", seed: 1201, start: "meadow" },
  { key: "forest", vi: "Rừng thông", icon: "🌲", seed: 2302, start: "forest" },
  { key: "highway", vi: "Đường lớn", icon: "🛣️", seed: 3403, start: "highway" },
  { key: "country", vi: "Đường quê", icon: "🏡", seed: 4504, start: "country" },
  { key: "dream", vi: "Thung lũng tím", icon: "💜", seed: 5605, start: "dream" },
  { key: "mountain", vi: "Đèo núi", icon: "⛰️", seed: 6706, start: "mountain" },
  { key: "coast", vi: "Ven biển", icon: "🌊", seed: 7807, start: "coast" },
];
export const mapIdx = (key) => Math.max(0, NORMAL_MAPS.findIndex((m) => m.key === key));
// khoá kỷ lục sao: "xe|km" (Đồng cỏ, ải tận thế) hoặc "xe|km|map" - khớp bestMap trong storage.js
export const bestKey = (car, km, map) => `${car}|${km}${map && map !== "meadow" ? "|" + map : ""}`;

// thử nghiệm: mở trang với ?moai=1 -> mở khoá mọi ải (máy nhớ), ?moai=0 -> khoá lại như cũ (không ghi kỷ lục giả)
export const LV_ALL = (() => { try { const q = new URLSearchParams(location.search).get("moai"); if (q !== null) localStorage.setItem("ms-moai", q === "1" ? "1" : "0"); return localStorage.getItem("ms-moai") === "1"; } catch { return false; } })();
// ải i mở khi: ải đầu, hoặc đã về đích ải trước (>= 1 sao) với xe nào cũng được
export const lvOpen = (i, best) => LV_ALL || i <= 0 || Object.entries(best || {}).some(([k, n]) => k.endsWith("|" + APOC_LV[i - 1].km) && n >= 1);

// Xe chở khách: bus đón khách ở trạm, grab nhận cuốc
export const RIDE = { bus: { mode: "bus", cap: 30 }, artbus: { mode: "bus", cap: 50 }, ev: { mode: "grab", cap: 4 }, vf3: { mode: "grab", cap: 4 }, luxury: { mode: "grab", cap: 4 }, supercar: { mode: "grab", cap: 4 }, scooter: { mode: "grab", cap: 1 }, rx7: { mode: "grab", cap: 1 } };   // rx7: xe thể thao 2 chỗ
export const tagOf = (key) => RIDE[key] ? (RIDE[key].mode === "bus" ? "🚌 Chở khách" : "🚕 Grab") : ["fire", "ambulance", "police"].includes(key) ? "🚨 Khẩn cấp" : "🚚 Chở hàng";
export const SUBJ_VI = { mix: "Trộn cả 3 môn", ...SUBJECTS };
export const starStr = (n) => "⭐".repeat(n) + "☆".repeat(3 - n);

// ---------- Nhiệm vụ riêng của từng xe (tính theo xe chọn lúc bắt đầu; số lượng tăng theo quãng đường) ----------
//   bus: chở đủ N khách tới nơi · grab: hoàn thành N chuyến · cargo: về đích mà xe không hư quá "móp nhẹ" (mức 2)
//   rush (cứu hỏa, cứu thương, công an): về đích trong 1,5 phút / km (không tính lúc trả lời câu hỏi, khách lên xuống, cứu hộ)
//   apoc (tận thế): hạ quái + cứu người sống sót
export const goalKind = (key, apoc) => apoc ? "apoc" : RIDE[key] ? RIDE[key].mode : ["fire", "ambulance", "police"].includes(key) ? "rush" : "cargo";
export function makeGoal(key, km, apoc) {
  const kind = goalKind(key, apoc);
  if (kind === "apoc") return { kind, need: 0, have: 0, limit: 0, time: 0, done: false, kills: 0, killNeed: km * 2, rescued: 0, rescueNeed: Math.max(2, Math.round(km / 4)), camps: 0, crates: 0 };
  return { kind, need: kind === "bus" ? Math.round(km * 0.75) : kind === "grab" ? Math.max(2, Math.round(km / 7)) : 0, have: 0, limit: kind === "rush" ? km * 90 : 0, time: 0, done: false };
}
export const goalLabel = (g) => g.kind === "apoc" ? `Hạ ${g.killNeed} quái và cứu ${g.rescueNeed} người sống sót` : ({ bus: `Chở ${g.need} khách tới nơi`, grab: `Hoàn thành ${g.need} chuyến Grab`, rush: `Về đích trong ${g.limit / 60} phút`, cargo: "Chở hàng về đích, xe không hư nặng" })[g.kind];
