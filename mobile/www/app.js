(() => {
  "use strict";
  const bridge = window.Capacitor;
  const home = window.chinishHome;
  let locale = home.get("language", "vi") === "en" ? "en" : "vi";
  let m = locale === "en" ? window.chinishEn : window.chinishVi;
  if (!bridge || !bridge.nativePromise || !m) return;
  const site = "https://chinish.vercel.app";
  const app = document.querySelector("#app");
  const brandPath = "assets/brand/";
  const avatarKey = "chinish.avatar";
  const defaultAvatar = "ink";
  const tabNames = ["dictionary", "hsk", "games", "review", "more"];
  const routes = [...tabNames, "search", "history", "learn", "flashcards", "me"];
  const levels = ["1", "2", "3", "4", "5", "6", "7-9"];
  let query = "";
  let level = "1";
  let showing = null;
  let generation = 0;
  let cards = null;
  let notice = "";
  let rating = null;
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
      const panel = app.querySelector("section");
      if (panel) panel.before(banner);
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
  let celebration = 0;
  let searchFocus = false;
  let searchSubmitted = false;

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

  function decorateButton(node, name, label) {
    node.classList.add("icon-button", "icon-" + name);
    node.textContent = "";
    node.append(home.icon(name));
    node.title = label;
    node.setAttribute("aria-label", label);
    return node;
  }

  const iconButton = (name, label, action) => decorateButton(button(null, action), name, label);

  function view() {
    const [tab, word] = location.hash.slice(1).split("/");
    return { tab: routes.includes(tab) ? tab : "dictionary", word };
  }

  const depth = () => (history.state && history.state.depth) || 0;
  let pending = null;

  // History is the dictionary, then at most one other tab, then opened words,
  // so Android Back closes words, returns to the dictionary, then leaves the app.
  function navigate(tab, id, detailQuery) {
    const hash = "#" + tab + (id ? "/" + id : "");
    if (location.hash === hash || (!id && !location.hash && tab === "dictionary")) return;
    const steps = depth();
    if (id || !steps) {
      history.pushState({ depth: steps + 1, detailQuery }, "", hash);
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

  const posLabels = {
    en: {
    verb: "Verb", noun: "Noun", adjective: "Adjective", adverb: "Adverb", idiom: "Idiom",
    proverb: "Proverb", pronoun: "Pronoun", preposition: "Preposition", conjunction: "Conjunction",
    interjection: "Interjection", particle: "Particle", onomatopoeia: "Onomatopoeia",
    prefix: "Prefix", suffix: "Suffix", "measure word": "Measure word", classifier: "Classifier",
    numeral: "Numeral", "proper noun": "Noun", transliteration: "Transliteration",
    },
    vi: {
    verb: "Động từ", noun: "Danh từ", adjective: "Tính từ", adverb: "Phó từ", idiom: "Thành ngữ",
    proverb: "Tục ngữ", pronoun: "Đại từ", preposition: "Giới từ", conjunction: "Liên từ",
    interjection: "Thán từ", particle: "Trợ từ", onomatopoeia: "Từ tượng thanh",
    prefix: "Tiền tố", suffix: "Hậu tố", "measure word": "Lượng từ", classifier: "Lượng từ",
    numeral: "Số từ", "proper noun": "Danh từ", transliteration: "Phiên âm",
    },
  };
  const posLabel = (pos) => posLabels[locale][String(pos).trim().toLowerCase()] || pos;

  const meanings = (word) => {
    const preferred = locale === "en" ? word.en : word.vi;
    return (preferred.length ? preferred : locale === "en" ? word.vi : word.en).slice(0, 2).join(" · ");
  };

  function remember(word) {
    const count = home.lookup(word, new Date());
    if (count) {
      celebration = count;
      home.notifyMilestone(count, m);
    }
  }

  function wordButton(word, tab, detailQuery = word.simplified) {
    const entry = button(null, () => {
      if (tab === "search") remember(word);
      navigate(tab, word.id, detailQuery);
    }, "result");
    entry.append(han("strong", word.simplified), el("span", word.pinyin, "pinyin"), el("span", meanings(word), "muted"));
    return entry;
  }

  async function list(container, tab, start, token, commit) {
    const searchQuery = tab === "search" ? query : undefined;
    let page;
    try {
      page = tab === "hsk" ? await data("level", { level, offset: start })
        : await data("search", { query: searchQuery, offset: start });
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
    if (commit) remember(null);
    page.words.forEach((word) => container.append(wordButton(word, tab, searchQuery)));
    if (page.more) {
      const more = button(m.loadMore, () => {
        more.remove();
        list(container, tab, start + page.words.length, token);
      }, "wide");
      container.append(more);
    }
  }

  async function sentence(container, token, commit) {
    const searchQuery = query;
    let parts;
    try {
      parts = await data("segment", { text: searchQuery });
    } catch {
      return;
    }
    if (token !== generation || parts.length < 2 || !parts.some((part) => part.word)) return;
    if (commit) remember(null);
    const box = el("div", null, "panel");
    box.append(el("h3", m.sentence));
    const row = el("div", null, "segments");
    parts.forEach((part) => {
      if (!part.word) {
        row.append(han("span", part.text));
        return;
      }
      const item = button(null, () => {
        remember(part.word);
        navigate("search", part.word.id, searchQuery);
      }, "segment");
      item.append(el("span", part.word.pinyin, "pinyin"), han("strong", part.text), el("span", meanings(part.word), "muted"));
      row.append(item);
    });
    box.append(row);
    const empty = container.querySelector(".empty");
    if (empty) empty.remove();
    container.prepend(box);
  }

  function searchBar(panel, tab, word) {
    const browsing = tab === "dictionary" && !word;
    const field = el("div", null, "search-bar");
    const input = el("input");
    input.id = "dictionary-search";
    input.type = "search";
    input.setAttribute("aria-label", m.search);
    input.enterKeyHint = "search";
    input.placeholder = m.placeholder;
    input.value = word ? (history.state && history.state.detailQuery) || "" : browsing ? "" : query;
    input.autocomplete = "off";
    input.autocapitalize = "none";
    input.spellcheck = false;
    input.maxLength = 100;
    const results = el("div");
    results.setAttribute("aria-live", "polite");
    const discovery = el("div", null, "search-discovery");
    for (const area of [results, discovery]) {
      area.addEventListener("mousedown", (event) => {
        if (document.activeElement === input && event.target.closest("button")) event.preventDefault();
      });
    }
    const status = el("p", null, "search-status muted");
    status.setAttribute("role", "status");
    status.hidden = true;
    let timer;
    let composing = false;
    let speechPending = false;
    function activate(focus) {
      if (browsing || word) {
        if (word && tab === "search" && depth() > 1) {
          searchFocus = focus;
          history.back();
          return true;
        }
        navigate("search");
        const next = document.querySelector("#dictionary-search");
        if (focus && next) next.focus();
        return true;
      }
      return false;
    }
    function setQuery(value, focus) {
      query = value;
      if (browsing || word) searchSubmitted = !focus;
      if (activate(focus)) return;
      input.value = value;
      if (focus) input.focus();
      search(!focus);
    }
    function search(commit) {
      clearTimeout(timer);
      if (!field.isConnected) return;
      const token = ++generation;
      results.textContent = "";
      discovery.hidden = Boolean(query.trim());
      if (!query.trim()) return;
      list(results, "search", 0, token, commit);
      if (/[\u3400-\u9fff]/.test(query) && [...query.trim()].length > 1) sentence(results, token, commit);
    }
    input.addEventListener("focus", () => {
      if (browsing) query = "";
      if (word) query = input.value;
      if (!activate(true)) discovery.hidden = false;
    });
    input.addEventListener("compositionstart", () => {
      composing = true;
      clearTimeout(timer);
      generation++;
    });
    input.addEventListener("compositionend", () => {
      composing = false;
      query = input.value;
      search();
    });
    input.addEventListener("input", () => {
      if (composing && /[\u3400-\u9fff]/.test(input.value)) return;
      query = input.value;
      generation++;
      clearTimeout(timer);
      timer = setTimeout(search, 75);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || composing || event.isComposing) return;
      submit();
    });
    input.addEventListener("search", submit);
    function submit() {
      if (browsing || word || !field.isConnected) return;
      query = input.value;
      input.blur();
      search(true);
    }
    if (!browsing) field.append(iconButton("back", m.back, () => depth() ? history.back() : navigate("dictionary")));
    field.append(home.icon("search"), input, iconButton("clear", m.clear, () => setQuery("", true)));
    const tools = el("div", null, "search-tools");
    tools.append(iconButton("mic", m.speakSearch, async () => {
      if (speechPending) return;
      speechPending = true;
      status.hidden = false;
      status.textContent = m.listening;
      try {
        const result = await bridge.nativePromise("ChinishRecognition", "listen", {});
        if (field.isConnected && result.text) {
          status.hidden = true;
          setQuery(result.text.slice(0, 100));
        }
      } catch {
        status.textContent = m.speechError;
      } finally {
        speechPending = false;
      }
    }), iconButton("pen", m.handwriting, () => {
      window.chinishHandwriting.open(panel, { m, el, button, han }, setQuery);
    }));
    const block = el("div", null, "search-block");
    block.append(field, tools);
    panel.append(block, status);
    if (browsing || word) return;
    const recent = el("section", null, "discovery-section");
    recent.append(el("h2", m.recent));
    const recentRows = el("div");
    let expanded = false;
    const toggleRecent = button(m.showMore, () => {
      expanded = !expanded;
      renderRecent();
    }, "recent-toggle");
    function renderRecent(focusIndex) {
      const entries = home.recent(home.get("history", []), 100);
      toggleRecent.hidden = entries.length <= 3;
      toggleRecent.textContent = expanded ? m.showLess : m.showMore;
      toggleRecent.setAttribute("aria-expanded", String(expanded));
      recentRows.textContent = "";
      if (!entries.length) recentRows.append(el("p", m.noHistory, "muted"));
      (expanded ? entries : entries.slice(0, 3)).forEach(({ word: entry }, index) => {
        const row = el("div", null, "recent-row");
        const open = button(null, () => {
          remember(entry);
          navigate("search", entry.id, entry.simplified);
        }, "recent-word");
        open.append(home.icon("search"), han("span", entry.simplified));
        const remove = iconButton("clear", m.removeRecent(entry.simplified), () => {
          const restoreFocus = document.activeElement === remove;
          home.dismissRecent(entry.id);
          renderRecent(restoreFocus ? index : undefined);
        });
        row.append(open, remove);
        recentRows.append(row);
      });
      if (focusIndex !== undefined) {
        const controls = recentRows.querySelectorAll(".icon-clear");
        (controls[Math.min(focusIndex, controls.length - 1)] || input).focus();
      }
    }
    renderRecent();
    recent.append(recentRows, toggleRecent);
    const hot = el("section", null, "discovery-section");
    const ranked = el("ol", null, "hot-list");
    const popular = home.hotWords(home.get("history", []));
    popular.forEach(({ text, count }) => {
      const item = el("li");
      const open = button(null, () => setQuery(text), "hot-word");
      open.append(han("span", text));
      if (count) open.append(el("small", String(count), "muted"));
      item.append(open);
      ranked.append(item);
    });
    hot.append(el("h2", m.hotWords), el("p", popular[0].count ? m.hotLocal : m.hotOffline, "muted"), ranked);
    const groups = el("section", null, "discovery-section");
    groups.append(el("h2", m.hskVocabulary), levelButtons((value) => {
      level = value;
      navigate("hsk");
    }));
    discovery.append(recent, hot, groups);
    panel.append(results, discovery);
    const submitted = searchSubmitted;
    searchSubmitted = false;
    search(submitted);
  }

  function levelButtons(selectLevel, selected) {
    const row = el("div", null, "levels");
    levels.forEach((value) => {
      const select = button("HSK " + value, () => selectLevel(value));
      if (selected) select.setAttribute("aria-pressed", String(selected === value));
      row.append(select);
    });
    return row;
  }

  function hsk(panel) {
    const results = el("div");
    panel.append(el("h2", m.vocabulary), button(m.flashcards, () => navigate("flashcards"), "primary wide"), levelButtons((value) => {
      level = value;
      render();
    }, level), results);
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

  let toastTimer;
  function showToast(text, error = false) {
    const previous = document.querySelector(".save-toast");
    if (previous) previous.remove();
    const toast = el("p", text, "save-toast" + (error ? " save-toast-error" : ""));
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.append(toast);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.remove(), 1800);
  }

  function saveControl(word, saved, status, peers = new Map()) {
    const id = word.id;
    let controls = peers.get(id);
    if (!controls) peers.set(id, controls = []);
    const keep = iconButton("save", m.save, async () => {
      controls.forEach((node) => { node.disabled = true; });
      const card = saved.find((c) => c.word.id === id);
      try {
        if (card) {
          await data("removeCard", { word: id });
          saved.splice(saved.indexOf(card), 1);
        } else {
          const fresh = { word, ...window.chinishSrs.newCard(new Date()) };
          await data("putCard", { word: id, data: fresh });
          saved.push(JSON.parse(JSON.stringify(fresh)));
        }
        status.textContent = "";
        showToast(card ? m.unsavedToast : m.savedToast);
      } catch {
        status.textContent = "";
        showToast(m.storageError, true);
      } finally {
        controls.forEach((node) => { node.disabled = false; });
        mark();
      }
    });
    function mark() {
      const on = saved.some((c) => c.word.id === id);
      controls.forEach((node) => {
        node.title = on ? m.saved : m.save;
        node.setAttribute("aria-label", node.title);
        node.setAttribute("aria-pressed", String(on));
      });
    }
    controls.push(keep);
    mark();
    return keep;
  }

  async function detail(panel, id, token) {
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
    const input = panel.querySelector("#dictionary-search");
    if (input && !input.value) input.value = w.simplified;
    // One card like the web word page: sections are divided by rules, not gaps.
    const card = el("article", null, "word");
    const jumps = el("div", null, "jumps");
    const section = (title, count) => {
      const part = el("section");
      if (title) {
        // Hanzii-style heading: ▼ title (count), tap to fold the section.
        const heading = el("h3");
        const fold = button(null, () => {
          const open = part.classList.toggle("folded");
          fold.setAttribute("aria-expanded", String(!open));
        }, "fold");
        fold.setAttribute("aria-expanded", "true");
        fold.append(el("span", title));
        if (count) fold.append(el("span", String(count), "count"));
        heading.append(fold);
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
    // Header like Hanzii: word and traditional form with listen/save on the
    // right, reading with copy/share below, then the level row.
    const hero = section();
    hero.classList.add("word-head");
    const [speak, warning] = play(w.simplified);
    decorateButton(speak, "play", m.play);
    const status = el("p", null, "muted");
    status.setAttribute("role", "status");
    const keep = saveControl({ id, simplified: w.simplified, pinyin: w.pinyin, vi: w.vi, en: w.en }, saved, status);
    const summary = [w.simplified, w.pinyin, meanings(w)].filter(Boolean).join(" — ");
    const tools = (...nodes) => {
      const box = el("div", null, "head-tools");
      box.append(...nodes);
      return box;
    };
    const title = el("div", null, "head-title");
    title.append(han("h2", w.simplified, "headword"));
    if (w.traditional !== w.simplified) title.append(han("span", "【" + w.traditional + "】", "traditional"));
    const top = el("div", null, "head-row");
    top.append(title, tools(speak, keep));
    const reading = el("p", null, "reading");
    reading.append(el("span", "[" + w.pinyin + "]", "pinyin"));
    if (w.hanviet) reading.append(el("span", " [" + w.hanviet.toLocaleUpperCase("vi") + "]", "hanviet"));
    const second = el("div", null, "head-row");
    second.append(reading, tools(iconButton("copy", m.copy, async () => {
      try {
        await data("copy", { text: summary });
        showToast(m.copied);
      } catch {}
    }), iconButton("share", m.share, () => data("share", { text: summary }).catch(() => {}))));
    hero.append(top, second);
    const actions = el("p", null, "level-row");
    if (w.level) {
      actions.append(el("span", m.level + ":", "muted"), el("span", "HSK " + (w.level === "7" ? "7-9" : w.level), "badge"));
      hero.append(actions);
    }
    hero.append(warning);
    const shortcuts = el("section");
    shortcuts.append(jumps);
    card.append(shortcuts);
    const legacySenses = (title, items) => {
      if (!items.length) return;
      const part = section(title, items.length);
      if (items.length === 1) part.append(el("p", items[0]));
      else {
        const rows = el("ol");
        items.forEach((item) => rows.append(el("li", item)));
        part.append(rows);
      }
      return part;
    };
    const marked = (node, text) => {
      String(text).split(w.simplified).forEach((part, i, parts) => {
        if (part) node.append(document.createTextNode(part));
        if (i < parts.length - 1) node.append(el("span", w.simplified, "headword-mark"));
      });
      return node;
    };
    const exampleLines = (example, lined) => {
      const row = el("div", null, lined ? "sense-example" : "example");
      const [speak, warning] = play(example.zh);
      decorateButton(speak, "play", m.play);
      const head = el("div", null, "example-head");
      head.append(speak, marked(han("p"), example.zh));
      row.append(head, warning);
      if (example.pinyin) row.append(el("p", example.pinyin, "pinyin"));
      const translation = locale === "en" ? example.en || example.vi : example.vi || example.en;
      if (translation) row.append(el("p", translation));
      if (!lined && example.reference) row.append(el("small", example.reference, "muted"));
      return row;
    };
    // Only the first example shows by default; the rest collapse behind
    // a "Xem thêm" pill button (Lam), same as the web word page.
    const appendExamples = (parent, examples, lined) => {
      if (!examples.length) return;
      parent.append(exampleLines(examples[0], lined));
      if (examples.length < 2) return;
      const rest = el("div", null, "examples-rest");
      rest.hidden = true;
      examples.slice(1).forEach((example) => rest.append(exampleLines(example, lined)));
      const toggle = el("button", m.expandExamples, "examples-toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        const open = rest.hidden;
        rest.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? m.collapseExamples : m.expandExamples;
        toggle.classList.toggle("open", open);
      });
      parent.append(rest, toggle);
    };
    // Five-line meaning blocks, like the web word page: numbered meaning,
    // then Chinese definition, grammar pattern and the sense's examples
    // (sentence + audio, pinyin, translation) under a vertical line that
    // starts below the number. Lines with no data are omitted.
    const senseList = Array.isArray(w.senses) ? w.senses : [];
    const attached = new Set();
    if (senseList.length) {
      const groups = [];
      senseList.forEach((sense) => {
        const group = groups.find((g) => g.pos === (sense.pos || null));
        if (group) group.senses.push(sense);
        else groups.push({ pos: sense.pos || null, senses: [sense] });
      });
      const allPosless = groups.every((g) => !g.pos);
      groups.forEach((group) => {
        const title = group.pos ? posLabel(group.pos) : allPosless && w.pos.length === 1 ? posLabel(w.pos[0]) : m.vietnamese;
        const part = section(title, group.senses.length);
        const rows = el("ol", null, "sense-list");
        group.senses.forEach((sense, index) => {
          const item = el("li", null, "sense");
          const meaning = locale === "en" ? sense.meaningEn || sense.meaningVi : sense.meaningVi || sense.meaningEn;
          const gloss = el("p", null, "sense-gloss");
          if (group.senses.length > 1) gloss.append(el("span", (index + 1) + ".", "sense-number"));
          if (meaning) gloss.append(el("span", meaning));
          item.append(gloss);
          const examples = w.examples.filter((example) => example.sense === sense.ordinal);
          examples.forEach((example) => attached.add(example));
          if (sense.definitionZh || sense.grammarPattern || examples.length) {
            const children = el("div", null, "meaning-children");
            if (sense.grammarPattern) {
              item.append(marked(el("p", null, "grammar-structure"), sense.grammarPattern));
            }
            if (sense.definitionZh) children.append(han("p", sense.definitionZh, "definition"));
            appendExamples(children, examples, true);
            item.append(children);
          }
          rows.append(item);
        });
        part.append(rows);
      });
      if (locale === "en") legacySenses(m.english, w.en);
    } else {
      if (locale === "en") legacySenses(m.english, w.en);
      const vi = legacySenses(m.vietnamese, w.vi);
      if (w.pos.length) {
        const tags = el("p", null, "tags");
        w.pos.forEach((pos) => tags.append(el("span", posLabel(pos), "badge")));
        if (vi) vi.insertBefore(tags, vi.children[1]);
        else hero.insertBefore(tags, warning);
      }
      if (locale !== "en") legacySenses(m.english, w.en);
    }
    (Array.isArray(w.distinctions) ? w.distinctions : []).forEach((distinction) => {
      const other = distinction.other || {};
      const part = section(m.distinctions + " " + w.simplified + " \u21c4 " + (other.simplified || ""), 1);
      part.classList.add("distinction");
      if (distinction.same) {
        const same = el("div", null, "distinction-same");
        same.append(el("h4", m.distinctionSame, "distinction-label"), el("p", distinction.same));
        part.append(same);
      }
      const columns = [];
      if (distinction.currentNote) columns.push({ word: w, note: distinction.currentNote, current: true });
      if (distinction.otherNote) columns.push({ word: other, note: distinction.otherNote, current: false });
      if (columns.length) {
        part.append(el("h4", m.distinctionDifferent, "distinction-label"));
        const grid = el("div", null, "distinction-columns");
        columns.forEach((column) => {
          const cell = el("div", null, "distinction-column");
          const head = el("p", null, "distinction-head");
          if (column.current || !column.word.id) {
            head.append(han("strong", column.word.simplified || ""));
          } else {
            const open = button(null, () => {
              remember(column.word);
              navigate("search", column.word.id, column.word.simplified);
            }, "distinction-open");
            open.append(han("strong", column.word.simplified || ""));
            head.append(open);
          }
          if (column.word.pinyin) head.append(el("span", "[" + column.word.pinyin + "]", "pinyin"));
          cell.append(head, el("p", column.note));
          grid.append(cell);
        });
        part.append(grid);
      }
    });
    if (w.synonyms && w.synonyms.length) {
      const part = section(m.synonyms, w.synonyms.length);
      w.synonyms.forEach((word) => part.append(wordButton(word, "search")));
    }
    if (w.antonyms && w.antonyms.length) {
      const part = section(m.antonyms, w.antonyms.length);
      w.antonyms.forEach((word) => part.append(wordButton(word, "search")));
    }
    const looseExamples = w.examples.filter((example) => !attached.has(example));
    if (looseExamples.length) {
      const part = section(m.examples, looseExamples.length);
      appendExamples(part, looseExamples, false);
    }
    if (jumps.children.length < 2) shortcuts.remove();
    panel.append(card);
    section().append(link(m.contribute, "/dictionary/" + encodeURIComponent(w.simplified)
      + (w.numbered ? "?p=" + encodeURIComponent(w.numbered) + "&t=" + encodeURIComponent(w.traditional) : "")));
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

  function avatarPicker(current) {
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
        current.src = brandPath + "avatar-" + avatar + ".svg";
      }, "avatar-option");
      option.setAttribute("aria-pressed", String(avatar === id));
      option.append(art("avatar-" + id, "avatar-image"), el("span", m.avatars[id]));
      options.append(option);
    });
    section.append(title, el("p", m.avatarHint, "muted"), options, error);
    return section;
  }

  function languagePicker(panel) {
    const switches = el("div", null, "levels");
    [["vi", "Tiếng Việt"], ["en", "English"]].forEach(([lang, name]) => {
      const choice = button(name, () => {
        locale = lang;
        m = lang === "en" ? window.chinishEn : window.chinishVi;
        home.set("language", lang);
        render();
      });
      choice.setAttribute("aria-pressed", String(locale === lang));
      switches.append(choice);
    });
    panel.append(el("p", m.language), switches);
  }

  function more(panel) {
    panel.append(el("h2", m.settings));
    languagePicker(panel);
    panel.append(el("h2", m.online));
    m.links.forEach(([label, path]) => panel.append(link(label, path)));
    const packInfo = el("div", null, "muted small");
    panel.append(packInfo);
    data("pack").then((pack) => packInfo.append(el("p", m.pack(pack))), () => {});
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
  }

  function accountAvatar() {
    const img = el("img", null, "account-avatar");
    img.src = brandPath + "avatar-" + avatar + ".svg";
    img.alt = "";
    return img;
  }

  function signIn() {
    const anchor = link(m.signIn, "/login");
    anchor.className = "account-sign-in";
    anchor.title = m.signInWeb;
    return anchor;
  }

  async function me(panel, token) {
    const header = el("div", null, "me-heading");
    header.append(iconButton("back", m.back, () => depth() ? history.back() : navigate("dictionary")), el("h2", m.me));
    const profile = el("div", null, "me-profile");
    const account = el("div", null, "account-copy");
    account.append(signIn(), el("small", m.signInWeb));
    const current = accountAvatar();
    profile.append(current, account);
    const shortcuts = el("div", null, "levels");
    shortcuts.append(button(m.history, () => navigate("history")), button(m.settings, () => navigate("more")),
      button(m.review, () => navigate("review")));
    const count = home.streakInfo(home.get("streak", []), new Date()).count;
    panel.append(header, profile, el("p", m.streak + " · " + m.streakCount(count)), shortcuts);
    languagePicker(panel);
    panel.append(avatarPicker(current));
    panel.append(el("h3", m.savedWords));
    try {
      const saved = await loadCards();
      if (token !== generation) return;
      if (!saved.length) panel.append(el("p", m.reviewEmpty, "muted"));
      saved.forEach(({ word }) => panel.append(wordButton(word, "me")));
    } catch {
      if (token === generation) panel.append(el("p", m.storageError, "muted"));
    }
  }

  async function lookupHistory(panel, token) {
    const entries = home.get("history", []);
    panel.append(el("h2", m.history));
    if (!entries.length) {
      panel.append(el("p", m.noHistory, "muted"));
      return;
    }
    let saved;
    try { saved = await loadCards(); } catch { panel.append(el("p", m.storageError)); }
    if (token !== generation) return;
    const format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const peers = new Map();
    entries.forEach(({ word, time }) => {
      const row = el("article", null, "history-row");
      const top = el("div", null, "history-top");
      const when = el("time", format.format(new Date(time)), "muted");
      when.dateTime = time;
      const [speak, warning] = play(word.simplified);
      const status = el("p", null, "muted");
      status.setAttribute("role", "status");
      top.append(when, decorateButton(speak, "play", m.play));
      if (saved) top.append(saveControl(word, saved, status, peers));
      row.append(top, wordButton(word, "history"), warning, status);
      panel.append(row);
    });
  }

  function render() {
    const { tab, word } = view();
    const token = ++generation;
    document.documentElement.lang = locale;
    const atHome = tab === "dictionary" && !word;
    const header = el("header", null, atHome ? "home-header" : "");
    const heading = el("h1");
    const mark = el("span", "汉", "logo");
    mark.setAttribute("aria-hidden", "true");
    heading.append(mark, m.title);
    if (atHome) {
      const account = button(null, () => navigate("me"), "account-entry");
      account.setAttribute("aria-label", m.me);
      account.append(accountAvatar());
      header.append(account, signIn(), iconButton("settings", m.settings, () => navigate("more")));
    } else if (!word && tab !== "search" && tab !== "me") header.append(heading);
    const nav = el("nav");
    tabNames.forEach((name) => {
      const item = button(m[name], () => navigate(name));
      if (tab === name || (name === "dictionary" && tab === "search")) item.setAttribute("aria-current", "page");
      nav.append(item);
    });
    const panel = el("section");
    app.textContent = "";
    document.body.classList.toggle("is-home", atHome);
    if (header.childElementCount) app.append(header);
    app.append(panel, nav);
    updateBanner();
    if (tab === "games") window.chinishGames.render(panel, { el, button, han, data, play, levels, locale, m: m.game });
    else if (word) {
      searchBar(panel, tab, word);
      detail(panel, word, token);
    }
    else if (tab === "search") searchBar(panel, tab);
    else if (tab === "hsk") hsk(panel);
    else if (tab === "review") review(panel, token);
    else if (tab === "more") more(panel);
    else if (tab === "me") me(panel, token);
    else if (tab === "history") lookupHistory(panel, token);
    else if (tab === "learn" || tab === "flashcards") {
      window.chinishStudy.render(panel, { m, el, button, han, play, data, home, levelButtons, meanings }, tab, level);
    } else {
      searchBar(panel, tab);
      home.banners(panel, { m, el, button, navigate });
      home.render(panel, { m, el, button, navigate, iconButton }, celebration);
      celebration = 0;
    }
  }

  addEventListener("popstate", () => {
    if (pending) history.replaceState({ depth: 1 }, "", pending);
    pending = null;
    show();
    if (searchFocus) {
      searchFocus = false;
      const input = document.querySelector("#dictionary-search");
      if (input) input.focus();
    }
  });
  render();
  checkUpdate().catch(() => {});
})();
