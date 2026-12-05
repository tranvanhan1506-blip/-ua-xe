// DANH MỤC ĐỒ GARA: 7 ô trên xe x 20 món = 140 món. Mỗi món: { id, slot, name, icon, price, kind (kiểu vẽ / kiểu hoạt động), look (tham số vẽ), st (chỉ số), soon }
//   kind + look -> lib3d/carparts.js vẽ; st -> gara.js statsOf cộng dồn (top, accel, grip, range, armor, ram, ramSlow, gun, special)
//   soon: true = chức năng làm ở đợt sau (chưa bán)
export const SLOTS = [
  { key: "roof", icon: "🔫", vi: "Nóc xe" },
  { key: "tires", icon: "🛞", vi: "Lốp" },
  { key: "armor", icon: "🛡️", vi: "Giáp" },
  { key: "bumper", icon: "🔩", vi: "Cản trước" },
  { key: "engine", icon: "⚙️", vi: "Động cơ" },
  { key: "special", icon: "✨", vi: "Đặc biệt" },
  { key: "rear", icon: "⛽", vi: "Sau xe" },
];
// màu dùng chung
const C = { dark: 0x2b2f35, steel: 0x6b737c, chrome: 0xd8dde3, gold: 0xf2b632, red: 0xb02a1e, olive: 0x4b5a2a, camo: 0x5d6b3a, sand: 0xb59a64, black: 0x15171a, blue: 0x1f4f9a, rust: 0x8a4a26, white: 0xe9ecef, purple: 0x6a3a9a, green: 0x2f8a3a, bone: 0xd9cfae, copper: 0xb8733a, neon: 0x29c6ff, pink: 0xd6336c, orange: 0xe8590c, wood: 0x7a5432 };
const I = [];
const add = (slot, name, price, kind, look = {}, st = {}, extra = {}) => I.push({ id: `${slot}-${I.filter((x) => x.slot === slot).length + 1}`, slot, name, price, kind, look, st, icon: SLOTS.find((s) => s.key === slot).icon, ...extra });

