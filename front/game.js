'use strict';
// «Фронт: Захват материков» — онлайн-версия. Все решения принимает сервер (server/server.js),
// телефон только показывает. Правила — в rules.js (общий файл с сервером).

// ───────── утилиты ─────────
const $ = (s) => document.querySelector(s);
const now = () => Date.now() + (window.__skew || 0);
const MIN = 60e3, HOUR = 3600e3;
const fmt = (n) => Math.floor(n).toLocaleString('ru-RU');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const R = Rules;
const { CITIES, CITY, UNIT, HQ_UPGRADES, total, seeded, MAX_ADS_DAY } = R;
const UNIT_IMG = new Set(UNITS.map((u) => u.id));
const contSize = (c) => CITIES.filter((x) => x.c === c).length;

// ───────── состояние (приходит с сервера) ─────────
let S = null;            // мой игрок
let W = { terr: {} };    // общий мир
let PLAYERS = {};        // все игроки: pid → { name, pic, score, n }
let ME = '';

// ───────── формулы (для показа; считает всё равно сервер) ─────────
const premium = () => R.premium(S, now());
const maxEnergy = () => R.maxEnergy(S, now());
const regenMs = () => R.regenMs(S, now());
const rankIdx = () => R.rankIdx(S);
const level = () => R.level(S);
const myCities = () => R.myTerr(W, ME);
const incomePerHour = () => R.incomePerHour(S, W, ME, now());
const power = () => R.power(S);
const capturedIn = (c) => R.capturedIn(W, ME, c);
const unlocked = (c) => R.unlocked(W, ME, c);
const curDef = (x) => R.curDef(W, x.id, now());
const isMine = (x) => R.owner(W, x.id) === ME;

