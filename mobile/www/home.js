(() => {
  "use strict";
  const paths = {
    back: "M15 18l-6-6 6-6", search: "M21 21l-4-4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
    clear: "m6 6 12 12M18 6 6 18", mic: "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0m-7 7v4m-3 0h6",
    pen: "m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4M3 21h18",
    play: "M11 4 5 9H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14",
    copy: "M8 8h12v13H8ZM16 5V3H3v13h2", share: "M12 15V3m-4 4 4-4 4 4M5 12v9h14v-9",
    save: "M6 3h12v18l-6-4-6 4Z", user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 8 0 0 1 16 0",
    settings: "M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    learn: "m2 10 10-6 10 6-10 5ZM6 13v5q6 4 12 0v-5m4-3v7",
    words: "M12 6Q8 2 2 4v15q6-2 10 2 4-4 10-2V4q-6-2-10 2Zm0 0v15",
    history: "M3 12a9 9 0 1 1 2 6M3 5v7h7m2-6v6l4 3",
    flame: "M12 2c2 6 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 4-7-1 4 2 4 2 4 2-3 1-7 1-10Z",
    heart: "M12 21 4 13C-2 7 6 1 12 7c6-6 14 0 8 6Z",
    comment: "M3 4h18v13h-8l-5 4v-4H3Z", menu: "M12 4h.01M12 12h.01M12 20h.01",
  };
  const milestones = [3, 7, 10, 30, 50, 100, 200, 300];
  const examTypes = ["HSK", "HSKK", "TOCFL", "D4"];
  const starterWords = ["你好", "谢谢", "学习"];
  const examLinks = {
    HSK: "https://www.chinesetest.cn/", HSKK: "https://www.chinesetest.cn/", TOCFL: "https://tocfl.edu.tw/",
    D4: "https://chigiaohuyn.com/2025/03/14/tong-hop-de-thi-khoi-d4-nam-2025-cua-cac-tinh/",
  };
  const announcementDate = "2026-12-08T00:00:00Z";

  function icon(name) {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    const path = document.createElementNS(namespace, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.classList.add("glyph");
    path.setAttribute("d", paths[name]);
    svg.append(path);
    return svg;
  }

  function get(key, fallback) {
    try { return JSON.parse(localStorage.getItem("chinish." + key)) || fallback; } catch { return fallback; }
  }

  function set(key, value) {
    try { localStorage.setItem("chinish." + key, JSON.stringify(value)); } catch {}
  }

  function dateKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function relativeDay(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
  }

  function streakInfo(dates, today) {
    const done = new Set(dates);
    const lit = done.has(dateKey(today));
    const monday = relativeDay(today, -((today.getDay() + 6) % 7));
    let count = 0;
    for (let day = lit ? 0 : -1; done.has(dateKey(relativeDay(today, day))); day--) count++;
    return { lit, count, week: Array.from({ length: 7 }, (_, index) => done.has(dateKey(relativeDay(monday, index)))) };
  }

  function lookup(word, now) {
    const date = dateKey(now);
    const days = get("streak", []);
    const first = !days.includes(date);
    if (first) {
      days.push(date);
      set("streak", days);
    }
    if (word) {
      set("history", [{ word, time: now.toISOString() }, ...get("history", [])].slice(0, 100));
      const dismissed = get("dismissedRecent", []);
      if (dismissed.includes(word.id)) set("dismissedRecent", dismissed.filter((id) => id !== word.id));
    }
    const count = streakInfo(days, now).count;
    return first && (milestones.includes(count) || (count >= 400 && count % 100 === 0)) ? count : 0;
  }

  function recent(entries, limit) {
    const unique = new Set(get("dismissedRecent", []));
    return entries.filter(({ word }) => {
      if (unique.has(word.id)) return false;
      unique.add(word.id);
      return true;
    }).slice(0, limit);
  }

  function dismissRecent(id) {
    const historyIds = new Set(get("history", []).map(({ word }) => word.id));
    const dismissed = new Set(get("dismissedRecent", []));
    dismissed.add(id);
    set("dismissedRecent", [...dismissed].filter((wordId) => historyIds.has(wordId)));
  }

  function hotWords(entries) {
    const totals = new Map();
    entries.forEach(({ word }) => {
      const text = word.simplified;
      totals.set(text, (totals.get(text) || 0) + 1);
    });
    return totals.size
      ? Array.from(totals, ([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 3)
      : starterWords.map((text) => ({ text }));
  }

  function relativeTime(date, now, locale) {
    const minutes = Math.max(0, Math.floor((now - date) / 60000));
    const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (minutes < 60) return format.format(-minutes, "minute");
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return format.format(-hours, "hour");
    return format.format(-Math.floor(hours / 24), "day");
  }

  function notifyMilestone(count, m) {
    const toast = document.createElement("div");
    toast.className = "streak-toast";
    toast.setAttribute("role", "status");
    toast.textContent = m.streakMilestone(count);
    toast.prepend(icon("flame"));
    const previous = document.querySelector(".streak-toast");
    if (previous) previous.remove();
    document.body.append(toast);
    setTimeout(() => toast.remove(), 3800);
  }

  function streak(panel, ui, celebration) {
    const { m, el } = ui;
    const state = streakInfo(get("streak", []), new Date());
    const section = el("section", null, "home-section");
    const row = el("div", null, "streak-head");
    const text = el("div");
    text.append(el("h2", m.streak), el("p", state.lit ? m.streakHot : m.streakCold, "muted"));
    const badge = el("div", null, "flame" + (state.lit ? " lit" : "") + (celebration ? " milestone" : ""));
    badge.setAttribute("aria-label", m.streakCount(state.count));
    const count = el("strong", String(state.count));
    count.setAttribute("aria-hidden", "true");
    badge.append(icon("flame"), count);
    const week = el("div", null, "week");
    m.weekdays.forEach((label, index) => {
      const day = el("div", label);
      const marker = icon("flame");
      if (state.week[index]) day.classList.add("lit");
      day.setAttribute("aria-label", label + ": " + (state.week[index] ? m.streakHot : m.streakCold));
      day.append(marker);
      week.append(day);
    });
    row.append(text, badge);
    section.append(row, week);
    if (celebration) {
      const toast = el("p", m.streakMilestone(celebration), "celebration");
      toast.setAttribute("role", "status");
      section.append(toast);
    }
    panel.append(section);
  }

  function banners(panel, { m, el, button, navigate }) {
    const slides = [["learn", "learn", m.learn, m.bannerLearn], ["flashcards", "words", m.flashcards, m.bannerCards],
      ["games", "flame", m.games, m.bannerGames]];
    const region = el("section", null, "home-banners");
    region.setAttribute("aria-label", m.banners);
    const track = el("div", null, "banner-track");
    const controls = el("div", null, "banner-controls");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let paused = reduced;
    let pointerDown = false;
    let nextAt = Date.now() + 6000;
    let active = 0;
    const dots = slides.map(([tab, glyph, title, summary], index) => {
      const slide = button(null, () => navigate(tab), "banner banner-" + tab);
      const text = el("span", null, "banner-copy");
      text.append(el("strong", title), el("span", summary));
      const art = el("span", null, "banner-art");
      art.append(icon(glyph));
      slide.append(text, art);
      track.append(slide);
      return button(null, () => select(index), "banner-dot");
    });
    function update() {
      const width = track.clientWidth;
      if (width) active = Math.round(track.scrollLeft / width);
      dots.forEach((dot, index) => {
        dot.setAttribute("aria-label", m.bannerPage(index + 1));
        dot.setAttribute("aria-current", String(index === active));
      });
    }
    function select(index) {
      nextAt = Date.now() + 6000;
      track.scrollTo({ left: index * track.clientWidth, behavior: reduced ? "auto" : "smooth" });
    }
    const pause = button(null, () => { paused = !paused; updatePause(); nextAt = Date.now() + 6000; }, "banner-pause");
    function updatePause() {
      const label = paused ? m.playBanners : m.pauseBanners;
      pause.textContent = paused ? "▶" : "Ⅱ";
      pause.setAttribute("aria-label", label);
      pause.title = label;
    }
    track.addEventListener("scroll", () => { update(); nextAt = Date.now() + 6000; });
    track.addEventListener("pointerdown", () => { pointerDown = true; });
    ["pointerup", "pointercancel", "pointerleave"].forEach((event) => track.addEventListener(event, () => { pointerDown = false; }));
    update();
    updatePause();
    controls.append(...dots, pause);
    region.append(track, controls);
    panel.append(region);
    const timer = setInterval(() => {
      if (!region.isConnected) clearInterval(timer);
      else if (!paused && !pointerDown && !document.hidden && Date.now() >= nextAt
        && (document.activeElement === pause || !region.contains(document.activeElement))) {
        select((active + 1) % slides.length);
      }
    }, 1000);
  }

  function render(panel, ui, celebration) {
    const { m, el, button, navigate } = ui;
    const tools = el("section", null, "home-section");
    const grid = el("div", null, "utility-grid");
    [["learn", "learn", "learn", "learnNote"], ["words", "vocabulary", "hsk"], ["history", "history", "history"]].forEach(([symbol, label, tab, note]) => {
      const tile = button(null, () => navigate(tab), "utility " + symbol);
      tile.append(icon(symbol), el("strong", m[label]));
      if (note) tile.append(el("small", m[note]));
      grid.append(tile);
    });
    tools.append(el("h2", m.utilities), grid);
    panel.append(tools);
    streak(panel, ui, celebration);
    community(panel, ui);
    const board = el("section", null, "home-section");
    const options = el("div", null, "levels");
    const contents = el("div");
    function select(exam) {
      Array.from(options.children).forEach((item) => item.setAttribute("aria-pressed", String(item.textContent === exam)));
      contents.textContent = "";
      contents.append(el("p", m.boardEmpty, "muted"));
      if (!examLinks[exam]) return;
      const link = el("a", m.examPapers, "link");
      link.href = examLinks[exam];
      contents.append(link);
    }
    examTypes.forEach((exam) => options.append(button(exam, () => select(exam))));
    select(examTypes[0]);
    board.append(el("h2", m.board), options, contents);
    panel.append(board);
  }

  function community(panel, { m, el, button, iconButton }) {
    const section = el("section", null, "home-section");
    const track = el("div", null, "community-track");
    const key = "announcement.2.2";
    const post = el("article", null, "community-post");
    const header = el("div", null, "post-head");
    const avatar = el("span", null, "post-avatar");
    avatar.append(icon("user"));
    const byline = el("div");
    const time = el("time", relativeTime(new Date(announcementDate), new Date(), document.documentElement.lang));
    time.dateTime = announcementDate;
    const meta = el("small", m.pinned + " · ", "muted");
    meta.append(time);
    byline.append(el("strong", m.admin), meta);
    const menu = el("div", null, "post-menu");
    menu.hidden = true;
    const menuGroup = el("div", null, "post-menu-group");
    const menuButton = iconButton("menu", m.postOptions, () => {
      if (!menu.hidden) {
        closeMenu();
        return;
      }
      menu.hidden = false;
      menuButton.setAttribute("aria-expanded", "true");
      document.addEventListener("click", closeOutside, true);
      document.addEventListener("keydown", closeOnEscape);
      window.addEventListener("popstate", closeMenu);
    });
    menuButton.setAttribute("aria-expanded", "false");
    function closeMenu() {
      menu.hidden = true;
      menuButton.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("popstate", closeMenu);
    }
    function closeOutside(event) {
      if (!menuGroup.contains(event.target)) closeMenu();
    }
    function closeOnEscape(event) {
      if (event.key !== "Escape") return;
      closeMenu();
      menuButton.focus();
    }
    const status = el("p", null, "muted");
    status.setAttribute("role", "status");
    menu.append(button(m.report, () => {
      closeMenu();
      menuButton.focus();
      set(key + ".reported", true);
      status.textContent = m.reported;
    }), button(m.block, () => {
      closeMenu();
      set(key + ".blocked", true);
      post.remove();
    }));
    menuGroup.append(menuButton, menu);
    header.append(avatar, byline, menuGroup);
    const actions = el("div", null, "actions");
    const like = iconButton("heart", m.like, () => {
      const value = !get(key + ".like", false);
      set(key + ".like", value);
      like.setAttribute("aria-pressed", String(value));
    });
    like.setAttribute("aria-pressed", String(get(key + ".like", false)));
    const comments = el("div", null, "post-comments");
    comments.hidden = true;
    const input = el("input");
    input.placeholder = m.comment;
    input.setAttribute("aria-label", m.comment);
    input.maxLength = 280;
    const notes = el("div");
    const current = get(key + ".notes", []);
    current.forEach((note) => notes.append(el("p", note)));
    comments.append(notes, input, button(m.addComment, () => {
      const note = input.value.trim();
      if (!note) return;
      current.push(note);
      set(key + ".notes", current);
      notes.append(el("p", note));
      input.value = "";
    }), el("small", m.localComments, "muted"));
    actions.append(like, iconButton("comment", m.comment, () => { comments.hidden = !comments.hidden; }));
    post.append(header, el("h3", m.announcementTitle), el("p", m.announcement), actions, comments, status);
    if (!get(key + ".blocked", false)) track.append(post);
    track.append(el("p", m.communityEmpty, "muted community-post"));
    section.append(el("h2", m.community), track);
    panel.append(section);
  }

  window.chinishHome = { icon, get, set, streakInfo, lookup, recent, dismissRecent, hotWords, banners, render, notifyMilestone };
})();
