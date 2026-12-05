// Âm thanh tạo bằng Web Audio của trình duyệt (không cần file âm thanh): tiếng máy xe, tiếng mưa, tiếng gió, sấm, còi.
//   import { createSound } from "static/sound.js";
//   const snd = createSound();                  // trình duyệt chỉ cho phát tiếng sau khi người dùng bấm / gõ phím -> tự bật lúc đó
//   snd.engine("truck" | "car" | "bike" | "ev") -> đổi kiểu tiếng máy (xe tải trầm, xe con vừa, xe máy rè, xe điện rít nhẹ)
//   snd.update({ speed, top, throttle, rain, wind }) -> mỗi khung hình: speed m/s, top = tốc độ tối đa, throttle -1..1, rain / wind 0..1
//   snd.thunder(delay, power)   -> sấm nổ sau delay giây (sét ở xa thì nghe chậm hơn và nhỏ hơn), power 0..1
//   snd.horn()                  -> bíp bíp
//   snd.roar(power, pitch, dur) -> tiếng gầm quái vật (gằn rè trầm, cao dần rồi tắt); pitch > 1 là con nhỏ / tiếng cao hơn
//   snd.breath(style, dur)      -> tiếng phun: "fire" / "darkfire" phừng phừng lách tách, "ice" xì buốt lạnh có tiếng băng lanh canh
//   snd.flap(power)             -> tiếng đập cánh phập trầm
//   snd.stomp(power)            -> tiếng dậm chân thình thịch của quái vật khổng lồ
//   snd.kaijuRoar(power, pitch, dur) -> tiếng gầm quái vật khổng lồ: gằn trầm + rít cao vút
//   snd.atomicCharge(dur, pitch) / snd.atomicBeam(dur, pitch) -> tiếng tụ lực (ù rền, rít vút lên, điện xẹt) / tiếng phun tia nguyên tử
//   snd.muted = true / false    (nhớ trên máy này)
//   createSound({ ctx, out, engine: false }) -> dùng chung AudioContext có sẵn, phát ra nút out (vd kênh có to nhỏ / trái phải theo chỗ đứng -
//     battle_sound.js), không dựng tiếng máy xe / mưa / gió (chỉ dùng tiếng gầm, phun, đập cánh, dậm chân...)
const ENGINES = {
  //        tiếng máy: tần số lúc chạy không -> lúc chạy nhanh nhất, độ mở lọc âm, độ to, dạng sóng
  truck: { f0: 30, f1: 92, cut0: 380, cut1: 1300, vol: 0.08, wave: "sawtooth" },
  car: { f0: 46, f1: 170, cut0: 600, cut1: 2200, vol: 0.055, wave: "sawtooth" },
  bike: { f0: 70, f1: 270, cut0: 900, cut1: 3200, vol: 0.04, wave: "square" },
  ev: { f0: 160, f1: 820, cut0: 1500, cut1: 4000, vol: 0.018, wave: "sine" },
};

