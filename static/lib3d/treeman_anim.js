// ĐỘNG TÁC BẰNG CODE cho Người cây cổ thụ (mô hình Sketchfab chỉ có 1 động tác nhún tại chỗ -> trông như khúc gỗ trượt).
// 2026-11-20 người dùng: "quái chỉ đứng im, động tác húc húc, tay chân không di chuyển".
// Xoay từng xương (hông, đùi, gối, bàn chân, lưng, ngực, cổ, đầu, vai, cánh tay, khuỷu, cổ tay) mỗi khung, chồng lên tư thế gốc:
//   trục tính theo NGƯỜI CÂY (nhìn +Z): gật = quanh trục phải (chi đang chúc xuống -> đưa ra trước; lưng -> ngả ra sau),
//   dang = quanh trục trước (tay -> giơ ngang ra ngoài, dấu tự theo bên trái / phải), vặn = quanh trục đứng.
//   const A = createTreemanAnim(mon, { height });   mon = createMonster("treeman") (lib3d/monster.js)
//   A.move(v)      tốc độ đi (m/s) khung này -> bước đi / chạy (v > 6: chạy cúi người)
//   A.act(name)    1 lần: "swipe" quật tay phải (1,0 s, chạm đất 0,55) · "slam" 2 tay đập đất (1,9 s, chạm 1,3) · "root" cắm tay xuống đất (1,4 s, 0,9)
//                  "throw" ném 3 lần (1,9 s: 0,35 / 0,75 / 1,15) · "crouch" khom lấy đà (0,85 s) · "roar" gầm (1,6 s) · "flinch" giật khi trúng đòn
//   A.hold(name)   giữ: "heal" dang tay lên trời · "stun" gục lắc lư · "dead" khuỵu gục · null
//   A.update(dt)   gọi SAU mon.update (ghi đè xoay xương mà bộ trộn động tác vừa đặt)
import { THREE } from "./core.js";

const BONES = { hip: "hip_01", lt: "L_leg_02", lk: "L_knee_00", lf: "L_foot_03", rt: "R_leg_04", rk: "R_knee_05", rf: "R_foot_06",
  sp: "spine_07", ch: "chest_08", nk: "neck_041", hd: "head_042",
  ls: "L_shoulder_09", la: "L_arm_010", le: "L_elbow_011", lw: "L_wrist_012", rs: "R_shoulder_025", ra: "R_arm_026", re: "R_elbow_027", rw: "R_wrist_028" };
const AX_R = new THREE.Vector3(-1, 0, 0), AX_F = new THREE.Vector3(0, 0, 1), AX_U = new THREE.Vector3(0, 1, 0);   // nhìn +Z: bên phải là -X

