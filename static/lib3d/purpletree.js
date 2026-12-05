// CẢNH THƠ MỘNG (Tử Vân Cốc - dùng lại được ở map khác): cây cổ thụ lá tím, linh thạch phát sáng, vòm trời ảnh toàn cảnh, cánh hoa rơi, đom đóm.
// Mô hình tải về (CC-BY 4.0 - tác giả xem CREDITS.md), chuyển bằng tools/tuvan_glb.py -> static/models/tuvan/
//   const PT = await loadPurple();
//   const trees = PT.forest(scene, [{ x, z, y, s: 18, rot }...], { camera })   // cây tím vẽ hàng loạt, 4 mức theo khoảng cách:
//        gần (lod0 ~28k, đổ bóng) < near · giữa (lod1 ~8k) < mid · xa (lod2 ~2k) < far · rất xa: 2 tấm ảnh chụp sẵn (4 tam giác)
//        s = chiều cao cây (m). trees.update(dt) mỗi khung (gió + chia mức mỗi 0,25 s) · trees.list (chỗ đứng, bán kính tán / gốc)
//   const cr = PT.crystals(scene, [{ x, y, z, s, rot, tilt }...], { camera, color })   // cụm linh thạch phát sáng nhịp thở, 3 mức
//   const sky = PT.skyDome(stage, { tint })     // vòm trời ảnh toàn cảnh (rừng thông + mây) bám theo máy quay, hoà vào sương
//   const pet = PT.petals(scene, { sources: [{ x, y, z, r }], camera })   // cánh hoa tím rơi lả tả dưới tán (chỉ quanh máy quay)
//   const ff = PT.fireflies(scene, { area: [x0, x1, z0, z1], heightAt, camera, n })   // đom đóm lập loè sát mặt đất / mặt nước
// Thư viện chung: instLod(scene, levels, items) -> vẽ hàng loạt nhiều mức theo khoảng cách cho mô hình bất kỳ.
import { THREE, keepAlphaFar } from "./core.js";
import { skySolid } from "./skyground.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let PT = null;
const BASE = "static/models/tuvan/";

// ---------- VẼ HÀNG LOẠT NHIỀU MỨC: mỗi mức là vài phần (hình + vật liệu) -> 1 InstancedMesh / phần; chia lại mức mỗi `every` giây ----------
//   levels: [{ dist, parts: [{ geo, mat, depth?, cast? }] }] (mức cuối: dist = Infinity) · items: [{ matrix (Matrix4), pos (Vector3), r (bán kính để nới khoảng cách) }]
export function instLod(scene, levels, items, { camera, every = 0.25, frustum = true } = {}) {
  const meshes = levels.map((L) => L.parts.map((p) => {
    const m = new THREE.InstancedMesh(p.geo, p.mat, Math.max(1, items.length));
    m.count = 0; m.castShadow = !!p.cast; m.receiveShadow = true; m.frustumCulled = false;
    if (p.depth) m.customDepthMaterial = p.depth;
    scene.add(m); return m;
  }));
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
  let t = every;
  function update(dt, force = false) {
    t += dt; if (t < every && !force) return; t = 0;
    const c = camera.position;
    if (frustum) { pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(pm); }
    const n = levels.map(() => 0);
    for (const it of items) {
      if (frustum) { sph.set(it.pos, it.r * 1.3); if (!fr.intersectsSphere(sph)) continue; }
      const d = Math.max(0, c.distanceTo(it.pos) - it.r);
      let k = 0; while (k < levels.length - 1 && d > levels[k].dist) k++;
      for (const m of meshes[k]) m.setMatrixAt(n[k], it.matrix);
      n[k]++;
    }
    meshes.forEach((ms, k) => ms.forEach((m) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; }));
  }
  return { meshes, update, counts: () => meshes.map((ms) => ms[0].count) };
}

