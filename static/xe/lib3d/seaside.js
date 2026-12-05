// Thư viện bờ biển: mặt biển có sóng lấp lánh, bọt sóng xô vào bờ, dù che nắng, ghế nằm, khăn tắm, thuyền buồm, hải đăng, hải âu.
//   const sea = createSeaside();
//   sea.seaMat                 -> vật liệu mặt biển (cần màu theo đỉnh: xanh ngọc sát bờ -> xanh đậm ngoài khơi; sóng vẽ bằng pháp tuyến theo từng điểm ảnh)
//   sea.foamMat                -> vật liệu bọt sóng; uv.x = khoảng cách tới mép nước (m, dương = ra biển)
//   sea.seaColor(d)            -> màu nước ở khoảng cách d (m) tính từ mép nước
//   umbrella(rand), chair(), towel(rand), boat(rand), lighthouse(), sea.gulls -> các mẫu vật (gốc ở mặt đất / mặt nước, mặt hướng +x)
//   sea.update(dt, t, at, show) mỗi khung hình: sóng chạy, thuyền nhấp nhô, hải âu bay quanh điểm nhìn at (show: đang ở vùng biển)
import { THREE, box, cyl, cone } from "../../lib3d/core.js";

const mat = (color, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough });
const NEAR = new THREE.Color(0x3cc7c4), MID = new THREE.Color(0x168fb8), DEEP = new THREE.Color(0x0b4a86), FOAM = new THREE.Color(1, 1, 1);
// đổi bảng màu nước (gọi TRƯỚC khi dựng biển): vd tận thế nước đục bùn - setSeaPalette(0x8a7a5c, 0x5e5a46, 0x363a30, 0xb8ab90)
export function setSeaPalette(near, mid, deep, foam = 0xffffff) { NEAR.set(near); MID.set(mid); DEEP.set(deep); FOAM.set(foam); }

// Sóng: tổng 4 sóng sin theo các hướng khác nhau -> đạo hàm để nghiêng pháp tuyến (mặt nước gợn, bắt nắng lấp lánh)
const WAVE_GLSL = `
uniform float uTime;
varying vec3 vWPos;
vec2 waveGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  vec4 D = vec4(0.8, 0.6, -0.4, 0.9);
  float k1 = 0.16, k2 = 0.27, k3 = 0.55, k4 = 1.1;
  vec2 d1 = normalize(vec2(1.0, 0.35)), d2 = normalize(vec2(0.6, -1.0)), d3 = normalize(vec2(-0.7, 0.5)), d4 = normalize(vec2(0.2, 1.0));
  g += d1 * k1 * 0.35 * cos(dot(d1, p) * k1 + t * 1.1);
  g += d2 * k2 * 0.18 * cos(dot(d2, p) * k2 + t * 1.6);
  g += d3 * k3 * 0.07 * cos(dot(d3, p) * k3 + t * 2.3);
  g += d4 * k4 * 0.03 * cos(dot(d4, p) * k4 + t * 3.1);
  return g;
}`;

