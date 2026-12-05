// ÂM THANH U ÁM + QUÁI VẬT + VŨ KHÍ (tự tạo bằng Web Audio, không cần file) - dùng chung map lái xe (/nhiem-vu) và Vương quốc (/the-gioi-moi)
//   import { createDarkSound } from "static/dark_sound.js";
//   const ds = createDarkSound({ muted: () => bool, vol: 1 });   // tự bật sau lần bấm chuột / phím đầu tiên (trình duyệt bắt vậy)
//   ds.update(dt, { gloom 0..1 (u ám: gió hú, ù trầm, quạ, tiếng rên xa), dream 0..1 (mơ màng: chuông gió, nền ngân), threat 0..1 (quái gần: tim đập) })
//   ds.play(tên, { vol = 1, pitch = 1, pan = -1..1 })  -> 1 tiếng:
//     quái: growl (gầm gừ), roar (gầm lên lao tới), swipe (vả / cào), die (rên chết), thud (ngã đập đất)
//     xe: clang (bị vả vào thân xe), shieldHit (đòn đập vào khiên), coin (được xu)
//     súng: bullet, shotgun, cannon, rocket, flame, frost, laser, zap (Tesla), explosion
//     món đặc biệt: blast, shield, smoke, nitro, oil, mine, repair, deny (chưa hồi xong / không cần)
//   Mỗi tiếng có khoảng nghỉ tối thiểu (GAP) + tối đa số tiếng cùng lúc -> súng bắn nhanh không bị rè chồng tiếng.
const GAP = { bullet: 0.05, flame: 0.12, frost: 0.12, laser: 0.11, zap: 0.08, swipe: 0.08, clang: 0.12, growl: 0.35, roar: 0.5, die: 0.12, thud: 0.1, coin: 0.08, explosion: 0.08, shotgun: 0.1, cannon: 0.1, rocket: 0.1 };
const MAX_VOICES = 22;

