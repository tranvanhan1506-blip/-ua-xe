// Địa hình quanh khu phố: đồi, núi (cỏ -> đá -> tuyết), sông uốn lượn, hồ nước, rừng rậm, cây lẻ, bụi, hoa, đá, lau sậy.
//   const land = createTerrain({ size, flat: [x0, x1, z0, z1], river, lakes, forests, path, seed })
//     flat cũng nhận nhiều vùng phẳng: [[x0, x1, z0, z1], ...] (nhiều làng trên 1 bản đồ)
//     biomes: createBiomeField(...) (biomes.js) -> mỗi vùng màu đất, đồi / đồi cát, cây cối riêng (cây keo, chà là, xương rồng, đá tảng)
//   scene.add(land.group);  land.update(t) mỗi khung hình (nước chảy)
//   land.heightAt(x, z)  -> độ cao mặt đất          land.isWater(x, z) -> có phải sông / hồ
//   land.slopeAt(x, z)   -> độ dốc (0 phẳng .. 1+ rất dốc)
//   road: { points, width, grade } -> đường nhựa quanh co san theo độ dốc tối đa, qua sông thành cầu bê tông
//     land.road.project(x, z) / land.road.at(s); land.surfaceAt(x, z) (mặt đường hoặc mặt đất); land.solidsNear(x, z, r) (thân cây, đá)
//   land.standAt(x, z)   -> độ cao chỗ người / thú đứng: trên cầu (gỗ hoặc bê tông) lấy mặt cầu, ngoài ra lấy mặt đất
// Mọi thứ (mặt đất, đường đi của thú, camera) đều lấy độ cao từ heightAt nên luôn khớp nhau.
// Cây cối dùng InstancedMesh chia theo ô 500m: hàng nghìn cây vẫn nhẹ, ô nào ngoài tầm nhìn thì không vẽ.
import { THREE, box, cyl } from "./core.js";
import { rangeSwap } from "./lod.js";
import { surfaceTexture, SCALE } from "./surfaces.js";
import { grassTexture, lawnTexture, soilTexture, GRASS_M, SOIL_M } from "./groundtex.js";
import { skin, treeSkin } from "./treetex.js";

// ---------- Nhiễu (noise) để tạo đồi núi tự nhiên ----------
export function makeNoise(seed = 1) {
  const p = new Uint8Array(512);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  // Perlin 2D, kết quả khoảng -1..1
  const n2 = (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = p[X] + Y, b = p[X + 1] + Y;
    const l1 = grad(p[a], x, y) + u * (grad(p[b], x - 1, y) - grad(p[a], x, y));
    const l2 = grad(p[a + 1], x, y - 1) + u * (grad(p[b + 1], x - 1, y - 1) - grad(p[a + 1], x, y - 1));
    return (l1 + v * (l2 - l1)) * 0.9;
  };
  const fbm = (x, y, oct = 4) => { let sum = 0, amp = 1, f = 1, norm = 0; for (let i = 0; i < oct; i++) { sum += n2(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2; } return sum / norm; };
  const ridged = (x, y, oct = 4) => { let sum = 0, amp = 1, f = 1, norm = 0; for (let i = 0; i < oct; i++) { const r = 1 - Math.abs(n2(x * f, y * f)); sum += r * r * amp; norm += amp; amp *= 0.5; f *= 2; } return sum / norm; };
  return { n2, fbm, ridged, rnd };
}
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Đường gấp khúc mượt qua các điểm, lấy mẫu đều mỗi `step` mét: [{ x, z, t (0..1) }]
function samplePath(points, step = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const n = Math.ceil(curve.getLength() / step);
  return curve.getSpacedPoints(n).map((v, i) => ({ x: v.x, z: v.z, t: i / n }));
}
// Khoảng cách từ (x, z) tới đường (mẫu) gần nhất + vị trí t trên đường
function nearest(samples, x, z) {
  let best = Infinity, bt = 0, bi = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i], d = (s.x - x) ** 2 + (s.z - z) ** 2;
    if (d < best) { best = d; bt = s.t; bi = i; }
  }
  return { d: Math.sqrt(best), t: bt, i: bi };
}

// Chỉ mục ô vuông cho dãy điểm mẫu: tìm điểm gần nhất nhanh (chỉ xét các ô xung quanh, trong bán kính maxR)
function makeIndex(samples, cell = 60) {
  // lưới đặc phủ khung bao các điểm: mỗi ô giữ danh sách chỉ số điểm (tra mảng, không dùng chuỗi -> rất nhanh)
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  samples.forEach((s) => { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); });
  const W = Math.floor((x1 - x0) / cell) + 1, H = Math.floor((z1 - z0) / cell) + 1;
  const cells = Array.from({ length: W * H }, () => []);
  samples.forEach((s, i) => cells[Math.floor((s.z - z0) / cell) * W + Math.floor((s.x - x0) / cell)].push(i));
  const FAR = { d: Infinity, t: 0, i: -1 };
  return (x, z, maxR = 120) => {
    const a0 = Math.max(0, Math.floor((x - maxR - x0) / cell)), a1 = Math.min(W - 1, Math.floor((x + maxR - x0) / cell));
    const b0 = Math.max(0, Math.floor((z - maxR - z0) / cell)), b1 = Math.min(H - 1, Math.floor((z + maxR - z0) / cell));
    let best = Infinity, bi = -1;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const list = cells[b * W + a];
      for (let k = 0; k < list.length; k++) { const s = samples[list[k]], d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < best) { best = d; bi = list[k]; } }
    }
    return bi < 0 ? FAR : { d: Math.sqrt(best), t: samples[bi].t, i: bi };
  };
}

// Ảnh mặt đường nhựa: vạch trắng 2 mép + vạch vàng đứt giữa đường (chạy dọc theo chiều dài)
function roadTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#55595f";
  ctx.fillRect(0, 0, 64, 256);
  let s = 5;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { const g = 70 + Math.floor(r() * 50); ctx.fillStyle = `rgb(${g},${g},${g + 4})`; ctx.fillRect(r() * 64, r() * 256, 1.5, 1.5); }
  ctx.fillStyle = "#e9ecef";
  ctx.fillRect(3, 0, 3, 256); ctx.fillRect(58, 0, 3, 256);
  ctx.fillStyle = "#ffd166";
  ctx.fillRect(30, 0, 4, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// ---------- Ảnh chi tiết mặt đất (xám nhạt, nhân với màu theo độ cao) ----------
// Mặt đất kiểu cảnh mẫu: ảnh cỏ từng ngọn + đất khô có sỏi (groundtex.js), đá núi (surfaces.js) dán lặp theo mét, trộn theo thuộc tính đỉnh splat [đá, đất, đất mòn];
// thêm mảng đất trơ, cỏ úa / xanh theo vùng, đá cuội rải rác tính ngay trong shader.
// Ảnh được chia cho màu trung bình của nó -> chỉ thêm chi tiết, màu chung vẫn theo màu đỉnh (màu từng vùng đất).
// Không dùng ảnh pháp tuyến (đỡ tốn cho card yếu); xa quá 250 m thì chỉ còn màu đỉnh (đỡ lặp hoa văn khi nhìn từ trên cao).
function meanColor(tex) {
  const c = tex.image, g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height).data;
  let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 16) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 16;
  return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
}
// Ảnh nhiễu lát kín 256x256, 4 kênh độc lập (mỗi kênh 1 kiểu nhiễu mịn dần), kéo giãn về 0..1 -> shader lấy mảng đất trơ / màu cỏ theo vùng
let noiseTex = null;
export function groundNoise() {
  if (noiseTex) return noiseTex;
  const S = 256, data = new Uint8Array(S * S * 4), val = new Float32Array(S * S);
  let seed = 9;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let ch = 0; ch < 4; ch++) {
    val.fill(0);
    [[4, 0.5], [8, 0.27], [16, 0.14], [32, 0.09]].forEach(([c, amp]) => {
      const g = Float32Array.from({ length: c * c }, rnd), at = (i, k) => g[(k % c) * c + (i % c)];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const fx = (x / S) * c, fy = (y / S) * c, i = Math.floor(fx), k = Math.floor(fy);
        const u = fx - i, v = fy - k, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        val[y * S + x] += amp * lerp(lerp(at(i, k), at(i + 1, k), su), lerp(at(i, k + 1), at(i + 1, k + 1), su), sv);
      }
    });
    let lo = Infinity, hi = -Infinity;
    for (const v of val) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < S * S; i++) data[i * 4 + ch] = Math.round(((val[i] - lo) / (hi - lo)) * 255);
  }
  noiseTex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter; noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

