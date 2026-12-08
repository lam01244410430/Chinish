(() => {
  "use strict";
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const sampleCount = 5;
  let pending;

  function resample(points) {
    const lengths = [0];
    for (let index = 1; index < points.length; index++) {
      const prev = points[index - 1];
      const point = points[index];
      lengths.push(lengths[index - 1] + Math.hypot(point[0] - prev[0], point[1] - prev[1]));
    }
    const total = lengths[lengths.length - 1];
    if (!total) return Array.from({ length: sampleCount }, () => points[0]);
    let to = 1;
    return Array.from({ length: sampleCount }, (_, index) => {
      const target = total * index / (sampleCount - 1);
      while (lengths[to] < target) to++;
      const from = to - 1;
      const portion = (target - lengths[from]) / (lengths[to] - lengths[from] || 1);
      return [points[from][0] + portion * (points[to][0] - points[from][0]),
        points[from][1] + portion * (points[to][1] - points[from][1])];
    });
  }

  function features(strokes) {
    const points = strokes.flat();
    const x = points.map((point) => point[0]);
    const y = points.map((point) => point[1]);
    const minX = Math.min(...x);
    const minY = Math.min(...y);
    const width = Math.max(...x) - minX;
    const height = Math.max(...y) - minY;
    const scale = Math.max(width, height, 1);
    return strokes.flatMap((stroke) => resample(stroke).flatMap(([x, y]) => [
      Math.round(63 * ((x - minX) + (scale - width) / 2) / scale),
      Math.round(63 * ((y - minY) + (scale - height) / 2) / scale),
    ]));
  }

  function encode(strokes) {
    return features(strokes).map((value) => alphabet[value]).join("");
  }

  function recognize(strokes, templates, limit = 8) {
    const candidates = templates[strokes.length] || [];
    if (!candidates.length) return [];
    const input = features(strokes);
    return candidates.map(([word, model]) => {
      let score = 0;
      for (let index = 0; index < input.length; index++) {
        const delta = input[index] - alphabet.indexOf(model[index]);
        score += delta * delta;
      }
      return { word, score };
    }).sort((a, b) => a.score - b.score).slice(0, limit).map((entry) => entry.word);
  }

  function load() {
    if (!pending) pending = fetch("handwriting-templates.json").then((response) => {
      if (!response.ok) throw new Error("Missing handwriting templates");
      return response.json();
    }).catch((error) => { pending = null; throw error; });
    return pending;
  }

  function open(panel, { m, el, button, han }, choose) {
    const previous = panel.querySelector(".handwriting");
    if (previous) { previous.remove(); return; }
    const shell = el("section", null, "panel handwriting");
    const canvas = el("canvas");
    canvas.width = canvas.height = 560;
    canvas.setAttribute("aria-label", m.handwriting);
    const pen = canvas.getContext("2d");
    const output = el("div", null, "levels");
    const status = el("p", null, "muted");
    status.setAttribute("role", "status");
    let strokes = [];
    let active = null;
    let templates = null;

    function refresh() {
      output.textContent = "";
      if (!strokes.length || !templates) return;
      recognize(strokes, templates).forEach((word) => {
        const candidate = button(null, () => { shell.remove(); choose(word); });
        candidate.append(han("span", word));
        output.append(candidate);
      });
    }
    function draw() {
      const bounds = canvas.width;
      pen.clearRect(0, 0, bounds, bounds);
      pen.strokeStyle = pen.fillStyle = getComputedStyle(canvas).color;
      pen.lineWidth = 9;
      pen.lineCap = pen.lineJoin = "round";
      strokes.forEach((stroke) => {
        pen.beginPath();
        if (stroke.length === 1) {
          pen.arc(stroke[0][0], stroke[0][1], pen.lineWidth / 2, 0, 2 * Math.PI);
          pen.fill();
        } else {
          pen.moveTo(...stroke[0]);
          stroke.slice(1).forEach((point) => pen.lineTo(...point));
          pen.stroke();
        }
      });
    }
    function point(event) {
      const rect = canvas.getBoundingClientRect();
      return [(event.clientX - rect.left) * canvas.width / rect.width,
        (event.clientY - rect.top) * canvas.height / rect.height];
    }
    canvas.addEventListener("pointerdown", (event) => {
      if (active !== null || strokes.length >= 48) return;
      canvas.setPointerCapture(event.pointerId);
      active = event.pointerId;
      strokes.push([point(event)]);
      draw();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (active !== event.pointerId) return;
      const stroke = strokes[strokes.length - 1];
      if (stroke.length < 600) stroke.push(point(event));
      draw();
    });
    canvas.addEventListener("pointerup", (event) => {
      if (active !== event.pointerId) return;
      active = null;
      refresh();
    });
    canvas.addEventListener("pointercancel", (event) => {
      if (active !== event.pointerId) return;
      active = null;
      strokes.pop();
      draw();
      refresh();
    });
    const controls = el("div", null, "actions");
    controls.append(button(m.drawUndo, () => { active = null; strokes.pop(); draw(); refresh(); }),
      button(m.drawClear, () => { active = null; strokes = []; draw(); refresh(); }),
      button(m.close, () => shell.remove()));
    shell.append(el("h2", m.handwriting), el("p", m.drawHint, "muted"), canvas, controls, output, status);
    const anchor = panel.querySelector(".search-status");
    if (!anchor) return;
    anchor.after(shell);
    load().then((data) => { templates = data; refresh(); }, () => { status.textContent = m.drawError; });
  }

  window.chinishHandwriting = { open, recognize, encode };
})();
