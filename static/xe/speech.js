// Đọc một câu bằng giọng nói của trình duyệt (dùng chung cho mọi trang)
//   speak("Elephant")              -> giọng tiếng Anh
//   speak("Ba cộng bốn", "vi-VN")  -> giọng tiếng Việt (nếu máy có cài giọng tiếng Việt)
//   speakSeq([["Turn left", "en-US"], ["Rẽ trái", "vi-VN"]])  -> đọc lần lượt nhiều câu (tiếng Anh rồi tiếng Việt...)
//   Trong bản APK (WebView không có giọng đọc) -> dùng giọng Android qua window.AndroidTTS (tools/apk/MainActivity.java)
function speak(text, lang = "en-US", { queue = false } = {}) {
  if (window.AndroidTTS) { window.AndroidTTS.speak(String(text), lang, !!queue); return {}; }
  if (!("speechSynthesis" in window)) return;
  if (!queue) speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = lang.startsWith("vi") ? 0.9 : 0.7;
  const prefix = lang.slice(0, 2);
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (voice) utter.voice = voice;
  speechSynthesis.speak(utter);
  return utter;
}

function speakSeq(parts) {
  if (window.AndroidTTS) { window.AndroidTTS.stop(); parts.forEach(([text, lang]) => speak(text, lang, { queue: true })); return; }
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  parts.forEach(([text, lang]) => speak(text, lang, { queue: true }));
}
