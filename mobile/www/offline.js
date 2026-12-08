(() => {
  "use strict";
  const api = window.ChinishOffline;
  const m = window.offlineMessages;
  const pageSize = 24;
  const app = document.querySelector("#app");
  const callbacks = new Map();
  const storageKey = "chinish-offline-review-v1";
  const tabNames = ["dictionary", "hsk", "review"];
  const state = readState();
  let serial = 0;
  let query = "";
  let level = "1";
  let showing = null;
  let syncInProgress;
  let syncMessage = "";

  function readState() {
    try {
      return JSON.parse(localStorage.getItem(storageKey)) || { current: null, queues: {} };
    } catch {
      return { current: null, queues: {} };
    }
  }

  function save() {
    localStorage.setItem(storageKey, JSON.stringify(state));
  }

  function queue() {
    return state.current ? state.queues["account:" + state.current] : null;
  }

  function retainAccount(account, session = "") {
    if (state.current !== account) showing = null;
    let changed = state.current !== account || state.session !== session;
    state.current = account;
    state.session = session;
    for (const key of Object.keys(state.queues)) {
      if (account && key === "account:" + account) continue;
      const old = state.queues[key];
      if (!old.pending.length) {
        delete state.queues[key];
        changed = true;
      } else if (old.cards.length) {
        old.cards = [];
        old.conflicts = 0;
        changed = true;
      }
    }
    if (changed) save();
  }

  function checkSession() {
    const generation = api.signOutGeneration();
    if ((state.signOutGeneration || 0) !== generation) {
      const account = state.current || state.lastVerifiedAccount;
      if (account) delete state.queues["account:" + account];
      state.lastVerifiedAccount = null;
      state.signOutGeneration = generation;
      retainAccount(null);
      save();
    }
    const session = api.sessionFingerprint();
    if (!session || state.session !== session) retainAccount(null);
    return session;
  }

  function request(method, value) {
    return new Promise((resolve) => {
      const id = String(++serial);
      const timer = setTimeout(() => window.offlineReply(id, 0, ""), 16000);
      callbacks.set(id, (status, data) => {
        clearTimeout(timer);
        resolve({ status, data });
      });
      api[method](id, value);
    });
  }

  window.offlineReply = (id, status, json) => {
    const resolve = callbacks.get(id);
    if (!resolve) return;
    callbacks.delete(id);
    try { resolve(status, json ? JSON.parse(json) : null); }
    catch { resolve(0, null); }
  };

  function sync(manual = false) {
    const current = state.current;
    const session = checkSession();
    if (current !== state.current && view().tab === "review") render();
    if (!session) return Promise.resolve();
    if (!syncInProgress) syncInProgress = syncQueue(session, manual).finally(() => { syncInProgress = null; });
    return syncInProgress;
  }

  async function syncQueue(session, manual) {
    try {
      for (;;) {
        const cached = queue();
        const event = cached && cached.pending[0];
        if (event) {
          const upload = await request("review", JSON.stringify(event));
          if (checkSession() !== session) {
            break;
          }
          if (upload.status === 200 || upload.status === 400) {
            if (upload.status === 400 || upload.data.status === "conflict") cached.conflicts++;
            cached.pending.shift();
            save();
            continue;
          }
          if (upload.status !== 401 && upload.status !== 403) {
            if (manual) syncMessage = m.syncError;
            break;
          }
        }
        const result = await request("review", "");
        if (checkSession() !== session) break;
        if (result.status === 401) {
          retainAccount(null);
        } else if (result.status === 200) {
          const { account, cards, downloadedAt, snapshot } = result.data;
          const key = "account:" + account;
          const previous = state.queues[key];
          const switched = state.current !== account;
          state.lastVerifiedAccount = account;
          retainAccount(account, session);
          if (switched && previous && previous.pending.length) {
            continue;
          }
          if (!previous || (!showing && !previous.pending.length)) {
            state.queues[key] = { cards, downloadedAt, snapshot, pending: [], conflicts: previous ? previous.conflicts : 0 };
            save();
          }
          syncMessage = manual ? m.syncDone : "";
        } else if (manual) syncMessage = m.syncError;
        break;
      }
    } catch {
      syncMessage = m.storageError;
    } finally {
      if (view().tab === "review" && !showing) render();
    }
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

  function view() {
    const [tab, word] = location.hash.slice(1).split("/");
    return { tab: tabNames.includes(tab) ? tab : "dictionary", word };
  }

  function navigate(tab, id) {
    const hash = "#" + tab + (id ? "/" + id : "");
    if (location.hash === hash) return;
    history.pushState(null, "", hash);
    showing = null;
    render();
    window.scrollTo(0, 0);
  }

  function wordButton(word, tab) {
    const entry = button(null, () => navigate(tab, word.id), "result");
    const hanzi = el("strong", word.simplified, "hanzi");
    hanzi.lang = "zh";
    entry.append(hanzi, el("span", word.pinyin, "pinyin"), el("span", (word.vi.length ? word.vi : word.en).slice(0, 2).join(" · "), "muted"));
    return entry;
  }

  function list(container, tab, start = 0) {
    const words = tab === "hsk" ? api.level(level, start) : api.search(query, start);
    const entries = JSON.parse(words);
    if (!entries || !entries.length) {
      if (!start) container.append(el("p", entries ? m.noResults : m.loadError, "muted"));
      return;
    }
    entries.forEach((word) => container.append(wordButton(word, tab)));
    if (entries.length === pageSize) {
      const more = button(m.more, () => {
        more.remove();
        list(container, tab, start + entries.length);
      });
      container.append(more);
    }
  }

  function dictionary(panel) {
    const label = el("label", m.search);
    label.htmlFor = "dictionary-search";
    const input = el("input");
    input.id = label.htmlFor;
    input.placeholder = m.placeholder;
    input.value = query;
    input.autocomplete = "off";
    input.maxLength = 80;
    const results = el("div");
    results.setAttribute("aria-live", "polite");
    function search() {
      results.textContent = "";
      if (query.trim()) list(results, "dictionary");
    }
    let timer;
    input.addEventListener("input", () => {
      query = input.value;
      clearTimeout(timer);
      timer = setTimeout(search, 140);
    });
    panel.append(label, input, results);
    search();
  }

  function hsk(panel) {
    const levels = el("div", null, "levels");
    ["1", "2", "3", "4", "5", "6", "7-9"].forEach((value) => {
      const select = button("HSK " + value, () => {
        level = value;
        render();
      });
      select.setAttribute("aria-pressed", String(level === value));
      levels.append(select);
    });
    panel.append(levels);
    list(panel, "hsk");
  }

  function play(panel, text) {
    const warning = el("p", null, "muted");
    warning.setAttribute("role", "status");
    panel.append(button(m.play, async () => {
      warning.textContent = "";
      const { status } = await request("speak", text);
      if (status !== 200 && status !== 204) warning.textContent = m.noVoice;
    }), warning);
  }

  function detail(panel, id) {
    const w = JSON.parse(api.detail(id));
    panel.append(button(m.back, () => history.back()));
    if (!w) {
      panel.append(el("p", m.loadError));
      return;
    }
    const heading = el("h2", w.simplified, "hanzi big");
    heading.lang = "zh";
    panel.append(heading);
    play(panel, w.simplified);
    const facts = el("dl");
    for (const [name, value] of [
      [m.traditional, w.traditional !== w.simplified ? w.traditional : ""],
      [m.pinyin, w.pinyin], [m.hanviet, w.hanviet], [m.level, w.level === "7" ? "7-9" : w.level],
      [m.pos, w.pos.join(" · ")], [m.vietnamese, w.vi.join("; ")], [m.english, w.en.join("; ")],
    ]) {
      if (value) facts.append(el("dt", name), el("dd", value));
    }
    panel.append(facts);
    if (w.examples.length) panel.append(el("h3", m.examples));
    w.examples.forEach((example) => {
      const row = el("div", null, "panel");
      const sentence = el("p", example.zh, "hanzi");
      sentence.lang = "zh";
      row.append(sentence);
      if (example.pinyin) row.append(el("p", example.pinyin, "pinyin"));
      if (example.vi) row.append(el("p", example.vi));
      if (example.en) row.append(el("p", example.en));
      if (example.reference) row.append(el("small", example.reference, "muted"));
      panel.append(row);
    });
  }

  function review(panel) {
    checkSession();
    const cached = queue();
    panel.append(button(m.sync, () => sync(true)));
    if (syncMessage) panel.append(el("p", syncMessage, "muted"));
    if (!cached) {
      panel.append(el("p", m.reviewSetup));
      return;
    }
    if (cached.pending.length) panel.append(el("p", m.pending(cached.pending.length), "muted"));
    if (cached.conflicts) panel.append(el("p", m.conflicts(cached.conflicts), "muted"));
    const card = cached.cards.filter((c) => Date.parse(c.due) <= Date.now())
      .sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0];
    if (!card) {
      panel.append(el("p", m.noDue));
      return;
    }
    const heading = el("h2", card.word.simplified, "hanzi big");
    heading.lang = "zh";
    panel.append(heading);
    if (showing !== card.id) {
      panel.append(button(m.showAnswer, () => { showing = card.id; render(); }, "primary"));
      return;
    }
    panel.append(el("p", card.word.pinyinMarks, "pinyin"));
    panel.append(el("p", (card.word.meaningVi.length ? card.word.meaningVi : card.word.meaningEn).join("; ")));
    play(panel, card.word.simplified);
    const controls = el("div", null, "ratings");
    m.ratings.forEach((label, index) => controls.append(button(label, () => {
      if (!checkSession() || queue() !== cached) {
        render();
        return;
      }
      const now = new Date(Math.max(Date.now(), (Date.parse(card.lastReview) || 0) + 1));
      const before = { ...card };
      const event = {
        account: state.current,
        cardId: card.id,
        previousReview: card.lastReview,
        previousDue: card.due,
        previousRequest: card.previousRequest,
        previousReps: card.previousRequest ? card.reps : undefined,
        downloadedAt: cached.downloadedAt,
        snapshot: cached.snapshot,
        requestId: crypto.randomUUID(),
        rating: index + 1,
        reviewedAt: now.toISOString(),
      };
      const next = window.chinishSrs.rate({ ...card, due: new Date(card.due),
        lastReview: card.lastReview ? new Date(card.lastReview) : null }, event.rating, now);
      Object.assign(card, next, { due: next.due.toISOString(), lastReview: next.lastReview.toISOString() });
      card.previousRequest = event.requestId;
      cached.pending.push(event);
      try {
        save();
        showing = null;
      } catch {
        cached.pending.pop();
        Object.assign(card, before);
        card.previousRequest = before.previousRequest;
        syncMessage = m.storageError;
      }
      render();
    }, index === 2 ? "primary" : null)));
    panel.append(controls);
  }

  function render() {
    const { tab, word } = view();
    const header = el("header");
    const heading = el("h1");
    const mark = el("span", "汉", "logo");
    mark.setAttribute("aria-hidden", "true");
    heading.append(mark, m.title);
    header.append(heading, button(m.retry, () => api.retry()));
    const nav = el("nav");
    tabNames.forEach((name) => {
      const item = button(m[name], () => navigate(name));
      item.setAttribute("aria-pressed", String(tab === name));
      nav.append(item);
    });
    const panel = el("section", null, "panel");
    const attribution = el("details");
    attribution.append(el("summary", m.attribution), el("p", m.sources));
    app.textContent = "";
    app.append(header, el("p", m.intro, "muted"), nav, panel, el("p", m.onlineOnly, "muted"), attribution);
    if (word) detail(panel, word);
    else if (tab === "hsk") hsk(panel);
    else if (tab === "review") review(panel);
    else dictionary(panel);
  }

  addEventListener("popstate", () => { showing = null; render(); });
  addEventListener("online", () => sync());
  window.refreshOfflineReview = () => sync();
  window.prepareOfflineReviewSignOut = async () => {
    try {
      if (queue()?.pending.length || syncInProgress) await sync();
    } finally {
      api.signOutSyncFinished();
    }
  };
  checkSession();
  render();
  sync();
  setInterval(() => sync(), 30000);
})();
