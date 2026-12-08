(() => {
  "use strict";
  const lessonSize = 5;
  const deckSize = 12;

  function lessonOptions(word, words, meanings) {
    const answer = meanings(word);
    const distractors = [...new Set(words.map(meanings).filter((value) => value && value !== answer))].slice(0, 3);
    const options = [answer, ...distractors];
    for (let index = options.length - 1; index > 0; index--) {
      const to = Math.floor(Math.random() * (index + 1));
      [options[index], options[to]] = [options[to], options[index]];
    }
    return options;
  }

  function render(panel, ui, mode, initialLevel) {
    const { m, el, button, data, home, levelButtons, meanings } = ui;
    const learning = mode === "learn";
    const body = el("div");
    const choices = el("div");
    let request = 0;
    function select(level) {
      let lesson = home.get("lesson." + level, 1);
      choices.textContent = "";
      choices.append(levelButtons(select, level));
      const token = ++request;
      body.textContent = m.studyLoading;
      const offset = learning ? (lesson - 1) * lessonSize : 0;
      const load = learning ? data("level", { level, offset, defined: true }).then((page) => page.words)
        : data("practice", { level });
      load.then((words) => {
        if (!body.isConnected || token !== request) return;
        const usable = words.filter((word) => meanings(word));
        if (!usable.length) {
          body.textContent = m.studyEmpty;
          return;
        }
        if (learning) lessonView(body, ui, usable, lesson, () => {
          home.set("lesson." + level, ++lesson);
          body.textContent = "";
          body.append(el("h3", m.lessonDone), button(m.continue, () => select(level), "primary wide"));
        });
        else flashcards(body, ui, usable.slice(0, deckSize), () => select(level));
      }, () => {
        if (body.isConnected && token === request) body.textContent = m.loadError;
      });
    }
    panel.append(el("h2", learning ? m.learn : m.flashcards), el("p", m.studyChoice, "muted"), choices, body);
    select(initialLevel);
  }

  function flashcards(body, ui, words, restart) {
    const { m, el, button, han, play, meanings } = ui;
    const queue = words.slice();
    function show() {
      body.textContent = "";
      if (!queue.length) {
        body.append(el("h3", m.finished), button(m.again, restart, "primary wide"));
        return;
      }
      const word = queue[0];
      const scene = button(null, () => toggle(), "flash-scene study-enter");
      const turn = el("span", null, "flash-turn");
      const front = el("span", null, "flash-face");
      const back = el("span", null, "flash-face flash-back");
      front.append(han("strong", word.simplified, "big"), el("small", m.flip));
      back.append(el("strong", word.pinyin), el("span", meanings(word)));
      turn.append(front, back);
      scene.append(turn);
      const controls = el("div", null, "ratings");
      const again = button(m.again, () => next(false));
      const done = button(m.gotIt, () => next(true), "primary");
      let flipped = false;
      let start = null;
      let discardClick = false;
      function update() {
        scene.classList.toggle("flipped", flipped);
        scene.setAttribute("aria-pressed", String(flipped));
        front.setAttribute("aria-hidden", String(flipped));
        back.setAttribute("aria-hidden", String(!flipped));
        again.disabled = done.disabled = !flipped;
      }
      function toggle() {
        if (discardClick) { discardClick = false; return; }
        flipped = !flipped;
        update();
      }
      function next(known) {
        if (!flipped || !scene.isConnected) return;
        const current = queue.shift();
        if (!known) queue.push(current);
        show();
      }
      scene.addEventListener("pointerdown", (event) => {
        discardClick = false;
        start = event.clientX;
        scene.setPointerCapture(event.pointerId);
      });
      scene.addEventListener("pointerup", (event) => {
        if (flipped && start !== null && Math.abs(event.clientX - start) >= 42) {
          discardClick = true;
          next(event.clientX > start);
        }
        start = null;
      });
      scene.addEventListener("pointercancel", () => { start = null; });
      update();
      controls.append(again, done);
      body.append(el("p", (words.length - queue.length + 1) + " / " + words.length, "muted"), scene, controls, ...play(word.simplified));
    }
    show();
  }

  function lessonView(body, ui, words, lesson, complete) {
    const { m, el, button, han, play, meanings } = ui;
    const targets = words.slice(0, lessonSize);
    let index = 0;
    let quiz = false;
    function show() {
      body.textContent = "";
      const word = targets[index];
      const heading = el("h3", m.lesson(lesson));
      const progress = el("progress");
      progress.max = targets.length * 2;
      progress.value = quiz ? targets.length + index + 1 : index + 1;
      progress.setAttribute("aria-label", m.lesson(lesson));
      const card = el("div", null, "panel study-enter");
      const speak = play(word.simplified);
      card.append(han("p", word.simplified, "big"), el("p", word.pinyin, "pinyin lead"), ...speak);
      body.append(heading, progress, card);
      if (!quiz) {
        card.append(el("p", meanings(word)));
        body.append(button(m.continue, () => {
          if (++index === targets.length) { index = 0; quiz = true; }
          show();
        }, "primary wide"));
        return;
      }
      const options = el("div", null, "study-options");
      const feedback = el("p", null, "muted");
      feedback.setAttribute("role", "status");
      let checked = false;
      lessonOptions(word, words, meanings).forEach((value) => options.append(button(value, () => {
        if (checked) return;
        if (value !== meanings(word)) { feedback.textContent = m.tryAgain; return; }
        checked = true;
        feedback.textContent = m.right;
        body.append(button(m.continue, () => {
          if (++index === targets.length) complete();
          else show();
        }, "primary wide"));
      })));
      body.append(el("h3", m.chooseMeaning), options, feedback);
    }
    show();
  }

  window.chinishStudy = { render, lessonOptions };
})();