/** Владелец территории: живой игрок или бот. key — для списка командиров. */
function ownerOf(x) {
  const o = R.owner(W, x.id);
  if (o && PLAYERS[o]) return { key: 'p' + o, name: PLAYERS[o].name, pic: PLAYERS[o].pic, color: playerColor(o), live: true };
  const b = BOTS[x.bot];
  return { key: 'b' + x.bot, name: b.name, pic: b.pic, color: b.color, live: false };
}
function playerColor(pid) { let h = 0; for (const ch of pid) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 55% 45%)`; }
/** Все командиры: игроки (кроме меня) и боты. */
function commanders() {
  const list = Object.entries(PLAYERS).filter(([pid]) => pid !== ME)
    .map(([pid, p]) => ({ key: 'p' + pid, name: p.name, pic: p.pic, live: true }));
  BOTS.forEach((b, i) => list.push({ key: 'b' + i, name: b.name, pic: b.pic, live: false }));
  return list;
}
const landsOf = (key) => CITIES.filter((x) => !isMine(x) && unlocked(x.c) && ownerOf(x).key === key);

// ───────── связь с сервером ─────────
// Адрес сервера: в приложении задаётся в config.js, в браузере — тот же сайт.
const SERVER = (window.FRONT_SERVER || (location.protocol.startsWith('http') ? location.origin : '')).replace(/\/$/, '');
function secret() {
  let s = localStorage.getItem('front_secret');
  if (!s) { const a = new Uint8Array(24); crypto.getRandomValues(a); s = [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('front_secret', s); }
  return s;
}
let busy = false;
// Офлайн-режим (с ботами): если адрес сервера не задан в config.js, всё считается на телефоне (local.js)
const ONLINE = !!window.FRONT_SERVER;
async function call(pathname, body) {
  if (!ONLINE) {
    if (pathname === '/api/state') return Local.state();
    if (pathname === '/api/act') return Local.act(body.a, body.args || []);
    if (pathname === '/api/buy') return Local.buy(body.item);
  }
  const r = await fetch(SERVER + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret() },
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.json();
}
function applyState(d) {
  if (!d || !d.P) return;
  window.__skew = d.t - Date.now();
  S = d.P; W = { terr: d.terr }; PLAYERS = d.players; ME = d.me;
}
/** Действие на сервере. Возвращает ответ правила ({ok, err, ...}). */
async function act(a, ...args) {
  if (busy) return null;
  busy = true;
  try {
    const d = await call('/api/act', { a, args });
    if (!d.ok) { UI.toast(d.err === 'AUTH' ? 'Нужно войти заново' : d.err || 'Ошибка'); return null; }
    applyState(d);
    const r = d.res;
    if (!r.ok) {
      if (r.err === 'NO_ENERGY') askEnergy();
      else if (r.err === 'NO_CRYSTALS') openShop('Не хватает кристаллов');
      else UI.toast(r.err);
    } else if (r.toast) UI.toast(r.toast);
    render();
    return r;
  } catch (e) {
    UI.toast('Нет связи с сервером');
    return null;
  } finally { busy = false; }
}
async function refresh() {
  try { const d = await call('/api/state'); if (d.ok) { applyState(d); render(); } } catch (e) { /* нет сети — покажем при действии */ }
}

// ───────── время (для таймеров на экране) ─────────
function tick() {
  if (!S) return;
  R.tick(S, W, ME, now());
  renderTop();
}
const rewardText = (r) => [r.gold && `💰 ${fmt(r.gold)}`, r.crystals && `💎 ${r.crystals}`, r.energy && `⚡ ${r.energy}`]
  .filter(Boolean).join('  ');

// ───────── действия ─────────
async function attack(id) {
  const r = await act('attack', id);
  if (r && r.ok) UI.battleResult(CITY[id], r.battle.win, r.battle.res, r.battle.loot, r.battle.pts, r.battle.lost);
}
const fortify = (id) => act('fortify', id);
const buyUnit = (id, n) => act('unit', id, n);
const upgradeHq = (id) => act('hq', id);

function watchAd(kind, onDone) {
  if (S.ads.n >= MAX_ADS_DAY && !S.noAds) return UI.toast('На сегодня ролики закончились — приходите завтра');
  const grant = async () => {
    const r = await act('ad', kind);
    if (r && r.ok) { UI.toast(`Награда: ${rewardText(r.reward)}`); if (onDone) onDone(); }
  };
  if (S.noAds || !Monetization.hasAds()) return grant();
  Monetization.showRewarded(kind, (ok) => { if (ok) grant(); else UI.toast('Ролик не досмотрен — без награды'); });
}

function askEnergy() {
  const left = MAX_ADS_DAY - S.ads.n;
  UI.sheet(`<h2>⚡ Энергия закончилась</h2>
    <p class="muted">Следующая единица через ${energyTimer() || '—'}. Можно пополнить сейчас:</p>
    <div class="btns">
      <button class="btn blue wide" data-act="ad:energy">${Monetization.hasAds() ? '▶ Посмотреть рекламу' : 'Получить'}: +3 ⚡ ${S.noAds ? '' : `<small>(осталось ${left})</small>`}</button>
      <button class="btn gold wide" data-act="deal:fullEnergy">Полная энергия за 💎 20</button>
      <button class="btn ghost wide" data-act="close">Подождать</button>
    </div>`);
}

async function crystalDeal(id) { UI.close(); await act('deal', id); }

function openShop(msg) {
  UI.sheet(`<h2>Магазин</h2>${msg ? `<p class="pill red">${esc(msg)}</p>` : ''}
    <p class="muted">У вас 💎 ${S.crystals}${premium() ? ' · ⭐ премиум активен' : ''}${S.noAds ? ' · без рекламы' : ''}</p>
    <h2>Потратить кристаллы</h2>
    ${CRYSTAL_DEALS.map((d) => `<div class="shop-item"><div class="em">${d.em}</div><div class="grow">${d.title}</div>
      <button class="btn" data-act="deal:${d.id}">💎 ${d.cost}</button></div>`).join('')}
    <h2>${Monetization.hasAds() ? 'Бесплатно за рекламу' : 'Бесплатно'}</h2>
    <div class="shop-item"><div class="em">💎</div><div class="grow">+2 кристалла<div class="muted">осталось сегодня: ${MAX_ADS_DAY - S.ads.n}</div></div>
      <button class="btn blue" data-act="ad:crystals">${Monetization.hasAds() ? '▶ Смотреть' : 'Забрать'}</button></div>
    ${Monetization.hasBilling() ? `<h2>Купить</h2>
    ${SHOP.map((it) => `<div class="shop-item"><div class="em">${it.em}</div><div class="grow">${it.title}
      ${it.note ? `<div class="muted">${it.note}</div>` : ''}</div>
      <button class="btn" data-act="buy:${it.id}">${it.price}</button></div>`).join('')}` : ''}
    <div class="btns"><button class="btn ghost wide" data-act="close">Закрыть</button></div>`);
}

function buyShop(id) {
  const it = SHOP.find((x) => x.id === id);
  // Оплату проводит RuStore, а начисляет сервер после проверки платежа
  Monetization.buy(it, async (ok) => {
    if (!ok) return;
    try {
      const d = await call('/api/buy', { item: id });
      if (d.ok) { applyState(d); UI.toast(d.res.ok ? d.res.toast : d.res.err); openShop(); render(); }
    } catch (e) { UI.toast('Нет связи с сервером'); }
  });
}

async function claimQuest(id) {
  const r = await act('quest', id);
  if (r && r.ok) UI.toast(`Задание выполнено: ${rewardText(r.reward)}`);
}

async function checkDaily() {
  const r = await act('daily');
  if (!r || !r.daily) return;
  UI.sheet(`<div class="result win"><div class="big">🎁</div><h2>Ежедневный бонус</h2>
    <p class="muted">День ${r.daily.streak} из 7 — заходите каждый день, награда растёт</p>
    <div class="loot">${rewardText(r.daily.reward)}</div>
    <div class="btns"><button class="btn wide" data-act="close">Забрать</button></div></div>`);
}

// ───────── вход ─────────
function askName(err) {
  UI.sheet(`<h2>Позывной командира</h2>
    <p class="muted">Придумайте позывной — его увидят другие игроки на карте и в рейтинге.</p>
    ${err ? `<p class="pill red">${esc(err)}</p>` : ''}
    <input id="nick" class="inp" maxlength="20" placeholder="Например: Гром" autocomplete="off">
    <div class="btns"><button class="btn gold wide" id="nick-ok">В бой</button></div>`, { lock: true });
  const go = () => login($('#nick').value);
  $('#nick-ok').onclick = go;
  $('#nick').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('#nick').focus(), 50);
}
async function login(name) {
  if (!ONLINE) { applyState(Local.login()); UI.close(); render(); checkDaily(); return; }
  try {
    const r = await fetch(SERVER + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: secret(), name }) });
    const d = await r.json();
    if (!d.ok) return d.err === 'NEED_NAME' ? askName() : askName(d.err);
    applyState(d); UI.close(); render(); checkDaily();
  } catch (e) {
    UI.sheet(`<h2>Нет связи с сервером</h2><p class="muted">Проверьте интернет и попробуйте ещё раз.</p>
      <div class="btns"><button class="btn wide" id="retry">Повторить</button></div>`, { lock: true });
    $('#retry').onclick = () => login(name);
  }
}

// ───────── интерфейс ─────────
const view = { zoom: 2.2, pick: null, tab: 'map', people: false, letter: '', cmd: null, city: null, cont: null, filter: 'enemy', branch: 'l' };

function energyTimer() {
  if (S.energy >= maxEnergy()) return '';
  const ms = Math.max(0, regenMs() - (now() - S.energyTs));
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function renderTop() {
  $('#r-gold').textContent = fmt(S.gold);
  $('#r-cry').textContent = fmt(S.crystals);
  $('#r-en').textContent = `${S.energy}/${maxEnergy()}`;
  $('#r-entimer').textContent = energyTimer();
  $('#r-score').textContent = fmt(S.score);
  const p = power();
  for (const b of BRANCHES) $('#r-' + b.id).textContent = fmt(p[b.id]);
  const ready = QUEST_DEFS.some((q) => !S.quests.claimed[q.id] && (S.quests.prog[q.id] || 0) >= q.goal);
  $('#q-dot').classList.toggle('hidden', !ready);
}

function render() {
  if (!S) return;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === view.tab));
  const el = $('#screen');
  const scroll = el.scrollTop;
  const wm = $('#worldmap'), wk = wm && wm.dataset.k, wx = wm ? wm.scrollLeft : null, wy = wm ? wm.scrollTop : null;
  el.classList.toggle('full', view.tab === 'map' && !view.city && view.cmd === null && !view.people && view.cont === null);
  el.innerHTML = icons(({ map: renderMap, army: renderArmy, hq: renderHq, quests: renderQuests, rating: renderRating }[view.tab])());
  el.scrollTop = scroll;
  const nm = $('#worldmap'); // мировая карта шире экрана: держим прокрутку, по умолчанию — на Европе
  if (nm) {
    // не даём карте стать ниже окна — иначе снизу пустое море
    const minZ = Math.max(1, nm.clientHeight / nm.clientWidth * 970 / (WORLD.h - 75));
    if (view.zoom < minZ) { view.zoom = +minZ.toFixed(2); nm.style.setProperty('--z', view.zoom); }
    if (wx !== null && wk === nm.dataset.k && !window.__zoomed) { nm.scrollLeft = wx; nm.scrollTop = wy; }
    else if (window.__zoomed) { const [fx, fy] = window.__zoomed; nm.scrollLeft = fx * nm.scrollWidth - nm.clientWidth / 2; nm.scrollTop = fy * nm.scrollHeight - nm.clientHeight / 2; }
    else { const [px, py] = project(50, 22); nm.scrollLeft = (px - 15) / 970 * nm.scrollWidth - nm.clientWidth / 2; nm.scrollTop = (py - 45) / (WORLD.h - 75) * nm.scrollHeight - nm.clientHeight / 2; }
    window.__zoomed = null;
  }
  renderTop();
}

// ───────── карта ─────────
const millerY = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * (lat * Math.PI / 180)));
/** [широта, долгота] → точка на карте WORLD (та же проекция, что в tools/make-map.js). */
function project(lat, lon) {
  return [((lon + 180) / 360) * WORLD.w, (millerY(WORLD.latTop) - millerY(lat)) * WORLD.w / (2 * Math.PI)];
}
const cityXY = (city) => [city.x, city.y];
const REGION_IDS = ['eu', 'as', 'af', 'na', 'sa', 'au'];

/** Рамка материка по его городам, с запасом и под пропорции экрана. */
function contBox(c) {
  const pts = CITIES.filter((x) => x.c === c).map(cityXY);
  let x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  let y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  let w = (x1 - x0) * 1.35 + 20, h = (y1 - y0) * 1.35 + 20;
  if (w / h < 1.25) w = h * 1.25; else h = Math.max(h, w / 1.6);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return [cx - w / 2, cy - h / 2, w, h];
}

/** Цвет страны: ваша — зелёная, чужая — цвет командира, закрытый материк — серый. */
function countryFill(x, activeC) {
  if (activeC !== undefined && x.c !== activeC) return '#5d5f52';
  if (!unlocked(x.c)) return '#6f7166';
  if (isMine(x)) return '#4c9a3a';
  const h = +(ownerOf(x).color.match(/hsl\((\d+)/) || [0, 40])[1];
  return `hsl(${h} 14% ${38 + (h % 5) * 3}%)`;
}
function landPaths(activeC) {
  return `<path class="land" d="${WORLD.other}" fill="#3a3c33"/>` +
    CITIES.map((x) => `<path class="land region ${isMine(x) ? 'mine' : ''} ${view.pick === x.id ? 'picked' : ''}" d="${x.d}" fill="${countryFill(x, activeC)}"
      data-act="pick:${x.id}"/>`).join('');
}

/** Подписи стран: размер по величине страны, у совсем маленьких — только флажок-точка. */
const HAVE_FLAGS = false; // включить, когда в img/flags появятся флаги
function countryLabels(list, unit, minSz) {
  return list.map((x) => {
    const w = WORLD.countries.find((c) => c.id === x.id), [px, py] = cityXY(x);
    const fs = clamp(w.sz * 0.2, unit * 0.9, unit * 2.2);
    const act = unlocked(x.c) ? 'city:' + x.id : 'locked:' + x.c;
    const fl = !HAVE_FLAGS ? '' : `<image href="img/flags/${w.a2}.svg" x="${(px - fs * 0.7).toFixed(1)}" y="${(py - fs * 1.75).toFixed(1)}" width="${(fs * 1.4).toFixed(1)}" height="${(fs * 1.05).toFixed(1)}" class="mflag" data-act="${act}"/>`;
    if (w.sz < minSz) return fl;
    return fl + `<text x="${px.toFixed(1)}" y="${(py + fs * 0.35).toFixed(1)}" font-size="${fs.toFixed(2)}" class="clabel ${isMine(x) ? 'my' : ''}" data-act="${act}"
      stroke-width="${(fs * 0.3).toFixed(2)}">${x.name}</text>`;
  }).join('');
}

/** Надпись над страной, на которую нажали: название, владелец, кнопка «Открыть». */
function pickBubble(k) {
  const x = CITY[view.pick];
  if (!x) return '';
  const [px, py] = cityXY(x), o = ownerOf(x), mine = isMine(x);
  const who = mine ? 'ваша территория' : o.name;
  const w = Math.max(x.name.length * 8.4, who.length * 6.2, 70) * k + 26 * k, h = 40 * k;
  return `<g class="pick" data-act="city:${x.id}" transform="translate(${px.toFixed(1)},${py.toFixed(1)})">
    <circle r="${3 * k}" fill="#ffd34d" stroke="#10140a" stroke-width="${k}"/>
    <g transform="translate(0,${-8 * k})">
      <path d="M${-w / 2},${-h} h${w} v${h - 6 * k} h${-w / 2 + 6 * k} l${-6 * k},${6 * k} l${-6 * k},${-6 * k} h${-w / 2 + 6 * k}z"
        fill="rgba(16,20,10,.92)" stroke="#c9952a" stroke-width="${k}"/>
      <text y="${-h + 16 * k}" font-size="${14 * k}" class="pt ${mine ? 'my' : ''}">${esc(x.name)} ›</text>
      <text y="${-h + 29 * k}" font-size="${10 * k}" class="ps">${esc(who)}</text></g></g>`;
}

function renderWorld() {
  return `<div class="mapbox"><div class="zoom"><button data-act="zoom:1">+</button><button data-act="zoom:-1">−</button></div>
    <div class="mapwrap world" id="worldmap" data-k="w" style="--z:${view.zoom}"><svg viewBox="15 45 970 ${WORLD.h - 75}" class="map">
    <rect x="0" y="0" width="${WORLD.w}" height="${WORLD.h}" fill="#22343f" data-act="pick:"/>
    ${landPaths()}${pickBubble(16 / 14 * 970 / (Math.max(300, window.innerWidth - 78) * view.zoom))}</svg></div></div>`;
}

// Эмодзи ресурсов → нарисованные иконки
const ICONS = { '💰': 'gold', '💎': 'crystal', '⚡': 'energy', '🏅': 'medal' };
const P = {
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/>',
  play: '<path d="M6 3l14 9-14 9z"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  doc: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22"/><path d="M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8"/><path d="M18 2H6v7a6 6 0 0 0 12 0z"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1"/>',
  fuel: '<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8a2 2 0 0 0-.6-1.4L18 5"/>',
  radio: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>',
  factory: '<path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/>',
};
const svg = (n, cls = 'li') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const EMO = { '🛡': 'shield', '⚔': 'swords', '▶': 'play', '⭐': 'star', '🎁': 'gift', '👥': 'users', '📜': 'doc', '🔒': 'lock',
  '✔': 'check', '✅': 'check', '❌': 'x', '🎉': 'trophy', '🚫': 'ban', '🎖': 'award', '🔋': 'fuel', '📡': 'radio', '🏭': 'factory' };
const EMO_RE = new RegExp('(' + Object.keys(EMO).join('|') + ')\uFE0F?', 'gu');
const icons = (h) => h
  .replace(/💰|💎|⚡|🏅/g, (m) => `<img class="ri" src="img/ui/${ICONS[m]}.webp" alt="">`)
  .replace(/🔴/g, '<i class="sd bad"></i>').replace(/🟢/g, '<i class="sd good"></i>')
  .replace(EMO_RE, (m, e) => svg(EMO[e], e === '✅' ? 'li ok' : e === '❌' ? 'li no' : 'li'));
const unitPic = (u, cls = 'uimg') => UNIT_IMG.has(u.id) ? `<img class="${cls}" src="img/units/${u.id}.webp" alt="">` : `<div class="em">${u.em}</div>`;
const botPic = (o, cls) => `<img class="${cls}" src="img/gen/${o.pic + 1}.webp" alt="">`;

// Раскладываем оборону рода войск на конкретные отряды — «кто сидит в городе»
function garrison(branch, d) {
  const us = UNITS.filter((u) => u.b === branch).sort((a, b) => b.power - a.power);
  let rest = d; const out = [];
  us.forEach((u, i) => {
    const last = i === us.length - 1;
    const n = last ? Math.ceil(rest / u.power) : Math.floor((rest * 0.55) / u.power);
    if (n > 0) { out.push([u, n]); rest -= n * u.power; }
  });
  return out;
}

function renderCityPage() {
  const x = CITY[view.city], mine = isMine(x), def = curDef(x), my = power(), b = ownerOf(x);
  const canWin = ['l', 'a', 's'].every((k) => my[k] >= def[k]);
  return `<button class="back" data-act="citypage:back">← ${view.cmd !== null ? esc((commanders().find((k) => k.key === view.cmd) || { name: 'Назад' }).name) : view.cont !== null ? CONTINENTS[view.cont].name : 'Карта мира'}</button>
    <div class="cityhero ${mine ? 'mine' : ''}">
      ${mine ? `<div class="gport noimg">${svg('star', 'li big')}</div>` : botPic(b, 'gport')}
      <div class="grow"><h1>${x.name}</h1>
        <div class="who">${mine ? 'Ваша территория' : esc(b.name)}</div>
        <div class="muted">💰 ${fmt(x.income)}/ч · 👥 ${fmt(x.pop)}</div>
        ${mine ? '<span class="pill green">ваш</span>' : canWin ? '<span class="pill green">по силам</span>' : '<span class="pill red">сильнее вас</span>'}</div>
    </div>
    <h2>${mine ? 'Ваш гарнизон' : 'Гарнизон противника'}</h2>
    ${BRANCHES.map((br) => {
      const g = garrison(br.id, def[br.id]);
      const ok = my[br.id] >= def[br.id];
      return `<div class="card gar"><div class="row"><b class="grow">${br.em} ${br.name}</b>
          <span class="pill ${mine ? '' : ok ? 'green' : 'red'}">оборона ${fmt(def[br.id])}${mine ? '' : ` · у вас ${fmt(my[br.id])}`}</span></div>
        ${g.length ? `<div class="troops">${g.map(([u, n]) => `<div class="troop">${unitPic(u, 'timg')}<b>×${fmt(n)}</b><span>${u.name}</span></div>`).join('')}</div>`
          : '<div class="muted" style="margin-top:6px">Нет войск этого рода</div>'}
      </div>`;
    }).join('')}
    ${mine ? `<button class="btn big" data-act="fortify:${x.id}">🛡️ Укрепить · 💰 ${fmt(total(x.full) * 3)}</button>`
      : `<div class="card muted">Добыча ≈ 💰 ${fmt(x.loot)} · очки +${fmt(total(x.full))}<br>Чтобы победить, ваша сила должна быть не меньше обороны по каждому роду войск.</div>
         <button class="btn big ${canWin ? '' : 'red'}" data-act="attack:${x.id}">⚔️ Атаковать · ⚡1</button>`}`;
}

function renderMap() {
  if (view.city) return renderCityPage();
  if (view.cmd !== null) return renderCommander();
  if (view.people) return renderPeople();
  if (view.cont !== null) return renderCities();
  // карта на весь экран, поверх — только две кнопки
  const bad = S.log.filter((l) => l.kind === 'bad' && l.t > +(localStorage.getItem('front_seen') || 0)).length;
  return `${renderWorld()}
    <div class="mapbtns">
      <button class="btn gold" data-act="people">👥 Командиры</button>
      <button class="btn" data-act="log">📜 Сводка${bad ? ` <i class="badge">${bad}</i>` : ''}</button>
    </div>`;
}
function logHtml() {
  return S.log.length ? S.log.slice(0, 15).map((l) => `<div class="log">${l.kind === 'bad' ? '🔴' : '🟢'} ${esc(l.text)}</div>`).join('')
    : '<div class="muted">Нажмите на любую страну на карте и атакуйте — весь мир открыт.</div>';
}

function defBars(def, my, showMine) {
  return `<div class="bars">${BRANCHES.map((b) => {
    const d = def[b.id];
    if (d === 0 && !showMine) return `<span>${b.em}</span><span class="muted" style="font-size:11px">нет обороны</span><span class="num">—</span>`;
    const max = Math.max(d, my[b.id], 1);
    const win = my[b.id] >= d;
    return `<span>${b.em}</span><div class="meter ${showMine ? '' : (win ? 'win' : '')}">
      <i class="def" style="width:${(d / max) * 100}%"></i>${showMine ? '' : `<i class="me" style="width:${Math.min(100, (my[b.id] / max) * 100)}%"></i>`}</div>
      <span class="num">${fmt(d)}</span>`;
  }).join('')}</div>`;
}

/** Карточка территории в списках. */
function cityCard(x, my) {
  const mine = isMine(x), def = curDef(x), b = ownerOf(x);
  const canWin = ['l', 'a', 's'].every((k) => my[k] >= def[k]);
  return `<div class="card city ${mine ? 'mine' : ''}" id="city-${x.id}"><div class="row" data-act="city:${x.id}">
      ${mine ? `<div class="av mineav">${svg('star')}</div>` : botPic(b, 'av avimg')}
      <div class="grow"><b>${x.name}</b> ${mine ? '<span class="pill green">ваша</span>' : canWin ? '<span class="pill green">по силам</span>' : '<span class="pill red">сильнее вас</span>'}
        <div class="muted">${mine ? 'Ваша территория' : esc(b.name)} · 💰 ${fmt(x.income)}/ч</div></div>
      ${mine ? `<button class="btn ghost" data-act="fortify:${x.id}">🛡️ ${fmt(total(x.full) * 3)}</button>`
        : `<button class="btn ${canWin ? '' : 'red'}" data-act="attack:${x.id}">Атака ⚡1</button>`}
    </div>
    <div class="chips">${BRANCHES.map((br) => {
      const d = def[br.id], ok = my[br.id] >= d;
      return `<div class="chip ${mine ? '' : d === 0 ? 'none' : ok ? 'ok' : 'bad'}">${br.em}<b>${d === 0 ? '—' : fmt(d)}</b></div>`;
    }).join('')}${mine ? '' : `<div class="chip loot">💰<b>${fmt(x.loot)}</b></div>`}</div></div>`;
}

function renderCities() {
  const c = view.cont, ct = CONTINENTS[c], my = power();
  let list = CITIES.filter((x) => x.c === c);
  if (view.filter === 'enemy') list = list.filter((x) => !isMine(x));
  if (view.filter === 'mine') list = list.filter(isMine);
  const [bx, by, bw, bh] = contBox(c);
  const marks = countryLabels(CITIES.filter((x) => x.c === c), bw / 70, bw / 30);
  return `<button class="back" data-act="cont:back">← Карта мира</button>
    <h1>${ct.name} <span class="pill">${capturedIn(c)} / ${contSize(c)}</span></h1>
    <div class="mapwrap world cont" id="worldmap" data-k="c${c}"><svg viewBox="${bx.toFixed(1)} ${by.toFixed(1)} ${bw.toFixed(1)} ${bh.toFixed(1)}" class="map zoom">
      <rect x="-500" y="-500" width="2000" height="1500" fill="#2f6584"/>${landPaths(c)}${marks}</svg></div>
    <div class="muted" style="font-size:12px;margin:-4px 0 6px">★ и зелёный — ваши · цвет — командир · карту можно листать вбок</div>
    <p class="sub" style="margin-top:8px">Нажмите на страну, чтобы открыть её и посмотреть гарнизон.</p>
    <div class="filters">${[['enemy', 'Чужие'], ['mine', 'Мои'], ['all', 'Все']].map(([k, t]) =>
      `<button class="${view.filter === k ? 'on' : ''}" data-act="filter:${k}">${t}</button>`).join('')}</div>
    ${list.length ? list.map((x) => cityCard(x, my)).join('')
      : `<div class="card muted">${view.filter === 'mine' ? 'Здесь у вас пока нет территорий.' : 'Весь материк ваш'}</div>`}`;
}

// ───────── командиры (по алфавиту) ─────────
function renderPeople() {
  const all = commanders().sort((p, q) => p.name.localeCompare(q.name, 'ru'));
  const first = (k) => k.name[0].toUpperCase();
  const letters = [...new Set(all.map(first))];
  const list = all.filter((k) => !view.letter || first(k) === view.letter);
  return `<button class="back" data-act="people:back">← Карта мира</button>
    <h1>Командиры</h1>
    <p class="sub">${ONLINE ? "Живые игроки отмечены зелёной точкой. " : ""}Выберите командира и атакуйте его территории</p>
    <div class="abc"><button class="${view.letter ? '' : 'on'}" data-act="letter:">Все</button>${letters.map((l) =>
      `<button class="${view.letter === l ? 'on' : ''}" data-act="letter:${l}">${l}</button>`).join('')}</div>
    ${list.map((k) => {
      const lands = landsOf(k.key), pw = lands.reduce((a, x) => a + total(curDef(x)), 0);
      return `<div class="card cmd" data-act="cmd:${k.key}"><div class="row">${botPic(k, 'av avimg')}
        <div class="grow"><b>${k.live ? '<i class="live"></i>' : ''}${esc(k.name)}</b><div class="muted">территорий: ${lands.length} · оборона ${fmt(pw)}</div></div>
        <span class="go">›</span></div></div>`;
    }).join('')}`;
}
function renderCommander() {
  const k = commanders().find((c) => c.key === view.cmd);
  if (!k) { view.cmd = null; return renderPeople(); }
  const lands = landsOf(k.key), my = power();
  return `<button class="back" data-act="cmd:back">← Командиры</button>
    <div class="cityhero">${botPic(k, 'gport')}
      <div class="grow"><h1>${esc(k.name)}</h1><div class="who">${k.live ? 'Игрок' : 'Командир-бот'}</div>
        <div class="muted">территорий: ${lands.length}</div></div></div>
    <h2>Территории</h2>
    ${lands.length ? lands.map((x) => cityCard(x, my)).join('') : '<div class="card muted">Свободных для атаки территорий нет — возможно, они на закрытых материках.</div>'}`;
}

function renderArmy() {
  const p = power(), lv = level();
  return `<h1>Армия</h1>
    <div class="power">${BRANCHES.map((b) => `<div>${b.em}<b>${fmt(p[b.id])}</b><span class="muted">${b.name}</span></div>`).join('')}</div>
    <div class="branch-tabs">${BRANCHES.map((b) => `<button class="${view.branch === b.id ? 'on' : ''}" data-act="branch:${b.id}">${b.em} ${b.name}</button>`).join('')}</div>
    ${UNITS.filter((u) => u.b === view.branch).map((u) => {
      const locked = u.lvl > lv;
      return `<div class="card unit" ${locked ? 'style="opacity:.55"' : ''}><div class="row">
        ${UNIT_IMG.has(u.id) ? `<img class="uimg" src="img/units/${u.id}.webp" alt="">` : `<div class="em">${u.em}</div>`}
        <div class="grow"><b>${u.name}</b><div class="muted">сила ${u.power} · 💰 ${fmt(u.cost)} · у вас: ${fmt(S.units[u.id] || 0)}</div></div></div>
        ${locked ? `<div class="muted" style="margin-top:8px">🔒 Откроется на звании «${RANKS[u.lvl - 1][1]}»</div>` :
        `<div class="qty">${[1, 10, 50].map((n) => `<button class="btn ${S.gold >= u.cost * n ? '' : 'ghost'}" data-act="unit:${u.id}:${n}">+${n} · 💰 ${fmt(u.cost * n)}</button>`).join('')}</div>`}
      </div>`;
    }).join('')}`;
}

/** Погоны: лычки для младших, звёзды для офицеров, большая звезда для генералов. */
function rankInsignia(i) {
  const stripes = ['', '<i class="ln"></i>', '<i class="ln"></i><i class="ln"></i><i class="ln"></i>'];
  if (i < 3) return `<div class="pog">${stripes[i]}</div>`;
  if (i < 5) return `<div class="pog off">${'<i class="st">★</i>'.repeat(i === 3 ? 3 : 4)}</div>`;
  if (i < 8) return `<div class="pog off two">${'<i class="st">★</i>'.repeat(i - 4)}</div>`;
  return `<div class="pog gen">${'<i class="st big">★</i>'.repeat(i === 8 ? 1 : 2)}</div>`;
}
function renderHq() {
  return `<h1>Штаб</h1>
    <h2>Сводка</h2><div class="card">${logHtml()}</div>
    <div class="card"><div class="row"><div class="grow"><b>${RANKS[rankIdx()][1]}</b>
      <div class="muted">очки ${fmt(S.score)}${rankIdx() < RANKS.length - 1 ? ` · до звания «${RANKS[rankIdx() + 1][1]}»: ${fmt(RANKS[rankIdx() + 1][0] - S.score)}` : ''}</div>
      ${rankIdx() < RANKS.length - 1 ? `<div class="prog"><i style="width:${clamp((S.score - RANKS[rankIdx()][0]) / (RANKS[rankIdx() + 1][0] - RANKS[rankIdx()][0]) * 100, 0, 100)}%"></i></div>` : ''}
    </div></div></div>
    <h2>Звания</h2>
    <div class="card ranks">${RANKS.map(([pts, name], i) => {
      const cur = i === rankIdx(), got = i < rankIdx();
      const opens = UNITS.filter((u) => u.lvl === i + 1 && i > 0).map((u) => u.name).join(', ');
      return `<div class="rk-row ${cur ? 'cur' : got ? 'got' : 'lock'}">
        <div class="rk-ins">${rankInsignia(i)}</div>
        <div class="grow"><b>${name}</b>${cur ? ' <span class="pill gold">вы здесь</span>' : ''}
          <div class="muted">${i === 0 ? 'начальное звание' : `от ${fmt(pts)} очков`}${opens ? ` · открывает: ${opens}` : ''}</div></div>
        <span class="rk-st">${svg(got ? 'check' : cur ? 'star' : 'lock')}</span></div>`;
    }).join('')}</div>
    <div class="card"><div class="row"><div class="grow"><b>Доход: 💰 ${fmt(incomePerHour())} в час</b>
      <div class="muted">Копится, даже когда игра закрыта (до 12 часов)</div></div></div>
      <div class="btns"><button class="btn blue" data-act="ad:gold">${Monetization.hasAds() ? '▶ Реклама: +2 часа дохода' : 'Забрать +2 часа дохода'}</button></div></div>
    <h2>Улучшения</h2>
    ${HQ_UPGRADES.map((u) => {
      const l = S.hq[u.id], max = l >= u.max, cost = Math.round(u.cost(l));
      return `<div class="card"><div class="row"><div class="unit"><div class="em">${u.em}</div></div>
        <div class="grow"><b>${u.title}</b> <span class="pill">ур. ${l}/${u.max}</span><div class="muted">${u.desc}</div></div>
        ${max ? '<span class="pill green">макс.</span>' : `<button class="btn ${S.gold >= cost ? 'gold' : 'ghost'}" data-act="hq:${u.id}">💰 ${fmt(cost)}</button>`}
      </div></div>`;
    }).join('')}
    <h2>Премиум и магазин</h2>
    <div class="card"><div class="row"><div class="grow"><b>${premium() ? '⭐ Премиум активен' : '⭐ Премиум'}</b>
      <div class="muted">${premium() ? 'до ' + new Date(S.premiumUntil).toLocaleDateString('ru-RU') : '+10 энергии, быстрее восстановление, доход ×1,5'}</div></div>
      <button class="btn" data-act="shop">Магазин</button></div></div>
    <div class="card muted">Побед: ${S.stats.wins} · поражений: ${S.stats.losses} · захвачено: ${S.stats.captured}</div>