// ---------- 🔫 nóc xe: súng (gun: rate phát/giây, dmg, range m, color tia; type: kiểu bắn - đợt 2 làm riêng lửa / tên lửa / laser...) ----------
const G = (name, price, kind, look, gun) => add("roof", name, price, kind, look, { gun });
G("Súng máy M1", 15, "mg", { barrels: 1, len: 0.9, r: 0.045, color: C.dark }, { rate: 7, dmg: 8, range: 60, color: 0xffe08a });
G("Súng máy rằn ri", 25, "mg", { barrels: 1, len: 1.0, r: 0.05, color: C.camo }, { rate: 8, dmg: 9, range: 62, color: 0xffe08a });
G("Súng máy đôi", 40, "mg", { barrels: 2, len: 1.0, r: 0.05, color: C.dark }, { rate: 11, dmg: 9, range: 64, color: 0xffe08a });
G("Súng máy đôi sa mạc", 50, "mg", { barrels: 2, len: 1.1, r: 0.055, color: C.sand }, { rate: 12, dmg: 10, range: 66, color: 0xffe08a });
G("Súng máy bốn nòng", 70, "mg", { barrels: 4, len: 1.05, r: 0.05, color: C.steel }, { rate: 15, dmg: 10, range: 66, color: 0xffd36a });
G("Súng 6 nòng quay", 100, "gatling", { barrels: 6, len: 1.25, r: 0.05, color: C.dark, shield: false }, { rate: 18, dmg: 11, range: 70, color: 0xffd36a });
G("Súng 6 nòng có khiên", 130, "gatling", { barrels: 6, len: 1.35, r: 0.055, color: C.dark, shield: true, ammo: true }, { rate: 20, dmg: 12, range: 72, color: 0xffd36a });
G("Súng 6 nòng vàng", 150, "gatling", { barrels: 6, len: 1.4, r: 0.06, color: C.gold, shield: true, ammo: true }, { rate: 22, dmg: 14, range: 75, color: 0xfff3a0 });
G("Súng săn bắn chùm", 35, "shotgun", { barrels: 1, len: 0.8, r: 0.08, color: C.wood }, { rate: 2.5, dmg: 30, range: 28, color: 0xffc078, type: "shotgun" });
G("Súng săn 2 nòng", 60, "shotgun", { barrels: 2, len: 0.85, r: 0.08, color: C.wood }, { rate: 3.5, dmg: 34, range: 30, color: 0xffc078, type: "shotgun" });
// pháo + súng năng lượng: mô hình GLB thật (lib3d/gunglb.js) - giữ đúng chỗ món cũ để mã món (roof-11...) không đổi
const HW = (o) => ({ model: "howitzer", barrels: "both", ...o }), EN = (o) => ({ model: "energy", ...o });
G("Pháo đơn", 55, "glb", HW({ barrels: "one", color: C.dark }), { rate: 1.2, dmg: 70, range: 80, color: 0xffa94d, type: "cannon" });
G("Pháo đôi", 85, "glb", HW({ color: C.dark }), { rate: 1.9, dmg: 75, range: 85, color: 0xffa94d, type: "cannon" });
G("Súng phun lửa", 65, "flame", { tanks: 1, color: C.red }, { rate: 14, dmg: 6, range: 18, color: 0xff8c1a, type: "flame" });
G("Súng phun lửa kép", 105, "flame", { tanks: 2, color: C.rust }, { rate: 18, dmg: 8, range: 22, color: 0xff8c1a, type: "flame" });
G("Súng phun băng", 95, "flame", { tanks: 2, color: C.white, ice: true }, { rate: 16, dmg: 7, range: 20, color: 0x99e9f2, type: "frost" });
G("Bệ tên lửa 4 ống", 90, "rocket", { tubes: 4, color: C.olive }, { rate: 1.6, dmg: 60, range: 100, color: 0xff6b3d, type: "rocket" });
G("Bệ tên lửa 9 ống", 140, "rocket", { tubes: 9, color: C.dark }, { rate: 2.4, dmg: 65, range: 110, color: 0xff6b3d, type: "rocket" });
G("Súng năng lượng lục", 120, "glb", EN({ glow: 0x63e6be }), { rate: 6, dmg: 20, range: 90, color: 0x63e6be, type: "laser" });
G("Súng năng lượng đỏ", 140, "glb", EN({ glow: 0xff3b3b }), { rate: 7, dmg: 23, range: 92, color: 0xff3b3b, type: "laser" });
G("Súng điện Tesla", 135, "tesla", { color: C.copper, glow: 0x9775fa }, { rate: 3, dmg: 35, range: 45, color: 0xb197fc, type: "tesla" });
// món mới nối cuối (roof-21...): mạnh dần
G("Pháo đôi có khiên", 110, "glb", HW({ shield: true, color: C.dark }), { rate: 2.0, dmg: 85, range: 90, color: 0xffa94d, type: "cannon" });
G("Pháo nòng dài", 135, "glb", HW({ shield: true, long: 1.45, paint: C.olive, metal: 0.4, rough: 0.6, color: C.olive }), { rate: 1.6, dmg: 120, range: 120, color: 0xffa94d, type: "cannon" });
G("Pháo 4 nòng thép đen", 165, "glb", HW({ shield: true, quad: true, paint: 0x23262b, metal: 0.85, rough: 0.3, color: 0x23262b }), { rate: 3.2, dmg: 90, range: 95, color: 0xffa94d, type: "cannon" });
G("Pháo vàng hoàng gia", 210, "glb", HW({ shield: true, quad: true, long: 1.3, ammo: true, paint: 0xd4a017, metal: 1, rough: 0.28, color: C.gold }), { rate: 3.4, dmg: 130, range: 120, color: 0xffd36a, type: "cannon" });
G("Súng năng lượng lam", 165, "glb", EN({ glow: 0x3bc9ff, coils: 2 }), { rate: 8, dmg: 26, range: 100, color: 0x3bc9ff, type: "laser" });
G("Súng năng lượng tím đôi", 195, "glb", EN({ glow: 0xb197fc, twin: true }), { rate: 11, dmg: 26, range: 100, color: 0xb197fc, type: "laser" });
G("Súng năng lượng vàng cuộn điện", 240, "glb", EN({ glow: 0xffd43b, twin: true, coils: 3, paint: 0x3a3320, metal: 0.9, rough: 0.3 }), { rate: 12, dmg: 32, range: 110, color: 0xffd43b, type: "laser" });