export function createSeaside() {
  const uTime = { value: 0 };
  // ---------- Mặt biển ----------
  const seaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.15, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  seaMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + WAVE_GLSL)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec2 wg = waveGrad(vWPos.xz, uTime);
        float fade = 1.0 - smoothstep(250.0, 900.0, length(vWPos - cameraPosition));   // ở xa sóng nhỏ dần (đỡ nhiễu)
        vec3 nW = normalize(vec3(-wg.x * fade, 1.0, -wg.y * fade));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`);
  };
  const seaColor = (d) => (d < 40 ? NEAR.clone().lerp(MID, Math.max(0, d) / 40) : MID.clone().lerp(DEEP, Math.min(1, (d - 40) / 260)));

  // ---------- Bọt sóng: các vệt trắng chạy từ ngoài vào bờ, dày nhất sát mép nước ----------
  const foamMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uFoam: { value: FOAM.clone() } }]),
    vertexShader: `varying vec2 vUv;\n#include <fog_pars_vertex>\nvoid main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `uniform float uTime; uniform vec3 uFoam; varying vec2 vUv;\n#include <fog_pars_fragment>\nvoid main() {
      float d = vUv.x, along = vUv.y;
      float wob = sin(along * 0.11 + uTime * 0.7) * 1.2 + sin(along * 0.037 - uTime * 0.4) * 2.0;
      float ph = fract((d + wob) / 7.0 + uTime * 0.13);                      // các lớp sóng tiến vào bờ
      float line = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.1, 0.35, ph));
      float shore = 1.0 - smoothstep(0.0, 3.5, d + wob * 0.3 - sin(uTime * 0.9) * 1.2);   // bọt dày sát mép, xô lên rút xuống
      float a = max(line * (1.0 - smoothstep(4.0, 26.0, d)) * 0.85, shore * 0.9);
      gl_FragColor = vec4(uFoam, a);
      #include <fog_fragment>
    }`,
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });

  // ---------- Hải âu: hình chữ V vỗ cánh, bay vòng quanh trên đầu ----------
  const gulls = new THREE.Group();
  const gullMat = mat(0xf8f9fa, 0.8), tipMat = mat(0x343a40, 0.8);
  const birds = [];
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Group();
    b.add(box(0.5, 0.12, 0.14, gullMat, 0, 0, 0));
    const wings = [-1, 1].map((s) => {
      const w = new THREE.Group();
      w.add(box(0.28, 0.03, 0.75, gullMat, 0, 0, s * 0.38));
      w.add(box(0.2, 0.03, 0.2, tipMat, -0.03, 0, s * 0.82));
      b.add(w);
      return w;
    });
    b.userData = { wings, r: 14 + Math.random() * 22, h: 12 + Math.random() * 14, sp: (0.25 + Math.random() * 0.25) * (Math.random() < 0.5 ? 1 : -1), a: Math.random() * 7, ph: Math.random() * 7 };
    birds.push(b); gulls.add(b);
  }
  gulls.visible = false;
  const boats = new Set();

  return {
    seaMat, foamMat, seaColor, gulls, boats,
    update(dt, t, at, show) {
      uTime.value = t; foamMat.uniforms.uTime.value = t;
      boats.forEach((b) => { b.position.y = b.userData.y + Math.sin(t * 1.3 + b.userData.ph) * 0.25; b.rotation.x = Math.sin(t * 0.9 + b.userData.ph) * 0.06; b.position.x += b.userData.vx * dt; b.position.z += b.userData.vz * dt; });
      gulls.visible = show;
      if (!show) return;
      gulls.position.set(at.x, at.y, at.z);
      birds.forEach((b) => {
        const u = b.userData;
        u.a += u.sp * dt;
        b.position.set(Math.cos(u.a) * u.r, u.h + Math.sin(t * 0.6 + u.ph) * 2, Math.sin(u.a) * u.r);
        b.rotation.y = -u.a + (u.sp > 0 ? 0 : Math.PI);
        const flap = Math.sin(t * 7 + u.ph) * 0.45;
        u.wings.forEach((w, k) => { w.rotation.x = (k ? -1 : 1) * flap; });
      });
    },
  };
}

// Dù che nắng sọc 2 màu + chân dù
export function umbrella(rand) {
  const g = new THREE.Group();
  const C = [[0xe63946, 0xf1faee], [0x1d70b8, 0xffffff], [0xffb703, 0xfb8500], [0x2a9d8f, 0xe9c46a]][Math.floor(rand() * 4)];
  g.add(cyl(0.04, 2.4, mat(0xd8dee4, 0.3), 0, 1.2, 0, { seg: 6 }));
  for (let k = 0; k < 8; k++) {
    const seg = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.55, 3, 1, true, (k / 8) * Math.PI * 2, Math.PI / 4), new THREE.MeshStandardMaterial({ color: C[k % 2], roughness: 0.7, side: THREE.DoubleSide }));
    seg.position.y = 2.35;
    g.add(seg);
  }
  g.rotation.z = (rand() - 0.5) * 0.15;
  return g;
}
// Ghế nằm phơi nắng
export function chair(color = 0xf8f9fa) {
  const g = new THREE.Group(), m = mat(color, 0.5), leg = mat(0x8d99ae, 0.4);
  g.add(box(1.3, 0.06, 0.6, m, 0, 0.35, 0));
  const A = 0.8, back = box(0.6, 0.06, 0.6, m, -0.65 - 0.3 * Math.cos(A), 0.35 + 0.3 * Math.sin(A), 0);   // tựa lưng nối liền đầu ghế, dựng nghiêng lên
  back.rotation.z = -A; g.add(back);
  [[-0.55, -0.25], [-0.55, 0.25], [0.55, -0.25], [0.55, 0.25]].forEach(([x, z]) => g.add(box(0.05, 0.35, 0.05, leg, x, 0.17, z)));
  return g;
}
// Khăn tắm trải trên cát
export function towel(rand) {
  return box(1.8, 0.02, 0.9, mat([0xff006e, 0x3a86ff, 0xffbe0b, 0x8338ec][Math.floor(rand() * 4)], 0.9), 0, 0.02, 0);
}
// Thuyền buồm: thân thuyền thon, cột buồm, buồm tam giác
export function boat(rand) {
  const g = new THREE.Group(), hullC = [0xffffff, 0xe63946, 0x1d3557, 0xf4a261][Math.floor(rand() * 4)];
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 6, 10, 1, false, 0, Math.PI), mat(hullC, 0.5));
  hull.rotation.set(0, 0, Math.PI / 2); hull.rotation.x = Math.PI;
  hull.position.y = 0.6;
  g.add(hull);
  g.add(box(5.6, 0.08, 1.6, mat(0xc68b59, 0.7), 0, 0.62, 0));
  g.add(cyl(0.06, 6, mat(0xdee2e6, 0.4), 0.4, 3.6, 0, { seg: 6 }));
  const sail = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, 5.2), new THREE.Vector2(-2.8, 0)]);
  const sm = new THREE.Mesh(new THREE.ShapeGeometry(sail), new THREE.MeshStandardMaterial({ color: rand() < 0.5 ? 0xffffff : 0xffd166, roughness: 0.8, side: THREE.DoubleSide }));
  sm.position.set(0.35, 1.1, 0.05);
  g.add(sm);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// Hải đăng sọc đỏ trắng trên mỏm đá; đèn trên đỉnh (vật liệu lampMat sáng khi tối)
export function lighthouse(lampMat) {
  const g = new THREE.Group();
  const c = document.createElement("canvas"); c.width = 8; c.height = 64;
  const x = c.getContext("2d"); for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? "#f8f9fa" : "#d62828"; x.fillRect(0, i * 64 / 6, 8, 64 / 6 + 1); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const rock = mat(0x6c6f73, 0.95);
  for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(2 + (i % 3), 0), rock); r.position.set(Math.cos(i * 0.7) * (3 + i % 4), 0.3 + (i % 2) * 0.6, Math.sin(i * 0.7) * (3 + i % 4)); r.rotation.set(i, i * 2, i * 3); g.add(r); }
  g.add(cyl(4.2, 1.6, rock, 0, 1.2, 0, { seg: 10 }));
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.3, 16, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  tower.position.y = 10; g.add(tower);
  g.add(cyl(2.1, 0.3, mat(0x343a40, 0.4), 0, 18.15, 0, { seg: 18 }));
  g.add(cyl(1.25, 1.8, new THREE.MeshStandardMaterial({ color: 0xbfe3f0, roughness: 0.1, transparent: true, opacity: 0.5 }), 0, 19.2, 0, { seg: 14 }));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), lampMat || mat(0xfff3b0)).translateY(19.2));
  g.add(cone(1.6, 1.4, mat(0xd62828, 0.5), 0, 20.8, 0, 14));
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
