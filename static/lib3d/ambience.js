// TIẾNG NỀN + NHẠC NỀN từ file thu sẵn (2026-11-25): chim hót trong thành, người ồn ào ở chợ, gió (mạnh dần ở vùng u ám),
// nhạc cổ phong lúc yên, trống trận khi quái tới gần - các lớp chuyển mờ qua lại theo chỗ đứng.
//   import { createAmbience } from "static/lib3d/ambience.js";
//   const amb = createAmbience(getSamples("static/vq/sfx/"), { town: { x: 0, z: 0, r: 120 }, market: { x0: 20, x1: 66, z: 0 } });
//   mỗi khung: amb.update(dt, { x, z, gloom: 0..1, threat: 0..1 })   · amb.music = 0..1 (to nhỏ nhạc, nhớ trên máy) · amb.mute(bool)
//   Tên file trong list.json: amb_birds, amb_wind, amb_crowd, music_calm, music_war (thiếu cái nào thì bỏ lớp đó)
export function createAmbience(SM, { town = null, market = null, musicKey = "amb-music" } = {}) {
  const L = { birds: SM.loop("amb_birds"), wind: SM.loop("amb_wind"), crowd: SM.loop("amb_crowd"), calm: SM.loop("music_calm"), war: SM.loop("music_war") };
  let music = 1; try { const m = parseFloat(localStorage.getItem(musicKey)); if (Number.isFinite(m)) music = m; } catch { /* bỏ qua */ }
  let t = 0, war = 0, muted = false;
  const cur = {};
  const set = (k, v) => { if (Math.abs((cur[k] ?? -1) - v) < 0.01) return; cur[k] = v; L[k].set(v, 2); };
  function update(dt, { x = 0, z = 0, gloom = 0, threat = 0 } = {}) {
    if (!SM.ready) return;
    war += ((threat > 0.25 ? 1 : 0) - war) * Math.min(1, dt * (threat > 0.25 ? 0.8 : 0.15));   // vào trận nhanh, ra trận chậm
    if ((t -= dt) > 0) return; t = 0.25;
    if (muted) { for (const k in L) set(k, 0); return; }
    const inTown = town ? Math.max(0, Math.min(1, 1 - (Math.hypot(x - town.x, z - town.z) - town.r * 0.7) / (town.r * 0.6))) : 0;
    let dm = Infinity;
    if (market) { const cx = Math.max(market.x0, Math.min(market.x1, x)); dm = Math.hypot(x - cx, z - market.z); }
    const g = Math.max(0, Math.min(1, gloom));
    set("birds", (0.18 + 0.22 * inTown) * (1 - g) * (1 - war * 0.6));
    set("wind", 0.08 + 0.12 * (1 - inTown) + 0.3 * g);
    set("crowd", Math.max(0, 1 - dm / 45) * 0.32 * (1 - war * 0.7));
    set("calm", 0.3 * music * (1 - war) * (1 - g * 0.6));
    set("war", 0.42 * music * war);
  }
  return {
    update, get levels() { return { ...cur, war: +war.toFixed(2) }; },
    get music() { return music; },
    set music(v) { music = Math.max(0, Math.min(1, v)); try { localStorage.setItem(musicKey, String(music)); } catch { /* bỏ qua */ } },
    mute(m) { muted = !!m; },
  };
}