let ptLoad = null;
export function loadPurple() { return PT ? Promise.resolve(PT) : (ptLoad ??= loadPurpleNow().catch((e) => { ptLoad = null; throw e; })); }   // gọi nhiều nơi cùng lúc: chỉ nạp 1 lần
async function loadPurpleNow() {
  if (PT) return PT;
  const ld = new GLTFLoader(), tl = new THREE.TextureLoader();
  const T = (f, srgb = true) => tl.loadAsync(BASE + f).then((t) => { t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  const [g0, g1, g2, c0, c1, c2, info, bark, barkN, branch, leaf, far, cry, cryE] = await Promise.all([
    ld.loadAsync(BASE + "tim_lod0.glb"), ld.loadAsync(BASE + "tim_lod1.glb"), ld.loadAsync(BASE + "tim_lod2.glb"),
    ld.loadAsync(BASE + "crystal_lod0.glb"), ld.loadAsync(BASE + "crystal_lod1.glb"), ld.loadAsync(BASE + "crystal_lod2.glb"),
    fetch(BASE + "tuvan.json").then((r) => r.json()),
    T("tim_bark.jpg"), T("tim_bark_n.jpg", false), T("tim_branch.png"), T("tim_leaf.png"), T("tim_far.png"), T("crystal.jpg"), T("crystal_em.jpg"),
  ]);
  far.flipY = true; far.needsUpdate = true;                                // ảnh chụp: không theo UV glTF
  // ---- gió: cả cây lay nhẹ (mạnh dần lên ngọn) + lá rung; lệch pha theo chỗ đứng ----
  const uTime = { value: 0 };
  const wind = (key, leafy) => (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <begin_vertex>", `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec3 wp0 = instanceMatrix[3].xyz;
  #else
  vec3 wp0 = modelMatrix[3].xyz;
  #endif
  float ph = wp0.x * 0.11 + wp0.z * 0.07;
  float hk = clamp(transformed.y, 0.0, 1.2); hk *= hk;
  float sw = sin(uTime * 0.7 + ph) * 0.012 + sin(uTime * 1.9 + ph * 1.7) * 0.004;
  transformed.x += sw * hk; transformed.z += sw * hk * 0.5;
  ${leafy ? "transformed += vec3(0.6, 1.0, 0.4) * sin(uTime * 4.1 + dot(transformed, vec3(83.0, 61.0, 97.0))) * 0.0022 * min(1.0, hk * 3.0);" : ""}`);
      if (leafy) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
    };
    m.customProgramCacheKey = () => "pt-" + key; return m;
  };
  const M = {
    bark: wind("bark", false)(new THREE.MeshLambertMaterial({ map: bark, normalMap: barkN, color: 0xe8dcd0 })),
    branch: wind("branch", true)(new THREE.MeshLambertMaterial({ map: branch, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xe0d4cc })),
    // lá tím: sáng lên 1 chút + tự sáng tím nhẹ (mơ màng, không tối thui dưới bóng núi)
    leaf: wind("leaf", true)(new THREE.MeshLambertMaterial({ map: leaf, alphaTest: 0.4, side: THREE.DoubleSide, color: new THREE.Color(1.75, 1.4, 1.9), emissive: 0x6a3a86, emissiveMap: leaf })),
    far: keepAlphaFar(new THREE.MeshBasicMaterial({ map: far, alphaTest: 0.45, side: THREE.DoubleSide, color: new THREE.Color(1.25, 1.12, 1.3) }), 0.4),   // ở xa thân cây mảnh không bị cắt mất (trước: tán tím lơ lửng)
  };
  M.leafDepth = wind("leafd", true)(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaf, alphaTest: 0.4, side: THREE.DoubleSide }));
  M.branchDepth = wind("brd", true)(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: branch, alphaTest: 0.4, side: THREE.DoubleSide }));
  const parts = (g) => { const o = {}; g.scene.traverse((m) => { if (m.isMesh) { const k = m.name.split(".")[0].replace(/_\d+$/, ""); m.updateWorldMatrix(true, false); o[k] = m.geometry.clone().applyMatrix4(m.matrixWorld); } }); return o; };
  const L = [g0, g1, g2].map(parts);
  // bản rất xa: 2 tấm ảnh chéo (ảnh chụp 2 hướng, mỗi hướng nửa ảnh), đáy ở gốc cây
  const fs = info.tree.far.size, farGeo = (() => {
    const out = new THREE.BufferGeometry(), pos = [], uv = [], nor = [];
    [0, Math.PI / 2].forEach((a, k) => {
      const g = new THREE.PlaneGeometry(fs, fs).translate(0, fs * info.tree.far.y, 0).rotateY(a).toNonIndexed(), u = g.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setX(i, (k + u.getX(i)) / 2);
      pos.push(...g.attributes.position.array); uv.push(...u.array); nor.push(...g.attributes.normal.array);
    });
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    return out;
  })();
  const CG = [c0, c1, c2].map((g) => parts(g).crystal);
  const crown = info.tree.crown;

  PT = {
    info, mats: M, uTime, lods: L,
    update(dt) { uTime.value += dt; },
    // rừng cây tím: items [{ x, y, z, s (cao m), rot }] · near / mid / far: ngưỡng khoảng cách (m) theo cây cao 20 m (cây to hơn thì nới theo tỉ lệ)
    forest(scene, list, { camera, near = 70, mid = 170, far = 420 } = {}) {
      const items = list.map((p) => {
        const s0 = p.s ?? 16; skySolid(p.x, p.z, s0 * crown * 0.85, p.y + s0 * 0.95);   // thú bay không xuyên tán (skyground.js)
        const s = s0, m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot ?? 0), new THREE.Vector3(s, s, s));
        return { matrix: m, pos: new THREE.Vector3(p.x, p.y + s * 0.5, p.z), r: s * crown, s, x: p.x, z: p.z, y: p.y, crownR: s * crown, trunkR: s * 0.06 };
      });
      // cây to (thần thụ) dùng ngưỡng riêng: chia 2 nhóm theo cỡ
      const groups = [items.filter((i) => i.s < 26), items.filter((i) => i.s >= 26)].filter((g) => g.length);
      const sets = groups.map((g) => {
        const k = g[0].s >= 26 ? 2.2 : 1;
        return instLod(scene, [
          { dist: near * k, parts: [{ geo: L[0].bark, mat: M.bark, cast: true }, { geo: L[0].branch, mat: M.branch, cast: true, depth: M.branchDepth }, { geo: L[0].leaf, mat: M.leaf, cast: true, depth: M.leafDepth }] },
          { dist: mid * k, parts: [{ geo: L[1].bark, mat: M.bark }, { geo: L[1].branch, mat: M.branch }, { geo: L[1].leaf, mat: M.leaf }] },
          { dist: far * k, parts: [{ geo: L[2].bark, mat: M.bark }, { geo: L[2].branch, mat: M.branch }, { geo: L[2].leaf, mat: M.leaf }] },
          { dist: Infinity, parts: [{ geo: farGeo, mat: M.far }] },
        ], g, { camera, every: 0.1 });                      // chia mức 10 lần / giây: quay xe / quay camera cây không chợt hiện
      });
      return { list: items, sets, update(dt, force) { sets.forEach((s) => s.update(dt, force)); }, counts: () => sets.map((s) => s.counts()) };
    },
    // linh thạch: [{ x, y, z, s (cao m), rot, tilt }] · color: màu sáng (mặc định xanh lam tím) · nhịp thở sáng tối lệch pha từng cụm
    crystals(scene, list, { camera, color = 0xffd8ff, glow = 1.1, near = 60, mid = 200 } = {}) {
      const uT = { value: 0 };
      const mat = new THREE.MeshStandardMaterial({ map: cry, emissiveMap: cry, emissive: new THREE.Color(color), emissiveIntensity: glow, roughness: 0.2, metalness: 0.1, color: 0xffffff });   // tự sáng theo màu tinh thể (đỏ tím)
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uT = uT;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vPh;").replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\nvPh = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.3;\n#else\nvPh = 0.0;\n#endif");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uT; varying float vPh;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.7 + 0.45 * sin(uT * 1.6 + vPh);");
      };
      mat.customProgramCacheKey = () => "pt-crystal";
      const items = list.map((p) => {
        const s = p.s ?? 2, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.tilt ?? 0, p.rot ?? 0, (p.tilt ?? 0) * 0.5, "YXZ"));
        return { matrix: new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(s, s, s)), pos: new THREE.Vector3(p.x, p.y + s * 0.5, p.z), r: s * 0.5, x: p.x, z: p.z, s };
      });
      const set = instLod(scene, [{ dist: near, parts: [{ geo: CG[0], mat, cast: true }] }, { dist: mid, parts: [{ geo: CG[1], mat }] }, { dist: Infinity, parts: [{ geo: CG[2], mat }] }], items, { camera, every: 0, frustum: false });   // linh thạch ít + nhẹ: cập nhật mỗi khung, không lọc khung nhìn (lọc 4 lần / giây làm cụm mới lọt vào khung hiện trễ / biến mất khi lướt máy quay)
      return { list: items, mat, update(dt) { uT.value += dt; set.update(dt); }, counts: set.counts };
    },
  };
  PT.skyDome = skyDome; PT.petals = petals; PT.fireflies = fireflies;
  return PT;
}

// ---------- VÒM TRỜI: ảnh toàn cảnh dán trong quả cầu lớn bám theo máy quay; chân trời hoà vào màu sương ----------
export function skyDome(stage, { r = 1500, tint = 0xf2e4ff, fogMix = 0.35, lift = -0.06 } = {}) {
  const tex = new THREE.TextureLoader().load(BASE + "sky.jpg"); tex.colorSpace = THREE.SRGBColorSpace;
  const fogC = stage.scene.fog?.color ?? new THREE.Color(0xd8cfe8);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { map: { value: tex }, tint: { value: new THREE.Color(tint) }, fogC: { value: fogC }, mixK: { value: fogMix }, lift: { value: lift } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.9999; }",
    fragmentShader: `uniform sampler2D map; uniform vec3 tint, fogC; uniform float mixK, lift; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); float y = d.y + lift;
        vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, clamp(0.5 + asin(clamp(y, -1.0, 1.0)) / 3.14159265, 0.501, 1.0));
        vec3 c = texture2D(map, uv).rgb * tint;
        float h = smoothstep(-0.02, 0.35, y);                                 // sát chân trời: hoà vào sương
        c = mix(fogC, c, mix(1.0 - mixK, 1.0, h) * smoothstep(-0.05, 0.06, y));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), mat); m.renderOrder = -10; m.frustumCulled = false;
  stage.scene.add(m);
  stage.onFrame(() => m.position.copy(stage.camera.position));
  return m;
}

