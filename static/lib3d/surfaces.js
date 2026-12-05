// Thư viện ảnh dán tự vẽ bằng code (canvas) cho vật đứng yên: đá núi, gỗ cũ, ngói, đất rêu, đất sỏi.
// Mỗi mặt có 2 ảnh: màu + độ sần (normal map, tính từ độ cao) -> mặt phẳng nhìn lồi lõm thật. Ảnh lặp liền mạch.
//   import { surface, blendSurface, topCover, SCALE } from "./lib3d/surfaces.js";
//   const mat = surface("rock");                    // vật liệu dùng chung (gọi nhiều lần vẫn 1 bản) -> các khối cùng mặt gộp được 1 lệnh vẽ
//   surface("moss", { repeat: [25, 25], vertexColors: true })   // bản riêng: lặp ảnh nhiều lần / nhân thêm màu đỉnh
//   blendSurface("moss", "dirt")    // 2 mặt trộn theo thuộc tính đỉnh "blend" (0 = mặt 1, 1 = mặt 2): mặt đất có đường mòn
//   topCover(surface("rock"), "moss")   // mặt hướng lên trời (gờ đá, đỉnh vách) phủ rêu, mặt đứng giữ nguyên
//   Mặt có sẵn: rock (đá núi xếp tầng, vệt nước chảy), wood (gỗ cũ), tiles (ngói âm dương), moss (đất phủ rêu), dirt (đất ướt có sỏi),
//     lacquer (gỗ sơn son đỏ bong tróc - cột, xà nhà cổ), ashlar (đá khối xếp có mạch vữa - nền nhà, tường thành)
//   UV tính theo mét: 1 lần lặp ảnh = SCALE[tên] mét (xem cliff(), gate() trong scenery.js)
import { THREE } from "./core.js";
import { cachedCanvas } from "./texcache.js";
import { makeNoise } from "./terrain.js";

export const SCALE = { rock: 10, wood: 2, tiles: 3, moss: 8, dirt: 4, lacquer: 2, ashlar: 3 };
const BUMP = { rock: 1.6, wood: 0.8, tiles: 1.6, moss: 1, dirt: 1.2, lacquer: 0.5, ashlar: 1.4 };          // độ sần

const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const frac = (x) => x - Math.floor(x);

// Nhiễu Perlin tuần hoàn: lưới nhiễu quấn lại sau px, py ô -> ảnh lặp liền mạch (mép trái khớp mép phải, trên khớp dưới)
function pnoise(seed) {
  const R = makeNoise(seed).rnd, p = new Uint8Array(512), perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const n2 = (x, y, px, py) => {
    const fx = Math.floor(x), fy = Math.floor(y);
    x -= fx; y -= fy;
    const X0 = ((fx % px) + px) % px, X1 = (X0 + 1) % px, Y0 = ((fy % py) + py) % py, Y1 = (Y0 + 1) % py;
    const u = fade(x), v = fade(y);
    const aa = p[p[X0] + Y0], ba = p[p[X1] + Y0], ab = p[p[X0] + Y1], bb = p[p[X1] + Y1];
    const l1 = grad(aa, x, y) + u * (grad(ba, x - 1, y) - grad(aa, x, y));
    const l2 = grad(ab, x, y - 1) + u * (grad(bb, x - 1, y - 1) - grad(ab, x, y - 1));
    return (l1 + v * (l2 - l1)) * 0.9;
  };
  return { n2 };
}

// Nhiễu nhiều lớp lặp liền mạch. sx, sy: số ô nhiễu theo u, v trong 1 ảnh (số nguyên; sy khác sx -> vệt kéo dài, vd vệt nước chảy dọc)
function tileFbm(N, u, v, sx, oct = 4, sy = sx) {
  let sum = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { sum += N.n2(u * sx * f, v * sy * f, sx * f, sy * f) * amp; norm += amp; amp *= 0.5; f *= 2; }
  return (sum / norm) * 0.75;
}