`;
}

function renderQuests() {
  return `<h1>Задания на сегодня</h1><p class="sub">Обновляются каждый день в полночь</p>
    ${QUEST_DEFS.map((q) => {
      const p = Math.min(q.goal, S.quests.prog[q.id] || 0), done = p >= q.goal, got = S.quests.claimed[q.id];
      return `<div class="card"><div class="row"><div class="grow"><b>${q.title}</b>
        <div class="muted">${p} / ${q.goal} · награда ${rewardText(q.reward)}</div>
        <div class="prog"><i style="width:${(p / q.goal) * 100}%"></i></div></div>
        ${got ? '<span class="pill green">получено</span>' : done ? `<button class="btn gold" data-act="quest:${q.id}">Забрать</button>` : ''}
      </div></div>`;
    }).join('')}
    <div class="card"><div class="row"><div class="grow"><b>🎁 Ежедневный бонус</b>
      <div class="muted">Серия: ${S.daily.streak} из 7 дней. Не пропускайте — награда растёт.</div></div></div></div>`;
}

function renderRating() {
  const rows = Object.entries(PLAYERS).map(([pid, p]) => ({ name: pid === ME ? p.name + ' (вы)' : p.name, pic: p.pic, me: pid === ME, live: true, score: p.score }));
  BOTS.forEach((b, i) => { const r = seeded('bot' + i); rows.push({ name: b.name, pic: b.pic, score: Math.round((200 + r() * 6000) * Math.pow(1.6, i % 6)) }); });
  rows.sort((a, b) => b.score - a.score);
  return `<h1>Рейтинг командиров</h1>
    <div class="card">${rows.slice(0, 100).map((r, i) => `<div class="rank ${r.me ? 'me' : ''}"><div class="pos">${i + 1}</div>
      <div class="city">${botPic(r, 'av avimg rk')}</div>
      <div class="grow"><b>${r.live ? '<i class="live"></i>' : ''}${esc(r.name)}</b></div><b>${fmt(r.score)}</b></div>`).join('')}</div>`;
}

const UI = {
  sheet(html, opt = {}) {
    $('#sheet').innerHTML = icons(html);
    $('#modal').classList.remove('hidden');
    $('#modal').dataset.lock = opt.lock ? '1' : '';
  },
  close() { $('#modal').classList.add('hidden'); $('#sheet').innerHTML = ''; },
  toast(text) {
    const t = $('#toast'); t.innerHTML = icons(esc(text)); t.classList.remove('hidden');
    clearTimeout(UI._tt); UI._tt = setTimeout(() => t.classList.add('hidden'), 2600);
  },
  confirm(title, html, okText, onOk, onCancel) {
    UI.sheet(`<h2>${title}</h2><p class="muted">${html}</p><div class="btns">
      <button class="btn wide" id="c-ok">${okText}</button><button class="btn ghost wide" id="c-no">Отмена</button></div>`);
    $('#c-ok').onclick = () => { UI.close(); onOk(); };
    $('#c-no').onclick = () => { UI.close(); if (onCancel) onCancel(); };
  },
  battleResult(city, win, res, loot, pts, lost) {
    const lostTxt = Object.entries(lost).map(([id, n]) => `<span class="lost">${unitPic(UNIT[id], "limg")}−${n}</span>`).join("") || 'без потерь';
    const branchTxt = BRANCHES.map((b) => `${b.em} ${res[b.id] ? '✅' : '❌'}`).join('   ');
    UI.sheet(`<div class="result ${win ? 'win' : 'lose'}">
      <img class="banner" src="img/ui/${win ? 'victory' : 'defeat'}.webp" alt="">
      <h2>${win ? 'Победа' : 'Атака отбита'}</h2>
      <p class="muted">${win ? `Территория ${city.name} теперь ваша · доход 💰 ${fmt(city.income)} в час` :
        `Оборона территории ${city.name} ослаблена — следующая атака будет проще`}</p>
      <div class="loot">${branchTxt}</div>
      ${win ? `<div class="loot">💰 +${fmt(loot)}  🏅 +${fmt(pts)}</div>` : `<div class="loot">🏅 +${fmt(pts)}</div>`}
      <p class="muted">Потери: ${lostTxt}</p>
      <div class="btns">
        ${win ? `<button class="btn blue wide" data-act="ad:double:${loot}">${Monetization.hasAds() ? '▶ Удвоить добычу за рекламу' : 'Удвоить добычу'}</button>` :
          `<button class="btn wide" data-act="attack:${city.id}">Атаковать снова ⚡1</button>`}
        <button class="btn ghost wide" data-act="close">Дальше</button>
      </div></div>`);
    render();
  },
};

// ───────── перетаскивание карты мышью (на телефоне карта и так листается пальцем) ─────────
const drag = { on: false, moved: false, x: 0, y: 0, sl: 0, st: 0, m: null };
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  const m = e.target.closest('#worldmap');
  if (!m) return;
  Object.assign(drag, { on: true, moved: false, x: e.clientX, y: e.clientY, sl: m.scrollLeft, st: m.scrollTop, m });
});
document.addEventListener('pointermove', (e) => {
  if (!drag.on) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  if (!drag.moved) { drag.moved = true; drag.m.classList.add('dragging'); }
  drag.m.scrollLeft = drag.sl - dx; drag.m.scrollTop = drag.st - dy;
  e.preventDefault();
});
const dragEnd = () => { if (!drag.on) return; drag.on = false; if (drag.m) drag.m.classList.remove('dragging'); };
document.addEventListener('pointerup', dragEnd);
document.addEventListener('pointercancel', dragEnd);
// после перетаскивания отпускание кнопки не должно выбирать территорию
document.addEventListener('click', (e) => { if (drag.moved) { drag.moved = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
document.addEventListener('dragstart', (e) => { if (e.target.closest && e.target.closest('#worldmap')) e.preventDefault(); });
// колёсико мыши — масштаб вокруг курсора
document.addEventListener('wheel', (e) => {
  const m = e.target.closest && e.target.closest('#worldmap');
  if (!m || m.classList.contains('cont') || e.ctrlKey) return;
  e.preventDefault();
  const r = m.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
  const fx = (m.scrollLeft + cx) / m.scrollWidth, fy = (m.scrollTop + cy) / m.scrollHeight;
  const z = clamp(view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 10);
  if (z === view.zoom) return;
  view.zoom = z; m.style.setProperty('--z', z);
  const minZ = Math.max(1, m.clientHeight / m.clientWidth * 970 / (WORLD.h - 75));
  if (view.zoom < minZ) { view.zoom = +minZ.toFixed(2); m.style.setProperty('--z', view.zoom); }
  m.scrollLeft = fx * m.scrollWidth - cx; m.scrollTop = fy * m.scrollHeight - cy;
}, { passive: false });

// ───────── обработка нажатий ─────────
document.addEventListener('click', (e) => {
  if (e.target.id === 'modal' && !$('#modal').dataset.lock) return UI.close();
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const [a, x, y] = el.dataset.act.split(':');
  switch (a) {
    case 'tab': view.tab = x; if (x === 'map') { view.cont = null; view.city = null; view.people = false; view.cmd = null; } UI.close(); render(); $('#screen').scrollTop = 0; break;
    case 'cont': view.city = null; view.cont = x === 'back' ? null : +x; view.filter = 'enemy'; render(); $('#screen').scrollTop = 0; break;
    case 'locked': UI.toast(`Сначала захватите 5 территорий: ${CONTINENTS[+x - 1].name}`); break;
    case 'filter': view.filter = x; render(); break;
    case 'zoom': {
      const m = $('#worldmap'), fx = (m.scrollLeft + m.clientWidth / 2) / m.scrollWidth, fy = (m.scrollTop + m.clientHeight / 2) / m.scrollHeight;
      view.zoom = clamp(view.zoom * (+x > 0 ? 1.4 : 1 / 1.4), 1, 10); window.__zoomed = [fx, fy]; render(); break;
    }
    case 'log': localStorage.setItem('front_seen', now()); UI.sheet(`<h2>📜 Сводка</h2><div class="card">${logHtml()}</div><div class="btns"><button class="btn wide" data-act="close">Закрыть</button></div>`); render(); break;
    case 'pick': view.pick = view.pick === x ? null : x || null; render(); break;
    case 'city': view.pick = null; view.city = x; render(); $('#screen').scrollTop = 0; break;
    case 'citypage': view.city = null; render(); break;
    case 'people': view.people = x !== 'back'; view.cmd = null; render(); $('#screen').scrollTop = 0; break;
    case 'letter': view.letter = x || ''; render(); break;
    case 'cmd': view.cmd = x === 'back' ? null : x; render(); $('#screen').scrollTop = 0; break;
    case 'branch': view.branch = x; render(); break;
    case 'attack': UI.close(); attack(x); break;
    case 'fortify': fortify(x); break;
    case 'unit': buyUnit(x, +y); break;
    case 'hq': upgradeHq(x); break;
    case 'quest': claimQuest(x); break;
    case 'shop': openShop(); break;
    case 'energy': if (S.energy < maxEnergy()) askEnergy(); else UI.toast('Энергия полная'); break;
    case 'deal': crystalDeal(x); break;
    case 'buy': buyShop(x); break;
    case 'close': UI.close(); break;
    case 'ad':
      UI.close();
      watchAd(x, x === 'crystals' ? openShop : null);
      break;
  }
});

// Кнопка «Назад» на Android: true — обработали внутри игры, false — можно выходить
window.onBack = () => {
  if (!$('#modal').classList.contains('hidden')) { if (!$('#modal').dataset.lock) UI.close(); return true; }
  if (view.city) { view.city = null; render(); return true; }
  if (view.cmd !== null) { view.cmd = null; render(); return true; }
  if (view.people) { view.people = false; render(); return true; }
  if (view.tab === 'map' && view.cont !== null) { view.cont = null; render(); return true; }
  if (view.tab !== 'map') { view.tab = 'map'; view.cont = null; render(); return true; }
  return false;
};

// ───────── старт ─────────
login();
setInterval(tick, 1000);
setInterval(refresh, 60000); // атаки соперников
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
