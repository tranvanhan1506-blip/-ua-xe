// Thả quái vật (rồng...) đi lang thang trên bản đồ chung với thú hoang (wander.js).
//   import { CREATURES, makeCreature } from "./lib3d/creatures.js";
//   const a = makeCreature("dragon-red", { seed, sound, listener: camera });   // -> group dùng được như makeAnimal()
//   herd.release(a, x, z);                                                    // wander.js lo đi lại, con vật tự lo dáng đi / bay
// CREATURES: key -> { vi, en, emoji, monster, color } (mỗi màu rồng là 1 mục để chọn trong bảng thả thú).
// Con quái vật tự hành động theo nhịp đi của wander.js (userData.move):
//   đứng yên -> mode "idle", mỗi lần dừng nghỉ hay gầm hoặc phun lửa / băng;  đi -> mode "walk" (chạy thì nhanh hơn);
//   đang đi xa thì thỉnh thoảng cất cánh bay ("fly"), tới nơi / hết giờ bay thì hạ cánh.
// Tốc độ thật lấy từ userData.velocity của con quái vật (gait.self = true) để chân không bị trượt.
// sound = createSound() (sound.js) dùng chung cho cả đàn; listener = camera -> ở xa thì tiếng nhỏ lại, quá xa thì im.
import { THREE } from "../../lib3d/core.js";
import { makeMonster, DRAGON_COLORS } from "../../lib3d/monsters.js";

export const CREATURES = Object.fromEntries(Object.entries(DRAGON_COLORS).map(([c, p]) => [
  "dragon-" + c, { vi: "Rồng " + p.vi.toLowerCase(), en: p.en, emoji: "🐉", monster: "dragon", color: c },
]));

const HEAR = 260;   // quá khoảng cách này (m) thì không nghe tiếng

export function makeCreature(type, { seed = 1, size = 1, sound = null, listener = null } = {}) {
  const info = CREATURES[type];
  if (!info) throw new Error("Không có con vật: " + type);
  const g = makeMonster(info.monster, { seed, size, color: info.color });
  const ud = g.userData, update = ud.update;
  Object.assign(ud, { kind: "animal", type, en: info.en, vi: info.vi, move: 0, gait: { speed: size, self: true } });

  // tiếng: nhỏ dần theo khoảng cách tới camera
  if (sound) {
    const wp = new THREE.Vector3();
    const vol = () => (listener ? Math.max(0, 1 - g.getWorldPosition(wp).distanceTo(listener.position) / HEAR) : 1);
    const quiet = (fn) => (power = 1, ...rest) => { const v = vol(); if (v > 0.02) fn(power * v, ...rest); };
    ud.sound = { roar: quiet(sound.roar), breath: (style, dur) => vol() > 0.3 && sound.breath(style, dur), flap: quiet(sound.flap) };
  }

  let rnd = seed * 16807 % 2147483647 || 1;
  const rand = () => (rnd = rnd * 16807 % 2147483647) / 2147483647;
  let idleT = 0, acted = true, flyT = 0, flyWait = 25 + rand() * 40;
  ud.update = (dt, t) => {
    const m = ud.move;
    if (ud.mode === "fly") {
      flyT -= dt;
      if (flyT <= 0 || m < 0.25) ud.mode = m > 0.05 ? "walk" : "idle";            // hạ cánh
    } else if (m > 0.05) {
      idleT = 0; acted = false;
      ud.mode = "walk";
      ud.speed = m > 1.2 ? 1.7 : 1;                                                  // wander bảo chạy thì đi nhanh hơn
      flyWait -= dt;
      if (flyWait <= 0 && m > 0.7 && ud.flight === "ground") {                       // đang đi xa: cất cánh
        ud.mode = "fly"; flyT = 12 + rand() * 14; flyWait = 50 + rand() * 70;
      }
    } else if (ud.flight === "ground") {
      ud.mode = "idle";
      idleT += dt;
      if (idleT > 1.5 && !acted) {                                                   // mỗi lần dừng nghỉ: hay gầm hoặc phun
        acted = true;
        const r = rand();
        if (r < 0.35) ud.roar(); else if (r < 0.6) ud.breathe(1.5 + rand() * 1.5);
      }
    }
    update(dt, t);
  };
  return g;
}
