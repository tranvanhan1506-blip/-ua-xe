// Bãi xe: bấm vào xe để nghe tên tiếng Anh
document.addEventListener("DOMContentLoaded", () => {
  function talk(car) {
    speak(car.dataset.en);
    car.classList.remove("talk");
    void car.offsetWidth; // chạy lại hiệu ứng nếu bấm liên tục
    car.classList.add("talk");
  }

  document.querySelectorAll(".car").forEach((car) => {
    car.addEventListener("click", (e) => {
      if (!e.target.closest(".car-remove")) talk(car);
    });
    car.addEventListener("keydown", (e) => {
      if (e.target === car && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        talk(car);
      }
    });
    car.addEventListener("animationend", (e) => {
      if (e.animationName === "vroom") car.classList.remove("talk");
    });
  });
});
