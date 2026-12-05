// CÂY THẬT (mô hình tải về, tools/tree_glb.py -> static/models/realtree/): 3 cây rụng lá tán rộng, cành nhánh thật, lá dày.
// Tác giả mô hình: xem CREDITS.md (giấy phép CC Attribution - phải ghi tên tác giả).
// 4 bản theo khoảng cách: hero (~2k tam giác, cổ thụ ven đường / trong làng) · near (~1k) · mid (~300, không đổ bóng) · far (2 tấm ảnh chéo chụp sẵn, 4 tam giác)
// Gió: cả cây đung đưa (mạnh dần lên ngọn) + lá rung - tính trên card đồ hoạ (vẽ hàng loạt vẫn lay), lệch pha theo vị trí từng cây.
//   import { loadRealTrees, makeRealTree, realTrees } from "./lib3d/realtree.js";
//   const RT = await loadRealTrees();                  // 1 lần
//   const t = makeRealTree(1, { s: 1.1 });            // 1 cây bản đẹp nhất (Group: thân + lá), loại 0 / 1 / 2
//   RT.kinds("rt") -> { rt0, rt1, rt2 } cho chunkField (near / cards / mid / midCards / lite) · RT.mats -> { solid, card, cardDepth, lite }
//   mỗi khung: RT.update(dt) (thời gian gió) · RT.info.trees[i] = { h, crown, crownLow, trunk } (m)
import { THREE, keepAlphaFar } from "./core.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let RT = null;
export const realTrees = () => RT;