// samples (tuỳ chọn, 2026-11-25): bộ file thu sẵn (lib3d/samples.js getSamples) -> growl / roar / swipe / die / thud / explosion / coin phát file thật, thiếu file thì tự tạo như cũ
const SAMPLE_VOL = { growl: 0.7, roar: 0.85, swipe: 0.6, die: 0.7, thud: 0.8, explosion: 0.9, coin: 0.6 };
export function createDarkSound({ muted = () => false, vol = 1, samples = null } = {}) {
  let ctx = null, master = null, noise = null, L = null, voices = 0;
  const last = {};
  const st = { gloom: 0, dream: 0, threat: 0 }, cur = { gloom: 0, dream: 0, threat: 0 };
  let tCrow = 6, tMoan = 9, tHowl = 14, tChime = 2, tBeat = 0, tWind = 0;

  const filter = (type, f, Q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = Q; return x; };
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; };
  function noiseSrc(loop = true) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = loop; return s; }
  // đường bao: lên nhanh, tắt dần
  function env(g, t, a, peak, d, hold = 0) {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
    if (hold) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  }
  const shaper = (k = 8) => { const w = ctx.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * k); } w.curve = c; return w; };

  function start() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    master = gain(muted() ? 0 : vol); chain(master, comp, ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // ---- lớp nền ----
    L = {};
    // ù trầm: 3 sóng răng cưa lệch nhau qua lọc thấp, lọc đung đưa chậm
    L.drone = gain(0); const dl = filter("lowpass", 180, 2);
    const dOs = [55, 55.6, 82.4].map((f) => { const o = osc("sawtooth", f); o.connect(dl); o.start(); return o; });
    const dLfo = osc("sine", 0.07), dLg = gain(70); chain(dLfo, dLg, dl.frequency); dLfo.start();
    chain(dl, L.drone, master); L.dOs = dOs;
    // gió hú: ồn trắng qua lọc dải hẹp, tần số trôi
    L.wind = gain(0); L.windF = filter("bandpass", 500, 5);
    const ws = noiseSrc(); chain(ws, L.windF, L.wind, master); ws.start();
    L.wind2 = gain(0); const ws2 = noiseSrc(); chain(ws2, filter("lowpass", 260), L.wind2, master); ws2.start();
    // nền mơ màng: 3 sóng sin ngân, rung nhẹ
    L.pad = gain(0); const tr = osc("sine", 0.25), trg = gain(0.3); const padG = gain(0.7); chain(tr, trg, padG.gain); tr.start();
    [220, 277.2, 329.6, 440].forEach((f, i) => { const o = osc("sine", f * (1 + i * 0.001)); o.connect(padG); o.start(); });
    chain(padG, filter("lowpass", 1400), L.pad, master);
  }
  const unlock = () => start();
  addEventListener("pointerdown", unlock, { once: false, passive: true });
  addEventListener("keydown", unlock, { passive: true });

  // ---- tiếng lẻ ----
  function out(v, pan, dur) {
    const g = gain(1), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    g.gain.value = v;
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan || 0)); chain(g, p, master); } else chain(g, master);
    voices++; setTimeout(() => { voices--; try { g.disconnect(); } catch {} }, (dur + 0.3) * 1000);
    return g;
  }
  function burst(o, t, dur, type, f, Q, a, peak, d, f2) {             // ồn trắng qua 1 bộ lọc, có đường bao (f2: lọc trượt tới)
    const s = noiseSrc(false), fl = filter(type, f, Q), g = gain(0);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    chain(s, fl, g, o); env(g, t, a, peak, d); s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05);
  }
  function tone(o, t, type, f, a, peak, d, f2, hold = 0) {
    const x = osc(type, f), g = gain(0);
    if (f2) x.frequency.exponentialRampToValueAtTime(f2, t + a + hold + d);
    chain(x, g, o); env(g, t, a, peak, d, hold); x.start(t); x.stop(t + a + hold + d + 0.05);
  }
  const SND = {
    // --- quái ---
    growl(o, t, p) {                                                   // gầm gừ: răng cưa trầm méo + ồn, rung
      const x = osc("sawtooth", 62 * p), am = osc("sine", 9 + Math.random() * 5), amg = gain(0.5), g = gain(0), sh = shaper(4), lp = filter("lowpass", 700 * p);
      chain(am, amg, g.gain); chain(x, sh, lp, g, o); env(g, t, 0.12, 0.5, 0.9, 0.3);
      x.frequency.setValueAtTime(58 * p, t); x.frequency.linearRampToValueAtTime(75 * p, t + 0.4); x.frequency.linearRampToValueAtTime(50 * p, t + 1.3);
      x.start(t); am.start(t); x.stop(t + 1.5); am.stop(t + 1.5);
      burst(o, t, 1.2, "bandpass", 420 * p, 2, 0.15, 0.35, 1, 260 * p);
      return 1.5;
    },
    roar(o, t, p) {                                                    // gầm lên: cao dần rồi tắt, có tiếng rít
      const x = osc("sawtooth", 90 * p), g = gain(0), sh = shaper(6), bp = filter("bandpass", 600 * p, 1.2);
      x.frequency.setValueAtTime(80 * p, t); x.frequency.exponentialRampToValueAtTime(150 * p, t + 0.5); x.frequency.exponentialRampToValueAtTime(70 * p, t + 1.6);
      chain(x, sh, bp, g, o); env(g, t, 0.1, 0.6, 1.3, 0.3); x.start(t); x.stop(t + 1.9);
      burst(o, t, 1.6, "bandpass", 1100 * p, 1.5, 0.1, 0.4, 1.4, 500 * p);
      return 1.9;
    },
    swipe(o, t, p) { burst(o, t, 0.2, "bandpass", 900 * p, 1, 0.01, 0.6, 0.18, 3500 * p); return 0.3; },
    die(o, t, p) {                                                     // rên chết: trượt xuống + ồn khàn
      const x = osc("sawtooth", 140 * p), g = gain(0), lp = filter("lowpass", 900);
      x.frequency.exponentialRampToValueAtTime(45 * p, t + 1.1);
      chain(x, shaper(3), lp, g, o); env(g, t, 0.05, 0.4, 1.1); x.start(t); x.stop(t + 1.3);
      burst(o, t + 0.7, 0.4, "lowpass", 220, 1, 0.01, 0.8, 0.35);
      return 1.4;
    },
    thud(o, t, p) { tone(o, t, "sine", 90 * p, 0.005, 0.9, 0.3, 40 * p); burst(o, t, 0.2, "lowpass", 300, 1, 0.005, 0.6, 0.18); return 0.4; },
    // --- xe ---
    clang(o, t, p) {                                                   // kim loại: các tần số lệch nhau tắt nhanh
      [420, 1130, 1870, 2690].forEach((f, i) => tone(o, t, "sine", f * p * (0.97 + Math.random() * 0.06), 0.002, 0.25 / (i + 1), 0.5 - i * 0.08));
      burst(o, t, 0.1, "highpass", 2500, 1, 0.002, 0.5, 0.08);
      tone(o, t, "sine", 70, 0.005, 0.5, 0.2, 40);
      return 0.6;
    },
    shieldHit(o, t, p) { tone(o, t, "sine", 1400 * p, 0.005, 0.3, 0.4, 900 * p); tone(o, t, "triangle", 2100 * p, 0.005, 0.15, 0.3); return 0.5; },
    coin(o, t) { tone(o, t, "square", 1318, 0.005, 0.12, 0.08); tone(o, t + 0.08, "square", 1760, 0.005, 0.12, 0.25); return 0.4; },
    // --- súng ---
    bullet(o, t, p) { burst(o, t, 0.08, "bandpass", 1600 * p, 0.8, 0.001, 0.9, 0.07); tone(o, t, "square", 160 * p, 0.001, 0.3, 0.04, 60); return 0.12; },
    shotgun(o, t, p) { burst(o, t, 0.3, "lowpass", 2500 * p, 0.7, 0.001, 1, 0.28, 400); tone(o, t, "sine", 110, 0.002, 0.8, 0.2, 40); return 0.35; },
    cannon(o, t, p) { tone(o, t, "sine", 75 * p, 0.003, 1, 0.6, 28); burst(o, t, 0.7, "lowpass", 900, 0.8, 0.002, 1, 0.65, 120); return 0.8; },
    rocket(o, t, p) { burst(o, t, 0.8, "bandpass", 500 * p, 1.5, 0.05, 0.6, 0.7, 2400 * p); burst(o, t, 0.15, "lowpass", 600, 1, 0.002, 0.6, 0.12); return 0.9; },
    flame(o, t, p) { burst(o, t, 0.25, "lowpass", 700 * p, 0.8, 0.03, 0.55, 0.22); for (let i = 0; i < 3; i++) burst(o, t + Math.random() * 0.2, 0.03, "highpass", 3000, 1, 0.001, 0.25, 0.02); return 0.3; },
    frost(o, t, p) { burst(o, t, 0.25, "highpass", 3500 * p, 0.8, 0.03, 0.35, 0.22); tone(o, t + Math.random() * 0.1, "sine", 2400 + Math.random() * 1600, 0.002, 0.07, 0.15); return 0.3; },
    laser(o, t, p) { tone(o, t, "sawtooth", 1500 * p, 0.003, 0.18, 0.13, 500 * p); tone(o, t, "sine", 900 * p, 0.003, 0.25, 0.12, 300 * p); return 0.2; },
    zap(o, t, p) {                                                     // sét: tiếng xẹt rè ngắt quãng
      for (let i = 0; i < 5; i++) burst(o, t + i * 0.025 + Math.random() * 0.015, 0.03, "bandpass", 2500 + Math.random() * 3000, 2, 0.001, 0.6, 0.025);
      tone(o, t, "square", 120 * p, 0.002, 0.15, 0.15);
      return 0.25;
    },
    explosion(o, t, p) { tone(o, t, "sine", 60 * p, 0.005, 1, 1.0, 22); burst(o, t, 1.3, "lowpass", 1200 * p, 0.7, 0.003, 1, 1.25, 90); burst(o, t + 0.05, 0.6, "bandpass", 300, 0.8, 0.01, 0.5, 0.6); return 1.4; },
    // --- món đặc biệt ---
    blast(o, t, p) { tone(o, t, "sine", 180 * p, 0.05, 0.5, 0.6, 50); burst(o, t, 0.9, "lowpass", 2000, 0.8, 0.01, 0.9, 0.85, 150); tone(o, t, "sawtooth", 600, 0.01, 0.15, 0.5, 2400); return 1; },
    shield(o, t, p) { tone(o, t, "sine", 300 * p, 0.05, 0.3, 0.6, 900 * p, 0.1); tone(o, t + 0.05, "triangle", 1200 * p, 0.05, 0.12, 0.6, 1800 * p); return 0.9; },
    smoke(o, t) { burst(o, t, 1.4, "bandpass", 1800, 0.6, 0.05, 0.5, 1.3, 600); return 1.5; },
    nitro(o, t) { burst(o, t, 1.2, "bandpass", 300, 1.2, 0.08, 0.7, 1.1, 1600); tone(o, t, "sawtooth", 90, 0.05, 0.25, 1.0, 220); return 1.3; },
    oil(o, t) { burst(o, t, 0.5, "lowpass", 500, 2, 0.02, 0.7, 0.45, 150); tone(o, t + 0.1, "sine", 220, 0.01, 0.15, 0.25, 90); return 0.6; },
    mine(o, t) { tone(o, t, "square", 1000, 0.002, 0.12, 0.08); tone(o, t + 0.15, "square", 1000, 0.002, 0.12, 0.08); burst(o, t, 0.1, "lowpass", 400, 1, 0.002, 0.5, 0.08); return 0.3; },
    repair(o, t) { for (let i = 0; i < 6; i++) { burst(o, t + i * 0.09, 0.03, "bandpass", 3000, 3, 0.001, 0.5, 0.03); } tone(o, t + 0.6, "sine", 880, 0.01, 0.15, 0.3, 1320); return 1; },
    deny(o, t) { tone(o, t, "square", 220, 0.005, 0.1, 0.15); tone(o, t + 0.12, "square", 180, 0.005, 0.1, 0.2); return 0.4; },
    // --- nền (gọi tự động trong update) ---
    crow(o, t, p) { for (let i = 0; i < 2 + (Math.random() * 2 | 0); i++) { const x = osc("sawtooth", 520 * p), g = gain(0), bp = filter("bandpass", 1300 * p, 3); x.frequency.setValueAtTime(560 * p, t + i * 0.35); x.frequency.exponentialRampToValueAtTime(380 * p, t + i * 0.35 + 0.22); chain(x, shaper(5), bp, g, o); env(g, t + i * 0.35, 0.02, 0.35, 0.22); x.start(t + i * 0.35); x.stop(t + i * 0.35 + 0.3); } return 1.4; },
    moan(o, t, p) {                                                    // tiếng rên / thì thầm xa: ồn qua 2 lọc dải trượt chậm (như nguyên âm "uuu-ooo")
      const s = noiseSrc(false), b1 = filter("bandpass", 320 * p, 8), b2 = filter("bandpass", 700 * p, 8), g = gain(0);
      b1.frequency.linearRampToValueAtTime(260 * p, t + 2.4); b2.frequency.linearRampToValueAtTime(560 * p, t + 2.4);
      s.connect(b1); s.connect(b2); b1.connect(g); b2.connect(g); g.connect(o); env(g, t, 0.9, 0.9, 1.6, 0.3); s.start(t); s.stop(t + 3);
      const x = osc("sine", 180 * p), xg = gain(0); x.frequency.linearRampToValueAtTime(150 * p, t + 2.6); chain(x, xg, o); env(xg, t, 1, 0.05, 1.5, 0.2); x.start(t); x.stop(t + 3);
      return 3;
    },
    howl(o, t, p) {                                                    // tiếng tru xa (sói / quái)
      const x = osc("sine", 380 * p), v = osc("sine", 5), vg = gain(8), g = gain(0);
      chain(v, vg, x.frequency); x.frequency.setValueAtTime(330 * p, t); x.frequency.linearRampToValueAtTime(520 * p, t + 0.8); x.frequency.linearRampToValueAtTime(420 * p, t + 2.2);
      chain(x, g, o); env(g, t, 0.4, 0.35, 1.4, 0.5); x.start(t); v.start(t); x.stop(t + 2.5); v.stop(t + 2.5);
      return 2.6;
    },
    chime(o, t) { const f = [880, 987.8, 1174.7, 1318.5, 1568][Math.random() * 5 | 0]; tone(o, t, "sine", f, 0.005, 0.18, 2.2); tone(o, t, "sine", f * 2.01, 0.005, 0.05, 1.2); return 2.4; },
    beat(o, t) { tone(o, t, "sine", 55, 0.01, 0.9, 0.18, 35); tone(o, t + 0.2, "sine", 50, 0.01, 0.6, 0.2, 32); return 0.5; },
  };
  function play(name, { vol: v = 1, pitch = 1, pan = 0 } = {}) {
    if (!ctx || muted() || !SND[name] || v < 0.02) return;
    if (samples && SAMPLE_VOL[name] && samples.play(name, { vol: v * vol * SAMPLE_VOL[name], pitch, pan })) return;
    const now = ctx.currentTime;
    if (GAP[name] && last[name] && now - last[name] < GAP[name]) return;
    if (voices >= MAX_VOICES) return;
    last[name] = now;
    const o = out(v, pan, 3);
    SND[name](o, now + 0.01, pitch * (0.94 + Math.random() * 0.12));
  }
  function update(dt, s = {}) {
    if (!ctx) return;
    Object.assign(st, s);
    for (const k of ["gloom", "dream", "threat"]) cur[k] += ((st[k] || 0) - cur[k]) * Math.min(1, dt * 0.8);
    const now = ctx.currentTime, m = muted();
    master.gain.setTargetAtTime(m ? 0 : vol, now, 0.1);
    if (m) return;
    const G = cur.gloom, D = cur.dream, T = cur.threat;
    L.drone.gain.setTargetAtTime(0.05 * G + 0.03 * T, now, 0.5);
    L.wind.gain.setTargetAtTime(0.09 * G, now, 0.5); L.wind2.gain.setTargetAtTime(0.05 * G, now, 0.5);
    if ((tWind -= dt) <= 0) { tWind = 1.5 + Math.random() * 3; L.windF.frequency.setTargetAtTime(280 + Math.random() * 700, now, 1.2); }
    L.pad.gain.setTargetAtTime(0.025 * D, now, 0.8);
    L.dOs.forEach((o, i) => o.detune.setTargetAtTime(-T * 200 + i * 7, now, 1));    // quái gần: ù trầm xuống
    const far = (n, v) => play(n, { vol: v, pan: Math.random() * 1.6 - 0.8, pitch: 0.85 + Math.random() * 0.3 });
    if (G > 0.35 && (tCrow -= dt) <= 0) { tCrow = 9 + Math.random() * 16; far("crow", 0.25 * G); }
    if (G > 0.45 && (tMoan -= dt) <= 0) { tMoan = 11 + Math.random() * 18; far("moan", 0.4 * G); }
    if (G > 0.55 && (tHowl -= dt) <= 0) { tHowl = 16 + Math.random() * 22; far("howl", 0.2 * G); }
    if (D > 0.3 && (tChime -= dt) <= 0) { tChime = 1.2 + Math.random() * 3; play("chime", { vol: 0.35 * D, pan: Math.random() * 1.4 - 0.7 }); }
    if (T > 0.25 && (tBeat -= dt) <= 0) { tBeat = 60 / (62 + T * 60); play("beat", { vol: 0.25 + 0.4 * T }); }
  }
  return { start, update, play, get ready() { return !!ctx; }, get level() { return { ...cur }; } };
}
