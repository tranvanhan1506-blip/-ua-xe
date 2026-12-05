// HÀNG GAI ĐÂM TỪ DƯỚI ĐẤT LÊN theo 1 đường thẳng (vd đao chém xuống đất -> gai trồi lần lượt từ mũi đao ra trước 10 m).
// Dùng chung cho mọi tướng / quái: gai đá đen vân xanh, trồi nhanh (vọt quá 1 chút rồi lùi), đứng 1 lúc, rồi lún xuống đất + bụi khói.
//   const GS = createGroundSpikes(scene, { onHit: (pos, radius) => {...} })   // onHit gọi 1 lần cho mỗi cụm gai lúc trồi lên
//   GS.fire(origin, dir, { length: 10 })   // origin: điểm trên đất (y lấy theo origin), dir: hướng ngang
//   GS.ring(center, { r0: 2, r1: 5, delay: 0, hold: 4, hMin, hMax })   // VÒNG gai lan từ r0 ra r1 (vd Địa Ngục Gai Trận 3 vòng), đứng làm tường `hold` giây
//   GS.update(dt) · GS.setViewport(chiều cao khung vẽ px) · GS.clear() · GS.dispose()
// Vẽ: 1 InstancedMesh gai + 1 InstancedMesh vết nứt đất, bụi dùng lib3d/smokepuffs.js -> vài lệnh vẽ cho cả hàng.
import { THREE } from "./core.js";
import { createSmokePuffs } from "./smokepuffs.js";

function spikeGeo() {                                                   // gai đá 5 cạnh gồ ghề, gốc y=0, mũi y=1, cao 1 rộng ~0.3
  const g = new THREE.ConeGeometry(0.16, 1, 5, 3, false); g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {                                   // lệch đỉnh ngẫu nhiên (trừ mũi) cho gồ ghề
    const y = p.getY(i); if (y > 0.99) continue;
    const k = 0.035 * (1 - y); p.setXYZ(i, p.getX(i) + (Math.random() - 0.5) * k, y, p.getZ(i) + (Math.random() - 0.5) * k);
  }
  g.computeVertexNormals(); return g;
}