// ---------- 🛞 lốp: s cỡ, w bề rộng, rim màu vành, spikes gai vành, chains xích, glow vành sáng; grip bám đường, top tốc độ, ram (gai đâm quái) ----------
const T = (name, price, look, st) => add("tires", name, price, "tire", look, st);
T("Lốp đường phố", 10, { s: 1, w: 1, rim: C.steel }, { grip: 1.04 });
T("Lốp đua trơn", 30, { s: 0.98, w: 1.15, rim: C.chrome }, { grip: 1.06, top: 1.06 });
T("Lốp to bản", 25, { s: 1.05, w: 1.3, rim: C.dark }, { grip: 1.1 });
T("Lốp mùa mưa", 30, { s: 1.03, w: 1.2, rim: C.blue }, { grip: 1.16 });
T("Lốp địa hình", 40, { s: 1.1, w: 1.35, rim: C.black, lugs: true }, { grip: 1.18 });
T("Lốp sa mạc", 40, { s: 1.1, w: 1.45, rim: C.sand, lugs: true }, { grip: 1.15, top: 1.02 });
T("Lốp quân sự", 55, { s: 1.12, w: 1.4, rim: C.olive, lugs: true }, { grip: 1.2, armor: 0.97 });
T("Lốp xích tuyết", 50, { s: 1.06, w: 1.3, rim: C.steel, chains: true }, { grip: 1.25, top: 0.97 });
T("Lốp gai vành", 60, { s: 1.08, w: 1.3, rim: C.chrome, spikes: 0.18 }, { grip: 1.12, ram: 1.1 });
T("Lốp gai dài", 80, { s: 1.12, w: 1.35, rim: C.dark, spikes: 0.32 }, { grip: 1.14, ram: 1.2 });
T("Lốp quái vật", 95, { s: 1.25, w: 1.5, rim: C.red, lugs: true }, { grip: 1.2, ram: 1.15, top: 1.03 });
T("Lốp quái vật gai", 125, { s: 1.28, w: 1.55, rim: C.black, lugs: true, spikes: 0.35 }, { grip: 1.22, ram: 1.3 });
T("Lốp vành vàng", 90, { s: 1.08, w: 1.25, rim: C.gold }, { grip: 1.15, top: 1.05 });
T("Lốp vành vàng gai", 140, { s: 1.12, w: 1.35, rim: C.gold, spikes: 0.3 }, { grip: 1.2, ram: 1.25, top: 1.05 });
T("Lốp đèn neon xanh", 70, { s: 1.04, w: 1.2, rim: C.dark, glow: 0x29c6ff }, { grip: 1.12 });
T("Lốp đèn neon hồng", 70, { s: 1.04, w: 1.2, rim: C.dark, glow: 0xff4fa3 }, { grip: 1.12 });
T("Lốp đồng cổ", 45, { s: 1.05, w: 1.2, rim: C.copper }, { grip: 1.1 });
T("Lốp xương sọ", 85, { s: 1.1, w: 1.3, rim: C.bone, spikes: 0.2 }, { grip: 1.14, ram: 1.15 });
T("Lốp tím ma thuật", 110, { s: 1.08, w: 1.25, rim: C.purple, glow: 0xb197fc }, { grip: 1.18, top: 1.04 });
T("Lốp chiến binh", 150, { s: 1.2, w: 1.5, rim: C.dark, lugs: true, spikes: 0.28, chains: true }, { grip: 1.28, ram: 1.3 });