// ---------- CÁNH HOA TÍM RƠI: hạt dẹt chao lượn, chỉ sinh dưới tán cây gần máy quay ----------
function softDot(c1, c0) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, c1); gr.addColorStop(1, c0);
  g.fillStyle = gr; g.beginPath(); g.ellipse(32, 32, 30, 18, 0.5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function petals(scene, { sources = [], camera, n = 700, range = 90, color = "rgba(225,170,255,1)" } = {}) {
  const pos = new Float32Array(n * 3), P = [];
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ size: 0.32, map: softDot(color, "rgba(200,120,240,0)"), transparent: true, depthWrite: false, alphaTest: 0.05, sizeAttenuation: true });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
  const near = () => { const c = camera.position; return sources.filter((s) => Math.hypot(s.x - c.x, s.z - c.z) < range + s.r); };
  let pool = [], tt = 0;
  const spawn = (p) => {
    const s = pool[Math.floor(Math.random() * pool.length)];
    if (!s) { p.y = -999; return; }
    const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * s.r;
    p.x = s.x + Math.cos(a) * d; p.z = s.z + Math.sin(a) * d; p.y = s.y + s.h * (0.45 + Math.random() * 0.5); p.g = s.ground; p.ph = Math.random() * 6.28; p.v = 0.5 + Math.random() * 0.5;
  };
  for (let i = 0; i < n; i++) P.push({ x: 0, y: -999, z: 0, g: 0, ph: 0, v: 1 });
  return {
    points: pts,
    update(dt) {
      tt += dt;
      if ((tt % 1) < dt) pool = near();
      for (let i = 0; i < n; i++) {
        const p = P[i];
        if (p.y < p.g - 0.2 || p.y < -500) { if (pool.length && Math.random() < 0.08) spawn(p); else p.y = -999; }
        else { p.y -= p.v * dt; p.x += Math.sin(tt * 1.3 + p.ph) * dt * 0.8 + dt * 0.35; p.z += Math.cos(tt * 1.1 + p.ph) * dt * 0.6; }
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}

// ---------- ĐOM ĐÓM: chấm sáng cộng màu, bay lượn chậm sát đất, lập loè; chỉ quanh máy quay ----------
export function fireflies(scene, { area, heightAt, camera, n = 260, range = 120, color = "rgba(230,255,170,1)" } = {}) {
  const pos = new Float32Array(n * 3), al = new Float32Array(n), F = [];
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("a", new THREE.BufferAttribute(al, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { map: { value: softDot(color, "rgba(180,255,120,0)") }, sz: { value: 0.55 * innerHeight } },
    vertexShader: "attribute float a; varying float vA; uniform float sz; void main(){ vA = a; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = sz * 0.5 / -mv.z; gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform sampler2D map; varying float vA; void main(){ vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(c.rgb * vA * 1.6, c.a * vA); }",
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
  const [x0, x1, z0, z1] = area;
  const place = (f) => { const c = camera.position, a = Math.random() * 6.283, d = 6 + Math.random() * range;
    f.x = THREE.MathUtils.clamp(c.x + Math.cos(a) * d, x0, x1); f.z = THREE.MathUtils.clamp(c.z + Math.sin(a) * d, z0, z1); f.h = 0.4 + Math.random() * 2.2; f.ph = Math.random() * 6.28; f.sp = 0.5 + Math.random();
    f.g = heightAt(f.x, f.z); };                                // độ cao đất đo 1 lần lúc thả (đom đóm chỉ trôi ~1 m; trước đo mỗi khung x 180 con = 5 - 14 ms)
  for (let i = 0; i < n; i++) { const f = {}; place(f); F.push(f); }
  let tt = 0;
  return {
    points: pts,
    set level(v) { pts.visible = v > 0.01; mat.uniforms.sz.value = 0.55 * innerHeight * Math.max(0.3, v); },
    update(dt) {
      tt += dt; const c = camera.position;
      for (let i = 0; i < n; i++) {
        const f = F[i];
        if (Math.hypot(f.x - c.x, f.z - c.z) > range + 10) place(f);
        f.x += Math.sin(tt * 0.6 * f.sp + f.ph) * dt * 0.7; f.z += Math.cos(tt * 0.5 * f.sp + f.ph * 1.3) * dt * 0.7;
        const y = f.g + f.h + Math.sin(tt * 1.2 + f.ph) * 0.3;
        pos[i * 3] = f.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = f.z;
        al[i] = Math.max(0, Math.sin(tt * (1.5 + f.sp) + f.ph * 3)) ** 3;
      }
      g.attributes.position.needsUpdate = true; g.attributes.a.needsUpdate = true;
    },
  };
}