// khoá hình: [[t, v], ...] -> nội suy mượt
const kf = (t, K) => {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) { const [a, va] = K[i - 1], [b, vb] = K[i], u = (t - a) / (b - a), s = u * u * (3 - 2 * u); return va + (vb - va) * s; }
  return K[K.length - 1][1];
};
// động tác 1 lần: dur + kênh { "xương.trục": khoá } (trục p = gật, r = dang ra ngoài, y = vặn) + "y" hạ thấp người (tỉ lệ chiều cao)
const ARMS_UP = (k) => ({ "la.p": k, "ra.p": k });
const ACTS = {
  swipe: { dur: 1.0, ch: {
    "ra.p": [[0, 0], [0.4, 2.6], [0.55, 0.45], [0.8, 0.45], [1, 0]], "re.p": [[0, 0], [0.4, 0.7], [0.55, 0.05], [1, 0]], "ra.r": [[0, 0], [0.4, 0.35], [0.55, 0.1], [1, 0]],
    "ch.p": [[0, 0], [0.4, 0.18], [0.55, -0.5], [0.8, -0.45], [1, 0]], "sp.y": [[0, 0], [0.4, -0.3], [0.55, 0.25], [1, 0]],
    "lk.p": [[0, 0], [0.55, -0.35], [1, 0]], "rk.p": [[0, 0], [0.55, -0.35], [1, 0]], "lt.p": [[0, 0], [0.55, 0.2], [1, 0]], "rt.p": [[0, 0], [0.55, 0.2], [1, 0]], "y": [[0, 0], [0.55, -0.025], [1, 0]] } },
  slam: { dur: 1.9, ch: {
    "la.p": [[0, 0], [0.85, 2.9], [1.3, 0.55], [1.6, 0.55], [1.9, 0]], "ra.p": [[0, 0], [0.85, 2.9], [1.3, 0.55], [1.6, 0.55], [1.9, 0]],
    "la.r": [[0, 0], [0.85, 0.25], [1.3, 0.05], [1.9, 0]], "ra.r": [[0, 0], [0.85, 0.25], [1.3, 0.05], [1.9, 0]],
    "le.p": [[0, 0], [0.85, 0.4], [1.3, 0], [1.9, 0]], "re.p": [[0, 0], [0.85, 0.4], [1.3, 0], [1.9, 0]],
    "ch.p": [[0, 0], [0.85, 0.3], [1.3, -0.6], [1.6, -0.55], [1.9, 0]], "sp.p": [[0, 0], [0.85, 0.12], [1.3, -0.3], [1.6, -0.3], [1.9, 0]], "hd.p": [[0, 0], [0.85, 0.25], [1.3, -0.1], [1.9, 0]],
    "lt.p": [[0, 0], [0.85, 0.1], [1.3, 0.5], [1.6, 0.5], [1.9, 0]], "rt.p": [[0, 0], [0.85, 0.1], [1.3, 0.5], [1.6, 0.5], [1.9, 0]],
    "lk.p": [[0, 0], [0.85, -0.2], [1.3, -0.8], [1.6, -0.8], [1.9, 0]], "rk.p": [[0, 0], [0.85, -0.2], [1.3, -0.8], [1.6, -0.8], [1.9, 0]],
    "y": [[0, 0], [0.85, 0.02], [1.3, -0.07], [1.6, -0.07], [1.9, 0]] } },
  root: { dur: 1.4, ch: {
    "la.p": [[0, 0], [0.5, 1.9], [0.9, 0.85], [1.2, 0.85], [1.4, 0]], "ra.p": [[0, 0], [0.5, 1.9], [0.9, 0.85], [1.2, 0.85], [1.4, 0]],
    "ch.p": [[0, 0], [0.5, 0.15], [0.9, -0.75], [1.2, -0.75], [1.4, 0]], "sp.p": [[0, 0], [0.9, -0.4], [1.2, -0.4], [1.4, 0]],
    "lt.p": [[0, 0], [0.9, 0.45], [1.2, 0.45], [1.4, 0]], "rt.p": [[0, 0], [0.9, 0.45], [1.2, 0.45], [1.4, 0]],
    "lk.p": [[0, 0], [0.9, -0.7], [1.2, -0.7], [1.4, 0]], "rk.p": [[0, 0], [0.9, -0.7], [1.2, -0.7], [1.4, 0]], "y": [[0, 0], [0.9, -0.06], [1.2, -0.06], [1.4, 0]] } },
  throw: { dur: 1.9, ch: {                                                // phải - trái - phải
    "ra.p": [[0, 0], [0.22, 2.7], [0.35, 1.1], [0.5, 0.3], [0.62, 0.3], [0.95, 2.7], [1.15, 1.1], [1.4, 0.3], [1.9, 0]], "re.p": [[0, 0], [0.22, 0.8], [0.35, 0.1], [0.95, 0.8], [1.15, 0.1], [1.9, 0]],
    "la.p": [[0, 0], [0.4, 0.2], [0.62, 2.7], [0.75, 1.1], [0.95, 0.3], [1.9, 0]], "le.p": [[0.4, 0], [0.62, 0.8], [0.75, 0.1], [1.9, 0]],
    "sp.y": [[0, 0], [0.22, -0.35], [0.35, 0.3], [0.62, 0.35], [0.75, -0.3], [0.95, -0.35], [1.15, 0.3], [1.9, 0]],
    "ch.p": [[0, 0], [0.22, 0.15], [0.35, -0.3], [0.62, 0.15], [0.75, -0.3], [0.95, 0.15], [1.15, -0.3], [1.9, 0]] } },
  crouch: { dur: 0.85, keep: true, ch: {
    "ch.p": [[0, 0], [0.6, -0.35]], "sp.p": [[0, 0], [0.6, -0.2]], "la.p": [[0, 0], [0.6, -0.55]], "ra.p": [[0, 0], [0.6, -0.55]],
    "lt.p": [[0, 0], [0.6, 0.35]], "rt.p": [[0, 0], [0.6, 0.35]], "lk.p": [[0, 0], [0.6, -0.6]], "rk.p": [[0, 0], [0.6, -0.6]], "hd.p": [[0, 0], [0.6, 0.25]], "y": [[0, 0], [0.6, -0.05]] } },
  roar: { dur: 1.6, shake: true, ch: {
    "ch.p": [[0, 0], [0.3, 0.42], [1.3, 0.42], [1.6, 0]], "hd.p": [[0, 0], [0.3, 0.5], [1.3, 0.5], [1.6, 0]],
    "la.r": [[0, 0], [0.3, 1.25], [1.3, 1.25], [1.6, 0]], "ra.r": [[0, 0], [0.3, 1.25], [1.3, 1.25], [1.6, 0]], "la.p": [[0, 0], [0.3, 0.35], [1.6, 0]], "ra.p": [[0, 0], [0.3, 0.35], [1.6, 0]],
    "le.p": [[0, 0], [0.3, 0.6], [1.3, 0.6], [1.6, 0]], "re.p": [[0, 0], [0.3, 0.6], [1.3, 0.6], [1.6, 0]] } },
  flinch: { dur: 0.35, add: true, ch: { "ch.p": [[0, 0], [0.08, 0.14], [0.35, 0]], "hd.p": [[0, 0], [0.08, 0.15], [0.35, 0]] } },
};
const HOLDS = {
  heal: (t) => ({ "la.p": 1.5, "ra.p": 1.5, "la.r": 1.1, "ra.r": 1.1, "le.p": 0.2, "re.p": 0.2, "ch.p": 0.28 + 0.04 * Math.sin(t * 2), "hd.p": 0.45, "sp.y": 0.06 * Math.sin(t * 1.3) }),
  stun: (t) => ({ "ch.p": -0.3, "sp.p": -0.15, "hd.p": -0.55, "la.p": 0.15, "ra.p": 0.15, "sp.y": 0.18 * Math.sin(t * 4), "ch.r": 0.08 * Math.sin(t * 5.3), "lk.p": -0.3, "rk.p": -0.3, "lt.p": 0.15, "rt.p": 0.15, y: -0.02 }),
  dead: () => ({ "lt.p": 0.9, "rt.p": 0.9, "lk.p": -1.5, "rk.p": -1.5, "ch.p": -0.5, "sp.p": -0.3, "hd.p": -0.6, "la.p": 0.3, "ra.p": 0.3, "la.r": 0.3, "ra.r": 0.3, y: -0.14 }),
};