export function createGroundSpikes(scene, { max = 120, color = 0x15151b, glow = 0x2f6bd8, spacing = 0.55, perCluster = 3, speed = 26,
  hMin = 0.9, hMax = 2.3, rise = 0.07, hold = 0.7, sink = 0.35, width = 0.45, onHit = null, dust = true } = {}) {
  const uGlow = { value: new THREE.Color(glow) };
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35, flatShading: true });
  mat.onBeforeCompile = (sh) => {                                        // vân xanh sáng dần về mũi gai
    sh.uniforms.uGlow = uGlow;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vGy;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGy = position.y;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uGlow;\nvarying float vGy;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * (smoothstep(0.55, 1.0, vGy) * 0.9 + smoothstep(0.12, 0.0, vGy) * 0.5);");
  };
  const im = new THREE.InstancedMesh(spikeGeo(), mat, max); im.count = 0; im.frustumCulled = false; im.castShadow = true;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im);
  // vết nứt đất dưới mỗi cụm: đĩa tối mép rách, mờ dần
  const crackMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: { uGlow },
    vertexShader: `attribute float aK, aSeed; varying vec2 vUv; varying float vK, vSeed; void main(){ vUv = uv; vK = aK; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uGlow; varying vec2 vUv; varying float vK, vSeed;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed) * 43758.5453); }
void main(){ vec2 c = vUv - 0.5; float r = length(c) * 2.0, a = atan(c.y, c.x);
  float rays = pow(abs(sin(a * 3.0 + vSeed) * sin(a * 5.0 + vSeed * 1.7)), 6.0);          // vết nứt toả ra
  float body = smoothstep(1.0, 0.35, r + h(floor(vUv * 18.0)) * 0.25);
  float al = max(body * 0.55, rays * smoothstep(1.0, 0.2, r) * 0.9) * vK;
  if (al < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(0.03, 0.03, 0.04), uGlow * 0.6, rays * smoothstep(0.9, 0.3, r) * 0.6), al); }` });
  const cg = new THREE.PlaneGeometry(1, 1); cg.rotateX(-Math.PI / 2);
  const aK = new THREE.InstancedBufferAttribute(new Float32Array(max), 1), aSeed = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
  cg.setAttribute("aK", aK); cg.setAttribute("aSeed", aSeed);
  const cracks = new THREE.InstancedMesh(cg, crackMat, max); cracks.count = 0; cracks.frustumCulled = false; cracks.renderOrder = 2; scene.add(cracks);
  const SP = dust ? createSmokePuffs(scene, { count: 1200, core: 0x1c1a19, rim: 0x2f6bd8, alpha: 0.5, drag: 3 }) : null;

  const clusters = [];                                                  // { p, t (âm = chưa tới lượt), spikes: [{ off, h, tilt, rot }], hit, seed }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), v = new THREE.Vector3();
  const GS = {
    fire(origin, dir, { length = 10 } = {}) {
      const f = v.set(dir.x, 0, dir.z).normalize().clone(), side = new THREE.Vector3(-f.z, 0, f.x);
      const n = Math.max(1, Math.round(length / spacing));
      for (let i = 0; i < n; i++) {
        const d = (i + 0.5) * spacing, k = i / Math.max(1, n - 1);
        const p = origin.clone().addScaledVector(f, d).addScaledVector(side, (Math.random() - 0.5) * 0.2);
        const spikes = [];
        for (let j = 0; j < perCluster; j++) {
          const lat = (j - (perCluster - 1) / 2) * width / Math.max(1, perCluster - 1) + (Math.random() - 0.5) * 0.15;
          const h = (hMin + (hMax - hMin) * k) * (j === Math.floor(perCluster / 2) ? 1 : 0.55 + Math.random() * 0.3);
          spikes.push({ off: side.clone().multiplyScalar(lat).addScaledVector(f, (Math.random() - 0.5) * 0.2), h,
            tx: (Math.random() - 0.5) * 0.35 + f.x * 0.25, tz: (Math.random() - 0.5) * 0.35 + f.z * 0.25, rot: Math.random() * 6.3, w: 0.8 + Math.random() * 0.6 });
        }
        clusters.push({ p, t: -d / speed, spikes, hit: false, seed: Math.random() * 40, size: 1.2 + k * 0.8, f, hold });
      }
    },
    ring(center, { r0 = 2, r1 = 5, delay = 0, hold: hd = hold, hMin: h0 = hMin, hMax: h1 = hMax, gap = 0.95 } = {}) {
      for (let r = r0; r <= r1 + 1e-6; r += gap) {
        const n = Math.max(6, Math.round((Math.PI * 2 * r) / gap)), a0 = Math.random() * 6.3;
        for (let i = 0; i < n; i++) {
          const a = a0 + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.15, f = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-f.z, 0, f.x);
          const p = center.clone().addScaledVector(f, r + (Math.random() - 0.5) * 0.4);
          const k = (r - r0) / Math.max(0.01, r1 - r0), spikes = [];
          for (let j = 0; j < perCluster; j++) {
            const lat = (j - (perCluster - 1) / 2) * width / Math.max(1, perCluster - 1) + (Math.random() - 0.5) * 0.15;
            const h = (h0 + (h1 - h0) * (0.5 + 0.5 * Math.random())) * (j === Math.floor(perCluster / 2) ? 1 : 0.55 + Math.random() * 0.3);
            spikes.push({ off: side.clone().multiplyScalar(lat).addScaledVector(f, (Math.random() - 0.5) * 0.25), h,
              tx: (Math.random() - 0.5) * 0.3 + f.x * 0.3, tz: (Math.random() - 0.5) * 0.3 + f.z * 0.3, rot: Math.random() * 6.3, w: 0.9 + Math.random() * 0.6 });
          }
          clusters.push({ p, t: -(delay + (r - r0) / speed), spikes, hit: false, seed: Math.random() * 40, size: 1.3 + k * 0.5, f, hold: hd });
        }
      }
    },
    update(dt) {
      if (dt <= 0) return;
      let n = 0, c = 0;
      for (let i = clusters.length - 1; i >= 0; i--) {
        const C = clusters[i], t0 = C.t; C.t += dt; const hold = C.hold, life = rise + hold + sink;
        if (C.t >= life + 0.6) { clusters.splice(i, 1); continue; }
        if (C.t < 0) continue;
        if (t0 < 0) {                                                   // vừa trồi: bụi + đá văng + gây sát thương
          if (SP) for (let k = 0; k < 7; k++) SP.emit(C.p, (Math.random() - 0.5) * 3, 1.2 + Math.random() * 2.2, (Math.random() - 0.5) * 3, 0.5 + Math.random() * 0.5, 0.6 + Math.random() * 0.5);
          if (!C.hit) { C.hit = true; onHit?.(C.p, width * 0.5 + 0.45); }
        }
        if (SP && C.t > rise + hold && C.t - dt <= rise + hold) for (let k = 0; k < 4; k++) SP.emit(C.p, (Math.random() - 0.5) * 1.5, 0.4 + Math.random(), (Math.random() - 0.5) * 1.5, 0.45, 0.6);
        // độ cao: vọt lên quá 15% rồi lùi về, đứng yên, rồi lún hẳn
        const t = C.t;
        const s = t < rise ? (t / rise) * 1.15 : t < rise + 0.08 ? 1.15 - 0.15 * ((t - rise) / 0.08) : t < rise + hold ? 1 : Math.max(0, 1 - (t - rise - hold) / sink);
        if (s > 0.001) for (const S of C.spikes) {
          if (n >= max) break;
          e.set(S.tz, S.rot, -S.tx, "YXZ"); q.setFromEuler(e);
          m4.compose(v.copy(C.p).add(S.off).setY(C.p.y - S.h * (1 - Math.min(1, s)) * 0.15), q, sc.set(S.w, S.h * s, S.w));
          im.setMatrixAt(n++, m4);
        }
        if (c < max) {                                                  // vết nứt: hiện khi trồi, mờ dần sau khi lún
          const k = t < rise ? t / rise : t < life ? 1 : Math.max(0, 1 - (t - life) / 0.6);
          m4.compose(v.copy(C.p).setY(C.p.y + 0.01), q.setFromAxisAngle(sc.set(0, 1, 0), C.seed), sc.setScalar(C.size));
          cracks.setMatrixAt(c, m4); aK.setX(c, k); aSeed.setX(c, C.seed); c++;
        }
      }
      im.count = n; cracks.count = c;
      im.instanceMatrix.needsUpdate = true; cracks.instanceMatrix.needsUpdate = true; aK.needsUpdate = true; aSeed.needsUpdate = true;
      SP?.update(dt);
    },
    get live() { return clusters.length; },
    setViewport(h) { SP?.setViewport(h); },
    clear() { clusters.length = 0; im.count = 0; cracks.count = 0; SP?.clear(); },
    dispose() { GS.clear(); im.removeFromParent(); cracks.removeFromParent(); im.geometry.dispose(); mat.dispose(); cg.dispose(); crackMat.dispose(); SP?.dispose(); },
  };
  return GS;
}