// Vẽ ảnh từng điểm: fn(u, v) -> [r, g, b, cao 0..1]. Trả về ảnh màu + ảnh độ sần (normal map tính từ độ cao, lặp liền mạch)
function paintPixels(size, fn, bump) {
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = size; return c; };
  const cc = mk(), nc = mk(), g = cc.getContext("2d"), img = g.createImageData(size, size), d = img.data;
  const H = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const p = fn(x / size, y / size);
      d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2]; d[i * 4 + 3] = 255;
      H[i] = p[3];
    }
  }
  g.putImageData(img, 0, 0);
  const ng = nc.getContext("2d"), nimg = ng.createImageData(size, size), nd = nimg.data, k = bump * size / 64;
  const h = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * k, dy = (h(x, y + 1) - h(x, y - 1)) * k, l = Math.hypot(dx, dy, 1);
      nd[i] = (-dx / l * 0.5 + 0.5) * 255; nd[i + 1] = (dy / l * 0.5 + 0.5) * 255; nd[i + 2] = (1 / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
    }
  }
  ng.putImageData(nimg, 0, 0);
  return { color: cc, normal: nc };
}

// ---------- Các mặt: (u, v) -> [r, g, b, độ cao] ----------
const PAINTERS = {
  // Đá núi xám xanh: tầng đá xếp ngang (v = chiều cao), mảng sáng tối, vệt nước chảy dọc sẫm, khe nứt mảnh, địa y vàng nhạt lấm tấm
  rock() {
    const N = pnoise(11), M = pnoise(12), K = pnoise(13), S = pnoise(14), J = pnoise(15);
    const dark = hex(0x353c3f), light = hex(0x7d8584), moss = hex(0x3d5527), crack = hex(0x1c2123), stain = hex(0x2a2f2c), lichen = hex(0x9a9a6a);
    return paintPixels(512, (u, v) => {
      const big = tileFbm(N, u, v, 4, 4), fine = tileFbm(N, u, v, 32, 2);
      const warp = tileFbm(M, u, v, 3, 2);
      const strata = Math.sin((v * 3 + warp * 2.2 + tileFbm(J, u, v, 2, 2) * 1.5) * Math.PI * 2);   // tầng đá ngang lượn, dày mỏng không đều
      const ledge = Math.pow(clamp01(strata), 6);                                     // mép tầng nhô ra
      let c = mix(dark, light, clamp01(0.5 + big * 1.1 + fine * 0.6 + strata * 0.05));
      c = mix(c, light, ledge * 0.2);
      const jt = Math.abs(tileFbm(J, u, v, 9, 2, 1));                                 // khe nứt dọc chia khối (kiểu đá vôi)
      const joint = jt < 0.02 ? 1 - jt / 0.02 : 0;
      const streak = tileFbm(S, u, v, 28, 3, 2);                                      // vệt nước chảy dọc
      c = mix(c, stain, clamp01((streak - 0.05) * 3) * 0.55);
      c = mix(c, moss, clamp01((tileFbm(M, u, v, 8, 3) - 0.22) * 4) * 0.7);
      if (tileFbm(K, u, v, 90, 1) > 0.38) c = mix(c, lichen, 0.45);
      const k = Math.abs(tileFbm(K, u, v, 6, 3));
      const cr = Math.max(k < 0.012 ? 1 - k / 0.012 : 0, joint);
      c = mix(c, crack, cr * 0.65);
      return [...c, clamp01(0.5 + big * 0.6 + fine * 0.25 + ledge * 0.12 - cr * 0.4)];
    }, BUMP.rock);
  },
  // Gỗ cũ sẫm: vân dọc theo v, thớ lượn sóng, mắt gỗ, vết nứt dọc, mục loang
  wood() {
    const N = pnoise(21), M = pnoise(22), K = pnoise(23);
    const dark = hex(0x24180f), mid = hex(0x5c4030), rot = hex(0x363629), gap = hex(0x110c08);
    return paintPixels(256, (u, v) => {
      const w = tileFbm(N, u, v, 3, 3);
      const knot = Math.max(0, 1 - Math.hypot(frac(u * 2 + 0.3) - 0.5, (frac(v + 0.2) - 0.5) * 0.4) * 9);   // mắt gỗ
      const grain = 0.5 + 0.5 * Math.sin((u * 20 + w * 4 + knot * 3) * Math.PI * 2);
      let c = mix(dark, mid, clamp01(grain * 0.7 + tileFbm(N, u, v, 16, 2) * 0.6 + 0.15 - knot * 0.5));
      c = mix(c, rot, clamp01(tileFbm(M, u, v, 4, 4) * 2.5) * 0.7);
      const cr = Math.abs(tileFbm(K, u, v, 10, 2, 1)) < 0.015 ? 1 : 0;                // nứt dọc thớ
      c = mix(c, gap, cr * 0.8);
      return [...c, clamp01(0.5 + grain * 0.3 - cr * 0.5 - knot * 0.2)];
    }, BUMP.wood);
  },
  // Gỗ sơn son: lớp sơn đỏ sẫm lì, vân gỗ hằn mờ dưới sơn, chỗ sơn bong lộ gỗ nâu, vệt bẩn dọc
  lacquer() {
    const N = pnoise(61), M = pnoise(62), K = pnoise(63);
    const red = hex(0x8c2219), redHi = hex(0xa8382a), wood = hex(0x3a2617), grime = hex(0x3c1610);
    return paintPixels(256, (u, v) => {
      const grain = 0.5 + 0.5 * Math.sin((u * 14 + tileFbm(N, u, v, 3, 3) * 3) * Math.PI * 2);
      let c = mix(red, redHi, clamp01(0.4 + tileFbm(N, u, v, 8, 3) * 1.2 + grain * 0.15));
      const peel = clamp01((tileFbm(M, u, v, 6, 4) - 0.2) * 6);                        // sơn bong
      c = mix(c, mix(wood, red, grain * 0.3), peel);
      c = mix(c, grime, clamp01(tileFbm(K, u, v, 12, 3, 2) * 2) * 0.35);
      return [...c, clamp01(0.6 + grain * 0.1 - peel * 0.25)];
    }, BUMP.lacquer);
  },
  // Đá khối xếp: 4 hàng khối mỗi ảnh, hàng sau lệch nửa khối, mạch vữa sẫm lõm, mỗi khối 1 sắc xám vàng, mép khối mòn, rêu chân mạch
  ashlar() {
    const N = pnoise(71), M = pnoise(72);
    const a = hex(0x8a8478), b = hex(0xa39c8c), mortar = hex(0x3b3833), moss = hex(0x4a5a30);
    const rows = 4, cols = 2;
    return paintPixels(512, (u, v) => {
      const row = Math.floor(v * rows), fy = frac(v * rows), fx = frac(u * cols + (row % 2) * 0.5);
      const id = row * 7 + Math.floor(u * cols + (row % 2) * 0.5) * 3, tone = frac(Math.sin(id * 12.9898) * 43758.5);
      const edge = Math.min(fx * 4, (1 - fx) * 4, fy * 2.2, (1 - fy) * 2.2);           // gần mép khối -> 0
      const wear = tileFbm(N, u, v, 10, 3) * 0.08;
      const bevel = clamp01(edge * 12 + wear * 20);
      let c = mix(a, b, clamp01(tone * 0.8 + tileFbm(N, u, v, 24, 3) * 1.2));
      c = mix(c, mortar, 1 - clamp01((edge - 0.02 + wear) * 30));
      c = mix(c, moss, clamp01((tileFbm(M, u, v, 6, 3) - 0.1) * 3) * (1 - bevel) * 0.8);
      return [...c, clamp01(bevel * 0.7 + tileFbm(N, u, v, 32, 2) * 0.3)];
    }, BUMP.ashlar);
  },
  // Ngói âm dương: hàng ngói chạy theo u (dọc nóc mái), mỗi viên cong (sáng giữa, tối 2 mép), mép dưới hàng đổ bóng, rêu trong rãnh
  tiles() {
    const N = pnoise(31), M = pnoise(32);
    const base = hex(0x343c3e), hi = hex(0x6b7472), shadow = hex(0x121617), moss = hex(0x3f5a2c);
    const cols = 8, rows = 10;
    return paintPixels(512, (u, v) => {
      const row = Math.floor(v * rows), fy = frac(v * rows), fx = frac(u * cols + (row % 2) * 0.5);
      const curve = Math.cos((fx - 0.5) * Math.PI);
      let c = mix(base, hi, curve * 0.6 + tileFbm(N, u, v, 20, 2) * 0.4);
      const groove = fx < 0.06 || fx > 0.94;
      if (groove) c = mix(c, shadow, 0.7);
      if (fy > 0.82) c = mix(c, shadow, (fy - 0.82) / 0.18 * 0.85);
      const m = clamp01((tileFbm(M, u, v, 6, 4) - 0.1) * 4) * (groove ? 1 : 0.5);
      c = mix(c, moss, m * 0.8);
      return [...c, clamp01(curve * 0.7 + (1 - fy) * 0.3 - (groove ? 0.3 : 0))];
    }, BUMP.tiles);
  },
  // Đất phủ rêu: rêu đậm nhạt thành búi, mảng đất nâu, lá mục lấm tấm
  moss() {
    const N = pnoise(41), M = pnoise(42);
    const deep = hex(0x1f3118), mossC = hex(0x4d6c2c), tip = hex(0x6f8a3a), dirt = hex(0x46382a), leaf = hex(0x6a5a32);
    return paintPixels(512, (u, v) => {
      const clump = tileFbm(N, u, v, 6, 5), fine = tileFbm(N, u, v, 48, 2);
      let c = mix(deep, mossC, clamp01(0.5 + clump * 1.4));
      c = mix(c, tip, clamp01(fine * 2.5) * 0.5);
      const bare = clamp01((tileFbm(M, u, v, 4, 4) - 0.12) * 3) * 0.8;
      c = mix(c, dirt, bare);
      const s = tileFbm(N, u, v, 64, 1);
      if (s > 0.42) c = mix(c, leaf, 0.6);
      return [...c, clamp01(0.5 + clump * 0.6 + fine * 0.4 - bare * 0.3)];
    }, BUMP.moss);
  },
  // Đất ướt đường mòn: nâu sẫm, sỏi đá nhỏ xám nhô lên, chỗ trũng tối bóng nước
  dirt() {
    const N = pnoise(51), M = pnoise(52), P = pnoise(53);
    const mud = hex(0x3a2c20), dry = hex(0x6b5640), pebble = hex(0x7a7a72), wet = hex(0x221a13);
    return paintPixels(512, (u, v) => {
      const base = tileFbm(N, u, v, 5, 4);
      let c = mix(mud, dry, clamp01(0.45 + base * 1.2 + tileFbm(N, u, v, 40, 2) * 0.4));
      const pool = clamp01((tileFbm(M, u, v, 3, 3) - 0.15) * 4);
      c = mix(c, wet, pool * 0.6);
      const pb = tileFbm(P, u, v, 26, 2), stone = clamp01((pb - 0.28) * 10);         // sỏi
      c = mix(c, mix(pebble, dry, tileFbm(P, u, v, 80, 1) + 0.5), stone * 0.85);
      return [...c, clamp01(0.45 + base * 0.4 + stone * 0.4 - pool * 0.2)];
    }, BUMP.dirt);
  },
};