// ---------- 🛡️ giáp: color, h độ cao tấm, rivets hàng đinh, spikes gai, grill lưới kính, scales vảy, trim viền sáng; armor = phần sát thương còn lại ----------
const A = (name, price, look, armor, st = {}) => add("armor", name, price, "armor", look, { armor, ...st });
A("Ván gỗ đóng tạm", 10, { color: C.wood, h: 0.45 }, 0.92);
A("Tôn gỉ sét", 15, { color: C.rust, h: 0.45, rivets: 1 }, 0.88);
A("Thép mỏng", 25, { color: C.steel, h: 0.5 }, 0.84);
A("Thép đinh tán", 40, { color: C.steel, h: 0.55, rivets: 2 }, 0.78);
A("Thép rằn ri", 45, { color: C.camo, h: 0.55, rivets: 1 }, 0.78);
A("Thép sa mạc", 45, { color: C.sand, h: 0.55, rivets: 2 }, 0.77);
A("Thép dày", 60, { color: C.dark, h: 0.65, rivets: 2 }, 0.7);
A("Giáp lưới che kính", 70, { color: C.steel, h: 0.6, rivets: 2, grill: true }, 0.68);
A("Giáp gai nhọn", 85, { color: C.dark, h: 0.6, rivets: 1, spikes: 1 }, 0.66, { ram: 1.1 });
A("Giáp gai dày đặc", 110, { color: C.black, h: 0.65, rivets: 2, spikes: 3 }, 0.62, { ram: 1.15 });
A("Giáp vảy rồng", 120, { color: C.green, h: 0.6, scales: true }, 0.6);
A("Giáp vảy rồng lửa", 140, { color: C.red, h: 0.65, scales: true, spikes: 1 }, 0.56, { ram: 1.1 });
A("Giáp xương sọ", 95, { color: C.bone, h: 0.6, skulls: true }, 0.64);
A("Giáp vàng", 130, { color: C.gold, h: 0.6, rivets: 2 }, 0.58);
A("Giáp đen viền neon", 115, { color: C.black, h: 0.6, trim: 0x29c6ff }, 0.6);
A("Giáp tím viền sáng", 115, { color: C.purple, h: 0.6, trim: 0xb197fc }, 0.6);
A("Giáp đồng cổ", 75, { color: C.copper, h: 0.55, rivets: 2 }, 0.7);
A("Giáp xanh hải quân", 65, { color: C.blue, h: 0.6, rivets: 2 }, 0.72);
A("Giáp trắng tuyết", 80, { color: C.white, h: 0.6, rivets: 1, grill: true }, 0.66);
A("Giáp pháo đài", 150, { color: C.dark, h: 0.75, rivets: 2, grill: true, spikes: 2 }, 0.5, { top: 0.95, ram: 1.1 });

// ---------- 🔩 cản trước: kind bar / bullbar / plow / saw / drill / ram / catcher; ram sức đâm, ramSlow xe giữ tốc khi đâm ----------
const B = (name, price, kind, look, ram, ramSlow) => add("bumper", name, price, kind, look, { ram, ramSlow });
B("Thanh cản thép", 10, "bar", { color: C.steel }, 1.1, 0.84);
B("Thanh cản crôm", 25, "bar", { color: C.chrome }, 1.15, 0.85);
B("Cản lưới bull bar", 35, "bullbar", { color: C.dark }, 1.25, 0.86);
B("Bull bar crôm", 50, "bullbar", { color: C.chrome }, 1.3, 0.87);
B("Bull bar rằn ri", 50, "bullbar", { color: C.camo }, 1.3, 0.87);
B("Khung gạt trâu", 45, "catcher", { color: C.red }, 1.35, 0.87);
B("Lưỡi ủi", 60, "plow", { color: C.dark }, 1.45, 0.88);
B("Lưỡi ủi vàng", 80, "plow", { color: C.gold }, 1.5, 0.89);
B("Lưỡi ủi răng", 85, "plow", { color: C.dark, teeth: true }, 1.6, 0.9);
B("Lưỡi ủi gai đỏ", 110, "plow", { color: C.red, teeth: true, spikes: true }, 1.75, 0.91);
B("Lưỡi cưa xoay", 120, "saw", { color: C.steel }, 1.9, 0.91);
B("Lưỡi cưa đôi", 145, "saw", { color: C.dark, twin: true }, 2.1, 0.92);
B("Mũi khoan xoay", 125, "drill", { color: C.steel }, 2.0, 0.92);
B("Mũi khoan vàng", 150, "drill", { color: C.gold }, 2.2, 0.93);
B("Khúc gỗ húc", 40, "ram", { color: C.wood }, 1.4, 0.86);
B("Đầu húc thép", 75, "ram", { color: C.steel, cap: true }, 1.6, 0.89);
B("Đầu húc gai", 100, "ram", { color: C.dark, cap: true, spikes: true }, 1.8, 0.9);
B("Cản xương sọ", 90, "bullbar", { color: C.bone, skulls: true }, 1.55, 0.88);
B("Cản neon", 70, "bar", { color: C.black, glow: 0x29c6ff }, 1.3, 0.86);
B("Răng cá mập", 135, "plow", { color: C.steel, teeth: true, shark: true }, 2.0, 0.92);

