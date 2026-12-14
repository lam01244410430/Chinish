(() => {
  "use strict";
  const { generateExercises, isCorrect } = window.chinishExercises;
  const roundSize = 10;
  let selectedLevel = "1";

  function createRound(entries, rng, locale = "vi") {
    const words = [];
    for (const entry of entries) {
      const sources = locale === "en" ? [...(entry.en || []), ...entry.vi] : entry.vi;
      const meaningVi = sources.map((value) => value.split(";")[0].trim()).find(Boolean);
      const { id, simplified, pinyin } = entry;
      if (!meaningVi || !pinyin.trim() || words.some((w) =>
        w.id === id || w.simplified === simplified || w.pinyin === pinyin || w.meaningVi === meaningVi)) continue;
      words.push({ id, simplified, pinyin, meaningVi, meaningEn: null });
    }
    if (words.length < roundSize) return null;
    const study = words.slice(0, roundSize);
    const { exercises, keys } = generateExercises(study, words, rng);
    const queue = exercises.map((exercise, i) => ({ exercise, key: keys[i] }));
    const total = queue.length;
    let position = 0;
    let correct = 0;
    let combo = 0;
    let bestCombo = 0;
    let feedback = null;
    return {
      study,
      current: () => queue[position],
      progress: () => ({ position, total, retry: position >= total, combo }),
      score: () => ({ correct, total, bestCombo, stars: correct === total ? 3 : correct / total >= 0.9 ? 2 : correct / total >= 0.8 ? 1 : 0 }),
      check(answer) {
        if (feedback !== null || !queue[position]) return feedback;
        feedback = isCorrect(queue[position].key, answer);
        if (!feedback) queue.push(queue[position]);
        if (position < total) {
          if (feedback) {
            correct++;
            combo++;
            bestCombo = Math.max(combo, bestCombo);
          } else {
            combo = 0;
          }
        }
        return feedback;
      },
      next() {
        if (feedback === null) return;
        position++;
        feedback = null;
      },
    };
  }

  function render(panel, { el, button, han, data, play, levels, locale, m }) {
    function screen(title, focus) {
      const heading = el("h2", title);
      heading.tabIndex = -1;
      panel.textContent = "";
      panel.append(heading);
      if (focus) heading.focus();
    }

    function menu(focus) {
      screen(m.title, focus);
      const row = el("div", null, "levels game-levels");
      levels.forEach((level) => {
        const select = button("HSK " + level, () => {
          selectedLevel = level;
          Array.from(row.children).forEach((item) => item.setAttribute("aria-pressed", String(item === select)));
        });
        select.setAttribute("aria-pressed", String(selectedLevel === level));
        row.append(select);
      });
      panel.append(el("p", m.intro, "muted"), row, button(m.start, start, "primary wide"));
    }

    async function start() {
      screen("HSK " + selectedLevel, false);
      const status = el("p", m.loading);
      status.setAttribute("role", "status");
      panel.append(status);
      let round;
      try {
        round = createRound(await data("practice", { level: selectedLevel }), Math.random, locale);
      } catch {
        status.textContent = m.loadError;
        panel.append(button(m.chooseLevel, () => menu(true), "wide"));
        return;
      }
      if (!panel.isConnected) return;
      if (!round) {
        status.textContent = m.unavailable;
        panel.append(button(m.chooseLevel, () => menu(true), "wide"));
        return;
      }
      study(round, 0);
    }

    function study(round, index) {
      screen(m.study(index + 1, round.study.length), true);
      const word = round.study[index];
      const card = el("div", null, "panel game-prompt");
      card.append(han("p", word.simplified, "big"), el("p", word.pinyin, "pinyin lead"), el("p", word.meaningVi), ...play(word.simplified));
      panel.append(card);
      if (index + 1 < round.study.length) panel.append(button(m.nextWord, () => study(round, index + 1), "wide"));
      panel.append(button(m.skipStudy, () => question(round), "primary wide game-next"));
    }

    function question(round) {
      const current = round.current();
      if (!current) {
        const { correct, total, bestCombo, stars } = round.score();
        screen(m.result, true);
        const card = el("div", null, "panel game-prompt");
        const badge = el("p", "★".repeat(stars).padEnd(3, "☆"), "game-stars");
        badge.setAttribute("role", "img");
        badge.setAttribute("aria-label", m.stars(stars));
        card.append(badge, el("p", m.score(correct, total)), el("p", m.bestCombo(bestCombo), "muted"));
        panel.append(card, button(m.replay, start, "primary wide"), button(m.chooseLevel, () => menu(true), "wide game-next"));
        return;
      }
      const { exercise, key } = current;
      const { position, total, retry, combo } = round.progress();
      screen(m.questions[exercise.type], true);
      panel.append(el("p", "HSK " + selectedLevel + " · " + (retry ? m.retry : m.progress(position + 1, total)), "muted"));
      if (!retry && combo > 1) panel.append(el("p", m.combo(combo), "pinyin"));
      const controls = el("div");
      const check = button(m.check, verify, "primary wide game-next");
      check.disabled = true;
      const items = [];
      let choice = null;
      let selected = null;
      const pairs = Object.create(null);
      const matching = exercise.type === "matching";
      const arranging = exercise.type === "arrange_chars";
      const arrangement = [];
      const label = (item) => item.label.vi || item.label.zh;
      const answerText = () => arranging ? key.correct : matching
        ? exercise.left.map((item) => label(item) + " — " + label(exercise.right.find((option) => option.id === key.pairs[item.id]))).join(" · ")
        : label(exercise.options.find((option) => option.id === key.correct));

      function verify() {
        if (check.disabled) return;
        const answer = arranging
          ? arrangement.map((id) => exercise.tokens.find((token) => token.id === id).text).join("")
          : matching ? pairs : choice;
        const correct = round.check(answer);
        items.forEach(({ node, id }) => {
          node.disabled = true;
          if (!matching && !arranging && id === key.correct) node.classList.add("game-correct");
        });
        check.remove();
        const status = el("div", null, "panel game-feedback " + (correct ? "game-right" : "game-wrong"));
        status.setAttribute("role", "status");
        status.append(el("strong", correct ? m.correct : m.wrong));
        if (!correct) status.append(el("p", m.answer(answerText())));
        const next = button(m.next, () => { round.next(); question(round); }, "primary wide");
        panel.append(status, next);
        next.focus();
        next.scrollIntoView({ block: "center" });
      }

      function option(item, action, chinese) {
        const node = button(label(item), action, chinese ? "hanzi" : null);
        if (chinese) node.lang = "zh";
        node.setAttribute("aria-pressed", "false");
        items.push({ node, id: item.id });
        return node;
      }

      if (arranging) {
        const card = el("div", null, "panel game-prompt");
        card.append(el("p", label({ label: exercise.prompt.meaning }), "lead"), el("p", exercise.prompt.pinyin, "pinyin"));
        panel.append(card);
        controls.className = "game-options";
        const selectedBox = el("div", null, "game-options game-arrange-selected");
        const bank = el("div", null, "game-options game-arrange-bank");
        controls.append(selectedBox, bank);
        function updateArrange() {
          items.length = 0;
          selectedBox.textContent = "";
          bank.textContent = "";
          arrangement.forEach((id, index) => {
            const token = exercise.tokens.find((item) => item.id === id);
            const node = button(token.text, () => {
              arrangement.splice(index, 1);
              updateArrange();
            }, "hanzi game-token game-paired");
            node.lang = "zh";
            items.push({ node, id });
            selectedBox.append(node);
          });
          exercise.tokens.filter((token) => !arrangement.includes(token.id)).forEach((token) => {
            const node = button(token.text, () => {
              arrangement.push(token.id);
              updateArrange();
            }, "hanzi game-token");
            node.lang = "zh";
            items.push({ node, id: token.id });
            bank.append(node);
          });
          check.disabled = arrangement.length !== exercise.tokens.length;
        }
        updateArrange();
      } else if (matching) {
        panel.append(el("p", m.matching, "muted"));
        controls.className = "game-pairs";
        const left = el("div", null, "game-options");
        const right = el("div", null, "game-options");
        const leftOptions = exercise.left.map((item) => {
          const node = option(item, () => {
            selected = selected === item.id ? null : item.id;
            updatePairs();
          }, true);
          left.append(node);
          return node;
        });
        const rightOptions = exercise.right.map((item) => {
          const node = option(item, () => {
            for (const id of Object.keys(pairs)) {
              if (pairs[id] === item.id) delete pairs[id];
            }
            pairs[selected] = item.id;
            selected = null;
            updatePairs();
            const nextIndex = exercise.left.findIndex((word) => !pairs[word.id]);
            (nextIndex < 0 ? check : leftOptions[nextIndex]).focus();
          }, false);
          right.append(node);
          return node;
        });
        function updatePairs() {
          exercise.left.forEach((item, index) => {
            const node = leftOptions[index];
            node.textContent = m.pair(index + 1, label(item));
            node.setAttribute("aria-pressed", String(item.id === selected));
            node.classList.toggle("game-paired", Boolean(pairs[item.id]));
          });
          exercise.right.forEach((item, index) => {
            const from = exercise.left.findIndex((word) => pairs[word.id] === item.id);
            const node = rightOptions[index];
            node.textContent = from < 0 ? label(item) : m.pair(from + 1, label(item));
            node.disabled = selected === null;
            node.classList.toggle("game-paired", from >= 0);
          });
          check.disabled = Object.keys(pairs).length !== exercise.left.length;
        }
        updatePairs();
        controls.append(left, right);
      } else {
        const card = el("div", null, "panel game-prompt");
        const { prompt } = exercise;
        if (prompt.audioText) {
          const pinyin = el("p", m.listenFallback + " " + prompt.pinyin, "pinyin lead");
          pinyin.hidden = true;
          card.append(...play(prompt.audioText, () => { pinyin.hidden = false; }), pinyin);
        } else {
          if (prompt.hanzi) card.append(han("p", prompt.hanzi, "big"));
          if (prompt.translation) card.append(el("p", label({ label: prompt.translation }), "lead"));
          if (prompt.pinyin) card.append(el("p", prompt.pinyin, "pinyin lead"));
        }
        panel.append(card);
        controls.className = "game-options";
        exercise.options.forEach((item) => {
          controls.append(option(item, () => {
            choice = item.id;
            items.forEach(({ node, id }) => node.setAttribute("aria-pressed", String(id === choice)));
            check.disabled = false;
          }, exercise.type === "pinyin_to_hanzi" || exercise.type === "listening"));
        });
      }
      panel.append(controls, check);
    }

    menu(false);
  }

  window.chinishGames = { createRound, render };
})();