// ---------- Ảnh + vật liệu (vẽ 1 lần, dùng chung) ----------
const textures = {}, materials = {};

export function surfaceTexture(name) {
  if (!textures[name]) {
    const fn = PAINTERS[name]; let pair = null;                   // vẽ 1 lần rồi lưu file (texcache.js): có file thì khỏi vẽ
    const color = cachedCanvas(name, fn, "c", () => (pair ??= fn()).color), normal = cachedCanvas(name, fn, "n", () => (pair ??= fn()).normal);
    const tex = (c, srgb) => {
      const t = new THREE.CanvasTexture(c);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    };
    textures[name] = { map: tex(color, true), normalMap: tex(normal, false) };
  }
  return textures[name];
}

function makeMaterial(name, { repeat = null, vertexColors = false, side = THREE.FrontSide } = {}) {
  let { map, normalMap } = surfaceTexture(name);
  if (repeat) {
    [map, normalMap] = [map, normalMap].map((t) => { const r = t.clone(); r.repeat.set(...repeat); r.needsUpdate = true; return r; });
  }
  const n = BUMP[name];
  return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(n, n), vertexColors, side, roughness: 0.9, metalness: 0 });
}

export function surface(name, opts = {}) {
  const key = `${name}|${opts.repeat}|${!!opts.vertexColors}|${opts.side ?? THREE.FrontSide}`;
  if (!materials[key]) materials[key] = makeMaterial(name, opts);
  return materials[key];
}

