// MẶT QUỶ KHÓI (tuyệt chiêu): bóng mặt quỷ Oni hiện ra từ khói đen sau lưng tướng - mờ ảo, âm u, quỷ dị - rồi tan.
// 2026-11-20 lần 3: khói đậm hơn 30 %, mắt / miệng chỉ gợi (không rõ) - nhìn vào hình dung ra mặt quỷ.
// 2026-11-20 người dùng chê bản mặt nạ đặc viền xanh "nhìn khá tệ" -> làm lại kiểu BÓNG MA KHÓI:
//   không có đường viền: mặt chỉ là chỗ khói dày hơn (khói cuộn, bốc lên), mép tan thành sợi khói kéo lên, dưới cằm tan dần;
//   hốc mắt + miệng là chỗ khói thưa (rỗng), trong hốc mắt 2 đốm sáng xanh nhạt chập chờn; lớp sương to phía sau tạo chiều sâu.
// Vẽ hoàn toàn bằng shader (không ảnh).
//   const MK = createSmokeMask(scene, { size: 8 });
//   MK.show(pos, dur)        // hiện ở pos (tâm mặt) trong dur giây (hiện dần 0,9 s, tan 0,9 s) - luôn quay về máy quay
//   MK.follow(pos)           // dời theo (vd bám sau lưng tướng đang bay)
//   MK.update(dt) · MK.hide() · MK.dispose()
import { THREE } from "./core.js";

