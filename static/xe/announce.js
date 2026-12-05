// Thư viện lời nhắc song ngữ khi lái xe: hiện chữ song ngữ trên màn hình + chỉ đọc to tiếng Anh (chậm, rõ) để bé luyện nghe.
//   import { createAnnouncer, PHRASES } from "static/xe/announce.js";
//   const voice = createAnnouncer(document.getElementById("ms-toast"));
//   voice.warn("car")                       -> cảnh báo theo mã trong PHRASES (mỗi mã cách nhau ít nhất `gap` ms mới đọc lại)
//   voice.say({ icon, en, vi })             -> đọc 1 câu tuỳ ý
//   voice.turn("left", 200)                 -> chỉ đường: "In 200 meters, turn left. — 200 mét nữa rẽ trái."
// Cần speech.js (speak, speakSeq) đã nạp trên trang. Thêm câu mới: chỉ cần thêm vào PHRASES.
export const PHRASES = {
  // ----- Va chạm, cảnh báo -----
  car: { icon: "💥", en: "Crash! Back up, please.", vi: "Ối, đụng xe rồi! Lùi lại nhé!" },
  tree: { icon: "💥", en: "Watch out! A tree!", vi: "Ối! Xe đâm vào cây rồi. Lùi lại nhé!" },
  water: { icon: "🌊", en: "No! Do not drive into the water.", vi: "Không được lái xuống nước!" },
  edge: { icon: "🚧", en: "Turn back!", vi: "Hết bản đồ rồi, quay lại thôi!" },
  honk: { icon: "📯", en: "Beep beep! Keep right!", vi: "Bíp bíp! Hãy đi đúng làn bên phải nhé!" },
  offroad: { icon: "🌿", en: "Go back to the road.", vi: "Quay lại đường nhựa nhé!" },
  quizAhead: { icon: "❓", en: "Question stop ahead. Slow down.", vi: "Phía trước có trạm câu hỏi, chạy chậm lại nhé!" },
  // ----- Câu hỏi -----
  correct: { icon: "🎉", en: "Great job!", vi: "Giỏi quá! Đường thông rồi." },
  good: { icon: "✅", en: "Correct! Next question.", vi: "Đúng rồi! Sang câu tiếp nhé." },
  tryAgain: { icon: "💡", en: "Try again!", vi: "Thử câu khác nhé!" },
  // ----- Đèn giao thông -----
  red: { icon: "🔴", en: "Red light. Stop!", vi: "Đèn đỏ. Dừng lại!" },
  yellow: { icon: "🟡", en: "Yellow light. Slow down.", vi: "Đèn vàng. Chạy chậm lại." },
  green: { icon: "🟢", en: "Green light. Go!", vi: "Đèn xanh. Đi thôi!" },
  redRun: { icon: "🚨", en: "Oh no! You ran a red light.", vi: "Ối! Vượt đèn đỏ rồi, lần sau nhớ dừng lại nhé." },
  // ----- Chỉ đường -----
  left: { icon: "⬅️", en: "Turn left.", vi: "Rẽ trái." },
  right: { icon: "➡️", en: "Turn right.", vi: "Rẽ phải." },
  straight: { icon: "⬆️", en: "Go straight.", vi: "Đi thẳng." },
  wrongWay: { icon: "↩️", en: "Wrong way! Turn around.", vi: "Đi sai đường rồi, quay lại nhé!" },
  arrived: { icon: "🏁", en: "You have arrived!", vi: "Tới nơi rồi!" },
  stars: { icon: "⭐", en: "Well done! You got {n} stars!", vi: "Giỏi quá! Được {n} sao!" },
  goalDone: { icon: "🎯", en: "Mission complete!", vi: "Hoàn thành nhiệm vụ rồi!" },
  goalMiss: { icon: "💪", en: "Good try! Try again next time.", vi: "Chưa xong nhiệm vụ, lần sau cố lên nhé!" },
  finish: { icon: "🏆", en: "Congratulations! You finished the trip!", vi: "Chúc mừng! Bé đã hoàn thành chặng đường!" },
  // ----- Thời tiết, ngày đêm -----
  rain: { icon: "🌧️", en: "It's raining. Drive slowly.", vi: "Trời mưa rồi, lái chậm thôi." },
  storm: { icon: "⛈️", en: "Thunderstorm! Drive carefully.", vi: "Có giông sét, lái cẩn thận nhé!" },
  bigStorm: { icon: "⛈️", en: "Heavy storm ahead! Slow down.", vi: "Sắp có bão lớn! Chạy chậm lại nhé!" },
  gust: { icon: "💨", en: "Strong wind! Hold the wheel.", vi: "Gió giật mạnh! Giữ chặt tay lái nhé!" },
  tornado: { icon: "🌪️", en: "Tornado! Stay away.", vi: "Lốc xoáy! Tránh xa ra nhé!" },
  bridge: { icon: "🌉", en: "A river ahead. Let's cross the bridge.", vi: "Phía trước là sông. Mình qua cầu nhé!" },
  tunnel: { icon: "🚇", en: "A tunnel under the river. Turn on the lights!", vi: "Hầm chui dưới sông. Bật đèn lên nào!" },
  flyover: { icon: "🌉", en: "Let's go up the overpass!", vi: "Mình lên cầu vượt nhé!" },
  underpass: { icon: "🌉", en: "Look up! A bridge over our road.", vi: "Nhìn lên kìa! Cầu vượt bắc ngang trên đầu." },
  bigBridge: { icon: "🌉", en: "Wow! A very big river. Look at the long bridge!", vi: "Ồ! Sông thật lớn. Nhìn cây cầu dài kìa!" },
  dustDevil: { icon: "🌪️", en: "Look! A dust devil.", vi: "Nhìn kìa, lốc cát!" },
  windy: { icon: "💨", en: "It's very windy.", vi: "Gió to quá!" },
  rainStop: { icon: "🌤️", en: "The rain has stopped.", vi: "Tạnh mưa rồi!" },
  dusk: { icon: "🌇", en: "The sun is setting.", vi: "Mặt trời sắp lặn rồi." },
  night: { icon: "🌙", en: "It's getting dark. Lights on!", vi: "Trời tối rồi, bật đèn xe nào!" },
  morning: { icon: "☀️", en: "Good morning!", vi: "Chào buổi sáng! Trời sáng rồi." },
  // ----- Xe -----
  lowFuel: { icon: "⛽", en: "Low fuel! Find a gas station.", vi: "Sắp hết xăng! Ghé trạm xăng nhé." },
  noFuel: { icon: "⛽", en: "Out of fuel!", vi: "Hết xăng rồi! Gọi cứu hộ nhé." },
  refuel: { icon: "⛽", en: "The tank is full!", vi: "Đổ đầy bình rồi!" },
  noMoney: { icon: "🟡", en: "Not enough coins.", vi: "Không đủ tiền vàng. Trả lời câu hỏi để kiếm thêm nhé!" },
  gasStation: { icon: "⛽", en: "Gas station ahead.", vi: "Phía trước có trạm xăng." },
  fixed: { icon: "🔧", en: "All fixed! The car is like new.", vi: "Sửa xong rồi, xe như mới!" },
  tempFix: { icon: "🔧", en: "A quick fix for free. Drive carefully!", vi: "Sửa tạm miễn phí cho xe chạy được. Lái cẩn thận nhé!" },
  repairShop: { icon: "🔧", en: "Repair shop ahead.", vi: "Phía trước có trạm sửa xe." },
  towCalled: { icon: "📞", en: "Help is on the way!", vi: "Đã gọi cứu hộ, xe cứu hộ đang tới!" },
  towHere: { icon: "🚨", en: "The tow truck is here.", vi: "Xe cứu hộ tới rồi, móc xe kéo đi nào!" },
  towDone: { icon: "🔧", en: "We are at the repair shop.", vi: "Tới trạm sửa xe rồi. Bấm sửa xe nhé!" },
  // ----- Chở khách -----
  busStop: { icon: "🚏", en: "Bus stop ahead.", vi: "Phía trước có trạm xe buýt." },
  needRide: { icon: "🙋", en: "Someone needs a ride!", vi: "Có người vẫy xe kìa!" },
  paxOn: { icon: "🧍", en: "Passengers, get on!", vi: "Mời khách lên xe!" },
  paxOff: { icon: "👋", en: "Thank you. Goodbye!", vi: "Cảm ơn bác tài, tạm biệt!" },
  dropAhead: { icon: "📍", en: "Drop-off point ahead.", vi: "Sắp tới điểm trả khách." },
  broken: { icon: "📞", en: "The car is broken. Call for help!", vi: "Xe hỏng rồi! Bấm điện thoại gọi cứu hộ nhé." },
};

export function createAnnouncer(toastEl, { gap = 5000, show = 2.6 } = {}) {
  const last = {};
  let timer = null;
  function display(text) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { toastEl.hidden = true; }, show * 1000);
  }
  function speakEn(en) { window.speak && window.speak(en, "en-US"); }
  // Câu tuỳ ý; key (không bắt buộc) để chống đọc lặp liên tục
  function say({ icon = "", en, vi }, key = null) {
    display(`${icon} ${en} — ${vi}`.trim());
    const now = performance.now();
    if (key && now - (last[key] ?? -1e9) < gap) return;
    if (key) last[key] = now;
    speakEn(en);
  }
  return {
    say,
    warn: (kind) => say(PHRASES[kind] || PHRASES.edge, kind),
    // Chỉ đường trước khúc rẽ: dir = "left" | "right" | "straight", meters = khoảng cách còn lại
    turn(dir, meters) {
      const p = PHRASES[dir];
      say({ icon: p.icon, en: `In ${meters} meters, ${p.en.toLowerCase()}`, vi: `${meters} mét nữa ${p.vi.toLowerCase()}` }, "turn-" + dir + meters);
    },
  };
}
