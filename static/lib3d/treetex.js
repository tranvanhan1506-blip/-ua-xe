// Dán ảnh cho cây vẽ hàng loạt (InstancedMesh) của terrain.js: vỏ cây cho thân / cành, chùm lá dày cho tán.
// Cây vẫn giữ màu đỉnh (vertexColors) như cũ - ảnh chỉ thêm chi tiết (kẽ nứt vỏ, từng chiếc lá, khe tối) mà không đổi màu trung bình.
// Không cần toạ độ UV: thân lấy toạ độ trụ quanh trục cây, tán lấy 3 hướng chiếu (triplanar) theo pháp tuyến.
//   import { skin, treeSkin } from "./lib3d/treetex.js";
//   skin(geo, "bark" | "leaf")            -> đánh dấu từng phần trước khi mergeGeos (phần không đánh dấu giữ màu trơn)
//   treeSkin(material, { bark, leaf })    -> material (Lambert / Standard, vertexColors) đọc dấu đó; bark / leaf = mét cho 1 ảnh
import { THREE } from "./core.js";
import { barkTexture } from "./bigtree.js";
import { leaf } from "./shrubs.js";

export const SKIN = { bark: 1, leaf: 2 };
export function skin(geo, kind) {
  const n = geo.attributes.position.count;
  geo.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(n).fill(SKIN[kind]), 1));
  return geo;
}

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const toLin = (c) => Math.pow(c / 255, 2.2);
// màu trung bình (tuyến tính) của ảnh -> chia đi để ảnh chỉ thêm chi tiết, không làm cây tối / sáng hơn
function meanOf(canvas) {
  const d = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data, m = [0, 0, 0];
  for (let i = 0; i < d.length; i += 16) for (let k = 0; k < 3; k++) m[k] += toLin(d[i + k]);
  const n = d.length / 16;
  return new THREE.Vector3(n / m[0], n / m[1], n / m[2]);
}

// Chùm lá dày nhìn gần: nền khe tối, 3 lớp lá nhỏ (sau sẫm -> trước sáng), lá đầu cành non sáng, lặp liền mạch
const N = 512;
let leafTex = null;
function leafTexture() {
  if (leafTex) return leafTex;
  const c = Object.assign(document.createElement("canvas"), { width: N, height: N }), x = c.getContext("2d", { willReadFrequently: true }), R = rng(4242);
  x.fillStyle = "#141c10"; x.fillRect(0, 0, N, N);
  const wrap = (px, py, r, fn) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) if (Math.abs(px + dx - N / 2) < N / 2 + r && Math.abs(py + dy - N / 2) < N / 2 + r) fn(px + dx, py + dy); };
  for (let k = 0; k < 40; k++) {                                     // mảng sáng / tối lớn: chùm lá nhô ra hứng nắng, hõm khuất
    const px = R() * N, py = R() * N, r = 40 + R() * 70, li = R() < 0.5 ? 8 : 18;
    wrap(px, py, r, (X, Y) => { const g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, `hsla(100,30%,${li}%,0.6)`); g.addColorStop(1, "hsla(100,30%,12%,0)"); x.fillStyle = g; x.fillRect(X - r, Y - r, r * 2, r * 2); });
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 1500; i++) {
      const px = R() * N, py = R() * N, len = N * (0.03 + R() * 0.025), up = 1 - py / N;
      const li = 13 + layer * 9 + R() * 10 + up * 4, col = `hsl(${88 + R() * 26},${30 + R() * 22}%,${li}%)`;
      // lá rủ xuống / chĩa ngang (nhìn từ trên xuống thấy mặt lá)
      const ang = Math.PI / 2 + (R() - 0.5) * 2.6;
      wrap(px, py, len, (X, Y) => leaf(x, X, Y, ang, len, len * 0.38, col));
    }
  }
  for (let i = 0; i < 260; i++) {                                    // lá non đầu cành, ánh nắng lấp lánh
    const px = R() * N, py = R() * N, len = N * (0.022 + R() * 0.015);
    wrap(px, py, len, (X, Y) => leaf(x, X, Y, R() * Math.PI * 2, len, len * 0.4, `hsl(${80 + R() * 14},50%,${40 + R() * 12}%)`));
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (leafTex = { map: t, gain: meanOf(c) });
}
let barkGain = null;
function barkSkin() {
  const { map } = barkTexture();
  return { map, gain: (barkGain ??= meanOf(map.image)) };
}

export function treeSkin(material, { bark = 1.6, leaf: leafM = 1.4 } = {}) {
  const B = barkSkin(), L = leafTexture();
  const uni = {
    uBark: { value: B.map }, uBarkGain: { value: B.gain }, uBarkM: { value: bark },
    uLeaf: { value: L.map }, uLeafGain: { value: L.gain }, uLeafM: { value: leafM },
  };
  const prev = material.onBeforeCompile;                             // chạy chung với rangeSwap (lod.js)
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = "attribute float skin;\nvarying float vSkin;\nvarying vec3 vTreeP;\nvarying vec3 vTreeN;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vSkin = skin; vTreeP = position; vTreeN = normal;`);
    sh.fragmentShader = `uniform sampler2D uBark, uLeaf; uniform vec3 uBarkGain, uLeafGain; uniform float uBarkM, uLeafM;
varying float vSkin; varying vec3 vTreeP; varying vec3 vTreeN;
` + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      if (vSkin > 1.5) {                                   // tán: chiếu 3 hướng, trộn theo pháp tuyến
        vec3 w = pow(abs(normalize(vTreeN)), vec3(4.0)); w /= w.x + w.y + w.z;
        vec3 p = vTreeP / uLeafM;
        vec3 c = texture2D(uLeaf, p.zy).rgb * w.x + texture2D(uLeaf, p.xz + 0.37).rgb * w.y + texture2D(uLeaf, p.xy + 0.71).rgb * w.z;
        diffuseColor.rgb *= c * uLeafGain;
      } else if (vSkin > 0.5) {                            // thân: toạ độ trụ quanh trục cây, 2 ảnh 1 vòng
        vec2 uv = vec2(atan(vTreeP.z, vTreeP.x) * 0.3183, vTreeP.y / uBarkM);
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= 2.0 * floor(dx.x * 0.5 + 0.5); dy.x -= 2.0 * floor(dy.x * 0.5 + 0.5);   // chỗ nối vòng không bị vạch mờ
        diffuseColor.rgb *= textureGrad(uBark, uv, dx, dy).rgb * uBarkGain;
      }`);
  };
  const key = material.customProgramCacheKey?.() ?? "";
  material.customProgramCacheKey = () => key + "|treeSkin";
  return material;
}
