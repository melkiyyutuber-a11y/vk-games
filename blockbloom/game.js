// Block Bloom — блочная головоломка 8×8. Ставь фигуры, собирай линии, и сад распускается.
(() => {
  "use strict";
  const N = 8;
  const FONT = "Nunito, system-ui, sans-serif";
  const FONT_D = "Unbounded, Nunito, system-ui, sans-serif"; // крупные игровые надписи
  const SAVE = "blockbloom.v1";
  const ls = {
    get: (k, d) => { try { const v = localStorage.getItem(SAVE + "." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(SAVE + "." + k, JSON.stringify(v)); } catch (e) {} },
  };

  // кадры для витрины магазина: index.html#shot=menu|game|fever|bloom|shop (обычный игрок сюда не попадает)
  const SHOT = (location.hash.match(/shot=(\w+)/) || [])[1];
  if (SHOT) {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(SAVE)).forEach((k) => localStorage.removeItem(k));
      ls.set("best", 2480); ls.set("coins", 820); ls.set("xp", SHOT === "menu" ? 3900 : 6400);
      ls.set("owned", ["jelly", "none", "bubble", "crown", "cap", "bow"]); ls.set("hat", "crown");
    } catch (e) {}
  }

  // ---------- темы ----------
  const THEMES = [
    { id: "garden", name: "Ночной сад", unlock: 0, bg: ["#3a1f4d", "#160b24"], board: "rgba(10,4,20,0.45)",
      colors: ["#ff6b9a", "#ffa25c", "#ffd84d", "#4fd6a0", "#4fc3f7", "#a98bff", "#ff7a6b"],
      mote: "255,226,150", deco: "flower", part: "petal", accent: "#ff6b9a", accent2: "#e04f86", soft: "255,226,180",
      t: { over: "Сад заполнен", full: "Сад расцвёл!", big: "Букет!", icon: "✿" } },
    { id: "space", name: "Космос", unlock: 300, bg: ["#0d1f45", "#03050d"], board: "rgba(0,6,24,0.55)",
      colors: ["#5ee7ff", "#7c8cff", "#c77dff", "#ff5fd2", "#ffd166", "#06d6a0", "#ff8c42"],
      mote: "210,225,255", deco: "star", part: "star", accent: "#7c8cff", accent2: "#4b56d8", soft: "190,210,255",
      t: { over: "Орбита заполнена", full: "Сверхновая!", big: "Созвездие!", icon: "★" } },
    { id: "candy", name: "Конфеты", unlock: 1000, bg: ["#ff8fbf", "#b8336f"], board: "rgba(110,10,60,0.32)",
      colors: ["#ff3d7f", "#ffb347", "#fff06a", "#6fe07a", "#58cfff", "#b98cff", "#ffffff"],
      mote: "255,255,255", deco: "swirl", part: "sprinkle", accent: "#ffffff", accent2: "#ffd1e6", soft: "255,240,248",
      t: { over: "Коробка полна", full: "Сладкий взрыв!", big: "Карамель!", icon: "🍬" } },
  ];
  let theme = THEMES.find((x) => x.id === ls.get("theme", "garden")) || THEMES[0];

  // ---------- фигуры ----------
  const rot = (s) => s[0].map((_, c) => s.map((row) => row[c]).reverse());
  const variants = (s, n = 4) => { const out = [s]; for (let i = 1; i < n; i++) out.push(rot(out[i - 1])); return out; };
  const SHAPES = [];
  function add(mat, weight, n) {
    for (const m of variants(mat, n)) {
      const cells = [];
      m.forEach((row, r) => row.forEach((v, c) => v && cells.push([r, c])));
      SHAPES.push({ cells, w: m[0].length, h: m.length, weight });
    }
  }
  add([[1]], 4, 1);
  add([[1, 1]], 5, 2);
  add([[1, 1, 1]], 6, 2);
  add([[1, 1, 1, 1]], 4, 2);
  add([[1, 1, 1, 1, 1]], 1.4, 2);
  add([[1, 1], [1, 1]], 6, 1);
  add([[1, 1, 1], [1, 1, 1], [1, 1, 1]], 0.7, 1);
  add([[1, 1, 1], [1, 1, 1]], 1.2, 2);
  add([[1, 0], [1, 1]], 3, 4);
  add([[1, 0], [1, 0], [1, 1]], 2.2, 4);
  add([[0, 1], [0, 1], [1, 1]], 2.2, 4);
  add([[1, 1, 1], [0, 1, 0]], 2.2, 4);
  add([[1, 1, 0], [0, 1, 1]], 1.3, 2);
  add([[0, 1, 1], [1, 1, 0]], 1.3, 2);
  add([[1, 0, 0], [1, 0, 0], [1, 1, 1]], 0.8, 4);
  const TOTAL_W = SHAPES.reduce((a, s) => a + s.weight, 0);

  // случайность: обычная или «зерно дня» — у всех одинаковые фигуры в задании дня
  let G = null; // текущая партия
  function rand() {
    if (!G || G.mode !== "daily") return Math.random();
    G.rng = (G.rng + 0x6d2b79f5) | 0;
    let t = G.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randomShape() {
    let x = rand() * TOTAL_W;
    for (const s of SHAPES) { x -= s.weight; if (x <= 0) return s; }
    return SHAPES[0];
  }

  // ---------- даты и задание дня ----------
  const dayKey = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const today = () => dayKey();
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
  const seedOf = (key) => { let h = 2166136261; for (const ch of key) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h | 0; };
  const dailyGoal = (key = today()) => 500 + (Math.abs(seedOf(key + "goal")) % 15) * 50; // 500–1200
  function dailyInfo() {
    const d = ls.get("daily", { last: "", streak: 0, bestDay: "", best: 0 });
    const streak = d.last === today() || d.last === yesterday() ? d.streak : 0;
    return { done: d.last === today(), streak, best: d.bestDay === today() ? d.best : 0 };
  }
  function markDailyDone() {
    const d = ls.get("daily", { last: "", streak: 0, bestDay: "", best: 0 });
    if (d.last === today()) return false;
    d.streak = d.last === yesterday() ? d.streak + 1 : 1;
    d.last = today(); ls.set("daily", d); return true;
  }
  function dailyBest(score) {
    const d = ls.get("daily", { last: "", streak: 0, bestDay: "", best: 0 });
    if (d.bestDay !== today()) { d.bestDay = today(); d.best = 0; }
    if (score > d.best) { d.best = score; ls.set("daily", d); }
  }

  // ---------- состояние ----------
  let best = ls.get("best", 0);
  // перенос рекорда из первой версии
  try { const old = +localStorage.getItem(SAVE + ".best"); if (old > best) { best = old; ls.set("best", best); } } catch (e) {}
  let muted = ls.get("mute", false);
  let scene = "menu"; // menu | themes | shop | game

  // ---------- монеты, магазин, Блумик ----------
  let coins = ls.get("coins", 0);
  const addCoins = (n) => { coins += n; ls.set("coins", coins); };
  const SKINS = [
    { id: "jelly", name: "Желе", price: 0 },
    { id: "glass", name: "Кристалл", price: 150 },
    { id: "bubble", name: "Пузыри", price: 250 },
    { id: "cookie", name: "Печенье", price: 300 },
    { id: "pixel", name: "Пиксель", price: 400 },
    { id: "neon", name: "Неон", price: 600 },
  ];
  const HATS = [
    { id: "none", name: "Без шапки", price: 0 },
    { id: "bow", name: "Бантик", price: 100 },
    { id: "cap", name: "Кепка", price: 150 },
    { id: "wreath", name: "Венок", price: 200 },
    { id: "phones", name: "Наушники", price: 300 },
    { id: "wizard", name: "Колпак мага", price: 450 },
    { id: "crown", name: "Корона", price: 800 },
  ];
  let owned = ls.get("owned", ["jelly", "none"]);
  let skin = ls.get("skin", "jelly"), hat = ls.get("hat", "none");
  let shopTab = "skins";
  // настроение Блумика
  const pal = { mood: "idle", moodT: 0, jump: 0, say: "", sayT: 0 };
  function bloomikSay(text, mood = "happy") { pal.say = text; pal.sayT = 1.8; pal.mood = mood; pal.moodT = 1.6; pal.jump = 1; }
  let gamesPlayed = ls.get("games", 0);
  // рост: очки всех партий копятся, семечко растёт в Блумика, потом Блумик набирает уровни
  const STAGES = [
    { name: "Семечко", need: 0 },
    { name: "Росток", need: 300, up: "Проклюнулся росток!" },
    { name: "Листочки", need: 900, up: "Появились листочки!" },
    { name: "Бутон", need: 1800, up: "Завязался бутон!" },
    { name: "Цветок", need: 3200, up: "Расцвёл цветок!" },
    { name: "Блумик", need: 5000, up: "Родился Блумик!" },
  ];
  const LEVEL_XP = 3000;
  let xp = ls.get("xp", Math.min(best, 2000)); // старым игрокам — фора от рекорда
  function growth(v = xp) {
    let st = 0; while (st < STAGES.length - 1 && v >= STAGES[st + 1].need) st++;
    if (st < STAGES.length - 1) {
      const a = STAGES[st].need, b = STAGES[st + 1].need;
      return { stage: st, level: 0, frac: (v - a) / (b - a), cur: v - a, span: b - a, label: STAGES[st].name };
    }
    const over = v - STAGES[st].need, level = 1 + Math.floor(over / LEVEL_XP);
    return { stage: st, level, frac: (over % LEVEL_XP) / LEVEL_XP, cur: over % LEVEL_XP, span: LEVEL_XP, label: "Блумик · ур. " + level };
  }
  const bloomikBorn = () => growth().stage >= 5;
  let growPop = 0;

  const emptyGrid = () => Array.from({ length: N }, () => Array(N).fill(0));
  function fits(shape, r, c) {
    for (const [dr, dc] of shape.cells) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N || G.grid[rr][cc]) return false;
    }
    return true;
  }
  function fitsAnywhere(shape) {
    for (let r = 0; r <= N - shape.h; r++) for (let c = 0; c <= N - shape.w; c++) if (fits(shape, r, c)) return true;
    return false;
  }
  // семечко: иногда одна клетка фигуры несёт росток — собери его линию, и он расцветёт монетами
  const newPiece = (shape) => { const color = (rand() * 7) | 0; const seed = rand() < 0.2 ? (rand() * shape.cells.length) | 0 : -1; return { shape, color, seed }; };
  // сколько линий фигура может закрыть одним ходом в лучшем месте
  function bestClear(shape) {
    let m = -1;
    for (let r = 0; r <= N - shape.h; r++) for (let c = 0; c <= N - shape.w; c++) {
      if (!fits(shape, r, c)) continue;
      const { rows, cols } = linesFor(shape, r, c);
      m = Math.max(m, rows.length + cols.length);
    }
    return m; // -1 — не влезает никуда
  }
  // Раздача. Проверяем, что набор можно поставить целиком (если играть правильно),
  // и выбираем тот, что даёт собрать линии. В «везучих» партиях фигуры ложатся точь-в-точь.
  function simulate(pieces) {
    let best = { ok: false, placed: 0, clears: 0 };
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    const saved = G.grid;
    for (const ord of orders) {
      let grid = saved.map((r) => r.slice()), placed = 0, clears = 0;
      for (const idx of ord) {
        const sh = pieces[idx].shape;
        G.grid = grid;
        let bp = null, bv = -1e9;
        for (let r = 0; r <= N - sh.h; r++) for (let c = 0; c <= N - sh.w; c++) {
          if (!fits(sh, r, c)) continue;
          const { rows, cols } = linesFor(sh, r, c);
          let touch = 0; // плотность: соседи и стенки
          for (const [dr, dc] of sh.cells) for (const [ar, ac] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const rr2 = r + dr + ar, cc2 = c + dc + ac;
            if (rr2 < 0 || cc2 < 0 || rr2 >= N || cc2 >= N || grid[rr2][cc2]) touch++;
          }
          const v = (rows.length + cols.length) * 100 + touch;
          if (v > bv) { bv = v; bp = { r, c, rows, cols }; }
        }
        if (!bp) break;
        grid = grid.map((row) => row.slice());
        for (const [dr, dc] of sh.cells) grid[bp.r + dr][bp.c + dc] = 1;
        for (const rw of bp.rows) grid[rw].fill(0);
        for (const cl of bp.cols) for (let k = 0; k < N; k++) grid[k][cl] = 0;
        clears += bp.rows.length + bp.cols.length; placed++;
      }
      if (placed > best.placed || (placed === best.placed && clears > best.clears)) best = { ok: placed === 3, placed, clears };
      if (best.ok && best.clears >= 3) break;
    }
    G.grid = saved;
    return best;
  }
  function genTray() {
    const filled = G.grid.reduce((a, row) => a + row.filter(Boolean).length, 0) / (N * N);
    // плавная сложность: сначала щедро, с ростом счёта иногда выдаём обычный случайный набор
    const pressure = G.lucky ? Math.min(0.45, Math.max(0, (G.score - 6000) / 12000)) : Math.min(0.6, Math.max(0, (G.score - 2500) / 7000));
    const tries = rand() < pressure ? 1 : G.lucky ? 26 : filled > 0.45 || G.sinceClear >= 2 ? 20 : 12;
    let best_ = null, bestV = -1e9;
    for (let t = 0; t < tries; t++) {
      const pieces = [newPiece(randomShape()), newPiece(randomShape()), newPiece(randomShape())];
      const sim = simulate(pieces);
      const big = pieces.reduce((a, p) => a + p.shape.cells.length, 0);
      let value = sim.ok ? 1000 : sim.placed * 100;
      value += sim.clears * (G.lucky ? 60 : 25) + (filled > 0.5 ? -big * 4 : big) + rand() * 20;
      if (value > bestV) { bestV = value; best_ = pieces; }
    }
    G.tray = best_;
    if (!G.tray.some((p) => fitsAnywhere(p.shape))) {
      const small = SHAPES.filter((s) => s.cells.length <= 2 && fitsAnywhere(s));
      if (small.length) G.tray[0] = newPiece(small[(rand() * small.length) | 0]);
    }
  }
  function startGame(mode, fresh) {
    scene = "game"; overT = -1; banner = null; vanish.length = 0; parts.length = 0; floats.length = 0; blossoms.length = 0; rings.length = 0; heat = 0;
    if (!fresh && load(mode)) return;
    G = { mode, grid: emptyGrid(), tray: [], score: 0, streak: 0, sinceClear: 0, over: false, moves: 0,
      rng: mode === "daily" ? seedOf(today()) : 0, date: today(), goal: mode === "daily" ? dailyGoal() : 0, goalHit: false,
      seeds: emptyGrid(), earned: 0, blooms: 0, revived: false, doubled: false };
    G.feverOrder = FEVER_KEYS.slice().sort(() => Math.random() - 0.5);
    G.lucky = mode === "classic" ? Math.random() < 0.3 || gamesPlayed < 2 : rand() < 0.3;
    gamesPlayed++; ls.set("games", gamesPlayed); pal.mood = "idle";
    shownScore = 0; genTray(); save();
    if (mode === "daily") showBanner("Цель дня", G.goal + " очков");
  }
  function save() {
    if (!G) return;
    const t = G.tray.map((p) => p && { i: SHAPES.indexOf(p.shape), c: p.color, s: p.seed });
    ls.set("game." + G.mode, { ...G, tray: t });
  }
  function load(mode) {
    const s = ls.get("game." + mode, null);
    if (!s || s.over || (mode === "daily" && s.date !== today())) return false;
    G = { earned: 0, blooms: 0, revived: false, doubled: false, ...s, tray: s.tray.map((p) => p && SHAPES[p.i] ? { shape: SHAPES[p.i], color: p.c, seed: p.s ?? -1 } : null) };
    if (!G.seeds) G.seeds = emptyGrid();
    if (!G.tray.some((x) => x && fitsAnywhere(x.shape))) return false;
    shownScore = G.score;
    return true;
  }
  const hasSave = (mode) => { const s = ls.get("game." + mode, null); return !!(s && !s.over && s.score > 0 && (mode !== "daily" || s.date === today())); };

  // ---------- звук ----------
  let actx = null;
  function audio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (actx.state === "suspended") actx.resume();
    return actx;
  }
  function tone(f, dur, type = "sine", vol = 0.12, delay = 0) {
    if (muted || !isFinite(f)) return;
    const a = audio(); if (!a) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  // звуки из файлов (sounds/*.mp3); пока не загрузились — синтезированная замена
  const SND = {}, SND_FILES = ["click", "place", "sparkle", "combo", "win", "sweets", "wow"];
  let sndLoading = false;
  function loadSounds() {
    const a = audio(); if (!a || sndLoading) return; sndLoading = true;
    for (const n of SND_FILES) {
      fetch("sounds/" + n + ".mp3").then((r) => r.arrayBuffer()).then((buf) => a.decodeAudioData(buf)).then((b) => { SND[n] = b; }).catch(() => {});
    }
  }
  function play(name, vol = 0.6, maxDur = 0, rate = 1) {
    if (muted) return true;
    const a = audio(), b = SND[name]; if (!a || !b) return false;
    try {
      const src = a.createBufferSource(), g = a.createGain(), t = a.currentTime;
      src.buffer = b; src.playbackRate.value = rate;
      g.gain.setValueAtTime(vol, t);
      src.connect(g).connect(a.destination); src.start(t);
      if (maxDur) { g.gain.setValueAtTime(vol, t + maxDur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + maxDur); src.stop(t + maxDur + 0.05); }
    } catch (e) { return false; }
    return true;
  }
  // тихая фоновая музыка: медленные мягкие аккорды, чтобы игра расслабляла
  const CHORDS = [[261.63, 329.63, 392, 493.88], [220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [196, 246.94, 293.66, 392]];
  let musicNext = 0, musicStep = 0, musicOn = ls.get("music", true), musicGain = null;
  function musicOut() {
    if (!musicGain) { musicGain = actx.createGain(); musicGain.connect(actx.destination); }
    return musicGain;
  }
  function setMusic(on) {
    musicOn = on; ls.set("music", on);
    if (actx && musicGain) { const t = actx.currentTime; musicGain.gain.cancelScheduledValues(t); musicGain.gain.setValueAtTime(musicGain.gain.value, t); musicGain.gain.linearRampToValueAtTime(on ? 1 : 0, t + 0.4); }
    if (on && actx) musicNext = actx.currentTime;
  }
  function pad(f, t, dur, vol) {
    const a = actx, o = a.createOscillator(), g = a.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(musicOut()); o.start(t); o.stop(t + dur + 0.05);
  }
  function musicTick() {
    if (muted || !musicOn || !actx || actx.state !== "running") return;
    const t = actx.currentTime; if (t < musicNext) return;
    const ch = CHORDS[musicStep++ % CHORDS.length];
    ch.forEach((f, i) => pad(f / 2, t + i * 0.12, 4.6, 0.016));
    if (Math.random() < 0.7) pad(ch[(Math.random() * 4) | 0] * 2, t + 1 + Math.random() * 1.5, 1.8, 0.01);
    musicNext = t + 4;
  }
  const sfx = {
    tap() { play("click", 0.5) || tone(520, 0.05, "sine", 0.06); },
    pick() { play("click", 0.35, 0, 1.15) || tone(660, 0.04, "sine", 0.05); },
    place() { play("place", 0.55, 0.5) || (tone(196, 0.09, "triangle", 0.16), tone(392, 0.05, "sine", 0.05, 0.01)); },
    bad() { tone(140, 0.12, "sawtooth", 0.04); },
    clear(lines, st) {
      if (play("sparkle", 0.55, 1.3, Math.min(1.35, 1 + (st - 1) * 0.06))) { if (st > 1) play("combo", 0.45, 1.6); return; }
      const base = 523.25 * Math.pow(2, Math.min(st - 1, 7) / 12);
      for (let i = 0; i < Math.min(3 + lines, PENTA.length); i++) tone(base * Math.pow(2, PENTA[i] / 12), 0.25, "sine", 0.09, i * 0.055);
    },
    coin() { play("win", 0.5) || tone(1320, 0.12, "triangle", 0.08); },
    win() { play("sweets", 0.7) || [0, 4, 7, 12, 16].forEach((s, i) => tone(523.25 * Math.pow(2, s / 12), 0.3, "triangle", 0.1, i * 0.08)); },
    over() { play("wow", 0.6, 2.2) || [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, "triangle", 0.1, i * 0.16)); },
  };

  // ---------- экран ----------
  const cv = document.getElementById("c"), ctx = cv.getContext("2d");
  let W, H, dpr, cell, B, bx, by, hudY, trayY, trayH, potY;
  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colW = Math.min(W * 0.94, 560);
    cell = Math.min(colW / N, H / 15.2);
    B = cell * N;
    const y0 = Math.max(6, (H - cell * 14.6) / 2);
    hudY = y0; by = y0 + cell * 2.6; bx = (W - B) / 2;
    trayY = by + B + cell * 0.6; trayH = cell * 3.4;
    potY = hudY + cell * 2.4; // горшок — слева от счёта
  }
  window.addEventListener("resize", layout);

  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function hslHex(h, sat, l) {
    sat /= 100; l /= 100;
    const f = (n) => { const k = (n + h / 30) % 12, a = sat * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return "#" + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  // «жар» комбо меняет блоки: ×3 — золотой блеск, ×5 — радуга, ×8 — неон
  const feverTier = () => (!G || G.over ? 0 : G.streak >= 8 ? 3 : G.streak >= 5 ? 2 : G.streak >= 3 ? 1 : 0);
  let sweepT = 9;
  // режимы «жара»: на ×3, ×5, ×8 меняются фон и блоки; порядок режимов в каждой партии свой
  const FEVER = {
    moon: { name: "Лунная ночь", bg: ["#22325e", "#070b1c"], skin: "jelly", deco: "moon",
      pal: ["#dfe8ff", "#a9c1ff", "#8fd3ff", "#c9b8ff", "#ffe9a8", "#b5f0ff", "#f2c6ff"] },
    space: { name: "Открытый космос", bg: ["#3a1466", "#05020f"], skin: "neon", deco: "nebula", rainbow: true },
    bloom: { name: "Цветение", bg: ["#ffc2d4", "#b35c86"], skin: "bubble", deco: "petals",
      pal: ["#ff7aa8", "#ffb3c1", "#ffd6a5", "#fdffb6", "#caffbf", "#9bf6ff", "#bdb2ff"] },
    ocean: { name: "Океан", bg: ["#0f6f8f", "#031a2e"], skin: "jelly", deco: "bubbles",
      pal: ["#ff8f70", "#ffd166", "#06d6a0", "#4cc9f0", "#80ffdb", "#f78fb3", "#b8f2e6"] },
  };
  const FEVER_KEYS = Object.keys(FEVER);
  const feverScene = () => { const t = feverTier(); return t && G ? FEVER[(G.feverOrder || FEVER_KEYS)[t - 1]] : null; };
  let feverMix = 0, feverShown = null;
  // как выглядит блок цвета ci сейчас (с учётом режима)
  function lookColor(ci, r, c, T) {
    const f = feverScene();
    if (!f) return theme.colors[ci];
    if (f.rainbow) return hslHex(((r + c) * 28 + T * 70) % 360, 90, 64);
    return f.pal[ci % 7];
  }
  const lookSkin = () => { const f = feverScene(); return f ? f.skin : skin; };
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  function starPath(cx, cy, r, inner = 0.45, pts = 5) {
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / pts, rad = i % 2 ? r * inner : r;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.closePath();
  }
  function block(x, y, s, color, alpha = 1, th = theme, sk = skin) {
    const p = s * 0.06, r = s * 0.22;
    ctx.globalAlpha = alpha;
    if (sk === "glass") {
      ctx.fillStyle = shade(color, -0.2); ctx.globalAlpha = alpha * 0.55; rr(x + p, y + p, s - 2 * p, s - 2 * p, s * 0.12); ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = s * 0.06; ctx.strokeStyle = shade(color, 0.45); rr(x + p * 1.5, y + p * 1.5, s - 3 * p, s - 3 * p, s * 0.1); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath(); ctx.moveTo(x + s * 0.2, y + s * 0.2); ctx.lineTo(x + s * 0.55, y + s * 0.2); ctx.lineTo(x + s * 0.2, y + s * 0.55); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)"; starPath(x + s * 0.7, y + s * 0.68, s * 0.08, 0.3, 4); ctx.fill();
    } else if (sk === "bubble") {
      const cx = x + s / 2, cy = y + s / 2, R = s * 0.44;
      const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      g.addColorStop(0, shade(color, 0.55)); g.addColorStop(0.7, color); g.addColorStop(1, shade(color, -0.3));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.beginPath(); ctx.ellipse(cx - R * 0.35, cy - R * 0.4, R * 0.22, R * 0.13, -0.6, 0, 6.283); ctx.fill();
    } else if (sk === "cookie") {
      ctx.fillStyle = shade(color, -0.45); rr(x + p, y + p + s * 0.05, s - 2 * p, s - 2 * p, r * 1.4); ctx.fill();
      ctx.fillStyle = shade(color, -0.08); rr(x + p, y + p, s - 2 * p, s - 2 * p - s * 0.05, r * 1.4); ctx.fill();
      ctx.fillStyle = shade(color, 0.3); rr(x + s * 0.16, y + s * 0.14, s * 0.68, s * 0.6, r); ctx.fill();
      ctx.fillStyle = shade(color, -0.5);
      for (const [u, v] of [[0.32, 0.32], [0.62, 0.3], [0.45, 0.55], [0.7, 0.58], [0.28, 0.62]]) { ctx.beginPath(); ctx.arc(x + s * u, y + s * v, s * 0.045, 0, 6.283); ctx.fill(); }
    } else if (sk === "pixel") {
      const q = s * 0.12;
      ctx.fillStyle = shade(color, -0.4); ctx.fillRect(x + p, y + p, s - 2 * p, s - 2 * p);
      ctx.fillStyle = color; ctx.fillRect(x + p + q, y + p + q, s - 2 * p - 2 * q, s - 2 * p - 2 * q);
      ctx.fillStyle = shade(color, 0.45); ctx.fillRect(x + p, y + p, s - 2 * p - q, q); ctx.fillRect(x + p, y + p, q, s - 2 * p - q);
      ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillRect(x + p + q, y + p + q, q, q);
    } else if (sk === "neon") {
      ctx.fillStyle = "rgba(8,4,20,0.85)"; rr(x + p, y + p, s - 2 * p, s - 2 * p, r); ctx.fill();
      ctx.shadowColor = color; ctx.shadowBlur = s * 0.35;
      ctx.lineWidth = s * 0.08; ctx.strokeStyle = shade(color, 0.3); rr(x + p * 2, y + p * 2, s - 4 * p, s - 4 * p, r * 0.8); ctx.stroke();
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
      ctx.fillStyle = shade(color, 0.5); ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.07, 0, 6.283); ctx.fill();
    } else {
      ctx.fillStyle = shade(color, -0.35); rr(x + p, y + p + s * 0.04, s - 2 * p, s - 2 * p, r); ctx.fill();
      const g = ctx.createLinearGradient(0, y, 0, y + s);
      g.addColorStop(0, shade(color, 0.25)); g.addColorStop(1, color);
      ctx.fillStyle = g; rr(x + p, y + p, s - 2 * p, s - 2 * p - s * 0.04, r); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)"; rr(x + s * 0.2, y + s * 0.15, s * 0.42, s * 0.14, s * 0.07); ctx.fill();
      const cx = x + s * 0.66, cy = y + s * 0.62;
      if (th.deco === "flower") {
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        const pr = s * 0.07;
        for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * pr, cy + Math.sin(a) * pr, pr * 0.75, 0, 6.283); ctx.fill(); }
      } else if (th.deco === "star") {
        ctx.fillStyle = "rgba(255,255,255,0.4)"; starPath(cx, cy, s * 0.13, 0.42); ctx.fill();
      } else {
        ctx.strokeStyle = color === "#ffffff" ? "rgba(255,61,127,0.45)" : "rgba(255,255,255,0.5)";
        ctx.lineWidth = s * 0.06; ctx.lineCap = "round";
        ctx.beginPath(); ctx.arc(cx, cy, s * 0.11, 0.3, 5.2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, s * 0.04, 0.3, 5.2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  // росток на блоке
  function sprout(x, y, s, T, alpha = 1) {
    const cx = x + s / 2, base = y + s * 0.72, sw = Math.sin(T * 3 + x * 0.05) * s * 0.04;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(20,40,10,0.35)"; ctx.beginPath(); ctx.ellipse(cx, base + s * 0.02, s * 0.2, s * 0.07, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "#2f9e44"; ctx.lineWidth = s * 0.07; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx, base - s * 0.2, cx + sw, base - s * 0.36); ctx.stroke();
    ctx.fillStyle = "#69db7c";
    ctx.beginPath(); ctx.ellipse(cx - s * 0.12 + sw, base - s * 0.34, s * 0.13, s * 0.07, -0.6, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + s * 0.12 + sw, base - s * 0.4, s * 0.13, s * 0.07, 0.6, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function coinIcon(x, y, r) {
    ctx.fillStyle = "#c98a12"; ctx.beginPath(); ctx.arc(x, y + r * 0.12, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#ffd84d"; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#fff3b0"; starPath(x, y, r * 0.55, 0.45, 5); ctx.fill();
  }
  function coinPill(x, y, h, amount) { // x — правый край
    ctx.font = `800 ${h * 0.5}px ${FONT}`;
    const tw = ctx.measureText(amount).width, w = tw + h * 1.45;
    ctx.fillStyle = "rgba(0,0,0,0.28)"; rr(x - w, y, w, h, h / 2); ctx.fill();
    coinIcon(x - w + h * 0.5, y + h / 2, h * 0.32);
    ctx.fillStyle = "#ffe48a"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(amount, x - w + h * 0.95, y + h / 2 + 1);
    ctx.textAlign = "center";
    return w;
  }

  // ---------- Блумик ----------
  function drawHat(id, cx, top, s, T) {
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (id === "bow") {
      ctx.fillStyle = "#ff5c8a";
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * s * 0.22, top + s * 0.06); ctx.lineTo(cx + d * s * 0.04, top + s * 0.14); ctx.lineTo(cx + d * s * 0.22, top + s * 0.24); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = "#ff8fb0"; ctx.beginPath(); ctx.arc(cx + s * 0.22 - s * 0.22, top + s * 0.15, s * 0.06, 0, 6.283); ctx.fill();
    } else if (id === "cap") {
      ctx.fillStyle = "#3b82f6"; ctx.beginPath(); ctx.ellipse(cx, top + s * 0.17, s * 0.3, s * 0.2, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = "#2563eb"; ctx.beginPath(); ctx.ellipse(cx + s * 0.26, top + s * 0.17, s * 0.24, s * 0.06, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx, top - s * 0.03, s * 0.04, 0, 6.283); ctx.fill();
    } else if (id === "wreath") {
      const cols = ["#ff6b9a", "#ffd84d", "#a98bff", "#4fc3f7", "#ffa25c"];
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + (i / 6) * Math.PI, px = cx + Math.cos(a) * s * 0.34, py = top + s * 0.2 + Math.sin(a) * s * 0.1;
        ctx.fillStyle = "#3fae5a"; ctx.beginPath(); ctx.ellipse(px, py + s * 0.03, s * 0.07, s * 0.04, a, 0, 6.283); ctx.fill();
        ctx.fillStyle = cols[i % 5]; ctx.beginPath(); ctx.arc(px, py, s * 0.055, 0, 6.283); ctx.fill();
      }
    } else if (id === "phones") {
      ctx.strokeStyle = "#333a56"; ctx.lineWidth = s * 0.06;
      ctx.beginPath(); ctx.arc(cx, top + s * 0.3, s * 0.4, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      for (const d of [-1, 1]) { ctx.fillStyle = "#ff5c8a"; rr(cx + d * s * 0.4 - s * 0.08, top + s * 0.26, s * 0.16, s * 0.24, s * 0.07); ctx.fill(); }
    } else if (id === "wizard") {
      ctx.fillStyle = "#6d4bd8"; ctx.beginPath(); ctx.moveTo(cx - s * 0.3, top + s * 0.16); ctx.quadraticCurveTo(cx + s * 0.05, top - s * 0.2, cx + s * 0.18 + Math.sin(T * 2) * s * 0.04, top - s * 0.48); ctx.lineTo(cx + s * 0.3, top + s * 0.16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#4b2fb0"; ctx.beginPath(); ctx.ellipse(cx, top + s * 0.16, s * 0.38, s * 0.07, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#ffd84d"; starPath(cx - s * 0.02, top - s * 0.04, s * 0.07, 0.45); ctx.fill();
    } else if (id === "crown") {
      ctx.fillStyle = "#ffcc33"; ctx.beginPath(); ctx.moveTo(cx - s * 0.26, top + s * 0.18);
      ctx.lineTo(cx - s * 0.28, top - s * 0.1); ctx.lineTo(cx - s * 0.13, top + s * 0.04); ctx.lineTo(cx, top - s * 0.16); ctx.lineTo(cx + s * 0.13, top + s * 0.04); ctx.lineTo(cx + s * 0.28, top - s * 0.1); ctx.lineTo(cx + s * 0.26, top + s * 0.18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ff4d6d"; ctx.beginPath(); ctx.arc(cx, top + s * 0.08, s * 0.045, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#4fc3f7"; ctx.beginPath(); ctx.arc(cx - s * 0.15, top + s * 0.1, s * 0.03, 0, 6.283); ctx.arc(cx + s * 0.15, top + s * 0.1, s * 0.03, 0, 6.283); ctx.fill();
    }
  }
  // Блумик — живой бутон, талисман игры. cx — центр, base — линия «земли», s — размер
  function drawBloomik(cx, base, s, T, mood = pal.mood, hatId = bloomikBorn() ? hat : "none") {
    const jump = mood === "happy" ? Math.abs(Math.sin(T * 9)) * s * 0.12 * Math.max(0.3, pal.jump) : 0;
    const breathe = 1 + Math.sin(T * 2.5) * 0.025;
    const y = base - jump, bw = s * 0.46 * breathe, bh = s * 0.4 / breathe, cy = y - bh;
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(cx, base + s * 0.02, s * 0.36, s * 0.06, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#2f9e44";
    ctx.beginPath(); ctx.ellipse(cx - s * 0.18, y - s * 0.02, s * 0.11, s * 0.06, 0, 0, 6.283); ctx.ellipse(cx + s * 0.18, y - s * 0.02, s * 0.11, s * 0.06, 0, 0, 6.283); ctx.fill();
    const top = cy - bh;
    if (hatId !== "crown" && hatId !== "wizard" && hatId !== "cap") {
      const sw = Math.sin(T * 2) * s * 0.03;
      ctx.strokeStyle = "#2f9e44"; ctx.lineWidth = s * 0.05; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx, top + s * 0.04); ctx.quadraticCurveTo(cx, top - s * 0.1, cx + sw, top - s * 0.16); ctx.stroke();
      ctx.fillStyle = theme.colors[0]; for (let i = 0; i < 5; i++) { const a = i * 1.2566 + T * 0.5; ctx.beginPath(); ctx.arc(cx + sw + Math.cos(a) * s * 0.06, top - s * 0.18 + Math.sin(a) * s * 0.06, s * 0.05, 0, 6.283); ctx.fill(); }
      ctx.fillStyle = "#ffd84d"; ctx.beginPath(); ctx.arc(cx + sw, top - s * 0.18, s * 0.04, 0, 6.283); ctx.fill();
    }
    const g = ctx.createRadialGradient(cx - bw * 0.3, cy - bh * 0.4, bw * 0.1, cx, cy, bw * 1.1);
    g.addColorStop(0, "#c3fab0"); g.addColorStop(1, "#4cc26a");
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, bw, bh, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#6fd889";
    ctx.beginPath(); ctx.ellipse(cx - bw * 0.95, cy + bh * 0.1, s * 0.12, s * 0.06, 0.9 + Math.sin(T * 3) * 0.2, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + bw * 0.95, cy + bh * 0.1, s * 0.12, s * 0.06, -0.9 - Math.sin(T * 3) * 0.2, 0, 6.283); ctx.fill();
    const ex = s * 0.15, ey = cy - bh * 0.1, blink = Math.sin(T * 1.3) > 0.985;
    ctx.fillStyle = "#1e2a1e"; ctx.strokeStyle = "#1e2a1e"; ctx.lineWidth = s * 0.04; ctx.lineCap = "round";
    if (mood === "happy") {
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + d * ex, ey + s * 0.02, s * 0.06, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    } else if (blink) {
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * ex - s * 0.05, ey); ctx.lineTo(cx + d * ex + s * 0.05, ey); ctx.stroke(); }
    } else {
      for (const d of [-1, 1]) {
        ctx.fillStyle = "#1e2a1e"; ctx.beginPath(); ctx.ellipse(cx + d * ex, ey, s * 0.055, s * 0.075, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx + d * ex - s * 0.018, ey - s * 0.028, s * 0.02, 0, 6.283); ctx.fill();
      }
      if (mood === "sad") { ctx.strokeStyle = "#1e2a1e"; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * ex - s * 0.06, ey - s * 0.1 - d * s * 0.02); ctx.lineTo(cx + d * ex + s * 0.05, ey - s * 0.1 + d * s * 0.02); ctx.stroke(); } }
    }
    ctx.fillStyle = "rgba(255,120,150,0.55)"; ctx.beginPath(); ctx.ellipse(cx - s * 0.26, ey + s * 0.09, s * 0.06, s * 0.035, 0, 0, 6.283); ctx.ellipse(cx + s * 0.26, ey + s * 0.09, s * 0.06, s * 0.035, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "#1e2a1e"; ctx.lineWidth = s * 0.035;
    ctx.beginPath();
    if (mood === "sad") ctx.arc(cx, ey + s * 0.2, s * 0.06, Math.PI * 1.2, Math.PI * 1.8);
    else if (mood === "happy") { ctx.fillStyle = "#c2255c"; ctx.arc(cx, ey + s * 0.1, s * 0.07, 0, Math.PI); ctx.closePath(); ctx.fill(); }
    else ctx.arc(cx, ey + s * 0.1, s * 0.05, 0.2, Math.PI - 0.2);
    ctx.stroke();
    drawHat(hatId, cx, top - s * 0.02, s, T);
  }
  // ---------- горшок и растение ----------
  function leaf(x, y, len, ang, col = "#5fcf72") {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -len * 0.45, len, 0); ctx.quadraticCurveTo(len * 0.5, len * 0.45, 0, 0); ctx.fill();
    ctx.strokeStyle = "rgba(20,90,40,0.5)"; ctx.lineWidth = len * 0.06; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.8, 0); ctx.stroke();
    ctx.restore();
  }
  function stem(cx, soil, hgt, T, s) {
    const sw = Math.sin(T * 1.8) * s * 0.03;
    ctx.strokeStyle = "#2f9e44"; ctx.lineWidth = s * 0.05; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, soil); ctx.quadraticCurveTo(cx - s * 0.04, soil - hgt * 0.5, cx + sw, soil - hgt); ctx.stroke();
    return cx + sw;
  }
  // cx — центр, base — низ горшка, s — размер; растение по стадии роста
  function drawGrowth(cx, base, s, T, mood, g = growth()) {
    const pop = 1 + growPop * 0.12 * Math.sin(T * 18);
    ctx.save(); ctx.translate(cx, base); ctx.scale(pop, pop); ctx.translate(-cx, -base);
    const pw = s * 0.62, ph = s * 0.4, rim = s * 0.11, soil = base - ph - rim * 0.85;
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(cx, base + s * 0.02, pw * 0.55, s * 0.05, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#4a2c1c"; ctx.beginPath(); ctx.ellipse(cx, soil, pw * 0.48, rim * 0.5, 0, 0, 6.283); ctx.fill();
    const gk = 0.55 + 0.45 * g.frac; // внутри стадии растение подрастает
    const st = g.stage;
    if (st === 0) {
      const wob = Math.sin(T * 3) * 0.15;
      ctx.save(); ctx.translate(cx, soil - s * 0.05); ctx.rotate(wob);
      ctx.fillStyle = "#8a5a2b"; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.09 * gk + s * 0.03, s * 0.06 * gk + s * 0.02, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#c08550"; ctx.beginPath(); ctx.ellipse(-s * 0.025, -s * 0.02, s * 0.035, s * 0.018, -0.4, 0, 6.283); ctx.fill();
      if (g.frac > 0.5) { ctx.fillStyle = "#69db7c"; ctx.beginPath(); ctx.ellipse(s * 0.02, -s * 0.07 * gk, s * 0.03, s * 0.05 * (g.frac - 0.4), 0.3, 0, 6.283); ctx.fill(); }
      ctx.restore();
    } else if (st <= 4) {
      const hgt = s * [0, 0.22, 0.38, 0.5, 0.56][st] * gk;
      const tx = stem(cx, soil, hgt, T, s), ty = soil - hgt;
      const ls_ = s * (0.12 + st * 0.03) * gk;
      leaf(cx, soil - hgt * 0.35, ls_, -0.5 - Math.sin(T * 2) * 0.08);
      leaf(cx, soil - hgt * 0.4, ls_, Math.PI + 0.5 + Math.sin(T * 2) * 0.08);
      if (st >= 2) { leaf(cx, soil - hgt * 0.7, ls_ * 0.8, -0.8, "#74e08a"); leaf(cx, soil - hgt * 0.72, ls_ * 0.8, Math.PI + 0.8, "#74e08a"); }
      if (st === 1) { leaf(tx, ty, s * 0.09 * gk, -1.2, "#8ff0a0"); leaf(tx, ty, s * 0.09 * gk, Math.PI + 1.2, "#8ff0a0"); }
      if (st === 3) {
        const br = s * 0.1 * gk + s * 0.03;
        ctx.fillStyle = "#3fae5a"; ctx.beginPath(); ctx.ellipse(tx, ty + br * 0.2, br * 0.75, br * 0.45, 0, 0, Math.PI); ctx.fill();
        ctx.fillStyle = theme.colors[0]; ctx.beginPath(); ctx.moveTo(tx - br * 0.6, ty); ctx.quadraticCurveTo(tx - br * 0.6, ty - br * 1.2, tx, ty - br * 1.6); ctx.quadraticCurveTo(tx + br * 0.6, ty - br * 1.2, tx + br * 0.6, ty); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.ellipse(tx - br * 0.2, ty - br * 0.8, br * 0.12, br * 0.4, 0.2, 0, 6.283); ctx.fill();
      }
      if (st === 4) {
        const fr = s * 0.17 * gk + s * 0.04;
        for (let i = 0; i < 6; i++) { const a = i * 1.047 + Math.sin(T) * 0.1; ctx.fillStyle = theme.colors[i % 2 ? 0 : 5]; ctx.beginPath(); ctx.ellipse(tx + Math.cos(a) * fr * 0.62, ty + Math.sin(a) * fr * 0.62, fr * 0.5, fr * 0.3, a, 0, 6.283); ctx.fill(); }
        ctx.fillStyle = "#ffd84d"; ctx.beginPath(); ctx.arc(tx, ty, fr * 0.42, 0, 6.283); ctx.fill();
        // внутри цветка спит будущий Блумик
        ctx.strokeStyle = "#7a5200"; ctx.lineWidth = fr * 0.07; ctx.lineCap = "round";
        for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(tx + d * fr * 0.15, ty - fr * 0.02, fr * 0.08, 0.2, Math.PI - 0.2); ctx.stroke(); }
        ctx.fillStyle = "rgba(255,120,150,0.6)"; ctx.beginPath(); ctx.arc(tx - fr * 0.25, ty + fr * 0.12, fr * 0.06, 0, 6.283); ctx.arc(tx + fr * 0.25, ty + fr * 0.12, fr * 0.06, 0, 6.283); ctx.fill();
      }
    } else {
      drawBloomik(cx, soil + s * 0.06, s * (0.8 + Math.min(0.25, g.level * 0.025)), T, mood || pal.mood);
    }
    // горшок поверх
    const pg = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0);
    pg.addColorStop(0, "#c8643f"); pg.addColorStop(0.5, "#e07a50"); pg.addColorStop(1, "#a94f30");
    ctx.fillStyle = pg; ctx.beginPath();
    ctx.moveTo(cx - pw / 2, base - ph); ctx.lineTo(cx + pw / 2, base - ph); ctx.lineTo(cx + pw * 0.38, base); ctx.lineTo(cx - pw * 0.38, base); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e8875a"; rr(cx - pw * 0.56, base - ph - rim, pw * 1.12, rim * 1.25, rim * 0.5); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)"; rr(cx - pw * 0.5, base - ph - rim * 0.85, pw * 0.5, rim * 0.3, rim * 0.15); ctx.fill();
    ctx.fillStyle = theme.colors[3]; for (const d of [-1, 0, 1]) { ctx.beginPath(); ctx.arc(cx + d * pw * 0.22, base - ph * 0.45, s * 0.03, 0, 6.283); ctx.fill(); }
    ctx.restore();
  }
  function speech(text, x, y, s, side) { // облачко с хвостиком к (x, y); side — облачко справа от точки
    ctx.font = `800 ${s}px ${FONT}`;
    const w = ctx.measureText(text).width + s * 1.2, h = s * 1.8;
    const a = Math.min(1, pal.sayT * 4); ctx.globalAlpha = a;
    let lx, ly;
    if (side === "down") { lx = Math.max(4, x - s * 1.2); ly = y + s * 0.5; }
    else if (side) { lx = Math.min(x + s * 0.6, W - w - 4); ly = y - h / 2; }
    else { lx = Math.min(Math.max(8, x - s), W - w - 8); ly = y - h - s * 0.5; }
    ctx.fillStyle = "#fff"; rr(lx, ly, w, h, h / 2); ctx.fill();
    ctx.beginPath();
    if (side === "down") { ctx.moveTo(x, y); ctx.lineTo(x - s * 0.3, ly + 1); ctx.lineTo(x + s * 0.5, ly + 1); }
    else if (side) { ctx.moveTo(x, y + s * 0.3); ctx.lineTo(lx + 1, ly + h * 0.3); ctx.lineTo(lx + 1, ly + h * 0.75); }
    else { ctx.moveTo(x, y); ctx.lineTo(x + s * 0.2, ly + h - 1); ctx.lineTo(x + s * 0.9, ly + h - 1); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#3a1f4d"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, lx + w / 2, ly + h / 2 + 1);
    ctx.globalAlpha = 1;
  }

  // ---------- эффекты ----------
  const parts = [], floats = [], vanish = [], blossoms = [], rings = [];
  let heat = 0, multPop = 0;
  let shake = 0, shownScore = 0, flash = 0;
  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, sp = (1 + Math.random() * 3.5) * cell * 0.05;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - cell * 0.05, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
        life: 1, decay: 0.012 + Math.random() * 0.015, color, size: cell * (0.12 + Math.random() * 0.12) });
    }
  }
  function floatText(text, x, y, color = "#fff", size = 1) { floats.push({ text, x, y, color, size, life: 1 }); }
  // плашка: одна крупная надпись за раз, с пружинкой появления
  let banner = null;
  function showBanner(text, sub = "", color = theme.accent) { banner = { text, sub, color: color[0] === "#" ? color : theme.accent, t: 0 }; }
  function drawBanner(dt) {
    if (!banner) return;
    const b = banner; b.t += dt;
    const D = 1.6; if (b.t > D) { banner = null; return; }
    const k = Math.min(1, b.t / 0.32), c1 = 1.70158, c3 = c1 + 1;
    const pop = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); // easeOutBack
    const out = Math.max(0, (b.t - (D - 0.35)) / 0.35);
    const u = cell || 40, cy = (by || H * 0.3) + (B || W) * 0.36 - out * u * 0.8;
    ctx.save(); ctx.globalAlpha = 1 - out;
    ctx.translate(W / 2, cy); ctx.scale(pop, pop); ctx.rotate(Math.sin(b.t * 10) * 0.04 * (1 - k));
    ctx.font = `900 ${u * 0.62}px ${FONT_D}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const tw = ctx.measureText(b.text).width, w = Math.min(W * 0.92, tw + u * 1.3), h = u * 1.15;
    ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = u * 0.4; ctx.shadowOffsetY = u * 0.12;
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, shade(b.color, 0.25)); g.addColorStop(1, shade(b.color, -0.3));
    ctx.fillStyle = g; rr(-w / 2, -h / 2, w, h, h / 2); ctx.fill();
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = "rgba(255,255,255,0.28)"; rr(-w / 2 + u * 0.25, -h / 2 + u * 0.1, w - u * 0.5, h * 0.32, h * 0.16); ctx.fill();
    ctx.lineWidth = u * 0.06; ctx.strokeStyle = "rgba(255,255,255,0.85)"; rr(-w / 2, -h / 2, w, h, h / 2); ctx.stroke();
    const sc = Math.min(1, (w - u * 0.6) / tw);
    ctx.save(); ctx.scale(sc, sc);
    ctx.lineWidth = u * 0.12; ctx.strokeStyle = shade(b.color, -0.55); ctx.strokeText(b.text, 0, u * 0.03);
    ctx.fillStyle = "#fff"; ctx.fillText(b.text, 0, u * 0.03);
    ctx.restore();
    if (b.sub) {
      ctx.font = `800 ${u * 0.32}px ${FONT}`;
      const sw = ctx.measureText(b.sub).width + u * 0.7;
      ctx.fillStyle = "rgba(20,8,30,0.75)"; rr(-sw / 2, h / 2 + u * 0.12, sw, u * 0.55, u * 0.27); ctx.fill();
      ctx.fillStyle = "#ffe48a"; ctx.fillText(b.sub, 0, h / 2 + u * 0.4);
    }
    ctx.restore();
  }

  // ---------- ход ----------
  let drag = null;
  function dropPos(d) {
    const s = G.tray[d.i].shape;
    const left = d.x - (s.w * cell) / 2, top = d.y - d.lift - (s.h * cell) / 2;
    return { r: Math.round((top - by) / cell), c: Math.round((left - bx) / cell) };
  }
  function linesFor(shape, r, c) {
    const tmp = G.grid.map((row) => row.slice());
    for (const [dr, dc] of shape.cells) tmp[r + dr][c + dc] = 1;
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) {
      if (tmp[i].every((v) => v)) rows.push(i);
      if (tmp.every((row) => row[i])) cols.push(i);
    }
    return { rows, cols };
  }
  function earn(n, x, y) {
    if (n <= 0) return;
    G.earned += n; addCoins(n);
    floatText("+" + n + " ●", x, y, "#ffd84d", 0.8);
  }
  function place(i, r, c) {
    const p = G.tray[i], grid = G.grid, colors = theme.colors;
    p.shape.cells.forEach(([dr, dc], k) => { grid[r + dr][c + dc] = p.color + 1; G.seeds[r + dr][c + dc] = k === p.seed ? 1 : 0; });
    G.tray[i] = null; G.moves++;
    let pts = p.shape.cells.length;
    const { rows, cols } = linesFor(p.shape, r, c);
    const lines = rows.length + cols.length;
    const cx = bx + (c + p.shape.w / 2) * cell, cy = by + (r + p.shape.h / 2) * cell;
    if (lines) {
      G.streak++; G.sinceClear = 0;
      const set = new Set();
      rows.forEach((rw) => { for (let k = 0; k < N; k++) set.add(rw * N + k); });
      cols.forEach((cl) => { for (let k = 0; k < N; k++) set.add(k * N + cl); });
      let blooms = 0;
      for (const key of set) {
        const r0 = (key / N) | 0, c0 = key % N, col = colors[grid[r0][c0] - 1];
        const x0 = bx + (c0 + 0.5) * cell, y0 = by + (r0 + 0.5) * cell;
        vanish.push({ r: r0, c: c0, color: col, t: 0, delay: (Math.abs(r0 - r) + Math.abs(c0 - c)) * 0.025 });
        burst(x0, y0, col, 4 + Math.min(6, G.streak));
        if (G.seeds[r0][c0]) { blooms++; blossoms.push({ x: x0, y: y0, t: 0, color: colors[(r0 + c0) % 7] }); burst(x0, y0, "#ffd84d", 8); }
        grid[r0][c0] = 0; G.seeds[r0][c0] = 0;
      }
      const gain = 10 * lines * lines * G.streak;
      pts += gain;
      shake = Math.min(7, 2 + lines * 1.5);
      sfx.clear(lines, G.streak);
      floatText("+" + gain, cx, cy, "#fff", 1 + lines * 0.15);
      rings.push({ x: cx, y: cy, t: 0, color: colors[(G.streak + 2) % 7], max: B * (0.5 + Math.min(1, G.streak * 0.15)) });
      multPop = 1;
      const TIERS = { 3: "Жарко!", 5: "В ударе!", 8: "Неудержим!", 12: "ЛЕГЕНДА!", 16: "БОГ БЛОКОВ!" };
      const TIER_SUB = {}; [3, 5, 8].forEach((n, i) => { TIER_SUB[n] = FEVER[(G.feverOrder || FEVER_KEYS)[i]].name.toLowerCase(); });
      if (TIER_SUB[G.streak]) sweepT = 0;
      if (TIERS[G.streak]) {
        flash = 0.5; shake = 6;
        for (let k = 0; k < 30 + G.streak * 4; k++) burst(W / 2, by + B * 0.3, colors[k % 7], 1);
        rings.push({ x: W / 2, y: by + B / 2, t: 0, color: "#ffffff", max: Math.max(W, H) });
        play("combo", 0.6, 2.0, 1 + Math.min(0.4, G.streak * 0.03));
      }
      const lineWord = ["", "", "Двойная", "Тройная", theme.t.big][Math.min(lines, 4)];
      if (TIERS[G.streak]) showBanner(TIERS[G.streak], "×" + G.streak + (TIER_SUB[G.streak] ? " · " + TIER_SUB[G.streak] : ""), colors[(G.streak + 2) % 7]);
      else if (G.streak > 1) showBanner("Комбо ×" + G.streak, lines >= 2 ? lineWord + " линия" : "", colors[(G.streak + 2) % 7]);
      else if (lines >= 2) showBanner(lineWord.replace("!", ""), "+" + gain, colors[(lines * 2) % 7]);
      // монеты: за линии, за комбо и за распустившиеся семечки
      let coinGain = lines + Math.floor(G.streak / 2) + blooms * 5;
      if (blooms) { G.blooms += blooms; bloomikSay(blooms > 1 ? "Целый букет!" : "Расцвело!"); sfx.coin(); }
      else if (G.streak >= 3) bloomikSay(["Ух ты!", "Огонь!", "Так держать!", "Вау!"][G.streak % 4]);
      else if (lines >= 2) bloomikSay("Красота!");
      else { pal.mood = "happy"; pal.moodT = 0.9; pal.jump = 0.6; }
      if (grid.every((row) => row.every((v) => !v))) {
        pts += 300; flash = 1; coinGain += 20; sfx.win();
        showBanner(theme.t.full.replace("!", ""), "+300 очков · +20 ●", colors[3]);
        for (let k = 0; k < 40; k++) burst(bx + Math.random() * B, by + Math.random() * B, colors[k % 7], 1);
        bloomikSay("Чистое поле!");
      }
      earn(coinGain, cx, cy + cell * 0.7);
    } else {
      sfx.place();
      G.sinceClear++;
      if (G.sinceClear >= 3) { if (G.streak >= 3) floatText("комбо остыло", W / 2, hudY + cell * 2.4, "rgba(255,255,255,0.7)", 0.6); G.streak = 0; }
    }
    G.score += pts;
    addXP(pts);
    if (G.mode === "classic" && G.score > best) {
      if (best > 0 && !G.recordSaid) { G.recordSaid = true; bloomikSay("Новый рекорд!"); sfx.win(); }
      best = G.score; ls.set("best", best);
    }
    if (G.mode === "daily") {
      dailyBest(G.score);
      if (!G.goalHit && G.score >= G.goal) {
        G.goalHit = true;
        if (markDailyDone()) { sfx.win(); flash = 0.8; showBanner("Задание дня", "выполнено · +50 ●", theme.accent); earn(50, W / 2, by + B * 0.3); bloomikSay("Задание дня!"); }
      }
    }
    if (G.tray.every((x) => !x)) genTray();
    checkOver();
    save();
  }
  function addXP(n) {
    const before = growth(); xp += n; ls.set("xp", xp);
    const now = growth();
    growPop = Math.min(1, growPop + 0.35);
    const px = bx + cell * 1.75, py = potY - cell * 0.8;
    if (now.stage > before.stage) {
      const st = STAGES[now.stage];
      showBanner(st.up, now.stage === 5 ? "теперь его можно наряжать" : "расти дальше — " + STAGES[Math.min(5, now.stage + 1)].name.toLowerCase(), theme.colors[now.stage % 7]);
      sfx.win(); flash = 0.9; growPop = 1;
      rings.push({ x: px, y: py, t: 0, color: "#ffffff", max: W });
      for (let k = 0; k < 40; k++) burst(px, py, theme.colors[k % 7], 1);
      if (now.stage === 5) setTimeout(() => bloomikSay("Привет! Я Блумик!"), 900);
      else bloomikSay(["", "Я расту!", "Ещё чуть-чуть!", "Скоро распущусь!", "Я почти проснулся…"][now.stage], "happy");
    } else if (now.level > before.level) {
      showBanner("Блумик подрос!", "уровень " + now.level + " · +30 ●", theme.colors[now.level % 7]);
      addCoins(30); sfx.win(); flash = 0.6; growPop = 1;
      for (let k = 0; k < 30; k++) burst(px, py, theme.colors[k % 7], 1);
      bloomikSay("Я стал сильнее!");
    }
  }
  function checkOver() {
    if (!G.tray.some((x) => x && fitsAnywhere(x.shape))) {
      G.over = true; pal.mood = "happy"; pal.moodT = 2; pal.say = "";
      setTimeout(() => { sfx.over(); overT = 0; }, 450);
    }
  }
  // второй шанс: убираем три самых заполненных ряда и даём новые фигуры
  function revive() {
    const order = G.grid.map((row, r) => [row.filter(Boolean).length, r]).sort((a, b) => b[0] - a[0]).slice(0, 3);
    for (const [, r0] of order) for (let c0 = 0; c0 < N; c0++) {
      if (G.grid[r0][c0]) { vanish.push({ r: r0, c: c0, color: theme.colors[G.grid[r0][c0] - 1], t: 0, delay: c0 * 0.03 }); burst(bx + (c0 + 0.5) * cell, by + (r0 + 0.5) * cell, theme.colors[c0 % 7], 3); }
      G.grid[r0][c0] = 0; G.seeds[r0][c0] = 0;
    }
    G.over = false; G.revived = true; overT = -1; flash = 0.6;
    genTray(); checkOver(); save();
    bloomikSay("Ещё повоюем!");
  }

  // ---------- кнопки и ввод ----------
  let buttons = [];
  function button(x, y, w, h, act, opts = {}) {
    buttons.push({ x, y, w, h, act });
    const { label = "", fill = "rgba(255,255,255,0.1)", color = "#fff", size = h * 0.4, sub = "", grad = null, radius = h / 2 } = opts;
    if (grad) { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, grad[0]); g.addColorStop(1, grad[1]); ctx.fillStyle = g; }
    else ctx.fillStyle = fill;
    rr(x, y, w, h, radius); ctx.fill();
    ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 ${size * 0.9}px ${FONT_D}`;
    ctx.fillText(label, x + w / 2, y + h / 2 - (sub ? h * 0.13 : 0) + 1);
    if (sub) { ctx.font = `600 ${size * 0.62}px ${FONT}`; ctx.globalAlpha = 0.85; ctx.fillText(sub, x + w / 2, y + h / 2 + h * 0.22); ctx.globalAlpha = 1; }
  }
  const unlocked = (th) => best >= th.unlock;
  let restartArm = 0;

  // ---------- реклама ----------
  // Настоящая реклама подключается снаружи через window.BBAds = { rewarded(done(ok)), interstitial(done) }:
  // на Android — Yandex Mobile Ads через мост, в Яндекс Играх — их SDK. Без неё работает тестовая заглушка.
  let adShow = null, adsOff = false; // adsOff — релиз без своих рекламных блоков: кнопки рекламы скрыты
  // на телефоне (Android-сборка) — настоящая реклама Яндекса через плагин YandexAds
  try {
    const C = window.Capacitor, Y = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.YandexAds;
    if (Y && Y.config) Y.config().then((c) => { if (!c.configured && !c.debug) adsOff = true; }).catch(() => {});
    if (Y && !window.BBAds) {
      const pause = () => { if (actx) actx.suspend(); }, resume = () => { if (actx) actx.resume(); };
      window.BBAds = {
        rewarded(done) { pause(); Y.showRewarded().then((r) => { resume(); done(!!r.rewarded, !!r.unavailable); }).catch(() => { resume(); done(false, true); }); },
        interstitial(done) { pause(); Y.showInterstitial().then(() => { resume(); done(); }).catch(() => { resume(); done(); }); },
      };
    }
  } catch (e) {}
  const Ads = {
    rewarded(cb) {
      if (window.BBAds && window.BBAds.rewarded) {
        window.BBAds.rewarded((ok, unavailable) => { if (ok) cb(); else if (unavailable) showBanner("Реклама не загрузилась", "попробуй чуть позже", "#7c8cff"); });
        return;
      }
      adShow = { t: 0, dur: 2.5, kind: "rewarded", cb };
    },
    interstitial() {
      if (window.BBAds && window.BBAds.interstitial) { window.BBAds.interstitial(() => {}); return; }
      adShow = { t: 0, dur: 1.5, kind: "inter", cb: null };
    },
  };
  // полноэкранная — не чаще раза в 3 партии, не в первые партии и не после рекламы за награду
  function maybeInterstitial() { if (adsOff) return; if (G && G.over && gamesPlayed >= 3 && gamesPlayed % 3 === 0 && !G.revived && !G.doubled) Ads.interstitial(); }
  const adCoinsLeft = () => { const d = ls.get("adcoins", { day: "", n: 0 }); return d.day === today() ? Math.max(0, 5 - d.n) : 5; };
  function buyOrEquip(it) {
    const isSkin = SKINS.includes(it);
    if (!isSkin && !bloomikBorn()) { showBanner("Сначала вырасти", "наряды — когда родится Блумик", "#69db7c"); sfx.bad(); return; }
    if (owned.includes(it.id)) {
      if (isSkin) { skin = it.id; ls.set("skin", skin); } else { hat = it.id; ls.set("hat", hat); bloomikSay("Как я тебе?"); }
      return;
    }
    if (coins < it.price) { floatText("Не хватает " + (it.price - coins) + " ●", W / 2, H * 0.5, "#ffd84d", 0.9); sfx.bad(); return; }
    addCoins(-it.price); owned.push(it.id); ls.set("owned", owned);
    if (isSkin) { skin = it.id; ls.set("skin", skin); } else { hat = it.id; ls.set("hat", hat); }
    sfx.win(); flash = 0.4; bloomikSay("Обновка!");
    for (let k = 0; k < 24; k++) burst(W / 2, H * 0.3, theme.colors[k % 7], 1);
  }
  const ACT = {
    play() { startGame("classic", false); },
    fresh() { startGame("classic", true); },
    daily() { startGame("daily", false); },
    dailyAgain() { startGame("daily", true); },
    themes() { scene = "themes"; },
    shop() { scene = "shop"; },
    menu() { if (scene === "game") { maybeInterstitial(); save(); } scene = "menu"; drag = null; if (pal.mood === "sad") pal.mood = "idle"; },
    revive() { Ads.rewarded(revive); },
    double() { Ads.rewarded(() => { if (G.doubled) return; G.doubled = true; addCoins(G.earned); G.earned *= 2; sfx.coin(); save(); }); },
    freeCoins() {
      if (!adCoinsLeft()) { floatText("На сегодня всё, приходи завтра", W / 2, H * 0.8, "#fff", 0.7); return; }
      Ads.rewarded(() => { const d = ls.get("adcoins", { day: "", n: 0 }); if (d.day !== today()) { d.day = today(); d.n = 0; } d.n++; ls.set("adcoins", d); addCoins(50); sfx.coin(); bloomikSay("+50 монет!"); });
    },
    mute() { muted = !muted; ls.set("mute", muted); },
    music() { setMusic(!musicOn); },
    restart() { if (restartArm > 0) { startGame(G.mode, true); restartArm = 0; } else restartArm = 2.2; },
    again() { maybeInterstitial(); startGame(G.mode, true); },
    poke() { bloomikSay(["Привет!", "Поиграем?", "Я Блумик!", "Собери букет!", "Хи-хи!"][(Math.random() * 5) | 0]); },
  };
  cv.addEventListener("pointerdown", (e) => {
    audio(); loadSounds();
    const x = e.clientX, y = e.clientY;
    if (adShow) return;
    if (scene === "game" && G.over && overT < 0.6) return;
    for (const b of buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { sfx.tap(); (typeof b.act === "function" ? b.act : ACT[b.act])(); return; }
    }
    if (scene !== "game" || G.over) return;
    for (let i = 0; i < 3; i++) {
      const s = slotRect(i);
      if (G.tray[i] && x >= s.x && x <= s.x + s.w && y >= s.y - cell * 0.3 && y <= s.y + s.h) {
        drag = { i, x, y, lift: e.pointerType === "mouse" ? 0 : cell * 1.6 };
        cv.setPointerCapture(e.pointerId); sfx.pick(); return;
      }
    }
  });
  cv.addEventListener("pointermove", (e) => { if (drag) { drag.x = e.clientX; drag.y = e.clientY; } });
  cv.addEventListener("pointerup", () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!G || !G.tray[d.i]) return;
    const { r, c } = dropPos(d), p = G.tray[d.i];
    if (fits(p.shape, r, c)) place(d.i, r, c); else sfx.bad();
  });
  cv.addEventListener("pointercancel", () => { drag = null; });
  function slotRect(i) { const w = B / 3; return { x: bx + i * w, y: trayY, w, h: trayH }; }

  // ---------- фон ----------
  const motes = Array.from({ length: 30 }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * 6 }));
  function background(T, th = theme) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, th.bg[0]); bg.addColorStop(1, th.bg[1]);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const fs = scene === "game" ? feverScene() : null;
    if (fs) feverShown = fs;
    feverMix += ((fs ? 1 : 0) - feverMix) * Math.min(1, 0.03 * 60 * (1 / 60) * 2.5);
    if (feverMix > 0.01 && feverShown) drawFeverBg(feverShown, T, feverMix);
    if (heat > 0.05 && scene === "game" && !fs) {
      // сияние: волны цвета ползут по фону, чем выше комбо — тем ярче и быстрее
      const k = Math.min(1, heat / 6);
      for (let i = 0; i < 3; i++) {
        const col = th.colors[(i * 2 + Math.floor(heat)) % 7], yy = H * (0.25 + i * 0.25) + Math.sin(T * (0.6 + k) + i * 2) * H * 0.08;
        const g = ctx.createLinearGradient(0, yy - H * 0.2, 0, yy + H * 0.2);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.5, hexA(col, 0.14 + 0.34 * k)); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.fillRect(0, yy - H * 0.2, W, H * 0.4);
      }
      const v = ctx.createRadialGradient(W / 2, H, 0, W / 2, H, H * 0.8);
      v.addColorStop(0, hexA(th.colors[Math.floor(heat) % 7], 0.4 * k)); v.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
    for (const m of motes) {
      const x = ((m.x + Math.sin(T * 0.1 * m.s + m.p) * 0.03) % 1) * W;
      const y = (((m.y - T * 0.008 * m.s * (th.id === "space" ? 0.3 : 1) * (1 + heat * 0.6)) % 1) + 1) % 1 * H;
      const a = Math.min(0.8, (0.15 + 0.15 * Math.sin(T * 2 * m.s + m.p)) * (1 + heat * 0.35));
      ctx.fillStyle = `rgba(${th.mote},${a})`;
      if (th.id === "space") { starPath(x, y, 2 * m.s + 1, 0.4, 4); ctx.fill(); }
      else if (th.id === "candy") { ctx.beginPath(); ctx.arc(x, y, 4 * m.s + 2, 0, 6.283); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(x, y, 1.5 * m.s + 0.5, 0, 6.283); ctx.fill(); }
    }
  }

  function drawFeverBg(f, T, a) {
    ctx.save(); ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, f.bg[0]); g.addColorStop(1, f.bg[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (f.deco === "moon") {
      const mx = W * 0.82, my = H * 0.93, mr = Math.min(W, H) * 0.16;
      const gl = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 3); gl.addColorStop(0, "rgba(220,230,255,0.35)"); gl.addColorStop(1, "rgba(220,230,255,0)");
      ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#eef2ff"; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.283); ctx.fill();
      ctx.fillStyle = "rgba(160,175,215,0.45)";
      for (const [u, v, rr_] of [[-0.3, -0.2, 0.22], [0.25, 0.1, 0.16], [-0.05, 0.4, 0.12], [0.35, -0.35, 0.09]]) { ctx.beginPath(); ctx.arc(mx + u * mr, my + v * mr, rr_ * mr, 0, 6.283); ctx.fill(); }
      for (const m of motes) { ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(T * 1.5 * m.s + m.p))})`; starPath(m.x * W, m.y * H * 0.7, 1.5 + m.s * 1.5, 0.4, 4); ctx.fill(); }
    } else if (f.deco === "nebula") {
      const cols = ["170,80,255", "40,200,255", "255,70,180"];
      cols.forEach((c, i) => {
        const x = W * (0.3 + 0.4 * Math.sin(T * 0.15 + i * 2)), y = H * (0.3 + 0.35 * Math.cos(T * 0.12 + i * 1.7)), r = Math.max(W, H) * 0.45;
        const n = ctx.createRadialGradient(x, y, 0, x, y, r); n.addColorStop(0, `rgba(${c},0.35)`); n.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = n; ctx.fillRect(0, 0, W, H);
      });
      for (const m of motes) { const x = ((m.x + T * 0.01 * m.s) % 1) * W; ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.4 * Math.sin(T * 3 * m.s + m.p)})`; starPath(x, m.y * H, 1.2 + m.s * 1.6, 0.35, 4); ctx.fill(); }
    } else if (f.deco === "petals") {
      for (const m of motes) {
        const x = ((m.x + Math.sin(T * 0.5 + m.p) * 0.05 + 1) % 1) * W, y = ((m.y + T * 0.04 * m.s) % 1) * H;
        ctx.save(); ctx.translate(x, y); ctx.rotate(T * m.s + m.p);
        ctx.fillStyle = m.s > 1 ? "rgba(255,255,255,0.7)" : "rgba(255,120,170,0.7)";
        ctx.beginPath(); ctx.ellipse(0, 0, 5 + m.s * 4, 3 + m.s * 2, 0, 0, 6.283); ctx.fill(); ctx.restore();
      }
    } else if (f.deco === "bubbles") {
      const rays = ctx.createLinearGradient(0, 0, 0, H * 0.6); rays.addColorStop(0, "rgba(180,255,255,0.18)"); rays.addColorStop(1, "rgba(180,255,255,0)");
      ctx.fillStyle = rays;
      for (let i = 0; i < 4; i++) { const x = W * (0.15 + i * 0.25) + Math.sin(T * 0.4 + i) * 20; ctx.beginPath(); ctx.moveTo(x - 20, 0); ctx.lineTo(x + 20, 0); ctx.lineTo(x + 90, H * 0.6); ctx.lineTo(x - 50, H * 0.6); ctx.fill(); }
      ctx.strokeStyle = "rgba(200,255,255,0.55)"; ctx.lineWidth = 1.5;
      for (const m of motes) { const x = (m.x + Math.sin(T + m.p) * 0.02) * W, y = (((m.y - T * 0.05 * m.s) % 1) + 1) % 1 * H; ctx.beginPath(); ctx.arc(x, y, 3 + m.s * 5, 0, 6.283); ctx.stroke(); }
    }
    ctx.restore();
  }

  // ---------- сцены ----------
  // логотип: блоки, сложенные в цветок
  const LOGO = [[0, 1, 0], [1, 1, 1], [0, 1, 0]];
  function drawLogo(cx, y, s, T, ox = 0) {
    LOGO.forEach((row, r) => row.forEach((v, c) => {
      if (!v) return;
      const bob = Math.sin(T * 2 + r + c) * s * 0.06;
      block(cx + ox + (c - 1.5) * s, y + r * s + bob, s, theme.colors[(r * 3 + c) % 7]);
    }));
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff"; ctx.font = `900 ${s * 0.78}px ${FONT_D}`;
    ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = s * 0.3;
    ctx.fillText("Block Bloom", cx, y + s * 3.9);
    ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
  }
  function drawMenu(T) {
    const u = Math.min(W / 9, H / 17);
    const cx = W / 2, bw = Math.min(W * 0.78, u * 8), bh = u * 1.35;
    const tb = u * 0.9;
    button(u * 0.4, u * 0.4, tb, tb, "mute", { label: muted ? "🔇" : "🔊", size: tb * 0.45, radius: tb * 0.3 });
    button(u * 0.4 + tb + u * 0.25, u * 0.4, tb, tb, "music", { label: "♪", size: tb * 0.5, radius: tb * 0.3, color: musicOn && !muted ? "#fff" : "rgba(255,255,255,0.35)" });
    if (!musicOn) { ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = tb * 0.07; ctx.beginPath(); ctx.moveTo(u * 0.4 + tb + u * 0.25 + tb * 0.25, u * 0.4 + tb * 0.75); ctx.lineTo(u * 0.4 + tb * 2 + u * 0.25 - tb * 0.25, u * 0.4 + tb * 0.25); ctx.stroke(); }
    coinPill(W - u * 0.4, u * 0.4, tb, coins);
    let y = Math.max(u * 1.6, H / 2 - u * 8);
    const ls_ = u * 1.05;
    drawLogo(cx, y, ls_, T, -u * 0.9);
    const px = cx + u * 2.3, pb = y + ls_ * 3;
    drawGrowth(px, pb, u * 2.2, T);
    buttons.push({ x: px - u, y: pb - u * 1.8, w: u * 2, h: u * 1.9, act: "poke" });
    if (pal.sayT > 0) speech(pal.say, px + u * 0.2, pb - u * 1.9, u * 0.36);
    { const gi = growth(); ctx.font = `800 ${u * 0.3}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.textAlign = "center"; ctx.fillText(gi.label, px, pb + u * 0.35); }
    y += u * 5.4;
    ctx.fillStyle = `rgba(${theme.soft},0.9)`; ctx.font = `600 ${u * 0.42}px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText(theme.t.icon + " рекорд " + best, cx, y);
    y += u * 0.9;
    const cont = hasSave("classic");
    button(cx - bw / 2, y, bw, bh, cont ? "play" : "fresh", { label: cont ? "Продолжить" : "Играть", grad: [shade(theme.accent, 0.2), theme.accent2], color: theme.id === "candy" ? "#b8336f" : "#fff", size: u * 0.55 });
    y += bh + u * 0.35;
    if (cont) { button(cx - bw / 2, y, bw, bh * 0.75, "fresh", { label: "Новая игра", size: u * 0.42 }); y += bh * 0.75 + u * 0.35; }
    const di = dailyInfo();
    const sub = (di.done ? "✓ выполнено" : "цель " + dailyGoal() + " · +50 ●") + (di.streak ? " · 🔥 " + di.streak + " " + plural(di.streak, "день", "дня", "дней") : "");
    button(cx - bw / 2, y, bw, bh, "daily", { label: "Задание дня", sub, size: u * 0.48 });
    y += bh + u * 0.35;
    const half = (bw - u * 0.3) / 2;
    button(cx - bw / 2, y, half, bh * 0.85, "shop", { label: "🛍 Магазин", size: u * 0.42, grad: ["#ffd84d", "#f0a020"], color: "#5a3200" });
    button(cx - bw / 2 + half + u * 0.3, y, half, bh * 0.85, "themes", { label: "🎨 Темы", size: u * 0.42 });
  }
  function drawShop(T) {
    const u = Math.min(W / 9, H / 17), cx = W / 2;
    const cw = Math.min(W * 0.92, u * 8.6);
    let y = u * 0.4;
    const tb = u * 0.9;
    button(cx - cw / 2, y, tb, tb, "menu", { label: "←", size: tb * 0.5, radius: tb * 0.3 });
    coinPill(cx + cw / 2, y, tb, coins);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `900 ${u * 0.48}px ${FONT_D}`; ctx.fillText("Магазин", cx - u * 0.6, y + tb / 2);
    y += tb + u * 0.3;
    drawGrowth(cx, y + u * 2.2, u * 2.3, T);
    if (pal.sayT > 0) speech(pal.say, cx + u * 0.5, y + u * 0.5, u * 0.36);
    y += u * 2.5;
    const tw = (cw - u * 0.2) / 2, th_ = u * 0.85;
    const tab = (id, x, label) => button(x, y, tw, th_, () => { shopTab = id; }, { label, size: u * 0.4, fill: shopTab === id ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.08)" });
    tab("skins", cx - cw / 2, "Блоки"); tab("hats", cx + u * 0.1, "Шапки Блумика");
    y += th_ + u * 0.3;
    const list = shopTab === "skins" ? SKINS : HATS;
    const cols = 3, gap = u * 0.22, iw = (cw - gap * (cols - 1)) / cols, ih = iw * 1.05;
    list.forEach((it, k) => {
      const x = cx - cw / 2 + (k % cols) * (iw + gap), yy = y + ((k / cols) | 0) * (ih + gap);
      const own = owned.includes(it.id), eq = shopTab === "skins" ? skin === it.id : hat === it.id;
      ctx.fillStyle = eq ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.08)"; rr(x, yy, iw, ih, u * 0.3); ctx.fill();
      if (eq) { ctx.lineWidth = u * 0.07; ctx.strokeStyle = "#fff"; rr(x, yy, iw, ih, u * 0.3); ctx.stroke(); }
      ctx.save(); rr(x, yy, iw, ih, u * 0.3); ctx.clip();
      if (shopTab === "skins") {
        const bs = iw * 0.3, ox = x + iw / 2 - bs, oy = yy + ih * 0.12;
        [[0, 0, 0], [1, 0, 2], [0, 1, 4], [1, 1, 5]].forEach(([c0, r0, ci]) => block(ox + c0 * bs, oy + r0 * bs, bs, theme.colors[ci], own ? 1 : 0.75, theme, it.id));
      } else { ctx.globalAlpha = bloomikBorn() ? 1 : 0.35; drawBloomik(x + iw / 2, yy + ih * 0.66, iw * 0.55, T + k, "idle", it.id); ctx.globalAlpha = 1; }
      ctx.restore();
      ctx.fillStyle = "#fff"; ctx.font = `800 ${u * 0.3}px ${FONT}`; ctx.textAlign = "center";
      ctx.fillText(it.name, x + iw / 2, yy + ih * 0.78);
      ctx.font = `700 ${u * 0.28}px ${FONT}`;
      if (shopTab === "hats" && !bloomikBorn() && it.price) { ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fillText("🔒 вырасти", x + iw / 2, yy + ih * 0.91); }
      else if (eq) { ctx.fillStyle = "#b9f6ca"; ctx.fillText("✓ надето", x + iw / 2, yy + ih * 0.91); }
      else if (own) { ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillText("выбрать", x + iw / 2, yy + ih * 0.91); }
      else {
        ctx.font = `800 ${u * 0.3}px ${FONT}`;
        const tw2 = ctx.measureText(it.price).width;
        coinIcon(x + iw / 2 - tw2 / 2 - u * 0.15, yy + ih * 0.91, u * 0.13);
        ctx.fillStyle = coins >= it.price ? "#ffe48a" : "rgba(255,228,138,0.5)"; ctx.textAlign = "left";
        ctx.fillText(it.price, x + iw / 2 - tw2 / 2 + u * 0.05, yy + ih * 0.91 + 1); ctx.textAlign = "center";
      }
      buttons.push({ x, y: yy, w: iw, h: ih, act: () => buyOrEquip(it) });
    });
    y += Math.ceil(list.length / cols) * (ih + gap) + u * 0.1;
    const left = adCoinsLeft();
    if (!adsOff) button(cx - cw / 2, y, cw, u * 1.1, "freeCoins", { label: left ? "▶  +50 монет за рекламу" : "Бесплатные монеты — завтра", sub: left ? "осталось сегодня: " + left : "", size: u * 0.4, grad: left ? ["#ffd84d", "#f0a020"] : null, color: left ? "#5a3200" : "rgba(255,255,255,0.6)" });
  }
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  function drawThemes(T) {
    const u = Math.min(W / 9, H / 17), cx = W / 2;
    const cw = Math.min(W * 0.86, u * 8.4), ch = u * 3;
    let y = Math.max(u * 0.8, H / 2 - (ch + u * 0.4) * 1.5 - u * 1.6);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `900 ${u * 0.65}px ${FONT_D}`; ctx.fillText("Темы", cx, y + u * 0.4);
    y += u * 1.4;
    for (const th of THEMES) {
      const x = cx - cw / 2, open = unlocked(th), sel = th === theme;
      // превью темы
      ctx.save(); rr(x, y, cw, ch, u * 0.5); ctx.clip();
      const g = ctx.createLinearGradient(0, y, 0, y + ch); g.addColorStop(0, th.bg[0]); g.addColorStop(1, th.bg[1]);
      ctx.fillStyle = g; ctx.fillRect(x, y, cw, ch);
      const bs = u * 0.85;
      for (let k = 0; k < 4; k++) block(x + u * 0.5 + k * bs * 0.95, y + ch / 2 - bs / 2 + Math.sin(T * 2 + k) * u * 0.06, bs, th.colors[k * 2 % 7], open ? 1 : 0.35, th);
      ctx.restore();
      ctx.lineWidth = sel ? u * 0.12 : u * 0.04; ctx.strokeStyle = sel ? "#fff" : "rgba(255,255,255,0.25)";
      rr(x, y, cw, ch, u * 0.5); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.font = `800 ${u * 0.5}px ${FONT}`;
      ctx.fillText(th.name, x + cw - u * 0.5, y + ch / 2 - u * 0.3);
      ctx.font = `600 ${u * 0.36}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(sel ? "✓ выбрана" : open ? "нажми, чтобы выбрать" : "🔒 рекорд " + th.unlock, x + cw - u * 0.5, y + ch / 2 + u * 0.4);
      buttons.push({ x, y, w: cw, h: ch, act: () => {
        if (!open) { floatText("Набери " + th.unlock + " очков", W / 2, y + ch / 2, "#fff", 1); sfx.bad(); return; }
        theme = th; ls.set("theme", th.id);
      } });
      y += ch + u * 0.4;
    }
    ctx.textAlign = "center";
    const bw = Math.min(W * 0.6, u * 5);
    button(cx - bw / 2, y + u * 0.2, bw, u * 1.2, "menu", { label: "Назад", size: u * 0.48 });
  }

  function drawGame(T, dt) {
    const colors = theme.colors;
    ctx.save();
    if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.85; if (shake < 0.3) shake = 0; }

    shownScore += (G.score - shownScore) * Math.min(1, dt * 10);
    if (Math.abs(G.score - shownScore) < 0.5) shownScore = G.score;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(${theme.soft},0.85)`; ctx.font = `600 ${cell * 0.36}px ${FONT}`;
    const top = G.mode === "daily" ? (G.goalHit ? "задание выполнено ✓" : "цель дня " + G.goal) : theme.t.icon + " рекорд " + best;
    ctx.fillText(top, W / 2, hudY + cell * 0.55);
    ctx.fillStyle = "#fff"; ctx.font = `900 ${cell * 0.85}px ${FONT_D}`;
    ctx.fillText(Math.round(shownScore), W / 2, hudY + cell * 1.5);
    if (G.mode === "daily" && !G.goalHit) {
      const pw = B * 0.4, px = W / 2 - pw / 2, py = hudY + cell * 2.15;
      ctx.fillStyle = "rgba(255,255,255,0.12)"; rr(px, py, pw, cell * 0.14, cell * 0.07); ctx.fill();
      ctx.fillStyle = theme.accent; rr(px, py, Math.max(cell * 0.14, pw * Math.min(1, G.score / G.goal)), cell * 0.14, cell * 0.07); ctx.fill();
    } else if (G.streak > 1 && !G.over) {
      const pop = 1 + Math.max(0, multPop) * 0.6 + Math.sin(T * 6) * 0.04;
      ctx.save(); ctx.translate(W / 2, hudY + cell * 2.2); ctx.scale(pop, pop);
      ctx.font = `900 ${cell * 0.5}px ${FONT_D}`;
      ctx.lineWidth = cell * 0.08; ctx.strokeStyle = "rgba(20,5,30,0.7)"; ctx.strokeText("×" + G.streak, -cell * 0.35, 0);
      ctx.fillStyle = colors[(G.streak + 2) % 7]; ctx.fillText("×" + G.streak, -cell * 0.35, 0);
      ctx.font = `800 ${cell * 0.22}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillText("●".repeat(3 - G.sinceClear) + "○".repeat(G.sinceClear), cell * 0.45, 0);
      ctx.restore();
    }
    const bs = cell * 0.75;
    button(bx, hudY + cell * 0.6, bs, bs, "menu", { label: "☰", fill: "rgba(255,255,255,0.1)", color: "#fff", size: bs * 0.5, radius: bs * 0.3 });
    button(bx + B - bs, hudY + cell * 0.6, bs, bs, "restart", { label: restartArm > 0 ? "?" : "↻", fill: "rgba(255,255,255,0.1)", color: "#fff", size: bs * 0.5, radius: bs * 0.3 });
    if (restartArm > 0) {
      restartArm -= dt;
      ctx.font = `600 ${cell * 0.26}px ${FONT}`; ctx.fillStyle = "#fff"; ctx.textAlign = "right";
      ctx.fillText("нажми ещё раз — заново", bx + B, hudY + cell * 1.85); ctx.textAlign = "center";
    } else coinPill(bx + B, hudY + cell * 1.55, cell * 0.5, coins);
    drawGrowth(bx + cell * 1.75, potY, cell * 1.5, T);

    if (heat > 0.3) {
      const hc = colors[Math.floor(heat) % 7], pulse = 0.6 + 0.4 * Math.sin(T * (4 + heat));
      ctx.shadowColor = hc; ctx.shadowBlur = cell * Math.min(1.2, 0.15 * heat) * pulse;
      ctx.lineWidth = cell * Math.min(0.14, 0.03 + 0.015 * heat); ctx.strokeStyle = hexA(hc, Math.min(1, 0.25 + heat * 0.1));
      rr(bx - cell * 0.18, by - cell * 0.18, B + cell * 0.36, B + cell * 0.36, cell * 0.35); ctx.stroke();
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
    }
    ctx.fillStyle = theme.board; rr(bx - cell * 0.18, by - cell * 0.18, B + cell * 0.36, B + cell * 0.36, cell * 0.35); ctx.fill();
    let ghost = null, hl = null;
    if (drag && !G.tray[drag.i]) drag = null;
    if (drag) {
      const { r, c } = dropPos(drag), p = G.tray[drag.i];
      if (fits(p.shape, r, c)) { ghost = { r, c, p }; hl = linesFor(p.shape, r, c); }
    }
    const ft = feverTier();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const x = bx + c * cell, y = by + r * cell;
      const lit = hl && (hl.rows.includes(r) || hl.cols.includes(c));
      ctx.fillStyle = lit ? "rgba(255,255,255,0.2)" : (r + c) % 2 ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.09)";
      rr(x + cell * 0.05, y + cell * 0.05, cell * 0.9, cell * 0.9, cell * 0.2); ctx.fill();
      if (G.grid[r][c]) {
        const col = lookColor(lit && ghost ? ghost.p.color : G.grid[r][c] - 1, r, c, T);
        block(x, y, cell, col, 1, theme, lookSkin());
        if (ft >= 1) {
          const d = (((r + c) - T * 6) % 16 + 16) % 16;
          if (d < 2.4) { ctx.fillStyle = `rgba(255,255,255,${0.4 * (1 - Math.abs(d - 1.2) / 1.2)})`; rr(x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.22); ctx.fill(); }
        }
        if (G.seeds[r][c]) sprout(x, y, cell, T);
      }
    }
    if (ghost) for (const [dr, dc] of ghost.p.shape.cells) block(bx + (ghost.c + dc) * cell, by + (ghost.r + dr) * cell, cell, lookColor(ghost.p.color, ghost.r + dr, ghost.c + dc, T), 0.4, theme, lookSkin());
    if (sweepT < 0.8) {
      sweepT += dt;
      const sx = bx - cell + (B + cell * 2) * (sweepT / 0.8);
      const g = ctx.createLinearGradient(sx - cell * 1.5, 0, sx + cell * 1.5, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(bx, by, B, B);
    }
    // распустившиеся цветы
    for (let i = blossoms.length - 1; i >= 0; i--) {
      const f = blossoms[i]; f.t += dt;
      if (f.t > 1.4) { blossoms.splice(i, 1); continue; }
      const grow = Math.min(1, f.t / 0.3), y0 = f.y - f.t * cell * 0.8, rad = cell * 0.42 * grow;
      ctx.globalAlpha = Math.min(1, (1.4 - f.t) * 2);
      ctx.fillStyle = f.color;
      for (let k = 0; k < 6; k++) { const a = k * 1.047 + f.t * 2; ctx.beginPath(); ctx.ellipse(f.x + Math.cos(a) * rad * 0.6, y0 + Math.sin(a) * rad * 0.6, rad * 0.45, rad * 0.28, a, 0, 6.283); ctx.fill(); }
      ctx.fillStyle = "#ffd84d"; ctx.beginPath(); ctx.arc(f.x, y0, rad * 0.3, 0, 6.283); ctx.fill();
      ctx.globalAlpha = 1;
    }

    for (let i = vanish.length - 1; i >= 0; i--) {
      const v = vanish[i]; v.t += dt;
      const k = Math.max(0, v.t - v.delay) / 0.28;
      if (k >= 1) { vanish.splice(i, 1); continue; }
      const s = cell * (1 - k * 0.6);
      block(bx + v.c * cell + (cell - s) / 2, by + v.r * cell + (cell - s) / 2, s, v.color, 1 - k);
    }

    const tc = cell * 0.52;
    for (let i = 0; i < 3; i++) {
      const p = G.tray[i]; if (!p || (drag && drag.i === i)) continue;
      const s = slotRect(i), can = !G.over && fitsAnywhere(p.shape);
      const ox = s.x + (s.w - p.shape.w * tc) / 2, oy = s.y + (s.h - p.shape.h * tc) / 2;
      p.shape.cells.forEach(([dr, dc], k) => { block(ox + dc * tc, oy + dr * tc, tc, can ? lookColor(p.color, dr, dc + i * 3, T) : "#7a6a86", can ? 1 : 0.5, theme, lookSkin()); if (k === p.seed) sprout(ox + dc * tc, oy + dr * tc, tc, T, can ? 1 : 0.5); });
    }
    if (drag) {
      const p = G.tray[drag.i], s = p.shape;
      const ox = drag.x - (s.w * cell) / 2, oy = drag.y - drag.lift - (s.h * cell) / 2;
      ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = cell * 0.4; ctx.shadowOffsetY = cell * 0.15;
      s.cells.forEach(([dr, dc], k) => { block(ox + dc * cell, oy + dr * cell, cell, lookColor(p.color, dr, dc, T), 0.95, theme, lookSkin()); if (k === p.seed) sprout(ox + dc * cell, oy + dr * cell, cell, T); });
      ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    }
    ctx.restore();
    if (!G.over && pal.sayT > 0) speech(pal.say, bx + cell * 1.75, potY + cell * 0.05, cell * 0.3, "down");

    if (G.over && overT >= 0) {
      overT += dt;
      const a = Math.min(1, overT * 2);
      ctx.fillStyle = `rgba(10,4,20,${0.78 * a})`; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = a; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      buttons = [];
      drawGrowth(W / 2, H / 2 - cell * 3.4, cell * 1.6, T, "happy");
      ctx.fillStyle = "#fff"; ctx.font = `900 ${cell * 0.55}px ${FONT_D}`; ctx.textAlign = "center";
      ctx.fillText(G.score >= best && G.score > 0 ? "Новый рекорд!" : G.score > best * 0.7 ? "Почти рекорд!" : "Хорошая игра!", W / 2, H / 2 - cell * 2.9);
      ctx.font = `600 ${cell * 0.38}px ${FONT}`; ctx.fillStyle = `rgba(${theme.soft},0.95)`;
      let line;
      if (G.mode === "daily") line = G.goalHit ? "✓ задание дня выполнено" : "до цели не хватило " + (G.goal - G.score);
      else {
        const gi = growth();
        line = gi.stage < 5 ? "до «" + STAGES[gi.stage + 1].name + "» ещё " + Math.ceil(gi.span - gi.cur) : "до уровня " + (gi.level + 1) + " ещё " + Math.ceil(gi.span - gi.cur);
      }
      ctx.fillText(line, W / 2, H / 2 - cell * 2.15);
      ctx.fillStyle = "#fff"; ctx.font = `900 ${cell * 1.05}px ${FONT_D}`;
      ctx.fillText(G.score, W / 2, H / 2 - cell * 1.15);
      ctx.font = `800 ${cell * 0.42}px ${FONT}`;
      const ctext = "+" + G.earned + (G.doubled ? " (×2)" : "") + (G.blooms ? "   ✿ " + G.blooms : ""), ctw = ctx.measureText(ctext).width;
      coinIcon(W / 2 - ctw / 2 - cell * 0.25, H / 2 - cell * 0.15, cell * 0.2);
      ctx.fillStyle = "#ffe48a"; ctx.fillText(ctext, W / 2 + cell * 0.1, H / 2 - cell * 0.12);
      const bw = cell * 5.2, bh = cell * 1.1, gold = { grad: ["#ffd84d", "#f0a020"], color: "#5a3200" };
      const canRevive = !adsOff && !G.revived && G.score > 0, canDouble = !adsOff && !G.doubled && G.earned > 0;
      let yb = H / 2 + cell * 0.5;
      if (canRevive || canDouble) {
        const half = canRevive && canDouble ? (bw - cell * 0.2) / 2 : bw;
        let xb = W / 2 - bw / 2;
        if (canRevive) { button(xb, yb, half, bh, "revive", { label: "▶ Ещё шанс", sub: "реклама", size: cell * 0.34, ...gold }); xb += half + cell * 0.2; }
        if (canDouble) button(xb, yb, half, bh, "double", { label: "▶ Монеты ×2", sub: "реклама", size: cell * 0.34, ...gold });
        yb += bh + cell * 0.3;
      }
      button(W / 2 - bw / 2, yb, bw, bh, "again", { label: "Ещё раз", grad: [shade(theme.accent, 0.2), theme.accent2], color: theme.id === "candy" ? "#b8336f" : "#fff", size: cell * 0.42 });
      button(W / 2 - bw / 2, yb + bh + cell * 0.25, bw, bh * 0.85, "menu", { label: "Меню", size: cell * 0.38 });
      ctx.globalAlpha = 1;
    }
  }

  function drawFx(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.x += q.vx; q.y += q.vy; q.vy += cell * 0.004; q.vx *= 0.985; q.rot += q.vr; q.life -= q.decay;
      if (q.life <= 0) { parts.splice(i, 1); continue; }
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.globalAlpha = q.life; ctx.fillStyle = q.color;
      if (theme.part === "star") { starPath(0, 0, q.size, 0.35, 4); ctx.fill(); }
      else if (theme.part === "sprinkle") { rr(-q.size, -q.size * 0.25, q.size * 2, q.size * 0.5, q.size * 0.25); ctx.fill(); }
      else { ctx.beginPath(); ctx.ellipse(0, 0, q.size, q.size * 0.55, 0, 0, 6.283); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i]; f.life -= dt * 0.9; f.y -= cell * dt * 1.2;
      if (f.life <= 0) { floats.splice(i, 1); continue; }
      const pop = 1 + Math.max(0, f.life - 0.8) * 2;
      ctx.globalAlpha = Math.min(1, f.life * 2);
      ctx.font = `900 ${cell * 0.42 * f.size * pop}px ${FONT_D}`;
      ctx.lineWidth = cell * 0.1; ctx.strokeStyle = "rgba(30,10,40,0.7)"; ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    drawBanner(dt);
    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.35})`; ctx.fillRect(0, 0, W, H); flash -= dt * 1.5; }
  }

  let overT = -1, last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const T = now / 1000;
    buttons = [];
    background(T);
    if (scene === "menu") drawMenu(T);
    else if (scene === "themes") drawThemes(T);
    else if (scene === "shop") drawShop(T);
    else drawGame(T, dt);
    drawFx(dt);
    for (let i = rings.length - 1; i >= 0; i--) {
      const q = rings[i]; q.t += dt;
      const k = q.t / 0.7; if (k >= 1) { rings.splice(i, 1); continue; }
      ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = q.color; ctx.lineWidth = cell * 0.18 * (1 - k);
      ctx.beginPath(); ctx.arc(q.x, q.y, q.max * (0.1 + 0.9 * Math.sqrt(k)), 0, 6.283); ctx.stroke(); ctx.globalAlpha = 1;
    }
    const target = scene === "game" && G && !G.over ? G.streak : 0;
    heat += (target - heat) * Math.min(1, dt * (target > heat ? 3 : 1.2));
    multPop = Math.max(0, multPop - dt * 3);
    pal.sayT = Math.max(0, pal.sayT - dt); pal.jump = Math.max(0, pal.jump - dt * 0.8);
    if (pal.mood !== "sad" && (pal.moodT -= dt) <= 0) pal.mood = "idle";
    growPop = Math.max(0, growPop - dt * 1.5);
    try { musicTick(); } catch (e) {}
    if (adShow) {
      adShow.t += dt;
      ctx.fillStyle = "rgba(0,0,0,0.92)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const u = Math.min(W / 9, H / 17);
      ctx.font = `900 ${u * 0.6}px ${FONT}`; ctx.fillText("Здесь будет реклама", W / 2, H / 2 - u * 0.5);
      ctx.font = `600 ${u * 0.36}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillText((adShow.kind === "rewarded" ? "за награду · " : "между партиями · ") + Math.ceil(adShow.dur - adShow.t), W / 2, H / 2 + u * 0.4);
      if (adShow.t >= adShow.dur) { const cb = adShow.cb; adShow = null; if (cb) cb(); }
    }
    requestAnimationFrame(frame);
  }

  layout();
  requestAnimationFrame(frame);
  if (SHOT) setTimeout(() => {
    const pat = ["........", "..32....", ".1554...", "6617.22.", "47.31574", "2135.462", "35746.13", ".6241357"];
    const board = () => { startGame("classic", true); G.grid = pat.map((row) => [...row].map((ch) => (ch === "." ? 0 : +ch))); G.seeds = emptyGrid(); G.seeds[4][0] = 1; G.seeds[6][5] = 1; G.score = 1240; shownScore = 1240; G.feverOrder = ["moon", "space", "bloom", "ocean"]; };
    if (SHOT === "menu") { scene = "menu"; bloomikSay("Поиграем?"); pal.sayT = 99; }
    else if (SHOT === "game") { board(); G.streak = 2; bloomikSay("Красота!"); pal.sayT = 99; }
    else if (SHOT === "fever") { board(); G.streak = 5; G.score = 3860; shownScore = 3860; heat = 5; showBanner("В ударе!", "×5 · открытый космос", theme.colors[5]); banner.t = 0.5; }
    else if (SHOT === "bloom") { board(); G.streak = 8; G.score = 6120; shownScore = 6120; heat = 8; showBanner("Неудержим!", "×8 · цветение", theme.colors[0]); banner.t = 0.5; }
    else if (SHOT === "shop") { shopTab = "hats"; scene = "shop"; bloomikSay("Как я тебе?"); pal.sayT = 99; }
    if (banner) { const keep = banner; setInterval(() => { banner = keep; keep.t = 0.5; }, 50); }
  }, 100);
  // для проверки
  window.__bb = { growth, addXP, get xp() { return xp; }, SHAPES, get coins() { return coins; }, addCoins, get adShow() { return adShow; }, get G() { return G; }, place, fits, fitsAnywhere, startGame, ACT, get scene() { return scene; }, setBest(v) { best = v; ls.set("best", v); } };
})();