// 2 mặt trộn theo thuộc tính đỉnh "blend" (Float32, 0..1). Ảnh mặt 2 dùng cùng UV, tự đổi cỡ theo SCALE.
// Luôn bật vertexColors (để nhân màu đỉnh / bóng vẽ sẵn). Dùng: geo.setAttribute("blend", new THREE.BufferAttribute(arr, 1))
export function blendSurface(a, b) {
  const key = `blend|${a}|${b}`;
  if (materials[key]) return materials[key];
  const mat = makeMaterial(a, { vertexColors: true }), t2 = surfaceTexture(b), k = SCALE[a] / SCALE[b];
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { map2: { value: t2.map }, normal2: { value: t2.normalMap }, k2: { value: k } });
    s.vertexShader = "attribute float blend;\nvarying float vBlend;\n" + s.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nvBlend = blend;");
    s.fragmentShader = "uniform sampler2D map2, normal2;\nuniform float k2;\nvarying float vBlend;\n" + s.fragmentShader
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map2, vMapUv * k2).rgb, vBlend);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize(tbn * (texture2D(normal2, vMapUv * k2).xyz * 2.0 - 1.0)), vBlend * 0.8));");
  };
  mat.customProgramCacheKey = () => key;
  return (materials[key] = mat);
}

