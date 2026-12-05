// Bảng thông tin xe dùng chung (HTML: macro vehicle_panel trong templates/_ui.html).
// Cần speech.js (hàm speak) đã nạp trước.
//   const panel = createPanel({ onPrev, onNext, onClose });
//   panel.show(vehicle, index, total);  panel.hide();
export function createPanel({ onPrev, onNext, onClose } = {}) {
  const root = document.getElementById("car-panel");
  const $ = (role) => root.querySelector(`[data-role="${role}"]`);
  let current = null;

  const actLabel = () => (current && current.userData.action ? "⏹ Dừng hoạt động" : "⚙ Hoạt động");
  $("prev").addEventListener("click", () => onPrev && onPrev());
  $("next").addEventListener("click", () => onNext && onNext());
  $("en").addEventListener("click", () => current && speak(current.userData.item.en));
  $("act").addEventListener("click", () => {
    if (!current) return;
    current.userData.action = !current.userData.action;
    $("act").textContent = actLabel();
  });
  if ($("close")) $("close").addEventListener("click", () => { root.hidden = true; onClose && onClose(); });

  return {
    show(vehicle, index, total, { say = true } = {}) {
      current = vehicle;
      const item = vehicle.userData.item;
      root.hidden = false;
      $("count").textContent = `${index + 1} / ${total}`;
      $("vi").textContent = item.vi;
      $("en").textContent = `🔊 ${item.en}`;
      $("desc").textContent = item.desc;
      $("key").value = item.key;
      $("act").textContent = actLabel();
      if (say) speak(item.en);
    },
    hide() { root.hidden = true; },
    get visible() { return !root.hidden; },
  };
}