// ---------- ⚙️ động cơ: scoop hốc gió, blower máy nén, stacks số ống xả, flame phun lửa, nitro bình xanh, turbo ốc; top, accel ----------
const E = (name, price, look, top, accel) => add("engine", name, price, "engine", look, { top, accel });
E("Lọc gió thể thao", 10, { scoop: 0.6 }, 1.03, 1.05);
E("Hốc gió nắp máy", 20, { scoop: 1 }, 1.05, 1.08);
E("Ống xả đứng", 25, { stacks: 1, pipe: C.chrome }, 1.05, 1.1);
E("Ống xả đôi crôm", 40, { stacks: 2, pipe: C.chrome }, 1.08, 1.14);
E("Ống xả đôi đen", 40, { stacks: 2, pipe: C.black }, 1.08, 1.14);
E("Ống xả vàng", 70, { stacks: 2, pipe: C.gold }, 1.1, 1.18);
E("Tăng áp turbo", 55, { turbo: true, scoop: 0.8 }, 1.1, 1.22);
E("Turbo kép", 85, { turbo: 2, scoop: 1 }, 1.14, 1.28);
E("Máy nén khí trên nắp", 90, { blower: true }, 1.15, 1.3);
E("Máy nén crôm", 110, { blower: true, pipe: C.chrome, stacks: 2 }, 1.18, 1.34);
E("Ống xả phun lửa", 95, { stacks: 2, pipe: C.chrome, flame: true }, 1.14, 1.25);
E("Ống xả lửa xanh", 115, { stacks: 2, pipe: C.dark, flame: 0x4dabf7 }, 1.16, 1.28);
E("Bình nitro nhỏ", 60, { nitro: 1 }, 1.08, 1.3);
E("Bình nitro đôi", 100, { nitro: 2 }, 1.12, 1.4);
E("Động cơ V8 lộ thiên", 120, { v8: true, stacks: 2, pipe: C.chrome }, 1.2, 1.35);
E("Động cơ V8 vàng", 150, { v8: true, stacks: 4, pipe: C.gold, flame: true }, 1.25, 1.45);
E("Hốc gió rằn ri", 30, { scoop: 1, color: C.camo }, 1.06, 1.1);
E("Ống xả 4 nòng", 80, { stacks: 4, pipe: C.chrome }, 1.12, 1.24);
E("Động cơ điện xanh", 75, { scoop: 0.7, glow: 0x51cf66 }, 1.1, 1.35);
E("Động cơ tên lửa", 140, { rocket: true, flame: true }, 1.3, 1.3);