// Phủ mặt `cover` (vd rêu) lên chỗ hướng lên trời của vật liệu `mat`: from..to = độ ngửa của mặt (0 đứng, 1 nằm ngang).
// Viền phủ lởm chởm theo ảnh phủ (không thành đường thẳng). Trả về vật liệu mới (dùng chung theo mat + cover).
export function topCover(mat, cover, { from = 0.45, to = 0.8 } = {}) {
  const key = `cover|${mat.uuid}|${cover}|${from}|${to}`;
  if (materials[key]) return materials[key];
  const m = mat.clone(), t2 = surfaceTexture(cover), k = 1.7;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { coverMap: { value: t2.map }, kc: { value: k }, cFrom: { value: from }, cTo: { value: to } });
    s.vertexShader = "varying float vUp;\n" + s.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;");
    s.fragmentShader = "uniform sampler2D coverMap;\nuniform float kc, cFrom, cTo;\nvarying float vUp;\n" + s.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
vec3 cov = texture2D(coverMap, vMapUv * kc).rgb;
diffuseColor.rgb = mix(diffuseColor.rgb, cov, smoothstep(cFrom, cTo, vUp + (cov.g - 0.12) * 1.5));`);
  };
  m.customProgramCacheKey = () => key;
  return (materials[key] = m);
}
