// Mới đăng nhập: chào người dùng bằng tiếng Anh (cần speech.js).
// Phần tử có data-greet="tên" thì mới chào.
// Trình duyệt có thể chặn tự nói khi chưa tương tác -> chờ lần bấm/gõ phím đầu tiên rồi nói.
document.addEventListener("DOMContentLoaded", () => {
  const greetEl = document.querySelector("[data-greet]");
  if (!greetEl || !("speechSynthesis" in window)) return;
  const text = `Hello, ${greetEl.dataset.greet}!`;
  const utter = speak(text);
  let started = false;
  utter.onstart = () => { started = true; };

  const later = () => {
    document.removeEventListener("pointerdown", later);
    document.removeEventListener("keydown", later);
    speak(text);
  };
  const waitForUser = () => {
    if (started) return;
    speechSynthesis.cancel();
    document.addEventListener("pointerdown", later);
    document.addEventListener("keydown", later);
  };
  utter.onerror = waitForUser;
  setTimeout(waitForUser, 1500);
});
