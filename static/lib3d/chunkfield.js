// Vẽ hàng loạt theo ô (dùng chung: rừng sồi oakforest.js, rặng dừa palms.js...): mỗi ô chunk m, mỗi loại 1 khối vẽ hàng loạt (InstancedMesh)
// bản chi tiết (+ tấm lá) ở gần, bản nhẹ ở xa; cây chặt được có 1 vật rỗng (proxy) cho gather.js.
//   import { chunkField } from "./lib3d/chunkfield.js";
//   const f = chunkField({ kinds, mats: { solid, lite, card, cardDepth }, chunk: 100, nearR: 170, midR: 0 (0 = không có mức giữa), queue, onTree, onBuilt, name: "oak-forest" });
//   kinds[k] = { near: geo, lite: geo | null, cards: geo | null, mid / midCards: geo | null (mức giữa: nearR..midR, ít tam giác hơn), midCast: true (mức giữa đổ bóng), cast: true, small: false (chỉ vẽ gần), tree: false (chặt được), trunk: 0.6 (bán kính gốc), sink: lún xuống đất (m),
//                mat / cardMat / cardDepth: vật liệu riêng loại này (mặc định mats) }
//   f.put(kind, { x, y, z, s, ry }) rải xong hết -> f.start() (dựng từng ô qua queue) · mỗi khung f.update(controls.target, dt)
//   proxy: vị trí, userData.trunkRadius, setAmount(f) (f <= 0: đổ -> chép vào hình vẽ), khối trụ ẩn để bấm chuột trúng; gỡ khỏi cảnh -> cây mất
import { THREE } from "./core.js";
import { skySolid } from "./skyground.js";

const UP = new THREE.Vector3(0, 1, 0);

export function chunkField({ kinds, mats = {}, chunk = 100, nearR = 170, midR = 0, queue = null, onTree = () => {}, onBuilt = () => {}, name = "chunk-field", sink = 0.15, hit = [1.6, 9] } = {}) {
  const group = new THREE.Group(), chunks = new Map();
  const cell = (x, z) => {
    const i = Math.floor(x / chunk), k = Math.floor(z / chunk), key = `${i},${k}`;
    if (!chunks.has(key)) chunks.set(key, { items: {}, cx: (i + 0.5) * chunk, cz: (k + 0.5) * chunk, sets: [], built: false });
    return chunks.get(key);
  };
  const dims = {};                                                        // loại -> [cao, bán kính tán] (cỡ 1)
  const dimOf = (kind) => dims[kind] ??= (() => {
    const K = kinds[kind], b = new THREE.Box3();
    for (const g of [K.near, K.cards]) if (g) { if (!g.boundingBox) g.computeBoundingBox(); b.union(g.boundingBox); }
    return b.isEmpty() ? [0, 0] : [b.max.y - (K.sink ?? sink), Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) * 0.75];
  })();
  const put = (kind, o) => {
    (cell(o.x, o.z).items[kind] ??= []).push(o);
    const [h, r] = dimOf(kind);
    if (h * o.s >= 4) skySolid(o.x, o.z, r * o.s, o.y + h * o.s);       // cây cao: thú bay không xuyên qua tán (skyground.js)
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const hitGeo = new THREE.CylinderGeometry(hit[0], hit[0], hit[1], 6).translate(0, hit[1] / 2, 0), hitMat = new THREE.MeshBasicMaterial();
  const active = new Set();                                                // cây đang đổ: chép proxy -> hình vẽ mỗi khung
  const proxies = new THREE.Group();
  proxies.matrixWorldAutoUpdate = false;                                   // hàng nghìn vật rỗng: không tính lại mỗi khung (tự cập nhật khi đổ)
  group.add(proxies);
  const build = (c) => {
    for (const kind in c.items) {
      const list = c.items[kind], K = kinds[kind];
      const mk = (g, m, isNear) => {
        const im = new THREE.InstancedMesh(g, m, list.length);
        list.forEach((o, i) => im.setMatrixAt(i, m4.compose(pos.set(o.x, o.y - (K.sink ?? sink), o.z), q.setFromAxisAngle(UP, o.ry), sc.setScalar(o.s))));
        im.computeBoundingSphere();
        im.castShadow = isNear && K.cast; im.receiveShadow = true; im.name = name;
        if (!K.cast) im.userData.noCast = true;
        group.add(im);
        return im;
      };
      const imN = mk(K.near, K.mat ?? mats.solid, true), imF = K.lite ? mk(K.lite, mats.lite, false) : null, imC = K.cards ? mk(K.cards, K.cardMat ?? mats.card, true) : null;
      const imM = K.mid ? mk(K.mid, K.mat ?? mats.solid, K.midCast ?? true) : null, imMC = K.midCards ? mk(K.midCards, K.cardMat ?? mats.card, K.midCast ?? true) : null;   // midCast: false -> mức giữa không đổ bóng
      for (const im of [imF, imM, imMC]) if (im) im.visible = false;
      for (const im of [imC, imMC]) if (im) im.customDepthMaterial = K.cardDepth ?? mats.cardDepth;
      c.sets.push({ near: [imN, imC].filter(Boolean), mid: [imM, imMC].filter(Boolean), far: imF, small: !!K.small });
      if (!K.tree) continue;
      list.forEach((o, i) => {                                            // proxy chặt được
        const p = new THREE.Object3D();
        p.position.set(o.x, o.y - (K.sink ?? sink), o.z); p.rotation.y = o.ry; p.scale.setScalar(o.s);
        p.userData.trunkRadius = K.trunk ?? 0.6;
        p.userData.setAmount = (f) => { if (f <= 0) active.add(p); };
        p.userData.inst = [i, imN, imF, imC, imM, imMC];
        const h = new THREE.Mesh(hitGeo, hitMat);
        h.visible = false;
        p.add(h);
        proxies.add(p);
        p.updateMatrixWorld(true);
        onTree(p, kind);
      });
    }
    c.built = true;
    onBuilt(c);
  };
  const start = () => { for (const c of chunks.values()) if (queue) queue.add(() => build(c), c.cx, c.cz); else build(c); };

  let tick = 0;
  function update(at, dt = 0.016) {
    for (const p of active) {
      const [i, ...ims] = p.userData.inst;
      const gone = !p.parent;
      if (!gone) { p.updateMatrix(); p.updateMatrixWorld(true); }
      for (const im of ims) if (im) { im.setMatrixAt(i, gone ? ZERO : p.matrix); im.instanceMatrix.needsUpdate = true; }
      if (gone) active.delete(p);
    }
    if ((tick -= dt) > 0) return;
    tick = 0.25;
    for (const c of chunks.values()) {
      if (!c.built) continue;
      const d = Math.hypot(c.cx - at.x, c.cz - at.z) - chunk * 0.7;
      const tier = d < nearR ? 0 : midR && d < midR ? 1 : 2;               // 0 gần (chi tiết) · 1 giữa · 2 xa (bản nhẹ)
      for (const S of c.sets) {
        const t = tier === 1 && !S.mid.length ? 0 : tier;                 // không có mức giữa: dùng bản chi tiết
        const show = t === 0 || (t === 2 && !S.far && !S.small);          // không có bản nhẹ: vật lớn luôn vẽ, vật nhỏ chỉ vẽ gần
        for (const im of S.near) im.visible = show;
        for (const im of S.mid) im.visible = t === 1;
        if (S.far) S.far.visible = t === 2;
      }
    }
  }
  return { group, put, start, update, chunks };
}
