// CHI TIẾT MẶT ĐẤT cho nền tô màu theo đỉnh (vertexColors): phủ ảnh cỏ (chỗ màu xanh) / ảnh đất (chỗ nâu, cát) theo toạ độ thế giới,
// giữ nguyên sắc màu nền (ảnh chia cho màu trung bình -> chỉ thêm sáng / tối từng ngọn cỏ, hạt sỏi), mờ dần theo khoảng cách (đỡ nhiễu xa),
// thêm vệt loang to (macro) để đồng cỏ không đều một màu. Chỗ quá sáng (tuyết) thì không phủ.
//   import { addGroundDetail } from "./lib3d/grounddetail.js";
//   addGroundDetail(groundMat, { fade: 240, strength: 0.75 })   // gọi 1 lần trước khi vẽ
import { THREE } from "../../lib3d/core.js";
import { grassTexture, soilTexture, GRASS_M, SOIL_M } from "../../lib3d/groundtex.js";
import { groundNoise } from "../../lib3d/terrain.js";

export function addGroundDetail(material, { fade = 240, strength = 0.9, macro = 1, grassK = 0.62 } = {}) {
  // grassK: nhân độ sáng chỗ cỏ (nền cỏ tô màu đỉnh thường quá sáng dưới nắng -> chói, mất hết vân)
  const G = grassTexture(), S = soilTexture();
  const U = { uGrass: { value: G }, uSoil: { value: S }, uNoise: { value: groundNoise() }, uFade: { value: fade }, uGK: { value: grassK }, uStr: { value: strength }, uMac: { value: macro } };
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "varying vec3 vGW;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = `varying vec3 vGW;
uniform sampler2D uGrass, uSoil, uNoise; uniform float uGK, uFade, uStr, uMac;
` + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
  {
    vec3 base = diffuseColor.rgb;
    vec3 uGA = max(textureLod(uGrass, vec2(0.5), 14.0).rgb, vec3(0.02)), uSA = max(textureLod(uSoil, vec2(0.5), 14.0).rgb, vec3(0.02));   // màu trung bình = mức ảnh nhỏ nhất (1 điểm ảnh)
    float gr = clamp((base.g - max(base.r * 0.9, base.b)) * 9.0, 0.0, 1.0);          // độ "xanh cỏ" của màu nền
    vec3 gd = texture2D(uGrass, vGW.xz / ${GRASS_M.toFixed(1)}).rgb / uGA;
    vec3 sd = texture2D(uSoil, vGW.xz / ${SOIL_M.toFixed(1)}).rgb / uSA;
    vec3 det = mix(vec3(dot(sd, vec3(0.33))), gd, gr);                                  // đất: chỉ lấy độ sáng (giữ màu cát / bùn của nền)
    float far = clamp(1.0 - length(vGW - cameraPosition) / uFade, 0.0, 1.0);
    float snow = smoothstep(0.5, 0.8, min(base.r, min(base.g, base.b)));               // tuyết: trắng (cả 3 màu đều sáng)
    float k = uStr * far * far * (1.0 - snow);
    // vạt loang lớn: chỗ cỏ tốt xanh sẫm, chỗ cỏ úa ngả vàng, chỗ đất sáng / tối (nhiễu 300 m + 80 m + 25 m)
    vec4 n1 = texture2D(uNoise, vGW.xz / 300.0), n2 = texture2D(uNoise, vGW.xz / 80.0 + 0.31), n3 = texture2D(uNoise, vGW.xz / 25.0 + 0.7);
    float dry = smoothstep(0.35, 0.85, n1.r * 0.6 + n2.g * 0.4), lush = smoothstep(0.55, 0.9, n2.b * 0.6 + n1.a * 0.4);
    vec3 tintG = mix(mix(vec3(0.92), vec3(1.0, 0.86, 0.5), dry), vec3(0.5, 0.68, 0.45), lush) * (0.78 + 0.22 * n3.r);   // (chỉ làm tối: nền cỏ sáng gần chói, tăng sáng thì không thấy)
    vec3 tintS = vec3(0.86 + 0.28 * (n2.r * 0.7 + n3.g * 0.3));
    vec3 tint = mix(tintS, tintG / 0.8 * uGK, gr);
    diffuseColor.rgb = base * mix(vec3(1.0), clamp(det, 0.0, 2.5), k) * mix(vec3(1.0), tint, uMac * (1.0 - snow));
  }`);
  };
  material.customProgramCacheKey = () => "grounddetail";
  material.needsUpdate = true;
  return material;
}
