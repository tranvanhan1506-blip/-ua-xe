// Bộ hiển thị câu hỏi dùng chung (thư viện câu hỏi lớp 1 trong static/data/questions/*.json).
//   import { renderQuestion, loadQuestions } from "static/xe/quiz.js";
//   const qs = await loadQuestions("toan");              // "toan" | "tieng-viet" | "tieng-anh"
//   renderQuestion(khung, qs[0], { onDone: ({ correct, tries }) => ... });
// Vẽ đúng dạng câu (trắc nghiệm, điền chỗ trống, nối, đúng/sai, sắp xếp, đếm hình), tự chấm,
// hiện lời giải thích, có nút 🔊 đọc to đề bài (cần speech.js đã nạp).
// Cần quiz.css.

const DATA_URL = (subject) => `static/data/questions/${subject}.json`;
export const SUBJECTS = { toan: "Toán", "tieng-viet": "Tiếng Việt", "tieng-anh": "Tiếng Anh" };
export const TYPES = { choice: "Trắc nghiệm", fill: "Điền chỗ trống", match: "Nối", truefalse: "Đúng / Sai", order: "Sắp xếp", count: "Đếm hình" };

const cache = {};
export async function loadQuestions(subject) {
  if (!cache[subject]) cache[subject] = fetch(DATA_URL(subject)).then((r) => r.json());
  return cache[subject];
}

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const say = (q, text = q.say) => window.speak && window.speak(text, q.lang === "en" ? "en-US" : "vi-VN");
const isEmoji = (s) => /\p{Extended_Pictographic}/u.test(s) && s.replace(/[\p{Extended_Pictographic}️‍\s]/gu, "") === "";