const VS = `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `uniform float uT, uK, uD, uLayer, uSeed; uniform vec3 uCore, uEye; varying vec2 vUv;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return n3(p) * 0.5 + n3(p * 2.03 + 1.7) * 0.27 + n3(p * 4.1 + 5.3) * 0.15 + n3(p * 8.3 + 9.1) * 0.08; }
float ell(vec2 p, vec2 c, vec2 r, float a){ p -= c; float s = sin(a), co = cos(a); p = vec2(co * p.x + s * p.y, -s * p.x + co * p.y); return 1.0 - length(p / r); }
void main(){
  vec2 p = vUv; float T = uT + uSeed;
  // khói cuộn làm méo cả mặt (chậm, nặng nề)
  vec2 w = vec2(fbm(vec3(p * 1.5, T * 0.22)), fbm(vec3(p * 1.5 + 5.2, T * 0.22))) - 0.5;
  vec2 pw = p + w * 0.26; vec2 m = vec2(abs(pw.x), pw.y + 0.06 + 0.03 * sin(T * 0.6));
  // hình đầu + 2 sừng (chỉ dùng làm "chỗ khói dày", không vẽ viền)
  float jaw = mix(0.6, 1.0, smoothstep(-0.75, 0.15, m.y));
  float head = 1.0 - length(vec2(m.x / (0.55 * jaw), (m.y + 0.02) / 0.74));
  float horn = -1.0;
  for (int i = 0; i <= 28; i++) { float t = float(i) / 28.0;
    vec2 c = vec2(0.30 + 0.52 * t + 0.10 * t * t, 0.48 + 0.30 * t + 0.35 * t * t);
    horn = max(horn, 1.0 - length(m - c) / (0.13 * (1.0 - t * 0.85) + 0.012)); }
  float shape = max(head, horn * 0.55);
  // hốc mắt + miệng: khói thưa (rỗng)
  float eyeS = ell(m, vec2(0.22, 0.12), vec2(0.21, 0.08), -0.42);
  float lip = -0.40 + 0.55 * m.x * m.x;
  float mouthS = smoothstep(0.07, 0.0, abs(m.y - lip) - 0.055 * (1.0 - m.x / 0.4)) * step(m.x, 0.4);
  float voids = max(smoothstep(-0.25, 0.5, eyeS), mouthS * 0.6);   // chỉ thưa nhẹ: nhìn vào tự hình dung ra mặt
  // mật độ khói: cuộn + bốc lên
  float sm = fbm(vec3(p * 2.6 + vec2(0.0, -T * 0.35), T * 0.12));
  float sm2 = fbm(vec3(p * 6.5 + vec2(0.0, -T * 0.8), T * 0.3 + 4.0));
  float dens = smoothstep(-0.1, 0.45, shape + (sm - 0.5) * 0.7) * (0.25 + 0.75 * sm) * (0.6 + 0.7 * sm2);
  dens *= 1.0 - voids * 0.4;
  // sợi khói kéo lên từ mép đầu / sừng
  float streak = fbm(vec3(p.x * 5.5 + w.x * 2.0, p.y * 1.1 - T * 0.7, T * 0.2));
  float aura = smoothstep(-0.55, 0.0, shape) * smoothstep(0.5, 0.85, streak) * 0.55 * smoothstep(-0.6, 0.2, p.y);
  float a = min(1.0, max(dens, aura) * 1.3);                                // khói đậm hơn 30 %
  if (uLayer > 0.5) a = smoothstep(-0.7, 0.1, shape + (sm - 0.5) * 0.9) * smoothstep(0.3, 0.8, sm) * 0.45;   // lớp sương phía sau
  a *= smoothstep(-1.0, -0.35, p.y + (sm2 - 0.5) * 0.3);                   // dưới cằm tan dần thành khói
  a *= smoothstep(1.0, 0.75, length(p));                                   // không lộ mép tấm vẽ
  // hiện / tan: khói lấp dần theo nhiễu (uD 1 = chưa có .. 0 = đủ)
  a *= smoothstep(uD - 0.15, uD + 0.15, sm * 0.8 + 0.2) * uK;
  // màu: đen mực, chỗ khói loãng ngả xám lạnh
  vec3 col = mix(uCore, vec3(0.08, 0.09, 0.12), smoothstep(0.55, 0.1, dens)) * (0.7 + 0.5 * sm2);
  // mắt: 2 đốm sáng nhạt chập chờn trong hốc + quầng mờ
  vec2 ep = m - vec2(0.24, 0.11); ep = vec2(ep.x * 0.9 + ep.y * 0.4, ep.y - ep.x * 0.4);
  float pupil = exp(-dot(ep * vec2(1.0, 2.6), ep * vec2(1.0, 2.6)) * 140.0);
  float halo = exp(-dot(ep, ep) * 16.0);
  float flick = 0.65 + 0.35 * sin(T * 6.3 + sin(T * 1.7) * 3.0) * sin(T * 2.9 + 1.3);
  float ek = (1.0 - uLayer) * uK * smoothstep(0.6, 0.2, uD) * flick;
  col += uEye * (pupil * 0.45 + halo * 0.06) * ek;                          // mắt: chỉ ánh rất mờ, không rõ
  a = max(a, pupil * 0.25 * ek);
  if (a < 0.008) discard;
  gl_FragColor = vec4(col, min(1.0, a) * 0.9); }`;

export function createSmokeMask(scene, { size = 8, core = 0x020306, eye = 0x7fb4ff } = {}) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const T = { value: 0 }, K = { value: 0 }, D = { value: 1 };
  const mats = [];
  for (const [layer, sc, seed, z] of [[1, 1.45, 7.3, -0.6], [0, 1, 0, 0]]) {           // sương sau (to, loãng) + mặt khói
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uT: T, uK: K, uD: D, uLayer: { value: layer }, uSeed: { value: seed }, uCore: { value: new THREE.Color(core) }, uEye: { value: new THREE.Color(eye) } } });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * sc, size * sc), mat);
    mesh.position.z = z; mesh.renderOrder = -2 + (1 - layer); mesh.frustumCulled = false; group.add(mesh); mats.push(mat);
  }
  group.onBeforeRender = () => {};
  const look = (cam) => { group.quaternion.copy(cam.quaternion); group.updateMatrixWorld(true); };   // luôn quay về máy quay
  group.children[0].onBeforeRender = (r, s, cam) => look(cam);
  let t = 0, dur = 0;
  const MK = {
    mesh: group,
    show(pos, d = 3) { group.position.copy(pos); t = 0; dur = d; group.visible = true; },
    follow(pos) { group.position.lerp(pos, 0.2); },
    hide() { group.visible = false; },
    update(dt) {
      if (!group.visible) return;
      t += dt; T.value += dt;
      const kin = Math.min(1, t / 0.9), out = Math.max(0, (t - (dur - 0.9)) / 0.9);
      K.value = Math.min(1, t / 0.3); D.value = Math.max(1 - kin, out) * 1.05;
      group.scale.setScalar(0.9 + 0.1 * kin + out * 0.2);                   // phình nhẹ khi tan
      if (t >= dur) group.visible = false;
    },
    dispose() { group.removeFromParent(); for (const c of group.children) c.geometry.dispose(); for (const m of mats) m.dispose(); },
  };
  return MK;
}