// wear: lượng mảng đất trơ lốm đốm (0 = không có) · dry: lượng cỏ úa vàng theo vùng
// Vùng có biome.ground = "moss" (Vương quốc): thuộc tính đỉnh moss 0..1 -> cỏ thay bằng rêu, đất thay bằng đất sỏi ướt (surfaces.js, như cảnh mẫu cổng núi);
// chỗ rêu đặc (moss = 1) không đọc ảnh cỏ / đất khô nữa -> nhẹ hơn
// lawn: bãi cỏ tươi (lawnTexture, bớt kéo màu về ô liu) thay cỏ hoang
function splatMaterial(size, { wear = 1, dry = 1, lawn = false } = {}, depth = size) {
  const Gt = lawn ? lawnTexture() : grassTexture(), Dt = soilTexture(), Rk = surfaceTexture("rock"), Ms = surfaceTexture("moss"), Gv = surfaceTexture("dirt");
  const map = Gt.clone();
  map.repeat.set(size / GRASS_M, depth / GRASS_M);
  map.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
  const U = {
    dirtMap: { value: Dt }, rockMap: { value: Rk.map }, kd: { value: GRASS_M / SOIL_M }, kr: { value: 1 / SCALE.rock },
    meanG: { value: meanColor(Gt) }, meanD: { value: meanColor(Dt) }, meanR: { value: meanColor(Rk.map) },
    noiseMap: { value: groundNoise() }, wear: { value: wear }, dryK: { value: dry }, lawnK: { value: lawn ? 1 : 0 },
    mossMap: { value: Ms.map }, gravMap: { value: Gv.map }, km: { value: 1 / (SCALE.moss * 1.5) }, kg: { value: 1 / SCALE.dirt },
    meanM: { value: meanColor(Ms.map) }, meanV: { value: meanColor(Gv.map) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = "attribute vec3 splat;\nattribute float moss;\nvarying vec3 vSplat;\nvarying float vDist, vMoss;\nvarying vec3 vWp, vWn;\n" + s.vertexShader
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvSplat = splat;\nvMoss = moss;\nvWn = normalize(mat3(modelMatrix) * normal);")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvDist = -mvPosition.z;\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = `uniform sampler2D dirtMap, rockMap, noiseMap, mossMap, gravMap;
uniform float kd, kr, wear, dryK, km, kg, lawnK;
uniform vec3 meanG, meanD, meanR, meanM, meanV;
varying vec3 vSplat;
varying float vDist, vMoss;
varying vec3 vWp, vWn;
float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
` + s.fragmentShader
      .replace("#include <map_fragment>", `// cỏ: 2 lớp ảnh lệch cỡ + xoay, chọn theo đốm lớn (chính ảnh đó phóng to) -> không thấy ô lặp đều
vec4 nA = texture2D(noiseMap, vWp.xz / 180.0), nB = texture2D(noiseMap, vWp.xz / 41.0 + 0.37), nC = texture2D(noiseMap, vWp.xz / 9.0 + 0.71);   // nhiễu ~180 m, ~40 m, ~9 m
float nz = 0.7 + 0.6 * nC.r;
mat2 rotB = mat2(0.8, -0.6, 0.6, 0.8);
float pickB = smoothstep(0.4, 0.6, nA.a);
vec3 tg = vec3(1.0), td = vec3(1.0);
if (vMoss < 0.99) {
  tg = mix(texture2D(map, vMapUv).rgb, texture2D(map, rotB * vMapUv * 0.43 + 0.17).rgb, pickB) / meanG;
  td = texture2D(dirtMap, vMapUv * kd).rgb / meanD;
}
// rêu: 2 lớp lệch cỡ + xoay như cỏ; đất sỏi ướt thay đất khô
if (vMoss > 0.01) {
  vec2 mp = vWp.xz * km;
  vec3 tm = mix(texture2D(mossMap, mp).rgb, texture2D(mossMap, rotB * mp * 0.43 + 0.17).rgb, pickB) / meanM;
  tg = mix(tg, mix(vec3(1.0), tm, 0.8), vMoss);
  td = mix(td, texture2D(gravMap, vWp.xz * kg).rgb / meanV, vMoss);
}
tg = mix(vec3(1.0), tg, 0.95);
float cov = dot(tg, vec3(0.3, 0.55, 0.15));                                   // độ phủ cỏ: ngọn sáng > 1, khe đất tối < 1
// đá: dán theo 3 hướng (vách đứng không bị kéo sọc), chỉ tính ở chỗ có đá; đá giữ chi tiết tới xa (vách núi)
vec3 tr = vec3(1.0);
if (vSplat.x > 0.02) {
  vec3 bw = pow(abs(vWn), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
  tr = (texture2D(rockMap, vWp.zy * kr).rgb * bw.x + texture2D(rockMap, vWp.xz * kr).rgb * bw.y + texture2D(rockMap, vWp.xy * kr).rgb * bw.z) / meanR;
}
vec3 tx = mix(mix(tg, td, vSplat.y), tr, vSplat.x);
float fade = mix(smoothstep(120.0, 250.0, vDist), smoothstep(700.0, 1500.0, vDist), vSplat.x);
diffuseColor.rgb *= mix(tx, vec3(1.0), fade);
float grassW = (1.0 - vSplat.x) * (1.0 - vSplat.y);
float pn = nA.b * 0.4 + nB.b * 0.42 + nB.a * 0.18 + (nz - 1.0) * 0.08;
float dryW = clamp(smoothstep(0.36, 0.64, nA.r * 0.7 + nB.g * 0.3) + smoothstep(0.54, 0.64, pn) * 0.6, 0.0, 1.0) * dryK * (1.0 - vMoss);   // rêu không úa vàng
float lush = smoothstep(0.45, 0.72, nA.g) * (1.0 - dryW);
vec3 tint = mix(vec3(1.0), vec3(1.2, 1.04, 0.62), dryW) * mix(vec3(1.0), vec3(0.72, 0.86, 0.68), lush);   // cỏ úa vàng / cỏ xanh đậm
// lượng đất trơ: mảng lốm đốm + vệt mòn (làng, đường đi); cỏ thưa dần - ngọn sáng còn lại lâu nhất, khe tối lộ đất trước
float bs = max(smoothstep(0.6, 0.72, pn) * wear * (1.0 - vSplat.x), smoothstep(0.3, 0.62, vSplat.z + (nB.a - 0.5) * 0.5 + (nz - 1.0) * 0.25));
float bare = smoothstep(0.0, 0.25, bs * 1.6 - (mix(cov, 1.0, fade) - 0.6) * 0.7 - 0.25) * smoothstep(0.05, 0.3, bs);
float rim = bs * (1.0 - bs) * 4.0;                                               // mép đất bị giẫm nén: sẫm hơn
vec3 dirtC = mix(td, vec3(1.0), fade) * mix(meanD, meanV * 1.15, vMoss) * mix(0.82, 1.1, nB.r) * (1.0 - rim * 0.18) * (1.0 - 0.22 * smoothstep(0.66, 0.8, nA.a));   // đất khô, chỗ ẩm sẫm`);
  // màu đỉnh nhân sau map_fragment -> pha cỏ / đất trơ / sỏi phải đặt sau color_fragment
  s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
vec3 gc = diffuseColor.rgb * tint;
gc = mix(vec3(dot(gc, vec3(0.3, 0.55, 0.15))), gc, 0.95 + 0.05 * lawnK - 0.25 * vMoss) * mix(mix(vec3(0.72, 0.74, 0.52), vec3(0.9, 0.97, 0.7), lawnK), mix(vec3(0.74, 0.78, 0.66), vec3(0.56, 0.6, 0.48), lawnK), vMoss);   // cỏ hoang: bớt xanh nõn chuối, ngả ô liu; bãi cỏ (lawn): giữ tươi; rêu: ngả xám
diffuseColor.rgb = mix(diffuseColor.rgb, gc, grassW);
diffuseColor.rgb = mix(diffuseColor.rgb, dirtC, bare);
// đá cuội rải rác (7-22 cm): mỗi ô 1,4 m có thể có 1 hòn - dày ở đất trơ / mép đất, thưa trong cỏ; xa quá 140 m thì bỏ
if (vDist < 140.0 && vSplat.x < 0.5) {
  vec2 cp = vWp.xz / 1.4, ci = floor(cp), cf = fract(cp) - 0.5;
  float h = hsh(ci);
  if (h < mix(0.06, 0.6, max(bare, rim * 0.8))) {
    float h2 = hsh(ci + 7.3), h3 = hsh(ci + 3.1), r = mix(0.06, 0.2, h2 * h2);
    vec2 p = cf - (vec2(h3, h2) - 0.5) * (0.8 - 2.0 * r);
    float an = h * 40.0;
    vec2 q = mat2(cos(an), -sin(an), sin(an), cos(an)) * p; q.y /= mix(0.6, 0.95, h3);
    float d = length(q) / r, far = 1.0 - smoothstep(100.0, 140.0, vDist);
    float shade = 1.0 - smoothstep(0.75, 1.3, length(p - r * 0.35) / r);       // bóng đổ xuống phải
    diffuseColor.rgb *= 1.0 - shade * 0.4 * far;
    vec3 sc = vec3(0.15, 0.135, 0.11) * mix(0.6, 1.3, h2) * (1.05 - 0.5 * clamp(dot(p / r, vec2(0.7)), -1.0, 1.0));   // sáng trên trái, tối dưới phải
    diffuseColor.rgb = mix(diffuseColor.rgb, sc, (1.0 - smoothstep(0.8, 1.0, d)) * far);
  }
}`);
  };
  m.customProgramCacheKey = () => "terrain-splat";
  return m;
}

function detailTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(0, 0, 256, 256);
  let s = 3;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    const x = r() * 256, y = r() * 256, rad = 8 + r() * 30, g = 215 + Math.floor(r() * 40);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { ctx.beginPath(); ctx.ellipse(x + dx, y + dy, rad, rad * 0.7, r() * 3, 0, Math.PI * 2); ctx.fill(); }
  }
  for (let i = 0; i < 2500; i++) { const g = 170 + Math.floor(r() * 85); ctx.fillStyle = `rgb(${g},${g},${g})`; ctx.fillRect(r() * 256, r() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Ảnh mặt nước có gợn sóng (dùng chung sông + hồ, trượt theo dòng chảy)
function waterTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#3d8fc4";
  ctx.fillRect(0, 0, 256, 256);
  let s = 9;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 220; i++) {
    const x = r() * 256, y = r() * 256, w = 6 + r() * 26;
    ctx.strokeStyle = r() < 0.5 ? "rgba(255,255,255,.35)" : "rgba(20,70,120,.35)";
    ctx.lineWidth = 1 + r() * 1.5;
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { ctx.beginPath(); ctx.moveTo(x + dx, y + dy); ctx.quadraticCurveTo(x + dx + w / 2, y + dy - 2, x + dx + w, y + dy); ctx.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- Mẫu cây / bụi / đá đơn giản (ít mặt, tô màu theo đỉnh) để vẽ hàng nghìn bản ----------
export function colored(geo, color) {
  const g = geo.toNonIndexed();
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  return g;
}
export const at = (geo, x, y, z) => { geo.translate(x, y, z); return geo; };
export function mergeGeos(list) {
  const total = list.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  const sk = list.some((g) => g.attributes.skin) ? new Float32Array(total) : null;   // dấu dán ảnh vỏ / lá (treetex.js skin)
  list.forEach((g) => {
    pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3);
    if (sk && g.attributes.skin) sk.set(g.attributes.skin.array, o);
    o += g.attributes.position.count;
  });
  const m = new THREE.BufferGeometry();
  m.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  m.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (sk) m.setAttribute("skin", new THREE.BufferAttribute(sk, 1));
  m.computeVertexNormals();
  return m;
}
export const PROTOS = {
  pine: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.22, 0.32, 3, 6), 0, 1.5, 0), 0x5d4037),
    colored(at(new THREE.ConeGeometry(2.3, 3.6, 7), 0, 3.6, 0), 0x2f6b3a),
    colored(at(new THREE.ConeGeometry(1.8, 3.0, 7), 0, 5.4, 0), 0x357a42),
    colored(at(new THREE.ConeGeometry(1.2, 2.6, 7), 0, 7.0, 0), 0x3d8a4a),
  ]),
  round: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.28, 0.4, 3.4, 6), 0, 1.7, 0), 0x6d4c41),
    colored(at(new THREE.IcosahedronGeometry(2.7, 0), 0, 5.0, 0), 0x4f8f3a),
    colored(at(new THREE.IcosahedronGeometry(1.9, 0), 1.2, 6.2, 0.5), 0x5a9e42),
    colored(at(new THREE.IcosahedronGeometry(1.7, 0), -1.1, 5.6, -0.6), 0x467f33),
  ]),
  birch: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.16, 0.22, 5.5, 6), 0, 2.75, 0), 0xe8e4dc),
    colored(at(new THREE.CylinderGeometry(0.17, 0.17, 0.25, 6), 0, 1.6, 0), 0x2b2b2b),
    colored(at(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 6), 0, 3.2, 0), 0x2b2b2b),
    colored(at(new THREE.IcosahedronGeometry(1.8, 0), 0, 6.0, 0), 0x8fbf4a),
    colored(at(new THREE.IcosahedronGeometry(1.3, 0), 0.5, 7.1, 0.3), 0x9dcb55),
  ]),
  bush: () => mergeGeos([
    colored(at(new THREE.IcosahedronGeometry(1.0, 0).scale(1.2, 0.8, 1.1), 0, 0.6, 0), 0x3f7f35),
    colored(at(new THREE.IcosahedronGeometry(0.7, 0), 0.7, 0.7, 0.3), 0x4b8f3c),
  ]),
  rock: () => mergeGeos([colored(new THREE.DodecahedronGeometry(1, 0).scale(1.3, 0.75, 1), 0x8a8a86)]),
  flower: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 3), 0, 0.2, 0), 0x3f7f35),
    colored(at(new THREE.IcosahedronGeometry(0.12, 0), 0, 0.42, 0), 0xffffff),
  ]),
  // Bụi cỏ cao (thảo nguyên): 7 lá cỏ nhọn chĩa ra các phía, gốc xanh ngọn vàng
  tuft: () => mergeGeos(Array.from({ length: 6 }, (_, k) => {
    const a = (k / 6) * Math.PI * 2, lean = 0.25 + (k % 3) * 0.12, h = 0.7 + ((k * 37) % 5) * 0.12;
    // mỗi lá 1 tam giác phẳng (vẽ 2 mặt) - 142 nghìn bụi cỏ vẫn nhẹ
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-0.07, 0, 0, 0.07, 0, 0, 0, h, 0], 3));
    g.computeVertexNormals();
    g.rotateZ(lean).rotateY(a);
    return colored(g, k % 2 ? 0x9cae4a : 0xc4b55c);
  })),
  // Khúc gỗ đổ nằm ngang, có 1 mấu cành gãy
  log: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.32, 0.38, 4.2, 7).rotateZ(Math.PI / 2), 0, 0.3, 0), 0x7a5a3c),
    colored(at(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 7).rotateZ(Math.PI / 2), 2.12, 0.3, 0), 0xc9a878),
    colored(at(new THREE.CylinderGeometry(0.06, 0.1, 0.9, 5).rotateZ(-0.9), 0.6, 0.65, 0.1), 0x6b4c30),
  ]),
  // Cây keo thảo nguyên: thân mảnh chẻ 2 nhánh, tán dù dẹt rộng
  acacia: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.16, 0.26, 3.6, 6), 0, 1.8, 0), 0x6b4f33),
    colored(at(new THREE.CylinderGeometry(0.1, 0.14, 2.2, 5).rotateZ(0.6), 0.7, 4.0, 0), 0x6b4f33),
    colored(at(new THREE.CylinderGeometry(0.1, 0.14, 2.0, 5).rotateZ(-0.7), -0.7, 3.9, 0.2), 0x6b4f33),
    colored(at(new THREE.CylinderGeometry(3.6, 2.8, 0.7, 9), 0.2, 5.2, 0), 0x6e8f34),
    colored(at(new THREE.CylinderGeometry(2.4, 2.0, 0.5, 8), -0.9, 5.6, 0.6), 0x7c9c3c),
  ]),
  // Cây chà là: thân cong nhiều đốt, chùm lá xoè
  palm: () => mergeGeos([
    ...[0, 1, 2, 3, 4].map((i) => colored(at(new THREE.CylinderGeometry(0.2, 0.26, 1.5, 6), i * 0.12, 0.75 + i * 1.4, 0), i % 2 ? 0x8a6a45 : 0x7a5c3a)),
    ...Array.from({ length: 7 }, (_, k) => colored(at(new THREE.ConeGeometry(0.35, 3.2, 4).scale(1, 1, 0.25).rotateZ(Math.PI / 2 - 0.35).rotateY((k / 7) * Math.PI * 2), 0.6, 7.2, 0), k % 2 ? 0x3f8f3a : 0x4fa045)),
    colored(at(new THREE.IcosahedronGeometry(0.35, 0), 0.6, 7.0, 0), 0x8b5a2b),
  ]),
  // Xương rồng: thân tròn + 2 tay giơ lên
  cactus: () => mergeGeos([
    colored(at(new THREE.CylinderGeometry(0.32, 0.36, 3.2, 8), 0, 1.6, 0), 0x4f8a3e),
    colored(at(new THREE.SphereGeometry(0.32, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0, 3.2, 0), 0x4f8a3e),
    colored(at(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 7).rotateZ(Math.PI / 2), 0.6, 1.5, 0), 0x5a9646),
    colored(at(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 7), 0.95, 2.0, 0), 0x5a9646),
    colored(at(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 7).rotateZ(Math.PI / 2), -0.55, 2.0, 0), 0x5a9646),
    colored(at(new THREE.CylinderGeometry(0.18, 0.18, 0.8, 7), -0.85, 2.4, 0), 0x5a9646),
  ]),
  // Đá tảng to (gò đá thảo nguyên): 3 khối chồng nhau
  boulder: () => mergeGeos([
    colored(at(new THREE.DodecahedronGeometry(1.6, 0).scale(1.3, 0.85, 1.1), 0, 0.9, 0), 0x9a8f80),
    colored(at(new THREE.DodecahedronGeometry(1.1, 0).scale(1.1, 0.9, 1), 1.4, 0.6, 0.8), 0x8a7f72),
    colored(at(new THREE.DodecahedronGeometry(0.9, 0), -0.6, 2.0, -0.2), 0xa69b8b),
  ]),
  // Cây rừng già (rừng huyền bí): thân thẳng cao ~12 m màu sẫm, gốc loe phủ rêu, vài cành khô cụt, tán hẹp dồn trên ngọn
  //   gần: dán ảnh vỏ cho thân / cành, ảnh chùm lá cho tán (treetex.js)
  tall: () => mergeGeos([                              // ~130 tam giác: thân / rêu không nắp, 2 cành cụt, 5 chùm lá
    skin(colored(at(new THREE.CylinderGeometry(0.44, 0.75, 2.2, 6, 1, true), 0, 1.1, 0), 0x3d5229), "bark"),
    skin(colored(at(new THREE.CylinderGeometry(0.26, 0.44, 10.6, 6, 1, true), 0, 7.5, 0), 0x3b3029), "bark"),
    skin(colored(at(new THREE.CylinderGeometry(0.03, 0.07, 1.6, 3, 1, true).rotateZ(1.0), 0.75, 7.2, 0), 0x3b3029), "bark"),
    skin(colored(at(new THREE.CylinderGeometry(0.04, 0.08, 2.0, 3, 1, true).rotateZ(0.8).rotateY(2.6), -0.6, 10.6, 0.5), 0x3b3029), "bark"),
    // tán: chùm lá dẹt lệch nhau, sẫm ở dưới / sáng dần lên ngọn -> bồng bềnh, không thành 1 khối tròn
    ...[[0, 13.3, 0, 2.2, 0x2b4527], [1.5, 12.3, 0.6, 1.6, 0x2a4325], [-1.4, 12.5, -0.7, 1.6, 0x253c22], [-0.3, 12.2, 1.4, 1.4, 0x27401f], [0.5, 14.9, -0.2, 1.4, 0x3a5d31]]
      .map(([x, y, z, r, c], k) => skin(colored(at(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.62, 1).rotateY(k * 0.9).rotateX((k % 3 - 1) * 0.25), x, y, z), c), "leaf")),
  ]),

  reed: () => mergeGeos([
    colored(at(new THREE.ConeGeometry(0.05, 2.0, 3), 0, 1.0, 0), 0x6b8f3a),
    colored(at(new THREE.ConeGeometry(0.04, 1.6, 3), 0.15, 0.8, 0.1), 0x7a9a40),
    colored(at(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 4), 0, 1.9, 0), 0x6d4c2a),
  ]),
};
// Bản nhẹ để vẽ ở xa (createTerrain({ nearR })): cùng dáng, cùng màu nhưng chỉ 8-14 tam giác (bản đầy đủ 40-140)
const stick = (r0, r1, h, color) => colored(at(new THREE.CylinderGeometry(r0, r1, h, 3, 1, true), 0, h / 2, 0), color);
export const PROTOS_LITE = {
  pine: () => mergeGeos([stick(0.22, 0.32, 2.4, 0x5d4037), colored(at(new THREE.ConeGeometry(2.2, 7.4, 5, 1, true), 0, 5.4, 0), 0x357a42)]),
  round: () => mergeGeos([stick(0.28, 0.4, 3.6, 0x6d4c41), colored(at(new THREE.OctahedronGeometry(1, 0).scale(3.2, 2.6, 3.2), 0, 5.6, 0), 0x4f8f3a)]),
  birch: () => mergeGeos([stick(0.16, 0.22, 5.2, 0xe8e4dc), colored(at(new THREE.OctahedronGeometry(1, 0).scale(1.9, 2.1, 1.9), 0.2, 6.4, 0.1), 0x93c44e)]),
  bush: () => mergeGeos([colored(at(new THREE.OctahedronGeometry(1, 0).scale(1.4, 0.85, 1.3), 0.2, 0.6, 0.1), 0x447f37)]),
  tall: () => mergeGeos([stick(0.3, 0.6, 12, 0x3b3029), colored(at(new THREE.OctahedronGeometry(1, 0).scale(3, 2.4, 3), 0, 13, 0), 0x2b4527)]),
  acacia: () => mergeGeos([stick(0.16, 0.26, 4.8, 0x6b4f33), colored(at(new THREE.OctahedronGeometry(1, 0).scale(3.8, 0.55, 3.6), 0, 5.3, 0), 0x728f36)]),
  palm: () => mergeGeos([colored(at(new THREE.CylinderGeometry(0.2, 0.26, 7, 3, 1, true), 0.25, 3.5, 0), 0x7a5c3a), colored(at(new THREE.OctahedronGeometry(1, 0).scale(3, 0.7, 3), 0.6, 7.0, 0), 0x46963f)]),
};

// Cắt lưới PlaneGeometry (G x GZ đỉnh, đã xoay nằm ngang) thành nx x n khối: mỗi khối chép phần đỉnh của mình (mọi thuộc tính), mép chung đỉnh -> không hở
function splitGrid(geo, G, n, GZ = G, nx = n) {
  const out = [], cells = G - 1, cellsZ = GZ - 1, attrs = Object.entries(geo.attributes);
  for (let tk = 0; tk < n; tk++) for (let ti = 0; ti < nx; ti++) {
    const i0 = Math.floor((ti * cells) / nx), i1 = Math.floor(((ti + 1) * cells) / nx), k0 = Math.floor((tk * cellsZ) / n), k1 = Math.floor(((tk + 1) * cellsZ) / n);
    const W = i1 - i0 + 1, H = k1 - k0 + 1, g = new THREE.BufferGeometry(), idx = [];
    for (const [name, a] of attrs) {
      const arr = new a.array.constructor(W * H * a.itemSize);
      for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) {
        const src = ((k0 + k) * G + i0 + i) * a.itemSize, dst = (k * W + i) * a.itemSize;
        for (let c = 0; c < a.itemSize; c++) arr[dst + c] = a.array[src + c];
      }
      g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
    }
    for (let k = 0; k < H - 1; k++) for (let i = 0; i < W - 1; i++) {     // như PlaneGeometry: (a, b, d), (b, c, d)
      const a = k * W + i, b = (k + 1) * W + i, c = (k + 1) * W + i + 1, d = k * W + i + 1;
      idx.push(a, b, d, b, c, d);
    }
    g.setIndex(idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    out.push(g);
  }
  return out;
}

export function createTerrain({
  size = 3400, seg = 320, flat = [-300, 360, -260, 260], seed = 7,
  river = [[-260, -1450], [-380, -1120], [-330, -820], [-470, -540], [-420, -260], [-520, 40], [-470, 320], [-600, 540]],
  lakes = [{ x: -690, z: 700, r: 200 }, { x: 540, z: 620, r: 110 }],   // hồ { x, z, r } + tuỳ chọn: sink (mặt nước thấp hơn đất quanh tâm chừng này m; không có: mực -1,2),
                                                       //   depth (sâu lòng, 3,2), bank (bờ thoải bao xa, 50), disc (mặt nước rộng x r, 1,3), sand: false (không bờ cát), color (màu nước) - vd ao bùn nhỏ
                                                       //   level: mực nước cố định (m) · material: vật liệu nước riêng (shoreline.js clearWater: màu nước ven biển)
  path = null,                                         // đường đất (danh sách điểm [x, z]) - có cầu nơi cắt qua sông
  mountains = { north: [-620, -1150], east: [760, 1200], scale: 1 },   // núi: bắt đầu nhô lên -> cao hẳn (theo z / x)
  forests = null,                                      // vùng rừng [{ x, z, r, d }] (d = độ dày 0..1); null = các vùng rừng quanh khu phố
  road = null,                                         // đường nhựa xe chạy { points: [[x, z], ...], width, grade } - san phẳng, có cầu
  palette = null,                                      // màu đất { grass, grass2, dirt } (thảo nguyên: cỏ vàng xanh)
  farR = Infinity,                                     // cây / đá xa hơn chừng này (m) quanh chỗ nhìn thì không vẽ (updateDetail)
  nearR = 0,                                           // > 0: cây trong bán kính này quanh chỗ nhìn vẽ đầy đủ, xa hơn vẽ bản nhẹ (PROTOS_LITE)
  biomes = null,                                       // vùng đất (biomes.js): màu, dáng đất, cây cối theo vùng
  look = "flat",                                       // "real": mặt đất dán ảnh cỏ / đất / đá (surfaces.js) trộn theo độ dốc như cảnh mẫu
  valleys = null,                                      // thung lũng [{ x, z, angle, inner, len, h, clear: [[x, z, r]], back }]: 2 vách núi dựng song song trục (angle),
                                                       //   back (m): vách chỉ là dải núi dày chừng này rồi thấp hẳn xuống (ngoài dải núi là đất thấp); không có: núi thoải dài ra sau
  slopeRocks = true,                                   // false: không rải đá lẻ trên sườn dốc / chỗ cao (map núi xa mờ sương: đá không mờ theo trông như lơ lửng)
  wallPines = true,                                    // thông bám sườn vách thung lũng (false: vách trơ đá, như cảnh mẫu Vương quốc)
                                                       //   cách trục inner (m), dài 2 x len, cao ~h; chỗ đường đi qua tự xẻ khe, clear: chỗ không có vách (lãnh địa...)
  soil = {},                                           // look "real": { wear: mảng đất trơ 0..1+, dry: cỏ úa vàng theo vùng 0..1 } (mặc định 1, 1),
                                                       //   lawn: bãi cỏ tươi thay cỏ hoang, mossAt(x, z) -> 0..1: vùng rêu chỉ phủ rêu ở chỗ này
                                                       //   bareAt(x, z) -> 0..1: đất trơ lộ ra (vùng chết, bờ ao bùn) · sandAt(x, z, y) -> 0..1: bãi cát
  riverShape = {},                                     // dáng sông: { w: nửa bề rộng mặt nước (13), bank: bờ thoải bao xa (45), depth: sâu lòng (2,6),
                                                       //   level: [mực nước đầu, cuối] ([9, -1.2]), sand: bờ cát (true), color: màu nước, bridge: tự dựng cầu (true), trees: rừng dọc 2 bờ (true) }
                                                       //   suối khe đá: { w: 4.5, bank: 7, depth: 1.2, level: [-4, -5], sand: false, color: 0x2c4a48, bridge: false, trees: false }
                                                       //   follow: m -> mực nước bám mặt đất (thấp hơn đất 2 bờ chừng này m, chỉ thấp dần xuôi dòng) thay cho level: suối cỏ 2 bờ
                                                       //   deepAt(t) -> hệ số sâu lòng tại t (vd 2: vũng sâu gấp đôi) · wade: m -> người / thú lội qua được, đứng ngập tới chừng này (land.standAt)
                                                       //   material: vật liệu nước riêng (vd shoreline.js clearWater(): màu nước ven biển), dải nước có aDepth (sâu giữa dòng, nông 2 mép)
  extent = null,                                       // [x0, x1, z0, z1]: mặt đất hình chữ nhật (vd kéo dài ra biển 1 phía); ô lưới vẫn size / seg m
  tiles = 1,                                           // > 1: mặt đất chia tiles x tiles ô (mỗi ô 1 lệnh vẽ) -> ô ngoài khung hình bỏ qua (map rộng)
  massifs = null,                                      // khối núi lớn (massif.js makeMassif) - đắp trước khi khoét sông / hồ (hồ trên núi nằm đúng chỗ)
  shape = null,                                        // (x, z, h) -> h: sửa độ cao cuối cùng (vd abyss.js: đất ngoài rìa map tụt xuống vực)
  meadow = null,                                       // đồng cỏ { tuft: 0..1 (bụi cỏ cao), tuftAt(x, z): hệ số dày theo chỗ, log: 0..1 (gỗ đổ), clear: [x, z, r] hoặc [[x, z, r], ...] (chỗ không mọc: làng, ruộng) }
} = {}) {
  const N = makeNoise(seed);
  const half = size / 2;
  const flats = Array.isArray(flat[0]) ? flat : [flat];
  const riverS = samplePath(river, 6);
  const RS = { w: 13, bank: 45, depth: 2.6, level: [9, -1.2], sand: true, color: 0xbfe3ff, bridge: true, trees: true, ...riverShape };
  const RW = RS.w, RB = RS.bank;                       // nửa bề rộng mặt nước sông, bờ thoải
  let riverOff = false, followLv = null;                // follow: mực nước theo đất 2 bờ (tính 1 lần, lúc đo thì tạm bỏ khoét lòng sông)
  const riverLevel = (t) => {                           // mực nước sông: cao ở thượng nguồn, thấp dần ra hồ
    if (RS.follow == null) return lerp(RS.level[0], RS.level[1], t);
    if (!followLv) {
      riverOff = true; const lo0 = lakeOff; lakeOff = true;            // đo đất gốc: bỏ khoét sông + hồ (hồ có thể lấy mực theo suối)
      const raw = riverS.map((s, i) => {
        const a = riverS[Math.max(0, i - 1)], b = riverS[Math.min(riverS.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
        let lo = baseHeight(s.x, s.z);
        for (const k of [-1, 1]) lo = Math.min(lo, baseHeight(s.x + nx * (RW + 1) * k, s.z + nz * (RW + 1) * k));
        return lo - RS.follow;
      });
      riverOff = false; lakeOff = lo0;
      const sm = raw.map((_, i) => { let a = 0, n = 0; for (let j = Math.max(0, i - 7); j <= Math.min(raw.length - 1, i + 7); j++) { a += raw[j]; n++; } return a / n; });
      followLv = sm.map((v, i) => Math.min(v, raw[i]));
      for (let i = 1; i < followLv.length; i++) followLv[i] = Math.min(followLv[i], followLv[i - 1]);   // nước không chảy ngược dốc
    }
    const f = t * (followLv.length - 1), i = Math.min(followLv.length - 2, Math.floor(f));
    return lerp(followLv[i], followLv[i + 1], f - i);
  };
  const LAKE_LEVEL = -1.2;
  const lakeR = (L, x, z) => { const a = Math.atan2(z - L.z, x - L.x), w = L.wobble ?? 0.16;   // wobble: mép hồ méo bao nhiêu (0,16; vũng tự nhiên 0,3)
    return L.r * (1 + w * N.n2(a * 1.3 + L.x * 0.01, L.z * 0.01) + (L.wobble ? w * 0.6 * N.n2(a * 3.7 + 11, L.x * 0.02) : 0)); };
  let lakeOff = false;                                  // đang đo đất gốc ở tâm hồ (chưa khoét hồ)
  const levelOf = (L) => {                              // mực nước hồ: sink -> theo đất quanh tâm (ao nhỏ trên đồi), không thì mực chung
    if (L.level != null) return typeof L.level === "function" ? L.level({ riverLevel }) : L.level;   // hàm: vd vũng đầu suối = mực suối (riverLevel(0))
    if (L.sink == null) return LAKE_LEVEL;
    if (L._lv == null) {                                // thấp nhất trong vòng 1,4 r (ao trên dốc: mặt nước không lơ lửng phía thấp)
      lakeOff = true; let lo = Infinity;
      for (let a = 0; a < 16; a++) for (const f of [0, 0.7, 1.4]) lo = Math.min(lo, rawHeight(L.x + Math.cos(a * 0.3927) * L.r * f, L.z + Math.sin(a * 0.3927) * L.r * f));
      L._lv = lo - L.sink; lakeOff = false;
    }
    return L._lv;
  };
  // path: 1 đường [[x, z], ...] hoặc nhiều đường [[[x, z], ...], ...]
  const pathList = !path ? [] : Array.isArray(path[0][0]) ? path : [path];
  const pathsS = pathList.map((p) => samplePath(p, 4));
  const riverNear = makeIndex(riverS, 60);
  const pathFar = pathsS.length ? makeIndex(pathsS.flat(), 60) : null;          // khoảng cách tới đường đất (xẻ khe vách thung lũng)
  // Vách thung lũng: dốc đứng từ inner tới inner + 130 m (mép lởm chởm theo nhiễu), đỉnh răng cưa, thoải dần ra sau; 2 đầu thung thấp dần
  function valleyHeight(x, z) {
    let add = 0;
    for (const V of valleys) {
      const dx = x - V.x, dz = z - V.z, c = Math.cos(V.angle), s = Math.sin(V.angle);
      const along = Math.abs(dx * c + dz * s), perp = Math.abs(-dx * s + dz * c), inner = V.inner ?? 330, len = V.len ?? 1400;
      if (along > len + 300 || perp < inner - 80 || perp > inner + 900) continue;
      const rise = smooth(inner, inner + 130, perp + N.fbm(x / 140, z / 140) * 70);
      const fade = smooth(len + 300, len - 250, along);
      const back = V.back != null ? smooth(inner + V.back + 260, inner + V.back, perp + N.fbm(x / 170 - 7, z / 170, 2) * 90) : 1 - 0.4 * smooth(inner + 300, inner + 900, perp);
      let v = rise * fade * back * (V.h ?? 140) * (0.55 + 0.9 * N.ridged(x / 300 + 11, z / 300 - 3));
      for (const [cx, cz, cr] of V.clear ?? []) v *= smooth(cr, cr + 160, Math.hypot(x - cx, z - cz));
      add = Math.max(add, v);
    }
    if (add > 0 && pathFar) add *= smooth(40, 150, pathFar(x, z, 160).d);   // khe núi cho đường đi qua
    return add;
  }
  const rbox = riverS.reduce((b, s) => [Math.min(b[0], s.x), Math.max(b[1], s.x), Math.min(b[2], s.z), Math.max(b[3], s.z)], [1e9, -1e9, 1e9, -1e9]);

  // Mức "tự nhiên" của một điểm: 0 trong khu phố (phẳng tuyệt đối) -> 1 khi ra xa
  const wild = (x, z) => {
    let best = 1e9;
    for (const [fx0, fx1, fz0, fz1] of flats) {
      const dx = Math.max(fx0 - x, 0, x - fx1), dz = Math.max(fz0 - z, 0, z - fz1);
      best = Math.min(best, Math.hypot(dx, dz));
    }
    return smooth(30, 260, best);
  };

  // Độ cao gốc (đồi, núi, sông, hồ - chưa có đường)
  function baseHeight(x, z) {
    const w = wild(x, z);
    if (w === 0) return -0.05;
    // đồi thoải; chỗ trũng không thấp hơn mặt đất xa (-0.6) để không lộ tấm đất chân trời (sông, hồ khoét riêng bên dưới)
    const base = N.fbm(x / 420, z / 420) * 14 + N.fbm(x / 110, z / 110) * 2.5 + 4;
    let h = Math.max(-0.35, (biomes ? base * 0.45 + biomes.mix(x, z, (B) => B.height(x, z, N)) : base) * w);
    // Núi phía bắc và phía đông (thấp dần ở mép bản đồ để không lộ vách cắt)
    const mN = mountains.north ? smooth(mountains.north[0], mountains.north[1], z) : 0;
    const mE = mountains.east ? smooth(mountains.east[0], mountains.east[1], x) : 0, m = Math.max(mN, mE);
    if (m > 0) {
      const edge = smooth(half, half - 260, Math.max(Math.abs(x), Math.abs(z)));
      h += m * edge * (mountains.scale ?? 1) * (45 + 210 * N.ridged(x / 380 + 3, z / 380 + 7) * (0.6 + 0.4 * N.fbm(x / 900, z / 900)));
    }
    if (valleys) h += valleyHeight(x, z) * w;
    if (massifs) for (const M of massifs) h = M.apply(x, z, h);
    // Sông: khoét lòng sông + bờ thoải
    if (!riverOff && x > rbox[0] - RB - 35 && x < rbox[1] + RB + 35 && z > rbox[2] - RB - 35 && z < rbox[3] + RB + 35) {
      const { d, t } = riverNear(x, z, RW + RB + 5);
      if (d < RW + RB) {
        const lv = riverLevel(t);
        const carved = d < RW ? lv - RS.depth * (RS.deepAt ? RS.deepAt(t) : 1) * (1 - (d / RW) ** 2) : lerp(lv + 0.5, h, smooth(RW, RW + RB, d));
        h = Math.min(h, carved);
      }
    }
    // Hồ: lòng chảo + bờ cát thoải
    if (!lakeOff) for (const L of lakes) {
      const d = Math.hypot(x - L.x, z - L.z), bank = L.bank ?? 50;
      if (d > L.r * 1.6 + bank + 10) continue;
      const rr = lakeR(L, x, z), lv = levelOf(L);
      if (d < rr) h = Math.min(h, lv - (L.depth ?? 3.2) * (1 - (d / rr) ** 2));
      else if (d < rr + bank) h = Math.min(h, lerp(lv + 0.45, h, smooth(rr, rr + bank, d)));
    }
    if (shape) h = shape(x, z, h);
    return h - 0.05;
  }
  // ---------- Đường xe chạy: mặt đường san theo độ dốc tối đa, qua nước thì thành cầu ----------
  const roadS = road ? samplePath(road.points, 4) : null;
  const RH = road ? (road.width ?? 9) / 2 : 0;
  let roadNear = null, roadH = null, roadBridge = null;
  if (roadS) {
    roadNear = makeIndex(roadS, 40);
    let acc = 0;
    roadS.forEach((p, i) => { if (i) acc += Math.hypot(p.x - roadS[i - 1].x, p.z - roadS[i - 1].z); p.s = acc; });
    roadBridge = roadS.map((p) => !!waterAt(p.x, p.z));
    const h0 = roadS.map((p, i) => (roadBridge[i] ? waterAt(p.x, p.z).level + 3 : baseHeight(p.x, p.z)));
    // làm mượt (trung bình trượt ~40m) rồi giới hạn độ dốc
    const R8 = 10;
    roadH = h0.map((_, i) => { let sum = 0, n = 0; for (let k = Math.max(0, i - R8); k <= Math.min(h0.length - 1, i + R8); k++) { sum += h0[k]; n++; } return sum / n; });
    const maxStep = (road.grade ?? 0.1) * 4;
    for (let k = 0; k < 2; k++) {
      for (let i = 1; i < roadH.length; i++) roadH[i] = Math.min(Math.max(roadH[i], roadH[i - 1] - maxStep), roadH[i - 1] + maxStep);
      for (let i = roadH.length - 2; i >= 0; i--) roadH[i] = Math.min(Math.max(roadH[i], roadH[i + 1] - maxStep), roadH[i + 1] + maxStep);
    }
    roadS.forEach((p, i) => { if (roadBridge[i]) roadH[i] = Math.max(roadH[i], waterAt(p.x, p.z).level + 4); p.y = roadH[i]; });
  }
  // Độ cao tính chính xác (chậm: phải dò sông / đường) - chỉ dùng khi dựng lưới mặt đất
  function rawHeight(x, z) {
    let h = baseHeight(x, z);
    if (roadNear) {
      const n = roadNear(x, z, RH + 26);
      if (n.i >= 0 && n.d < RH + 24 && !roadBridge[n.i]) {
        const rh = roadH[n.i] - 0.15;
        h = n.d < RH + 3 ? rh : lerp(rh, h, smooth(RH + 3, RH + 24, n.d));   // mặt đường + lề phẳng, taluy thoải dần
      }
    }
    return h;
  }
  function waterAt(x, z) {                              // { level } nếu (x, z) nằm trong sông / hồ
    for (const L of lakes) {
      const d = Math.hypot(x - L.x, z - L.z);
      if (d < L.r * 1.6 && d < lakeR(L, x, z)) return { level: levelOf(L) };
    }
    if (x > rbox[0] - 30 && x < rbox[1] + 30 && z > rbox[2] - 30 && z < rbox[3] + 30) {
      const { d, t } = riverNear(x, z, RW + 10);
      if (d < RW) return { level: riverLevel(t) };
    }
    return null;
  }

  const group = new THREE.Group();
  let HGref = null, Gref = 0, GrefZ = 0, cellRef = 1, cellRefZ = 1;
  const EX = extent ?? [-half, half, -half, half], EW = EX[1] - EX[0], ED = EX[3] - EX[2];   // khung mặt đất
  // Độ cao mặt đất tại (x, z): nội suy trên tam giác lưới chứa điểm đó
  function heightAt(x, z) {
    if (!HGref) return rawHeight(x, z);
    const fx = (x - EX[0]) / cellRef, fz = (z - EX[2]) / cellRefZ;   // ô theo x / z có thể khác nhau chút (khung không vuông)
    const i = Math.max(0, Math.min(Gref - 2, Math.floor(fx))), k = Math.max(0, Math.min(GrefZ - 2, Math.floor(fz)));
    const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - k));
    const a = HGref[k * Gref + i], b = HGref[k * Gref + i + 1], c = HGref[(k + 1) * Gref + i], d = HGref[(k + 1) * Gref + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);   // đúng tam giác của lưới (đường chéo như PlaneGeometry) -> đồ đặt lên khớp hẳn mặt đất
  }
  const isWater = (x, z) => !!waterAt(x, z);
  const nearLake = (x, z, m = 0) => lakes.some((L) => Math.hypot(x - L.x, z - L.z) < L.r * (L.disc ?? 1.3) + m);   // trong mặt nước hồ (cả phần đĩa nước lan ra bờ) + m mét
  const slopeAt = (x, z) => { const e = 4; return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e); };

  // ---------- Mặt đất: lưới có độ cao, tô màu theo độ cao / độ dốc ----------
  const GX = Math.round(EW / (size / seg)) + 1, GZ = Math.round(ED / (size / seg)) + 1;   // số đỉnh theo x / z
  const geo = new THREE.PlaneGeometry(EW, ED, GX - 1, GZ - 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate((EX[0] + EX[1]) / 2, 0, (EX[2] + EX[3]) / 2);
  const pos = geo.attributes.position, cnt = pos.count;
  const colors = new Float32Array(cnt * 3), splat = new Float32Array(cnt * 3), moss = new Float32Array(cnt);   // splat: [đá, đất, đất mòn] cho look "real"
  const cGrass = new THREE.Color(palette?.grass ?? 0x86b84e), cGrass2 = new THREE.Color(palette?.grass2 ?? 0x6fa040), cDirt = new THREE.Color(palette?.dirt ?? 0xb49a6a), cSand = new THREE.Color(0xd9c89a);
  const cRock = new THREE.Color(0x66686c), cRock2 = new THREE.Color(0x4a4d52), cSnow = new THREE.Color(0xf4f6f8), tmp = new THREE.Color(), tmp2 = new THREE.Color();
  // Bảng độ cao (theo lưới) -> mọi chỗ khác hỏi độ cao chỉ cần nội suy, rất nhanh
  const G = GX, cell = EW / (GX - 1), HG = new Float32Array(GX * GZ);
  for (let i = 0; i < cnt; i++) { const y = rawHeight(pos.getX(i), pos.getZ(i)); pos.setY(i, y); HG[i] = y; }
  geo.computeVertexNormals();
  HGref = HG; Gref = G; GrefZ = GZ; cellRef = cell; cellRefZ = ED / (GZ - 1);
  const nrm = geo.attributes.normal;
  for (let i = 0; i < cnt; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), slope = 1 - nrm.getY(i);
    const v = N.fbm(x / 60, z / 60, 2);
    if (biomes) {                                                                  // màu đất trộn theo vùng
      tmp.setRGB(0, 0, 0);
      for (const { B, w } of biomes.weights(x, z)) {
        if (w < 0.01) continue;
        const P = (B._c ??= { g: new THREE.Color(B.palette.grass), g2: new THREE.Color(B.palette.grass2), d: new THREE.Color(B.palette.dirt) });
        tmp2.copy(P.g).lerp(P.g2, smooth(-0.3, 0.4, v));
        if (v > 0.35) tmp2.lerp(P.d, smooth(0.35, 0.6, v) * 0.6);
        tmp.r += tmp2.r * w; tmp.g += tmp2.g * w; tmp.b += tmp2.b * w;
        if (B.ground === "moss") moss[i] += w;
      }
      if (soil.mossAt) moss[i] *= soil.mossAt(x, z);                              // chỉ phủ rêu chỗ được chọn (chân vách, chỗ râm...)
    } else {
      tmp.copy(cGrass).lerp(cGrass2, smooth(-0.3, 0.4, v));
      if (v > 0.35) tmp.lerp(cDirt, smooth(0.35, 0.6, v) * 0.6);
    }
    let dirt = smooth(0.3, 0.6, v) * 0.8;
    if (y < 2 && wild(x, z) > 0 && (RS.sand || lakes.length)) {                    // bờ cát: chỉ sát sông / hồ
      let wd = Infinity;
      for (const L of lakes) if (L.sand !== false) wd = Math.min(wd, Math.hypot(x - L.x, z - L.z) - lakeR(L, x, z));
      if (RS.sand && x > rbox[0] - 70 && x < rbox[1] + 70 && z > rbox[2] - 70 && z < rbox[3] + 70) wd = Math.min(wd, riverNear(x, z, RW + 40).d - RW);
      if (wd < 30) { const k = smooth(30, 4, wd) * smooth(2, 0.3, y); tmp.lerp(cSand, k); dirt = Math.max(dirt, k); }
    }
    const sk = soil.sandAt ? soil.sandAt(x, z, y) : 0;                              // bãi cát (biển)
    if (sk > 0) { tmp.lerp(cSand, sk); dirt = Math.max(dirt, sk); }
    const rock = Math.max(smooth(0.18, 0.4, slope), smooth(70, 110, y));
    tmp.lerp(cRock.clone().lerp(cRock2, smooth(-0.2, 0.3, v)), rock);
    tmp.lerp(cSnow, smooth(150, 185, y + v * 15));                                  // tuyết trên đỉnh
    colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    splat[i * 3] = Math.min(1, rock + smooth(150, 185, y + v * 15) * 0.6); splat[i * 3 + 1] = dirt;
    if (look === "real") {                                                         // đất mòn: lề đường đi + sân làng (lốm đốm, không phủ kín)
      let worn = pathFar ? smooth(16, 4, pathFar(x, z, 20).d) * 0.75 : 0;
      for (const [fx0, fx1, fz0, fz1] of flats) {
        const e = Math.max(fx0 - x, x - fx1, fz0 - z, z - fz1);                    // < 0: trong vùng phẳng
        worn = Math.max(worn, smooth(12, -10, e) * (0.3 + 0.25 * N.fbm(x / 23, z / 23, 2)));
      }
      splat[i * 3 + 2] = Math.max(worn, soil.bareAt ? soil.bareAt(x, z) : 0) * (1 - rock);
    }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  let groundMat;
  if (look === "real") {
    geo.setAttribute("splat", new THREE.BufferAttribute(splat, 3));
    geo.setAttribute("moss", new THREE.BufferAttribute(moss, 1));
    groundMat = splatMaterial(EW, soil, ED);
  } else {
    const detail = detailTexture();
    detail.repeat.set(EW / 40, ED / 40);
    groundMat = new THREE.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
  }
  // mặt đất: 1 khối, hoặc chia tiles x tiles ô (cắt lưới đỉnh theo ô, mỗi ô tự có khung bao -> ô ngoài khung hình không vẽ)
  for (const g of tiles > 1 ? splitGrid(geo, GX, tiles, GZ, Math.max(1, Math.round((tiles * EW) / ED))) : [geo]) {
    const ground = new THREE.Mesh(g, groundMat);
    ground.receiveShadow = true;
    if (look === "real") ground.renderOrder = 1;                                   // vẽ sau cùng: chỗ bị nhà / cây che không phải tô (đỡ tốn card đồ hoạ)
    group.add(ground);
  }

  // ---------- Nước: sông (dải chạy theo dòng, ảnh trôi theo dòng chảy) + hồ ----------
  const wtex = waterTexture();
  const riverTex = wtex.clone(); riverTex.needsUpdate = true;
  const lakeTex = wtex.clone(); lakeTex.needsUpdate = true; lakeTex.repeat.set(12, 12);
  const waterMat = (map, color = 0xbfe3ff) => new THREE.MeshStandardMaterial({ map, color, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.88 });
  {
    const P = [], UV = [], I = [], DEP = [], DD = [];
    const COL = RS.material ? [-1, -0.6, -0.25, 0, 0.25, 0.6, 1] : [-1, 1], C = COL.length;   // vật liệu riêng: nhiều cột ngang (sâu giữa, nông 2 mép)
    let along = 0;
    riverS.forEach((s, i) => {
      const a = riverS[Math.max(0, i - 1)], b = riverS[Math.min(riverS.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      if (i) along += Math.hypot(s.x - riverS[i - 1].x, s.z - riverS[i - 1].z);
      const y = riverLevel(s.t), w = RW + 2;
      for (const c of COL) {
        const x = s.x - nx * w * c, z = s.z - nz * w * c;
        P.push(x, y, z); UV.push((c + 1) / 2, along / 30); DD.push(99);
        DEP.push(Math.max(0.03, y - heightAt(x, z)));
      }
      const inL = (q) => lakes.some((L) => Math.hypot(q.x - L.x, q.z - L.z) < L.r * 0.85);   // đoạn sông nằm trong hồ / vũng: không vẽ (khỏi 2 lớp nước)
      if (i && !(inL(s) && inL(riverS[i - 1]))) for (let c = 0; c < C - 1; c++) { const k = i * C + c, p = k - C; I.push(p, k, p + 1, p + 1, k, k + 1); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
    if (RS.material) { g.setAttribute("aDepth", new THREE.Float32BufferAttribute(DEP, 1)); g.setAttribute("aD", new THREE.Float32BufferAttribute(DD, 1)); }
    g.setIndex(I);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, RS.material ?? waterMat(riverTex, RS.color));
    if (RS.material) { m.renderOrder = 3; m.userData.noCast = true; }
    m.name = "river";
    m.receiveShadow = true;
    group.add(m);
  }
  lakes.forEach((L) => {
    if (L.material) {                                         // vật liệu riêng (vd clearWater): lưới tròn chia vòng, aDepth = độ sâu tại đỉnh (giữa đậm, mép trong)
      const g = new THREE.RingGeometry(0.01, L.r * (L.disc ?? 1.3), 64, 10).rotateX(-Math.PI / 2), lv = levelOf(L), P = g.attributes.position, dep = [], dd = [];
      for (let i = 0; i < P.count; i++) { dep.push(Math.max(0.03, lv - heightAt(L.x + P.getX(i), L.z + P.getZ(i)))); dd.push(99); }
      g.setAttribute("aDepth", new THREE.Float32BufferAttribute(dep, 1)); g.setAttribute("aD", new THREE.Float32BufferAttribute(dd, 1));
      const m = new THREE.Mesh(g, L.material);
      m.position.set(L.x, lv, L.z); m.renderOrder = 3; m.userData.noCast = true;
      group.add(m);
      return;
    }
    const m = new THREE.Mesh(new THREE.CircleGeometry(L.r * (L.disc ?? 1.3), L.r < 30 ? 32 : 64), waterMat(lakeTex, L.color));
    m.rotation.x = -Math.PI / 2;
    m.position.set(L.x, levelOf(L), L.z);
    m.receiveShadow = true;
    group.add(m);
  });

  // ---------- Đường đất + cầu gỗ chỗ cắt qua sông ----------
  const bridges = [];
  const decks = [];                                           // mặt cầu để đi bộ: { ax, az, ux, uz, len, hw, y0, y1 } (y nội suy dọc cầu)
  const addDeck = (a, b, hw, y0, y1, ext = 0) => {
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    decks.push({ ax: a.x - ux * ext, az: a.z - uz * ext, ux, uz, len: l + ext * 2, hw, y0, y1 });
  };
  for (const pathS of pathsS) {
    const P = [], I = [], pb = [];
    pathS.forEach((s, i) => {
      const a = pathS[Math.max(0, i - 1)], b = pathS[Math.min(pathS.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      [1, -1].forEach((k) => { const x = s.x + nx * 3 * k, z = s.z + nz * 3 * k; P.push(x, Math.max(heightAt(x, z), waterAt(x, z) ? 99 : -99) + 0.12, z); });
      if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    });
    // chỗ nằm trên mặt nước thì hạ xuống dưới (cầu sẽ che)
    for (let i = 1; i < P.length; i += 3) if (P[i] > 50) P[i] = -5;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    let pathMat;
    if (look === "real") {                                                          // đường đất dán ảnh đất (theo mét, như mặt đất)
      g.setAttribute("uv", new THREE.Float32BufferAttribute(P.filter((_, i) => i % 3 !== 1).map((v) => v / SOIL_M), 2));
      pathMat = new THREE.MeshStandardMaterial({ map: soilTexture(), color: 0xe8e4e0, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    } else pathMat = new THREE.MeshStandardMaterial({ color: 0xa88c62, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const road = new THREE.Mesh(g, pathMat);
    road.receiveShadow = true;
    group.add(road);
    // Cầu: tìm đoạn đường nằm trên nước
    let inW = false, start = null;
    pathS.forEach((s, i) => {
      const w = !!waterAt(s.x, s.z);
      if (w && !inW) start = pathS[Math.max(0, i - 3)];
      if (!w && inW) pb.push([start, pathS[Math.min(pathS.length - 1, i + 2)]]);
      inW = w;
    });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8d6e4a, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.9 });
    bridges.push(...pb);
    if (RS.bridge) pb.forEach(([a, b]) => {
      const bg = new THREE.Group();
      const len = Math.hypot(b.x - a.x, b.z - a.z) + 6, ya = Math.max(heightAt(a.x, a.z), 0), yb = Math.max(heightAt(b.x, b.z), 0);
      const deckY = Math.max(ya, yb, riverLevel(nearest(riverS, (a.x + b.x) / 2, (a.z + b.z) / 2).t) + 1.6) + 0.3;
      bg.position.set((a.x + b.x) / 2, deckY, (a.z + b.z) / 2);
      addDeck(a, b, 3.2, deckY + 0.09, deckY + 0.09, 3);
      bg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      for (let x = -len / 2; x < len / 2; x += 0.6) bg.add(box(0.5, 0.18, 6.4, wood, x + 0.3, 0, 0));       // ván cầu
      [-1, 1].forEach((s) => {
        bg.add(box(len, 0.3, 0.25, dark, 0, -0.25, s * 3));
        bg.add(box(len, 0.12, 0.12, dark, 0, 1.0, s * 3.1));                                              // tay vịn
        for (let x = -len / 2; x <= len / 2; x += 2.5) {
          bg.add(box(0.15, 1.1, 0.15, dark, x, 0.45, s * 3.1));
          bg.add(cyl(0.22, 6, dark, x, -3, s * 3, { seg: 6 }));                                           // cọc cầu cắm xuống nước
        }
      });
      bg.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      group.add(bg);
    });
  }
  const allPathS = pathsS.flat();
  const pathNear = allPathS.length ? makeIndex(allPathS, 40) : null;
  const nearPath = (x, z) => !!pathNear && pathNear(x, z, 8).d < 6;

  // ---------- Đường nhựa xe chạy: dải mặt đường + lề đất + cầu bê tông chỗ qua nước ----------
  // project(x, z) -> { s: quãng đường dọc theo đường, off: lệch ngang (+ là bên phải theo chiều đi), d: khoảng cách tới tim đường, y: độ cao mặt đường, dir: [dx, dz] }
  let roadApi = null;
  if (roadS) {
    const L = roadS.length;
    const dirAt = (i) => { const a = roadS[Math.max(0, i - 1)], b = roadS[Math.min(L - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
    const ribbon = (w0, w1, dy, mat, uvScale) => {
      const P = [], UV = [], I = [];
      roadS.forEach((p, i) => {
        const [dx, dz] = dirAt(i), nx = -dz, nz = dx;
        P.push(p.x + nx * w0, p.y + dy, p.z + nz * w0, p.x + nx * w1, p.y + dy, p.z + nz * w1);
        UV.push(0, p.s / uvScale, 1, p.s / uvScale);
        if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    const asphalt = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const shoulder = new THREE.MeshStandardMaterial({ color: 0xa4906a, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    ribbon(RH, -RH, 0.12, asphalt, 14);
    ribbon(RH + 2.6, RH, 0.06, shoulder, 10);
    ribbon(-RH, -RH - 2.6, 0.06, shoulder, 10);
    // Cầu: các đoạn liên tiếp nằm trên nước -> mặt cầu, lan can, trụ cầu
    const concrete = new THREE.MeshStandardMaterial({ color: 0xbfc4c9, roughness: 0.85 }), rail = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.5, metalness: 0.3 });
    const spans = [];
    let st = -1;
    roadBridge.forEach((b, i) => { if (b && st < 0) st = i; if ((!b || i === L - 1) && st >= 0) { spans.push([Math.max(0, st - 4), Math.min(L - 1, i + 3)]); st = -1; } });
    spans.forEach(([i0, i1]) => {
      const bg = new THREE.Group();
      for (let i = i0; i < i1; i++) {
        const a = roadS[i], b = roadS[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), ang = Math.atan2(b.z - a.z, b.x - a.x);
        const seg = new THREE.Group();
        seg.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        seg.rotation.set(0, -ang, Math.atan2(b.y - a.y, len), "YZX");
        seg.add(box(len + 0.3, 0.9, RH * 2 + 1.6, concrete, 0, -0.35, 0));                          // mặt cầu
        [-1, 1].forEach((k) => {
          seg.add(box(len + 0.3, 0.5, 0.35, concrete, 0, 0.3, k * (RH + 0.6)));                     // gờ chắn
          seg.add(box(len + 0.1, 0.12, 0.12, rail, 0, 1.15, k * (RH + 0.6)));                      // tay vịn
          seg.add(box(0.14, 0.7, 0.14, rail, 0, 0.8, k * (RH + 0.6)));
        });
        bg.add(seg);
        addDeck(a, b, RH + 1, a.y + 0.12, b.y + 0.12);
        if ((i - i0) % 4 === 2) {                                                                   // trụ cầu
          const pier = box(2.2, 14, RH * 2, concrete, a.x, a.y - 7.6, a.z);
          pier.rotation.y = -ang;
          bg.add(pier);
        }
      }
      bg.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      group.add(bg);
      bridges.push([roadS[i0], roadS[i1]]);
    });
    const project = (x, z) => {
      const n = roadNear(x, z, 200);
      if (n.i < 0) return null;
      // chiếu lên đoạn thẳng gần nhất (trước / sau điểm mẫu)
      let best = null;
      for (const j of [n.i - 1, n.i]) {
        if (j < 0 || j >= L - 1) continue;
        const a = roadS[j], b = roadS[j + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
        const u = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
        const px = a.x + ex * u, pz = a.z + ez * u, d = Math.hypot(x - px, z - pz);
        if (!best || d < best.d) {
          const l = Math.sqrt(l2), side = Math.sign(ex * (z - a.z) - ez * (x - a.x)) || 1;
          best = { d, off: d * side, s: a.s + (b.s - a.s) * u, y: a.y + (b.y - a.y) * u, dir: [ex / l, ez / l], i: j, bridge: roadBridge[j] || roadBridge[j + 1] };
        }
      }
      return best;
    };
    const at = (sv) => {                                   // điểm trên tim đường ở quãng đường s
      sv = Math.max(0, Math.min(roadS[L - 1].s, sv));
      let lo = 0, hi = L - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (roadS[m].s <= sv) lo = m; else hi = m; }
      const a = roadS[lo], b = roadS[hi], u = (sv - a.s) / (b.s - a.s || 1);
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, s: sv, dir: [(b.x - a.x) / l, (b.z - a.z) / l] };
    };
    roadApi = { samples: roadS, width: RH * 2, length: roadS[L - 1].s, project, at, nearest: (x, z, r) => roadNear(x, z, r) };
  }
  const nearRoad = (x, z) => !!roadNear && roadNear(x, z, RH + 10).d < RH + 7;

  // ---------- Cây cối, bụi, đá, hoa, lau sậy (vẽ hàng loạt, chia ô 500m) ----------
  const R = N.rnd;
  const CH = 500;
  const SMALL = { tuft: 1, flower: 1 }, CS = 100;      // cỏ cao, hoa: ô nhỏ 100m -> chỉ vẽ các ô gần camera (updateDetail)
  const CT = 125;                                       // nearR: cây chi tiết chia ô 125 m (chỉ ô gần mới vẽ), bản nhẹ vẫn ô 500 m
  const cellOf = (type) => (SMALL[type] ? CS : nearR && PROTOS_LITE[type] ? CT : CH);
  const buckets = {};                                   // "loại|ô" -> danh sách ma trận
  const put = (type, x, y, z, sc, rotY = R() * Math.PI * 2, tint = 1) => {
    const c = cellOf(type);
    const key = `${type}|${Math.floor(x / c)}|${Math.floor(z / c)}`;
    (buckets[key] = buckets[key] || []).push([x, y, z, sc, rotY, tint]);
    const r = SOLID[type] ? SOLID[type] * sc : 0;
    if (r > 0.4) { const k = `${Math.floor(x / 20)},${Math.floor(z / 20)}`; (solids[k] = solids[k] || []).push([x, z, r]); }
  };
  const SOLID = { tall: 0.5, pine: 0.5, round: 0.45, birch: 0.35, rock: 0.55, log: 0.5, acacia: 0.4, palm: 0.35, cactus: 0.35, boulder: 1.3 };   // bán kính thân cây / tảng đá (nhân tỉ lệ)
  const solids = {};
  // Các vật cản cứng quanh (x, z) trong bán kính r: [[x, z, bán kính], ...]
  const solidsNear = (x, z, r = 10) => {
    const out = [], c0 = Math.floor((x - r) / 20), c1 = Math.floor((x + r) / 20), d0 = Math.floor((z - r) / 20), d1 = Math.floor((z + r) / 20);
    for (let a = c0; a <= c1; a++) for (let b = d0; b <= d1; b++) for (const o of solids[`${a},${b}`] || []) if (Math.hypot(o[0] - x, o[1] - z) < r + o[2]) out.push(o);
    return out;
  };
  const riverDist = (x, z) => Math.min(1e9, riverNear(x, z, RW + 165).d);
  // Độ dày rừng ở một điểm: các vùng rừng + nhiễu, 0 trong khu phố
  function forestDensity(x, z) {
    const w = wild(x, z);
    if (w < 0.6) return 0;
    let d = 0;
    const rd = riverDist(x, z);
    if (RS.trees && rd > RW + 18 && rd < RW + 160) d += 0.5 * smooth(RW + 160, RW + 40, rd);        // dọc 2 bờ sông
    for (const L of lakes) { const ld = Math.hypot(x - L.x, z - L.z) - L.r * 1.15; if (ld > 10 && ld < 170) d += 0.35 * smooth(170, 40, ld); }
    if (forests) {
      for (const F of forests) { const fd = Math.hypot(x - F.x, z - F.z); if (fd < F.r) d += F.d * smooth(F.r, F.r * 0.6, fd); }
    } else {
      if (z < -430 && z > -1250) d += 0.55 * smooth(-430, -560, z);                                 // chân núi phía bắc
      if (x > 380 && x < 820 && z > -520 && z < 380) d += 0.55;                                     // rừng phía đông
      if (z > 380 && z < 950 && x > -380 && x < 320) d += 0.3;                                      // rừng thưa phía nam
    }
    if (biomes) d = d * biomes.mix(x, z, (B) => B.forest) + biomes.mix(x, z, (B) => B.trees);       // sa mạc không rừng, vùng rừng rậm thêm
    d *= 0.55 + 0.9 * Math.max(0, N.fbm(x / 160 + 11, z / 160 + 4));                                 // chỗ dày chỗ thưa
    return d * w;
  }
  const STEP = 11;
  const clears = !meadow?.clear ? [] : Array.isArray(meadow.clear[0]) ? meadow.clear : [meadow.clear];
  for (let gx = -half + 20; gx < half - 20; gx += STEP) {
    for (let gz = -half + 20; gz < half - 20; gz += STEP) {
      const x = gx + (R() - 0.5) * STEP * 0.9, z = gz + (R() - 0.5) * STEP * 0.9;
      if (Math.abs(x) > half - 30 || Math.abs(z) > half - 30) continue;
      const w = wild(x, z);
      const cleared = clears.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr);
      if ((meadow?.tuft ? cleared : w < 0.25) || waterAt(x, z) || nearLake(x, z, 7) || nearPath(x, z) || nearRoad(x, z)) continue;   // thảo nguyên: cỏ mọc sát tới làng
      const y = heightAt(x, z);
      const sl = slopeAt(x, z);
      if (y < -0.6) continue;                                                       // bờ sũng nước
      const dens = Math.min(0.97, forestDensity(x, z) * 1.6);
      if (y < 95 && sl < 0.45 && R() < dens) {
        const pineZone = smooth(30, 70, y) + (z < -500 ? 0.5 : 0);                   // lên cao toàn thông
        // giữa rừng (dày) có thể mọc 2 cây trong 1 ô -> rừng rậm
        const n = dens > 0.7 && R() < 0.6 ? 2 : 1;
        for (let k = 0; k < n; k++) {
          const tx = x + (k ? (R() - 0.5) * STEP : 0), tz = z + (k ? (R() - 0.5) * STEP : 0);
          if (k && nearRoad(tx, tz)) continue;
          const r = R(), TB = biomes?.pick(tx, tz, R());
          const type = TB?.treeTypes.length && pineZone < 0.5 ? TB.treeTypes[Math.floor(r * TB.treeTypes.length)] : r < 0.35 + pineZone * 0.6 ? "pine" : r < 0.8 ? "round" : "birch";
          put(type, tx, heightAt(tx, tz), tz, 0.8 + R() * 0.8 + dens * 0.4, undefined, 0.85 + R() * 0.3);
        }
        if (R() < 0.35) put("bush", x + (R() - 0.5) * 6, y, z + (R() - 0.5) * 6, 0.7 + R() * 0.8);
        continue;
      }
      // Đồng cỏ: cây lẻ, bụi, hoa, đá
      if (y < 60 && sl < 0.35) {
        const r = R(), B = biomes?.pick(x, z, R());
        const lone = B ? B.lone : { type: R() < 0.6 ? "round" : "birch", p: 0.012 }, pl = lone?.p ?? 0;
        const bushP = pl + (B ? (B.bush ?? (B.key === "desert" ? 0.006 : 0.028)) : 0.028), flowerP = bushP + (B ? B.flowers : 0.015);
        if (r < pl) put(lone.type, x, y, z, 0.9 + R() * 0.6, undefined, 0.9 + R() * 0.2);
        else if (r < bushP) put("bush", x, y, z, 0.6 + R() * 0.9, undefined, B?.key === "desert" ? 0.75 : 1);
        else if (r < flowerP && w > 0.5) for (let k = 0; k < 4; k++) put("flower", x + (R() - 0.5) * 4, y, z + (R() - 0.5) * 4, 0.8 + R() * 0.6, undefined, k);
        else if (meadow?.log && B?.key !== "desert" && r < flowerP + 0.01 * meadow.log) put("log", x, y, z, 0.8 + R() * 0.6);
        if (meadow?.tuft) {                                                           // bụi cỏ cao mọc thành đám (chỗ dày chỗ thưa)
          if (B && R() < B.cactus) put("cactus", x + (R() - 0.5) * 6, y, z + (R() - 0.5) * 6, 0.7 + R() * 0.7);
          if (B && R() < B.boulder) put("boulder", x, y - 0.4, z, 0.8 + R() * 1.4, undefined, 0.85 + R() * 0.3);
          const patch = Math.max(0, N.fbm(x / 70 + 5, z / 70 - 3) + 0.25) * meadow.tuft * 2.2 * (B ? B.tuft : 1) * (meadow.tuftAt ? meadow.tuftAt(x, z) : 1);   // tuftAt: dày thêm theo chỗ (thảo nguyên)
          for (let k = Math.floor(patch * 5 + R()); k > 0; k--) {
            const tx = x + (R() - 0.5) * STEP, tz = z + (R() - 0.5) * STEP;
            if (!nearPath(tx, tz)) put("tuft", tx, heightAt(tx, tz), tz, 0.9 + R() * 1.1, undefined, 0.8 + R() * 0.35);
          }
        }
      }
      // vách thung lũng: thông bám sườn (chưa quá dốc), không đặt đá trên vách dựng đứng (trông như bay lơ lửng)
      if (valleys && wallPines && sl > 0.2 && sl < 0.75 && y < 110 && R() < 0.3) { put("pine", x, y - sl * 0.8, z, 0.9 + R() * 0.7, undefined, 0.8 + R() * 0.25); continue; }
      if (slopeRocks && (sl > 0.3 || y > 50) && sl < 0.8 && R() < 0.025 + Math.min(0.08, sl * 0.08)) put("rock", x, y - 0.2 - sl * 1.2, z, 0.8 + R() * 2.4);
      else if (y < 2 && y > -0.6 && R() < 0.06) put("rock", x, y - 0.1, z, 0.3 + R() * 0.7);
    }
  }
  // Lau sậy ven hồ và ven sông
  for (const L of lakes) for (let k = 0; k < L.r * 1.2; k++) {
    const a = R() * Math.PI * 2, d = lakeR(L, L.x + Math.cos(a) * L.r, L.z + Math.sin(a) * L.r) * (0.96 + R() * 0.1);
    const x = L.x + Math.cos(a) * d, z = L.z + Math.sin(a) * d;
    const WB = biomes?.main(x, z);
    if (WB?.waterTree) {                                                            // ốc đảo: cây chà là quanh hồ
      if (R() < 0.35) { const e = d + 6 + R() * 18, px = L.x + Math.cos(a) * e, pz = L.z + Math.sin(a) * e; put(WB.waterTree, px, heightAt(px, pz), pz, 0.8 + R() * 0.5); }
      continue;
    }
    put("reed", x, Math.max(LAKE_LEVEL, heightAt(x, z)) - 0.2, z, 0.8 + R() * 0.6);
  }
  riverS.forEach((s, i) => {
    if (i % 2) return;
    [1, -1].forEach((k) => {
      if (R() < 0.5) return;
      const a = riverS[Math.min(riverS.length - 1, i + 1)], dx = a.x - s.x, dz = a.z - s.z, l = Math.hypot(dx, dz) || 1;
      const x = s.x - (dz / l) * (RW + R() * 3) * k, z = s.z + (dx / l) * (RW + R() * 3) * k;
      put("reed", x, Math.max(riverLevel(s.t), heightAt(x, z)) - 0.2, z, 0.7 + R() * 0.6);
    });
  });
  // Dựng InstancedMesh cho từng loại trong từng ô
  const mats = {};
  const FLOWER = [0xff4d6d, 0xffd166, 0xffffff, 0xb388ff, 0xff9f1c, 0x4dabf7];
  const protos = {};
  const counts = {};
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3(), col = new THREE.Color();
  const detailIM = [];                                  // InstancedMesh ô nhỏ (cỏ, hoa) - ẩn khi xa camera
  const farIM = [];                                     // cây, đá (ô 500 m) - ẩn khi xa hơn farR (bản đồ rất rộng cho nhẹ)
  const nearIM = [];                                    // nearR: cây đầy đủ (ô 125 m) - chỉ vẽ ô gần chỗ nhìn
  const uRange = { value: new THREE.Vector3(0, 0, nearR) };
  if (nearR) {                                          // gom cây của các ô 125 m thành ô 500 m cho bản nhẹ
    const lite = {};
    for (const key in buckets) {
      const [type, ci, ck] = key.split("|");
      if (!PROTOS_LITE[type]) continue;
      const k = `${type}~|${Math.floor((+ci * CT) / CH)}|${Math.floor((+ck * CT) / CH)}`;
      (lite[k] = lite[k] || []).push(...buckets[key]);
    }
    Object.assign(buckets, lite);
  }
  Object.entries(buckets).forEach(([key, list]) => {
    const [tkey, ci, ck] = key.split("|"), isLite = tkey.endsWith("~"), type = isLite ? tkey.slice(0, -1) : tkey;
    const isNear = !isLite && cellOf(type) === CT;
    if (!protos[tkey]) {
      protos[tkey] = isLite ? PROTOS_LITE[type]() : PROTOS[type]();
      mats[tkey] = new THREE.MeshLambertMaterial({ vertexColors: true, side: type === "tuft" ? THREE.DoubleSide : THREE.FrontSide });
      if (isLite) rangeSwap(mats[tkey], uRange, "far"); else if (isNear) rangeSwap(mats[tkey], uRange, "near");
      if (protos[tkey].attributes.skin) treeSkin(mats[tkey]);   // cây có dán ảnh vỏ / lá
    }
    const im = new THREE.InstancedMesh(protos[tkey], mats[tkey], list.length);
    im.name = tkey;                                     // tên loại (bảng đo Shift+F3 trong perf.js)
    list.forEach(([x, y, z, s, ry, tint], i) => {
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry);
      sc.set(s, s * (type === "rock" ? 0.6 + (tint % 1) : 1), s);
      m4.compose(p3.set(x, y, z), q, sc);
      im.setMatrixAt(i, m4);
      if (type === "flower") im.setColorAt(i, col.set(FLOWER[tint % FLOWER.length]));
      else im.setColorAt(i, col.setScalar(tint));
    });
    im.castShadow = type !== "flower" && type !== "reed" && type !== "tuft" && !isLite;
    im.receiveShadow = !isLite;
    im.computeBoundingSphere();
    if (SMALL[type]) { im.userData.cell = [+ci * CS, +ck * CS]; detailIM.push(im); }
    else if (isNear) { im.userData.cell = [+ci * CT, +ck * CT]; im.visible = false; nearIM.push(im); }
    else { im.userData.cell = [+ci * CH, +ck * CH]; farIM.push(im); }
    group.add(im);
    if (!isLite) counts[type] = (counts[type] || 0) + list.length;
  });

  return {
    group, heightAt, isWater, waterAt, nearLake, slopeAt, counts, bridges, wild, solidsNear,
    riverLevel,                                         // riverLevel(t): mực nước sông tại t (0 đầu .. 1 cuối)
    forEachSolid: (fn) => { for (const k in solids) solids[k].forEach(([x, z, r]) => fn(x, z, r)); },   // mọi thân cây / tảng đá (để chặn đường đi)
    road: roadApi,
    // Độ cao chỗ bánh xe chạm: trên đường / cầu lấy đúng mặt đường, ngoài ra lấy mặt đất
    surfaceAt(x, z) {
      if (roadApi) { const p = roadApi.project(x, z); if (p && (p.d < RH + 0.3 || (p.bridge && p.d < RH + 1))) return p.y + 0.12; }
      return heightAt(x, z);
    },
    // Thêm mặt cầu đi bộ cho cầu dựng ngoài (vd scenery.js bridge): a, b = 2 đầu cầu {x, z}, hw: nửa bề rộng, y0 / y1: độ cao mặt cầu 2 đầu, ext: kéo dài ra 2 đầu
    addDeck,
    // Người / thú đứng: trên mặt cầu thì lấy độ cao mặt cầu (không chìm xuống lòng sông dưới gầm cầu)
    standAt(x, z) {
      let g = heightAt(x, z);
      if (RS.wade != null && x > rbox[0] - RW && x < rbox[1] + RW && z > rbox[2] - RW && z < rbox[3] + RW) {   // lội suối: ngập tới wade m, không chìm xuống đáy
        const n = riverNear(x, z, RW + 1);
        if (n.d < RW) g = Math.max(g, riverLevel(n.t) - RS.wade * Math.min(1, (RW - n.d) / 1.5));
      }
      for (const D of decks) {
        const px = x - D.ax, pz = z - D.az, t = px * D.ux + pz * D.uz;
        if (t < 0 || t > D.len || Math.abs(px * -D.uz + pz * D.ux) > D.hw) continue;
        const y = D.y0 + (D.y1 - D.y0) * (t / D.len);
        if (y > g) return y;
      }
      return g;
    },
    // Chỉ vẽ cỏ cao / hoa trong bán kính r quanh điểm camera đang nhìn (gọi mỗi khung hình hoặc khi camera đổi chỗ)
    //   cây / đá: ô xa hơn farR (tuỳ chọn createTerrain({ farR })) cũng ẩn
    //   nearR: cây trong vòng nearR quanh (x, z) vẽ đầy đủ, ngoài vòng vẽ bản nhẹ (PROTOS_LITE)
    updateDetail(x, z, r = 170) {
      for (const im of detailIM) {
        const [cx, cz] = im.userData.cell;
        const dx = Math.max(cx - x, 0, x - cx - CS), dz = Math.max(cz - z, 0, z - cz - CS);
        im.visible = dx * dx + dz * dz < r * r;
      }
      if (farR < Infinity) for (const im of farIM) {
        const [cx, cz] = im.userData.cell;
        const dx = Math.max(cx - x, 0, x - cx - CH), dz = Math.max(cz - z, 0, z - cz - CH);
        im.visible = dx * dx + dz * dz < farR * farR;
      }
      if (nearR) {                                      // cây đầy đủ chỉ ở các ô chạm vòng nearR; bản nhẹ tự bỏ phần trong vòng (rangeSwap)
        uRange.value.set(x, z, nearR);
        for (const im of nearIM) {
          const [cx, cz] = im.userData.cell;
          const dx = Math.max(cx - x, 0, x - cx - CT), dz = Math.max(cz - z, 0, z - cz - CT);
          im.visible = dx * dx + dz * dz < nearR * nearR;
        }
      }
    },
    update(t) {
      riverTex.offset.y = -t * 0.25;      // nước sông trôi theo dòng
      lakeTex.offset.set(Math.sin(t * 0.1) * 0.05, t * 0.01);
    },
  };
}
