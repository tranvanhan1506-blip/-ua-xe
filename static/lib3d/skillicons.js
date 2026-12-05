// ICON CHIÊU vẽ bằng SVG (thay emoji): mỗi icon 1-2 nét chính, nhìn dáng là đoán được kiểu chiêu khi thu nhỏ trên ô 40-54 px.
//   import { skillIcon, SHAPES, skillInfo } from "../../lib3d/skillicons.js";
//   skillIcon("dash", "#8fb4ff", { ult: true })  -> chuỗi <svg> (đặt vào innerHTML) · ult: thêm vòng ấn ký hào quang (tuyệt chiêu)
//   skillInfo("oni", "3") -> { shape, short, kind } : tên ngắn trên ô + kiểu chiêu (hiện khi rê chuột)
// Dáng (SHAPES): dash lao/chém thẳng · flash thiểm trảm xuyên nhật thực · slam giáng xuống + sóng chấn · butterfly bướm bay theo hướng
//   vortex lốc xoáy (bướm) · mask mặt quỷ + trăng · spikes gai mọc từ đất · lotus xoay chém cánh sen · step lướt (bóng + vệt gió) · bloodmoon trăng máu toả vùng
//   dodge né (mũi tên vòng) · strike đòn thường (lưỡi chéo)
const W = (c, a) => { const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return `rgba(${r},${g},${b},${a})`; };
const LITE = "#fff6e6";
// mỗi hàm nhận màu tướng c -> phần thân SVG (khung 48 x 48)
const DRAW = {
  // vệt chém cong + mũi phóng chéo lên phải + 2 vệt tốc độ: chiêu ĐƯỜNG THẲNG, lao tới
  dash: (c) => `<path d="M8 40 Q 14 18 38 10" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
    <path d="M8 40 Q 16 22 38 10" fill="none" stroke="${LITE}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M30 8 L42 6 L39 18" fill="none" stroke="${LITE}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M6 30 L14 26 M10 44 L18 39" stroke="${W(c, .7)}" stroke-width="2" stroke-linecap="round"/>`,
  // đĩa nhật thực (viền sáng) + 1 nhát chém thẳng xuyên qua: THIỂM TRẢM, đường thẳng cực nhanh
  flash: (c) => `<circle cx="24" cy="24" r="12" fill="#0a0612" stroke="${c}" stroke-width="3"/>
    <circle cx="24" cy="24" r="15" fill="none" stroke="${W(c, .35)}" stroke-width="2"/>
    <path d="M5 43 L43 5" stroke="${LITE}" stroke-width="3.2" stroke-linecap="round"/><path d="M9 43 L43 9" stroke="${W(c, .8)}" stroke-width="1.5" stroke-linecap="round"/>`,
  // kiếm cắm thẳng xuống + 2 vòng chấn động dẹt: GIÁNG XUỐNG, vùng tròn quanh chỗ đáp
  slam: (c) => `<ellipse cx="24" cy="39" rx="19" ry="5" fill="none" stroke="${W(c, .5)}" stroke-width="2"/>
    <ellipse cx="24" cy="39" rx="11" ry="3" fill="none" stroke="${c}" stroke-width="2.5"/>
    <path d="M24 4 L28 10 L26 34 L24 40 L22 34 L20 10 Z" fill="${LITE}" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M16 11 L32 11" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/>`,
  // 1 con bướm to + vệt bay chéo: BƯỚM bay theo hướng
  butterfly: (c) => `<path d="M6 42 Q 12 36 18 32" fill="none" stroke="${W(c, .6)}" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/>
    <path d="M28 22 C 22 6, 6 10, 16 24 C 8 30, 18 36, 28 24 Z" fill="${c}"/><path d="M28 22 C 34 6, 46 12, 38 24 C 46 32, 34 36, 28 24 Z" fill="${W(c, .8)}"/>
    <path d="M28 14 L28 32" stroke="${LITE}" stroke-width="2" stroke-linecap="round"/>`,
  // xoáy ốc + 2 bướm nhỏ quanh: LỐC XOÁY vùng quanh người
  vortex: (c) => `<path d="M24 24 m0 0 a3 3 0 1 1 3 3 a7 7 0 1 1 -8 -8 a11 11 0 1 1 13 14 a15 15 0 0 1 -17 -2" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>
    <path d="M38 8 c-3 -4 -7 0 -3 3 c-3 2 0 5 3 2 c3 3 6 -1 3 -2 c4 -3 0 -7 -3 -3z" fill="${LITE}"/>
    <path d="M9 37 c-2 -3 -5 0 -2 2 c-2 2 0 4 2 2 c2 2 4 -1 2 -2 c3 -2 0 -5 -2 -2z" fill="${W(c, .9)}"/>`,
  // trăng khuyết sau + mặt nạ quỷ có sừng: QUỶ DIỆN (tuyệt chiêu biến thân)
  mask: (c) => `<path d="M34 6 A 18 18 0 1 0 42 34 A 14 14 0 1 1 34 6 Z" fill="${W(c, .45)}"/>
    <path d="M14 14 L10 4 L19 11 M34 14 L38 4 L29 11" fill="none" stroke="${LITE}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M12 16 Q 24 9 36 16 L34 31 Q 24 42 14 31 Z" fill="#14080c" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M16 22 L21 24 M32 22 L27 24" stroke="#ff5a4a" stroke-width="2.6" stroke-linecap="round"/><path d="M19 32 L22 29 L24 32 L26 29 L29 32" fill="none" stroke="${LITE}" stroke-width="1.6"/>`,
  // hàng gai nhọn mọc lên từ vạch đất: GAI TRẬN, đường gai trước mặt
  spikes: (c) => `<path d="M4 40 L44 40" stroke="${W(c, .6)}" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M6 40 L11 22 L15 40 Z M15 40 L22 8 L28 40 Z M28 40 L34 18 L39 40 Z" fill="${c}" stroke="${LITE}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M22 12 L22 34" stroke="${LITE}" stroke-width="1.3" opacity=".8"/>`,
  // vòng 5 cánh sen xoay quanh tâm + mũi xoay: XOAY CHÉM quanh người
  lotus: (c) => [0, 72, 144, 216, 288].map((a) => `<path d="M24 24 Q 30 12 24 4 Q 18 12 24 24 Z" fill="${W(c, .85)}" stroke="${LITE}" stroke-width=".8" transform="rotate(${a} 24 24)"/>`).join("")
    + `<path d="M40 30 A 17 17 0 0 1 14 40" fill="none" stroke="${LITE}" stroke-width="2.2" stroke-linecap="round"/><path d="M14 40 L13 34 M14 40 L19 41" stroke="${LITE}" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="24" r="3.5" fill="${LITE}"/>`,
  // 2 bóng người mờ dần + người sáng + vệt gió ngang: LƯỚT / cơ động
  step: (c) => `<path d="M2 30 L14 30 M4 36 L12 36 M2 24 L10 24" stroke="${W(c, .7)}" stroke-width="2" stroke-linecap="round"/>
    ${[[14, .3], [22, .55]].map(([x, a]) => `<g transform="translate(${x} 0)" opacity="${a}"><circle cx="10" cy="11" r="3.5" fill="${c}"/><path d="M10 15 L8 27 L3 37 M8 27 L14 36 M9 19 L15 22 M9 19 L3 22" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/></g>`).join("")}
    <g transform="translate(30 0)"><circle cx="10" cy="11" r="3.5" fill="${LITE}"/><path d="M10 15 L8 27 L3 37 M8 27 L14 36 M9 19 L16 21 M9 19 L3 23" stroke="${LITE}" stroke-width="3" fill="none" stroke-linecap="round"/></g>`,
  // trăng tròn đỏ máu + tia toả + vòng vùng: TRĂNG MÁU, vùng lớn quanh người (hút máu)
  bloodmoon: (c) => `<circle cx="24" cy="24" r="20" fill="none" stroke="${W(c, .35)}" stroke-width="2" stroke-dasharray="4 3"/>
    ${Array.from({ length: 8 }, (_, i) => `<path d="M24 6 L24 10" stroke="${W(c, .8)}" stroke-width="2.4" stroke-linecap="round" transform="rotate(${i * 45} 24 24)"/>`).join("")}
    <circle cx="24" cy="24" r="10" fill="#b0182a" stroke="${LITE}" stroke-width="1.5"/><path d="M20 30 q2 4 0 7 M28 31 q1 3 -1 5" stroke="#b0182a" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  dodge: (c) => `<path d="M10 34 A 14 14 0 1 1 34 36" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/><path d="M34 36 L28 36 M34 36 L35 30" stroke="${LITE}" stroke-width="3" stroke-linecap="round"/>`,
  strike: (c) => `<path d="M10 38 L36 12" stroke="${LITE}" stroke-width="4" stroke-linecap="round"/><path d="M8 40 L14 34 M31 9 L39 17" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/>`,
  // 2026-11-24 chiêu mới Arissa / Jenifer
  roll: (c) => `<circle cx="22" cy="26" r="11" fill="none" stroke="${c}" stroke-width="4" stroke-dasharray="52 18" stroke-linecap="round"/><path d="M33 24 L42 24 M31 30 L40 33" stroke="${W(c, .6)}" stroke-width="2.5" stroke-linecap="round"/><circle cx="8" cy="40" r="3" fill="${W(c, .5)}"/><circle cx="16" cy="42" r="2.5" fill="${W(c, .5)}"/><circle cx="24" cy="42" r="2" fill="${W(c, .5)}"/>`,
  dragon: (c) => `<path d="M4 34 Q 12 22 20 30 T 34 22 Q 40 18 44 12" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/><path d="M44 12 L36 12 M44 12 L42 20" stroke="${LITE}" stroke-width="3" stroke-linecap="round"/><circle cx="40" cy="14" r="1.6" fill="${LITE}"/><path d="M10 30 l-3 -5 M18 28 l-1 -6 M26 28 l1 -6" stroke="${W(c, .6)}" stroke-width="2" stroke-linecap="round"/>`,
  swords: (c) => [8, 18, 28, 38].map((x, i) => `<path d="M${x} ${4 + (i % 2) * 6} L${x} ${30 + (i % 2) * 6}" stroke="${LITE}" stroke-width="2.5" stroke-linecap="round"/><path d="M${x - 3} ${8 + (i % 2) * 6} L${x + 3} ${8 + (i % 2) * 6}" stroke="${c}" stroke-width="2.5"/>`).join("") + `<ellipse cx="24" cy="42" rx="18" ry="3.5" fill="none" stroke="${W(c, .6)}" stroke-width="2"/>`,
  dive: (c) => `<path d="M12 6 Q 30 10 26 36" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/><path d="M26 36 L20 30 M26 36 L32 31" stroke="${LITE}" stroke-width="3" stroke-linecap="round"/><ellipse cx="26" cy="41" rx="18" ry="4.5" fill="none" stroke="${W(c, .55)}" stroke-width="2.5"/><path d="M8 40 L4 34 M44 40 L46 33" stroke="${W(c, .5)}" stroke-width="2" stroke-linecap="round"/>`,
  petals: (c) => [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M24 6 Q 28 10 24 15 Q 20 10 24 6 Z" fill="${W(c, .85)}" transform="rotate(${a} 24 24)"/>`).join("") + `<circle cx="24" cy="24" r="6" fill="none" stroke="${LITE}" stroke-width="2"/><path d="M24 24 m-13 0 a13 13 0 0 1 26 0" fill="none" stroke="${W(c, .4)}" stroke-width="1.5" stroke-dasharray="2 3"/>`,
  needles: (c) => [-30, -15, 0, 15, 30].map((a) => `<path d="M8 40 L40 40" stroke="${c}" stroke-width="2" stroke-linecap="round" transform="rotate(${a - 45} 8 40)"/>`).join("") + `<circle cx="8" cy="40" r="4" fill="${LITE}"/>`,
  clones: (c) => [[12, .35], [24, .6], [36, 1]].map(([x, o]) => `<circle cx="${x}" cy="12" r="4" fill="${W(c, o)}"/><path d="M${x} 16 L${x} 30 M${x - 6} 22 L${x + 6} 22 M${x} 30 L${x - 4} 42 M${x} 30 L${x + 4} 42" stroke="${W(c, o)}" stroke-width="3" stroke-linecap="round"/>`).join(""),
};
export const SHAPES = Object.keys(DRAW);
export function skillIcon(shape, color = "#e8c77a", { ult = false, size = 26 } = {}) {
  const d = DRAW[shape] ?? DRAW.strike;
  const aura = ult ? `<circle cx="24" cy="24" r="22.5" fill="none" stroke="#ffd98a" stroke-width="1.2" stroke-dasharray="2 2.5" opacity=".9"/>` : "";
  return `<svg class="sk-ico" viewBox="0 0 48 48" width="${size}" height="${size}" style="display:block;overflow:visible;filter:drop-shadow(0 1px 1.5px #000)" aria-hidden="true">${aura}${d(color)}</svg>`;
}
// bảng chiêu từng tướng: phím -> dáng icon, tên ngắn trên ô (2-3 chữ), kiểu chiêu (rê chuột)
const T = (shape, short, kind) => ({ shape, short, kind });
export const SKILL_INFO = {
  oni: {
    Q: T("dash", "Nguyệt Ảnh Trảm", "Lao thẳng tới · chém theo đường"), E: T("slam", "Giáng Thế", "Giáng xuống · vùng tròn quanh chỗ đáp"),
    F: T("butterfly", "Điệp Ảnh Trảm", "Bướm bay theo hướng · chảy máu"),
    1: T("mask", "Quỷ Diện", "Tuyệt chiêu · biến thân quỷ diện"), 2: T("vortex", "Vạn Điệp Táng", "Tuyệt chiêu · lốc bướm vùng quanh người"),
    3: T("flash", "Thiểm Trảm", "Tuyệt chiêu · thiểm trảm xuyên thẳng"), 4: T("spikes", "Gai Trận", "Tuyệt chiêu · hàng gai mọc từ đất phía trước"),
  },
  arissa: {
    Q: T("dash", "Nguyệt Ảnh Trảm", "Lao thẳng tới · chém theo đường"), E: T("roll", "Dạ Ảnh", "Lăn xuyên địch · 3 bóng sương nổ chậm"),
    F: T("slam", "Giáng Thế", "Giáng xuống · rãnh nứt + vùng tròn"),
    1: T("dragon", "Long Hồn", "Tuyệt chiêu · trăng rồng bay thẳng xuyên địch"), 2: T("vortex", "Toàn Phong", "Tuyệt chiêu · xoay chém, lốc hút vùng quanh người"),
    3: T("swords", "Vạn Kiếm", "Tuyệt chiêu · kiếm rơi lên địch quanh người, kích nổ Dạ Ấn"), 4: T("dive", "Thiên Long", "Tuyệt chiêu · bay lên rồi bổ nhào, nổ vùng + lửa tím"),
  },
  jenifer: {
    Q: T("step", "Huyết Ảnh Bộ", "Lướt · cơ động, để lại bóng"), E: T("lotus", "Hồng Liên Trảm", "Xoay chém · vùng quanh người"),
    F: T("slam", "Huyết Nguyệt Giáng", "Nhảy giáng xuống · vùng tròn"),
    1: T("bloodmoon", "Huyết Nguyệt Thực", "Tuyệt chiêu · trăng máu vùng lớn, hút máu"), 2: T("petals", "Huyết Liên Vũ", "Tuyệt chiêu · cánh sen máu xoay quanh người"),
    3: T("needles", "Huyết Châm", "Tuyệt chiêu · 3 quạt kim máu về phía trước"), 4: T("clones", "Phân Thân", "Tuyệt chiêu · gọi 2 bóng cùng đánh"),
    R: T("bloodmoon", "Huyết Nguyệt Thực", "Tuyệt chiêu · trăng máu vùng lớn, hút máu"),
  },
};
export const skillInfo = (hero, key) => SKILL_INFO[hero]?.[key] ?? null;
