'use strict';
// «Фронт» во ВКонтакте: VK Bridge, облачное сохранение, ролики за награду через NativeBridge.
(() => {
  const SAVE_KEY = 'front_offline_v1', CLOUD = 'front';
  const GAME = ['config.js', 'data.js', 'map.js', 'monetization.js', 'rules.js', 'local.js', 'game.js'];
  const loadScript = (src) => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.body.appendChild(s); });
  const stamp = (raw) => { try { return JSON.parse(raw).savedAt || 0; } catch (e) { return 0; } };

  function hookSaves() {
    const orig = Storage.prototype.setItem; let timer = null, last = null;
    Storage.prototype.setItem = function (k, v) {
      if (k === SAVE_KEY && this === localStorage) {
        try { const o = JSON.parse(v); o.savedAt = Date.now(); v = JSON.stringify(o); } catch (e) { /* как есть */ }
        last = v;
        if (VKG.ready && !timer) timer = setTimeout(() => { timer = null; VKG.save(CLOUD, last); }, 5000);
      }
      return orig.call(this, k, v);
    };
  }

  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('selectstart', (e) => e.preventDefault());

  (async () => {
    window.FRONT_LANG = 'ru'; document.documentElement.lang = 'ru';
    if (await VKG.init()) {
      const remote = await VKG.load(CLOUD);
      if (remote && stamp(remote) > stamp(localStorage.getItem(SAVE_KEY))) localStorage.setItem(SAVE_KEY, remote);
      window.NativeBridge = {
        hasAds: () => true,
        hasBilling: () => false,
        buy: (id) => window.onNativeResult(id, false, false),
        showRewarded: (id) => { VKG.ad('reward').then((r) => window.onNativeResult(id, r.ok, r.unavailable)); },
      };
    }
    hookSaves();
    for (const src of GAME) await loadScript(src);
  })();
})();
