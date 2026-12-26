// The map of what Émile remembers, on the front page. Data: memory/graph.json, written after each night.
(() => {
  const root = document.getElementById("memory-map");
  if (!root) return;
  const $ = s => root.querySelector(s);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = $("canvas"), ctx = cv.getContext("2d");

  // The kinds come from his memory in many spellings; the map shows four.
  const GROUPS = [["people", /person|people|artist|author|character/], ["works", /work|document|text|publication|painting|drawing|book|report|source|image/],
    ["ideas", /concept|idea|visual|technique|method|exercise|practice|principle|stage|scene|mood|topic|artform|experiment/]];
  const LABELS = { people: "people", works: "works and texts", ideas: "ideas", other: "places and other things" };
  const groupOf = kind => { const k = kind.toLowerCase(); if (/web|network/.test(k)) return "other"; const g = GROUPS.find(([, re]) => re.test(k)); return g ? g[0] : "other"; };
  let ink = {};
  const readInk = () => { const s = getComputedStyle(root); for (const k of ["people", "works", "ideas", "other", "line", "ink", "panel"]) ink[k] = s.getPropertyValue("--m-" + k).trim(); };

  let nodes = [], links = [], days = [], cur = 0, sel = null, hov = null, W = 0, H = 0, alpha = 0, frame = 0;
  const view = { x: 0, y: 0, k: 1 };
  const near = new Map();
  const seen = n => n.day <= cur;
  const rad = n => 2.2 + Math.sqrt(n.deg) * 1.35;
  const plural = (n, one, many) => n.toLocaleString("en") + " " + (n === 1 ? one : many);
  // His memory keeps every name in small letters. People get capitals, and a word with no vowel is an abbreviation (VTS, SSD1306).
  const nice = (name, people) => name.split(" ").map((w, i) => /^[^aeiouy]{2,}$/i.test(w) && /^[a-z]+\d*$/.test(w) ? w.toUpperCase()
    : (i === 0 || people) && !/^(of|the|and|de|van|von|da|di)$/.test(i ? w : "") ? w.replace(/^\p{L}|(?<=[-.(])\p{L}/gu, (c, at) => at === 0 || people ? c.toUpperCase() : c) : w).join(" ");
  const PLAIN = /^((note )?author|narrator|wikipedia|ssd1306|lead agent|.*\b(list|notes?)\b.*)$/i;  // true, but not worth a label at rest

  function start(g) {
    // The same place for the same thing on every visit: the first position comes from its id.
    const seed = id => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
    nodes = g.nodes.map(n => { const h = seed(n.id), a = (h % 6283) / 1000, r = 60 + (h >>> 13) % 380; return { ...n, group: groupOf(n.kind), name: nice(n.name, groupOf(n.kind) === "people"), deg: 0, x: Math.cos(a) * r * 1.5, y: Math.sin(a) * r, vx: 0, vy: 0 }; });
    const byId = new Map(nodes.map(n => [n.id, n]));
    links = g.links.filter(l => byId.has(l.s) && byId.has(l.t) && l.s !== l.t).map(l => ({ a: byId.get(l.s), b: byId.get(l.t), rel: l.rel.replace(/_/g, " "), day: l.day }));
    for (const n of nodes) near.set(n, []);
    for (const l of links) { l.a.deg++; l.b.deg++; near.get(l.a).push(l); near.get(l.b).push(l); }
    days = g.days;
    $("input").min = 0; $("input").max = days.length - 1;
    readInk(); size();
    for (alpha = 1; alpha > 0.04;) step();
    fit(); setDay(days.length - 1); list();
    root.classList.add("ready");
    if (!still && "IntersectionObserver" in window) {
      const io = new IntersectionObserver(e => { if (e[0].isIntersecting) { io.disconnect(); if (!sel) play(); } }, { threshold: 0.5 });
      io.observe(cv);
    }
  }

  function step() {  // push apart what is close, pull together what is linked
    const cell = 90, grid = new Map(), key = (x, y) => x * 100003 + y;
    for (const n of nodes) { n.cx = Math.floor(n.x / cell); n.cy = Math.floor(n.y / cell); const k = key(n.cx, n.cy); const c = grid.get(k); if (c) c.push(n); else grid.set(k, [n]); }
    for (const a of nodes) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of grid.get(key(a.cx + i, a.cy + j)) || []) {
      if (a === b) continue;
      const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.5;
      if (d2 > cell * cell) continue;
      a.vx += dx / d2 * 26; a.vy += dy / d2 * 26;
    }
    for (const l of links) { const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, d = Math.hypot(dx, dy) + 0.01, f = (d - 34) * 0.035 / d; l.a.vx += dx * f; l.a.vy += dy * f; l.b.vx -= dx * f; l.b.vy -= dy * f; }
    for (const n of nodes) { n.vx -= n.x * 0.006; n.vy -= n.y * 0.011; n.x += n.vx * alpha; n.y += n.vy * alpha; n.vx *= 0.55; n.vy *= 0.55; }
    alpha *= 0.985;
  }

  function size() {
    const r = Math.min(devicePixelRatio || 1, 3), b = cv.getBoundingClientRect();
    W = b.width; H = b.height; cv.width = Math.round(W * r); cv.height = Math.round(H * r); ctx.setTransform(r, 0, 0, r, 0, 0);
  }
  function fit() {
    const span = (k, half) => { const v = nodes.map(n => Math.abs(n[k])).sort((p, q) => p - q); return half / Math.max(v[v.length - 1] || 1, 60); };
    view.k = Math.min(2, span("x", W / 2 - 22), span("y", H / 2 - 18)); view.x = W / 2; view.y = H / 2;
  }
  const redraw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };

  function draw() {
    const { x, y, k } = view, px = n => n.x * k + x, py = n => n.y * k + y;
    const lit = sel ? new Set([sel, ...near.get(sel).filter(l => l.day <= cur).flatMap(l => [l.a, l.b])]) : null;
    const s = Math.max(0.55, Math.min(1.7, k * 1.1));
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;
    for (const l of links) {
      if (l.day > cur) continue;
      const on = sel && (l.a === sel || l.b === sel);
      ctx.strokeStyle = on ? ink.ink : ink.line; ctx.globalAlpha = sel ? (on ? 0.65 : 0.35) : 1;
      ctx.beginPath(); ctx.moveTo(px(l.a), py(l.a)); ctx.lineTo(px(l.b), py(l.b)); ctx.stroke();
    }
    const newest = days[days.length - 1] !== days[0] && playing;
    for (const n of nodes) {
      if (!seen(n)) continue;
      ctx.globalAlpha = lit && !lit.has(n) ? 0.2 : 1;
      ctx.beginPath(); ctx.arc(px(n), py(n), rad(n) * s, 0, 7); ctx.fillStyle = ink[n.group]; ctx.fill();
      if (n === sel || n === hov || (newest && n.day === cur)) { ctx.strokeStyle = ink.ink; ctx.lineWidth = n === sel || n === hov ? 2 : 1; ctx.stroke(); }
    }
    ctx.globalAlpha = 1; ctx.font = "500 12px " + getComputedStyle(root).getPropertyValue("--display"); ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    const placed = [], want = nodes.filter(n => seen(n) && (lit ? lit.has(n) : n === hov || !PLAIN.test(n.name))).sort((p, q) => (q === sel) - (p === sel) || (q === hov) - (p === hov) || q.deg - p.deg);
    for (const n of want.slice(0, lit ? 40 : Math.round(26 * Math.max(1, k)))) {  // names, the best connected first, never over each other
      const name = n.name.length > 30 ? n.name.slice(0, 28) + "…" : n.name, w = ctx.measureText(name).width;
      let tx = px(n) + rad(n) * s + 5; const ty = py(n);
      if (tx + w > W - 4) tx = px(n) - rad(n) * s - 5 - w;
      if (tx < 2 || ty < 9 || ty > H - 9 || placed.some(p => tx < p[2] + 6 && tx + w > p[0] - 6 && Math.abs(ty - p[1]) < 15)) continue;
      placed.push([tx, ty, tx + w]);
      ctx.strokeStyle = ink.panel; ctx.lineWidth = 4; ctx.strokeText(name, tx, ty); ctx.fillStyle = ink.ink; ctx.fillText(name, tx, ty);
    }
  }

  function setDay(i) {
    cur = days[i]; $("input").value = i;
    if (sel && !seen(sel)) choose(null);
    $(".m-day").textContent = "Day " + cur;
    $("input").setAttribute("aria-valuetext", "Day " + cur);
    $(".m-count").textContent = `After day ${cur}: ${plural(nodes.filter(seen).length, "thing", "things")}, ${plural(links.filter(l => l.day <= cur).length, "link", "links")}.`;
    redraw();
  }
  let playing = null;
  function stop() { clearInterval(playing); playing = null; $(".m-play").textContent = "Play"; redraw(); }
  function play() {
    let i = 0; setDay(0); $(".m-play").textContent = "Pause";
    playing = setInterval(() => { if (++i >= days.length) return stop(); setDay(i); }, Math.max(120, Math.min(900, 9000 / days.length)));
  }
  $(".m-play").onclick = () => playing ? stop() : play();
  $("input").oninput = e => { stop(); setDay(+e.target.value); };

  function choose(n) {
    sel = n;
    const box = $(".m-about"); box.replaceChildren(); box.hidden = !n;
    if (n) {
      const head = el("p"); head.append(el("strong", null, n.name), el("span", null, ` ${n.kind}, first remembered on day ${n.day}`)); box.append(head);
      if (n.desc) box.append(el("p", null, n.desc));
      const ul = el("ul");
      const once = new Set();  // one line for each thing it is linked to
      for (const l of near.get(n).filter(l => { const o = l.a === n ? l.b : l.a; return l.day <= cur && !once.has(o) && once.add(o); }).slice(0, 12)) {
        const other = l.a === n ? l.b : l.a, li = el("li"), b = el("button", null, other.name);
        b.type = "button"; b.onclick = () => choose(other);
        if (l.a === n) li.append(l.rel + " ", b); else li.append(b, " " + l.rel + " " + n.name);
        ul.append(li);
      }
      box.append(ul);
    }
    redraw();
  }
  function at(e) {
    const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = null, bd = e.pointerType === "touch" ? 26 : 14;
    for (const n of nodes) if (seen(n)) { const d = Math.hypot(n.x * view.k + view.x - x, n.y * view.k + view.y - y) - rad(n); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  const tip = $(".m-tip");
  cv.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    const n = at(e); if (n !== hov) { hov = n; redraw(); }
    cv.style.cursor = n ? "pointer" : ""; tip.hidden = !n;
    if (n) { tip.textContent = `${n.name}, ${n.kind}`; const b = cv.getBoundingClientRect(), x = e.clientX - b.left; tip.style.left = Math.min(x + 12, W - tip.offsetWidth - 4) + "px"; tip.style.top = Math.max(0, e.clientY - b.top - 34) + "px"; }
  });
  cv.addEventListener("pointerleave", () => { hov = null; tip.hidden = true; redraw(); });
  cv.addEventListener("click", e => { stop(); choose(at(e)); });

  function list() {  // the same map in words, built when it is opened
    const box = $(".m-list");
    box.addEventListener("toggle", () => {
      if (box.childElementCount > 1) return;
      for (const d of days) {
        box.append(el("h3", null, "Day " + d));
        box.append(el("p", null, nodes.filter(n => n.day === d).sort((p, q) => q.deg - p.deg).map(n => n.name).join(", ")));
      }
    });
  }
  const legend = $(".m-legend");
  for (const k of Object.keys(LABELS)) { const s = el("span"); const dot = el("i"); dot.style.background = `var(--m-${k})`; s.append(dot, LABELS[k]); legend.append(s); }

  let settled = 0;
  addEventListener("resize", () => { clearTimeout(settled); settled = setTimeout(() => { if (nodes.length) { size(); fit(); redraw(); } }, 120); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readInk(); redraw(); });
  fetch("memory/graph.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(g => { if (!g.nodes.length) throw new Error("empty"); start(g); })
    .catch(() => { root.hidden = true; });  // no map is better than an empty box
})();
