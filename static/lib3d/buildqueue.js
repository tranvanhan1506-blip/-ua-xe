// Dựng cảnh dần theo tầm nhìn: việc dựng nặng (nhà, cây, bụi...) xếp hàng, mỗi khung hình chỉ làm trong `budget` ms,
// việc gần chỗ máy quay đang nhìn làm trước -> cảnh hiện ra sau 1-2 giây, phần xa dựng tiếp trong lúc đã chơi được.
//   import { createBuildQueue } from "./lib3d/buildqueue.js";
//   const q = createBuildQueue({ budget: 10, focus: () => controls.target });
//   q.add(() => scene.add(makeHouse()), x, z);            // (x, z): chỗ của việc (ưu tiên theo khoảng cách tới focus)
//   q.add(fn, x, z, -100)                                  // bonus < 0: làm sớm hơn (như gần hơn 100 m)
//   stage.onFrame(() => q.update());  ·  q.onDone(() => ...) khi hết việc  ·  q.left: số việc còn  ·  q.flush(): làm hết ngay
export function createBuildQueue({ budget = 10, focus = () => ({ x: 0, z: 0 }) } = {}) {
  const jobs = [], done = [];
  let total = 0, finished = false;
  const run = (i) => { const j = jobs[i]; jobs[i] = jobs[jobs.length - 1]; jobs.pop(); j.fn(); };
  const pick = () => {                                            // việc gần focus nhất
    const f = focus();
    let best = 0, bd = Infinity;
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i], d = Math.hypot(j.x - f.x, j.z - f.z) + j.bonus;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const finish = () => { if (!jobs.length && !finished && total) { finished = true; done.forEach((fn) => fn()); } };
  return {
    add(fn, x = 0, z = 0, bonus = 0) { jobs.push({ fn, x, z, bonus }); total++; finished = false; },
    update() {
      if (!jobs.length) return finish();
      const t0 = performance.now();
      do run(pick()); while (jobs.length && performance.now() - t0 < budget);
      finish();
    },
    flush() { while (jobs.length) run(pick()); finish(); },
    onDone(fn) { done.push(fn); },
    get left() { return jobs.length; },
    get total() { return total; },
  };
}