export function createSound({ ctx: shared = null, out = null, engine: withEngine = true } = {}) {
  let ctx = null, master = null, nodes = null, kind = "truck";
  let muted = false;
  if (!shared) try { muted = localStorage.getItem("snd-muted") === "1"; } catch {}

  // Tiếng ồn trắng dài 2 giây, phát lặp: nguyên liệu cho tiếng mưa, gió, lốp, sấm
  function noiseBuffer() {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function noiseSource() { const s = ctx.createBufferSource(); s.buffer = nodes.noise; s.loop = true; s.start(); return s; }
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
  const filter = (type, freq, Q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; return f; };
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };

  function start() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !shared) return;
    ctx = shared ?? new AC();
    master = gain(muted ? 0 : shared ? 1 : 0.8);
    master.connect(out ?? ctx.destination);
    nodes = { noise: shared?.__noise ?? noiseBuffer() };
    if (shared) shared.__noise = nodes.noise;                        // dùng chung 1 đoạn ồn trắng cho mọi con
    if (!withEngine) return;
    // Mưa: tiếng rào rào (ồn trắng lọc bỏ âm trầm)
    nodes.rain = gain();
    chain(noiseSource(), filter("highpass", 900), filter("lowpass", 7000), nodes.rain, master);
    // Gió: ồn lọc hẹp, tần số lọc dao động chậm -> vù... vù...
    nodes.windF = filter("bandpass", 420, 0.9);
    nodes.wind = gain();
    chain(noiseSource(), nodes.windF, nodes.wind, master);
    // Lốp xe lăn trên đường: ồn trầm, to dần theo tốc độ
    nodes.tire = gain();
    chain(noiseSource(), filter("lowpass", 380), nodes.tire, master);
    // Máy xe: 2 dao động (âm chính + âm cao gấp đôi lệch nhẹ) + 1 âm trầm nửa tần số -> lọc -> độ to
    nodes.engF = filter("lowpass", 600, 1.2);
    nodes.eng = gain();
    chain(nodes.engF, nodes.eng, master);
    nodes.osc = [1, 2.01, 0.5].map((m, i) => {
      const o = ctx.createOscillator(), g = gain([0.6, 0.25, 0.5][i]);
      o.start(); chain(o, g, nodes.engF);
      return { o, m };
    });
    engine(kind);
  }
  if (shared) start();
  else ["pointerdown", "keydown", "touchstart"].forEach((ev) => window.addEventListener(ev, start, { passive: true }));

  function engine(k) {
    kind = ENGINES[k] ? k : "truck";
    if (!ctx || !nodes.osc) return;
    nodes.osc.forEach(({ o }, i) => { o.type = i === 2 ? "sine" : ENGINES[kind].wave; });
  }

  let t = 0;
  function update({ speed = 0, top = 25, throttle = 0, rain = 0, wind = 0 } = {}, dt = 1 / 60) {
    if (!ctx || ctx.state !== "running" || !nodes.osc) return;
    t += dt;
    const E = ENGINES[kind], now = ctx.currentTime, k = Math.min(1, Math.abs(speed) / Math.max(5, top));
    const load = Math.max(0, throttle) * 0.35, f = E.f0 + (E.f1 - E.f0) * Math.min(1, k + load * 0.3);
    nodes.osc.forEach(({ o, m }) => o.frequency.setTargetAtTime(f * m, now, 0.08));
    nodes.engF.frequency.setTargetAtTime(E.cut0 + (E.cut1 - E.cut0) * Math.min(1, k + load), now, 0.1);
    nodes.eng.gain.setTargetAtTime(E.vol * (0.55 + 0.45 * k + load), now, 0.1);
    nodes.tire.gain.setTargetAtTime(0.035 * k, now, 0.2);
    nodes.rain.gain.setTargetAtTime(0.22 * rain, now, 0.5);
    const gust = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
    nodes.wind.gain.setTargetAtTime(0.32 * wind * gust, now, 0.3);
    nodes.windF.frequency.setTargetAtTime(300 + 260 * gust + 300 * wind, now, 0.4);
  }

  // Sấm: ồn lọc trầm, nổ nhanh rồi rền dài; sét gần (power lớn) thêm tiếng "rắc" cao
  function thunder(delay = 1, power = 0.7) {
    if (!ctx || ctx.state !== "running") return;
    const at = ctx.currentTime + delay, g = gain(0), f = filter("lowpass", 160 + 260 * power);
    chain(noiseSource(), f, g, master);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime((0.9 + 0.5 * power * power) * power, at + 0.06);   // sét càng gần càng nổ to
    g.gain.setTargetAtTime(0.35 * power, at + 0.25, 0.3);
    g.gain.setTargetAtTime(0, at + 1.2, 1.1);
    f.frequency.setTargetAtTime(90, at + 0.3, 1.2);
    if (power > 0.6) {
      const c = gain(0);
      chain(noiseSource(), filter("highpass", 1500), c, master);
      c.gain.setValueAtTime(0, at); c.gain.linearRampToValueAtTime(0.5 * power, at + 0.01); c.gain.setTargetAtTime(0, at + 0.03, 0.08);
    }
  }
  // Ồn trắng phát 1 lần trong dur giây (tự tắt)
  function noiseOnce(at, dur) { const s2 = ctx.createBufferSource(); s2.buffer = nodes.noise; s2.loop = true; s2.start(at); s2.stop(at + dur); return s2; }
  // Gầm: 3 dao động răng cưa trầm lệch nhẹ -> rung gằn (biến điệu 26 Hz) -> méo tiếng cho rè -> lọc; thêm hơi thở khàn (ồn lọc dải giữa)
  function roar(power = 1, pitch = 1, dur = 2.4) {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, out = gain(0), lp = filter("lowpass", 700 * pitch, 0.8), sh = ctx.createWaveShaper();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 255 * 2 - 1) * 3); sh.curve = curve;
    const am = gain(0.6), lfo = ctx.createOscillator(), lfoG = gain(0.4);
    lfo.frequency.value = 26; chain(lfo, lfoG); lfoG.connect(am.gain);
    chain(am, sh, lp, out, master);
    const base = 60 * pitch;
    [1, 1.008, 2.01].forEach((m, i) => {
      const o = ctx.createOscillator(), g2 = gain(i === 2 ? 0.3 : 0.5);
      o.type = "sawtooth";
      o.frequency.setValueAtTime(base * m * 0.8, now); o.frequency.linearRampToValueAtTime(base * m * 1.3, now + dur * 0.3); o.frequency.linearRampToValueAtTime(base * m * 0.7, now + dur);
      chain(o, g2, am); o.start(now); o.stop(now + dur + 0.3);
    });
    lfo.start(now); lfo.stop(now + dur + 0.3);
    const nz = gain(0); chain(noiseOnce(now, dur + 0.3), filter("bandpass", 650 * pitch, 1.1), nz, out);
    nz.gain.setValueAtTime(0, now); nz.gain.linearRampToValueAtTime(0.7, now + 0.3); nz.gain.setTargetAtTime(0, now + dur - 0.6, 0.3);
    lp.frequency.setValueAtTime(500 * pitch, now); lp.frequency.linearRampToValueAtTime(1700 * pitch, now + dur * 0.35); lp.frequency.linearRampToValueAtTime(450 * pitch, now + dur);
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(0.55 * power, now + 0.25); out.gain.setTargetAtTime(0, now + dur - 0.5, 0.25);
  }
  // Gầm kiểu quái vật khổng lồ: tiếng gằn trầm (roar) + tiếng rít cao vút như kim loại cọ xát: 2 răng cưa ~420 Hz lệch nhẹ, rung giọng 7 Hz,
  // méo tiếng, lọc qua 2 dải cộng hưởng (như cổ họng); cao dần lên rồi chùng xuống khàn đặc
  function kaijuRoar(power = 1, pitch = 0.8, dur = 3) {
    if (!ctx || ctx.state !== "running") return;
    roar(power * 0.8, pitch * 0.85, dur);
    const now = ctx.currentTime, out = gain(0), mix = gain(1), sh = ctx.createWaveShaper();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 255 * 2 - 1) * 4); sh.curve = curve;
    const bp1 = filter("bandpass", 900 * pitch, 4), bp2 = filter("bandpass", 1900 * pitch, 5);
    const vib = ctx.createOscillator(), vibG = gain(9 * pitch);
    vib.frequency.value = 7; chain(vib, vibG);
    [1, 1.012].forEach((m) => {
      const o = ctx.createOscillator(), f0 = 420 * pitch * m;
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f0 * 0.7, now); o.frequency.linearRampToValueAtTime(f0 * 1.15, now + dur * 0.25);
      o.frequency.linearRampToValueAtTime(f0, now + dur * 0.7); o.frequency.linearRampToValueAtTime(f0 * 0.72, now + dur);
      vibG.connect(o.frequency); chain(o, mix); o.start(now); o.stop(now + dur + 0.3);
    });
    vib.start(now); vib.stop(now + dur + 0.3);
    chain(mix, sh); sh.connect(bp1); sh.connect(bp2); bp1.connect(out); bp2.connect(out); out.connect(master);
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(0.3 * power, now + 0.35);
    out.gain.setValueAtTime(0.3 * power, now + dur * 0.6); out.gain.setTargetAtTime(0, now + dur - 0.5, 0.3);
  }
  // Tụ lực tia nguyên tử: tiếng ù trầm rền to dần + tiếng rít cao vút lên dần + điện xẹt lách tách dày dần
  function atomicCharge(dur = 2.4, pitch = 0.8) {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, out = gain(0);
    chain(out, master);
    const hum = ctx.createOscillator(), hg = gain(0.5);
    hum.type = "sawtooth"; hum.frequency.setValueAtTime(45 * pitch, now); hum.frequency.linearRampToValueAtTime(70 * pitch, now + dur);
    chain(hum, filter("lowpass", 300), hg, out); hum.start(now); hum.stop(now + dur + 0.2);
    const wh = ctx.createOscillator(), wg = gain(0);
    wh.type = "sine"; wh.frequency.setValueAtTime(300 * pitch, now); wh.frequency.exponentialRampToValueAtTime(2400 * pitch, now + dur);
    chain(wh, wg, out); wh.start(now); wh.stop(now + dur + 0.2);
    wg.gain.setValueAtTime(0, now); wg.gain.linearRampToValueAtTime(0.12, now + dur);
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(0.5, now + dur); out.gain.setTargetAtTime(0, now + dur, 0.05);
    for (let tt = 0.2; tt < dur; tt += 0.03 + 0.25 * (1 - tt / dur) * Math.random()) {   // điện xẹt: thưa rồi dày dần
      const at = now + tt, g2 = gain(0);
      chain(noiseOnce(at, 0.04), filter("highpass", 2500), g2, master);
      g2.gain.setValueAtTime(0.15 * (tt / dur) * Math.random(), at); g2.gain.setTargetAtTime(0, at + 0.004, 0.01);
    }
  }
  // Phun tia nguyên tử: luồng ồn dày gầm rú (trầm + dải giữa) + tiếng rít điện cao rung, nổ dội trầm lúc bắt đầu
  function atomicBeam(dur = 3, pitch = 0.8) {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, out = gain(0);
    chain(out, master);
    chain(noiseOnce(now, dur + 0.6), filter("lowpass", 700), gain(1), out);
    chain(noiseOnce(now, dur + 0.6), filter("bandpass", 1600 * pitch, 1.5), gain(0.5), out);
    const o = ctx.createOscillator(), og = gain(0.12), lfo = ctx.createOscillator(), lg = gain(60 * pitch);
    o.type = "sawtooth"; o.frequency.value = 900 * pitch; lfo.frequency.value = 13; chain(lfo, lg); lg.connect(o.frequency);
    chain(o, filter("bandpass", 1400 * pitch, 3), og, out); o.start(now); o.stop(now + dur + 0.6); lfo.start(now); lfo.stop(now + dur + 0.6);
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(0.6, now + 0.08); out.gain.setValueAtTime(0.6, now + dur); out.gain.setTargetAtTime(0, now + dur, 0.2);
    const b = ctx.createOscillator(), bg = gain(0);                    // nổ dội trầm
    b.frequency.setValueAtTime(70, now); b.frequency.exponentialRampToValueAtTime(30, now + 0.6); chain(b, bg, master); b.start(now); b.stop(now + 0.9);
    bg.gain.setValueAtTime(0, now); bg.gain.linearRampToValueAtTime(0.6, now + 0.02); bg.gain.setTargetAtTime(0, now + 0.1, 0.2);
  }
  // Phun: lửa = ồn trầm phừng phừng + tiếng lách tách; băng = ồn cao xì buốt + tiếng băng lanh canh
  function breath(style = "fire", dur = 2.5) {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, ice = style === "ice", out = gain(0);
    chain(out, master);
    const a = gain(1), b = gain(0.6);
    chain(noiseOnce(now, dur + 0.5), filter(ice ? "highpass" : "lowpass", ice ? 2600 : 850), a, out);
    chain(noiseOnce(now, dur + 0.5), filter("bandpass", ice ? 1300 : 260, 0.9), b, out);
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(ice ? 0.32 : 0.5, now + 0.15); out.gain.setTargetAtTime(0, now + dur, 0.2);
    for (let tt = 0.1; tt < dur; tt += 0.04 + Math.random() * 0.12) {   // lách tách / lanh canh
      const at = now + tt, g2 = gain(0);
      if (ice) { const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = 2800 + Math.random() * 2600; chain(o, g2, master); o.start(at); o.stop(at + 0.15); g2.gain.setValueAtTime(0.03, at); g2.gain.setTargetAtTime(0, at + 0.01, 0.04); }
      else { chain(noiseOnce(at, 0.05), filter("highpass", 1800), g2, master); g2.gain.setValueAtTime(0.12 * Math.random(), at); g2.gain.setTargetAtTime(0, at + 0.005, 0.012); }
    }
  }
  // Đập cánh: luồng gió trầm phập + tiếng thịch rất trầm
  function flap(power = 1) {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, g2 = gain(0);
    chain(noiseOnce(now, 0.6), filter("lowpass", 320), g2, master);
    g2.gain.setValueAtTime(0, now); g2.gain.linearRampToValueAtTime(0.35 * power, now + 0.12); g2.gain.setTargetAtTime(0, now + 0.18, 0.12);
    const o = ctx.createOscillator(), g3 = gain(0);
    o.frequency.setValueAtTime(70, now); o.frequency.linearRampToValueAtTime(40, now + 0.3); chain(o, g3, master); o.start(now); o.stop(now + 0.5);
    g3.gain.setValueAtTime(0, now); g3.gain.linearRampToValueAtTime(0.25 * power, now + 0.08); g3.gain.setTargetAtTime(0, now + 0.12, 0.1);
  }
  // Dậm chân (quái vật khổng lồ): tiếng thình rất trầm tụt dần + ồn trầm dội đất + đất đá lạo xạo
  function stomp(power = 1) {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, o = ctx.createOscillator(), g1 = gain(0);
    o.frequency.setValueAtTime(62, now); o.frequency.exponentialRampToValueAtTime(26, now + 0.45); chain(o, g1, master); o.start(now); o.stop(now + 0.8);
    g1.gain.setValueAtTime(0, now); g1.gain.linearRampToValueAtTime(0.7 * power, now + 0.015); g1.gain.setTargetAtTime(0, now + 0.05, 0.16);
    const g2 = gain(0), f = filter("lowpass", 260);
    chain(noiseOnce(now, 1.2), f, g2, master);
    g2.gain.setValueAtTime(0, now); g2.gain.linearRampToValueAtTime(0.45 * power, now + 0.02); g2.gain.setTargetAtTime(0, now + 0.08, 0.3);
    f.frequency.setTargetAtTime(90, now + 0.05, 0.3);
    const g3 = gain(0);
    chain(noiseOnce(now + 0.05, 0.6), filter("bandpass", 1400, 0.7), g3, master);
    g3.gain.setValueAtTime(0, now + 0.05); g3.gain.linearRampToValueAtTime(0.06 * power, now + 0.08); g3.gain.setTargetAtTime(0, now + 0.15, 0.15);
  }
  // Còi: 2 nốt vuông chồng nhau, bíp 2 lần
  function horn() {
    if (!ctx || ctx.state !== "running") return;
    const g = gain(0), now = ctx.currentTime;
    chain(g, filter("lowpass", 2500), master);
    [415, 520].forEach((fr) => { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = fr; o.connect(g); o.start(now); o.stop(now + 0.75); });
    [[0, 0.22], [0.36, 0.7]].forEach(([a, b]) => { g.gain.setValueAtTime(0.12, now + a); g.gain.setValueAtTime(0, now + b); });
  }

  return {
    engine, update, thunder, horn, roar, kaijuRoar, atomicCharge, atomicBeam, breath, flap, stomp, start,
    get muted() { return muted; },
    set muted(v) {
      muted = !!v;
      try { localStorage.setItem("snd-muted", muted ? "1" : "0"); } catch {}
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
    },
  };
}
