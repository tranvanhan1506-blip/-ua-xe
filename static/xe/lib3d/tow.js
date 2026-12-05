// Dịch vụ cứu hộ: xe cứu hộ chạy tới (làn ngược chiều, từ phía trước), quay đầu, móc đầu xe hỏng, kéo đi một đoạn,
// rồi chuyển cảnh (màn hình tối dần) tới sân trạm sửa xe gần nhất phía trước và thả xe xuống.
//   const tow = createTowService({ scene, road, land, item, fade });   // item: thông tin xe cứu hộ { key: "tow", ... }
//   tow.call(xeNgườiChơi, trạmSửaXe, { onArrive, onDone })               // trạmSửaXe: phần tử land.places (kind "repair") hoặc null
//   tow.update(dt, t) mỗi khung hình;  tow.busy -> đang làm (trang tạm khoá điều khiển, không gọi car.update)
// fade(on: bool) -> trang làm tối / sáng màn hình (để chuyển cảnh).
import { THREE } from "../../lib3d/core.js";
import { placeVehicle, rollWheels } from "../../lib3d/vehicles.js";
import { localSize } from "../../lib3d/drive.js";
import { addDriver } from "../../lib3d/characters.js";
import { yawOf } from "./player.js";

export function createTowService({ scene, road, land, item, fade = () => {} }) {
  let job = null;
  const lane = (p) => Math.max(1.9, (p.halfW ?? road.width / 2) / 2);
  // Đặt xe cứu hộ theo quãng đường s, làn phải (dir = +1: chạy theo chiều s tăng) hoặc làn trái (dir = -1)
  function putOnRoad(v, root, s, dir) {
    const p = road.at(s), [dx, dz] = p.dir, side = dir > 0 ? 1 : -1, l = lane(p);
    root.position.set(p.x - dz * l * side, (land.surfaceAt ? land.surfaceAt(p.x, p.z) : p.y), p.z + dx * l * side);
    root.rotation.set(0, yawOf(dx * dir, dz * dir), 0);
  }
  function makeTruck() {
    const v = placeVehicle(item, scene);
    addDriver(v, { seed: 77, outfit: "mechanic" });
    return { v, root: v.parent, L: localSize(v).x };
  }
  function cleanup() { if (job && job.truck) scene.remove(job.truck.root); job = null; }

  function call(car, shop, { onArrive = () => {}, onDone = () => {} } = {}) {
    if (job) return false;
    const pr = road.project(car.root.position.x, car.root.position.z);
    const s0 = pr ? pr.s : 0;
    const truck = makeTruck();
    job = { car, shop, truck, s0, s: s0 + 220, stage: "coming", t: 0, onArrive, onDone };
    putOnRoad(truck.v, truck.root, job.s, -1);
    return true;
  }

  function update(dt, t) {
    if (!job) return;
    const { car, truck } = job;
    job.t += dt;
    truck.v.userData.update && truck.v.userData.update(dt, t);
    (truck.v.userData.people || []).forEach((p) => p.userData.update(dt, t));
    if (job.stage === "coming") {
      // chạy về phía xe hỏng ở làn ngược chiều, chậm dần khi tới gần
      const gap = job.s - (job.s0 + car.state.L / 2 + truck.L / 2 + 6), sp = Math.max(2, Math.min(16, gap * 0.6));
      const d = Math.min(gap, sp * dt);
      job.s -= d; rollWheels(truck.v, d);
      putOnRoad(truck.v, truck.root, job.s, -1);
      if (gap < 0.3) { job.stage = "turn"; job.t = 0; fade(true); job.onArrive(); }
    } else if (job.stage === "turn" && job.t > 0.7) {
      // (màn hình đang tối) đặt xe cứu hộ ngay trước xe hỏng, cùng chiều, rồi móc
      putOnRoad(truck.v, truck.root, job.s0 + car.state.L / 2 + truck.L / 2 + 2, 1);
      truck.v.userData.action = true;
      job.stage = "hook"; job.t = 0; fade(false);
    } else if (job.stage === "hook") {
      attach(job.t / 2.5);
      if (job.t > 2.5) { job.stage = "tow"; job.t = 0; job.speed = 0; job.sT = job.s0 + car.state.L / 2 + truck.L / 2 + 2; }
    } else if (job.stage === "tow") {
      // kéo đi khoảng 7 giây rồi chuyển cảnh tới trạm sửa xe
      job.speed = Math.min(14, job.speed + dt * 3);
      const d = job.speed * dt;
      job.sT += d; rollWheels(truck.v, d); rollWheels(car.v, d);
      putOnRoad(truck.v, truck.root, job.sT, 1);
      attach(1);
      if (job.t > 7) { job.stage = "jump"; job.t = 0; fade(true); }
    } else if (job.stage === "jump" && job.t > 0.8) {
      const shop = job.shop;
      if (shop) {
        // xe cứu hộ đỗ trong sân trạm sửa xe, xe hỏng đặt ở chỗ sửa (trước xưởng)
        const fx = Math.sin(shop.yaw), fz = Math.cos(shop.yaw), rx = Math.cos(shop.yaw), rz = -Math.sin(shop.yaw);
        car.teleport(shop.ox + fx * 4 - rx * 6, shop.oz + fz * 4 - rz * 6, shop.yaw + Math.PI / 2);
        truck.root.position.set(shop.ox + fx * 8 + rx * 9, car.root.position.y, shop.oz + fz * 8 + rz * 9);
        truck.root.rotation.set(0, shop.yaw + Math.PI / 2, 0);
      } else car.teleport(car.root.position.x, car.root.position.z, car.yaw);   // không có trạm phía trước: thả xe tại chỗ
      car.root.rotation.z = 0;
      truck.v.userData.action = false;
      job.stage = "done"; job.t = 0; fade(false);
      job.onDone();
    } else if (job.stage === "done" && job.t > 6) {
      cleanup();
    }
  }
  // Móc xe: đầu xe hỏng nhấc lên, đặt sau đuôi xe cứu hộ (k: 0 -> 1 trong lúc móc)
  function attach(k) {
    const { car, truck } = job;
    const yaw = truck.root.rotation.y, c = Math.cos(yaw), s = -Math.sin(yaw);
    const back = truck.L / 2 + car.state.L / 2 + 0.6;
    const x = truck.root.position.x - c * back, z = truck.root.position.z - s * back;
    const lift = Math.min(1, k) * 0.55;
    car.root.position.set(car.root.position.x + (x - car.root.position.x) * Math.min(1, k * 2), truck.root.position.y + lift * 0.6, car.root.position.z + (z - car.root.position.z) * Math.min(1, k * 2));
    car.root.rotation.set(0, yaw, Math.atan2(lift * 1.4, car.state.L), "YZX");
  }
  return {
    call, update,
    get busy() { return !!job && job.stage !== "done"; },
    get stage() { return job ? job.stage : null; },
  };
}
