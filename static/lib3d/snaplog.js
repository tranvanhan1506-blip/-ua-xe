// CHỤP ẢNH KHI CHẠY NGẦM (Chrome headless thời gian thật): vẽ lại khung rồi in ảnh JPEG ra console thành từng mảnh
//   -> đọc trong chrome_debug.log (--enable-logging --v=0), ghép lại bằng tools/snaplog_ghep.py thành <tag>.jpg
//   import { snapLog } from "../lib3d/snaplog.js";   snapLog(stage.renderer, stage.scene, stage.camera, "tho_lua_1")
// Dùng thay --screenshot --virtual-time-budget (thời gian ảo hay hết trước khi mô hình tải xong -> ảnh màn chờ).
export function snapLog(renderer, scene, camera, tag = "snap", { quality = 0.8, chunk = 30000 } = {}) {
  renderer.render(scene, camera);
  const d = renderer.domElement.toDataURL("image/jpeg", quality).split(",")[1];
  const n = Math.ceil(d.length / chunk);
  for (let i = 0; i < n; i++) console.log(`SNAP ${tag} ${i} ${n} ${d.slice(i * chunk, (i + 1) * chunk)}`);
}