// ---------- ✨ đặc biệt (phím Q): blast nổ hất, shield khiên điện, smoke khói mù, nitro tăng tốc, oil dầu loang, mine mìn, repair tự sửa, magnet hút xu ----------
const S = (name, price, kind, look, special, soon = false) => add("special", name, price, kind, look, { special: { kind, ...special } }, { soon });
S("Cuộn xung nhỏ", 20, "blast", { size: 0.8, rings: 1 }, { r: 9, dmg: 60, push: 12, cd: 13 });
S("Cuộn xung vừa", 45, "blast", { size: 0.95, rings: 1 }, { r: 11, dmg: 90, push: 14, cd: 11 });
S("Cuộn xung lớn", 80, "blast", { size: 1.1, rings: 2 }, { r: 13, dmg: 130, push: 16, cd: 9 });
S("Cuộn xung đôi", 115, "blast", { size: 1.15, rings: 2, rods: true }, { r: 15, dmg: 160, push: 18, cd: 7 });
S("Lõi năng lượng", 150, "blast", { size: 1.3, rings: 3, rods: true }, { r: 17, dmg: 200, push: 20, cd: 5 });
S("Khiên điện nhỏ", 50, "shield", { size: 0.9 }, { t: 4, cd: 18 });
S("Khiên điện lớn", 100, "shield", { size: 1.2 }, { t: 7, cd: 15 });
S("Khiên plasma", 145, "shield", { size: 1.4, color: 0xb197fc }, { t: 10, cd: 12 });
S("Ống khói mù", 35, "smoke", { n: 2 }, { t: 6, cd: 15 });
S("Giàn khói mù", 70, "smoke", { n: 4 }, { t: 9, cd: 12 });
S("Nitro tăng tốc", 45, "nitro", { n: 1 }, { t: 3, k: 1.5, cd: 12 });
S("Nitro kép", 90, "nitro", { n: 2 }, { t: 4, k: 1.7, cd: 10 });
S("Thùng dầu loang", 40, "oil", { n: 1 }, { r: 6, t: 8, cd: 12 });
S("Giàn dầu loang", 75, "oil", { n: 2 }, { r: 9, t: 10, cd: 10 });
S("Mìn thả sau xe", 60, "mine", { n: 3 }, { dmg: 120, r: 6, cd: 6 });
S("Giàn mìn lớn", 120, "mine", { n: 6 }, { dmg: 180, r: 8, cd: 4 });
S("Tay robot sửa xe", 70, "repair", { n: 1 }, { cd: 40 });
S("Xưởng sửa mini", 130, "repair", { n: 2 }, { cd: 25 });
S("Nam châm hút xu", 55, "magnet", { size: 0.9 }, { k: 2 });
S("Nam châm vàng", 110, "magnet", { size: 1.1, gold: true }, { k: 3 });

// ---------- ⛽ sau xe: cans can xăng, tank bình phụ, ammo thùng đạn, spare lốp dự phòng, tools hộp đồ, cargo hàng hoá, flag cờ, totem, antenna ----------
const R = (name, price, look, st) => add("rear", name, price, "rear", look, st);
R("1 can xăng", 10, { cans: 1 }, { range: 1.15 });
R("2 can xăng", 20, { cans: 2 }, { range: 1.3 });
R("3 can xăng", 30, { cans: 3 }, { range: 1.45 });
R("4 can xăng", 45, { cans: 4 }, { range: 1.6 });
R("Bình xăng phụ", 60, { tank: 1 }, { range: 1.8 });
R("Bình xăng phụ lớn", 90, { tank: 1.4 }, { range: 2.1 });
R("Bình phụ + 2 can", 110, { tank: 1.2, cans: 2 }, { range: 2.3 });
R("Thùng đạn nhỏ", 35, { ammo: 1 }, { gunDmg: 1.1 });
R("Thùng đạn lớn", 70, { ammo: 2 }, { gunDmg: 1.2 });
R("Kho đạn quân sự", 120, { ammo: 3, color: C.olive }, { gunDmg: 1.3, range: 1.1 });
R("Lốp dự phòng", 25, { spare: true }, { armor: 0.97 });
R("Hộp đồ nghề", 30, { tools: true }, { armor: 0.96 });
R("Giá hàng trên nóc", 40, { cargo: true }, { range: 1.2 });
R("Cờ đỏ phấp phới", 15, { flag: C.red }, {});
R("Cờ hải tặc", 25, { flag: C.black, skull: true }, { ram: 1.05 });
R("Cờ vàng chiến thắng", 35, { flag: C.gold }, {});
R("Cột ăng-ten dài", 20, { antenna: true }, {});
R("Tượng sọ trên nóc", 60, { totem: true }, { ram: 1.08 });
R("Đèn pha nóc", 45, { lights: true }, { range: 1.05 });
R("Bộ hành trang thám hiểm", 150, { tank: 1.2, cans: 2, spare: true, cargo: true, flag: C.orange }, { range: 2.5, armor: 0.95 });

export const ITEMS = I;
export const ITEM = Object.fromEntries(I.map((x) => [x.id, x]));