export function renderQuestion(box, q, { onDone } = {}) {
  box.innerHTML = "";
  box.className = "quiz";
  let tries = 0, finished = false;

  // Đầu câu: chủ đề + mức độ + nút đọc
  const head = el("div", "quiz-head");
  head.append(el("span", "quiz-topic", q.topic), el("span", "quiz-level", "★".repeat(q.level) + "☆".repeat(3 - q.level)));
  const sp = el("button", "quiz-say", "🔊");
  sp.type = "button";
  sp.title = "Đọc đề bài";
  sp.onclick = () => say(q);
  head.append(sp);
  box.append(head);
  box.append(el("div", "quiz-prompt", q.prompt));
  if (q.image) box.append(el("div", "quiz-image" + (q.type === "count" ? " quiz-count" : ""), q.image));
  const body = el("div", "quiz-body");
  box.append(body);
  const feedback = el("div", "quiz-feedback");
  box.append(feedback);

  function finish(correct) {
    if (finished) return;
    finished = true;
    box.classList.add(correct ? "is-right" : "is-wrong");
    feedback.innerHTML = "";
    feedback.append(el("b", "", correct ? (tries <= 1 ? "🎉 Đúng rồi!" : "👍 Đúng rồi!") : "💡 Chưa đúng."), el("span", "", " " + (q.explain || "")));
    onDone && onDone({ correct, tries, question: q });
  }
  function wrong(node) {
    tries++;
    node && node.classList.add("shake");
    setTimeout(() => node && node.classList.remove("shake"), 400);
  }

  // ----- Trắc nghiệm / đếm hình -----
  if (q.type === "choice" || q.type === "count") {
    const grid = el("div", "quiz-options");
    q.options.forEach((opt) => {
      const b = el("button", "quiz-opt" + (isEmoji(opt) ? " big" : ""), opt);
      b.type = "button";
      b.onclick = () => {
        if (finished) return;
        tries++;
        if (opt === q.answer) { b.classList.add("right"); finish(true); }
        else {
          b.classList.add("wrong");
          b.disabled = true;
          if (tries >= 2) { [...grid.children].find((x) => x.textContent === q.answer).classList.add("right"); finish(false); }
        }
      };
      grid.append(b);
    });
    body.append(grid);
  }

  // ----- Điền vào chỗ trống -----
  else if (q.type === "fill") {
    const line = el("div", "quiz-fill");
    const [before, after] = q.text.split("___");
    const blank = el("span", "quiz-blank", "?");
    line.append(before, blank, after || "");
    body.append(line);
    const accept = (q.accept || [q.answer]).map((x) => String(x).trim().toLowerCase());
    const check = (val, node) => {
      if (finished) return;
      blank.textContent = val;
      if (accept.includes(String(val).trim().toLowerCase())) { blank.classList.add("right"); node && node.classList.add("right"); tries++; finish(true); }
      else {
        wrong(blank);
        node && (node.classList.add("wrong"), (node.disabled = true));
        if (tries >= 2) { blank.textContent = q.answer; blank.classList.add("right"); finish(false); }
      }
    };
    if (q.options && q.options.length) {
      const grid = el("div", "quiz-options");
      q.options.forEach((opt) => { const b = el("button", "quiz-opt", opt); b.type = "button"; b.onclick = () => check(opt, b); grid.append(b); });
      body.append(grid);
    } else {
      const form = el("form", "quiz-input");
      const input = el("input");
      input.inputMode = /^\d+$/.test(q.answer) ? "numeric" : "text";
      input.autocomplete = "off";
      input.placeholder = "Viết câu trả lời";
      const ok = el("button", "quiz-opt", "Kiểm tra");
      form.append(input, ok);
      form.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) check(input.value.trim()); input.select(); };
      body.append(form);
      setTimeout(() => input.focus(), 50);
    }
  }

  // ----- Đúng / Sai -----
  else if (q.type === "truefalse") {
    body.append(el("div", "quiz-statement", q.statement));
    const grid = el("div", "quiz-options two");
    [[true, q.lang === "en" ? "✔ True (Đúng)" : "✔ Đúng"], [false, q.lang === "en" ? "✘ False (Sai)" : "✘ Sai"]].forEach(([val, label]) => {
      const b = el("button", "quiz-opt", label);
      b.type = "button";
      b.onclick = () => {
        if (finished) return;
        tries++;
        b.classList.add(val === q.answer ? "right" : "wrong");
        if (val !== q.answer) [...grid.children][q.answer ? 0 : 1].classList.add("right");
        finish(val === q.answer);
      };
      grid.append(b);
    });
    body.append(grid);
  }

  // ----- Nối: bấm 1 ô bên trái rồi bấm ô tương ứng bên phải -----
  else if (q.type === "match") {
    const wrap = el("div", "quiz-match");
    const left = el("div", "col"), right = el("div", "col");
    let picked = null, done = 0;
    const colors = ["#ffd6a5", "#caffbf", "#9bf6ff", "#bdb2ff", "#ffc6ff", "#fdffb6"];
    q.pairs.forEach(([l], i) => {
      const b = el("button", "quiz-opt" + (isEmoji(l) ? " big" : ""), l);
      b.type = "button";
      b.dataset.i = i;
      b.onclick = () => { if (b.disabled) return; [...left.children].forEach((x) => x.classList.remove("picked")); picked = b; b.classList.add("picked"); };
      left.append(b);
    });
    shuffle(q.pairs.map((p, i) => [p[1], i])).forEach(([r, i]) => {
      const b = el("button", "quiz-opt" + (isEmoji(r) ? " big" : ""), r);
      b.type = "button";
      b.onclick = () => {
        if (!picked || b.disabled) return;
        if (+picked.dataset.i === i) {
          const c = colors[done % colors.length];
          [picked, b].forEach((x) => { x.disabled = true; x.classList.remove("picked"); x.classList.add("paired"); x.style.background = c; });
          picked = null;
          if (++done === q.pairs.length) finish(true);
        } else wrong(b);
      };
      right.append(b);
    });
    wrap.append(left, el("div", "quiz-match-mid", "↔"), right);
    body.append(wrap);
  }

  // ----- Sắp xếp: bấm lần lượt các thẻ theo đúng thứ tự -----
  else if (q.type === "order") {
    const answerRow = el("div", "quiz-order-answer"), pool = el("div", "quiz-order-pool");
    let items = shuffle(q.items.map((t, i) => ({ t, i })));
    if (items.every((x, k) => x.i === k) && items.length > 1) items = [...items.slice(1), items[0]];   // không để sẵn đúng thứ tự
    const chips = items.map(({ t }) => {
      const c = el("button", "quiz-chip", t);
      c.type = "button";
      c.onclick = () => { if (finished) return; (c.parentNode === pool ? answerRow : pool).append(c); checkBtn.disabled = pool.children.length > 0; };
      pool.append(c);
      return c;
    });
    const checkBtn = el("button", "quiz-opt quiz-check", "Kiểm tra");
    checkBtn.type = "button";
    checkBtn.disabled = true;
    checkBtn.onclick = () => {
      if (finished) return;
      const got = [...answerRow.children].map((c) => c.textContent);
      if (got.join("\u0001") === q.items.join("\u0001")) { tries++; answerRow.classList.add("right"); finish(true); }
      else {
        wrong(answerRow);
        if (tries >= 2) {
          answerRow.innerHTML = "";
          q.items.forEach((t) => answerRow.append(el("span", "quiz-chip right", t)));
          finish(false);
        } else {   // trả các thẻ về để làm lại
          chips.forEach((c) => pool.append(c));
          checkBtn.disabled = true;
        }
      }
    };
    body.append(el("div", "quiz-hint", "Bấm các thẻ theo đúng thứ tự (bấm lại để bỏ ra):"), answerRow, pool, checkBtn);
  }

  return { replay: () => say(q) };
}
