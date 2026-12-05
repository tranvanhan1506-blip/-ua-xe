// VIỀN SÁNG (rim light / fresnel) cho nhân vật: mép thân sáng lên theo màu riêng -> nổi khỏi nền tối, không thêm đèn (không tốn lượt vẽ).
//   import { addRimLight } from "../../lib3d/rimlight.js";
//   const rim = addRimLight(model, { color: "#8fb4ff", strength: 0.5 });   // gắn vào mọi lưới Standard / Physical trong model
//   rim.strength = 0.7  (đổi tức thì, dùng chung 1 uniform) · rim.color.set("#fff") · rim.refresh() khi model có thêm lưới (bản xa nạp sau)
// Chỉ đụng vật liệu "có roughness" (MeshStandard / MeshPhysical); vật liệu dùng chung với vật khác cũng sẽ có viền -> nên dùng cho model riêng.
import { THREE } from "./core.js";

export function addRimLight(model, { color = "#ffd98a", strength = 0.5, power = 2.2 } = {}) {
  const uK = { value: strength }, uC = { value: new THREE.Color(color) };
  const FRAG = `gl_FragColor.rgb += uRimC * uRimK * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), ${power.toFixed(2)});\n#include <dithering_fragment>`;
  function refresh() {
    model.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m || m.userData.rimLight || !("roughness" in m)) continue;
        m.userData.rimLight = true;
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = (sh, r) => {
          prev?.call(m, sh, r);
          sh.uniforms.uRimK = uK; sh.uniforms.uRimC = uC;
          sh.fragmentShader = "uniform float uRimK;\nuniform vec3 uRimC;\n" + sh.fragmentShader.replace("#include <dithering_fragment>", FRAG);
        };
        const key = m.customProgramCacheKey?.bind(m);
        m.customProgramCacheKey = () => (key ? key() : "") + "|rim";
        m.needsUpdate = true;
      }
    });
  }
  refresh();
  return { refresh, color: uC.value, get strength() { return uK.value; }, set strength(v) { uK.value = v; } };
}
