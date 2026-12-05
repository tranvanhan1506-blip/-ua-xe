// Thư viện khách đi xe: trạm xe buýt (nhà chờ + người đứng chờ) và người vẫy xe dọc đường; khách đi bộ lên / xuống xe.
//   const pax = createPassengers({ scene, road, land, seed, avoid: (s, gap) => true nếu không được đặt ở quãng đường s });
//   pax.extend(s)                 -> đặt thêm trạm / người vẫy tới quãng đường s (đường nối dài: gọi lại khi đường dài thêm)
//   pax.stops   -> [{ kind: "stop", i, s, x, z, waiting }]          (vị trí cố định theo seed)
//   pax.wavers  -> [{ kind: "waver", id, s, x, z, waiting }]        (1 - 2 người đứng sát lề vẫy tay)
//   pax.near(list, x, z, r)       -> chỗ còn người chờ gần (x, z) nhất trong bán kính r (list = pax.stops / pax.wavers), hoặc null
//   pax.board(place, n, door, onDone)    -> n người đi bộ tới cửa xe rồi biến mất (lên xe); onDone(số người đã lên)
//   pax.alight(n, door, out, onDone)     -> n người hiện ra ở cửa xe, đi ra lề (hướng out), đứng vẫy chào rồi biến mất
//   pax.update(dt, t, s)          -> gọi mỗi khung hình; s = quãng đường xe đang ở (chỉ dựng mô hình gần xe)
//   door = { x, z }, out = [dx, dz] (hướng ra lề, đã chuẩn hoá)
import { THREE, box, sign } from "../../lib3d/core.js";
import { randomPerson, standAt } from "../../lib3d/characters.js";
import { yawOf } from "./player.js";

const mat = (color, rough = 0.7) => new THREE.MeshStandardMaterial({ color, roughness: rough });
const WALK = 1.7;                                                      // tốc độ đi bộ (m/s)

// Nhà chờ xe buýt: toạ độ x dọc đường, +z ra xa đường (mặt nhà chờ hướng về -z: phía đường)
function shelter() {
  const g = new THREE.Group(), steel = mat(0x5c677d, 0.4), roof = mat(0x1d7874, 0.5), glass = new THREE.MeshStandardMaterial({ color: 0xbfe3f0, roughness: 0.1, transparent: true, opacity: 0.45 });
  [-2.3, 2.3].forEach((x) => { g.add(box(0.12, 2.6, 0.12, steel, x, 1.3, -0.7)); g.add(box(0.12, 2.6, 0.12, steel, x, 1.3, 0.7)); });
  g.add(box(5, 0.12, 1.9, roof, 0, 2.66, 0));
  g.add(box(4.6, 1.9, 0.05, glass, 0, 1.25, 0.72));                    // vách kính sau
  g.add(box(0.05, 1.9, 1.3, glass, -2.3, 1.25, 0.05));
  g.add(box(3.4, 0.08, 0.45, mat(0xc68b59), 0, 0.5, 0.4));            // ghế ngồi
  [-1.4, 1.4].forEach((x) => g.add(box(0.08, 0.5, 0.35, steel, x, 0.25, 0.4)));
  g.add(box(0.1, 3.2, 0.1, steel, 3.2, 1.6, -0.9));                    // cột biển trạm
  const plate = sign("🚏 BUS", 1.1, 0.8, { bg: "#1565c0", color: "#ffffff", font: "bold 64px Segoe UI Emoji, Segoe UI, sans-serif", glow: 0.35 });
  plate.position.set(3.14, 2.9, -0.9); plate.rotation.y = -Math.PI / 2;  // mặt biển quay về phía xe tới (-x)
  const back = plate.clone(); back.position.x = 3.26; back.rotation.y = Math.PI / 2;
  g.add(plate, back);
  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return g;
}