export async function loadRealTrees({ base = "static/models/realtree/" } = {}) {
  if (RT) return RT;
  const ld = new GLTFLoader(), tl = new THREE.TextureLoader();
  const [hero, lod0, lod1, info, leafTex, barkTex, barkN, farTex] = await Promise.all([
    ld.loadAsync(base + "rt_hero.glb"), ld.loadAsync(base + "rt_lod0.glb"), ld.loadAsync(base + "rt_lod1.glb"),
    fetch(base + "realtree.json").then((r) => r.json()),
    tl.loadAsync(base + "rt_leaf.png"), tl.loadAsync(base + "rt_bark.jpg"), tl.loadAsync(base + "rt_bark_n.jpg").catch(() => null), tl.loadAsync(base + "rt_far.png"),
  ]);
  for (const t of [leafTex, barkTex, barkN]) if (t) t.flipY = false;               // UV theo glTF
  for (const t of [leafTex, barkTex, farTex]) t.colorSpace = THREE.SRGBColorSpace;
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; if (barkN) barkN.wrapS = barkN.wrapT = THREE.RepeatWrapping;
  leafTex.anisotropy = 4;

  // ---- gió (dùng chung mọi vật liệu cây) ----
  const uTime = { value: 0 };
  const wind = (leaf) => (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
uniform float uTime;`).replace("#include <begin_vertex>", `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec3 wp0 = instanceMatrix[3].xyz;
  #else
  vec3 wp0 = modelMatrix[3].xyz;
  #endif
  float ph = wp0.x * 0.11 + wp0.z * 0.07;
  float hk = max(0.0, transformed.y) / 14.0; hk *= hk;                 // gốc đứng yên, ngọn lay mạnh nhất
  float sw = sin(uTime * 0.9 + ph) * 0.22 + sin(uTime * 2.1 + ph * 1.7) * 0.06;
  transformed.x += sw * hk; transformed.z += sw * hk * 0.45;
  ${leaf ? "transformed += vec3(0.6, 1.0, 0.4) * sin(uTime * 4.7 + dot(transformed, vec3(2.3, 1.7, 3.1))) * 0.035 * min(1.0, hk * 4.0);   // lá rung" : ""}`);
    if (leaf) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));   // 2 mặt lá sáng như nhau
  };
  const withWind = (m, key, leaf) => { m.onBeforeCompile = wind(leaf); m.customProgramCacheKey = () => "rt-" + key; return m; };
  const solid = withWind(new THREE.MeshLambertMaterial({ map: barkTex, normalMap: barkN ?? null, color: 0xd8d0c4 }), "bark", false);
  const card = keepAlphaFar(withWind(new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide }), "leaf", true));   // ở xa lá không thưa trụi
  const cardDepth = withWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide }), "leafd", true);
  const lite = keepAlphaFar(new THREE.MeshBasicMaterial({ map: farTex, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xc8c8c8 }), 0.4);   // ở xa thân mảnh không bị cắt (tán lơ lửng)   // ảnh đã có sáng tối: không chiếu đèn

  // ---- hình từng cây: lá có pháp tuyến hướng ra ngoài khối tán (tán sáng tối như 1 khối, không lốm đốm) ----
  const T = info.trees;
  const geos = (g, lv) => [0, 1, 2].map((t) => {
    const node = g.scene.getObjectByName(`${lv}_t${t}`), out = {};
    node.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone(); o.updateWorldMatrix(true, false); geo.applyMatrix4(o.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(-node.position.x, -node.position.y, -node.position.z)));
      for (const k of Object.keys(geo.attributes)) if (!["position", "normal", "uv"].includes(k)) geo.deleteAttribute(k);
      if (o.name.includes("leaf")) {
        const P = geo.attributes.position, N = geo.attributes.normal, cy = (T[t].crownLow + T[t].h) / 2, v = new THREE.Vector3();
        for (let i = 0; i < P.count; i++) { v.set(P.getX(i), (P.getY(i) - cy) * 1.4, P.getZ(i)).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
        out.leaf = geo;
      } else out.bark = geo;
    });
    return out;
  });
  const H = geos(hero, "hero"), N0 = geos(lod0, "lod0"), N1 = geos(lod1, "lod1");
  const far = T.map((tr, t) => {                              // 2 tấm ảnh chéo, đáy ở mặt đất (ảnh chụp từ y = 0 tới cỡ size)
    const s = tr.far.size, parts = [0, Math.PI / 2].map((a) => {
      const g = new THREE.PlaneGeometry(s, s).translate(0, s / 2, 0).rotateY(a), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (t + uv.getX(i)) / 3);
      return g;
    });
    const g = new THREE.BufferGeometry(), pos = [], uv = [], nor = [];
    for (const p of parts) { const ng = p.toNonIndexed(); pos.push(...ng.attributes.position.array); uv.push(...ng.attributes.uv.array); nor.push(...ng.attributes.normal.array); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    return g;
  });
  const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

  RT = {
    info, mats: { solid, card, cardDepth, lite }, uTime,
    stats: [0, 1, 2].map((t) => ({ hero: tris(H[t].bark) + tris(H[t].leaf), near: tris(N0[t].bark) + tris(N0[t].leaf), mid: tris(N1[t].bark) + tris(N1[t].leaf) })),
    update(dt) { uTime.value += dt; },
    kinds(prefix = "rt", extra = {}) {                         // cho chunkField: 3 loại cây, chặt được
      const k = {};
      for (let t = 0; t < 3; t++) k[prefix + t] = { near: N0[t].bark, cards: N0[t].leaf, mid: N1[t].bark, midCards: N1[t].leaf, lite: far[t], cast: true, midCast: false, tree: true, trunk: T[t].trunk, sink: 0.1, ...extra };
      return k;
    },
    geo: { hero: H, near: N0, mid: N1, far },
  };
  return RT;
}

// 1 cây bản đẹp nhất (cổ thụ ven đường / trong làng): Group (thân + lá), gốc ở (0, 0, 0); s: phóng to
export function makeRealTree(type = 0, { s = 1, cast = true } = {}) {
  if (!RT) throw new Error("makeRealTree: gọi await loadRealTrees() trước");
  const t = ((type % 3) + 3) % 3, G = RT.geo.hero[t], g = new THREE.Group(); g.name = "realtree";
  const bark = new THREE.Mesh(G.bark, RT.mats.solid), leaf = new THREE.Mesh(G.leaf, RT.mats.card);
  leaf.customDepthMaterial = RT.mats.cardDepth;
  for (const m of [bark, leaf]) { m.castShadow = cast; m.receiveShadow = true; g.add(m); }
  g.scale.setScalar(s);
  g.userData.trunkRadius = RT.info.trees[t].trunk * s; g.userData.height = RT.info.trees[t].h * s; g.userData.skyTree = true;   // skyground.js: thú bay không xuyên
  return g;
}
