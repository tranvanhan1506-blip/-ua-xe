// Bản đồ đường đi cho xe: lưới ô vuông (mỗi ô `cell` mét) ghi chỗ nào bị chặn và độ cao mặt đất.
//   const nav = createNavGrid({ minX, maxX, minZ, maxZ, cell: 1 });
//   nav.block(cx, cz, w, d, rotY)  nav.blockCircle(x, z, r)  nav.blockSegment(x1, z1, x2, z2, thick)
//   nav.unblock(...), nav.setHeight(cx, cz, w, d, h, rotY), nav.heightAt(x, z)
//   nav.findPath(from, to, radius, { dynamic: [{ x, z, r }] }) -> [Vector3...] hoặc null
// Tìm đường bằng A* trên các ô cách vật cản ít nhất `radius` mét (để thân xe không quẹt vào).
import { THREE } from "./core.js";

export function createNavGrid({ minX, maxX, minZ, maxZ, cell = 1 }) {
  const nx = Math.ceil((maxX - minX) / cell), nz = Math.ceil((maxZ - minZ) / cell);
  const N = nx * nz;
  const blocked = new Uint8Array(N);
  const height = new Float32Array(N);
  const cx = (i) => minX + (i + 0.5) * cell, cz = (k) => minZ + (k + 0.5) * cell;
  const ci = (x) => Math.floor((x - minX) / cell), ck = (z) => Math.floor((z - minZ) / cell);
  const inside = (i, k) => i >= 0 && k >= 0 && i < nx && k < nz;

  // Gọi fn(chỉ số ô) cho mọi ô có tâm nằm trong hình chữ nhật xoay (tâm x, z; dài w theo x, rộng d theo z)
  // (nới thêm nửa ô mỗi phía để vật mỏng như hàng rào không lọt giữa các tâm ô)
  function eachInRect(x, z, w, d, rot, fn) {
    w += cell; d += cell;
    const c = Math.cos(rot), s = Math.sin(rot);
    const rx = (Math.abs(c) * w + Math.abs(s) * d) / 2, rz = (Math.abs(s) * w + Math.abs(c) * d) / 2;
    for (let k = ck(z - rz); k <= ck(z + rz); k++) for (let i = ci(x - rx); i <= ci(x + rx); i++) {
      if (!inside(i, k)) continue;
      const dx = cx(i) - x, dz = cz(k) - z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;       // đổi về hệ toạ độ của hình (xoay ngược rotY)
      if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) fn(k * nx + i);
    }
  }
  function eachInCircle(x, z, r, fn) {
    r += cell * 0.5;
    for (let k = ck(z - r); k <= ck(z + r); k++) for (let i = ci(x - r); i <= ci(x + r); i++) {
      if (inside(i, k) && (cx(i) - x) ** 2 + (cz(k) - z) ** 2 <= r * r) fn(k * nx + i);
    }
  }

  // Khoảng cách (mét) từ mỗi ô tới ô bị chặn gần nhất - quét 2 lượt (xấp xỉ 8 hướng)
  function distanceField(block) {
    const D = new Float32Array(N);
    const BIG = 1e6, d1 = cell, d2 = cell * Math.SQRT2;
    for (let n = 0; n < N; n++) D[n] = block[n] ? 0 : BIG;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const n = k * nx + i;
      if (!D[n]) continue;
      let v = D[n];
      if (i > 0) v = Math.min(v, D[n - 1] + d1);
      if (k > 0) {
        v = Math.min(v, D[n - nx] + d1);
        if (i > 0) v = Math.min(v, D[n - nx - 1] + d2);
        if (i < nx - 1) v = Math.min(v, D[n - nx + 1] + d2);
      }
      D[n] = v;
    }
    for (let k = nz - 1; k >= 0; k--) for (let i = nx - 1; i >= 0; i--) {
      const n = k * nx + i;
      if (!D[n]) continue;
      let v = D[n];
      if (i < nx - 1) v = Math.min(v, D[n + 1] + d1);
      if (k < nz - 1) {
        v = Math.min(v, D[n + nx] + d1);
        if (i < nx - 1) v = Math.min(v, D[n + nx + 1] + d2);
        if (i > 0) v = Math.min(v, D[n + nx - 1] + d2);
      }
      D[n] = v;
    }
    // Ngoài mép lưới coi như tường
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const edge = Math.min(i, k, nx - 1 - i, nz - 1 - k) * cell;
      const n = k * nx + i;
      if (D[n] > edge) D[n] = edge;
    }
    return D;
  }

  // Hàng đợi ưu tiên (đống nhị phân) cho A*
  function heap() {
    const a = [], f = [];
    return {
      get size() { return a.length; },
      push(n, p) {
        a.push(n); f.push(p);
        let i = a.length - 1;
        while (i > 0) {
          const j = (i - 1) >> 1;
          if (f[j] <= f[i]) break;
          [a[i], a[j]] = [a[j], a[i]]; [f[i], f[j]] = [f[j], f[i]];
          i = j;
        }
      },
      pop() {
        const top = a[0], ln = a.pop(), lf = f.pop();
        if (a.length) {
          a[0] = ln; f[0] = lf;
          let i = 0;
          for (;;) {
            const l = i * 2 + 1, r = l + 1;
            let m = i;
            if (l < a.length && f[l] < f[m]) m = l;
            if (r < a.length && f[r] < f[m]) m = r;
            if (m === i) break;
            [a[i], a[m]] = [a[m], a[i]]; [f[i], f[m]] = [f[m], f[i]];
            i = m;
          }
        }
        return top;
      },
    };
  }

  // Khoảng cách tới vật cản tĩnh: tính 1 lần, chỉ tính lại khi bản đồ đổi
  let staticD = null;
  let AG = null, ACAME = null, ASTAMP = null, ACLOSED = null, AGEN = 0;   // bộ nhớ A* dùng chung
  const dyn = new Uint8Array(N);          // 1 = sát xe khác (thân xe + khoảng hở), 2 = đè lên thân xe khác
  function findPath(from, to, radius, { dynamic = [], escape = 6 } = {}) {
    if (!staticD) staticD = distanceField(blocked);
    const D = staticD;
    // Xe khác đang đứng: đánh dấu riêng (vài nghìn ô) thay vì tính lại cả bản đồ
    const touched = [];
    dynamic.forEach(({ x, z, r }) => {
      eachInCircle(x, z, r + radius - cell * 0.5, (n) => { if (!dyn[n]) { dyn[n] = 1; touched.push(n); } });
      eachInCircle(x, z, r - cell * 0.5, (n) => { dyn[n] = 2; });
    });
    try {
      return search(D, from, to, radius, escape);
    } finally {
      touched.forEach((n) => { dyn[n] = 0; });
    }
  }

  function search(D, from, to, radius, escape) {
    const si = THREE.MathUtils.clamp(ci(from.x), 0, nx - 1), sk = THREE.MathUtils.clamp(ck(from.z), 0, nz - 1);
    const start = sk * nx + si;
    // AGần chỗ xuất phát (xe đang đậu sát hàng rào / xe bên cạnh) thì nới lỏng để xe ra được
    const pass = (n) => {
      if (D[n] >= radius && !dyn[n]) return true;
      if (D[n] < 0.6 || dyn[n] === 2) return false;
      const dx = cx(n % nx) - from.x, dz = cz(Math.floor(n / nx)) - from.z;
      return dx * dx + dz * dz < escape * escape;
    };
    // Điểm đến bị chặn -> lấy ô đi được gần nhất
    let gi = THREE.MathUtils.clamp(ci(to.x), 0, nx - 1), gk = THREE.MathUtils.clamp(ck(to.z), 0, nz - 1);
    let goal = gk * nx + gi;
    if (!pass(goal)) {
      let best = -1, bestD = Infinity;
      const R = Math.ceil(40 / cell);
      for (let k = gk - R; k <= gk + R; k++) for (let i = gi - R; i <= gi + R; i++) {
        if (!inside(i, k)) continue;
        const n = k * nx + i;
        const dd = (i - gi) ** 2 + (k - gk) ** 2;
        if (dd < bestD && D[n] >= radius && !dyn[n]) { bestD = dd; best = n; }
      }
      if (best < 0) return null;
      goal = best;
    }
    const pt = (n) => new THREE.Vector3(cx(n % nx), 0, cz(Math.floor(n / nx)));
    // đường thẳng a -> b: xét MỌI ô mà đoạn thẳng đi qua (kể cả cắt góc ô) - lấy mẫu thưa sẽ lọt góc nhà, quân đi vào kẹt mãi
    const clear = (a, b) => {
      let i = ci(a.x), k = ck(a.z);
      const i1 = ci(b.x), k1 = ck(b.z), dx = b.x - a.x, dz = b.z - a.z, si = Math.sign(dx), sk = Math.sign(dz);
      const tdx = si ? cell / Math.abs(dx) : Infinity, tdz = sk ? cell / Math.abs(dz) : Infinity;
      let tx = si ? ((minX + (i + (si > 0 ? 1 : 0)) * cell) - a.x) / dx : Infinity;
      let tz = sk ? ((minZ + (k + (sk > 0 ? 1 : 0)) * cell) - a.z) / dz : Infinity;
      for (let guard = 0; guard < 4000 && (i !== i1 || k !== k1); guard++) {
        if (tx < tz) { i += si; tx += tdx; } else { k += sk; tz += tdz; }
        if (!inside(i, k) || !pass(k * nx + i)) return false;
        if (tx > 1 && tz > 1) break;
      }
      return true;
    };
    // Đường thẳng không vướng gì (đồng cỏ trống) -> đi thẳng luôn, khỏi chạy A*
    const goalP = goal === gk * nx + gi ? new THREE.Vector3(to.x, 0, to.z) : pt(goal);
    if (clear(new THREE.Vector3(from.x, 0, from.z), goalP)) return [goalP];
    // A* 8 hướng - mảng dùng lại giữa các lần tìm (đánh dấu theo lượt "gen"), không cấp phát lại cả bản đồ mỗi lần
    if (!AG) { AG = new Float32Array(N); ACAME = new Int32Array(N); ASTAMP = new Uint32Array(N); ACLOSED = new Uint32Array(N); }
    const gen = ++AGEN;
    const gOf = (n) => (ASTAMP[n] === gen ? AG[n] : Infinity);
    const gx = goal % nx, gz = Math.floor(goal / nx);
    const hfn = (n) => {
      const dx = Math.abs(n % nx - gx), dz = Math.abs(Math.floor(n / nx) - gz);
      return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * cell * 1.2;   // hơi "tham" để tìm nhanh
    };
    const open = heap();
    AG[start] = 0; ACAME[start] = -1; ASTAMP[start] = gen;
    open.push(start, hfn(start));
    const nbr = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    let found = false, steps = 0;
    while (open.size && steps++ < 150000) {
      const n = open.pop();
      if (ACLOSED[n] === gen) continue;
      if (n === goal) { found = true; break; }
      ACLOSED[n] = gen;
      const i = n % nx, k = Math.floor(n / nx);
      for (const [di, dk, c] of nbr) {
        const i2 = i + di, k2 = k + dk;
        if (!inside(i2, k2)) continue;
        const m = k2 * nx + i2;
        if (ACLOSED[m] === gen || !pass(m)) continue;
        if (di && dk && (!pass(k * nx + i2) || !pass(k2 * nx + i))) continue;   // đi chéo không lách qua góc 2 ô bị chặn (tường chéo 45°)
        // Ưu tiên đi xa vật cản một chút (đi giữa đường thay vì sát lề)
        const ng = AG[n] + c * cell * (1 + 0.6 / Math.max(D[m], 0.5));
        if (ng < gOf(m)) { AG[m] = ng; ACAME[m] = n; ASTAMP[m] = gen; open.push(m, ng + hfn(m)); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let n = goal; n !== -1; n = ACAME[n]) cells.push(n);
    cells.reverse();
    // Làm mượt: nối thẳng tới điểm xa nhất còn "nhìn thấy" (đường thẳng không qua ô bị chặn)
    const path = [];
    let a = 0;
    while (a < cells.length - 1) {
      let b = cells.length - 1;
      const pa = pt(cells[a]);
      while (b > a + 1 && !clear(pa, pt(cells[b]))) b--;
      path.push(pt(cells[b]));
      a = b;
    }
    const end = to.clone();
    if (goal === gk * nx + gi && path.length) path[path.length - 1] = new THREE.Vector3(end.x, 0, end.z);
    return path;
  }

  // ---------- Tìm đường có tính hướng xe (xe dài không quay đầu tại chỗ được) ----------
  // Trạng thái = (ô lưới thô 2 ô, 1 trong 8 hướng). Mỗi bước là một "nước đi" mẫu: chạy thẳng, cua trái / phải 45°
  // theo bán kính quay vòng R, hoặc lùi (đắt gấp 12, chỉ được lùi gần chỗ xuất phát). Mỗi nước kiểm tra cả thân xe
  // (các vòng tròn từ đầu tới đuôi) trên lưới mịn. Kết quả: [Vector3 + rev] - rev = true là đoạn phải lùi.
  const DIRS = 8, LC = 2 * cell;
  const lnx = Math.ceil((nx * cell) / LC), lnz = Math.ceil((nz * cell) / LC), LN = lnx * lnz;
  const lcx = (i) => minX + (i + 0.5) * LC, lcz = (k) => minZ + (k + 0.5) * LC;
  const lci = (x) => Math.floor((x - minX) / LC), lck = (z) => Math.floor((z - minZ) / LC);
  const linside = (i, k) => i >= 0 && k >= 0 && i < lnx && k < lnz;
  const BIN = Math.PI / 8;                                   // hướng chia 16 phần để kiểm tra thân xe
  const FX16 = Float32Array.from({ length: 16 }, (_, b) => Math.cos(b * BIN));
  const FZ16 = Float32Array.from({ length: 16 }, (_, b) => -Math.sin(b * BIN));
  const binOf = (a) => ((Math.round(a / BIN) % 16) + 16) % 16;

  const primCache = new Map();
  function primitives(R) {
    const key = R.toFixed(1);
    if (primCache.has(key)) return primCache.get(key);
    const all = [];
    for (let d = 0; d < DIRS; d++) {
      const a = (d * Math.PI) / 4, fx = Math.cos(a), fz = -Math.sin(a), lx = -Math.sin(a), lz = -Math.cos(a);
      const list = [];
      const add = (dd, ex, ez, rev, cost, samples) => list.push({
        dd, di: Math.round(ex / LC), dk: Math.round(ez / LC), rev, cost,
        sx: Float32Array.from(samples, (q) => q[0]), sz: Float32Array.from(samples, (q) => q[1]), sb: Uint8Array.from(samples, (q) => binOf(q[2])),
      });
      [1, -1].forEach((g) => {                               // g = +1 tiến, -1 lùi
        const rev = g < 0, mul = rev ? 12 : 1;                // lùi rất "đắt"
        // thẳng 1 bước (2 ô; đường chéo dài hơn)
        const ex = Math.round(fx * 1.42) * g * LC, ez = Math.round(fz * 1.42) * g * LC;
        add(d, ex, ez, rev, Math.hypot(ex, ez) * mul, [[ex / 2, ez / 2, a], [ex, ez, a]]);
        // cua 45° sang trái (s = 1) / phải (s = -1)
        [1, -1].forEach((s) => {
          const samples = [];
          for (let j = 1; j <= 4; j++) {
            const p = (Math.PI / 4) * (j / 4);
            samples.push([R * (g * fx * Math.sin(p) + s * lx * (1 - Math.cos(p))), R * (g * fz * Math.sin(p) + s * lz * (1 - Math.cos(p))), a + g * s * p]);
          }
          add((d + g * s + DIRS) % DIRS, samples[3][0], samples[3][1], rev, R * (Math.PI / 4) * 1.15 * mul, samples);
        });
      });
      all.push(list);
    }
    primCache.set(key, all);
    return all;
  }

  // Hàng đợi ưu tiên bằng mảng số (không tạo đối tượng tạm -> nhanh)
  function numHeap(cap = 1 << 16) {
    let K = new Float64Array(cap), V = new Int32Array(cap), n = 0;
    return {
      get size() { return n; },
      push(v, k) {
        if (n === K.length) { const K2 = new Float64Array(n * 2), V2 = new Int32Array(n * 2); K2.set(K); V2.set(V); K = K2; V = V2; }
        let i = n++;
        while (i > 0) {
          const j = (i - 1) >> 1;
          if (K[j] <= k) break;
          K[i] = K[j]; V[i] = V[j]; i = j;
        }
        K[i] = k; V[i] = v;
      },
      pop() {
        const top = V[0];
        n--;
        if (n > 0) {
          const k = K[n], v = V[n];
          let i = 0;
          for (;;) {
            const l = i * 2 + 1, r = l + 1;
            let m = i, mk = k;
            if (l < n && K[l] < mk) { m = l; mk = K[l]; }
            if (r < n && K[r] < mk) { m = r; mk = K[r]; }
            if (m === i) break;
            K[i] = K[m]; V[i] = V[m]; i = m;
          }
          K[i] = k; V[i] = v;
        }
        return top;
      },
    };
  }

  const G = new Float32Array(LN * DIRS), CAME = new Int32Array(LN * DIRS), PRIM = new Uint8Array(LN * DIRS), CLOSED = new Uint8Array(LN * DIRS);
  const BODY = new Uint8Array(N * 16), START = new Uint8Array(N), HF = new Float32Array(N);
  const stats = { expanded: 0 };
  function findRoute(from, heading, to, { L = 6, W = 2.5, turnR = 6, dynamic = [], margin = 0.3, maxSteps = 60000 } = {}) {
    if (!staticD) staticD = distanceField(blocked);
    const D = staticD, clear = W / 2 + margin;
    const touched = [], startCells = [];
    dynamic.forEach(({ x, z, r }) => {
      eachInCircle(x, z, r + clear - cell * 0.5, (n) => { if (!dyn[n]) { dyn[n] = 1; touched.push(n); } });
      eachInCircle(x, z, r - cell * 0.5, (n) => { dyn[n] = 2; });
    });
    // Những ô thân xe đang chiếm lúc xuất phát: cho qua (để xe ra được khỏi chỗ đậu sát hàng rào / xe bên cạnh)
    const nc = Math.max(2, Math.ceil((L - W) / (W * 0.8)) + 1);
    const offs = Float32Array.from({ length: nc }, (_, j) => (j / (nc - 1) - 0.5) * Math.max(0, L - W));
    for (let j = 0; j < nc; j++) {
      eachInCircle(from.x + Math.cos(heading) * offs[j], from.z - Math.sin(heading) * offs[j], clear + 0.5, (n) => { if (!START[n]) { START[n] = 1; startCells.push(n); } });
    }
    BODY.fill(0);
    try {
      const okN = (n) => (D[n] >= clear && !dyn[n]) || (START[n] === 1 && dyn[n] !== 2);
      const okAt = (x, z) => { const i = ci(x), k = ck(z); return inside(i, k) && okN(k * nx + i); };
      const bodyOk = (x, z, b) => {
        const i = ci(x), k = ck(z);
        if (!inside(i, k)) return false;
        const key = (k * nx + i) * 16 + b;
        const c = BODY[key];
        if (c) return c === 1;
        const px = cx(i), pz = cz(k), fx = FX16[b], fz = FZ16[b];
        let ok = true;
        for (let j = 0; j < nc && ok; j++) ok = okAt(px + fx * offs[j], pz + fz * offs[j]);
        BODY[key] = ok ? 1 : 2;
        return ok;
      };
      // Điểm đến: ô mịn gần nhất đặt được tâm xe
      let gi = THREE.MathUtils.clamp(ci(to.x), 0, nx - 1), gk = THREE.MathUtils.clamp(ck(to.z), 0, nz - 1);
      const exact = okN(gk * nx + gi);
      if (!exact) {
        let best = -1, bestD = Infinity;
        const Rg = Math.ceil(40 / cell);
        for (let k = gk - Rg; k <= gk + Rg; k++) for (let i = gi - Rg; i <= gi + Rg; i++) {
          if (!inside(i, k)) continue;
          const dd = (i - gi) ** 2 + (k - gk) ** 2;
          if (dd < bestD && okN(k * nx + i)) { bestD = dd; best = k * nx + i; }
        }
        if (best < 0) return null;
        gi = best % nx; gk = (best - gi) / nx;
      }
      const goalX = cx(gi), goalZ = cz(gk);
      // Ước lượng còn bao xa (bỏ qua hướng xe): Dijkstra từ đích trên lưới mịn; dừng khi đã đủ xa
      HF.fill(Infinity);
      const hq = numHeap();
      const g0 = gk * nx + gi, sn = THREE.MathUtils.clamp(ck(from.z), 0, nz - 1) * nx + THREE.MathUtils.clamp(ci(from.x), 0, nx - 1);
      HF[g0] = 0;
      hq.push(g0, 0);
      let cutoff = Infinity;
      while (hq.size) {
        const n = hq.pop(), hn = HF[n];
        if (n === sn && cutoff === Infinity) cutoff = hn * 2 + 500;   // chừa chỗ cho đường vòng quanh dãy nhà
        if (hn > cutoff) break;
        const i = n % nx, k = (n - i) / nx;
        for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
          if (!di && !dk) continue;
          const i2 = i + di, k2 = k + dk;
          if (!inside(i2, k2)) continue;
          const m = k2 * nx + i2, ng = hn + (di && dk ? Math.SQRT2 : 1) * cell;
          if (ng < HF[m] && okN(m)) { HF[m] = ng; hq.push(m, ng); }
        }
      }
      const hAt = (x, z) => { const i = ci(x), k = ck(z); return inside(i, k) ? HF[k * nx + i] : Infinity; };
      // A* trên (ô thô, hướng)
      G.fill(Infinity); CLOSED.fill(0);
      const prims = primitives(turnR), revR = L / 2 + 4, W8 = 1.6;
      const si = THREE.MathUtils.clamp(lci(from.x), 0, lnx - 1), sk = THREE.MathUtils.clamp(lck(from.z), 0, lnz - 1);
      const sd = ((Math.round(heading / (Math.PI / 4)) % DIRS) + DIRS) % DIRS;
      const start = (sk * lnx + si) * DIRS + sd;
      const gli = lci(goalX), glk = lck(goalZ);
      const hs = hAt(lcx(si), lcz(sk));
      if (!isFinite(hs)) return null;
      G[start] = 0; CAME[start] = -1;
      const open = numHeap();
      open.push(start, hs * W8);
      let found = -1, steps = 0;
      while (open.size && steps++ < maxSteps) {
        const s = open.pop();
        if (CLOSED[s]) continue;
        CLOSED[s] = 1;
        const d = s % DIRS, n = (s - d) / DIRS, i = n % lnx, k = (n - i) / lnx;
        if (Math.abs(i - gli) <= 1 && Math.abs(k - glk) <= 1) { found = s; break; }
        const px = lcx(i), pz = lcz(k);
        const canRev = (px - from.x) ** 2 + (pz - from.z) ** 2 < revR * revR;   // chỉ lùi gần chỗ xuất phát
        const lastRev = CAME[s] >= 0 && PRIM[s] >= 128;
        const list = prims[d];
        for (let pi = 0; pi < list.length; pi++) {
          const pr = list[pi];
          if (pr.rev && !canRev) continue;
          const i2 = i + pr.di, k2 = k + pr.dk;
          if (!linside(i2, k2)) continue;
          const s2 = (k2 * lnx + i2) * DIRS + pr.dd;
          if (CLOSED[s2]) continue;
          const h2 = hAt(lcx(i2), lcz(k2));
          if (!isFinite(h2)) continue;
          // đổi chiều tiến <-> lùi thì cộng thêm "phí" để tránh tiến lùi lắt nhắt
          const ng = G[s] + pr.cost + (CAME[s] >= 0 && lastRev !== pr.rev ? 10 : 0);
          if (ng >= G[s2]) continue;
          let ok = true;
          for (let j = 0; j < pr.sx.length && ok; j++) ok = bodyOk(px + pr.sx[j], pz + pr.sz[j], pr.sb[j]);
          if (!ok) continue;
          G[s2] = ng; CAME[s2] = s; PRIM[s2] = pi + (pr.rev ? 128 : 0);
          open.push(s2, ng + h2 * W8);
        }
      }
      stats.expanded = steps;
      if (found < 0) return null;
      // Dựng lại đường: các điểm mẫu của từng nước đi, kèm cờ lùi
      const moves = [];
      for (let s = found; CAME[s] >= 0; s = CAME[s]) moves.push(s);
      moves.reverse();
      const pts = [{ x: from.x, z: from.z, rev: false }];
      moves.forEach((s) => {
        const p0 = CAME[s], d0 = p0 % DIRS, n0 = (p0 - d0) / DIRS, i0 = n0 % lnx, k0 = (n0 - i0) / lnx;
        const pr = prims[d0][PRIM[s] & 127];
        for (let j = 0; j < pr.sx.length; j++) pts.push({ x: lcx(i0) + pr.sx[j], z: lcz(k0) + pr.sz[j], rev: pr.rev });
      });
      pts.push({ x: exact ? to.x : goalX, z: exact ? to.z : goalZ, rev: pts[pts.length - 1].rev });
      // Bớt điểm: bỏ điểm cách điểm trước < 1,5m (giữ chỗ đổi chiều tiến/lùi và điểm cuối)
      const out = [];
      pts.forEach((p, j) => {
        const q = out[out.length - 1];
        const gearChange = j + 1 < pts.length && pts[j + 1].rev !== p.rev;
        if (!q || gearChange || q.rev !== p.rev || Math.hypot(p.x - q.x, p.z - q.z) >= 1.5 || j === pts.length - 1) out.push(p);
      });
      return out.map((p) => Object.assign(new THREE.Vector3(p.x, 0, p.z), { rev: p.rev }));
    } finally {
      touched.forEach((n) => { dyn[n] = 0; });
      startCells.forEach((n) => { START[n] = 0; });
    }
  }

  return {
    cell, bounds: [minX, maxX, minZ, maxZ], findRoute, stats,
    block: (x, z, w, d, rot = 0) => { staticD = null; eachInRect(x, z, w, d, rot, (n) => { blocked[n] = 1; }); },
    unblock: (x, z, w, d, rot = 0) => { staticD = null; eachInRect(x, z, w, d, rot, (n) => { blocked[n] = 0; }); },
    blockCircle: (x, z, r) => { staticD = null; eachInCircle(x, z, r, (n) => { blocked[n] = 1; }); },
    blockSegment(x1, z1, x2, z2, thick = 0.4) {
      staticD = null;
      eachInRect((x1 + x2) / 2, (z1 + z2) / 2, Math.hypot(x2 - x1, z2 - z1) + thick, thick, -Math.atan2(z2 - z1, x2 - x1), (n) => { blocked[n] = 1; });
    },
    setHeight: (x, z, w, d, h, rot = 0) => eachInRect(x, z, w - cell, d - cell, rot, (n) => { height[n] = h; }),
    heightAt(x, z) {
      const i = ci(x), k = ck(z);
      return inside(i, k) ? height[k * nx + i] : 0;
    },
    isBlocked(x, z) {
      const i = ci(x), k = ck(z);
      return !inside(i, k) || !!blocked[k * nx + i];
    },
    findPath,
  };
}
