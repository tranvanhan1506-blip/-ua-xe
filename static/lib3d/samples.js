// PHÁT ÂM THANH THU SẴN (file mp3) - 2026-11-25, người dùng: tiếng tự tạo nghe "chưa thật"
//   import { getSamples } from "static/lib3d/samples.js";
//   const SM = getSamples("static/vq/sfx/");   // dùng chung 1 bộ cho cả trang (gọi nhiều lần trả về cùng 1 bộ)
//   SM.play(tên, { vol = 1, pitch = 1, pan = 0, jitter = 0.08 })  -> true: đã phát file · false: chưa tải xong / không có -> bên gọi tự dùng tiếng tự tạo
//   SM.loop(tên) -> { set(vol, giây chuyển), stop() } : tiếng nền / nhạc lặp mãi, nối 2 lượt bằng chồng mờ 2,5 giây (khỏi nghe "cụp")
//   SM.has(tên) · SM.ctx · SM.out (nút âm lượng chung) · SM.setVolume(0..1) · SM.mute(bool)
//   Danh sách tên -> các file biến thể nằm trong <thư mục>/list.json (tools chuyển: scratchpad conv.py, nguồn ghi ở NGUON.md)
//   Trình duyệt chỉ cho phát sau lần chạm / bấm / phím đầu tiên -> tự mở khoá lúc đó. Tiếng ngắn tải dần lúc rảnh, tiếng dài tải khi cần.
const BANKS = new Map();

export function getSamples(base = "static/vq/sfx/") {
  if (BANKS.has(base)) return BANKS.get(base);
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, out = null, comp = null, list = null, vol = 1, muted = false;
  const bufs = new Map(), loading = new Map(), last = {};
  const GAP = { hit: 0.04, slash: 0.05, slashHeavy: 0.07, growl: 0.3, roar: 0.45, die: 0.1, swipe: 0.07, thud: 0.08, step: 0.12, stepGrass: 0.12, coin: 0.06 };
  let voices = 0;
  const MAX = 20;

  function boot() {
    if (ctx || !AC) { if (ctx?.state === "suspended") ctx.resume(); return; }
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    out = ctx.createGain(); out.gain.value = muted ? 0 : vol;
    comp.connect(out); out.connect(ctx.destination);
    api.ctx = ctx; api.out = comp;
    warm();
  }
  ["pointerdown", "keydown", "touchstart"].forEach((ev) => window.addEventListener(ev, boot, { passive: true }));

  const listP = fetch(base + "list.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((j) => { list = j; return j; });
  function load(file) {
    if (bufs.has(file)) return Promise.resolve(bufs.get(file));
    if (loading.has(file)) return loading.get(file);
    const p = fetch(base + file).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => new Promise((ok, bad) => ctx.decodeAudioData(ab, ok, bad)))     // kiểu gọi lại: Safari cũ không trả Promise
      .then((b) => { bufs.set(file, b); return b; })
      .catch((e) => { console.warn("Âm thanh: không nạp được", file, e); bufs.set(file, null); return null; });
    loading.set(file, p); return p;
  }
  // tải trước mọi tiếng ngắn (lúc rảnh, từng file một) - tiếng nền / nhạc để lúc cần mới tải
  async function warm() {
    await listP; if (!list || !ctx) return;
    const files = Object.entries(list).filter(([k]) => !/^(amb_|music_)/.test(k)).flatMap(([, v]) => v);
    for (const f of files) { await load(f); await new Promise((r) => setTimeout(r, 15)); }
  }
  const has = (name) => !!list?.[name]?.length;

  function play(name, { vol: v = 1, pitch = 1, pan = 0, jitter = 0.08 } = {}) {
    if (!ctx || ctx.state !== "running" || muted || !has(name)) return false;
    const ready = list[name].filter((f) => bufs.get(f));
    if (!ready.length) { list[name].forEach(load); return false; }
    const now = ctx.currentTime;
    if (GAP[name] && now - (last[name] ?? -9) < GAP[name]) return true;   // vừa phát xong: bỏ (coi như đã phát, khỏi chồng tiếng tự tạo)
    if (voices >= MAX || v < 0.01) return true;
    last[name] = now;
    const s = ctx.createBufferSource(); s.buffer = bufs.get(ready[(Math.random() * ready.length) | 0]);
    s.playbackRate.value = Math.max(0.3, pitch * (1 + (Math.random() * 2 - 1) * jitter));
    const g = ctx.createGain(); g.gain.value = Math.min(2, v);
    let node = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    s.connect(g); node.connect(comp);
    voices++; s.onended = () => { voices--; };
    s.start(now);
    return true;
  }

  // tiếng nền / nhạc lặp: 2 lượt chồng mờ ở chỗ nối
  function loop(name, { xfade = 2.5 } = {}) {
    const g0 = { gain: 0, want: 0 };
    let bus = null, timer = null, stopped = false, buf = null;
    async function begin() {
      await listP; if (!has(name) || !ctx) return;
      buf = await load(list[name][0]); if (!buf || stopped) return;
      bus = ctx.createGain(); bus.gain.value = g0.gain; bus.connect(comp);
      const one = (at, offset) => {
        if (stopped) return;
        const s = ctx.createBufferSource(), g = ctx.createGain(), L = buf.duration - offset, f = Math.min(xfade, buf.duration / 4);
        s.buffer = buf; s.connect(g); g.connect(bus);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + f);
        g.gain.setValueAtTime(1, at + L - f); g.gain.linearRampToValueAtTime(0, at + L);
        s.start(at, offset); s.stop(at + L + 0.05);
        const next = at + L - f;
        timer = setTimeout(() => one(next, 0), Math.max(0, (next - ctx.currentTime - 1) * 1000));
      };
      one(ctx.currentTime + 0.05, Math.random() * buf.duration * 0.5);   // bắt đầu giữa bài cho đỡ lặp lại y hệt mỗi lần vào
    }
    let started = false;
    return {
      set(v, sec = 1.5) {
        g0.want = v;
        if (!ctx || ctx.state !== "running") return;
        if (!started && v > 0.001) { started = true; begin(); }
        if (bus) { const t = ctx.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(v, t + sec); }
        g0.gain = v;
      },
      stop() { stopped = true; clearTimeout(timer); if (bus) { const t = ctx.currentTime; bus.gain.linearRampToValueAtTime(0, t + 0.5); } },
    };
  }

  const api = {
    play, loop, has, get ready() { return !!ctx && ctx.state === "running"; }, ctx: null, out: null,
    setVolume(v) { vol = v; if (out) out.gain.value = muted ? 0 : v; },
    mute(m) { muted = !!m; if (out) out.gain.value = muted ? 0 : vol; },
    unlock: boot,
  };
  BANKS.set(base, api);
  return api;
}