export function createPassengers({ scene, road, land, seed = 5, avoid = () => false, stopEvery = 1200, waverEvery = 750, buildRange = 700 }) {
  let s0 = seed * 48271 % 2147483647 || 7;
  const rand = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  const stops = [], wavers = [], walkers = [];
  let nextStop = 600 + rand() * 400, nextWaver = 350 + rand() * 300, wid = 0;
  const ground = (x, z) => (land.surfaceAt ? land.surfaceAt(x, z) : land.heightAt(x, z));
  // toạ độ thế giới từ (dọc đường, ngang đường: + là bên phải) tại điểm đường p
  const local = (p, along, across) => [p.x + p.dir[0] * along - p.dir[1] * across, p.z + p.dir[1] * along + p.dir[0] * across];

  function extend(upto = road.length - 60) {
    const lim = Math.min(upto, road.length - 60);
    while (nextStop < lim) {
      const s = nextStop, p = road.at(s);
      if (p.type === "highway" || avoid(s, 90) || (land.isWater && land.isWater(p.x, p.z))) { nextStop += 150; continue; }
      const [x, z] = local(p, 0, p.halfW + 2);
      stops.push({ kind: "stop", i: stops.length, s, x, z, p, waiting: Math.floor(rand() * 7), people: [], built: null });
      nextStop += stopEvery * (0.85 + rand() * 0.35);
    }
    while (nextWaver < lim) {
      const s = nextWaver, p = road.at(s);
      if (avoid(s, 50) || stops.some((st) => Math.abs(st.s - s) < 80)) { nextWaver += 100; continue; }
      const [x, z] = local(p, 0, p.halfW + 0.9);
      wavers.push({ kind: "waver", id: wid++, s, x, z, p, waiting: rand() < 0.7 ? 1 : 2, people: [], built: null, seed: Math.floor(rand() * 1e5) });
      nextWaver += waverEvery * (0.8 + rand() * 0.4);
    }
  }
  extend();

  // ---------- Dựng / gỡ mô hình khi xe tới gần / đi xa ----------
  function person(sd, x, z, yaw, pose) {
    const pp = randomPerson(sd);
    standAt(pp, x, ground(x, z), z);
    pp.rotation.y = yaw;
    pp.userData.setPose(pose);
    scene.add(pp);
    return pp;
  }
  function build(pl) {
    const p = pl.p, face = yawOf(p.dir[1], -p.dir[0]);                 // nhìn ra phía đường (ngược hướng bên phải)
    pl.built = new THREE.Group();
    if (pl.kind === "stop") {
      const sh = shelter(), [x, z] = local(p, 0, p.halfW + 4.2);
      sh.position.set(x, ground(x, z), z); sh.rotation.y = yawOf(p.dir[0], p.dir[1]);
      pl.built.add(sh);
      for (let k = 0; k < pl.waiting; k++) {
        const [px, pz] = local(p, (k - (pl.waiting - 1) / 2) * 0.9, p.halfW + 2 + (k % 2) * 0.6);
        pl.people.push(person(pl.i * 31 + k * 7 + 1, px, pz, face, "stand"));
      }
    } else {
      for (let k = 0; k < pl.waiting; k++) {
        const [px, pz] = local(p, k * 0.9, p.halfW + 0.9 + k * 0.3);
        pl.people.push(person(pl.seed + k, px, pz, face, k === 0 ? "wave" : "stand"));
      }
    }
    scene.add(pl.built);
  }
  const drop = (o) => { scene.remove(o); o.traverse((m) => m.geometry && m.geometry.dispose()); };
  function unbuild(pl) {
    drop(pl.built); pl.built = null;
    pl.people.forEach(drop); pl.people = [];
  }

  function near(list, x, z, r) {
    let best = null, bd = r;
    for (const pl of list) {
      if (!pl.waiting || !pl.built) continue;
      const d = Math.hypot(pl.x - x, pl.z - z);
      if (d < bd) { bd = d; best = pl; }
    }
    return best;
  }

  // ---------- Đi bộ ----------
  function walk(pp, tx, tz, then) { pp.userData.setPose("walk"); walkers.push({ pp, tx, tz, then, wait: 0 }); }
  function board(pl, n, door, onDone) {
    n = Math.min(n, pl.waiting, pl.people.length);
    if (!n) { onDone && onDone(0); return; }
    pl.waiting -= n;
    let left = n;
    pl.people.splice(0, n).forEach((pp, k) => {
      walkers.push({ pp, tx: door.x, tz: door.z, wait: k * 0.45, then: () => { drop(pp); if (--left === 0 && onDone) onDone(n); } });
    });
  }
  function alight(n, door, out, onDone) {
    if (!n) { onDone && onDone(); return; }
    let left = n;
    for (let k = 0; k < n; k++) {
      const pp = person(Math.floor(Math.random() * 1e5), door.x, door.z, yawOf(out[0], out[1]), "stand");
      pp.visible = false;
      const side = (k - (n - 1) / 2) * 0.8, tx = door.x + out[0] * 3.5 - out[1] * side, tz = door.z + out[1] * 3.5 + out[0] * side;
      walkers.push({ pp, tx, tz, wait: k * 0.45, show: true, then: () => {
        pp.userData.setPose("wave");
        setTimeout(() => drop(pp), 2500);                                // vẫy chào rồi đi mất
        if (--left === 0 && onDone) onDone();
      } });
    }
  }

  function update(dt, t, sNow = 0) {
    for (const pl of stops.concat(wavers)) {
      const d = Math.abs(pl.s - sNow);
      if (!pl.built && d < buildRange) build(pl);
      else if (pl.built && d > buildRange + 200) unbuild(pl);
      pl.people.forEach((pp) => pp.userData.update(dt, t));
    }
    for (let k = walkers.length - 1; k >= 0; k--) {
      const w = walkers[k], pp = w.pp;
      if (w.wait > 0) { w.wait -= dt; continue; }
      if (w.show) { pp.visible = true; w.show = false; pp.userData.setPose("walk"); }
      else if (pp.userData.poseName !== "walk") pp.userData.setPose("walk");
      const dx = w.tx - pp.position.x, dz = w.tz - pp.position.z, d = Math.hypot(dx, dz), st = WALK * dt;
      pp.userData.update(dt, t);
      if (d <= st) { walkers.splice(k, 1); w.then && w.then(); continue; }
      pp.position.x += dx / d * st; pp.position.z += dz / d * st;
      pp.position.y = ground(pp.position.x, pp.position.z) + pp.userData.legLen;
      pp.rotation.y = yawOf(dx, dz);
    }
  }
  return { stops, wavers, extend, near, board, alight, update };
}
