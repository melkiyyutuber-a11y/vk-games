'use strict';
// Block Bloom во ВКонтакте: VK Bridge, облачное сохранение, реклама через window.BBAds, звук на паузе.
(() => {
  const PREFIX = 'blockbloom.v1', CLOUD = 'bb';
  const ctxs = [];
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Orig = window[name]; if (!Orig) continue;
    window[name] = function (...a) { const c = new Orig(...a); ctxs.push(c); return c; };
    window[name].prototype = Orig.prototype;
  }
  let adOpen = false;
  const mute = () => ctxs.forEach((c) => { try { c.suspend(); } catch (e) { /* */ } });
  const unmute = () => { if (!adOpen && !document.hidden) ctxs.forEach((c) => { try { c.resume(); } catch (e) { /* */ } }); };
  const loadScript = (src) => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.body.appendChild(s); });
  const localSnap = () => { const o = {}; for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) o[k] = localStorage.getItem(k); return o; };

  function hookSaves() {
    const orig = Storage.prototype.setItem; let timer = null;
    Storage.prototype.setItem = function (k, v) {
      const r = orig.call(this, k, v);
      if (this === localStorage && k.startsWith(PREFIX) && !k.endsWith('__savedAt')) {
        orig.call(this, PREFIX + '.__savedAt', String(Date.now()));
        if (VKG.ready && !timer) timer = setTimeout(() => { timer = null; VKG.save(CLOUD, JSON.stringify({ savedAt: Date.now(), keys: localSnap() })); }, 5000);
      }
      return r;
    };
  }
  async function show(format) { adOpen = true; mute(); const r = await VKG.ad(format); adOpen = false; unmute(); return r; }

  document.addEventListener('visibilitychange', () => { document.hidden ? mute() : unmute(); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  (async () => {
    document.documentElement.lang = 'ru';
    if (await VKG.init()) {
      try {
        const raw = await VKG.load(CLOUD); const remote = raw && JSON.parse(raw);
        if (remote && remote.savedAt > +(localStorage.getItem(PREFIX + '.__savedAt') || 0)) for (const [k, v] of Object.entries(remote.keys || {})) localStorage.setItem(k, v);
      } catch (e) { /* играем на локальном сохранении */ }
      window.BBAds = {
        rewarded(done) { show('reward').then((r) => done(r.ok, r.unavailable)); },
        interstitial(done) { show('interstitial').then(() => done()); },
      };
    }
    hookSaves();
    await loadScript('game.js');
  })();
})();
