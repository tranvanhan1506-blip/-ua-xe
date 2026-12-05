// Trang xem thử thư viện câu hỏi: lọc theo môn / dạng / mức độ / chủ đề rồi làm thử từng câu.
import { loadQuestions, renderQuestion, SUBJECTS, TYPES } from "./quiz.js";

const $ = (id) => document.getElementById(id);
const fSubject = $("f-subject"), fType = $("f-type"), fLevel = $("f-level"), fTopic = $("f-topic");
const box = $("quiz-box");
let all = [], list = [], pos = 0, right = 0, done = 0;

Object.entries(SUBJECTS).forEach(([k, v]) => fSubject.add(new Option(v, k)));
Object.entries(TYPES).forEach(([k, v]) => fType.add(new Option(v, k)));

async function loadSubject() {
  all = await loadQuestions(fSubject.value);
  fTopic.length = 1;
  [...new Set(all.map((q) => q.topic))].forEach((t) => fTopic.add(new Option(t, t)));
  applyFilter();
}

function applyFilter() {
  list = all.filter((q) => (!fType.value || q.type === fType.value) && (!fLevel.value || q.level === +fLevel.value) && (!fTopic.value || q.topic === fTopic.value));
  pos = 0;
  show();
}

function show() {
  $("q-pos").textContent = list.length ? `${pos + 1} / ${list.length}` : "0 / 0";
  if (!list.length) { box.innerHTML = '<p class="qp-empty">Không có câu hỏi nào phù hợp.</p>'; $("q-id").textContent = ""; return; }
  const q = list[pos];
  $("q-id").textContent = `Mã câu: ${q.id}`;
  renderQuestion(box, q, {
    onDone: ({ correct }) => {
      done++;
      if (correct) right++;
      $("s-right").textContent = right;
      $("s-done").textContent = done;
    },
  });
}

fSubject.onchange = loadSubject;
[fType, fLevel, fTopic].forEach((f) => (f.onchange = applyFilter));
$("b-prev").onclick = () => { if (list.length) { pos = (pos - 1 + list.length) % list.length; show(); } };
$("b-next").onclick = () => { if (list.length) { pos = (pos + 1) % list.length; show(); } };
$("b-random").onclick = () => { if (list.length) { pos = Math.floor(Math.random() * list.length); show(); } };
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
  if (e.key === "ArrowRight") $("b-next").click();
  if (e.key === "ArrowLeft") $("b-prev").click();
});
loadSubject();
