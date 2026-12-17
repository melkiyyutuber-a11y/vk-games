'use strict';
// Правила игры. Один и тот же файл выполняется на сервере (он решает, что произошло)
// и в телефоне (только чтобы сразу показывать таймеры и цифры).
// Нужны data.js (войска, звания, магазин) и map.js (страны).
//
// P — состояние одного игрока, W — общий мир:
//   W.terr[id] = { o: id игрока | null (бот), def: {l,a,s}, ts }
//   W.players[pid] = { name, pic, score }

const Rules = (() => {
  const MIN = 60e3, HOUR = 3600e3;
  const ENERGY_BASE = 15, REGEN_BASE = 3 * MIN, MAX_ADS_DAY = 10;
  const B3 = ['l', 'a', 's'];

  const dayKey = (t) => { const d = new Date(t + 3 * HOUR); return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`; }; // по Москве
  function seeded(seed) { // mulberry32
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => { h |= 0; h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const total = (d) => d.l + d.a + d.s;

  // ───────── территории — настоящие страны; внутри материка слабые идут первыми ─────────
  const CITIES = [];
  CONTINENTS.forEach((ct, c) => WORLD.countries.filter((w) => w.c === ct.id).sort((p, q) => p.pop - q.pop).forEach((w, i) => {
    const r = seeded(w.id);
    const base = 25 * Math.pow(2.1, c) * (1 + i * 0.12);
    let wl = 0.5 + r() * 0.15, wa = 0.22 + r() * 0.1, ws = w.ll ? 0 : 0.2 + r() * 0.12;
    const sum = wl + wa + ws; wl /= sum; wa /= sum; ws /= sum;
    CITIES.push({
      id: w.id, c, i, name: w.n, inland: !!w.ll, x: w.lx, y: w.ly, d: w.d,
      full: { l: Math.round(base * wl), a: Math.round(base * wa), s: Math.round(base * ws) },
      income: Math.round(60 * Math.pow(1.8, c) * (1 + i * 0.06)),
      loot: Math.round(base * 10),
      bot: Math.floor(r() * BOTS.length),
      pop: w.pop,
    });
  }));
  const CITY = Object.fromEntries(CITIES.map((x) => [x.id, x]));
  const UNIT = Object.fromEntries(UNITS.map((u) => [u.id, u]));
  const HQ_UPGRADES = [
    { id: 'energy', em: '🔋', title: 'Склад топлива', desc: '+2 к запасу энергии', max: 10, cost: (l) => 500 * Math.pow(2, l) },
    { id: 'regen', em: '📡', title: 'Штаб связи', desc: 'энергия восстанавливается на 8% быстрее', max: 6, cost: (l) => 800 * Math.pow(2.2, l) },
    { id: 'income', em: '🏭', title: 'Заводы', desc: '+15% к доходу с территорий', max: 10, cost: (l) => 600 * Math.pow(2, l) },
  ];

  function freshPlayer(t) {
    return {
      v: 2, gold: 800, crystals: 10, energy: ENERGY_BASE, energyTs: t, score: 0,
      units: { l1: 10, a1: 3, s1: 3 },
      hq: { energy: 0, regen: 0, income: 0 },
      lastIncomeTs: t, premiumUntil: 0, noAds: false,
      log: [], quests: { day: dayKey(t), prog: {}, claimed: {} },
      daily: { last: '', streak: 0 }, ads: { day: dayKey(t), n: 0 },
      stats: { wins: 0, losses: 0, captured: 0 }, lastLoot: 0,
      created: t,
    };
  }

  // ───────── формулы ─────────
  const premium = (P, t) => P.premiumUntil > t;
  const maxEnergy = (P, t) => ENERGY_BASE + P.hq.energy * 2 + (premium(P, t) ? 10 : 0);
  const regenMs = (P, t) => REGEN_BASE * (premium(P, t) ? 0.66 : 1) * (1 - P.hq.regen * 0.08);
  const rankIdx = (P) => { let k = 0; RANKS.forEach(([p], i) => { if (P.score >= p) k = i; }); return k; };
  const level = (P) => rankIdx(P) + 1;
  const owner = (W, id) => (W.terr[id] && W.terr[id].o) || null;
  const myTerr = (W, pid) => CITIES.filter((x) => owner(W, x.id) === pid);
  const incomePerHour = (P, W, pid, t) => (100 + myTerr(W, pid).reduce((a, c) => a + c.income, 0)) *
    (1 + P.hq.income * 0.15) * (premium(P, t) ? 1.5 : 1);
  function power(P) {
    const p = { l: 0, a: 0, s: 0 };
    for (const [id, n] of Object.entries(P.units)) if (UNIT[id]) p[UNIT[id].b] += UNIT[id].power * n;
    return p;
  }
  const capturedIn = (W, pid, c) => CITIES.filter((x) => x.c === c && owner(W, x.id) === pid).length;
  const unlocked = () => true; // карта открыта целиком

  /** Оборона территории сейчас. У бота она восстанавливается 10% в час, у игрока — какую поставил. */
  function curDef(W, id, t) {
    const x = CITY[id], st = W.terr[id];
    if (!st) return { ...x.full };
    if (st.o) return { ...st.def };
    const h = (t - st.ts) / HOUR, out = {};
    for (const b of B3) out[b] = Math.min(x.full[b], Math.round(st.def[b] + x.full[b] * 0.1 * h));
    return out;
  }

  // ───────── время: энергия, доход, новый день ─────────
  function tick(P, W, pid, t) {
    const mx = maxEnergy(P, t), iv = regenMs(P, t);
    if (P.energy >= mx) P.energyTs = t;
    else {
      const n = Math.floor((t - P.energyTs) / iv);
      if (n > 0) { P.energy = Math.min(mx, P.energy + n); P.energyTs = P.energy >= mx ? t : P.energyTs + n * iv; }
    }
    const hrs = Math.min(12, (t - P.lastIncomeTs) / HOUR);
    if (hrs > 0) { P.gold += incomePerHour(P, W, pid, t) * hrs; P.lastIncomeTs = t; }
    if (P.quests.day !== dayKey(t)) P.quests = { day: dayKey(t), prog: {}, claimed: {} };
    if (P.ads.day !== dayKey(t)) P.ads = { day: dayKey(t), n: 0 };
  }

  function addLog(P, t, text, kind = '') {
    P.log.unshift({ t, text, kind });
    P.log = P.log.slice(0, 40);
  }
  const questProgress = (P, id, n = 1) => { P.quests.prog[id] = (P.quests.prog[id] || 0) + n; };
  function give(P, r, t) {
    if (r.gold) P.gold += r.gold;
    if (r.crystals) P.crystals += r.crystals;
    if (r.energy) P.energy += r.energy;
    if (r.premiumDays) P.premiumUntil = Math.max(t, P.premiumUntil) + r.premiumDays * 24 * HOUR;
    if (r.noAds) P.noAds = true;
  }
  const fail = (err) => ({ ok: false, err });

  // ───────── действия (на сервере) ─────────
  // ctx = { P, W, pid, t, rnd, name(pid), victim(pid) → P другого игрока }
  const ACTIONS = {
    attack(ctx, id) {
      const { P, W, pid, t, rnd } = ctx, x = CITY[id];
      if (!x) return fail('Нет такой территории');
      if (owner(W, id) === pid) return fail('Это ваша территория');
      if (!unlocked(W, pid, x.c)) return fail('Материк ещё закрыт');
      if (P.energy < 1) return fail('NO_ENERGY');
      P.energy -= 1;
      if (P.energy === maxEnergy(P, t) - 1) P.energyTs = t;
      questProgress(P, 'attack');
      const def = curDef(W, id, t), my = power(P), res = {};
      let win = true;
      for (const b of B3) {
        res[b] = def[b] === 0 || my[b] * (0.9 + rnd() * 0.2) >= def[b];
        if (!res[b]) win = false;
      }
      const lossK = win ? 0.04 + rnd() * 0.06 : 0.14 + rnd() * 0.1, lost = {};
      for (const [uid, n] of Object.entries(P.units)) {
        if (!UNIT[uid] || def[UNIT[uid].b] === 0) continue;
        const v = n * lossK, d = Math.floor(v) + (rnd() < v % 1 ? 1 : 0);
        if (d > 0) { P.units[uid] = n - d; lost[uid] = d; }
      }
      const prev = owner(W, id);
      let loot = 0, pts = 0;
      if (win) {
        loot = Math.round(x.loot * (0.9 + rnd() * 0.25));
        pts = total(x.full);
        P.gold += loot; P.score += pts; P.stats.wins++; P.stats.captured++; P.lastLoot = loot;
        W.terr[id] = { o: pid, def: { l: Math.round(x.full.l * 0.3), a: Math.round(x.full.a * 0.3), s: Math.round(x.full.s * 0.3) }, ts: t };
        questProgress(P, 'capture');
        addLog(P, t, `Захвачена территория ${x.name} · +${Math.floor(loot)} золота`, 'ok');
        if (prev) { const V = ctx.victim(prev); if (V) addLog(V, t, `${ctx.name(pid)} захватил вашу территорию ${x.name}`, 'bad'); }
      } else {
        P.stats.losses++; P.lastLoot = 0;
        const nd = {};
        for (const b of B3) nd[b] = Math.max(0, Math.round(def[b] - my[b] * 0.35));
        W.terr[id] = { o: prev, def: nd, ts: t };
        pts = Math.round(total(x.full) * 0.05);
        P.score += pts;
        if (prev) { const V = ctx.victim(prev); if (V) addLog(V, t, `${ctx.name(pid)} атаковал ${x.name}, оборона выстояла, но ослабла.`, 'ok'); }
      }
      return { ok: true, battle: { id, win, res, loot, pts, lost } };
    },
    fortify(ctx, id) {
      const { P, W, pid } = ctx, x = CITY[id];
      if (!x || owner(W, id) !== pid) return fail('Это не ваша территория');
      const st = W.terr[id], cost = Math.round(total(x.full) * 3), cap = (b) => Math.round(x.full[b] * 1.5);
      if (B3.every((b) => st.def[b] >= cap(b))) return fail('Оборона уже максимальная');
      if (P.gold < cost) return fail('Не хватает золота');
      P.gold -= cost;
      for (const b of B3) st.def[b] = Math.min(cap(b), st.def[b] + Math.round(x.full[b] * 0.25));
      questProgress(P, 'fortify');
      return { ok: true, toast: `Территория ${x.name} укреплена` };
    },
    unit(ctx, id, n) {
      const { P } = ctx, u = UNIT[id];
      n = Math.floor(+n);
      if (!u || ![1, 10, 50].includes(n)) return fail('Ошибка');
      if (u.lvl > level(P)) return fail('Ещё не открыто');
      if (P.gold < u.cost * n) return fail('Не хватает золота');
      P.gold -= u.cost * n;
      P.units[id] = (P.units[id] || 0) + n;
      questProgress(P, 'buy', n);
      return { ok: true };
    },
    hq(ctx, id) {
      const { P } = ctx, up = HQ_UPGRADES.find((x) => x.id === id);
      if (!up || P.hq[id] >= up.max) return fail('Ошибка');
      const cost = Math.round(up.cost(P.hq[id]));
      if (P.gold < cost) return fail('Не хватает золота');
      P.gold -= cost; P.hq[id]++;
      return { ok: true };
    },
    // Награда за досмотренный ролик. Сервер ограничивает число роликов в день.
    ad(ctx, kind) {
      const { P, W, pid, t } = ctx;
      if (P.ads.n >= MAX_ADS_DAY && !P.noAds) return fail('На сегодня ролики закончились — приходите завтра');
      let r;
      if (kind === 'energy') r = { energy: 3 };
      else if (kind === 'crystals') r = { crystals: 2 };
      else if (kind === 'gold') r = { gold: Math.round(incomePerHour(P, W, pid, t) * 2) };
      else if (kind === 'double') { if (!P.lastLoot) return fail('Добыча уже удвоена'); r = { gold: P.lastLoot }; P.lastLoot = 0; }
      else return fail('Ошибка');
      P.ads.n++; questProgress(P, 'ad'); give(P, r, t);
      return { ok: true, reward: r };
    },
    deal(ctx, id) {
      const { P, W, pid, t } = ctx, d = CRYSTAL_DEALS.find((x) => x.id === id);
      if (!d) return fail('Ошибка');
      if (P.crystals < d.cost) return fail('NO_CRYSTALS');
      P.crystals -= d.cost;
      if (id === 'fullEnergy') { P.energy = Math.max(P.energy, maxEnergy(P, t)); P.energyTs = t; }
      if (id === 'gold') P.gold += incomePerHour(P, W, pid, t) * 10;
      if (id === 'army') for (const b of B3) {
        const best = UNITS.filter((u) => u.b === b && u.lvl <= level(P)).pop();
        P.units[best.id] = (P.units[best.id] || 0) + 10;
      }
      return { ok: true, toast: `${d.em} ${d.title} — готово` };
    },
    quest(ctx, id) {
      const { P, t } = ctx, q = QUEST_DEFS.find((x) => x.id === id);
      if (!q || P.quests.claimed[id] || (P.quests.prog[id] || 0) < q.goal) return fail('Ещё не выполнено');
      P.quests.claimed[id] = true; give(P, q.reward, t);
      return { ok: true, reward: q.reward };
    },
    daily(ctx) {
      const { P, t } = ctx, today = dayKey(t);
      if (P.daily.last === today) return { ok: true };
      P.daily.streak = P.daily.last === dayKey(t - 24 * HOUR) ? (P.daily.streak % 7) + 1 : 1;
      P.daily.last = today;
      const r = DAILY_BONUS[P.daily.streak - 1];
      give(P, r, t);
      return { ok: true, daily: { streak: P.daily.streak, reward: r } };
    },
  };

  return {
    MIN, HOUR, MAX_ADS_DAY, CITIES, CITY, UNIT, HQ_UPGRADES, total, seeded, dayKey,
    freshPlayer, premium, maxEnergy, regenMs, rankIdx, level, owner, myTerr, incomePerHour, power,
    capturedIn, unlocked, curDef, tick, give, addLog, ACTIONS,
  };
})();
if (typeof module !== 'undefined') module.exports = Rules;
