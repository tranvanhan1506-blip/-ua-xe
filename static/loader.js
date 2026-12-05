// Màn hình chờ có thanh %: che bản đồ tới khi dựng xong hết mới mở ra (dùng chung cho mọi map).
//   Trong template: {{ ui.loader("Thế giới xe") }} (macro trong _ui.html) -> hiện ngay lúc trang mở, trước cả khi JS tải xong.
//   import { createLoader } from "./loader.js";
//   const load = createLoader();              // tìm #loader trong trang
//   load.add(n)                               // báo trước thêm n phần việc (gọi sớm, để thanh % không bị tụt lùi)
//   await load.step("Đang dựng địa hình")      // xong 1 phần việc: thanh % tăng, nhường trình duyệt vẽ lại thanh
//   await load.finish(stage)                  // chuẩn bị sẵn shader mọi vật (để lúc xem không khựng), vẽ thử 1 khung, rồi mở màn
// Trong lúc chờ, stage.paused = true -> bản đồ không vẽ (dựng nhanh hơn). Có lỗi khi dựng thì hiện nút tải lại.
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export function createLoader(el = document.getElementById("loader")) {
  const bar = el.querySelector("[data-role=bar]"), pct = el.querySelector("[data-role=pct]"), text = el.querySelector("[data-role=text]");
  let total = 0, done = 0, shown = 0, closed = false;

  function show(label) {
    const p = total ? Math.min(99, Math.floor((done / total) * 100)) : 0;
    shown = Math.max(shown, p);                                  // không bao giờ tụt lùi
    bar.style.width = shown + "%";
    pct.textContent = shown + "%";
    if (label) text.textContent = label;
  }
  function fail(msg) {
    if (closed) return;
    el.classList.add("error");
    text.textContent = "Có lỗi khi dựng bản đồ: " + msg;
    el.querySelector("[data-role=retry]").hidden = false;
  }
  el.querySelector("[data-role=retry]").addEventListener("click", () => location.reload());
  window.addEventListener("error", (e) => fail(e.message));
  window.addEventListener("unhandledrejection", (e) => fail(e.reason?.message || String(e.reason)));

  return {
    add(n = 1) { total += n; show(); },
    async step(label) {
      done++;
      show(label);
      await nextFrame();                                         // cho trình duyệt vẽ thanh % trước khi dựng phần tiếp
    },
    async finish(stage) {
      show("Đang chuẩn bị hình vẽ…");
      await nextFrame();
      const { renderer, scene, camera } = stage;
      if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera);
      stage.paused = false;
      renderer.render(scene, camera);                            // khung đầu tiên (bóng đổ, ...) vẽ lúc còn che
      await nextFrame();
      shown = 100; bar.style.width = "100%"; pct.textContent = "100%"; text.textContent = "Xong!";
      closed = true;
      el.classList.add("done");
      setTimeout(() => el.remove(), 600);
    },
  };
}
