// Taskbar: bấm "Thêm xe" để mở / đóng danh sách xe
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.querySelector(".tb-add");
  const menu = document.getElementById("vehicle-menu");
  if (!btn || !menu) return;

  function setOpen(open) {
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open);
    if (open) menu.querySelector(".tb-item").focus();
  }

  btn.addEventListener("click", () => setOpen(menu.hidden));

  // Bấm ra ngoài hoặc nhấn Esc thì đóng
  document.addEventListener("click", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) {
      setOpen(false);
      btn.focus();
    }
  });
});