export function createTreemanAnim(mon, { height = 12 } = {}) {
  let B = null, group = null, side = {};
  const bind = () => {
    group = mon.group; group.updateMatrixWorld(true);
    const gi = group.getWorldQuaternion(new THREE.Quaternion()).invert(), _v = new THREE.Vector3(), gm = new THREE.Matrix4().copy(group.matrixWorld).invert();
    B = {};
    for (const [k, n] of Object.entries(BONES)) {
      const b = group.getObjectByName(n); if (!b) continue;
      const C = gi.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion()));   // khung cha (tư thế gốc) so với người cây
      B[k] = { b, base: b.quaternion.clone(), C, Ci: C.clone().invert() };
      side[k] = Math.sign(b.getWorldPosition(_v).applyMatrix4(gm).x) || 1;                 // trái (+x) / phải (-x) -> dấu "dang ra"
    }
  };
  let phase = 0, wWalk = 0, vNow = 0, run = 0, act = null, actT = 0, fl = 0, flT = 0, hold = null, wHold = 0, holdT = 0, t = 0, ready = false;
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), P = {};
  const add = (k, v) => { P[k] = (P[k] ?? 0) + v; };
  return {
    move(v) { vNow = v; },
    act(name) { if (name === "flinch") { fl = 1; flT = 0; return; } act = ACTS[name] ? name : null; actT = 0; },
    hold(name) { if (name !== hold) { hold = name; holdT = 0; } },
    update(dt) {
      if (group !== mon.group) { ready = false; }
      if (!ready) { if (!mon.group.parent) return; bind(); ready = true; }
      t += dt; holdT += dt;
      for (const k in P) delete P[k];
      // đi / chạy
      const target = vNow > 0.25 ? 1 : 0; wWalk += (target - wWalk) * Math.min(1, dt * 6);
      run += ((vNow > 6 ? 1 : 0) - run) * Math.min(1, dt * 5);
      phase += dt * Math.max(vNow, 0.6 * wWalk) / (0.17 * height) * Math.PI;
      const s = Math.sin(phase), c = Math.cos(phase), A = (0.42 + 0.3 * run) * wWalk;
      add("lt.p", A * s); add("rt.p", -A * s);
      add("lk.p", -(0.75 + 0.4 * run) * wWalk * Math.max(0, c) - 0.08 * wWalk); add("rk.p", -(0.75 + 0.4 * run) * wWalk * Math.max(0, -c) - 0.08 * wWalk);
      add("lf.p", 0.25 * wWalk * Math.max(0, c)); add("rf.p", 0.25 * wWalk * Math.max(0, -c));
      add("la.p", -0.32 * s * wWalk * (1 - 0.6 * run) - 0.4 * run); add("ra.p", 0.32 * s * wWalk * (1 - 0.6 * run) - 0.4 * run);
      add("le.p", 0.3 * wWalk); add("re.p", 0.3 * wWalk);
      add("sp.y", 0.1 * s * wWalk); add("ch.p", -0.08 * wWalk - 0.35 * run); add("sp.p", -0.2 * run); add("hd.p", 0.2 * run);
      let y = Math.abs(c) * 0.012 * wWalk - 0.02 * run;
      // thở (đứng yên)
      add("ch.p", 0.035 * Math.sin(t * 1.3)); add("la.r", 0.07 + 0.03 * Math.sin(t * 1.3)); add("ra.r", 0.07 + 0.03 * Math.sin(t * 1.3)); add("hd.y", 0.12 * Math.sin(t * 0.37));
      // động tác 1 lần
      if (act) {
        const D = ACTS[act]; actT += dt;
        if (actT >= D.dur && !D.keep) act = null;
        else for (const [k, K] of Object.entries(D.ch)) { const v = kf(Math.min(actT, D.dur), K); if (k === "y") y += v; else add(k, v); }
        if (act && D.shake) add("ch.y", 0.05 * Math.sin(t * 40));
      }
      if (fl > 0) { flT += dt; for (const [k, K] of Object.entries(ACTS.flinch.ch)) add(k, kf(flT, K)); if (flT > 0.35) fl = 0; }
      // giữ
      wHold += ((hold ? 1 : 0) - wHold) * Math.min(1, dt * 5);
      if (hold && HOLDS[hold]) { const H = HOLDS[hold](holdT); for (const [k, v] of Object.entries(H)) { if (k === "y") y += v * wHold; else add(k, v * wHold); } }
      // áp lên xương
      for (const [k, bb] of Object.entries(B)) {
        const p = P[k + ".p"] ?? 0, r = (P[k + ".r"] ?? 0) * side[k], w = P[k + ".y"] ?? 0;
        if (!p && !r && !w) { bb.b.quaternion.copy(bb.base); continue; }
        q.setFromAxisAngle(AX_U, w).multiply(qa.setFromAxisAngle(AX_R, p)).multiply(qa.setFromAxisAngle(AX_F, r));
        bb.b.quaternion.copy(bb.Ci).multiply(q).multiply(bb.C).multiply(bb.base);
      }
      mon.body.position.y = y * height;
    },
  };
}
