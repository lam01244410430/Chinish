(() => {
  "use strict";
  const bridge = window.Capacitor;
  const m = window.chinishMessages;
  if (!bridge || !bridge.nativePromise || !m) return;
  const site = "https://chinish.vercel.app";
  const app = document.querySelector("#app");
  const brandPath = "assets/brand/";
  const avatarKey = "chinish.avatar";
  const defaultAvatar = "ink";
  const tabNames = ["dictionary", "hsk", "games", "review", "more"];
  const levels = ["1", "2", "3", "4", "5", "6", "7-9"];
  let query = "";
  let level = "1";
  let showing = null;
  let generation = 0;
  let cards = null;
  let notice = "";
  let rating = null;
  let focusAvatarPicker = false;
  let avatar = defaultAvatar;
  try {
    const saved = localStorage.getItem(avatarKey);
    if (Object.prototype.hasOwnProperty.call(m.avatars, saved)) avatar = saved;
  } catch {}

  let update = null;
  let updateState = "";
  let version = "";

  function updateBanner() {
    const old = document.querySelector("#update");
    if (!update) {
      if (old) old.remove();
      return;
    }
    const banner = el("div", null, "update");
    banner.id = "update";
    banner.setAttribute("role", "status");
    const failed = updateState === "failed";
    banner.append(el("p", updateState === "loading" ? m.updateLoading
      : (failed ? m.updateFailed + " " : "") + m.updateReady(update.versionName, Math.round(update.size / 1e6))));
    if (updateState !== "loading") banner.append(button(m.updateInstall, () => {
      updateState = "loading";
      updateBanner();
      bridge.nativePromise("ChinishUpdate", "install", {}).then(() => { updateState = ""; }, () => { updateState = "failed"; }).then(updateBanner);
    }, "primary"));
    if (old) old.replaceWith(banner);
    else {
      const header = app.querySelector("header");
      if (header) header.after(banner);
    }
  }

  async function checkUpdate() {
    const result = await bridge.nativePromise("ChinishUpdate", "check", {});
    version = result.current;
    if (updateState !== "loading") {
      update = result.value;
      updateState = "";
      updateBanner();
    }
    return result;
  }

  async function data(method, options) {
    return (await bridge.nativePromise("ChinishDictionary", method, options || {})).value;
  }

  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (label, action, className) => {
    const node = el("button", label, className);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  };
  const han = (tag, text, className) => {
    const node = el(tag, text, "hanzi" + (className ? " " + className : ""));
    node.lang = "zh";
    return node;
  };
  function art(name, className) {
    const img = el("img", null, className);
    img.src = brandPath + name + ".svg";
    img.alt = "";
    return img;
  }

  function scene(pose, message, className) {
    const box = el("div", null, "brand-scene " + (className || ""));
    box.append(art(pose, "mascot"), el("p", message));
    return box;
  }

  function view() {
    const [tab, word] = location.hash.slice(1).split("/");
    return { tab: tabNames.includes(tab) ? tab : "dictionary", word };
  }

  const depth = () => (history.state && history.state.depth) || 0;
  let pending = null;

  // History is the dictionary, then at most one other tab, then opened words,
  // so Android Back closes words, returns to the dictionary, then leaves the app.
  function navigate(tab, id) {
    const hash = "#" + tab + (id ? "/" + id : "");
    if (location.hash === hash || (!id && !location.hash && tab === "dictionary")) return;
    const steps = depth();
    if (id || !steps) {
      history.pushState({ depth: steps + 1 }, "", hash);
    } else if (tab === "dictionary") {
      history.go(-steps);
      return;
    } else if (steps > 1) {
      pending = hash;
      history.go(1 - steps);
      return;
    } else {
      history.replaceState({ depth: 1 }, "", hash);
    }
    show();
  }

  function show() {
    showing = null;
    rating = null;
    render();
    window.scrollTo(0, 0);
  }

  const meanings = (word) => (word.vi.length ? word.vi : word.en).slice(0, 2).join(" · ");

  function wordButton(word, tab) {
    const entry = button(null, () => navigate(tab, word.id), "result");
    entry.append(han("strong", word.simplified), el("span", word.pinyin, "pinyin"), el("span", meanings(word), "muted"));
    return entry;
  }

  async function list(container, tab, start, token) {
    let page;
    try {
      page = tab === "hsk" ? await data("level", { level, offset: start })
        : await data("search", { query, offset: start });
    } catch {
      page = null;
    }
    if (token !== generation) return;
    if (!page || !page.words.length) {
      if (!start && !(page && container.querySelector(".panel"))) {
        container.append(page ? scene("empty", m.noResults, "empty")
          : el("p", m.loadError, "muted empty"));
      }
      return;
    }
    page.words.forEach((word) => container.append(wordButton(word, tab)));
    if (page.more) {
      const more = button(m.loadMore, () => {
        more.remove();
        list(container, tab, start + page.words.length, token);
      }, "wide");
      container.append(more);
    }
  }

  async function sentence(container, token) {
    let parts;
    try {
      parts = await data("segment", { text: query });
    } catch {
      return;
    }
    if (token !== generation || parts.length < 2 || !parts.some((part) => part.word)) return;
    const box = el("div", null, "panel");
    box.append(el("h3", m.sentence));
    const row = el("div", null, "segments");
    parts.forEach((part) => {
      if (!part.word) {
        row.append(han("span", part.text));
        return;
      }
      const item = button(null, () => navigate("dictionary", part.word.id), "segment");
      item.append(el("span", part.word.pinyin, "pinyin"), han("strong", part.text), el("span", meanings(part.word), "muted"));
      row.append(item);
    });
    box.append(row);
    const empty = container.querySelector(".empty");
    if (empty) empty.remove();
    container.prepend(box);
  }

  function dictionary(panel) {
    const label = el("label", m.search);
    label.htmlFor = "dictionary-search";
    const field = el("form", null, "field");
    const input = el("input");
    input.id = label.htmlFor;
    input.type = "search";
    input.enterKeyHint = "search";
    input.placeholder = m.placeholder;
    input.value = query;
    input.autocomplete = "off";
    input.autocapitalize = "none";
    input.spellcheck = false;
    input.maxLength = 100;
    const results = el("div");
    results.setAttribute("aria-live", "polite");
    let timer;
    let composing = false;
    let compositionSearch = null;
    function search() {
      clearTimeout(timer);
      const token = ++generation;
      results.textContent = "";
      if (!query.trim()) {
        results.append(scene("wave", m.searchHint));
        return;
      }
      list(results, "dictionary", 0, token);
      if (/[\u3400-\u9fff]/.test(query) && [...query.trim()].length > 1) sentence(results, token);
    }
    input.addEventListener("compositionstart", () => {
      composing = true;
      compositionSearch = null;
      clearTimeout(timer);
      generation++;
    });
    input.addEventListener("compositionend", () => {
      composing = false;
      query = input.value;
      if (query !== compositionSearch) search();
    });
    input.addEventListener("input", () => {
      if (composing) return;
      query = input.value;
      clearTimeout(timer);
      timer = setTimeout(search, 75);
    });
    function searchInput() {
      query = input.value;
      if (composing) compositionSearch = query;
      search();
    }
    function submitSearch(event) {
      event.preventDefault();
      searchInput();
      if (!composing) input.blur();
    }
    field.addEventListener("submit", submitSearch);
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.keyCode !== 13) return;
      if (composing || event.isComposing || event.keyCode === 229) {
        clearTimeout(timer);
        timer = setTimeout(searchInput, 0);
        return;
      }
      submitSearch(event);
    });
    const clear = button("×", () => {
      input.value = query = "";
      search();
      input.focus();
    }, "clear");
    clear.setAttribute("aria-label", m.clear);
    field.append(input, clear);
    panel.append(label, field, results);
    search();
  }

  function hsk(panel) {
    const row = el("div", null, "levels");
    levels.forEach((value) => {
      const select = button("HSK " + value, () => {
        level = value;
        render();
      });
      select.setAttribute("aria-pressed", String(level === value));
      row.append(select);
    });
    const results = el("div");
    panel.append(row, results);
    list(results, "hsk", 0, ++generation);
  }

  function play(text, onUnavailable) {
    const warning = el("p", null, "muted");
    warning.setAttribute("role", "status");
    const speak = button(m.play, async () => {
      warning.textContent = "";
      let status = "unavailable";
      try {
        status = (await bridge.nativePromise("ChinishSpeech", "speakLocal", { text })).status;
      } catch {}
      if (status === "unavailable") {
        warning.textContent = m.noVoice;
        if (onUnavailable) onUnavailable();
      }
    });
    return [speak, warning];
  }

  async function loadCards() {
    if (!cards) cards = await data("cards");
    return cards;
  }

  async function detail(panel, id, token) {
    panel.append(button("‹ " + m.back, () => history.back()));
    let w = null;
    let saved = [];
    try {
      [w, saved] = await Promise.all([data("detail", { id }), loadCards()]);
    } catch {}
    if (token !== generation) return;
    if (!w) {
      panel.append(el("p", m.loadError));
      return;
    }
    // One card like the web word page: sections are divided by rules, not gaps.
    const card = el("article", null, "word");
    const jumps = el("div", null, "jumps");
    const section = (title, count) => {
      const part = el("section");
      if (title) {
        const heading = el("h3", title);
        if (count) heading.append(el("span", String(count), "count"));
        part.append(heading);
        part.tabIndex = -1;
        jumps.append(button(title, () => {
          part.scrollIntoView();
          part.focus({ preventScroll: true });
        }));
      }
      card.append(part);
      return part;
    };
    const hero = section();
    const top = el("div", null, "hero");
    top.append(han("h2", w.simplified, "big"));
    if (w.level) top.append(el("span", "HSK " + (w.level === "7" ? "7-9" : w.level), "badge"));
    hero.append(top, el("p", w.pinyin, "pinyin lead"));
    if (w.hanviet) hero.append(el("p", "[" + w.hanviet.toLocaleUpperCase("vi") + "]", "hanviet"));
    if (w.traditional !== w.simplified) {
      const variant = el("p", m.traditional + ": ", "muted");
      variant.append(han("span", w.traditional));
      hero.append(variant);
    }
    const [speak, warning] = play(w.simplified);
    const status = el("p", null, "muted");
    status.setAttribute("role", "status");
    const keep = button("", async () => {
      const card = saved.find((c) => c.word.id === id);
      try {
        if (card) {
          await data("removeCard", { word: id });
          saved.splice(saved.indexOf(card), 1);
        } else {
          const fresh = { word: { id, simplified: w.simplified, pinyin: w.pinyin, vi: w.vi, en: w.en },
            ...window.chinishSrs.newCard(new Date()) };
          await data("putCard", { word: id, data: fresh });
          saved.push(JSON.parse(JSON.stringify(fresh)));
        }
        status.textContent = "";
      } catch {
        status.textContent = m.storageError;
      }
      mark();
    });
    function mark() {
      const on = saved.some((c) => c.word.id === id);
      keep.textContent = on ? m.saved : m.save;
      keep.setAttribute("aria-pressed", String(on));
    }
    mark();
    const summary = [w.simplified, w.pinyin, meanings(w)].filter(Boolean).join(" — ");
    const actions = el("div", null, "actions");
    actions.append(speak, keep, button(m.copy, async () => {
      try {
        await data("copy", { text: summary });
        status.textContent = m.copied;
      } catch {}
    }), button(m.share, () => data("share", { text: summary }).catch(() => {})));
    hero.append(actions, warning, status);
    const shortcuts = el("section");
    shortcuts.append(jumps);
    card.append(shortcuts);
    const senses = (title, items, empty) => {
      if (!items.length && !empty) return;
      const part = section(title, items.length);
      if (!items.length) part.append(el("p", empty, "muted"));
      else if (items.length === 1) part.append(el("p", items[0]));
      else {
        const rows = el("ol");
        items.forEach((item) => rows.append(el("li", item)));
        part.append(rows);
      }
      return part;
    };
    const vi = senses(m.vietnamese, w.vi, m.noVietnamese);
    if (w.pos.length) {
      const tags = el("p", null, "tags");
      w.pos.forEach((pos) => tags.append(el("span", pos, "badge")));
      vi.insertBefore(tags, vi.children[1]);
    }
    senses(m.english, w.en);
    if (w.examples.length) {
      const part = section(m.examples, w.examples.length);
      w.examples.forEach((example) => {
        const row = el("div", null, "example");
        row.append(han("p", example.zh));
        if (example.pinyin) row.append(el("p", example.pinyin, "pinyin"));
        if (example.vi) row.append(el("p", example.vi));
        if (example.en) row.append(el("p", example.en, "muted"));
        if (example.reference) row.append(el("small", example.reference, "muted"));
        part.append(row);
      });
    }
    if (jumps.children.length < 2) shortcuts.remove();
    panel.append(card);
    section().append(link(m.contribute, "/dictionary/" + encodeURIComponent(id)));
  }

  function link(label, path) {
    const anchor = el("a", label, "link");
    anchor.href = site + path;
    return anchor;
  }

  async function review(panel, token) {
    let all;
    try {
      all = await loadCards();
    } catch {
      panel.append(el("p", m.storageError));
      return;
    }
    if (token !== generation) return;
    if (notice) panel.append(el("p", notice, "muted"));
    if (!all.length) {
      panel.append(scene("empty", m.reviewEmpty), el("p", m.guest, "muted"));
      return;
    }
    const due = all.filter((c) => Date.parse(c.due) <= Date.now()).sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    panel.append(el("p", m.reviewCount(due.length, all.length), "muted"));
    const card = due[0];
    if (rating !== null) {
      const feedback = scene(!card ? "celebrate" : rating < 2 ? "thinking" : "happy",
        !card ? m.reviewComplete : m.reviewFeedback[rating], "brand-feedback");
      feedback.setAttribute("role", "status");
      panel.append(feedback);
    }
    if (!card) {
      if (rating === null) panel.append(scene("empty", m.noDue));
      panel.append(el("p", m.guest, "muted"));
      return;
    }
    panel.append(han("h2", card.word.simplified, "big"));
    if (showing !== card.word.id) {
      panel.append(button(m.showAnswer, () => {
        rating = null;
        showing = card.word.id;
        render();
      }, "primary wide"));
      return;
    }
    panel.append(el("p", card.word.pinyin, "pinyin lead"), el("p", meanings(card.word)), ...play(card.word.simplified));
    const controls = el("div", null, "ratings");
    m.ratings.forEach((label, index) => controls.append(button(label, async () => {
      const now = new Date(Math.max(Date.now(), (Date.parse(card.lastReview) || 0) + 1));
      const next = JSON.parse(JSON.stringify({ word: card.word, ...window.chinishSrs.rate({ ...card, due: new Date(card.due),
        lastReview: card.lastReview ? new Date(card.lastReview) : null }, index + 1, now) }));
      try {
        await data("putCard", { word: card.word.id, data: next });
        Object.assign(card, next);
        showing = null;
        rating = index;
        notice = "";
      } catch {
        notice = m.storageError;
      }
      render();
    }, index === 2 ? "primary" : null)));
    panel.append(controls);
  }

  function updateAvatarButton(target) {
    target.setAttribute("aria-label", m.currentAvatar(m.avatars[avatar]));
    target.firstChild.src = brandPath + "avatar-" + avatar + ".svg";
  }

  function avatarPicker(avatarButton) {
    const section = el("section", null, "panel avatar-picker");
    const title = el("h2", m.avatarPicker);
    title.id = "avatar-picker";
    title.tabIndex = -1;
    section.setAttribute("aria-labelledby", title.id);
    const options = el("div", null, "avatar-options");
    const error = el("p", null, "muted");
    error.setAttribute("role", "status");
    Object.keys(m.avatars).forEach((id) => {
      const option = button(null, () => {
        try {
          localStorage.setItem(avatarKey, id);
        } catch {
          error.textContent = m.avatarError;
          return;
        }
        error.textContent = "";
        avatar = id;
        const previous = options.querySelector('[aria-pressed="true"]');
        if (previous) previous.setAttribute("aria-pressed", "false");
        option.setAttribute("aria-pressed", "true");
        updateAvatarButton(avatarButton);
      }, "avatar-option");
      option.setAttribute("aria-pressed", String(avatar === id));
      option.append(art("avatar-" + id, "avatar-image"), el("span", m.avatars[id]));
      options.append(option);
    });
    section.append(title, el("p", m.avatarHint, "muted"), options, error);
    return section;
  }

  function more(panel, avatarButton) {
    panel.append(avatarPicker(avatarButton));
    panel.append(el("h2", m.online));
    m.links.forEach(([label, path]) => panel.append(link(label, path)));
    const about = el("div", null, "about");
    const current = el("p", version ? m.version(version) : "", "muted");
    const status = el("p", null, "muted");
    status.setAttribute("role", "status");
    const check = button(m.updateCheck, () => {
      check.disabled = true;
      status.textContent = m.updateChecking;
      checkUpdate().then((result) => {
        current.textContent = m.version(result.current);
        status.textContent = result.value ? "" : m.updateNone;
      }, () => { status.textContent = m.updateOffline; }).then(() => { check.disabled = false; });
    });
    about.append(current, check, status);
    panel.append(about);
    const attribution = el("div", null, "muted small");
    attribution.append(el("h3", m.attribution), el("p", m.sources));
    panel.append(attribution);
    data("pack").then((pack) => attribution.append(el("p", m.pack(pack))), () => {});
  }

  function render() {
    const { tab, word } = view();
    const token = ++generation;
    const header = el("header");
    const heading = el("h1");
    const avatarButton = button(null, () => {
      const picker = document.querySelector("#avatar-picker");
      if (picker) picker.focus();
      else {
        focusAvatarPicker = true;
        navigate("more");
      }
    }, "avatar-button");
    avatarButton.append(art("avatar-" + avatar, "avatar-image"));
    updateAvatarButton(avatarButton);
    heading.append(art("launcher", "logo"), document.createTextNode(m.title));
    header.append(heading, avatarButton);
    const nav = el("nav");
    tabNames.forEach((name) => {
      const item = button(m[name], () => navigate(name));
      if (tab === name) item.setAttribute("aria-current", "page");
      nav.append(item);
    });
    const panel = el("section");
    app.textContent = "";
    app.append(header, panel, nav);
    updateBanner();
    if (tab === "games") window.chinishGames.render(panel, { el, button, han, data, play, levels, m: m.game });
    else if (word) detail(panel, word, token);
    else if (tab === "hsk") hsk(panel);
    else if (tab === "review") review(panel, token);
    else if (tab === "more") {
      more(panel, avatarButton);
      if (focusAvatarPicker) {
        focusAvatarPicker = false;
        panel.querySelector("#avatar-picker").focus();
      }
    }
    else dictionary(panel);
  }

  addEventListener("popstate", () => {
    if (pending) history.replaceState({ depth: 1 }, "", pending);
    pending = null;
    show();
  });
  render();
  checkUpdate().catch(() => {});
})();
