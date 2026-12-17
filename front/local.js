'use strict';
// Офлайн-«сервер» прямо на телефоне: те же правила (rules.js), что и у онлайн-сервера,
// а мир хранится в памяти телефона. Соперники — командиры-боты, они отбивают ваши территории.
const Local = (() => {
  const KEY = 'front_offline_v1';
  const ME = 'me';
  const R = Rules;
  let db = null;

  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db || !db.P) db = { name: 'Командир', pic: 0, P: R.freshPlayer(Date.now()), world: { terr: {} }, botT: Date.now() };
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));

  // Боты наступают: примерно раз в 40 минут (и пока игра закрыта — тоже) один из них бьёт по вашей территории
  const BOT_EVERY = 40 * 60e3;
  function botsMove(t) {
    const steps = Math.min(6, Math.floor((t - db.botT) / BOT_EVERY));
    if (steps <= 0) return;
    db.botT += steps * BOT_EVERY;
    for (let i = 0; i < steps; i++) {
      const mine = R.myTerr(db.world, ME);
      if (mine.length < 2 || Math.random() > 0.6) continue;
      const x = mine[Math.floor(Math.random() * mine.length)];
      const st = db.world.terr[x.id];
      const atk = R.total(x.full) * (0.5 + Math.random() * 0.7), def = R.total(st.def);
      const bot = BOTS[x.bot].name;
      if (atk > def) {
        db.world.terr[x.id] = { o: '', def: { l: Math.round(x.full.l * 0.6), a: Math.round(x.full.a * 0.6), s: Math.round(x.full.s * 0.6) }, ts: t };
        R.addLog(db.P, t, `${bot}: территория ${x.name} потеряна — укрепляйте оборону`, 'bad');
      } else {
        const k = Math.max(0.1, 1 - (atk * 0.3) / Math.max(1, def));
        for (const b of ['l', 'a', 's']) st.def[b] = Math.round(st.def[b] * k);
        R.addLog(db.P, t, `${bot}: атака на территорию ${x.name} отбита`, 'ok');
      }
    }
  }

  function state(extra = {}) {
    const n = R.myTerr(db.world, ME).length;
    return { ok: true, me: ME, t: Date.now(), P: db.P, terr: db.world.terr,
      players: { [ME]: { name: db.name, pic: db.pic, score: Math.floor(db.P.score), n } }, ...extra };
  }
  function step() { const t = Date.now(); R.tick(db.P, db.world, ME, t); botsMove(t); return t; }

  return {
    login() { load(); step(); save(); return state(); },
    state() { step(); save(); return state(); },
    act(a, args) {
      const t = step();
      const fn = R.ACTIONS[a];
      if (!fn || !Object.prototype.hasOwnProperty.call(R.ACTIONS, a)) return { ok: false, err: 'Ошибка' };
      const res = fn({ P: db.P, W: db.world, pid: ME, t, rnd: Math.random, name: () => db.name, victim: () => null }, ...args.map(String));
      save();
      return state({ res });
    },
    buy(item) {
      const it = SHOP.find((x) => x.id === item);
      if (!it) return { ok: false, err: 'Ошибка' };
      R.give(db.P, it.give, Date.now());
      save();
      return state({ res: { ok: true, toast: `Покупка: ${it.title}` } });
    },
  };
})();
